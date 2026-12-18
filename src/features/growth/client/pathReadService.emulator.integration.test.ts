import { COLLECTIONS } from "@/config/database";

import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { randomUUID } from "node:crypto";

import type {
  Firestore,
} from "firebase/firestore";

import {
  createGrowthClientEmulatorHarness,
  GROWTH_CLIENT_EMULATOR_ENABLED,
  type GrowthClientEmulatorHarness,
} from "../testing/clientEmulatorHarness";

import type {
  GrowthPathOperation,
} from "@/lib/validation/growth/pathMutations";

/* =========================================================
   Firebase database binding
========================================================= */

const clientBinding = vi.hoisted(() => ({
  database: undefined as Firestore | undefined,
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/firebase/client", () => ({
  get db() {
    if (!clientBinding.database) {
      throw new Error(
        "No authenticated Growth client database configured.",
      );
    }

    return clientBinding.database;
  },
}));

import {
  executeGrowthPathMutation,
} from "../server/paths/executeMutation";

import {
  readGrowthPaths,
  readGrowthPathSteps,
  readGrowthPathEvents,
  readGrowthPathDetail,
} from "./pathReadService";

import {
  doc,
  setDoc,
  deleteDoc,
} from "firebase/firestore";

/* =========================================================
   Integration configuration
========================================================= */

const TIMESTAMP = "2026-12-16T12:00:00.000Z";

const describeEmulator =
  GROWTH_CLIENT_EMULATOR_ENABLED
    ? describe
    : describe.skip;

