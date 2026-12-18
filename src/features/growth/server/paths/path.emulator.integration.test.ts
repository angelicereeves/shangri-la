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

import { COLLECTIONS } from "@/config/database";

import {
  executeGrowthPathMutation,
} from "./executeMutation";

import type {
  GrowthPathOperation,
} from "@/lib/validation/growth/pathMutations";

const ENABLED =
  process.env.GROWTH_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la";
const EMULATOR_HOST = testFirestoreHost;
const PREFIX = "growth-path-test-";

const TIMESTAMP = "2026-12-16T12:00:00.000Z";



const describeEmulator =
  ENABLED ? describe : describe.skip;

describeEmulator("Development path Firestore integration", () => {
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
      process.env.FIRESTORE_EMULATOR_HOST !== EMULATOR_HOST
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
        COLLECTIONS.GROWTH_PATH_EVENTS,
        COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
      ]) {
        const snapshot =
          await collection(userId, name).get();

        if (!snapshot.empty) {
          const batch = database.batch();

          for (const document of snapshot.docs) {
            batch.delete(document.ref);
          }

          await batch.commit();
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

  let mutationClock = 0;

  function mutate(
    owner: string,
    operationType: GrowthPathOperation,
    payload: object,
    operationId = randomUUID(),
  ) {
    return executeGrowthPathMutation(
      {
        userId: owner,
        request: {
          operationId,
          operationType,
          payload,
        },
      },
      {
        database,
        createTimestamp: () =>
          new Date(
            Date.parse(TIMESTAMP) +
            mutationClock++ * 1000,
          ).toISOString(),
      },
    );
  }

  function createPath(
    owner: string,
    payload: object = {},
  ) {
    return mutate(owner, "path.createPath", {
      title: "Development plan",
      ...payload,
    });
  }

  async function path(owner: string, id: string) {
    const snapshot = await collection(
      owner,
      COLLECTIONS.GROWTH_PATHS,
    ).doc(id).get();

    const data = snapshot.data();

    if (!data) {
      throw new Error("Missing test path.");
    }

    return data;
  }

  async function step(owner: string, id: string) {
    const snapshot = await collection(
      owner,
      COLLECTIONS.GROWTH_PATH_STEPS,
    ).doc(id).get();

    const data = snapshot.data();

    if (!data) {
      throw new Error("Missing test step.");
    }

    return data;
  }

  async function events(owner: string, id: string) {
    const snapshot = await collection(
      owner,
      COLLECTIONS.GROWTH_PATH_EVENTS,
    ).where("entityId", "==", id).get();

    return snapshot.docs
      .map((document) => document.data())
      .sort((a, b) => a.sequence - b.sequence);
  }

  async function createStep(
    owner: string,
    pathId: string,
    payload: object = {},
  ) {
    const parent = await path(owner, pathId);

    return mutate(owner, "path.createStep", {
      pathId,
      expectedPathVersion: parent.version,
      title: "Development step",
      ...payload,
    });
  }

  async function mutatePath(
    owner: string,
    pathId: string,
    operation: GrowthPathOperation,
    payload: object = {},
  ) {
    const parent = await path(owner, pathId);

    return mutate(owner, operation, {
      entityId: pathId,
      expectedVersion: parent.version,
      ...payload,
    });
  }

  async function mutateStep(
    owner: string,
    pathId: string,
    stepId: string,
    operation: GrowthPathOperation,
    payload: object = {},
  ) {
    const parent = await path(owner, pathId);
    const target = await step(owner, stepId);

    return mutate(owner, operation, {
      entityId: stepId,
      expectedVersion: target.version,
      pathId,
      expectedPathVersion: parent.version,
      ...payload,
    });
  }

  async function count(owner: string, name: string) {
    return (await collection(owner, name).get()).size;
  }

  it("creates a canonical path with its initial event and receipt", async () => {
    const owner = user();
    const result = await createPath(owner);

    expect(result).toStrictEqual({
      entityId: expect.any(String),
      version: 1,
      changed: true,
    });

    expect(await path(owner, result.entityId))
      .toMatchObject({
        userId: owner,
        status: "planned",
        version: 1,
        eventSequence: 1,
        totalSteps: 0,
        completedSteps: 0,
        progressBasisPoints: 0,
      });

    expect(await events(owner, result.entityId))
      .toMatchObject([
        {
          type: "path-created",
          sequence: 1,
        },
      ]);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(1);
  });

  it("updates path metadata without creating history and preserves no-ops", async () => {
    const owner = user();
    const { entityId: id } = await createPath(owner);

    const result = await mutatePath(
      owner, id, "path.updatePath",
      { changes: { title: "Updated plan" } },
    );

    expect(result).toMatchObject({
      version: 2,
      changed: true,
    });

    const before = await path(owner, id);

    const unchanged = await mutatePath(
      owner, id, "path.updatePath",
      { changes: { title: "Updated plan" } },
    );

    expect(unchanged).toMatchObject({
      version: 2,
      changed: false,
    });

    expect(await path(owner, id)).toEqual(before);
    expect(await events(owner, id)).toHaveLength(1);
  });

  it("executes parent lifecycle transitions and archival", async () => {
    const owner = user();
    const { entityId: id } = await createPath(owner);

    for (const status of [
      "active", "paused", "active", "abandoned", "active",
    ]) {
      await mutatePath(
        owner, id, "path.setStatus", { status },
      );

      expect(await path(owner, id))
        .toMatchObject({ status });
    }

    await mutatePath(owner, id, "path.archivePath");

    const archived = await path(owner, id);

    expect(archived.archivedAt)
      .toBe(archived.updatedAt);

    expect(Date.parse(archived.archivedAt))
      .toBeGreaterThan(Date.parse(archived.createdAt));

    await mutatePath(owner, id, "path.restorePath");

    const restored = await path(owner, id);

    expect(restored.archivedAt).toBeUndefined();
    expect(restored.status).toBe("active");

    expect((await events(owner, id)).map(e => e.type))
      .toEqual([
        "path-created",
        "status-changed",
        "status-changed",
        "status-changed",
        "status-changed",
        "status-changed",
        "path-archived",
        "path-restored",
      ]);
  });

  it("rejects completion without completed active steps", async () => {
    const owner = user();
    const { entityId: id } = await createPath(owner);

    await mutatePath(
      owner, id, "path.setStatus",
      { status: "active" },
    );

    await expect(mutatePath(
      owner, id, "path.setStatus",
      { status: "completed" },
    )).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    expect(await events(owner, id)).toHaveLength(2);
  });

  it("creates steps and advances the authoritative parent version", async () => {
    const owner = user();
    const { entityId: id } = await createPath(owner);

    const first = await createStep(owner, id);
    const second = await createStep(owner, id);

    expect(first).toMatchObject({
      version: 1,
      pathId: id,
      pathVersion: 2,
      changed: true,
    });

    expect(second).toMatchObject({
      version: 1,
      pathVersion: 3,
    });

    expect(await step(owner, first.entityId))
      .toMatchObject({ order: 0 });

    expect(await step(owner, second.entityId))
      .toMatchObject({ order: 1 });

    expect(await path(owner, id)).toMatchObject({
      totalSteps: 2,
      completedSteps: 0,
      eventSequence: 3,
    });
  });

  it("updates step metadata and preserves parent and child no-ops", async () => {
    const owner = user();
    const { entityId: id } = await createPath(owner);
    const { entityId: child } = await createStep(owner, id);

    await mutateStep(
      owner, id, child, "path.updateStep",
      { changes: { title: "Updated step" } },
    );

    const parentBefore = await path(owner, id);
    const childBefore = await step(owner, child);

    expect(parentBefore.version).toBe(3);
    expect(childBefore.version).toBe(2);

    const unchanged = await mutateStep(
      owner, id, child, "path.updateStep",
      { changes: { title: "Updated step" } },
    );

    expect(unchanged.changed).toBe(false);
    expect(await path(owner, id)).toEqual(parentBefore);
    expect(await step(owner, child)).toEqual(childBefore);
    expect(await events(owner, id)).toHaveLength(2);
  });

  it("calculates progress and completes the path", async () => {
    const owner = user();
    const { entityId: id } = await createPath(owner);
    const a = await createStep(owner, id);
    const b = await createStep(owner, id);

    await mutatePath(
      owner, id, "path.setStatus",
      { status: "active" },
    );

    await mutateStep(
      owner, id, a.entityId, "path.setStepStatus",
      { status: "in-progress" },
    );

    await mutateStep(
      owner, id, a.entityId, "path.setStepStatus",
      { status: "completed" },
    );

    expect(await path(owner, id)).toMatchObject({
      completedSteps: 1,
      progressBasisPoints: 5000,
    });

    await mutateStep(
      owner, id, b.entityId, "path.setStepStatus",
      { status: "completed" },
    );

    await mutatePath(
      owner, id, "path.setStatus",
      { status: "completed" },
    );

    const completed = await path(owner, id);

    expect(completed).toMatchObject({
      status: "completed",
      completedSteps: 2,
      progressBasisPoints: 10000,
      completedAt: completed.updatedAt,
    });

    expect(Date.parse(completed.completedAt))
      .toBeGreaterThan(Date.parse(completed.startedAt));
  });

  it("archives and restores a completed step with correct progress", async () => {
    const owner = user();
    const { entityId: id } = await createPath(owner);
    const a = await createStep(owner, id);
    await createStep(owner, id);

    await mutatePath(
      owner, id, "path.setStatus",
      { status: "active" },
    );

    await mutateStep(
      owner, id, a.entityId, "path.setStepStatus",
      { status: "completed" },
    );

    await mutateStep(
      owner, id, a.entityId, "path.archiveStep",
    );

    expect(await path(owner, id)).toMatchObject({
      totalSteps: 1,
      completedSteps: 0,
      progressBasisPoints: 0,
    });

    await mutateStep(
      owner, id, a.entityId, "path.restoreStep",
    );

    expect(await path(owner, id)).toMatchObject({
      totalSteps: 2,
      completedSteps: 1,
      progressBasisPoints: 5000,
    });
  });

  it("coordinates occupied-order moves and reconciles history", async () => {
    const owner = user();
    const { entityId: id } = await createPath(owner);

    const a = await createStep(owner, id);
    const b = await createStep(owner, id);
    const c = await createStep(owner, id);

    await mutateStep(
      owner, id, a.entityId, "path.reorderStep",
      { order: 2 },
    );

    expect((await step(owner, a.entityId)).order).toBe(2);
    expect((await step(owner, b.entityId)).order).toBe(0);
    expect((await step(owner, c.entityId)).order).toBe(1);

    expect((await step(owner, b.entityId)).version).toBe(2);

    // A subsequent mutation must reconcile the coordinated history.
    await mutatePath(
      owner, id, "path.updatePath",
      { changes: { favorite: true } },
    );
  });

  it("restores a step whose historical order is occupied", async () => {
    const owner = user();
    const { entityId: id } = await createPath(owner);

    const a = await createStep(owner, id);

    await mutateStep(
      owner, id, a.entityId, "path.archiveStep",
    );

    const b = await createStep(owner, id);

    expect((await step(owner, b.entityId)).order).toBe(0);

    await mutateStep(
      owner, id, a.entityId, "path.restoreStep",
    );

    expect((await step(owner, a.entityId)).order).toBe(0);
    expect((await step(owner, b.entityId)).order).toBe(1);

    await mutatePath(
      owner, id, "path.updatePath",
      { changes: { favorite: true } },
    );
  });

  it("changes dependencies and rejects circular dependencies atomically", async () => {
    const owner = user();
    const { entityId: id } = await createPath(owner);

    const a = await createStep(owner, id);
    const b = await createStep(owner, id, {
      dependencyIds: [a.entityId],
    });

    const before = await path(owner, id);
    const history = await events(owner, id);

    await expect(mutateStep(
      owner, id, a.entityId, "path.setStepDependencies",
      { dependencyIds: [b.entityId] },
    )).rejects.toMatchObject({
      code: "DEPENDENCY_CYCLE",
    });

    expect(await path(owner, id)).toEqual(before);
    expect(await events(owner, id)).toEqual(history);

    await mutateStep(
      owner, id, b.entityId, "path.setStepDependencies",
      { dependencyIds: [] },
    );

    expect((await step(owner, b.entityId)).dependencyIds)
      .toEqual([]);

    await mutateStep(
      owner, id, a.entityId, "path.setStepDependencies",
      { dependencyIds: [b.entityId] },
    );

    expect((await step(owner, a.entityId)).dependencyIds)
      .toEqual([b.entityId]);
  });

  it("rejects missing dependency references without creating documents", async () => {
    const owner = user();
    const { entityId: id } = await createPath(owner);

    await expect(createStep(owner, id, {
      dependencyIds: ["missing-step"],
    })).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(await count(
      owner, COLLECTIONS.GROWTH_PATH_STEPS,
    )).toBe(0);

    expect(await events(owner, id)).toHaveLength(1);

    expect(await count(
      owner, COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(1);
  });

  it("replays creation receipts and rejects conflicting operation reuse", async () => {
    const owner = user();
    const operationId = randomUUID();

    const first = await mutate(
      owner, "path.createPath",
      { title: "Original" }, operationId,
    );

    const replay = await mutate(
      owner, "path.createPath",
      { title: "Original" }, operationId,
    );

    expect(replay).toStrictEqual(first);

    await expect(mutate(
      owner, "path.createPath",
      { title: "Different" }, operationId,
    )).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(await count(
      owner, COLLECTIONS.GROWTH_PATHS,
    )).toBe(1);

    expect(await events(owner, first.entityId))
      .toHaveLength(1);
  });

  it("replays a step receipt including its original parent version", async () => {
    const owner = user();
    const { entityId: id } = await createPath(owner);
    const operationId = randomUUID();

    const payload = {
      pathId: id,
      expectedPathVersion: 1,
      title: "First step",
    };

    const first = await mutate(
      owner, "path.createStep", payload, operationId,
    );

    await createStep(owner, id);

    const replay = await mutate(
      owner, "path.createStep", payload, operationId,
    );

    expect(replay).toStrictEqual(first);
    expect(await count(
      owner, COLLECTIONS.GROWTH_PATH_STEPS,
    )).toBe(2);
  });

  it("rejects stale parent and step versions", async () => {
    const owner = user();
    const { entityId: id } = await createPath(owner);
    const { entityId: child } = await createStep(owner, id);

    await expect(mutate(owner, "path.createStep", {
      pathId: id,
      expectedPathVersion: 1,
      title: "Stale creation",
    })).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    await mutateStep(
      owner, id, child, "path.updateStep",
      { changes: { title: "New title" } },
    );

    const parent = await path(owner, id);

    await expect(mutate(owner, "path.updateStep", {
      pathId: id,
      expectedPathVersion: parent.version,
      entityId: child,
      expectedVersion: 1,
      changes: { title: "Stale update" },
    })).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });
  });

  it("isolates paths and steps between users", async () => {
    const owner = user();
    const other = user();

    const { entityId: id } = await createPath(owner);
    await createStep(owner, id);

    await expect(mutate(other, "path.updatePath", {
      entityId: id,
      expectedVersion: 2,
      changes: { title: "Unauthorized" },
    })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await expect(mutate(other, "path.createStep", {
      pathId: id,
      expectedPathVersion: 2,
      title: "Unauthorized step",
    })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    expect(await count(
      other, COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(0);
  });

  it("rejects corrupted history without persisting a mutation", async () => {
    const owner = user();
    const { entityId: id } = await createPath(owner);

    const history = await collection(
      owner, COLLECTIONS.GROWTH_PATH_EVENTS,
    ).where("entityId", "==", id).get();

    await history.docs[0].ref.delete();

    const before = await path(owner, id);

    await expect(mutatePath(
      owner, id, "path.updatePath",
      { changes: { title: "Must not persist" } },
    )).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(await path(owner, id)).toEqual(before);

    expect(await count(
      owner, COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(1);
  });
});
