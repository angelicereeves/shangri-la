import { testFirestoreHost } from "@/features/growth/testing/serverEmulators";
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

import {
  initializeApp,
  deleteApp,
  type App,
} from "firebase-admin/app";

import {
  getFirestore,
  type Firestore,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import {
  loadGrowthPathMutationTarget,
  loadGrowthPathParentMutationTarget,
  loadGrowthPathStepMutationTarget,
} from "./pathMutationTargets";

import {
  prepareGrowthPathMutation,
  prepareGrowthPathStepMutation,
  prepareGrowthPathStepCreation,
} from "./pathMutationPreparation";


import {
  loadGrowthPathAggregate,
  loadGrowthPathAggregateMutationTarget,
  loadGrowthPathAggregateParentMutationTarget,
  loadGrowthPathAggregateStepMutationTarget,
} from "./pathAggregateLoader";

import { COLLECTIONS } from "@/config/database";

import {
  GROWTH_INITIAL_PATH_PROGRESS,
} from "@/config/growthPaths";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import type {
  GrowthPersistenceContext,
  GrowthEntityLoadPolicy,
} from "../entityPersistence";

import {
  loadGrowthPath,
  loadGrowthPathStep,
  loadGrowthPathSteps,
} from "./pathPersistence";

/* =========================================================
   Emulator configuration
========================================================= */

const ENABLED =
  process.env.GROWTH_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la";
const EMULATOR_HOST = testFirestoreHost;
const PREFIX = "growth-path-test-";

const PATH_ID = "path-1";
const STEP_ID = "step-1";

const CREATED_AT = "2026-12-16T08:00:00.000Z";
const ARCHIVED_AT = "2026-12-16T11:00:00.000Z";
const TIMESTAMP = "2026-12-16T12:00:00.000Z";

const describeEmulator =
  ENABLED ? describe : describe.skip;

describeEmulator(
  "Development path persistence Firestore integration",
  () => {
    let app: App | undefined;
    let database: Firestore;
    let originalHost: string | undefined;
    let configured = false;

    const users = new Set<string>();

    beforeAll(() => {
      originalHost =
        process.env.FIRESTORE_EMULATOR_HOST;

      if (
        originalHost !== undefined &&
        originalHost !== EMULATOR_HOST
      ) {
        throw new Error("Unsafe emulator host.");
      }

      process.env.FIRESTORE_EMULATOR_HOST =
        EMULATOR_HOST;

      configured = true;

      app = initializeApp(
        { projectId: PROJECT_ID },
        `growth-path-integration-${randomUUID()}`,
      );

      database = getFirestore(app);

      if (app.options.projectId !== PROJECT_ID) {
        throw new Error("Unsafe emulator project.");
      }
    });

    afterEach(async () => {
      if (!database || !configured) {
        return;
      }

      if (
        app?.options.projectId !== PROJECT_ID ||
        process.env.FIRESTORE_EMULATOR_HOST !==
          EMULATOR_HOST
      ) {
        throw new Error("Unsafe cleanup environment.");
      }

      for (const userId of users) {
        if (!userId.startsWith(PREFIX)) {
          throw new Error("Unsafe test user.");
        }

        for (const name of [
          COLLECTIONS.GROWTH_PATHS,
          COLLECTIONS.GROWTH_PATH_STEPS,
        ]) {
          const snapshot =
            await collection(userId, name).get();

          for (
            let offset = 0;
            offset < snapshot.docs.length;
            offset += 400
          ) {
            const batch = database.batch();

            for (const document of snapshot.docs.slice(
              offset,
              offset + 400,
            )) {
              batch.delete(document.ref);
            }

            await batch.commit();
          }

          const remaining =
            await collection(userId, name).get();

          if (!remaining.empty) {
            throw new Error(
              "Integration test cleanup incomplete.",
            );
          }
        }

        users.delete(userId);
      }
    }, 30000);

    afterAll(async () => {
      try {
        if (app) {
          await deleteApp(app);
        }
      } finally {
        if (configured) {
          if (originalHost === undefined) {
            delete process.env.FIRESTORE_EMULATOR_HOST;
          } else {
            process.env.FIRESTORE_EMULATOR_HOST =
              originalHost;
          }
        }
      }
    });

    /* =====================================================
       Test helpers
    ===================================================== */

    function user(): string {
      const id = `${PREFIX}${randomUUID()}`;

      users.add(id);

      return id;
    }

    function collection(
      userId: string,
      name: string,
    ) {
      return database
        .collection(COLLECTIONS.USERS)
        .doc(userId)
        .collection(name);
    }

    function createPath(
      owner: string,
      overrides: Partial<GrowthPath> = {},
    ): GrowthPath {
      return {
        id: PATH_ID,
        userId: owner,
        schemaVersion: 1,
        version: 1,
        createdAt: CREATED_AT,
        updatedAt: TIMESTAMP,
        title: "Learn TypeScript",
        normalizedTitle: "learn typescript",
        favorite: false,
        tagIds: [],
        skillIds: [],
        status: "planned",
        ...GROWTH_INITIAL_PATH_PROGRESS,
        eventSequence: 1,
        ...overrides,
      };
    }

    function createStep(
      owner: string,
      overrides: Partial<GrowthPathStep> = {},
    ): GrowthPathStep {
      return {
        id: STEP_ID,
        userId: owner,
        schemaVersion: 1,
        version: 1,
        createdAt: CREATED_AT,
        updatedAt: TIMESTAMP,
        pathId: PATH_ID,
        title: "Study TypeScript fundamentals",
        order: 0,
        status: "not-started",
        dependencyIds: [],
        skillIds: [],
        learningItemIds: [],
        practiceSessionIds: [],
        ...overrides,
      };
    }

    async function seedPath(
      owner: string,
      overrides: Partial<GrowthPath> = {},
    ): Promise<GrowthPath> {
      const document = createPath(owner, overrides);

      await collection(
        owner,
        COLLECTIONS.GROWTH_PATHS,
      ).doc(document.id).set(document);

      return document;
    }

    async function seedStep(
      owner: string,
      overrides: Partial<GrowthPathStep> = {},
    ): Promise<GrowthPathStep> {
      const document = createStep(owner, overrides);

      await collection(
        owner,
        COLLECTIONS.GROWTH_PATH_STEPS,
      ).doc(document.id).set(document);

      return document;
    }

    function read<Result>(
      owner: string,
      operation: (
        context: GrowthPersistenceContext,
      ) => Promise<Result>,
    ): Promise<Result> {
      return database.runTransaction(
        async (transaction) =>
          operation({
            userId: owner,
            timestamp: TIMESTAMP,
            database,
            transaction,
          }),
      );
    }

    function path(
      owner: string,
      id = PATH_ID,
      policy: GrowthEntityLoadPolicy = {},
    ) {
      return read(
        owner,
        (context) =>
          loadGrowthPath(context, id, policy),
      );
    }

    function step(
      owner: string,
      id = STEP_ID,
      policy: GrowthEntityLoadPolicy = {},
    ) {
      return read(
        owner,
        (context) =>
          loadGrowthPathStep(context, id, policy),
      );
    }

    function steps(
      owner: string,
      pathId = PATH_ID,
    ) {
      return read(
        owner,
        (context) =>
          loadGrowthPathSteps(context, pathId),
      );
    }

    /* =====================================================
       Individual document retrieval
    ===================================================== */

    const loaders = [
      {
        name: "path",
        id: PATH_ID,
        collectionName: COLLECTIONS.GROWTH_PATHS,
        seed: seedPath,
        load: path,
      },
      {
        name: "step",
        id: STEP_ID,
        collectionName: COLLECTIONS.GROWTH_PATH_STEPS,
        seed: seedStep,
        load: step,
      },
    ] as const;

    describe.each(loaders)(
      "Persisted $name retrieval",
      (loader) => {
        it("loads the actual persisted document", async () => {
          const owner = user();

          const document =
            await loader.seed(owner);

          const result =
            await loader.load(owner);

          expect(result.entity)
            .toStrictEqual(document);
        });

        it("returns the correct Firestore reference", async () => {
          const owner = user();

          await loader.seed(owner);

          const result =
            await loader.load(owner);

          const expected = collection(
            owner,
            loader.collectionName,
          ).doc(loader.id);

          expect(result.reference.path)
            .toBe(expected.path);

          expect(result.reference.id)
            .toBe(loader.id);

          expect(result.reference.isEqual(expected))
            .toBe(true);
        });

        it("rejects a missing target", async () => {
          const owner = user();

          await expect(
            loader.load(owner),
          ).rejects.toMatchObject({
            code: "NOT_FOUND",
          });
        });

        it("rejects a missing reference", async () => {
          const owner = user();

          await expect(
            loader.load(
              owner,
              loader.id,
              { purpose: "reference" },
            ),
          ).rejects.toMatchObject({
            code: "REFERENCE_NOT_FOUND",
          });
        });

        it("accepts the stored version", async () => {
          const owner = user();

          await loader.seed(owner, {
            version: 7,
          });

          const result = await loader.load(
            owner,
            loader.id,
            { expectedVersion: 7 },
          );

          expect(result.entity.version).toBe(7);
        });

        it("rejects a stale expected version", async () => {
          const owner = user();

          await loader.seed(owner, {
            version: 7,
          });

          await expect(
            loader.load(
              owner,
              loader.id,
              { expectedVersion: 6 },
            ),
          ).rejects.toMatchObject({
            code: "VERSION_CONFLICT",
          });
        });

        it("accepts an active document", async () => {
          const owner = user();

          await loader.seed(owner);

          const result = await loader.load(
            owner,
            loader.id,
            { archive: "active" },
          );

          expect(result.entity.archivedAt)
            .toBeUndefined();
        });

        it("accepts an archived document", async () => {
          const owner = user();

          await loader.seed(owner, {
            archivedAt: ARCHIVED_AT,
          });

          const result = await loader.load(
            owner,
            loader.id,
            { archive: "archived" },
          );

          expect(result.entity.archivedAt)
            .toBe(ARCHIVED_AT);
        });

        it("rejects an archived mutation target", async () => {
          const owner = user();

          await loader.seed(owner, {
            archivedAt: ARCHIVED_AT,
          });

          await expect(
            loader.load(
              owner,
              loader.id,
              { archive: "active" },
            ),
          ).rejects.toMatchObject({
            code: "INVALID_TRANSITION",
          });
        });

        it("rejects an archived association reference", async () => {
          const owner = user();

          await loader.seed(owner, {
            archivedAt: ARCHIVED_AT,
          });

          await expect(
            loader.load(
              owner,
              loader.id,
              {
                archive: "active",
                purpose: "reference",
              },
            ),
          ).rejects.toMatchObject({
            code: "REFERENCE_ARCHIVED",
          });
        });

        it("rejects an active document when archived is required", async () => {
          const owner = user();

          await loader.seed(owner);

          await expect(
            loader.load(
              owner,
              loader.id,
              { archive: "archived" },
            ),
          ).rejects.toMatchObject({
            code: "INVALID_TRANSITION",
          });
        });

        it("does not modify persisted data during retrieval", async () => {
          const owner = user();

          const document =
            await loader.seed(owner);

          const reference = collection(
            owner,
            loader.collectionName,
          ).doc(loader.id);

          const before = await reference.get();

          await loader.load(owner);
          await loader.load(owner);

          const after = await reference.get();

          expect(after.data())
            .toStrictEqual(document);

          expect(after.updateTime?.isEqual(
            before.updateTime!,
          )).toBe(true);
        });
      },
    );

    /* =====================================================
       Collection retrieval baseline
    ===================================================== */

    describe("Persisted step collection baseline", () => {
      it("returns an empty collection", async () => {
        const owner = user();

        await seedPath(owner);

        await expect(
          steps(owner),
        ).resolves.toEqual([]);
      });

      it("returns a persisted step and its reference", async () => {
        const owner = user();

        await seedPath(owner);

        const document = await seedStep(owner);

        const result = await steps(owner);

        expect(result).toHaveLength(1);

        expect(result[0].entity)
          .toStrictEqual(document);

        expect(result[0].reference.path).toBe(
          collection(
            owner,
            COLLECTIONS.GROWTH_PATH_STEPS,
          ).doc(STEP_ID).path,
        );
      });

      it("includes archived and active steps", async () => {
        const owner = user();

        await seedPath(owner);

        const active = await seedStep(owner, {
          id: "step-active",
          order: 0,
        });

        const archived = await seedStep(owner, {
          id: "step-archived",
          order: 1,
          archivedAt: ARCHIVED_AT,
        });

        const result = await steps(owner);

        expect(
          result.map(({ entity }) => entity),
        ).toStrictEqual([
          active,
          archived,
        ]);
      });

      it("sorts actual query results deterministically", async () => {
        const owner = user();

        await seedPath(owner);

        await seedStep(owner, {
          id: "step-a",
          order: 2,
        });

        await seedStep(owner, {
          id: "step-c",
          order: 0,
        });

        await seedStep(owner, {
          id: "step-b",
          order: 0,
        });

        const result = await steps(owner);

        expect(
          result.map(({ entity }) => entity.id),
        ).toEqual([
          "step-b",
          "step-c",
          "step-a",
        ]);
      });
    });

    /* =====================================================
       User and parent isolation
    ===================================================== */

    describe("Development path user isolation", () => {
      it("isolates identical path identifiers across owners", async () => {
        const firstOwner = user();
        const secondOwner = user();

        const first = await seedPath(firstOwner, {
          title: "First owner path",
          normalizedTitle: "first owner path",
          version: 3,
        });

        const second = await seedPath(secondOwner, {
          title: "Second owner path",
          normalizedTitle: "second owner path",
          version: 7,
        });

        const firstResult = await path(firstOwner);
        const secondResult = await path(secondOwner);

        expect(firstResult.entity).toStrictEqual(first);
        expect(secondResult.entity).toStrictEqual(second);

        expect(firstResult.reference.path)
          .not.toBe(secondResult.reference.path);
      });

      it("isolates identical step identifiers across owners", async () => {
        const firstOwner = user();
        const secondOwner = user();

        const first = await seedStep(firstOwner, {
          title: "First owner step",
          version: 2,
        });

        const second = await seedStep(secondOwner, {
          title: "Second owner step",
          version: 8,
        });

        const firstResult = await step(firstOwner);
        const secondResult = await step(secondOwner);

        expect(firstResult.entity).toStrictEqual(first);
        expect(secondResult.entity).toStrictEqual(second);

        expect(firstResult.reference.path)
          .not.toBe(secondResult.reference.path);
      });

      it("does not resolve another owner's path", async () => {
        const firstOwner = user();
        const secondOwner = user();

        await seedPath(firstOwner);

        await expect(
          path(secondOwner),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
      });

      it("does not resolve another owner's step", async () => {
        const firstOwner = user();
        const secondOwner = user();

        await seedStep(firstOwner);

        await expect(
          step(secondOwner),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
      });

      it("does not resolve another owner's path reference", async () => {
        const firstOwner = user();
        const secondOwner = user();

        await seedPath(firstOwner);

        await expect(
          path(secondOwner, PATH_ID, {
            purpose: "reference",
          }),
        ).rejects.toMatchObject({
          code: "REFERENCE_NOT_FOUND",
        });
      });

      it("does not resolve another owner's step reference", async () => {
        const firstOwner = user();
        const secondOwner = user();

        await seedStep(firstOwner);

        await expect(
          step(secondOwner, STEP_ID, {
            purpose: "reference",
          }),
        ).rejects.toMatchObject({
          code: "REFERENCE_NOT_FOUND",
        });
      });

      it("isolates versions of identically named paths", async () => {
        const firstOwner = user();
        const secondOwner = user();

        await seedPath(firstOwner, { version: 3 });
        await seedPath(secondOwner, { version: 7 });

        await expect(
          path(firstOwner, PATH_ID, {
            expectedVersion: 7,
          }),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

        await expect(
          path(secondOwner, PATH_ID, {
            expectedVersion: 3,
          }),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });
      });

      it("isolates versions of identically named steps", async () => {
        const firstOwner = user();
        const secondOwner = user();

        await seedStep(firstOwner, { version: 3 });
        await seedStep(secondOwner, { version: 7 });

        await expect(
          step(firstOwner, STEP_ID, {
            expectedVersion: 7,
          }),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

        await expect(
          step(secondOwner, STEP_ID, {
            expectedVersion: 3,
          }),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });
      });

      it("isolates archive state across owners", async () => {
        const firstOwner = user();
        const secondOwner = user();

        await seedPath(firstOwner, {
          archivedAt: ARCHIVED_AT,
        });

        await seedPath(secondOwner);

        await expect(
          path(firstOwner, PATH_ID, {
            archive: "active",
          }),
        ).rejects.toMatchObject({
          code: "INVALID_TRANSITION",
        });

        const result = await path(
          secondOwner,
          PATH_ID,
          { archive: "active" },
        );

        expect(result.entity.archivedAt)
          .toBeUndefined();
      });

      it("isolates step archive state across owners", async () => {
        const firstOwner = user();
        const secondOwner = user();

        await seedStep(firstOwner, {
          archivedAt: ARCHIVED_AT,
        });

        await seedStep(secondOwner);

        await expect(
          step(firstOwner, STEP_ID, {
            archive: "active",
          }),
        ).rejects.toMatchObject({
          code: "INVALID_TRANSITION",
        });

        const result = await step(
          secondOwner,
          STEP_ID,
          { archive: "active" },
        );

        expect(result.entity.archivedAt)
          .toBeUndefined();
      });

      it("returns no steps belonging exclusively to another owner", async () => {
        const firstOwner = user();
        const secondOwner = user();

        await seedPath(firstOwner);
        await seedPath(secondOwner);

        await seedStep(firstOwner);

        await expect(
          steps(secondOwner),
        ).resolves.toEqual([]);
      });

      it("isolates step collections with identical parent IDs", async () => {
        const firstOwner = user();
        const secondOwner = user();

        await seedPath(firstOwner);
        await seedPath(secondOwner);

        const first = await seedStep(firstOwner, {
          title: "First owner step",
        });

        const second = await seedStep(secondOwner, {
          title: "Second owner step",
        });

        const firstResult = await steps(firstOwner);
        const secondResult = await steps(secondOwner);

        expect(firstResult.map(({ entity }) => entity))
          .toStrictEqual([first]);

        expect(secondResult.map(({ entity }) => entity))
          .toStrictEqual([second]);
      });
    });

    describe("Development path parent isolation", () => {
      it("returns only steps belonging to the requested parent", async () => {
        const owner = user();

        await seedPath(owner);

        await seedPath(owner, {
          id: "path-2",
        });

        const first = await seedStep(owner, {
          id: "step-a",
          order: 0,
        });

        await seedStep(owner, {
          id: "step-b",
          pathId: "path-2",
          order: 1,
        });

        const second = await seedStep(owner, {
          id: "step-c",
          order: 2,
        });

        const result = await steps(owner);

        expect(result.map(({ entity }) => entity))
          .toStrictEqual([first, second]);
      });

      it("returns independent collections for separate parents", async () => {
        const owner = user();

        await seedPath(owner);

        await seedPath(owner, {
          id: "path-2",
        });

        const first = await seedStep(owner, {
          id: "step-a",
        });

        const second = await seedStep(owner, {
          id: "step-b",
          pathId: "path-2",
        });

        const firstResult = await steps(owner, PATH_ID);
        const secondResult = await steps(owner, "path-2");

        expect(firstResult.map(({ entity }) => entity))
          .toStrictEqual([first]);

        expect(secondResult.map(({ entity }) => entity))
          .toStrictEqual([second]);
      });

      it("returns an empty collection for a parent without steps", async () => {
        const owner = user();

        await seedPath(owner);

        await seedPath(owner, {
          id: "path-2",
        });

        await seedStep(owner, {
          pathId: "path-2",
        });

        await expect(
          steps(owner),
        ).resolves.toEqual([]);
      });

      it("returns an empty collection for an unknown parent", async () => {
        const owner = user();

        await seedPath(owner);
        await seedStep(owner);

        await expect(
          steps(owner, "unknown-path"),
        ).resolves.toEqual([]);
      });

      it("does not include archived steps belonging to another parent", async () => {
        const owner = user();

        await seedPath(owner);

        await seedPath(owner, {
          id: "path-2",
        });

        const expected = await seedStep(owner, {
          id: "step-a",
          archivedAt: ARCHIVED_AT,
        });

        await seedStep(owner, {
          id: "step-b",
          pathId: "path-2",
          archivedAt: ARCHIVED_AT,
        });

        const result = await steps(owner);

        expect(result.map(({ entity }) => entity))
          .toStrictEqual([expected]);
      });

      it("does not confuse similar parent identifiers", async () => {
        const owner = user();

        const parentIds = [
          "path-1",
          "path-10",
          "path-100",
          "path-1-extra",
          "Path-1",
        ];

        for (const [index, pathId] of parentIds.entries()) {
          await seedPath(owner, { id: pathId });

          await seedStep(owner, {
            id: `step-${index}`,
            pathId,
          });
        }

        for (const [index, pathId] of parentIds.entries()) {
          const result = await steps(owner, pathId);

          expect(result).toHaveLength(1);
          expect(result[0].entity.id).toBe(`step-${index}`);
          expect(result[0].entity.pathId).toBe(pathId);
        }
      });

      it("isolates owners and parents simultaneously", async () => {
        const owners = [user(), user()];
        const parentIds = [PATH_ID, "path-2"];

        for (const owner of owners) {
          for (const [index, pathId] of parentIds.entries()) {
            await seedPath(owner, { id: pathId });

            await seedStep(owner, {
              id: `step-${index}`,
              pathId,
              title: `${owner} ${pathId}`,
            });
          }
        }

        for (const owner of owners) {
          for (const pathId of parentIds) {
            const result = await steps(owner, pathId);

            expect(result).toHaveLength(1);

            expect(result[0].entity.userId).toBe(owner);
            expect(result[0].entity.pathId).toBe(pathId);
            expect(result[0].entity.title)
              .toBe(`${owner} ${pathId}`);
          }
        }
      });

      it("preserves ordering independently within each parent", async () => {
        const owner = user();

        for (const pathId of [PATH_ID, "path-2"]) {
          await seedPath(owner, { id: pathId });

          await seedStep(owner, {
            id: `${pathId}-c`,
            pathId,
            order: 2,
          });

          await seedStep(owner, {
            id: `${pathId}-b`,
            pathId,
            order: 0,
          });

          await seedStep(owner, {
            id: `${pathId}-a`,
            pathId,
            order: 0,
          });
        }

        for (const pathId of [PATH_ID, "path-2"]) {
          const result = await steps(owner, pathId);

          expect(result.map(({ entity }) => entity.id))
            .toEqual([
              `${pathId}-a`,
              `${pathId}-b`,
              `${pathId}-c`,
            ]);
        }
      });

      it("retains references scoped to the requested owner and parent", async () => {
        const owner = user();

        await seedPath(owner);

        await seedStep(owner, {
          id: "step-a",
        });

        await seedStep(owner, {
          id: "step-b",
        });

        const result = await steps(owner);

        for (const loaded of result) {
          const expected = collection(
            owner,
            COLLECTIONS.GROWTH_PATH_STEPS,
          ).doc(loaded.entity.id);

          expect(loaded.reference.isEqual(expected))
            .toBe(true);

          expect(loaded.entity.pathId).toBe(PATH_ID);
        }
      });
    });


    /* =====================================================
       Persisted document corruption
    ===================================================== */

    describe.each(loaders)(
      "Persisted $name corruption",
      (loader) => {
        const corruptions: [
          string,
          Record<string, unknown>,
        ][] = [
          ["incorrect identity", { id: "different-id" }],
          ["incorrect owner", { userId: "different-owner" }],
          ["invalid schema version", { schemaVersion: 0 }],
          ["invalid version", { version: 0 }],
          ["fractional version", { version: 1.5 }],
          ["string version", { version: "1" }],
          ["null version", { version: null }],
          ["invalid creation time", { createdAt: "invalid" }],
          ["invalid update time", { updatedAt: "invalid" }],
          [
            "update before creation",
            { updatedAt: "2026-12-16T07:00:00.000Z" },
          ],
          [
            "archive after update",
            { archivedAt: "2026-12-16T13:00:00.000Z" },
          ],
          ["null archive time", { archivedAt: null }],
          ["empty title", { title: "" }],
          ["noncanonical title", { title: "  Untrimmed title  " }],
          ["invalid status", { status: "unknown-status" }],
          ["null associations", { skillIds: null }],
          [
            "duplicate associations",
            { skillIds: ["skill-1", "skill-1"] },
          ],
          ["unknown field", { unexpectedField: true }],
        ];

        it.each(corruptions)(
          "rejects actual stored corruption: %s",
          async (_name, corruption) => {
            const owner = user();

            const document = await loader.seed(owner);

            const reference = collection(
              owner,
              loader.collectionName,
            ).doc(loader.id);

            const corrupted = {
              ...document,
              ...corruption,
            };

            await reference.set(corrupted);

            const before = await reference.get();

            await expect(
              loader.load(owner),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            const after = await reference.get();

            expect(after.data())
              .toStrictEqual(corrupted);

            expect(after.updateTime?.isEqual(
              before.updateTime!,
            )).toBe(true);
          },
        );

        it.each([
          "id",
          "userId",
          "schemaVersion",
          "version",
          "createdAt",
          "updatedAt",
          "title",
          "status",
          "skillIds",
        ])(
          "rejects a persisted document missing %s",
          async (field) => {
            const owner = user();

            const document: Record<string, unknown> = {
              ...await loader.seed(owner),
            };

            delete document[field];

            const reference = collection(
              owner,
              loader.collectionName,
            ).doc(loader.id);

            await reference.set(document);

            await expect(
              loader.load(owner),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            expect((await reference.get()).data())
              .toStrictEqual(document);
          },
        );

        it("prioritizes corruption over version conflicts", async () => {
          const owner = user();

          const document = await loader.seed(owner, {
            version: 7,
          });

          await collection(
            owner,
            loader.collectionName,
          ).doc(loader.id).set({
            ...document,
            userId: "incorrect-owner",
          });

          await expect(
            loader.load(owner, loader.id, {
              expectedVersion: 6,
            }),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });
        });

        it("prioritizes corruption over archive restrictions", async () => {
          const owner = user();

          const document = await loader.seed(owner, {
            archivedAt: ARCHIVED_AT,
          });

          await collection(
            owner,
            loader.collectionName,
          ).doc(loader.id).set({
            ...document,
            id: "incorrect-id",
          });

          await expect(
            loader.load(owner, loader.id, {
              archive: "active",
              purpose: "reference",
            }),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });
        });

        it("prioritizes version conflicts over archive restrictions", async () => {
          const owner = user();

          await loader.seed(owner, {
            archivedAt: ARCHIVED_AT,
            version: 7,
          });

          await expect(
            loader.load(owner, loader.id, {
              expectedVersion: 6,
              archive: "active",
              purpose: "reference",
            }),
          ).rejects.toMatchObject({
            code: "VERSION_CONFLICT",
          });
        });
      },
    );

    /* =====================================================
       Persisted development path-specific corruption
    ===================================================== */

    describe("Persisted development path-specific corruption", () => {
      const corruptions: [
        string,
        Record<string, unknown>,
      ][] = [
        [
          "incorrect normalized title",
          { normalizedTitle: "incorrect title" },
        ],
        ["invalid favorite", { favorite: "true" }],
        ["negative total steps", { totalSteps: -1 }],
        ["excessive total steps", { totalSteps: 201 }],
        ["completed steps exceed total", { completedSteps: 1 }],
        ["inconsistent progress", { progressBasisPoints: 5000 }],
        ["invalid event sequence", { eventSequence: 0 }],
        [
          "active without start timestamp",
          { status: "active" },
        ],
        [
          "planned with start timestamp",
          { startedAt: CREATED_AT },
        ],
        [
          "completed without complete progress",
          {
            status: "completed",
            startedAt: CREATED_AT,
            completedAt: TIMESTAMP,
          },
        ],
        [
          "duplicate tags",
          { tagIds: ["tag-1", "tag-1"] },
        ],
        [
          "invalid target completion date",
          { targetCompletionDate: "2027-02-30" },
        ],
      ];

      it.each(corruptions)(
        "rejects stored path corruption: %s",
        async (_name, corruption) => {
          const owner = user();

          const document = await seedPath(owner);

          const reference = collection(
            owner,
            COLLECTIONS.GROWTH_PATHS,
          ).doc(PATH_ID);

          const corrupted = {
            ...document,
            ...corruption,
          };

          await reference.set(corrupted);

          await expect(
            path(owner),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect((await reference.get()).data())
            .toStrictEqual(corrupted);
        },
      );
    });

    /* =====================================================
       Persisted development path step-specific corruption
    ===================================================== */

    describe("Persisted development path step-specific corruption", () => {
      const corruptions: [
        string,
        Record<string, unknown>,
      ][] = [
        ["empty parent ID", { pathId: "" }],
        ["null parent ID", { pathId: null }],
        ["invalid parent ID", { pathId: "path/1" }],
        ["negative order", { order: -1 }],
        ["fractional order", { order: 0.5 }],
        ["self dependency", { dependencyIds: [STEP_ID] }],
        [
          "duplicate dependencies",
          { dependencyIds: ["step-2", "step-2"] },
        ],
        ["null dependencies", { dependencyIds: null }],
        ["null learning associations", { learningItemIds: null }],
        ["null practice associations", { practiceSessionIds: null }],
        [
          "completed without completion timestamp",
          { status: "completed" },
        ],
        [
          "incomplete with completion timestamp",
          { completedAt: TIMESTAMP },
        ],
        [
          "completion after update",
          {
            status: "completed",
            completedAt: "2026-12-16T13:00:00.000Z",
          },
        ],
        [
          "archive before completion",
          {
            status: "completed",
            completedAt: TIMESTAMP,
            archivedAt: ARCHIVED_AT,
          },
        ],
      ];

      it.each(corruptions)(
        "rejects stored step corruption: %s",
        async (_name, corruption) => {
          const owner = user();

          const document = await seedStep(owner);

          const reference = collection(
            owner,
            COLLECTIONS.GROWTH_PATH_STEPS,
          ).doc(STEP_ID);

          const corrupted = {
            ...document,
            ...corruption,
          };

          await reference.set(corrupted);

          await expect(
            step(owner),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect((await reference.get()).data())
            .toStrictEqual(corrupted);
        },
      );
    });

    /* =====================================================
       Persisted collection corruption
    ===================================================== */

    describe("Persisted step collection corruption", () => {
      const corruptions: [
        string,
        Record<string, unknown>,
      ][] = [
        ["incorrect identity", { id: "different-id" }],
        ["incorrect owner", { userId: "different-owner" }],
        ["invalid version", { version: 0 }],
        ["invalid schema version", { schemaVersion: 0 }],
        ["negative order", { order: -1 }],
        ["empty title", { title: "" }],
        ["self dependency", { dependencyIds: [STEP_ID] }],
        ["invalid status", { status: "unknown-status" }],
        ["null skill associations", { skillIds: null }],
        ["unknown field", { unexpectedField: true }],
      ];

      it.each(corruptions)(
        "rejects an entire collection containing %s",
        async (_name, corruption) => {
          const owner = user();

          await seedPath(owner);

          await seedStep(owner, {
            id: "step-before",
            order: 0,
          });

          const document = await seedStep(owner, {
            order: 1,
          });

          await seedStep(owner, {
            id: "step-after",
            order: 2,
          });

          const reference = collection(
            owner,
            COLLECTIONS.GROWTH_PATH_STEPS,
          ).doc(STEP_ID);

          const corrupted = {
            ...document,
            ...corruption,
          };

          await reference.set(corrupted);

          await expect(
            steps(owner),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          const snapshot = await collection(
            owner,
            COLLECTIONS.GROWTH_PATH_STEPS,
          ).get();

          expect(snapshot.size).toBe(3);

          expect((await reference.get()).data())
            .toStrictEqual(corrupted);
        },
      );

      it("rejects corruption in an archived step", async () => {
        const owner = user();

        await seedPath(owner);

        await seedStep(owner, {
          id: "step-active",
        });

        const archived = await seedStep(owner, {
          archivedAt: ARCHIVED_AT,
        });

        await collection(
          owner,
          COLLECTIONS.GROWTH_PATH_STEPS,
        ).doc(STEP_ID).set({
          ...archived,
          version: 0,
        });

        await expect(
          steps(owner),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      });

      it("does not read corrupted documents belonging to another parent", async () => {
        const owner = user();

        await seedPath(owner);

        await seedPath(owner, {
          id: "path-2",
        });

        const expected = await seedStep(owner);

        const unrelated = await seedStep(owner, {
          id: "unrelated-step",
          pathId: "path-2",
        });

        await collection(
          owner,
          COLLECTIONS.GROWTH_PATH_STEPS,
        ).doc(unrelated.id).set({
          ...unrelated,
          version: 0,
        });

        const result = await steps(owner);

        expect(result.map(({ entity }) => entity))
          .toStrictEqual([expected]);

        await expect(
          steps(owner, "path-2"),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      });

      it("does not read corrupted documents belonging to another owner", async () => {
        const firstOwner = user();
        const secondOwner = user();

        const expected = await seedStep(firstOwner);

        const unrelated = await seedStep(secondOwner);

        await collection(
          secondOwner,
          COLLECTIONS.GROWTH_PATH_STEPS,
        ).doc(STEP_ID).set({
          ...unrelated,
          version: 0,
        });

        const result = await steps(firstOwner);

        expect(result.map(({ entity }) => entity))
          .toStrictEqual([expected]);

        await expect(
          steps(secondOwner),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      });

      it("excludes documents whose parent field is missing", async () => {
        const owner = user();

        await seedPath(owner);

        const expected = await seedStep(owner, {
          id: "valid-step",
        });

        const document: Record<string, unknown> = {
          ...await seedStep(owner),
        };

        delete document.pathId;

        await collection(
          owner,
          COLLECTIONS.GROWTH_PATH_STEPS,
        ).doc(STEP_ID).set(document);

        const result = await steps(owner);

        expect(result.map(({ entity }) => entity))
          .toStrictEqual([expected]);

        await expect(
          step(owner),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      });

      it("excludes documents whose parent field has an invalid type", async () => {
        const owner = user();

        const expected = await seedStep(owner, {
          id: "valid-step",
        });

        const document = await seedStep(owner);

        await collection(
          owner,
          COLLECTIONS.GROWTH_PATH_STEPS,
        ).doc(STEP_ID).set({
          ...document,
          pathId: 123,
        });

        const result = await steps(owner);

        expect(result.map(({ entity }) => entity))
          .toStrictEqual([expected]);

        await expect(
          step(owner),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      });
    });


    /* =====================================================
       Collection capacity
    ===================================================== */

    describe("Development path collection capacity", () => {
      async function seedCollection(
        owner: string,
        count: number,
        pathId = PATH_ID,
      ): Promise<GrowthPathStep[]> {
        const documents = Array.from(
          { length: count },
          (_, index) =>
            createStep(owner, {
              id: `${pathId}-step-${index}`,
              pathId,
              order: index,
            }),
        );

        for (
          let offset = 0;
          offset < documents.length;
          offset += 400
        ) {
          const batch = database.batch();

          for (const document of documents.slice(
            offset,
            offset + 400,
          )) {
            batch.set(
              collection(
                owner,
                COLLECTIONS.GROWTH_PATH_STEPS,
              ).doc(document.id),
              document,
            );
          }

          await batch.commit();
        }

        return documents;
      }

      it.each([
        1,
        10,
        50,
        100,
        199,
        200,
      ])(
        "retrieves all %s persisted steps in canonical order",
        async (count) => {
          const owner = user();

          await seedPath(owner, {
            totalSteps: count,
          });

          const expected = await seedCollection(
            owner,
            count,
          );

          const result = await steps(owner);

          expect(result).toHaveLength(count);

          expect(result.map(({ entity }) => entity))
            .toStrictEqual(expected);

          expect(
            new Set(
              result.map(({ entity }) => entity.id),
            ).size,
          ).toBe(count);
        },
        30000,
      );

      it("isolates two full-capacity parent collections", async () => {
        const owner = user();

        await seedPath(owner, {
          totalSteps: 200,
        });

        await seedPath(owner, {
          id: "path-2",
          totalSteps: 200,
        });

        const first = await seedCollection(
          owner,
          200,
        );

        const second = await seedCollection(
          owner,
          200,
          "path-2",
        );

        const firstResult = await steps(owner);

        const secondResult = await steps(
          owner,
          "path-2",
        );

        expect(firstResult.map(({ entity }) => entity))
          .toStrictEqual(first);

        expect(secondResult.map(({ entity }) => entity))
          .toStrictEqual(second);
      }, 30000);

      it("isolates full-capacity collections across owners", async () => {
        const firstOwner = user();
        const secondOwner = user();

        await seedPath(firstOwner, {
          totalSteps: 200,
        });

        await seedPath(secondOwner, {
          totalSteps: 200,
        });

        const first = await seedCollection(
          firstOwner,
          200,
        );

        const second = await seedCollection(
          secondOwner,
          200,
        );

        const firstResult = await steps(firstOwner);
        const secondResult = await steps(secondOwner);

        expect(firstResult.map(({ entity }) => entity))
          .toStrictEqual(first);

        expect(secondResult.map(({ entity }) => entity))
          .toStrictEqual(second);
      }, 30000);

      it("preserves archived documents in a large collection", async () => {
        const owner = user();

        await seedPath(owner);

        const documents = await seedCollection(
          owner,
          200,
        );

        const batch = database.batch();

        for (const [index, document] of documents.entries()) {
          if (index % 2 === 0) {
            document.archivedAt = ARCHIVED_AT;

            batch.set(
              collection(
                owner,
                COLLECTIONS.GROWTH_PATH_STEPS,
              ).doc(document.id),
              document,
            );
          }
        }

        await batch.commit();

        const result = await steps(owner);

        expect(result).toHaveLength(200);

        expect(
          result.filter(
            ({ entity }) =>
              entity.archivedAt !== undefined,
          ),
        ).toHaveLength(100);

        expect(result.map(({ entity }) => entity))
          .toStrictEqual(documents);
      }, 30000);

      it("does not silently truncate collections above the mutation limit", async () => {
        const owner = user();

        await seedPath(owner);

        const expected = await seedCollection(
          owner,
          201,
        );

        const result = await steps(owner);

        expect(result).toHaveLength(201);

        expect(result.map(({ entity }) => entity))
          .toStrictEqual(expected);
      }, 30000);
    });

    /* =====================================================
       Transactional retrieval consistency
    ===================================================== */

    describe("Development path transaction consistency", () => {
      it("loads the parent and its steps within one transaction", async () => {
        const owner = user();

        const expectedPath = await seedPath(owner, {
          totalSteps: 2,
        });

        const first = await seedStep(owner, {
          id: "step-a",
          order: 0,
        });

        const second = await seedStep(owner, {
          id: "step-b",
          order: 1,
        });

        const result = await read(
          owner,
          async (context) => {
            const parent = await loadGrowthPath(
              context,
              PATH_ID,
            );

            const children = await loadGrowthPathSteps(
              context,
              PATH_ID,
            );

            return {
              parent,
              children,
            };
          },
        );

        expect(result.parent.entity)
          .toStrictEqual(expectedPath);

        expect(
          result.children.map(({ entity }) => entity),
        ).toStrictEqual([first, second]);
      });

      it("returns consistent individual and collection representations", async () => {
        const owner = user();

        const expected = await seedStep(owner);

        await read(
          owner,
          async (context) => {
            const individual = await loadGrowthPathStep(
              context,
              STEP_ID,
            );

            const children = await loadGrowthPathSteps(
              context,
              PATH_ID,
            );

            expect(children).toHaveLength(1);

            expect(individual.entity)
              .toStrictEqual(expected);

            expect(children[0].entity)
              .toStrictEqual(individual.entity);

            expect(
              children[0].reference.isEqual(
                individual.reference,
              ),
            ).toBe(true);
          },
        );
      });

      it("returns independent path objects within a transaction", async () => {
        const owner = user();

        await seedPath(owner);

        await read(
          owner,
          async (context) => {
            const first = await loadGrowthPath(
              context,
              PATH_ID,
            );

            const second = await loadGrowthPath(
              context,
              PATH_ID,
            );

            expect(first.entity)
              .toStrictEqual(second.entity);

            expect(first.entity)
              .not.toBe(second.entity);

            first.entity.skillIds.push("skill-1");

            expect(second.entity.skillIds)
              .toEqual([]);
          },
        );
      });

      it("returns independent step objects within a transaction", async () => {
        const owner = user();

        await seedStep(owner);

        await read(
          owner,
          async (context) => {
            const first = await loadGrowthPathStep(
              context,
              STEP_ID,
            );

            const second = await loadGrowthPathStep(
              context,
              STEP_ID,
            );

            expect(first.entity)
              .toStrictEqual(second.entity);

            expect(first.entity)
              .not.toBe(second.entity);

            first.entity.dependencyIds.push("step-2");

            expect(second.entity.dependencyIds)
              .toEqual([]);
          },
        );
      });

      it("returns independent collection results within a transaction", async () => {
        const owner = user();

        await seedStep(owner);

        await read(
          owner,
          async (context) => {
            const first = await loadGrowthPathSteps(
              context,
              PATH_ID,
            );

            const second = await loadGrowthPathSteps(
              context,
              PATH_ID,
            );

            expect(first).not.toBe(second);

            expect(first[0].entity)
              .not.toBe(second[0].entity);

            expect(first[0].entity)
              .toStrictEqual(second[0].entity);

            first[0].entity.skillIds.push("skill-1");

            expect(second[0].entity.skillIds)
              .toEqual([]);
          },
        );
      });

      it("does not persist changes to returned path objects", async () => {
        const owner = user();

        const expected = await seedPath(owner);

        const result = await path(owner);

        result.entity.title = "Local modification";
        result.entity.skillIds.push("skill-1");

        const reloaded = await path(owner);

        expect(reloaded.entity)
          .toStrictEqual(expected);
      });

      it("does not persist changes to returned step objects", async () => {
        const owner = user();

        const expected = await seedStep(owner);

        const result = await step(owner);

        result.entity.title = "Local modification";
        result.entity.dependencyIds.push("step-2");

        const reloaded = await step(owner);

        expect(reloaded.entity)
          .toStrictEqual(expected);
      });

      it("does not persist changes to returned collection objects", async () => {
        const owner = user();

        const expected = await seedStep(owner);

        const result = await steps(owner);

        result[0].entity.title = "Local modification";
        result[0].entity.skillIds.push("skill-1");

        const reloaded = await steps(owner);

        expect(reloaded.map(({ entity }) => entity))
          .toStrictEqual([expected]);
      });

      it("does not change persisted update times during collection reads", async () => {
        const owner = user();

        await seedStep(owner, {
          id: "step-a",
        });

        await seedStep(owner, {
          id: "step-b",
        });

        const reference = collection(
          owner,
          COLLECTIONS.GROWTH_PATH_STEPS,
        );

        const before = await reference.get();

        await steps(owner);
        await steps(owner);

        const after = await reference.get();

        expect(after.size).toBe(before.size);

        for (const document of after.docs) {
          const previous = before.docs.find(
            (candidate) =>
              candidate.id === document.id,
          );

          expect(previous).toBeDefined();

          expect(document.data())
            .toStrictEqual(previous!.data());

          expect(document.updateTime.isEqual(
            previous!.updateTime,
          )).toBe(true);
        }
      });

      it("leaves persisted documents unchanged when the transaction fails", async () => {
        const owner = user();

        const expectedPath = await seedPath(owner);

        const expectedStep = await seedStep(owner);

        const failure = new Error(
          "Injected transaction failure.",
        );

        await expect(
          read(
            owner,
            async (context) => {
              await loadGrowthPath(
                context,
                PATH_ID,
              );

              await loadGrowthPathSteps(
                context,
                PATH_ID,
              );

              throw failure;
            },
          ),
        ).rejects.toBe(failure);

        expect((await path(owner)).entity)
          .toStrictEqual(expectedPath);

        expect((await step(owner)).entity)
          .toStrictEqual(expectedStep);
      });
    });

    /* =====================================================
       Version visibility after committed updates
    ===================================================== */

    describe.each(loaders)(
      "Persisted $name version visibility",
      (loader) => {
        it("observes a newly committed document version", async () => {
          const owner = user();

          await loader.seed(owner, {
            version: 1,
          });

          const before = await loader.load(
            owner,
            loader.id,
            { expectedVersion: 1 },
          );

          const reference = collection(
            owner,
            loader.collectionName,
          ).doc(loader.id);

          await reference.update({
            version: 2,
          });

          const after = await loader.load(
            owner,
            loader.id,
            { expectedVersion: 2 },
          );

          expect(before.entity.version).toBe(1);
          expect(after.entity.version).toBe(2);
        });

        it("rejects a version that became stale after a committed update", async () => {
          const owner = user();

          await loader.seed(owner, {
            version: 1,
          });

          await loader.load(
            owner,
            loader.id,
            { expectedVersion: 1 },
          );

          await collection(
            owner,
            loader.collectionName,
          ).doc(loader.id).update({
            version: 2,
          });

          await expect(
            loader.load(
              owner,
              loader.id,
              { expectedVersion: 1 },
            ),
          ).rejects.toMatchObject({
            code: "VERSION_CONFLICT",
          });
        });

        it("observes committed archive state changes", async () => {
          const owner = user();

          await loader.seed(owner);

          await loader.load(
            owner,
            loader.id,
            { archive: "active" },
          );

          await collection(
            owner,
            loader.collectionName,
          ).doc(loader.id).update({
            archivedAt: ARCHIVED_AT,
            version: 2,
          });

          await expect(
            loader.load(
              owner,
              loader.id,
              { archive: "active" },
            ),
          ).rejects.toMatchObject({
            code: "INVALID_TRANSITION",
          });

          const result = await loader.load(
            owner,
            loader.id,
            {
              archive: "archived",
              expectedVersion: 2,
            },
          );

          expect(result.entity.archivedAt)
            .toBe(ARCHIVED_AT);
        });

        it("observes committed document deletion", async () => {
          const owner = user();

          await loader.seed(owner);

          await loader.load(owner);

          await collection(
            owner,
            loader.collectionName,
          ).doc(loader.id).delete();

          await expect(
            loader.load(owner),
          ).rejects.toMatchObject({
            code: "NOT_FOUND",
          });
        });
      },
    );


    /* =====================================================
       Transactional mutation preparation integration

       Writes in this section are test-only. Production
       transactional staging is implemented separately.
    ===================================================== */

    describe("Transactional path mutation preparation", () => {
      const MUTATION_TIMESTAMP =
        "2026-12-16T13:00:00.000Z";

      function pathReference(
        owner: string,
        id = PATH_ID,
      ) {
        return collection(
          owner,
          COLLECTIONS.GROWTH_PATHS,
        ).doc(id);
      }

      function stepReference(
        owner: string,
        id = STEP_ID,
      ) {
        return collection(
          owner,
          COLLECTIONS.GROWTH_PATH_STEPS,
        ).doc(id);
      }

      /* ---------------------------------------------------
         Standalone path changes
      --------------------------------------------------- */

      it.each([
        1,
        7,
        Number.MAX_SAFE_INTEGER - 1,
      ])(
        "commits a standalone path mutation from version %i",
        async (version) => {
          const owner = user();

          const original = await seedPath(owner, {
            version,
          });

          const reference = pathReference(owner);
          const before = await reference.get();

          const result = await read(
            owner,
            async (context) => {
              const loaded =
                await loadGrowthPathMutationTarget(
                  context,
                  {
                    entityId: PATH_ID,
                    expectedVersion: version,
                  },
                );

              const prepared =
                prepareGrowthPathMutation(
                  {
                    userId: owner,
                    timestamp: MUTATION_TIMESTAMP,
                  },
                  {
                    loaded,
                    candidate: {
                      ...loaded.entity,
                      description: "Updated description",
                    },
                    expectedVersion: version,
                  },
                );

              expect(prepared.changed).toBe(true);
              expect(prepared.document).not.toBeNull();

              context.transaction.set(
                loaded.reference,
                prepared.document!,
              );

              return prepared;
            },
          );

          const expected = {
            ...original,
            description: "Updated description",
            version: version + 1,
            updatedAt: MUTATION_TIMESTAMP,
          };

          expect(result.entity).toStrictEqual(expected);
          expect(result.document).toStrictEqual(expected);

          const after = await reference.get();

          expect(after.data()).toStrictEqual(expected);

          expect(
            after.updateTime?.isEqual(
              before.updateTime!,
            ),
          ).toBe(false);

          expect(
            (await path(owner)).entity,
          ).toStrictEqual(expected);
        },
      );

      /* ---------------------------------------------------
         Standalone canonical no-ops
      --------------------------------------------------- */

      it.each([
        1,
        7,
        Number.MAX_SAFE_INTEGER,
      ])(
        "preserves a canonical no-op at version %i",
        async (version) => {
          const owner = user();

          const original = await seedPath(owner, {
            version,
            description: "Existing description",
          });

          const reference = pathReference(owner);
          const before = await reference.get();

          const result = await read(
            owner,
            async (context) => {
              const loaded =
                await loadGrowthPathMutationTarget(
                  context,
                  {
                    entityId: PATH_ID,
                    expectedVersion: version,
                  },
                );

              const prepared =
                prepareGrowthPathMutation(
                  {
                    userId: owner,
                    timestamp: MUTATION_TIMESTAMP,
                  },
                  {
                    loaded,
                    candidate: {
                      ...loaded.entity,
                      description:
                        "  Existing description  ",
                    },
                    expectedVersion: version,
                  },
                );

              if (prepared.document !== null) {
                context.transaction.set(
                  loaded.reference,
                  prepared.document,
                );
              }

              return prepared;
            },
          );

          expect(result.changed).toBe(false);
          expect(result.document).toBeNull();
          expect(result.entity).toStrictEqual(original);

          const after = await reference.get();

          expect(after.data()).toStrictEqual(original);

          expect(
            after.updateTime?.isEqual(
              before.updateTime!,
            ),
          ).toBe(true);
        },
      );

      /* ---------------------------------------------------
         Existing step aggregate mutations
      --------------------------------------------------- */

      it.each([
        {
          label: "neither entity changes",
          pathChanged: false,
          stepChanged: false,
        },
        {
          label: "only parent changes",
          pathChanged: true,
          stepChanged: false,
        },
        {
          label: "only step changes",
          pathChanged: false,
          stepChanged: true,
        },
        {
          label: "both entities change",
          pathChanged: true,
          stepChanged: true,
        },
      ])(
        "commits aggregate mutation when $label",
        async ({ pathChanged, stepChanged }) => {
          const owner = user();

          const originalPath = await seedPath(owner, {
            version: 7,
            totalSteps: 1,
            eventSequence: 2,
          });

          const originalStep = await seedStep(owner, {
            version: 3,
          });

          const parentReference = pathReference(owner);
          const childReference = stepReference(owner);

          const beforePath = await parentReference.get();
          const beforeStep = await childReference.get();

          const result = await read(
            owner,
            async (context) => {
              const loaded =
                await loadGrowthPathStepMutationTarget(
                  context,
                  {
                    pathId: PATH_ID,
                    expectedPathVersion: 7,
                    entityId: STEP_ID,
                    expectedVersion: 3,
                  },
                );

              const prepared =
                prepareGrowthPathStepMutation(
                  {
                    userId: owner,
                    timestamp: MUTATION_TIMESTAMP,
                  },
                  {
                    path: loaded.path,
                    step: loaded.step,

                    pathCandidate: {
                      ...loaded.path.entity,
                      ...(pathChanged
                        ? {
                            description:
                              "Updated parent description",
                          }
                        : {}),
                    },

                    stepCandidate: {
                      ...loaded.step.entity,
                      ...(stepChanged
                        ? {
                            description:
                              "Updated step description",
                          }
                        : {}),
                    },

                    expectedPathVersion: 7,
                    expectedStepVersion: 3,
                  },
                );

              if (prepared.path.document !== null) {
                context.transaction.set(
                  loaded.path.reference,
                  prepared.path.document,
                );
              }

              if (prepared.step.document !== null) {
                context.transaction.set(
                  loaded.step.reference,
                  prepared.step.document,
                );
              }

              return prepared;
            },
          );

          const aggregateChanged =
            pathChanged || stepChanged;

          const expectedPath = {
            ...originalPath,

            ...(pathChanged
              ? {
                  description:
                    "Updated parent description",
                }
              : {}),

            version: aggregateChanged ? 8 : 7,

            updatedAt: aggregateChanged
              ? MUTATION_TIMESTAMP
              : originalPath.updatedAt,
          };

          const expectedStep = {
            ...originalStep,

            ...(stepChanged
              ? {
                  description:
                    "Updated step description",
                }
              : {}),

            version: stepChanged ? 4 : 3,

            updatedAt: stepChanged
              ? MUTATION_TIMESTAMP
              : originalStep.updatedAt,
          };

          expect(result.changed).toBe(aggregateChanged);

          expect(result.path.changed)
            .toBe(aggregateChanged);

          expect(result.step.changed)
            .toBe(stepChanged);

          expect(result.path.entity)
            .toStrictEqual(expectedPath);

          expect(result.step.entity)
            .toStrictEqual(expectedStep);

          expect(result.path.document).toStrictEqual(
            aggregateChanged ? expectedPath : null,
          );

          expect(result.step.document).toStrictEqual(
            stepChanged ? expectedStep : null,
          );

          const afterPath = await parentReference.get();
          const afterStep = await childReference.get();

          expect(afterPath.data())
            .toStrictEqual(expectedPath);

          expect(afterStep.data())
            .toStrictEqual(expectedStep);

          expect(
            afterPath.updateTime?.isEqual(
              beforePath.updateTime!,
            ),
          ).toBe(!aggregateChanged);

          expect(
            afterStep.updateTime?.isEqual(
              beforeStep.updateTime!,
            ),
          ).toBe(!stepChanged);
        },
      );

      /* ---------------------------------------------------
         Step creation
      --------------------------------------------------- */

      it("commits a new step and advances its parent atomically", async () => {
        const owner = user();

        const originalPath = await seedPath(owner, {
          version: 7,
        });

        const parentReference = pathReference(owner);
        const childReference = stepReference(owner);

        const beforePath = await parentReference.get();

        expect(
          (await childReference.get()).exists,
        ).toBe(false);

        const newStep = createStep(owner, {
          createdAt: MUTATION_TIMESTAMP,
          updatedAt: MUTATION_TIMESTAMP,
        });

        const result = await read(
          owner,
          async (context) => {
            const loaded =
              await loadGrowthPathParentMutationTarget(
                context,
                {
                  pathId: PATH_ID,
                  expectedPathVersion: 7,
                },
              );

            const prepared =
              prepareGrowthPathStepCreation(
                {
                  userId: owner,
                  timestamp: MUTATION_TIMESTAMP,
                },
                {
                  path: loaded,

                  pathCandidate: {
                    ...loaded.entity,
                    totalSteps: 1,
                    eventSequence: 2,
                  },

                  stepId: STEP_ID,
                  stepCandidate: newStep,
                  expectedPathVersion: 7,
                },
              );

            context.transaction.set(
              loaded.reference,
              prepared.path.document,
            );

            context.transaction.create(
              childReference,
              prepared.step.document,
            );

            return prepared;
          },
        );

        const expectedPath = {
          ...originalPath,
          totalSteps: 1,
          eventSequence: 2,
          version: 8,
          updatedAt: MUTATION_TIMESTAMP,
        };

        expect(result.changed).toBe(true);
        expect(result.path.changed).toBe(true);
        expect(result.step.changed).toBe(true);

        expect(result.path.entity)
          .toStrictEqual(expectedPath);

        expect(result.step.entity)
          .toStrictEqual(newStep);

        const afterPath = await parentReference.get();
        const afterStep = await childReference.get();

        expect(afterPath.data())
          .toStrictEqual(expectedPath);

        expect(afterStep.data())
          .toStrictEqual(newStep);

        expect(
          afterPath.updateTime?.isEqual(
            beforePath.updateTime!,
          ),
        ).toBe(false);

        expect(
          afterPath.updateTime?.isEqual(
            afterStep.updateTime!,
          ),
        ).toBe(true);

        expect(
          (await steps(owner)).map(
            ({ entity }) => entity,
          ),
        ).toStrictEqual([newStep]);
      });
    });


    /* =====================================================
       Transactional rejection and version exhaustion
    ===================================================== */

    describe("Transactional path mutation rejection", () => {
      const MUTATION_TIMESTAMP =
        "2026-12-16T13:00:00.000Z";

      const MAX_VERSION = Number.MAX_SAFE_INTEGER;

      function pathReference(
        owner: string,
        id = PATH_ID,
      ) {
        return collection(
          owner,
          COLLECTIONS.GROWTH_PATHS,
        ).doc(id);
      }

      function stepReference(
        owner: string,
        id = STEP_ID,
      ) {
        return collection(
          owner,
          COLLECTIONS.GROWTH_PATH_STEPS,
        ).doc(id);
      }

      async function expectStandaloneRejection(
        owner: string,
        expectedVersion: number,
        code: string,
      ): Promise<void> {
        const reference = pathReference(owner);
        const before = await reference.get();

        await expect(
          read(owner, async (context) => {
            const loaded =
              await loadGrowthPathMutationTarget(
                context,
                {
                  entityId: PATH_ID,
                  expectedVersion,
                },
              );

            const prepared =
              prepareGrowthPathMutation(
                {
                  userId: owner,
                  timestamp: MUTATION_TIMESTAMP,
                },
                {
                  loaded,
                  candidate: {
                    ...loaded.entity,
                    description: "Rejected update",
                  },
                  expectedVersion,
                },
              );

            if (prepared.document !== null) {
              context.transaction.set(
                loaded.reference,
                prepared.document,
              );
            }

            return prepared;
          }),
        ).rejects.toMatchObject({ code });

        const after = await reference.get();

        expect(after.exists).toBe(true);
        expect(after.data()).toStrictEqual(before.data());

        expect(
          after.updateTime?.isEqual(before.updateTime!),
        ).toBe(true);
      }

      async function expectAggregateRejection(
        owner: string,
        expectedPathVersion: number,
        expectedStepVersion: number,
        code: string,
        stepChanged = true,
      ): Promise<void> {
        const parentReference = pathReference(owner);
        const childReference = stepReference(owner);

        const beforePath = await parentReference.get();
        const beforeStep = await childReference.get();

        await expect(
          read(owner, async (context) => {
            const loaded =
              await loadGrowthPathStepMutationTarget(
                context,
                {
                  pathId: PATH_ID,
                  expectedPathVersion,
                  entityId: STEP_ID,
                  expectedVersion: expectedStepVersion,
                },
              );

            const prepared =
              prepareGrowthPathStepMutation(
                {
                  userId: owner,
                  timestamp: MUTATION_TIMESTAMP,
                },
                {
                  path: loaded.path,
                  step: loaded.step,

                  pathCandidate: {
                    ...loaded.path.entity,
                    description: "Rejected parent update",
                  },

                  stepCandidate: {
                    ...loaded.step.entity,
                    ...(stepChanged
                      ? {
                          description: "Rejected step update",
                        }
                      : {}),
                  },

                  expectedPathVersion,
                  expectedStepVersion,
                },
              );

            if (prepared.path.document !== null) {
              context.transaction.set(
                loaded.path.reference,
                prepared.path.document,
              );
            }

            if (prepared.step.document !== null) {
              context.transaction.set(
                loaded.step.reference,
                prepared.step.document,
              );
            }

            return prepared;
          }),
        ).rejects.toMatchObject({ code });

        const afterPath = await parentReference.get();
        const afterStep = await childReference.get();

        expect(afterPath.exists).toBe(true);
        expect(afterStep.exists).toBe(true);

        expect(afterPath.data())
          .toStrictEqual(beforePath.data());

        expect(afterStep.data())
          .toStrictEqual(beforeStep.data());

        expect(
          afterPath.updateTime?.isEqual(
            beforePath.updateTime!,
          ),
        ).toBe(true);

        expect(
          afterStep.updateTime?.isEqual(
            beforeStep.updateTime!,
          ),
        ).toBe(true);
      }

      async function expectCreationRejection(
        owner: string,
        expectedPathVersion: number,
        code: string,
      ): Promise<void> {
        const parentReference = pathReference(owner);
        const childReference = stepReference(owner);

        const beforePath = await parentReference.get();

        expect(
          (await childReference.get()).exists,
        ).toBe(false);

        await expect(
          read(owner, async (context) => {
            const loaded =
              await loadGrowthPathParentMutationTarget(
                context,
                {
                  pathId: PATH_ID,
                  expectedPathVersion,
                },
              );

            const prepared =
              prepareGrowthPathStepCreation(
                {
                  userId: owner,
                  timestamp: MUTATION_TIMESTAMP,
                },
                {
                  path: loaded,

                  pathCandidate: {
                    ...loaded.entity,
                    totalSteps: 1,
                    eventSequence: 2,
                  },

                  stepId: STEP_ID,

                  stepCandidate: createStep(owner, {
                    createdAt: MUTATION_TIMESTAMP,
                    updatedAt: MUTATION_TIMESTAMP,
                  }),

                  expectedPathVersion,
                },
              );

            context.transaction.set(
              loaded.reference,
              prepared.path.document,
            );

            context.transaction.create(
              childReference,
              prepared.step.document,
            );

            return prepared;
          }),
        ).rejects.toMatchObject({ code });

        const afterPath = await parentReference.get();

        expect(afterPath.data())
          .toStrictEqual(beforePath.data());

        expect(
          afterPath.updateTime?.isEqual(
            beforePath.updateTime!,
          ),
        ).toBe(true);

        expect(
          (await childReference.get()).exists,
        ).toBe(false);
      }

      /* ---------------------------------------------------
         Standalone version rejection
      --------------------------------------------------- */

      it.each([
        [7, 6],
        [7, 8],
        [MAX_VERSION, MAX_VERSION - 1],
      ])(
        "rejects stored path version %i with expected version %i",
        async (version, expectedVersion) => {
          const owner = user();

          await seedPath(owner, { version });

          await expectStandaloneRejection(
            owner,
            expectedVersion,
            "VERSION_CONFLICT",
          );
        },
      );

      it("rejects standalone version exhaustion without writes", async () => {
        const owner = user();

        await seedPath(owner, {
          version: MAX_VERSION,
        });

        await expectStandaloneRejection(
          owner,
          MAX_VERSION,
          "LIMIT_EXCEEDED",
        );
      });

      /* ---------------------------------------------------
         Aggregate version rejection
      --------------------------------------------------- */

      it.each([
        [6, 3],
        [7, 2],
        [6, 2],
      ])(
        "rejects aggregate expected versions %i and %i",
        async (expectedPathVersion, expectedStepVersion) => {
          const owner = user();

          await seedPath(owner, {
            version: 7,
            totalSteps: 1,
            eventSequence: 2,
          });

          await seedStep(owner, {
            version: 3,
          });

          await expectAggregateRejection(
            owner,
            expectedPathVersion,
            expectedStepVersion,
            "VERSION_CONFLICT",
          );
        },
      );

      it.each([
        [MAX_VERSION, 3],
        [7, MAX_VERSION],
        [MAX_VERSION, MAX_VERSION],
      ])(
        "rejects aggregate exhaustion at versions %i and %i",
        async (pathVersion, stepVersion) => {
          const owner = user();

          await seedPath(owner, {
            version: pathVersion,
            totalSteps: 1,
            eventSequence: 2,
          });

          await seedStep(owner, {
            version: stepVersion,
          });

          await expectAggregateRejection(
            owner,
            pathVersion,
            stepVersion,
            "LIMIT_EXCEEDED",
          );
        },
      );

      /* ---------------------------------------------------
         Creation version rejection
      --------------------------------------------------- */

      it("rejects step creation when the parent version is exhausted", async () => {
        const owner = user();

        await seedPath(owner, {
          version: MAX_VERSION,
        });

        await expectCreationRejection(
          owner,
          MAX_VERSION,
          "LIMIT_EXCEEDED",
        );
      });

      it.each([6, 8])(
        "rejects step creation with expected parent version %i",
        async (expectedPathVersion) => {
          const owner = user();

          await seedPath(owner, {
            version: 7,
          });

          await expectCreationRejection(
            owner,
            expectedPathVersion,
            "VERSION_CONFLICT",
          );
        },
      );

      /* ---------------------------------------------------
         Parent membership and ownership isolation
      --------------------------------------------------- */

      it("rejects a step belonging to a different parent without writes", async () => {
        const owner = user();

        await seedPath(owner, {
          version: 7,
        });

        await seedPath(owner, {
          id: "path-2",
          totalSteps: 1,
          eventSequence: 2,
        });

        await seedStep(owner, {
          version: 3,
          pathId: "path-2",
        });

        const unrelatedReference =
          pathReference(owner, "path-2");

        const before = await unrelatedReference.get();

        await expectAggregateRejection(
          owner,
          7,
          3,
          "NOT_FOUND",
        );

        const after = await unrelatedReference.get();

        expect(after.data())
          .toStrictEqual(before.data());

        expect(
          after.updateTime?.isEqual(before.updateTime!),
        ).toBe(true);
      });

      it("cannot mutate a path belonging exclusively to another owner", async () => {
        const owner = user();
        const otherOwner = user();

        await seedPath(owner);

        const reference = pathReference(owner);
        const before = await reference.get();

        await expect(
          read(otherOwner, async (context) => {
            const loaded =
              await loadGrowthPathMutationTarget(
                context,
                {
                  entityId: PATH_ID,
                  expectedVersion: 1,
                },
              );

            const prepared =
              prepareGrowthPathMutation(
                {
                  userId: otherOwner,
                  timestamp: MUTATION_TIMESTAMP,
                },
                {
                  loaded,
                  candidate: {
                    ...loaded.entity,
                    description: "Unauthorized update",
                  },
                  expectedVersion: 1,
                },
              );

            if (prepared.document !== null) {
              context.transaction.set(
                loaded.reference,
                prepared.document,
              );
            }

            return prepared;
          }),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });

        const after = await reference.get();

        expect(after.data())
          .toStrictEqual(before.data());

        expect(
          after.updateTime?.isEqual(before.updateTime!),
        ).toBe(true);

        expect(
          (await pathReference(otherOwner).get()).exists,
        ).toBe(false);
      });
    });


    /* =====================================================
       Native concurrent standalone path mutations

       Transactional writes are test-only.
    ===================================================== */

    describe("Concurrent standalone path mutations", () => {
      const MUTATION_TIMESTAMP =
        "2026-12-16T13:00:00.000Z";

      const RECOVERY_TIMESTAMP =
        "2026-12-16T14:00:00.000Z";

      function reference(
        owner: string,
        id = PATH_ID,
      ) {
        return collection(
          owner,
          COLLECTIONS.GROWTH_PATHS,
        ).doc(id);
      }

      function mutate(
        owner: string,
        expectedVersion: number,
        description: string,
        id = PATH_ID,
        timestamp = MUTATION_TIMESTAMP,
      ) {
        return read(owner, async (context) => {
          const loaded =
            await loadGrowthPathMutationTarget(
              context,
              {
                entityId: id,
                expectedVersion,
              },
            );

          const prepared =
            prepareGrowthPathMutation(
              {
                userId: owner,
                timestamp,
              },
              {
                loaded,

                candidate: {
                  ...loaded.entity,
                  description,
                },

                expectedVersion,
              },
            );

          if (prepared.document !== null) {
            context.transaction.set(
              loaded.reference,
              prepared.document,
            );
          }

          return prepared;
        });
      }

      async function expectSingleWinner(
        owner: string,
        version: number,
        descriptions: readonly string[],
      ): Promise<GrowthPath> {
        const original = await seedPath(owner, {
          version,
        });

        const documentReference = reference(owner);
        const before = await documentReference.get();

        const outcomes = await Promise.allSettled(
          descriptions.map((description) =>
            mutate(
              owner,
              version,
              description,
            ),
          ),
        );

        const winners = outcomes.filter(
          (outcome) => outcome.status === "fulfilled",
        );

        const losers = outcomes.filter(
          (outcome) => outcome.status === "rejected",
        );

        expect(winners).toHaveLength(1);

        expect(losers).toHaveLength(
          descriptions.length - 1,
        );

        for (const loser of losers) {
          expect(loser.reason).toMatchObject({
            code: "VERSION_CONFLICT",
          });
        }

        const winnerIndex = outcomes.findIndex(
          (outcome) => outcome.status === "fulfilled",
        );

        const winner = winners[0];

        const expected = {
          ...original,
          description: descriptions[winnerIndex],
          version: version + 1,
          updatedAt: MUTATION_TIMESTAMP,
        };

        expect(winner.value.changed).toBe(true);

        expect(winner.value.entity)
          .toStrictEqual(expected);

        expect(winner.value.document)
          .toStrictEqual(expected);

        const after = await documentReference.get();

        expect(after.data())
          .toStrictEqual(expected);

        expect(
          after.updateTime?.isEqual(
            before.updateTime!,
          ),
        ).toBe(false);

        expect(
          (await path(owner)).entity,
        ).toStrictEqual(expected);

        const snapshot = await collection(
          owner,
          COLLECTIONS.GROWTH_PATHS,
        ).get();

        expect(snapshot.size).toBe(1);

        return expected;
      }

      /* ---------------------------------------------------
         Two competing mutations
      --------------------------------------------------- */

      it.each([
        1,
        7,
        Number.MAX_SAFE_INTEGER - 1,
      ])(
        "allows one competing mutation from version %i",
        async (version) => {
          const owner = user();

          await expectSingleWinner(
            owner,
            version,
            [
              "First competing description",
              "Second competing description",
            ],
          );
        },
        60000,
      );

      /* ---------------------------------------------------
         Multiple competing mutations
      --------------------------------------------------- */

      it.each([3, 5, 10])(
        "allows exactly one winner among %i competing mutations",
        async (count) => {
          const owner = user();

          await expectSingleWinner(
            owner,
            7,
            Array.from(
              { length: count },
              (_, index) =>
                `Competing description ${index}`,
            ),
          );
        },
        60000,
      );

      /* ---------------------------------------------------
         Identical meaningful mutations
      --------------------------------------------------- */

      it("rejects stale identical mutations without receipt replay", async () => {
        const owner = user();

        await expectSingleWinner(
          owner,
          7,
          [
            "Identical description",
            "Identical description",
          ],
        );
      }, 60000);

      /* ---------------------------------------------------
         Concurrent canonical no-ops
      --------------------------------------------------- */

      it.each([
        1,
        7,
        Number.MAX_SAFE_INTEGER,
      ])(
        "preserves version %i during concurrent canonical no-ops",
        async (version) => {
          const owner = user();

          const original = await seedPath(owner, {
            version,
            description: "Existing description",
          });

          const documentReference = reference(owner);
          const before = await documentReference.get();

          const outcomes = await Promise.allSettled([
            mutate(
              owner,
              version,
              "Existing description",
            ),
            mutate(
              owner,
              version,
              "  Existing description",
            ),
            mutate(
              owner,
              version,
              "Existing description  ",
            ),
          ]);

          expect(
            outcomes.every(
              (outcome) =>
                outcome.status === "fulfilled",
            ),
          ).toBe(true);

          for (const outcome of outcomes) {
            if (outcome.status !== "fulfilled") {
              throw outcome.reason;
            }

            expect(outcome.value.changed).toBe(false);
            expect(outcome.value.document).toBeNull();

            expect(outcome.value.entity)
              .toStrictEqual(original);
          }

          const after = await documentReference.get();

          expect(after.data())
            .toStrictEqual(original);

          expect(
            after.updateTime?.isEqual(
              before.updateTime!,
            ),
          ).toBe(true);
        },
        60000,
      );

      /* ---------------------------------------------------
         Independent path mutations
      --------------------------------------------------- */

      it("commits independent concurrent paths for one owner", async () => {
        const owner = user();

        const originals = await Promise.all([
          seedPath(owner, {
            id: PATH_ID,
            version: 3,
          }),
          seedPath(owner, {
            id: "path-2",
            version: 7,
          }),
        ]);

        const results = await Promise.all([
          mutate(
            owner,
            3,
            "First path update",
            PATH_ID,
          ),
          mutate(
            owner,
            7,
            "Second path update",
            "path-2",
          ),
        ]);

        const expected = [
          {
            ...originals[0],
            description: "First path update",
            version: 4,
            updatedAt: MUTATION_TIMESTAMP,
          },
          {
            ...originals[1],
            description: "Second path update",
            version: 8,
            updatedAt: MUTATION_TIMESTAMP,
          },
        ];

        for (const [index, result] of results.entries()) {
          expect(result.changed).toBe(true);

          expect(result.entity)
            .toStrictEqual(expected[index]);

          expect(result.document)
            .toStrictEqual(expected[index]);

          expect(
            (await reference(
              owner,
              expected[index].id,
            ).get()).data(),
          ).toStrictEqual(expected[index]);
        }
      }, 60000);

      /* ---------------------------------------------------
         Independent owner mutations
      --------------------------------------------------- */

      it("isolates concurrent mutations with identical IDs across owners", async () => {
        const owners = [user(), user()];

        const originals = await Promise.all(
          owners.map((owner) =>
            seedPath(owner, {
              version: 7,
            }),
          ),
        );

        const results = await Promise.all(
          owners.map((owner, index) =>
            mutate(
              owner,
              7,
              `Owner ${index} update`,
            ),
          ),
        );

        for (const [index, result] of results.entries()) {
          const expected = {
            ...originals[index],
            description: `Owner ${index} update`,
            version: 8,
            updatedAt: MUTATION_TIMESTAMP,
          };

          expect(result.changed).toBe(true);

          expect(result.entity)
            .toStrictEqual(expected);

          expect(result.document)
            .toStrictEqual(expected);

          expect(
            (await reference(owners[index]).get()).data(),
          ).toStrictEqual(expected);
        }
      }, 60000);

      /* ---------------------------------------------------
         Recovery after contention
      --------------------------------------------------- */

      it("accepts a subsequent mutation using the committed winner version", async () => {
        const owner = user();

        const winner = await expectSingleWinner(
          owner,
          7,
          [
            "First competing update",
            "Second competing update",
          ],
        );

        expect(winner.version).toBe(8);

        const documentReference = reference(owner);
        const before = await documentReference.get();

        await expect(
          mutate(
            owner,
            7,
            "Stale recovery attempt",
          ),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

        const afterRejection =
          await documentReference.get();

        expect(afterRejection.data())
          .toStrictEqual(winner);

        expect(
          afterRejection.updateTime?.isEqual(
            before.updateTime!,
          ),
        ).toBe(true);

        const recovered = await mutate(
          owner,
          winner.version,
          "Successful recovery",
          PATH_ID,
          RECOVERY_TIMESTAMP,
        );

        const expected = {
          ...winner,
          description: "Successful recovery",
          version: 9,
          updatedAt: RECOVERY_TIMESTAMP,
        };

        expect(recovered.changed).toBe(true);

        expect(recovered.entity)
          .toStrictEqual(expected);

        expect(recovered.document)
          .toStrictEqual(expected);

        expect(
          (await documentReference.get()).data(),
        ).toStrictEqual(expected);
      }, 60000);
    });


    /* =====================================================
       Native concurrent path aggregate mutations

       Transactional writes are test-only.
    ===================================================== */

    describe("Concurrent path aggregate mutations", () => {
      const MUTATION_TIMESTAMP =
        "2026-12-16T13:00:00.000Z";

      const RECOVERY_TIMESTAMP =
        "2026-12-16T14:00:00.000Z";

      function pathReference(
        owner: string,
        id = PATH_ID,
      ) {
        return collection(
          owner,
          COLLECTIONS.GROWTH_PATHS,
        ).doc(id);
      }

      function stepReference(
        owner: string,
        id = STEP_ID,
      ) {
        return collection(
          owner,
          COLLECTIONS.GROWTH_PATH_STEPS,
        ).doc(id);
      }

      interface StepMutation {
        readonly stepId: string;
        readonly description: string;
        readonly expectedStepVersion: number;
      }

      function mutateStep(
        owner: string,
        expectedPathVersion: number,
        mutation: StepMutation,
        pathId = PATH_ID,
        timestamp = MUTATION_TIMESTAMP,
      ) {
        return read(owner, async (context) => {
          const loaded =
            await loadGrowthPathStepMutationTarget(
              context,
              {
                pathId,
                expectedPathVersion,
                entityId: mutation.stepId,
                expectedVersion:
                  mutation.expectedStepVersion,
              },
            );

          const prepared =
            prepareGrowthPathStepMutation(
              {
                userId: owner,
                timestamp,
              },
              {
                path: loaded.path,
                step: loaded.step,

                pathCandidate: {
                  ...loaded.path.entity,
                },

                stepCandidate: {
                  ...loaded.step.entity,
                  description: mutation.description,
                },

                expectedPathVersion,

                expectedStepVersion:
                  mutation.expectedStepVersion,
              },
            );

          if (prepared.path.document !== null) {
            context.transaction.set(
              loaded.path.reference,
              prepared.path.document,
            );
          }

          if (prepared.step.document !== null) {
            context.transaction.set(
              loaded.step.reference,
              prepared.step.document,
            );
          }

          return prepared;
        });
      }

      function mutateParent(
        owner: string,
        expectedVersion: number,
        description: string,
      ) {
        return read(owner, async (context) => {
          const loaded =
            await loadGrowthPathMutationTarget(
              context,
              {
                entityId: PATH_ID,
                expectedVersion,
              },
            );

          const prepared =
            prepareGrowthPathMutation(
              {
                userId: owner,
                timestamp: MUTATION_TIMESTAMP,
              },
              {
                loaded,

                candidate: {
                  ...loaded.entity,
                  description,
                },

                expectedVersion,
              },
            );

          if (prepared.document !== null) {
            context.transaction.set(
              loaded.reference,
              prepared.document,
            );
          }

          return prepared;
        });
      }

      async function expectSingleAggregateWinner(
        owner: string,
        pathVersion: number,
        originals: readonly GrowthPathStep[],
        mutations: readonly StepMutation[],
      ) {
        const originalPath = await seedPath(owner, {
          version: pathVersion,
          totalSteps: originals.length,
          eventSequence: originals.length + 1,
        });

        for (const original of originals) {
          await stepReference(
            owner,
            original.id,
          ).set(original);
        }

        const parentReference = pathReference(owner);
        const beforePath = await parentReference.get();

        const beforeSteps = await Promise.all(
          originals.map((original) =>
            stepReference(
              owner,
              original.id,
            ).get(),
          ),
        );

        const outcomes = await Promise.allSettled(
          mutations.map((mutation) =>
            mutateStep(
              owner,
              pathVersion,
              mutation,
            ),
          ),
        );

        const winners = outcomes.filter(
          (outcome) => outcome.status === "fulfilled",
        );

        const losers = outcomes.filter(
          (outcome) => outcome.status === "rejected",
        );

        expect(winners).toHaveLength(1);

        expect(losers).toHaveLength(
          mutations.length - 1,
        );

        for (const loser of losers) {
          expect(loser.reason).toMatchObject({
            code: "VERSION_CONFLICT",
          });
        }

        const winnerIndex = outcomes.findIndex(
          (outcome) => outcome.status === "fulfilled",
        );

        const winningMutation = mutations[winnerIndex];
        const winner = winners[0].value;

        const expectedPath = {
          ...originalPath,
          version: pathVersion + 1,
          updatedAt: MUTATION_TIMESTAMP,
        };

        expect(winner.changed).toBe(true);
        expect(winner.path.changed).toBe(true);
        expect(winner.step.changed).toBe(true);

        expect(winner.path.entity)
          .toStrictEqual(expectedPath);

        expect(winner.path.document)
          .toStrictEqual(expectedPath);

        const afterPath = await parentReference.get();

        expect(afterPath.data())
          .toStrictEqual(expectedPath);

        expect(
          afterPath.updateTime?.isEqual(
            beforePath.updateTime!,
          ),
        ).toBe(false);

        for (const [index, original] of originals.entries()) {
          const changed =
            original.id === winningMutation.stepId;

          const expected = changed
            ? {
                ...original,
                description: winningMutation.description,
                version: original.version + 1,
                updatedAt: MUTATION_TIMESTAMP,
              }
            : original;

          const after = await stepReference(
            owner,
            original.id,
          ).get();

          expect(after.data())
            .toStrictEqual(expected);

          expect(
            after.updateTime?.isEqual(
              beforeSteps[index].updateTime!,
            ),
          ).toBe(!changed);

          if (changed) {
            expect(winner.step.entity)
              .toStrictEqual(expected);

            expect(winner.step.document)
              .toStrictEqual(expected);

            expect(
              after.updateTime?.isEqual(
                afterPath.updateTime!,
              ),
            ).toBe(true);
          }
        }

        expect(
          await steps(owner),
        ).toHaveLength(originals.length);

        return {
          path: expectedPath,
          winningMutation,
        };
      }

      /* ---------------------------------------------------
         Same-step contention
      --------------------------------------------------- */

      it.each([
        [1, 1],
        [7, 3],
        [
          Number.MAX_SAFE_INTEGER - 1,
          Number.MAX_SAFE_INTEGER - 1,
        ],
      ])(
        "allows one same-step mutation at versions %i and %i",
        async (pathVersion, stepVersion) => {
          const owner = user();

          await expectSingleAggregateWinner(
            owner,
            pathVersion,
            [
              createStep(owner, {
                version: stepVersion,
              }),
            ],
            [
              {
                stepId: STEP_ID,
                description: "First competing update",
                expectedStepVersion: stepVersion,
              },
              {
                stepId: STEP_ID,
                description: "Second competing update",
                expectedStepVersion: stepVersion,
              },
            ],
          );
        },
        60000,
      );

      /* ---------------------------------------------------
         Sibling contention
      --------------------------------------------------- */

      it.each([2, 3, 5])(
        "allows one mutation among %i competing siblings",
        async (count) => {
          const owner = user();

          const originals = Array.from(
            { length: count },
            (_, index) =>
              createStep(owner, {
                id: `step-${index + 1}`,
                order: index,
                version: index + 3,
              }),
          );

          await expectSingleAggregateWinner(
            owner,
            7,
            originals,
            originals.map((original, index) => ({
              stepId: original.id,
              description: `Sibling update ${index}`,
              expectedStepVersion: original.version,
            })),
          );
        },
        60000,
      );

      /* ---------------------------------------------------
         Parent versus child contention
      --------------------------------------------------- */

      it.each([1, 7])(
        "serializes competing parent and child mutations at version %i",
        async (pathVersion) => {
          const owner = user();

          const originalPath = await seedPath(owner, {
            version: pathVersion,
            totalSteps: 1,
            eventSequence: 2,
          });

          const originalStep = await seedStep(owner, {
            version: 3,
          });

          const childReference = stepReference(owner);
          const beforeStep = await childReference.get();

          const outcomes = await Promise.allSettled([
            mutateParent(
              owner,
              pathVersion,
              "Competing parent update",
            ),

            mutateStep(
              owner,
              pathVersion,
              {
                stepId: STEP_ID,
                description: "Competing child update",
                expectedStepVersion: 3,
              },
            ),
          ] as const);

          const parentOutcome = outcomes[0];
          const childOutcome = outcomes[1];

          const parentWon =
            parentOutcome.status === "fulfilled";

          const childWon =
            childOutcome.status === "fulfilled";

          expect(Number(parentWon) + Number(childWon))
            .toBe(1);

          for (const outcome of outcomes) {
            if (outcome.status === "rejected") {
              expect(outcome.reason).toMatchObject({
                code: "VERSION_CONFLICT",
              });
            }
          }

          const expectedPath = {
            ...originalPath,

            ...(parentWon
              ? {
                  description: "Competing parent update",
                }
              : {}),

            version: pathVersion + 1,
            updatedAt: MUTATION_TIMESTAMP,
          };

          const expectedStep = childWon
            ? {
                ...originalStep,
                description: "Competing child update",
                version: 4,
                updatedAt: MUTATION_TIMESTAMP,
              }
            : originalStep;

          const afterPath =
            await pathReference(owner).get();

          const afterStep = await childReference.get();

          expect(afterPath.data())
            .toStrictEqual(expectedPath);

          expect(afterStep.data())
            .toStrictEqual(expectedStep);

          expect(
            afterStep.updateTime?.isEqual(
              beforeStep.updateTime!,
            ),
          ).toBe(parentWon);

          if (parentOutcome.status === "fulfilled") {
            expect(parentOutcome.value.changed).toBe(true);

            expect(parentOutcome.value.entity)
              .toStrictEqual(expectedPath);
          }

          if (childOutcome.status === "fulfilled") {
            expect(childOutcome.value.changed).toBe(true);

            expect(childOutcome.value.path.entity)
              .toStrictEqual(expectedPath);

            expect(childOutcome.value.step.entity)
              .toStrictEqual(expectedStep);

            expect(
              afterStep.updateTime?.isEqual(
                afterPath.updateTime!,
              ),
            ).toBe(true);
          }
        },
        60000,
      );

      /* ---------------------------------------------------
         Concurrent aggregate no-ops
      --------------------------------------------------- */

      it.each([
        [7, 3],
        [
          Number.MAX_SAFE_INTEGER,
          Number.MAX_SAFE_INTEGER,
        ],
      ])(
        "preserves aggregate versions %i and %i during concurrent no-ops",
        async (pathVersion, stepVersion) => {
          const owner = user();

          const originalPath = await seedPath(owner, {
            version: pathVersion,
            totalSteps: 1,
            eventSequence: 2,
          });

          const originalStep = await seedStep(owner, {
            version: stepVersion,
            description: "Existing description",
          });

          const parentReference = pathReference(owner);
          const childReference = stepReference(owner);

          const beforePath = await parentReference.get();
          const beforeStep = await childReference.get();

          const outcomes = await Promise.allSettled(
            [
              "Existing description",
              "  Existing description",
              "Existing description  ",
            ].map((description) =>
              mutateStep(
                owner,
                pathVersion,
                {
                  stepId: STEP_ID,
                  description,
                  expectedStepVersion: stepVersion,
                },
              ),
            ),
          );

          for (const outcome of outcomes) {
            expect(outcome.status).toBe("fulfilled");

            if (outcome.status !== "fulfilled") {
              throw outcome.reason;
            }

            const result = outcome.value;

            expect(result.changed).toBe(false);
            expect(result.path.changed).toBe(false);
            expect(result.step.changed).toBe(false);

            expect(result.path.document).toBeNull();
            expect(result.step.document).toBeNull();

            expect(result.path.entity)
              .toStrictEqual(originalPath);

            expect(result.step.entity)
              .toStrictEqual(originalStep);
          }

          const afterPath = await parentReference.get();
          const afterStep = await childReference.get();

          expect(afterPath.data())
            .toStrictEqual(originalPath);

          expect(afterStep.data())
            .toStrictEqual(originalStep);

          expect(
            afterPath.updateTime?.isEqual(
              beforePath.updateTime!,
            ),
          ).toBe(true);

          expect(
            afterStep.updateTime?.isEqual(
              beforeStep.updateTime!,
            ),
          ).toBe(true);
        },
        60000,
      );

      /* ---------------------------------------------------
         Independent aggregates
      --------------------------------------------------- */

      it("commits concurrent child mutations belonging to independent parents", async () => {
        const owner = user();

        const parents = [
          await seedPath(owner, {
            version: 7,
            totalSteps: 1,
            eventSequence: 2,
          }),

          await seedPath(owner, {
            id: "path-2",
            version: 9,
            totalSteps: 1,
            eventSequence: 2,
          }),
        ];

        const children = [
          await seedStep(owner, {
            version: 3,
          }),

          await seedStep(owner, {
            id: "step-2",
            pathId: "path-2",
            version: 5,
          }),
        ];

        const results = await Promise.all(
          parents.map((parent, index) =>
            mutateStep(
              owner,
              parent.version,
              {
                stepId: children[index].id,
                description: `Independent update ${index}`,
                expectedStepVersion:
                  children[index].version,
              },
              parent.id,
            ),
          ),
        );

        for (const [index, result] of results.entries()) {
          const expectedPath = {
            ...parents[index],
            version: parents[index].version + 1,
            updatedAt: MUTATION_TIMESTAMP,
          };

          const expectedStep = {
            ...children[index],
            description: `Independent update ${index}`,
            version: children[index].version + 1,
            updatedAt: MUTATION_TIMESTAMP,
          };

          expect(result.changed).toBe(true);

          expect(result.path.entity)
            .toStrictEqual(expectedPath);

          expect(result.step.entity)
            .toStrictEqual(expectedStep);

          const afterPath = await pathReference(
            owner,
            expectedPath.id,
          ).get();

          const afterStep = await stepReference(
            owner,
            expectedStep.id,
          ).get();

          expect(afterPath.data())
            .toStrictEqual(expectedPath);

          expect(afterStep.data())
            .toStrictEqual(expectedStep);

          expect(
            afterPath.updateTime?.isEqual(
              afterStep.updateTime!,
            ),
          ).toBe(true);
        }
      }, 60000);

      /* ---------------------------------------------------
         Recovery following sibling contention
      --------------------------------------------------- */

      it("accepts a losing sibling mutation using the committed parent version", async () => {
        const owner = user();

        const originals = [
          createStep(owner, {
            id: STEP_ID,
            version: 3,
          }),

          createStep(owner, {
            id: "step-2",
            order: 1,
            version: 5,
          }),
        ];

        const mutations = originals.map(
          (original, index) => ({
            stepId: original.id,
            description: `Competing update ${index}`,
            expectedStepVersion: original.version,
          }),
        );

        const winner =
          await expectSingleAggregateWinner(
            owner,
            7,
            originals,
            mutations,
          );

        const losingMutation = mutations.find(
          (mutation) =>
            mutation.stepId !==
            winner.winningMutation.stepId,
        )!;

        const winningReference = stepReference(
          owner,
          winner.winningMutation.stepId,
        );

        const losingReference = stepReference(
          owner,
          losingMutation.stepId,
        );

        const beforeWinner = await winningReference.get();
        const beforeLoser = await losingReference.get();

        const beforePath =
          await pathReference(owner).get();

        await expect(
          mutateStep(
            owner,
            7,
            losingMutation,
          ),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

        expect(
          (await pathReference(owner).get())
            .updateTime?.isEqual(
              beforePath.updateTime!,
            ),
        ).toBe(true);

        expect(
          (await losingReference.get())
            .updateTime?.isEqual(
              beforeLoser.updateTime!,
            ),
        ).toBe(true);

        const recovered = await mutateStep(
          owner,
          winner.path.version,
          losingMutation,
          PATH_ID,
          RECOVERY_TIMESTAMP,
        );

        const expectedPath = {
          ...winner.path,
          version: 9,
          updatedAt: RECOVERY_TIMESTAMP,
        };

        const originalLoser = originals.find(
          (original) =>
            original.id === losingMutation.stepId,
        )!;

        const expectedStep = {
          ...originalLoser,
          description: losingMutation.description,
          version: originalLoser.version + 1,
          updatedAt: RECOVERY_TIMESTAMP,
        };

        expect(recovered.changed).toBe(true);

        expect(recovered.path.entity)
          .toStrictEqual(expectedPath);

        expect(recovered.step.entity)
          .toStrictEqual(expectedStep);

        const afterPath =
          await pathReference(owner).get();

        const afterWinner =
          await winningReference.get();

        const afterLoser =
          await losingReference.get();

        expect(afterPath.data())
          .toStrictEqual(expectedPath);

        expect(afterLoser.data())
          .toStrictEqual(expectedStep);

        expect(afterWinner.data())
          .toStrictEqual(beforeWinner.data());

        expect(
          afterWinner.updateTime?.isEqual(
            beforeWinner.updateTime!,
          ),
        ).toBe(true);

        expect(
          afterPath.updateTime?.isEqual(
            afterLoser.updateTime!,
          ),
        ).toBe(true);
      }, 60000);
    });


    /* =====================================================
       Native concurrent path step creation

       Transactional writes are test-only.
    ===================================================== */

    describe("Concurrent path step creation", () => {
      const MUTATION_TIMESTAMP =
        "2026-12-16T13:00:00.000Z";

      const RECOVERY_TIMESTAMP =
        "2026-12-16T14:00:00.000Z";

      function pathReference(
        owner: string,
        id = PATH_ID,
      ) {
        return collection(
          owner,
          COLLECTIONS.GROWTH_PATHS,
        ).doc(id);
      }

      function stepReference(
        owner: string,
        id = STEP_ID,
      ) {
        return collection(
          owner,
          COLLECTIONS.GROWTH_PATH_STEPS,
        ).doc(id);
      }

      interface CreationRequest {
        readonly stepId: string;
        readonly title: string;
      }

      function createChild(
        owner: string,
        expectedPathVersion: number,
        request: CreationRequest,
        pathId = PATH_ID,
        timestamp = MUTATION_TIMESTAMP,
      ) {
        return read(owner, async (context) => {
          const loaded =
            await loadGrowthPathParentMutationTarget(
              context,
              {
                pathId,
                expectedPathVersion,
              },
            );

          const candidate = createStep(owner, {
            id: request.stepId,
            pathId,
            title: request.title,
            order: loaded.entity.totalSteps,
            createdAt: timestamp,
            updatedAt: timestamp,
          });

          const prepared =
            prepareGrowthPathStepCreation(
              {
                userId: owner,
                timestamp,
              },
              {
                path: loaded,

                pathCandidate: {
                  ...loaded.entity,
                  totalSteps:
                    loaded.entity.totalSteps + 1,
                  eventSequence:
                    loaded.entity.eventSequence + 1,
                },

                stepId: request.stepId,
                stepCandidate: candidate,
                expectedPathVersion,
              },
            );

          context.transaction.set(
            loaded.reference,
            prepared.path.document,
          );

          context.transaction.create(
            stepReference(owner, request.stepId),
            prepared.step.document,
          );

          return prepared;
        });
      }

      function updateParent(
        owner: string,
        expectedVersion: number,
      ) {
        return read(owner, async (context) => {
          const loaded =
            await loadGrowthPathMutationTarget(
              context,
              {
                entityId: PATH_ID,
                expectedVersion,
              },
            );

          const prepared =
            prepareGrowthPathMutation(
              {
                userId: owner,
                timestamp: MUTATION_TIMESTAMP,
              },
              {
                loaded,

                candidate: {
                  ...loaded.entity,
                  description: "Concurrent parent update",
                },

                expectedVersion,
              },
            );

          if (prepared.document !== null) {
            context.transaction.set(
              loaded.reference,
              prepared.document,
            );
          }

          return prepared;
        });
      }

      function updateExistingChild(
        owner: string,
        expectedPathVersion: number,
        expectedStepVersion: number,
      ) {
        return read(owner, async (context) => {
          const loaded =
            await loadGrowthPathStepMutationTarget(
              context,
              {
                pathId: PATH_ID,
                expectedPathVersion,
                entityId: STEP_ID,
                expectedVersion: expectedStepVersion,
              },
            );

          const prepared =
            prepareGrowthPathStepMutation(
              {
                userId: owner,
                timestamp: MUTATION_TIMESTAMP,
              },
              {
                path: loaded.path,
                step: loaded.step,

                pathCandidate: {
                  ...loaded.path.entity,
                },

                stepCandidate: {
                  ...loaded.step.entity,
                  description: "Concurrent child update",
                },

                expectedPathVersion,
                expectedStepVersion,
              },
            );

          if (prepared.path.document !== null) {
            context.transaction.set(
              loaded.path.reference,
              prepared.path.document,
            );
          }

          if (prepared.step.document !== null) {
            context.transaction.set(
              loaded.step.reference,
              prepared.step.document,
            );
          }

          return prepared;
        });
      }

      async function expectSingleCreationWinner(
        owner: string,
        version: number,
        requests: readonly CreationRequest[],
      ) {
        const originalPath = await seedPath(owner, {
          version,
        });

        const parentReference = pathReference(owner);
        const beforePath = await parentReference.get();

        const uniqueIds = [
          ...new Set(
            requests.map((request) => request.stepId),
          ),
        ];

        for (const id of uniqueIds) {
          expect(
            (await stepReference(owner, id).get()).exists,
          ).toBe(false);
        }

        const outcomes = await Promise.allSettled(
          requests.map((request) =>
            createChild(
              owner,
              version,
              request,
            ),
          ),
        );

        const winners = outcomes.filter(
          (outcome) => outcome.status === "fulfilled",
        );

        const losers = outcomes.filter(
          (outcome) => outcome.status === "rejected",
        );

        expect(winners).toHaveLength(1);

        expect(losers).toHaveLength(
          requests.length - 1,
        );

        for (const loser of losers) {
          expect(loser.reason).toMatchObject({
            code: "VERSION_CONFLICT",
          });
        }

        const winnerIndex = outcomes.findIndex(
          (outcome) => outcome.status === "fulfilled",
        );

        const winningRequest = requests[winnerIndex];
        const winner = winners[0].value;

        const expectedPath = {
          ...originalPath,
          totalSteps: 1,
          eventSequence: 2,
          version: version + 1,
          updatedAt: MUTATION_TIMESTAMP,
        };

        const expectedStep = createStep(owner, {
          id: winningRequest.stepId,
          title: winningRequest.title,
          order: 0,
          createdAt: MUTATION_TIMESTAMP,
          updatedAt: MUTATION_TIMESTAMP,
        });

        expect(winner.changed).toBe(true);
        expect(winner.path.changed).toBe(true);
        expect(winner.step.changed).toBe(true);

        expect(winner.path.entity)
          .toStrictEqual(expectedPath);

        expect(winner.path.document)
          .toStrictEqual(expectedPath);

        expect(winner.step.entity)
          .toStrictEqual(expectedStep);

        expect(winner.step.document)
          .toStrictEqual(expectedStep);

        const afterPath = await parentReference.get();

        expect(afterPath.data())
          .toStrictEqual(expectedPath);

        expect(
          afterPath.updateTime?.isEqual(
            beforePath.updateTime!,
          ),
        ).toBe(false);

        for (const id of uniqueIds) {
          const after = await stepReference(
            owner,
            id,
          ).get();

          if (id === winningRequest.stepId) {
            expect(after.exists).toBe(true);

            expect(after.data())
              .toStrictEqual(expectedStep);

            expect(
              after.updateTime?.isEqual(
                afterPath.updateTime!,
              ),
            ).toBe(true);
          } else {
            expect(after.exists).toBe(false);
          }
        }

        expect(
          (await steps(owner)).map(
            ({ entity }) => entity,
          ),
        ).toStrictEqual([expectedStep]);

        const snapshot = await collection(
          owner,
          COLLECTIONS.GROWTH_PATH_STEPS,
        ).get();

        expect(snapshot.size).toBe(1);

        return {
          path: expectedPath,
          step: expectedStep,
          request: winningRequest,
        };
      }

      /* ---------------------------------------------------
         Identical child identifier contention
      --------------------------------------------------- */

      it.each([
        7,
        Number.MAX_SAFE_INTEGER - 1,
      ])(
        "allows one creation of the same child at parent version %i",
        async (version) => {
          const owner = user();

          await expectSingleCreationWinner(
            owner,
            version,
            [
              {
                stepId: STEP_ID,
                title: "First proposed step",
              },
              {
                stepId: STEP_ID,
                title: "Second proposed step",
              },
            ],
          );
        },
        60000,
      );

      /* ---------------------------------------------------
         Distinct child identifier contention
      --------------------------------------------------- */

      it.each([2, 3, 5])(
        "allows one creation among %i distinct proposed children",
        async (count) => {
          const owner = user();

          await expectSingleCreationWinner(
            owner,
            7,
            Array.from(
              { length: count },
              (_, index) => ({
                stepId: `step-${index + 1}`,
                title: `Proposed step ${index + 1}`,
              }),
            ),
          );
        },
        60000,
      );

      /* ---------------------------------------------------
         Creation versus parent update
      --------------------------------------------------- */

      it("serializes competing step creation and parent update", async () => {
        const owner = user();

        const originalPath = await seedPath(owner, {
          version: 7,
        });

        const request = {
          stepId: STEP_ID,
          title: "Proposed child",
        };

        const outcomes = await Promise.allSettled([
          createChild(owner, 7, request),
          updateParent(owner, 7),
        ] as const);

        const creation = outcomes[0];
        const update = outcomes[1];

        const creationWon =
          creation.status === "fulfilled";

        const updateWon =
          update.status === "fulfilled";

        expect(
          Number(creationWon) + Number(updateWon),
        ).toBe(1);

        for (const outcome of outcomes) {
          if (outcome.status === "rejected") {
            expect(outcome.reason).toMatchObject({
              code: "VERSION_CONFLICT",
            });
          }
        }

        const expectedPath = {
          ...originalPath,

          ...(creationWon
            ? {
                totalSteps: 1,
                eventSequence: 2,
              }
            : {
                description: "Concurrent parent update",
              }),

          version: 8,
          updatedAt: MUTATION_TIMESTAMP,
        };

        const afterPath =
          await pathReference(owner).get();

        const afterStep =
          await stepReference(owner).get();

        expect(afterPath.data())
          .toStrictEqual(expectedPath);

        expect(afterStep.exists).toBe(creationWon);

        if (creation.status === "fulfilled") {
          const expectedStep = createStep(owner, {
            title: request.title,
            createdAt: MUTATION_TIMESTAMP,
            updatedAt: MUTATION_TIMESTAMP,
          });

          expect(creation.value.path.entity)
            .toStrictEqual(expectedPath);

          expect(creation.value.step.entity)
            .toStrictEqual(expectedStep);

          expect(afterStep.data())
            .toStrictEqual(expectedStep);

          expect(
            afterStep.updateTime?.isEqual(
              afterPath.updateTime!,
            ),
          ).toBe(true);
        }

        if (update.status === "fulfilled") {
          expect(update.value.entity)
            .toStrictEqual(expectedPath);
        }

        expect(await steps(owner))
          .toHaveLength(creationWon ? 1 : 0);
      }, 60000);

      /* ---------------------------------------------------
         Creation versus existing child update
      --------------------------------------------------- */

      it("serializes competing creation and existing child mutation", async () => {
        const owner = user();

        const originalPath = await seedPath(owner, {
          version: 7,
          totalSteps: 1,
          eventSequence: 2,
        });

        const originalStep = await seedStep(owner, {
          version: 3,
        });

        const existingReference = stepReference(owner);

        const beforeExisting =
          await existingReference.get();

        const request = {
          stepId: "step-2",
          title: "Proposed sibling",
        };

        const outcomes = await Promise.allSettled([
          createChild(owner, 7, request),
          updateExistingChild(owner, 7, 3),
        ] as const);

        const creation = outcomes[0];
        const update = outcomes[1];

        const creationWon =
          creation.status === "fulfilled";

        const updateWon =
          update.status === "fulfilled";

        expect(
          Number(creationWon) + Number(updateWon),
        ).toBe(1);

        for (const outcome of outcomes) {
          if (outcome.status === "rejected") {
            expect(outcome.reason).toMatchObject({
              code: "VERSION_CONFLICT",
            });
          }
        }

        const expectedPath = {
          ...originalPath,
          totalSteps: creationWon ? 2 : 1,
          eventSequence: creationWon ? 3 : 2,
          version: 8,
          updatedAt: MUTATION_TIMESTAMP,
        };

        const expectedExisting = updateWon
          ? {
              ...originalStep,
              description: "Concurrent child update",
              version: 4,
              updatedAt: MUTATION_TIMESTAMP,
            }
          : originalStep;

        const afterPath =
          await pathReference(owner).get();

        const afterExisting =
          await existingReference.get();

        const afterNew = await stepReference(
          owner,
          request.stepId,
        ).get();

        expect(afterPath.data())
          .toStrictEqual(expectedPath);

        expect(afterExisting.data())
          .toStrictEqual(expectedExisting);

        expect(afterNew.exists).toBe(creationWon);

        expect(
          afterExisting.updateTime?.isEqual(
            beforeExisting.updateTime!,
          ),
        ).toBe(creationWon);

        if (creation.status === "fulfilled") {
          const expectedNew = createStep(owner, {
            id: request.stepId,
            title: request.title,
            order: 1,
            createdAt: MUTATION_TIMESTAMP,
            updatedAt: MUTATION_TIMESTAMP,
          });

          expect(creation.value.path.entity)
            .toStrictEqual(expectedPath);

          expect(creation.value.step.entity)
            .toStrictEqual(expectedNew);

          expect(afterNew.data())
            .toStrictEqual(expectedNew);

          expect(
            afterNew.updateTime?.isEqual(
              afterPath.updateTime!,
            ),
          ).toBe(true);
        }

        if (update.status === "fulfilled") {
          expect(update.value.path.entity)
            .toStrictEqual(expectedPath);

          expect(update.value.step.entity)
            .toStrictEqual(expectedExisting);

          expect(
            afterExisting.updateTime?.isEqual(
              afterPath.updateTime!,
            ),
          ).toBe(true);
        }

        expect(await steps(owner))
          .toHaveLength(creationWon ? 2 : 1);
      }, 60000);

      /* ---------------------------------------------------
         Independent parent aggregates
      --------------------------------------------------- */

      it("commits concurrent creations under independent parents", async () => {
        const owner = user();

        const parents = [
          await seedPath(owner, {
            version: 7,
          }),

          await seedPath(owner, {
            id: "path-2",
            version: 9,
          }),
        ];

        const requests = [
          {
            stepId: STEP_ID,
            title: "First independent child",
          },
          {
            stepId: "step-2",
            title: "Second independent child",
          },
        ];

        const results = await Promise.all(
          parents.map((parent, index) =>
            createChild(
              owner,
              parent.version,
              requests[index],
              parent.id,
            ),
          ),
        );

        for (const [index, result] of results.entries()) {
          const parent = parents[index];
          const request = requests[index];

          const expectedPath = {
            ...parent,
            totalSteps: 1,
            eventSequence: 2,
            version: parent.version + 1,
            updatedAt: MUTATION_TIMESTAMP,
          };

          const expectedStep = createStep(owner, {
            id: request.stepId,
            pathId: parent.id,
            title: request.title,
            createdAt: MUTATION_TIMESTAMP,
            updatedAt: MUTATION_TIMESTAMP,
          });

          expect(result.changed).toBe(true);

          expect(result.path.entity)
            .toStrictEqual(expectedPath);

          expect(result.step.entity)
            .toStrictEqual(expectedStep);

          const afterPath = await pathReference(
            owner,
            parent.id,
          ).get();

          const afterStep = await stepReference(
            owner,
            request.stepId,
          ).get();

          expect(afterPath.data())
            .toStrictEqual(expectedPath);

          expect(afterStep.data())
            .toStrictEqual(expectedStep);

          expect(
            afterPath.updateTime?.isEqual(
              afterStep.updateTime!,
            ),
          ).toBe(true);

          expect(
            (await steps(owner, parent.id)).map(
              ({ entity }) => entity,
            ),
          ).toStrictEqual([expectedStep]);
        }
      }, 60000);

      /* ---------------------------------------------------
         Recovery after creation contention
      --------------------------------------------------- */

      it("creates a losing proposed child using the committed parent revision", async () => {
        const owner = user();

        const requests = [
          {
            stepId: STEP_ID,
            title: "First proposed child",
          },
          {
            stepId: "step-2",
            title: "Second proposed child",
          },
        ];

        const winner =
          await expectSingleCreationWinner(
            owner,
            7,
            requests,
          );

        const losingRequest = requests.find(
          (request) =>
            request.stepId !== winner.request.stepId,
        )!;

        const winningReference = stepReference(
          owner,
          winner.request.stepId,
        );

        const losingReference = stepReference(
          owner,
          losingRequest.stepId,
        );

        const beforeWinner =
          await winningReference.get();

        const beforePath =
          await pathReference(owner).get();

        await expect(
          createChild(
            owner,
            7,
            losingRequest,
          ),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

        expect(
          (await losingReference.get()).exists,
        ).toBe(false);

        expect(
          (await pathReference(owner).get())
            .updateTime?.isEqual(
              beforePath.updateTime!,
            ),
        ).toBe(true);

        const recovered = await createChild(
          owner,
          winner.path.version,
          losingRequest,
          PATH_ID,
          RECOVERY_TIMESTAMP,
        );

        const expectedPath = {
          ...winner.path,
          totalSteps: 2,
          eventSequence: 3,
          version: 9,
          updatedAt: RECOVERY_TIMESTAMP,
        };

        const expectedStep = createStep(owner, {
          id: losingRequest.stepId,
          title: losingRequest.title,
          order: 1,
          createdAt: RECOVERY_TIMESTAMP,
          updatedAt: RECOVERY_TIMESTAMP,
        });

        expect(recovered.changed).toBe(true);

        expect(recovered.path.entity)
          .toStrictEqual(expectedPath);

        expect(recovered.step.entity)
          .toStrictEqual(expectedStep);

        const afterPath =
          await pathReference(owner).get();

        const afterWinner =
          await winningReference.get();

        const afterLoser =
          await losingReference.get();

        expect(afterPath.data())
          .toStrictEqual(expectedPath);

        expect(afterWinner.data())
          .toStrictEqual(winner.step);

        expect(afterLoser.data())
          .toStrictEqual(expectedStep);

        expect(
          afterWinner.updateTime?.isEqual(
            beforeWinner.updateTime!,
          ),
        ).toBe(true);

        expect(
          afterPath.updateTime?.isEqual(
            afterLoser.updateTime!,
          ),
        ).toBe(true);

        expect(
          (await steps(owner)).map(
            ({ entity }) => entity,
          ),
        ).toStrictEqual([
          winner.step,
          expectedStep,
        ]);
      }, 60000);
    });


    /* =====================================================
       Atomic path mutation rollback

       Transactional writes and injected failures are
       intentionally restricted to the test harness.
    ===================================================== */

    describe("Atomic path mutation rollback", () => {
      const MUTATION_TIMESTAMP =
        "2026-12-16T13:00:00.000Z";

      const INJECTED_FAILURE =
        "Injected path transaction failure";

      function pathReference(
        owner: string,
        id = PATH_ID,
      ) {
        return collection(
          owner,
          COLLECTIONS.GROWTH_PATHS,
        ).doc(id);
      }

      function stepReference(
        owner: string,
        id = STEP_ID,
      ) {
        return collection(
          owner,
          COLLECTIONS.GROWTH_PATH_STEPS,
        ).doc(id);
      }

      function fail(): never {
        throw new Error(INJECTED_FAILURE);
      }

      function standalone(
        owner: string,
        expectedVersion: number,
        reject: boolean,
      ) {
        return read(owner, async (context) => {
          const loaded =
            await loadGrowthPathMutationTarget(
              context,
              {
                entityId: PATH_ID,
                expectedVersion,
              },
            );

          const prepared =
            prepareGrowthPathMutation(
              {
                userId: owner,
                timestamp: MUTATION_TIMESTAMP,
              },
              {
                loaded,

                candidate: {
                  ...loaded.entity,
                  description: "Prepared parent update",
                },

                expectedVersion,
              },
            );

          expect(prepared.changed).toBe(true);
          expect(prepared.document).not.toBeNull();

          context.transaction.set(
            loaded.reference,
            prepared.document!,
          );

          if (reject) {
            fail();
          }

          return prepared;
        });
      }

      type AggregateFailure =
        | "after-parent"
        | "after-child"
        | "after-both";

      function aggregate(
        owner: string,
        failure: AggregateFailure,
      ) {
        return read(owner, async (context) => {
          const loaded =
            await loadGrowthPathStepMutationTarget(
              context,
              {
                pathId: PATH_ID,
                expectedPathVersion: 7,
                entityId: STEP_ID,
                expectedVersion: 3,
              },
            );

          const prepared =
            prepareGrowthPathStepMutation(
              {
                userId: owner,
                timestamp: MUTATION_TIMESTAMP,
              },
              {
                path: loaded.path,
                step: loaded.step,

                pathCandidate: {
                  ...loaded.path.entity,
                  description: "Prepared parent update",
                },

                stepCandidate: {
                  ...loaded.step.entity,
                  description: "Prepared child update",
                },

                expectedPathVersion: 7,
                expectedStepVersion: 3,
              },
            );

          expect(prepared.changed).toBe(true);
          expect(prepared.path.document).not.toBeNull();
          expect(prepared.step.document).not.toBeNull();

          if (failure === "after-child") {
            context.transaction.set(
              loaded.step.reference,
              prepared.step.document!,
            );

            fail();
          }

          context.transaction.set(
            loaded.path.reference,
            prepared.path.document!,
          );

          if (failure === "after-parent") {
            fail();
          }

          context.transaction.set(
            loaded.step.reference,
            prepared.step.document!,
          );

          fail();
        });
      }

      type CreationFailure =
        | "after-parent"
        | "after-both"
        | "none";

      function createChild(
        owner: string,
        failure: CreationFailure,
        expectedPathVersion = 7,
        childId = STEP_ID,
      ) {
        return read(owner, async (context) => {
          const loaded =
            await loadGrowthPathParentMutationTarget(
              context,
              {
                pathId: PATH_ID,
                expectedPathVersion,
              },
            );

          const prepared =
            prepareGrowthPathStepCreation(
              {
                userId: owner,
                timestamp: MUTATION_TIMESTAMP,
              },
              {
                path: loaded,

                pathCandidate: {
                  ...loaded.entity,
                  totalSteps:
                    loaded.entity.totalSteps + 1,
                  eventSequence:
                    loaded.entity.eventSequence + 1,
                },

                stepId: childId,

                stepCandidate: createStep(owner, {
                  id: childId,
                  title: "Prepared child creation",
                  order: loaded.entity.totalSteps,
                  createdAt: MUTATION_TIMESTAMP,
                  updatedAt: MUTATION_TIMESTAMP,
                }),

                expectedPathVersion,
              },
            );

          expect(prepared.changed).toBe(true);

          context.transaction.set(
            loaded.reference,
            prepared.path.document,
          );

          if (failure === "after-parent") {
            fail();
          }

          context.transaction.create(
            stepReference(owner, childId),
            prepared.step.document,
          );

          if (failure === "after-both") {
            fail();
          }

          return prepared;
        });
      }

      /* ---------------------------------------------------
         Standalone rollback
      --------------------------------------------------- */

      it.each([1, 7])(
        "rolls back a staged standalone mutation at version %i",
        async (version) => {
          const owner = user();

          const original = await seedPath(owner, {
            version,
          });

          const reference = pathReference(owner);
          const before = await reference.get();

          await expect(
            standalone(owner, version, true),
          ).rejects.toThrow(INJECTED_FAILURE);

          const after = await reference.get();

          expect(after.exists).toBe(true);

          expect(after.data())
            .toStrictEqual(original);

          expect(
            after.updateTime?.isEqual(
              before.updateTime!,
            ),
          ).toBe(true);

          expect(
            (await path(owner)).entity,
          ).toStrictEqual(original);
        },
      );

      /* ---------------------------------------------------
         Existing aggregate rollback
      --------------------------------------------------- */

      it.each([
        "after-parent",
        "after-child",
        "after-both",
      ] as const)(
        "rolls back an aggregate mutation failing %s",
        async (failure) => {
          const owner = user();

          const originalPath = await seedPath(owner, {
            version: 7,
            totalSteps: 1,
            eventSequence: 2,
          });

          const originalStep = await seedStep(owner, {
            version: 3,
          });

          const parentReference = pathReference(owner);
          const childReference = stepReference(owner);

          const beforePath = await parentReference.get();
          const beforeStep = await childReference.get();

          await expect(
            aggregate(owner, failure),
          ).rejects.toThrow(INJECTED_FAILURE);

          const afterPath = await parentReference.get();
          const afterStep = await childReference.get();

          expect(afterPath.exists).toBe(true);
          expect(afterStep.exists).toBe(true);

          expect(afterPath.data())
            .toStrictEqual(originalPath);

          expect(afterStep.data())
            .toStrictEqual(originalStep);

          expect(
            afterPath.updateTime?.isEqual(
              beforePath.updateTime!,
            ),
          ).toBe(true);

          expect(
            afterStep.updateTime?.isEqual(
              beforeStep.updateTime!,
            ),
          ).toBe(true);

          expect(
            (await path(owner)).entity,
          ).toStrictEqual(originalPath);

          expect(
            (await step(owner)).entity,
          ).toStrictEqual(originalStep);

          expect(await steps(owner)).toHaveLength(1);
        },
      );

      /* ---------------------------------------------------
         Child creation rollback
      --------------------------------------------------- */

      it.each([
        "after-parent",
        "after-both",
      ] as const)(
        "rolls back step creation failing %s",
        async (failure) => {
          const owner = user();

          const originalPath = await seedPath(owner, {
            version: 7,
          });

          const parentReference = pathReference(owner);
          const childReference = stepReference(owner);

          const beforePath = await parentReference.get();

          expect(
            (await childReference.get()).exists,
          ).toBe(false);

          await expect(
            createChild(owner, failure),
          ).rejects.toThrow(INJECTED_FAILURE);

          const afterPath = await parentReference.get();

          expect(afterPath.data())
            .toStrictEqual(originalPath);

          expect(
            afterPath.updateTime?.isEqual(
              beforePath.updateTime!,
            ),
          ).toBe(true);

          expect(
            (await childReference.get()).exists,
          ).toBe(false);

          expect(await steps(owner)).toHaveLength(0);

          expect(
            (await collection(
              owner,
              COLLECTIONS.GROWTH_PATH_STEPS,
            ).get()).size,
          ).toBe(0);
        },
      );

      /* ---------------------------------------------------
         Native commit failure

         Unlike the injected callback failures above,
         this exercises a Firestore write precondition.
      --------------------------------------------------- */

      it("rolls back the parent when child creation fails at commit", async () => {
        const owner = user();

        const originalPath = await seedPath(owner, {
          version: 7,
          totalSteps: 1,
          eventSequence: 2,
        });

        const originalStep = await seedStep(owner, {
          version: 3,
        });

        const parentReference = pathReference(owner);
        const childReference = stepReference(owner);

        const beforePath = await parentReference.get();
        const beforeStep = await childReference.get();

        await expect(
          createChild(owner, "none"),
        ).rejects.toMatchObject({
          code: 6,
        });

        const afterPath = await parentReference.get();
        const afterStep = await childReference.get();

        expect(afterPath.data())
          .toStrictEqual(originalPath);

        expect(afterStep.data())
          .toStrictEqual(originalStep);

        expect(
          afterPath.updateTime?.isEqual(
            beforePath.updateTime!,
          ),
        ).toBe(true);

        expect(
          afterStep.updateTime?.isEqual(
            beforeStep.updateTime!,
          ),
        ).toBe(true);

        expect(await steps(owner)).toHaveLength(1);
      });

      /* ---------------------------------------------------
         Recovery after rollback
      --------------------------------------------------- */

      it("accepts a subsequent creation using the original parent revision after rollback", async () => {
        const owner = user();

        const originalPath = await seedPath(owner, {
          version: 7,
        });

        const parentReference = pathReference(owner);
        const childReference = stepReference(owner);

        const beforePath = await parentReference.get();

        await expect(
          createChild(owner, "after-both"),
        ).rejects.toThrow(INJECTED_FAILURE);

        const afterFailure =
          await parentReference.get();

        expect(afterFailure.data())
          .toStrictEqual(originalPath);

        expect(
          afterFailure.updateTime?.isEqual(
            beforePath.updateTime!,
          ),
        ).toBe(true);

        expect(
          (await childReference.get()).exists,
        ).toBe(false);

        const recovered = await createChild(
          owner,
          "none",
          7,
        );

        const expectedPath = {
          ...originalPath,
          totalSteps: 1,
          eventSequence: 2,
          version: 8,
          updatedAt: MUTATION_TIMESTAMP,
        };

        const expectedStep = createStep(owner, {
          title: "Prepared child creation",
          createdAt: MUTATION_TIMESTAMP,
          updatedAt: MUTATION_TIMESTAMP,
        });

        expect(recovered.changed).toBe(true);

        expect(recovered.path.entity)
          .toStrictEqual(expectedPath);

        expect(recovered.step.entity)
          .toStrictEqual(expectedStep);

        const afterPath = await parentReference.get();
        const afterStep = await childReference.get();

        expect(afterPath.data())
          .toStrictEqual(expectedPath);

        expect(afterStep.data())
          .toStrictEqual(expectedStep);

        expect(
          afterPath.updateTime?.isEqual(
            afterStep.updateTime!,
          ),
        ).toBe(true);

        expect(await steps(owner)).toHaveLength(1);
      });
    });


    /* =====================================================
       Path mutation transaction retries

       Inject a retryable ABORTED error after preparation
       and staging. The Firestore SDK controls retry.
    ===================================================== */

    describe("Path mutation transaction retries", () => {
      const MUTATION_TIMESTAMP =
        "2026-12-16T13:00:00.000Z";

      function pathReference(
        owner: string,
        id = PATH_ID,
      ) {
        return collection(
          owner,
          COLLECTIONS.GROWTH_PATHS,
        ).doc(id);
      }

      function stepReference(
        owner: string,
        id = STEP_ID,
      ) {
        return collection(
          owner,
          COLLECTIONS.GROWTH_PATH_STEPS,
        ).doc(id);
      }

      function abortAttempt(): never {
        throw Object.assign(
          new Error("Injected retryable transaction abort"),
          {
            code: 10,
            details: "Test-only transaction retry",
          },
        );
      }

      /* ---------------------------------------------------
         Standalone mutation retries
      --------------------------------------------------- */

      it.each([1, 7])(
        "retries a standalone mutation from version %i without double advancement",
        async (version) => {
          const owner = user();

          const original = await seedPath(owner, {
            version,
          });

          const reference = pathReference(owner);
          const before = await reference.get();

          let attempts = 0;

          const preparedAttempts: unknown[] = [];
          const loadedVersions: number[] = [];

          const result = await read(
            owner,
            async (context) => {
              attempts += 1;

              const loaded =
                await loadGrowthPathMutationTarget(
                  context,
                  {
                    entityId: PATH_ID,
                    expectedVersion: version,
                  },
                );

              loadedVersions.push(
                loaded.entity.version,
              );

              const prepared =
                prepareGrowthPathMutation(
                  {
                    userId: owner,
                    timestamp: MUTATION_TIMESTAMP,
                  },
                  {
                    loaded,

                    candidate: {
                      ...loaded.entity,
                      description: "Retried path update",
                    },

                    expectedVersion: version,
                  },
                );

              preparedAttempts.push(
                structuredClone(prepared),
              );

              expect(prepared.changed).toBe(true);
              expect(prepared.document).not.toBeNull();

              context.transaction.set(
                loaded.reference,
                prepared.document!,
              );

              if (attempts === 1) {
                abortAttempt();
              }

              return prepared;
            },
          );

          expect(attempts).toBe(2);

          expect(loadedVersions)
            .toStrictEqual([version, version]);

          expect(preparedAttempts)
            .toHaveLength(2);

          expect(preparedAttempts[0])
            .toStrictEqual(preparedAttempts[1]);

          const expected = {
            ...original,
            description: "Retried path update",
            version: version + 1,
            updatedAt: MUTATION_TIMESTAMP,
          };

          expect(result.changed).toBe(true);

          expect(result.entity)
            .toStrictEqual(expected);

          expect(result.document)
            .toStrictEqual(expected);

          const after = await reference.get();

          expect(after.data())
            .toStrictEqual(expected);

          expect(
            after.updateTime?.isEqual(
              before.updateTime!,
            ),
          ).toBe(false);

          expect(
            (await path(owner)).entity,
          ).toStrictEqual(expected);
        },
        60000,
      );

      /* ---------------------------------------------------
         Existing aggregate retries
      --------------------------------------------------- */

      it.each([
        [7, 3],
        [
          Number.MAX_SAFE_INTEGER - 1,
          Number.MAX_SAFE_INTEGER - 1,
        ],
      ])(
        "retries aggregate versions %i and %i without double advancement",
        async (pathVersion, stepVersion) => {
          const owner = user();

          const originalPath = await seedPath(owner, {
            version: pathVersion,
            totalSteps: 1,
            eventSequence: 2,
          });

          const originalStep = await seedStep(owner, {
            version: stepVersion,
          });

          const parentReference = pathReference(owner);
          const childReference = stepReference(owner);

          const beforePath = await parentReference.get();
          const beforeStep = await childReference.get();

          let attempts = 0;

          const preparedAttempts: unknown[] = [];

          const loadedVersions: Array<
            readonly [number, number]
          > = [];

          const result = await read(
            owner,
            async (context) => {
              attempts += 1;

              const loaded =
                await loadGrowthPathStepMutationTarget(
                  context,
                  {
                    pathId: PATH_ID,
                    expectedPathVersion: pathVersion,
                    entityId: STEP_ID,
                    expectedVersion: stepVersion,
                  },
                );

              loadedVersions.push([
                loaded.path.entity.version,
                loaded.step.entity.version,
              ]);

              const prepared =
                prepareGrowthPathStepMutation(
                  {
                    userId: owner,
                    timestamp: MUTATION_TIMESTAMP,
                  },
                  {
                    path: loaded.path,
                    step: loaded.step,

                    pathCandidate: {
                      ...loaded.path.entity,
                    },

                    stepCandidate: {
                      ...loaded.step.entity,
                      description: "Retried child update",
                    },

                    expectedPathVersion: pathVersion,
                    expectedStepVersion: stepVersion,
                  },
                );

              preparedAttempts.push(
                structuredClone(prepared),
              );

              expect(prepared.changed).toBe(true);

              expect(prepared.path.document)
                .not.toBeNull();

              expect(prepared.step.document)
                .not.toBeNull();

              context.transaction.set(
                loaded.path.reference,
                prepared.path.document!,
              );

              context.transaction.set(
                loaded.step.reference,
                prepared.step.document!,
              );

              if (attempts === 1) {
                abortAttempt();
              }

              return prepared;
            },
          );

          expect(attempts).toBe(2);

          expect(loadedVersions).toStrictEqual([
            [pathVersion, stepVersion],
            [pathVersion, stepVersion],
          ]);

          expect(preparedAttempts)
            .toHaveLength(2);

          expect(preparedAttempts[0])
            .toStrictEqual(preparedAttempts[1]);

          const expectedPath = {
            ...originalPath,
            version: pathVersion + 1,
            updatedAt: MUTATION_TIMESTAMP,
          };

          const expectedStep = {
            ...originalStep,
            description: "Retried child update",
            version: stepVersion + 1,
            updatedAt: MUTATION_TIMESTAMP,
          };

          expect(result.changed).toBe(true);

          expect(result.path.entity)
            .toStrictEqual(expectedPath);

          expect(result.path.document)
            .toStrictEqual(expectedPath);

          expect(result.step.entity)
            .toStrictEqual(expectedStep);

          expect(result.step.document)
            .toStrictEqual(expectedStep);

          const afterPath = await parentReference.get();
          const afterStep = await childReference.get();

          expect(afterPath.data())
            .toStrictEqual(expectedPath);

          expect(afterStep.data())
            .toStrictEqual(expectedStep);

          expect(
            afterPath.updateTime?.isEqual(
              beforePath.updateTime!,
            ),
          ).toBe(false);

          expect(
            afterStep.updateTime?.isEqual(
              beforeStep.updateTime!,
            ),
          ).toBe(false);

          expect(
            afterPath.updateTime?.isEqual(
              afterStep.updateTime!,
            ),
          ).toBe(true);

          expect(await steps(owner)).toHaveLength(1);
        },
        60000,
      );

      /* ---------------------------------------------------
         Child creation retries
      --------------------------------------------------- */

      it.each([
        7,
        Number.MAX_SAFE_INTEGER - 1,
      ])(
        "retries child creation from parent version %i without duplicate children",
        async (version) => {
          const owner = user();

          const originalPath = await seedPath(owner, {
            version,
          });

          const parentReference = pathReference(owner);
          const childReference = stepReference(owner);

          const beforePath = await parentReference.get();

          expect(
            (await childReference.get()).exists,
          ).toBe(false);

          let attempts = 0;

          const preparedAttempts: unknown[] = [];
          const loadedVersions: number[] = [];

          const candidate = createStep(owner, {
            title: "Retried child creation",
            createdAt: MUTATION_TIMESTAMP,
            updatedAt: MUTATION_TIMESTAMP,
          });

          const originalCandidate =
            structuredClone(candidate);

          const result = await read(
            owner,
            async (context) => {
              attempts += 1;

              const loaded =
                await loadGrowthPathParentMutationTarget(
                  context,
                  {
                    pathId: PATH_ID,
                    expectedPathVersion: version,
                  },
                );

              loadedVersions.push(
                loaded.entity.version,
              );

              const prepared =
                prepareGrowthPathStepCreation(
                  {
                    userId: owner,
                    timestamp: MUTATION_TIMESTAMP,
                  },
                  {
                    path: loaded,

                    pathCandidate: {
                      ...loaded.entity,
                      totalSteps:
                        loaded.entity.totalSteps + 1,
                      eventSequence:
                        loaded.entity.eventSequence + 1,
                    },

                    stepId: STEP_ID,
                    stepCandidate: candidate,
                    expectedPathVersion: version,
                  },
                );

              preparedAttempts.push(
                structuredClone(prepared),
              );

              expect(prepared.changed).toBe(true);

              context.transaction.set(
                loaded.reference,
                prepared.path.document,
              );

              context.transaction.create(
                childReference,
                prepared.step.document,
              );

              if (attempts === 1) {
                abortAttempt();
              }

              return prepared;
            },
          );

          expect(attempts).toBe(2);

          expect(loadedVersions)
            .toStrictEqual([version, version]);

          expect(preparedAttempts)
            .toHaveLength(2);

          expect(preparedAttempts[0])
            .toStrictEqual(preparedAttempts[1]);

          expect(candidate)
            .toStrictEqual(originalCandidate);

          const expectedPath = {
            ...originalPath,
            totalSteps: 1,
            eventSequence: 2,
            version: version + 1,
            updatedAt: MUTATION_TIMESTAMP,
          };

          expect(result.changed).toBe(true);

          expect(result.path.entity)
            .toStrictEqual(expectedPath);

          expect(result.path.document)
            .toStrictEqual(expectedPath);

          expect(result.step.entity)
            .toStrictEqual(originalCandidate);

          expect(result.step.document)
            .toStrictEqual(originalCandidate);

          expect(result.step.entity.version).toBe(1);

          const afterPath = await parentReference.get();
          const afterStep = await childReference.get();

          expect(afterPath.data())
            .toStrictEqual(expectedPath);

          expect(afterStep.data())
            .toStrictEqual(originalCandidate);

          expect(
            afterPath.updateTime?.isEqual(
              beforePath.updateTime!,
            ),
          ).toBe(false);

          expect(
            afterPath.updateTime?.isEqual(
              afterStep.updateTime!,
            ),
          ).toBe(true);

          expect(
            (await steps(owner)).map(
              ({ entity }) => entity,
            ),
          ).toStrictEqual([originalCandidate]);

          expect(
            (await collection(
              owner,
              COLLECTIONS.GROWTH_PATH_STEPS,
            ).get()).size,
          ).toBe(1);
        },
        60000,
      );

      /* ---------------------------------------------------
         Canonical no-op retry
      --------------------------------------------------- */

      it("preserves exhausted versions and update timestamps across a no-op retry", async () => {
        const owner = user();

        const version = Number.MAX_SAFE_INTEGER;

        const originalPath = await seedPath(owner, {
          version,
          totalSteps: 1,
          eventSequence: 2,
        });

        const originalStep = await seedStep(owner, {
          version,
          description: "Existing description",
        });

        const parentReference = pathReference(owner);
        const childReference = stepReference(owner);

        const beforePath = await parentReference.get();
        const beforeStep = await childReference.get();

        let attempts = 0;

        const preparedAttempts: unknown[] = [];

        const result = await read(
          owner,
          async (context) => {
            attempts += 1;

            const loaded =
              await loadGrowthPathStepMutationTarget(
                context,
                {
                  pathId: PATH_ID,
                  expectedPathVersion: version,
                  entityId: STEP_ID,
                  expectedVersion: version,
                },
              );

            const prepared =
              prepareGrowthPathStepMutation(
                {
                  userId: owner,
                  timestamp: MUTATION_TIMESTAMP,
                },
                {
                  path: loaded.path,
                  step: loaded.step,

                  pathCandidate: {
                    ...loaded.path.entity,
                  },

                  stepCandidate: {
                    ...loaded.step.entity,
                    description: "  Existing description  ",
                  },

                  expectedPathVersion: version,
                  expectedStepVersion: version,
                },
              );

            preparedAttempts.push(
              structuredClone(prepared),
            );

            expect(prepared.changed).toBe(false);

            expect(prepared.path.document).toBeNull();
            expect(prepared.step.document).toBeNull();

            if (attempts === 1) {
              abortAttempt();
            }

            return prepared;
          },
        );

        expect(attempts).toBe(2);

        expect(preparedAttempts)
          .toHaveLength(2);

        expect(preparedAttempts[0])
          .toStrictEqual(preparedAttempts[1]);

        expect(result.changed).toBe(false);
        expect(result.path.changed).toBe(false);
        expect(result.step.changed).toBe(false);

        expect(result.path.entity)
          .toStrictEqual(originalPath);

        expect(result.step.entity)
          .toStrictEqual(originalStep);

        const afterPath = await parentReference.get();
        const afterStep = await childReference.get();

        expect(afterPath.data())
          .toStrictEqual(originalPath);

        expect(afterStep.data())
          .toStrictEqual(originalStep);

        expect(
          afterPath.updateTime?.isEqual(
            beforePath.updateTime!,
          ),
        ).toBe(true);

        expect(
          afterStep.updateTime?.isEqual(
            beforeStep.updateTime!,
          ),
        ).toBe(true);
      }, 60000);
    });


    /* =====================================================
       Authoritative aggregate retrieval
    ===================================================== */

    describe("Authoritative aggregate retrieval", () => {
      it("loads an empty development path aggregate", async () => {
        const owner = user();

        const originalPath = await seedPath(owner);

        const result = await read(
          owner,
          (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
        );

        expect(result.documents.path.entity)
          .toStrictEqual(originalPath);

        expect(result.documents.steps)
          .toStrictEqual([]);

        expect(result.projections.capacity)
          .toStrictEqual({
            activeSteps: 0,
            archivedSteps: 0,
            maximumSteps: 200,
            remainingCapacity: 200,
          });

        expect(result.projections.ordering)
          .toStrictEqual([]);

        expect(result.projections.dependencies)
          .toStrictEqual(new Map());

        expect(result.projections.progress)
          .toStrictEqual({
            totalSteps: 0,
            completedSteps: 0,
            progressBasisPoints: 0,
          });
      });

      it("loads and orders every active step", async () => {
        const owner = user();

        await seedPath(owner, {
          totalSteps: 3,
        });

        const third = await seedStep(owner, {
          id: "step-third",
          order: 50,
        });

        const first = await seedStep(owner, {
          id: "step-first",
          order: 0,
        });

        const second = await seedStep(owner, {
          id: "step-second",
          order: 10,
        });

        const result = await read(
          owner,
          (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
        );

        expect(
          result.documents.steps.map(
            ({ entity }) => entity,
          ),
        ).toStrictEqual([
          first,
          second,
          third,
        ]);

        expect(result.projections.ordering)
          .toStrictEqual([
            { stepId: first.id, order: 0 },
            { stepId: second.id, order: 10 },
            { stepId: third.id, order: 50 },
          ]);

        expect(result.projections.capacity.activeSteps)
          .toBe(3);

        expect(result.projections.progress)
          .toStrictEqual({
            totalSteps: 3,
            completedSteps: 0,
            progressBasisPoints: 0,
          });
      });

      it("retains archived steps and historical dependencies", async () => {
        const owner = user();

        await seedPath(owner, {
          totalSteps: 1,
        });

        const archived = await seedStep(owner, {
          id: "step-archived",
          order: 0,
          archivedAt: ARCHIVED_AT,
        });

        const active = await seedStep(owner, {
          id: "step-active",
          order: 0,
          dependencyIds: [archived.id],
        });

        const result = await read(
          owner,
          (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
        );

        expect(
          result.documents.steps.map(
            ({ entity }) => entity.id,
          ).sort(),
        ).toStrictEqual([
          active.id,
          archived.id,
        ].sort());

        expect(result.projections.capacity.activeSteps)
          .toBe(1);

        expect(result.projections.capacity.archivedSteps)
          .toBe(1);

        expect(result.projections.ordering)
          .toStrictEqual([
            { stepId: active.id, order: 0 },
          ]);

        expect(result.projections.dependencies)
          .toStrictEqual(
            new Map([
              [active.id, [archived.id]],
              [archived.id, []],
            ]),
          );

        expect(result.projections.progress)
          .toStrictEqual({
            totalSteps: 1,
            completedSteps: 0,
            progressBasisPoints: 0,
          });
      });

      it("excludes steps belonging to another path", async () => {
        const owner = user();

        await seedPath(owner, {
          totalSteps: 1,
        });

        await seedPath(owner, {
          id: "other-path",
          totalSteps: 1,
        });

        const included = await seedStep(owner);

        await seedStep(owner, {
          id: "other-step",
          pathId: "other-path",
        });

        const result = await read(
          owner,
          (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
        );

        expect(
          result.documents.steps.map(
            ({ entity }) => entity,
          ),
        ).toStrictEqual([included]);

        expect(result.projections.dependencies.size)
          .toBe(1);

        expect(
          result.projections.dependencies.has("other-step"),
        ).toBe(false);
      });

      it("isolates aggregates belonging to different users", async () => {
        const owner = user();
        const other = user();

        await seedPath(owner, {
          totalSteps: 1,
        });

        await seedPath(other, {
          totalSteps: 1,
        });

        const included = await seedStep(owner, {
          title: "Owner step",
        });

        await seedStep(other, {
          title: "Other user's step",
        });

        const result = await read(
          owner,
          (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
        );

        expect(result.documents.path.entity.userId)
          .toBe(owner);

        expect(
          result.documents.steps.map(
            ({ entity }) => entity,
          ),
        ).toStrictEqual([included]);

        expect(result.projections.capacity.activeSteps)
          .toBe(1);
      });

      it("rejects a missing parent even when matching steps exist", async () => {
        const owner = user();

        await seedStep(owner);

        await expect(
          read(
            owner,
            (context) =>
              loadGrowthPathAggregate(context, PATH_ID),
          ),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
      });
    });


    /* =====================================================
       Versioned aggregate mutation targets
    ===================================================== */

    describe("Versioned aggregate mutation targets", () => {
      it("loads a standalone aggregate at its expected version", async () => {
        const owner = user();

        await seedPath(owner, {
          version: 7,
          totalSteps: 1,
        });

        await seedStep(owner);

        const result = await read(
          owner,
          (context) =>
            loadGrowthPathAggregateMutationTarget(
              context,
              {
                entityId: PATH_ID,
                expectedVersion: 7,
              },
            ),
        );

        expect(result.documents.path.entity.version)
          .toBe(7);

        expect(result.documents.steps)
          .toHaveLength(1);
      });

      it("rejects stale standalone aggregate versions", async () => {
        const owner = user();

        await seedPath(owner, {
          version: 7,
        });

        await expect(
          read(
            owner,
            (context) =>
              loadGrowthPathAggregateMutationTarget(
                context,
                {
                  entityId: PATH_ID,
                  expectedVersion: 6,
                },
              ),
          ),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });
      });

      it("loads an authoritative parent for step creation", async () => {
        const owner = user();

        await seedPath(owner, {
          version: 4,
          totalSteps: 1,
        });

        await seedStep(owner);

        const result = await read(
          owner,
          (context) =>
            loadGrowthPathAggregateParentMutationTarget(
              context,
              {
                pathId: PATH_ID,
                expectedPathVersion: 4,
              },
            ),
        );

        expect(result.documents.path.entity.version)
          .toBe(4);

        expect(result.projections.capacity.remainingCapacity)
          .toBe(199);
      });

      it("rejects stale parent revisions for step creation", async () => {
        const owner = user();

        await seedPath(owner, {
          version: 4,
        });

        await expect(
          read(
            owner,
            (context) =>
              loadGrowthPathAggregateParentMutationTarget(
                context,
                {
                  pathId: PATH_ID,
                  expectedPathVersion: 3,
                },
              ),
          ),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });
      });

      it("resolves the exact authoritative step from the aggregate", async () => {
        const owner = user();

        await seedPath(owner, {
          version: 7,
          totalSteps: 2,
        });

        await seedStep(owner, {
          id: "step-first",
          version: 2,
          order: 0,
        });

        await seedStep(owner, {
          id: "step-second",
          version: 3,
          order: 10,
        });

        const result = await read(
          owner,
          (context) =>
            loadGrowthPathAggregateStepMutationTarget(
              context,
              {
                pathId: PATH_ID,
                expectedPathVersion: 7,
                entityId: "step-second",
                expectedVersion: 3,
              },
            ),
        );

        expect(result.step)
          .toBe(result.aggregate.documents.steps[1]);

        expect(result.step.entity.id)
          .toBe("step-second");

        expect(result.step.entity.version)
          .toBe(3);

        expect(result.aggregate.documents.path.entity.version)
          .toBe(7);
      });

      it.each([
        { parentVersion: 6, stepVersion: 3 },
        { parentVersion: 8, stepVersion: 3 },
        { parentVersion: 7, stepVersion: 2 },
        { parentVersion: 7, stepVersion: 4 },
        { parentVersion: 6, stepVersion: 2 },
      ])(
        "rejects mismatched revisions $parentVersion/$stepVersion",
        async ({ parentVersion, stepVersion }) => {
          const owner = user();

          await seedPath(owner, {
            version: 7,
            totalSteps: 1,
          });

          await seedStep(owner, {
            version: 3,
          });

          await expect(
            read(
              owner,
              (context) =>
                loadGrowthPathAggregateStepMutationTarget(
                  context,
                  {
                    pathId: PATH_ID,
                    expectedPathVersion: parentVersion,
                    entityId: STEP_ID,
                    expectedVersion: stepVersion,
                  },
                ),
            ),
          ).rejects.toMatchObject({
            code: "VERSION_CONFLICT",
          });
        },
      );

      it("rejects a missing step in a valid aggregate", async () => {
        const owner = user();

        await seedPath(owner, {
          totalSteps: 1,
        });

        await seedStep(owner);

        await expect(
          read(
            owner,
            (context) =>
              loadGrowthPathAggregateStepMutationTarget(
                context,
                {
                  pathId: PATH_ID,
                  expectedPathVersion: 1,
                  entityId: "missing-step",
                  expectedVersion: 1,
                },
              ),
          ),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
      });

      it("rejects an existing step belonging to another path", async () => {
        const owner = user();

        await seedPath(owner);

        await seedPath(owner, {
          id: "other-path",
          totalSteps: 1,
        });

        await seedStep(owner, {
          id: "other-step",
          pathId: "other-path",
        });

        await expect(
          read(
            owner,
            (context) =>
              loadGrowthPathAggregateStepMutationTarget(
                context,
                {
                  pathId: PATH_ID,
                  expectedPathVersion: 1,
                  entityId: "other-step",
                  expectedVersion: 1,
                },
              ),
          ),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
      });

      it("rejects an existing step belonging to another user", async () => {
        const owner = user();
        const other = user();

        await seedPath(owner);

        await seedPath(other, {
          totalSteps: 1,
        });

        await seedStep(other);

        await expect(
          read(
            owner,
            (context) =>
              loadGrowthPathAggregateStepMutationTarget(
                context,
                {
                  pathId: PATH_ID,
                  expectedPathVersion: 1,
                  entityId: STEP_ID,
                  expectedVersion: 1,
                },
              ),
          ),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
      });

      it("loads maximum-version parents and steps", async () => {
        const owner = user();

        const version = Number.MAX_SAFE_INTEGER;

        await seedPath(owner, {
          version,
          totalSteps: 1,
        });

        await seedStep(owner, {
          version,
        });

        const result = await read(
          owner,
          (context) =>
            loadGrowthPathAggregateStepMutationTarget(
              context,
              {
                pathId: PATH_ID,
                expectedPathVersion: version,
                entityId: STEP_ID,
                expectedVersion: version,
              },
            ),
        );

        expect(result.step.entity.version)
          .toBe(version);

        expect(result.aggregate.documents.path.entity.version)
          .toBe(version);
      });
    });


    /* =====================================================
       Persisted aggregate archive restrictions
    ===================================================== */

    describe("Persisted aggregate archive restrictions", () => {
      for (const archived of [false, true]) {
        it.each([
          "active",
          "archived",
          "any",
        ] as const)(
          `standalone parent archived=${archived}, policy=%s`,
          async (policy) => {
            const owner = user();

            await seedPath(owner, {
              version: 7,

              ...(archived
                ? { archivedAt: ARCHIVED_AT }
                : {}),
            });

            const operation = read(
              owner,
              (context) =>
                loadGrowthPathAggregateMutationTarget(
                  context,
                  {
                    entityId: PATH_ID,
                    expectedVersion: 7,
                  },
                  policy,
                ),
            );

            const rejected =
              (policy === "active" && archived) ||
              (policy === "archived" && !archived);

            if (rejected) {
              await expect(operation)
                .rejects.toMatchObject({
                  code: "INVALID_TRANSITION",
                });
            } else {
              const result = await operation;

              expect(
                result.documents.path.entity.archivedAt,
              ).toBe(
                archived ? ARCHIVED_AT : undefined,
              );

              expect(result.documents.path.entity.version)
                .toBe(7);
            }
          },
        );
      }

      it("permits ordinary retrieval of archived aggregates", async () => {
        const owner = user();

        await seedPath(owner, {
          archivedAt: ARCHIVED_AT,
          totalSteps: 1,
        });

        await seedStep(owner);

        const result = await read(
          owner,
          (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
        );

        expect(result.documents.path.entity.archivedAt)
          .toBe(ARCHIVED_AT);

        expect(result.projections.capacity.activeSteps)
          .toBe(1);

        expect(result.projections.progress.totalSteps)
          .toBe(1);
      });

      it("rejects archived parents as step creation targets", async () => {
        const owner = user();

        await seedPath(owner, {
          archivedAt: ARCHIVED_AT,
        });

        await expect(
          read(
            owner,
            (context) =>
              loadGrowthPathAggregateParentMutationTarget(
                context,
                {
                  pathId: PATH_ID,
                  expectedPathVersion: 1,
                },
              ),
          ),
        ).rejects.toMatchObject({
          code: "INVALID_TRANSITION",
        });
      });

      for (const parentArchived of [false, true]) {
        for (const stepArchived of [false, true]) {
          it.each([
            "active",
            "archived",
            "any",
          ] as const)(
            `parent archived=${parentArchived}, step archived=${stepArchived}, policy=%s`,
            async (policy) => {
              const owner = user();

              await seedPath(owner, {
                version: 7,

                totalSteps:
                  stepArchived ? 0 : 1,

                ...(parentArchived
                  ? { archivedAt: ARCHIVED_AT }
                  : {}),
              });

              await seedStep(owner, {
                version: 3,

                ...(stepArchived
                  ? { archivedAt: ARCHIVED_AT }
                  : {}),
              });

              const operation = read(
                owner,
                (context) =>
                  loadGrowthPathAggregateStepMutationTarget(
                    context,
                    {
                      pathId: PATH_ID,
                      expectedPathVersion: 7,
                      entityId: STEP_ID,
                      expectedVersion: 3,
                    },
                    policy,
                  ),
              );

              const rejected =
                parentArchived ||
                (policy === "active" && stepArchived) ||
                (policy === "archived" && !stepArchived);

              if (rejected) {
                await expect(operation)
                  .rejects.toMatchObject({
                    code: "INVALID_TRANSITION",
                  });
              } else {
                const result = await operation;

                expect(result.step.entity.archivedAt)
                  .toBe(
                    stepArchived
                      ? ARCHIVED_AT
                      : undefined,
                  );

                expect(result.step.entity.version)
                  .toBe(3);

                expect(result.step)
                  .toBe(
                    result.aggregate.documents.steps[0],
                  );

                expect(
                  result.aggregate.projections.capacity.activeSteps,
                ).toBe(stepArchived ? 0 : 1);

                expect(
                  result.aggregate.projections.capacity.archivedSteps,
                ).toBe(stepArchived ? 1 : 0);
              }
            },
          );
        }
      }

      it("prioritizes stale parent versions over archive restrictions", async () => {
        const owner = user();

        await seedPath(owner, {
          version: 7,
          archivedAt: ARCHIVED_AT,
        });

        await expect(
          read(
            owner,
            (context) =>
              loadGrowthPathAggregateMutationTarget(
                context,
                {
                  entityId: PATH_ID,
                  expectedVersion: 6,
                },
              ),
          ),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });
      });

      it("prioritizes stale step versions over archive restrictions", async () => {
        const owner = user();

        await seedPath(owner, {
          version: 7,
        });

        await seedStep(owner, {
          version: 3,
          archivedAt: ARCHIVED_AT,
        });

        await expect(
          read(
            owner,
            (context) =>
              loadGrowthPathAggregateStepMutationTarget(
                context,
                {
                  pathId: PATH_ID,
                  expectedPathVersion: 7,
                  entityId: STEP_ID,
                  expectedVersion: 2,
                },
              ),
          ),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });
      });

      it("does not allow unrestricted step retrieval to bypass parent archive restrictions", async () => {
        const owner = user();

        await seedPath(owner, {
          archivedAt: ARCHIVED_AT,
          totalSteps: 1,
        });

        await seedStep(owner);

        await expect(
          read(
            owner,
            (context) =>
              loadGrowthPathAggregateStepMutationTarget(
                context,
                {
                  pathId: PATH_ID,
                  expectedPathVersion: 1,
                  entityId: STEP_ID,
                  expectedVersion: 1,
                },
                "any",
              ),
          ),
        ).rejects.toMatchObject({
          code: "INVALID_TRANSITION",
        });
      });
    });


    /* =====================================================
       Persisted aggregate corruption
    ===================================================== */

    describe("Persisted aggregate corruption", () => {
      it("rejects duplicate active ordering", async () => {
        const owner = user();

        await seedPath(owner, {
          totalSteps: 2,
        });

        await seedStep(owner, {
          id: "step-first",
          order: 0,
        });

        await seedStep(owner, {
          id: "step-second",
          order: 0,
        });

        await expect(
          read(owner, (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      });

      it("rejects dangling dependencies", async () => {
        const owner = user();

        await seedPath(owner, {
          totalSteps: 1,
        });

        await seedStep(owner, {
          dependencyIds: ["missing-step"],
        });

        await expect(
          read(owner, (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      });

      it("rejects persisted dependency cycles", async () => {
        const owner = user();

        await seedPath(owner, {
          totalSteps: 2,
        });

        await seedStep(owner, {
          id: "step-first",
          order: 0,
          dependencyIds: ["step-second"],
        });

        await seedStep(owner, {
          id: "step-second",
          order: 1,
          dependencyIds: ["step-first"],
        });

        await expect(
          read(owner, (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      });

      it("rejects dependency cycles involving archived steps", async () => {
        const owner = user();

        await seedPath(owner, {
          totalSteps: 1,
        });

        await seedStep(owner, {
          id: "step-active",
          order: 0,
          dependencyIds: ["step-archived"],
        });

        await seedStep(owner, {
          id: "step-archived",
          order: 0,
          archivedAt: ARCHIVED_AT,
          dependencyIds: ["step-active"],
        });

        await expect(
          read(owner, (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      });

      it.each([
        { stored: 0, actual: 1 },
        { stored: 1, actual: 0 },
        { stored: 1, actual: 2 },
        { stored: 2, actual: 1 },
      ])(
        "rejects inconsistent progress totals $stored/$actual",
        async ({ stored, actual }) => {
          const owner = user();

          await seedPath(owner, {
            totalSteps: stored,
          });

          for (let index = 0; index < actual; index++) {
            await seedStep(owner, {
              id: `step-${index + 1}`,
              order: index,
            });
          }

          await expect(
            read(owner, (context) =>
              loadGrowthPathAggregate(context, PATH_ID),
            ),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });
        },
      );

      it("rejects archived steps incorrectly included in progress", async () => {
        const owner = user();

        await seedPath(owner, {
          totalSteps: 1,
        });

        await seedStep(owner, {
          archivedAt: ARCHIVED_AT,
        });

        await expect(
          read(owner, (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      });

      it("rejects persisted active capacity overflow", async () => {
        const owner = user();

        await seedPath(owner, {
          totalSteps: 200,
        });

        await Promise.all(
          Array.from(
            { length: 201 },
            (_, index) =>
              seedStep(owner, {
                id: `step-${index + 1}`,
                order: index,
              }),
          ),
        );

        await expect(
          read(owner, (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      });

      it.each([
        "standalone",
        "parent",
        "step",
      ] as const)(
        "rejects aggregate corruption through %s mutation retrieval",
        async (mode) => {
          const owner = user();

          await seedPath(owner, {
            version: 7,
            totalSteps: 2,
          });

          await seedStep(owner, {
            version: 3,
          });

          await expect(
            read(owner, async (context) => {
              switch (mode) {
                case "standalone":
                  return loadGrowthPathAggregateMutationTarget(
                    context,
                    {
                      entityId: PATH_ID,
                      expectedVersion: 7,
                    },
                  );

                case "parent":
                  return loadGrowthPathAggregateParentMutationTarget(
                    context,
                    {
                      pathId: PATH_ID,
                      expectedPathVersion: 7,
                    },
                  );

                case "step":
                  return loadGrowthPathAggregateStepMutationTarget(
                    context,
                    {
                      pathId: PATH_ID,
                      expectedPathVersion: 7,
                      entityId: STEP_ID,
                      expectedVersion: 3,
                    },
                  );
              }
            }),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });
        },
      );

      it("prioritizes parent version conflicts over aggregate corruption", async () => {
        const owner = user();

        await seedPath(owner, {
          version: 7,
          totalSteps: 2,
        });

        await seedStep(owner);

        await expect(
          read(owner, (context) =>
            loadGrowthPathAggregateMutationTarget(
              context,
              {
                entityId: PATH_ID,
                expectedVersion: 6,
              },
            ),
          ),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });
      });

      it("prioritizes aggregate corruption over step version conflicts", async () => {
        const owner = user();

        await seedPath(owner, {
          version: 7,
          totalSteps: 2,
        });

        await seedStep(owner, {
          version: 3,
        });

        await expect(
          read(owner, (context) =>
            loadGrowthPathAggregateStepMutationTarget(
              context,
              {
                pathId: PATH_ID,
                expectedPathVersion: 7,
                entityId: STEP_ID,
                expectedVersion: 2,
              },
            ),
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      });

      it("prioritizes aggregate corruption over missing step targets", async () => {
        const owner = user();

        await seedPath(owner, {
          version: 7,
          totalSteps: 1,
        });

        await expect(
          read(owner, (context) =>
            loadGrowthPathAggregateStepMutationTarget(
              context,
              {
                pathId: PATH_ID,
                expectedPathVersion: 7,
                entityId: "missing-step",
                expectedVersion: 1,
              },
            ),
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      });
    });


    /* =====================================================
       Extended aggregate isolation
    ===================================================== */

    describe("Extended aggregate isolation", () => {
      it("isolates corruption in another path belonging to the same user", async () => {
        const owner = user();

        await seedPath(owner, {
          totalSteps: 1,
        });

        await seedStep(owner);

        await seedPath(owner, {
          id: "other-path",
          totalSteps: 2,
        });

        await seedStep(owner, {
          id: "other-step-first",
          pathId: "other-path",
          order: 0,
        });

        await seedStep(owner, {
          id: "other-step-second",
          pathId: "other-path",
          order: 0,
        });

        const result = await read(
          owner,
          (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
        );

        expect(result.documents.steps)
          .toHaveLength(1);

        expect(result.projections.progress.totalSteps)
          .toBe(1);

        await expect(
          read(owner, (context) =>
            loadGrowthPathAggregate(context, "other-path"),
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      });

      it("isolates corruption in another user's matching path", async () => {
        const owner = user();
        const other = user();

        await seedPath(owner, {
          totalSteps: 1,
        });

        await seedStep(owner);

        await seedPath(other, {
          totalSteps: 1,
        });

        await seedStep(other, {
          dependencyIds: ["missing-step"],
        });

        const result = await read(
          owner,
          (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
        );

        expect(result.documents.path.entity.userId)
          .toBe(owner);

        expect(result.documents.steps)
          .toHaveLength(1);

        await expect(
          read(other, (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      });

      it("rejects dependencies pointing to another path", async () => {
        const owner = user();

        await seedPath(owner, {
          totalSteps: 1,
        });

        await seedPath(owner, {
          id: "other-path",
          totalSteps: 1,
        });

        await seedStep(owner, {
          dependencyIds: ["foreign-step"],
        });

        await seedStep(owner, {
          id: "foreign-step",
          pathId: "other-path",
        });

        await expect(
          read(owner, (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      });

      it("rejects dependencies pointing to another user's step", async () => {
        const owner = user();
        const other = user();

        await seedPath(owner, {
          totalSteps: 1,
        });

        await seedPath(other, {
          totalSteps: 1,
        });

        await seedStep(owner, {
          dependencyIds: ["foreign-step"],
        });

        await seedStep(other, {
          id: "foreign-step",
        });

        await expect(
          read(owner, (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      });

      it("does not share mutable projections across separate retrievals", async () => {
        const owner = user();

        await seedPath(owner, {
          totalSteps: 1,
        });

        await seedStep(owner);

        const first = await read(
          owner,
          (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
        );

        const second = await read(
          owner,
          (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
        );

        expect(first).toStrictEqual(second);

        expect(first.documents)
          .not.toBe(second.documents);

        expect(first.documents.path.entity)
          .not.toBe(second.documents.path.entity);

        expect(first.documents.steps)
          .not.toBe(second.documents.steps);

        expect(first.documents.steps[0].entity)
          .not.toBe(second.documents.steps[0].entity);

        expect(first.projections.capacity)
          .not.toBe(second.projections.capacity);

        expect(first.projections.ordering)
          .not.toBe(second.projections.ordering);

        expect(first.projections.dependencies)
          .not.toBe(second.projections.dependencies);

        expect(first.projections.progress)
          .not.toBe(second.projections.progress);
      });

      it("keeps matching mutation targets isolated between users", async () => {
        const firstOwner = user();
        const secondOwner = user();

        for (const owner of [firstOwner, secondOwner]) {
          await seedPath(owner, {
            version: 7,
            totalSteps: 1,
          });

          await seedStep(owner, {
            version: 3,
          });
        }

        const target = {
          pathId: PATH_ID,
          expectedPathVersion: 7,
          entityId: STEP_ID,
          expectedVersion: 3,
        };

        const first = await read(
          firstOwner,
          (context) =>
            loadGrowthPathAggregateStepMutationTarget(
              context,
              target,
            ),
        );

        const second = await read(
          secondOwner,
          (context) =>
            loadGrowthPathAggregateStepMutationTarget(
              context,
              target,
            ),
        );

        expect(first.step.entity.userId)
          .toBe(firstOwner);

        expect(second.step.entity.userId)
          .toBe(secondOwner);

        expect(first.step.reference.path)
          .not.toBe(second.step.reference.path);

        expect(first.aggregate.documents.path.reference.path)
          .not.toBe(
            second.aggregate.documents.path.reference.path,
          );
      });
    });


    /* =====================================================
       Authoritative aggregate transactions

       Writes remain test-only. Production mutation
       execution is implemented in a subsequent phase.
    ===================================================== */

    describe("Authoritative aggregate transactions", () => {
      const MUTATION_TIMESTAMP =
        "2026-12-16T13:00:00.000Z";

      async function seedAggregate(
        owner: string,
        pathId = PATH_ID,
        stepIds = [STEP_ID],
      ) {
        await seedPath(owner, {
          id: pathId,
          version: 7,
          totalSteps: stepIds.length,
          eventSequence: stepIds.length + 1,
        });

        for (const [order, id] of stepIds.entries()) {
          await seedStep(owner, {
            id,
            pathId,
            version: 3,
            order,
          });
        }
      }

      function mutate(
        owner: string,
        stepId: string,
        description: string,
        pathId = PATH_ID,
        afterStage?: () => void,
      ) {
        return read(owner, async (context) => {
          const loaded =
            await loadGrowthPathAggregateStepMutationTarget(
              context,
              {
                pathId,
                expectedPathVersion: 7,
                entityId: stepId,
                expectedVersion: 3,
              },
            );

          const parent =
            loaded.aggregate.documents.path;

          const prepared =
            prepareGrowthPathStepMutation(
              {
                userId: owner,
                timestamp: MUTATION_TIMESTAMP,
              },
              {
                path: parent,
                step: loaded.step,

                pathCandidate: {
                  ...parent.entity,
                },

                stepCandidate: {
                  ...loaded.step.entity,
                  description,
                },

                expectedPathVersion: 7,
                expectedStepVersion: 3,
              },
            );

          expect(prepared.changed).toBe(true);
          expect(prepared.path.document).not.toBeNull();
          expect(prepared.step.document).not.toBeNull();

          context.transaction.set(
            parent.reference,
            prepared.path.document!,
          );

          context.transaction.set(
            loaded.step.reference,
            prepared.step.document!,
          );

          afterStage?.();

          return prepared;
        });
      }

      it.each([
        false,
        true,
      ])(
        "serializes competing aggregate mutations, distinct steps=%s",
        async (distinctSteps) => {
          const owner = user();

          const secondId =
            distinctSteps ? "step-2" : STEP_ID;

          await seedAggregate(
            owner,
            PATH_ID,
            distinctSteps
              ? [STEP_ID, secondId]
              : [STEP_ID],
          );

          const requests = [
            {
              id: STEP_ID,
              description: "First concurrent mutation",
            },
            {
              id: secondId,
              description: "Second concurrent mutation",
            },
          ];

          const outcomes = await Promise.allSettled(
            requests.map((request) =>
              mutate(
                owner,
                request.id,
                request.description,
              ),
            ),
          );

          const winnerIndex = outcomes.findIndex(
            (outcome) =>
              outcome.status === "fulfilled",
          );

          expect(
            outcomes.filter(
              (outcome) =>
                outcome.status === "fulfilled",
            ),
          ).toHaveLength(1);

          for (const outcome of outcomes) {
            if (outcome.status === "rejected") {
              expect(outcome.reason).toMatchObject({
                code: "VERSION_CONFLICT",
              });
            }
          }

          const winner = requests[winnerIndex];

          const aggregate = await read(
            owner,
            (context) =>
              loadGrowthPathAggregate(context, PATH_ID),
          );

          expect(aggregate.documents.path.entity.version)
            .toBe(8);

          expect(aggregate.projections.progress.totalSteps)
            .toBe(distinctSteps ? 2 : 1);

          for (const { entity } of aggregate.documents.steps) {
            if (entity.id === winner.id) {
              expect(entity.version).toBe(4);

              expect(entity.description)
                .toBe(winner.description);
            } else {
              expect(entity.version).toBe(3);
              expect(entity.description).toBeUndefined();
            }
          }

          const parentSnapshot = await collection(
            owner,
            COLLECTIONS.GROWTH_PATHS,
          ).doc(PATH_ID).get();

          const stepSnapshot = await collection(
            owner,
            COLLECTIONS.GROWTH_PATH_STEPS,
          ).doc(winner.id).get();

          expect(
            parentSnapshot.updateTime?.isEqual(
              stepSnapshot.updateTime!,
            ),
          ).toBe(true);
        },
        60000,
      );

      it("commits independent aggregate mutations concurrently", async () => {
        const owner = user();

        await seedAggregate(owner);

        await seedAggregate(
          owner,
          "path-2",
          ["step-2"],
        );

        await Promise.all([
          mutate(
            owner,
            STEP_ID,
            "First independent mutation",
          ),
          mutate(
            owner,
            "step-2",
            "Second independent mutation",
            "path-2",
          ),
        ]);

        for (const [pathId, stepId, description] of [
          [
            PATH_ID,
            STEP_ID,
            "First independent mutation",
          ],
          [
            "path-2",
            "step-2",
            "Second independent mutation",
          ],
        ]) {
          const result = await read(
            owner,
            (context) =>
              loadGrowthPathAggregateStepMutationTarget(
                context,
                {
                  pathId,
                  expectedPathVersion: 8,
                  entityId: stepId,
                  expectedVersion: 4,
                },
              ),
          );

          expect(result.step.entity.description)
            .toBe(description);

          expect(result.aggregate.documents.steps)
            .toHaveLength(1);

          expect(result.aggregate.projections.progress.totalSteps)
            .toBe(1);
        }
      }, 60000);

      it("retries aggregate preparation without advancing versions twice", async () => {
        const owner = user();

        await seedAggregate(owner);

        let attempts = 0;

        const result = await mutate(
          owner,
          STEP_ID,
          "Retried aggregate mutation",
          PATH_ID,
          () => {
            attempts += 1;

            if (attempts === 1) {
              throw Object.assign(
                new Error("Injected retryable aggregate abort"),
                {
                  code: 10,
                  details: "Test-only transaction retry",
                },
              );
            }
          },
        );

        expect(attempts).toBe(2);

        expect(result.path.entity.version).toBe(8);
        expect(result.step.entity.version).toBe(4);

        const aggregate = await read(
          owner,
          (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
        );

        expect(aggregate.documents.path.entity)
          .toStrictEqual(result.path.entity);

        expect(aggregate.documents.steps[0].entity)
          .toStrictEqual(result.step.entity);

        expect(aggregate.projections.progress.totalSteps)
          .toBe(1);

        expect(aggregate.projections.capacity.activeSteps)
          .toBe(1);
      }, 60000);

      it("rolls back staged aggregate writes after a nonretryable failure", async () => {
        const owner = user();

        await seedAggregate(owner);

        const before = await read(
          owner,
          (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
        );

        const parentReference =
          before.documents.path.reference;

        const stepReference =
          before.documents.steps[0].reference;

        const beforeParent = await parentReference.get();
        const beforeStep = await stepReference.get();

        let attempts = 0;

        await expect(
          mutate(
            owner,
            STEP_ID,
            "Rejected aggregate mutation",
            PATH_ID,
            () => {
              attempts += 1;

              throw new Error(
                "Injected aggregate rollback",
              );
            },
          ),
        ).rejects.toThrow("Injected aggregate rollback");

        expect(attempts).toBe(1);

        const after = await read(
          owner,
          (context) =>
            loadGrowthPathAggregate(context, PATH_ID),
        );

        expect(after).toStrictEqual(before);

        expect(
          (await parentReference.get())
            .updateTime?.isEqual(
              beforeParent.updateTime!,
            ),
        ).toBe(true);

        expect(
          (await stepReference.get())
            .updateTime?.isEqual(
              beforeStep.updateTime!,
            ),
        ).toBe(true);
      });

      it("exposes committed aggregate revisions to subsequent transactions", async () => {
        const owner = user();

        await seedAggregate(owner);

        await mutate(
          owner,
          STEP_ID,
          "Committed aggregate mutation",
        );

        await expect(
          mutate(
            owner,
            STEP_ID,
            "Stale aggregate mutation",
          ),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

        const result = await read(
          owner,
          (context) =>
            loadGrowthPathAggregateStepMutationTarget(
              context,
              {
                pathId: PATH_ID,
                expectedPathVersion: 8,
                entityId: STEP_ID,
                expectedVersion: 4,
              },
            ),
        );

        expect(result.step.entity.description)
          .toBe("Committed aggregate mutation");

        expect(result.step.entity.updatedAt)
          .toBe(MUTATION_TIMESTAMP);

        expect(result.aggregate.documents.path.entity.updatedAt)
          .toBe(MUTATION_TIMESTAMP);

        expect(result.aggregate.projections.progress.totalSteps)
          .toBe(1);
      });
    });

  },
);