describeEmulator(
  "Growth Development Path client Firestore integration",
  () => {
    let harness: GrowthClientEmulatorHarness;

    beforeAll(async () => {
      harness =
        await createGrowthClientEmulatorHarness();
    }, 30000);

    afterEach(async () => {
      clientBinding.database = undefined;

      if (harness) {
        await harness.cleanup();
      }
    }, 30000);

    afterAll(async () => {
      clientBinding.database = undefined;

      if (harness) {
        await harness.close();
      }
    }, 30000);

    /* =====================================================
       Test helpers
    ===================================================== */

    function authenticate(userId: string): void {
      clientBinding.database =
        harness.authenticatedDatabase(userId);
    }

    function createOwner(): string {
      const owner = harness.createUser();

      authenticate(owner);

      return owner;
    }

    function at(minutes: number): string {
      return new Date(
        Date.parse(TIMESTAMP) + minutes * 60000,
      ).toISOString();
    }


    let clock = 0;

    function mutate(
      owner: string,
      operationType: GrowthPathOperation,
      payload: object,
    ) {
      return executeGrowthPathMutation(
        {
          userId: owner,
          request: {
            operationId: randomUUID(),
            operationType,
            payload,
          },
        },
        {
          database: harness.database,
          createTimestamp: () => at(clock++),
        },
      );
    }

    function createPath(owner: string) {
      return mutate(owner, "path.createPath", {
        title: "Learn guitar",
      });
    }

    async function createStep(
      owner: string,
      pathId: string,
      title: string,
    ) {
      const detail = await readGrowthPathDetail(
        owner,
        pathId,
      );

      if (!detail) {
        throw new Error("Missing test path.");
      }

      return mutate(owner, "path.createStep", {
        pathId,
        expectedPathVersion: detail.path.version,
        title,
      });
    }

    it("retrieves empty collections and missing paths", async () => {
      const owner = createOwner();

      expect(await readGrowthPaths(owner)).toEqual([]);

      expect(
        await readGrowthPathDetail(owner, randomUUID()),
      ).toBeNull();
    });

    it("retrieves a persisted path, ordered steps and history", async () => {
      const owner = createOwner();
      const created = await createPath(owner);

      await createStep(owner, created.entityId, "Chords");
      await createStep(owner, created.entityId, "Scales");

      const detail = await readGrowthPathDetail(
        owner,
        created.entityId,
      );

      expect(detail?.path).toMatchObject({
        title: "Learn guitar",
        totalSteps: 2,
        completedSteps: 0,
        progressBasisPoints: 0,
      });

      expect(
        detail?.steps.map((step) => step.title),
      ).toEqual(["Chords", "Scales"]);

      expect(
        detail?.events.map((event) => event.sequence),
      ).toEqual([3, 2, 1]);

      expect(await readGrowthPaths(owner))
        .toEqual([detail?.path]);

      expect(
        await readGrowthPathSteps(owner, created.entityId),
      ).toEqual(detail?.steps);

      expect(
        await readGrowthPathEvents(owner, created.entityId),
      ).toEqual(detail?.events);
    });

    it("preserves exact fractional progress", async () => {
      const owner = createOwner();
      const created = await createPath(owner);
      const id = created.entityId;

      await createStep(owner, id, "First");
      await createStep(owner, id, "Second");
      await createStep(owner, id, "Third");

      let detail = (await readGrowthPathDetail(owner, id))!;

      await mutate(owner, "path.setStatus", {
        entityId: id,
        expectedVersion: detail.path.version,
        status: "active",
      });

      for (let index = 0; index < 2; index++) {
        detail = (await readGrowthPathDetail(owner, id))!;

        const step = detail.steps[index];

        await mutate(owner, "path.setStepStatus", {
          pathId: id,
          expectedPathVersion: detail.path.version,
          entityId: step.id,
          expectedVersion: step.version,
          status: "completed",
        });
      }

      detail = (await readGrowthPathDetail(owner, id))!;

      expect(detail.path.progressBasisPoints).toBe(6666);
      expect(detail.path.completedSteps).toBe(2);
    });

    it("filters archived paths and steps", async () => {
      const owner = createOwner();
      const created = await createPath(owner);
      const id = created.entityId;

      await createStep(owner, id, "Archived step");

      let detail = (await readGrowthPathDetail(owner, id))!;
      const step = detail.steps[0];

      await mutate(owner, "path.archiveStep", {
        pathId: id,
        expectedPathVersion: detail.path.version,
        entityId: step.id,
        expectedVersion: step.version,
      });

      expect(
        await readGrowthPathSteps(owner, id, {
          archive: "active",
        }),
      ).toEqual([]);

      expect(
        await readGrowthPathSteps(owner, id, {
          archive: "archived",
        }),
      ).toHaveLength(1);

      detail = (await readGrowthPathDetail(owner, id))!;

      await mutate(owner, "path.archivePath", {
        entityId: id,
        expectedVersion: detail.path.version,
      });

      expect(
        await readGrowthPaths(owner, { archive: "active" }),
      ).toEqual([]);

      expect(
        await readGrowthPaths(owner, { archive: "archived" }),
      ).toHaveLength(1);

      expect(
        (await readGrowthPathDetail(owner, id, {
          stepArchive: "active",
        }))?.steps,
      ).toEqual([]);
    });

    it("rejects cross-account and unauthenticated retrieval", async () => {
      const owner = createOwner();
      const created = await createPath(owner);

      await createStep(owner, created.entityId, "Private step");

      authenticate(harness.createUser());

      await expect(readGrowthPaths(owner))
        .rejects.toMatchObject({ code: "permission-denied" });

      await expect(
        readGrowthPathSteps(owner, created.entityId),
      ).rejects.toMatchObject({ code: "permission-denied" });

      await expect(
        readGrowthPathEvents(owner, created.entityId),
      ).rejects.toMatchObject({ code: "permission-denied" });

      clientBinding.database =
        harness.unauthenticatedDatabase();

      await expect(
        readGrowthPathDetail(owner, created.entityId),
      ).rejects.toMatchObject({ code: "permission-denied" });
    });

    it("prohibits direct writes to every path collection", async () => {
      const owner = createOwner();
      const created = await createPath(owner);

      await createStep(owner, created.entityId, "Protected step");

      const detail = (
        await readGrowthPathDetail(owner, created.entityId)
      )!;

      const database = clientBinding.database!;

      for (const [collection, id] of [
        [COLLECTIONS.GROWTH_PATHS, detail.path.id],
        [COLLECTIONS.GROWTH_PATH_STEPS, detail.steps[0].id],
        [COLLECTIONS.GROWTH_PATH_EVENTS, detail.events[0].id],
      ]) {
        const existing = doc(
          database, "users", owner, collection, id,
        );

        const fresh = doc(
          database, "users", owner, collection, randomUUID(),
        );

        await expect(setDoc(existing, { modified: true }))
          .rejects.toMatchObject({ code: "permission-denied" });

        await expect(setDoc(fresh, { created: true }))
          .rejects.toMatchObject({ code: "permission-denied" });

        await expect(deleteDoc(existing))
          .rejects.toMatchObject({ code: "permission-denied" });
      }
    });

    it("rejects inconsistent stored history", async () => {
      const owner = createOwner();
      const created = await createPath(owner);

      await createStep(owner, created.entityId, "Original step");

      const detail = (
        await readGrowthPathDetail(owner, created.entityId)
      )!;

      await harness.database
        .collection("users")
        .doc(owner)
        .collection(COLLECTIONS.GROWTH_PATH_EVENTS)
        .doc(detail.events[0].id)
        .delete();

      await expect(
        readGrowthPathDetail(owner, created.entityId),
      ).rejects.toMatchObject({ code: "INTEGRITY_ERROR" });
    });

    it("honors cancellation", async () => {
      const owner = createOwner();
      const controller = new AbortController();

      controller.abort();

      await expect(
        readGrowthPaths(owner, {
          signal: controller.signal,
        }),
      ).rejects.toMatchObject({ name: "RequestCancelledError" });
    });
  },
);
