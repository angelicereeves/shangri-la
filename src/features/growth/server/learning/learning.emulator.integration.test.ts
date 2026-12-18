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
  executeGrowthLearningMutation,
} from "./executeMutation";

import {
  executeGrowthSkillMutation,
} from "../skills/executeMutation";



import type {
  GrowthLearningOperation,
} from "@/lib/validation/growth/learningMutations";

const ENABLED =
  process.env.GROWTH_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la";
const EMULATOR_HOST = testFirestoreHost;
const PREFIX = "growth-learning-test-";

const TIMESTAMP = "2026-12-16T12:00:00.000Z";



const describeEmulator =
  ENABLED ? describe : describe.skip;

describeEmulator("Learning Firestore integration", () => {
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
      `growth-learning-integration-${randomUUID()}`,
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
        COLLECTIONS.GROWTH_LEARNING_ITEMS,
        COLLECTIONS.GROWTH_LEARNING_UNITS,
        COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
        COLLECTIONS.GROWTH_SKILLS,
        COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
        COLLECTIONS.GROWTH_RECORD_REVISIONS,
        COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
        COLLECTIONS.GROWTH_DOMAINS,
        COLLECTIONS.GROWTH_CATEGORIES,
        COLLECTIONS.GROWTH_TAGS,
        COLLECTIONS.GROWTH_UNIQUE_KEYS,
        COLLECTIONS.GROWTH_METADATA,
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

  function mutate(
    userId: string,
    operationType: GrowthLearningOperation,
    payload: object,
    operationId = randomUUID(),
    timestamp = TIMESTAMP,
  ) {
    return executeGrowthLearningMutation(
      {
        userId,
        request: {
          operationId,
          operationType,
          payload,
        },
      },
      {
        database,
        createTimestamp: () => timestamp,
      },
    );
  }

  function createItem(
    owner: string,
    payload: object = {},
  ) {
    return mutate(
      owner,
      "learning.createItem",
      {
        title: "TypeScript course",
        type: "course",
        ...payload,
      },
    );
  }

  function createUnit(
    owner: string,
    learningItemId: string,
    payload: object = {},
  ) {
    return mutate(
      owner,
      "learning.createUnit",
      {
        learningItemId,
        title: "Lesson one",
        order: 0,
        ...payload,
      },
    );
  }

  async function item(
    owner: string,
    id: string,
  ) {
    return (
      await collection(
        owner,
        COLLECTIONS.GROWTH_LEARNING_ITEMS,
      ).doc(id).get()
    ).data();
  }

  async function unit(
    owner: string,
    id: string,
  ) {
    return (
      await collection(
        owner,
        COLLECTIONS.GROWTH_LEARNING_UNITS,
      ).doc(id).get()
    ).data();
  }

  async function events(
    owner: string,
    itemId: string,
  ) {
    const snapshot = await collection(
      owner,
      COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
    ).where("entityId", "==", itemId).get();

    return snapshot.docs
      .map((document) => document.data())
      .sort((a, b) => a.sequence - b.sequence);
  }

  async function count(
    owner: string,
    name: string,
  ): Promise<number> {
    return (
      await collection(owner, name).get()
    ).size;
  }

  function setProgress(
    owner: string,
    entityId: string,
    expectedVersion: number,
    progressBasisPoints: number,
  ) {
    return mutate(
      owner,
      "learning.setProgress",
      {
        entityId,
        expectedVersion,
        progressBasisPoints,
      },
    );
  }

  function updateUnit(
    owner: string,
    entityId: string,
    expectedVersion: number,
    changes: object,
  ) {
    return mutate(
      owner,
      "learning.updateUnit",
      {
        entityId,
        expectedVersion,
        changes,
      },
    );
  }

  function skillMutation(
    owner: string,
    operationType: string,
    payload: object,
    operationId = randomUUID(),
  ) {
    return executeGrowthSkillMutation(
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
        createTimestamp: () => TIMESTAMP,
      },
    );
  }

  async function assertHistory(
    owner: string,
    itemId: string,
    expectedLength: number,
  ) {
    const history = await events(owner, itemId);
    const stored = await item(owner, itemId);

    expect(history).toHaveLength(expectedLength);

    expect(stored?.progressSequence)
      .toBe(expectedLength);

    for (let index = 0; index < history.length; index++) {
      const event = history[index];

      expect(event).toMatchObject({
        sequence: index + 1,
        entityId: itemId,
        userId: owner,
      });

      if (index === 0) {
        expect(event.type).toBe("item-created");
        expect(event.previous).toBeUndefined();
      } else {
        expect(event.previous).toEqual(
          history[index - 1].resulting,
        );
      }
    }

    expect(history.at(-1)?.resulting).toEqual({
      status: stored?.status,
      progressMode: stored?.progressMode,
      progressBasisPoints: stored?.progressBasisPoints,
      totalUnits: stored?.totalUnits,
      completedUnits: stored?.completedUnits,
    });
  }

  /* =====================================================
     Learning item definitions
  ===================================================== */

  it("creates an item, initial event and receipt atomically", async () => {
    const owner = user();

    const created = await createItem(owner, {
      title: "  TypeScript course  ",
    });

    expect(created).toMatchObject({
      version: 1,
      changed: true,
    });

    expect(await item(owner, created.entityId))
      .toMatchObject({
        id: created.entityId,
        userId: owner,
        title: "TypeScript course",
        normalizedTitle: "typescript course",
        status: "planned",
        progressMode: "manual",
        progressBasisPoints: 0,
        totalUnits: 0,
        completedUnits: 0,
        progressSequence: 1,
        favorite: false,
        tagIds: [],
        skillIds: [],
        version: 1,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
      });

    await assertHistory(owner, created.entityId, 1);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(1);
  });

  it("updates editable fields without creating progress history", async () => {
    const owner = user();

    const created = await createItem(owner, {
      description: "Original",
      provider: "Example provider",
    });

    const updated = await mutate(
      owner,
      "learning.updateItem",
      {
        entityId: created.entityId,
        expectedVersion: 1,
        changes: {
          title: "Advanced TypeScript",
          description: null,
          provider: null,
          favorite: true,
        },
      },
    );

    expect(updated).toMatchObject({
      version: 2,
      changed: true,
    });

    const stored = await item(owner, created.entityId);

    expect(stored).toMatchObject({
      title: "Advanced TypeScript",
      normalizedTitle: "advanced typescript",
      favorite: true,
    });

    expect(stored?.description).toBeUndefined();
    expect(stored?.provider).toBeUndefined();

    await assertHistory(owner, created.entityId, 1);
  });

  it("preserves no-op versions and rejects stale versions", async () => {
    const owner = user();
    const created = await createItem(owner);

    const payload = {
      entityId: created.entityId,
      expectedVersion: 1,
      changes: {
        title: "TypeScript course",
      },
    };

    expect(await mutate(
      owner,
      "learning.updateItem",
      payload,
    )).toMatchObject({
      version: 1,
      changed: false,
    });

    await mutate(
      owner,
      "learning.updateItem",
      {
        ...payload,
        changes: { favorite: true },
      },
    );

    await expect(mutate(
      owner,
      "learning.updateItem",
      payload,
    )).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    await assertHistory(owner, created.entityId, 1);
  });

  it("rejects missing and foreign associated skills", async () => {
    const owner = user();
    const outsider = user();

    const foreign = await skillMutation(
      outsider,
      "skill.createSkill",
      { title: "Foreign skill" },
    );

    for (const skillId of [
      randomUUID(),
      foreign.entityId,
    ]) {
      await expect(createItem(owner, {
        skillIds: [skillId],
      })).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });
    }

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_LEARNING_ITEMS,
    )).toBe(0);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
    )).toBe(0);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(0);
  });

  it("preserves existing archived skill links but rejects new ones", async () => {
    const owner = user();

    const skill = await skillMutation(
      owner,
      "skill.createSkill",
      { title: "TypeScript" },
    );

    const created = await createItem(owner, {
      skillIds: [skill.entityId],
    });

    await skillMutation(
      owner,
      "skill.archiveSkill",
      {
        entityId: skill.entityId,
        expectedVersion: 1,
      },
    );

    await expect(createItem(owner, {
      skillIds: [skill.entityId],
    })).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    await mutate(
      owner,
      "learning.updateItem",
      {
        entityId: created.entityId,
        expectedVersion: 1,
        changes: { favorite: true },
      },
    );

    expect(await item(owner, created.entityId))
      .toMatchObject({
        skillIds: [skill.entityId],
        favorite: true,
      });
  });

  /* =====================================================
     Manual progress and lifecycle
  ===================================================== */

  it("records manual progress, completion and reopening", async () => {
    const owner = user();
    const created = await createItem(owner);

    await setProgress(owner, created.entityId, 1, 2500);

    expect(await item(owner, created.entityId))
      .toMatchObject({
        status: "in-progress",
        progressBasisPoints: 2500,
        startedAt: TIMESTAMP,
        version: 2,
      });

    await setProgress(owner, created.entityId, 2, 10000);

    expect(await item(owner, created.entityId))
      .toMatchObject({
        status: "completed",
        completedAt: TIMESTAMP,
        version: 3,
      });

    await setProgress(owner, created.entityId, 3, 5000);

    const reopened = await item(owner, created.entityId);

    expect(reopened).toMatchObject({
      status: "in-progress",
      progressBasisPoints: 5000,
      version: 4,
    });

    expect(reopened?.completedAt).toBeUndefined();

    await assertHistory(owner, created.entityId, 4);
  });

  it("does not append history for unchanged manual progress", async () => {
    const owner = user();
    const created = await createItem(owner);

    await setProgress(owner, created.entityId, 1, 4000);

    expect(await setProgress(
      owner,
      created.entityId,
      2,
      4000,
    )).toMatchObject({
      version: 2,
      changed: false,
    });

    await assertHistory(owner, created.entityId, 2);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(3);
  });

  it("supports pause, abandonment and resumption", async () => {
    const owner = user();
    const created = await createItem(owner);

    await setProgress(owner, created.entityId, 1, 2000);

    for (const [version, status] of [
      [2, "paused"],
      [3, "abandoned"],
      [4, "in-progress"],
    ] as const) {
      await mutate(
        owner,
        "learning.setStatus",
        {
          entityId: created.entityId,
          expectedVersion: version,
          status,
        },
      );

      expect(await item(owner, created.entityId))
        .toMatchObject({
          status,
          progressBasisPoints: 2000,
          version: version + 1,
        });
    }

    await assertHistory(owner, created.entityId, 5);
  });

  /* =====================================================
     Learning units and derived progress
  ===================================================== */

  it("creates units and derives exact completion progress", async () => {
    const owner = user();

    const created = await createItem(owner, {
      progressMode: "units",
    });

    const first = await createUnit(owner, created.entityId);

    const second = await createUnit(owner, created.entityId, {
      title: "Lesson two",
      order: 1,
    });

    expect(await item(owner, created.entityId))
      .toMatchObject({
        totalUnits: 2,
        completedUnits: 0,
        progressBasisPoints: 0,
        version: 3,
      });

    await updateUnit(
      owner,
      first.entityId,
      1,
      { status: "completed" },
    );

    expect(await item(owner, created.entityId))
      .toMatchObject({
        completedUnits: 1,
        progressBasisPoints: 5000,
        status: "in-progress",
      });

    await updateUnit(
      owner,
      second.entityId,
      1,
      { status: "completed" },
    );

    expect(await item(owner, created.entityId))
      .toMatchObject({
        totalUnits: 2,
        completedUnits: 2,
        progressBasisPoints: 10000,
        status: "completed",
        version: 5,
      });

    await assertHistory(owner, created.entityId, 5);
  });

  it("reopens a completed item when a unit is reopened", async () => {
    const owner = user();

    const created = await createItem(owner, {
      progressMode: "units",
    });

    const lesson = await createUnit(owner, created.entityId);

    await updateUnit(
      owner,
      lesson.entityId,
      1,
      { status: "completed" },
    );

    await updateUnit(
      owner,
      lesson.entityId,
      2,
      { status: "in-progress" },
    );

    expect(await item(owner, created.entityId))
      .toMatchObject({
        status: "in-progress",
        completedUnits: 0,
        progressBasisPoints: 0,
      });

    expect(
      (await unit(owner, lesson.entityId))?.completedAt,
    ).toBeUndefined();

    expect(
      (await item(owner, created.entityId))?.completedAt,
    ).toBeUndefined();

    await assertHistory(owner, created.entityId, 4);
  });

  it("archives and restores units without losing their state", async () => {
    const owner = user();

    const created = await createItem(owner, {
      progressMode: "units",
    });

    const first = await createUnit(owner, created.entityId);
    const second = await createUnit(owner, created.entityId);

    await updateUnit(
      owner,
      first.entityId,
      1,
      { status: "completed" },
    );

    await mutate(
      owner,
      "learning.archiveUnit",
      {
        entityId: second.entityId,
        expectedVersion: 1,
      },
    );

    expect(await item(owner, created.entityId))
      .toMatchObject({
        totalUnits: 1,
        completedUnits: 1,
        progressBasisPoints: 10000,
        status: "completed",
      });

    await mutate(
      owner,
      "learning.restoreUnit",
      {
        entityId: second.entityId,
        expectedVersion: 2,
      },
    );

    expect(await item(owner, created.entityId))
      .toMatchObject({
        totalUnits: 2,
        completedUnits: 1,
        progressBasisPoints: 5000,
        status: "in-progress",
      });

    expect(await unit(owner, second.entityId))
      .toMatchObject({
        status: "not-started",
        version: 3,
      });

    expect(
      (await unit(owner, second.entityId))?.archivedAt,
    ).toBeUndefined();

    await assertHistory(owner, created.entityId, 6);
  });

  it("keeps descriptive unit edits independent of parent progress", async () => {
    const owner = user();
    const created = await createItem(owner);
    const lesson = await createUnit(owner, created.entityId);

    const before = await item(owner, created.entityId);

    const updated = await updateUnit(
      owner,
      lesson.entityId,
      1,
      {
        title: "Updated lesson",
        order: 4,
        notes: "Review generics",
      },
    );

    expect(updated).toMatchObject({
      version: 2,
      changed: true,
    });

    expect(await item(owner, created.entityId))
      .toEqual(before);

    await assertHistory(owner, created.entityId, 2);
  });

  it("switches progress modes using authoritative unit counts", async () => {
    const owner = user();
    const created = await createItem(owner);

    await setProgress(owner, created.entityId, 1, 7500);

    const lesson = await createUnit(owner, created.entityId);

    await createUnit(owner, created.entityId);

    await updateUnit(
      owner,
      lesson.entityId,
      1,
      { status: "completed" },
    );

    expect(await item(owner, created.entityId))
      .toMatchObject({
        progressMode: "manual",
        progressBasisPoints: 7500,
        totalUnits: 2,
        completedUnits: 1,
        version: 5,
      });

    await mutate(
      owner,
      "learning.setProgressMode",
      {
        entityId: created.entityId,
        expectedVersion: 5,
        progressMode: "units",
      },
    );

    expect(await item(owner, created.entityId))
      .toMatchObject({
        progressMode: "units",
        progressBasisPoints: 5000,
        version: 6,
      });

    await expect(setProgress(
      owner,
      created.entityId,
      6,
      9000,
    )).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    await mutate(
      owner,
      "learning.setProgressMode",
      {
        entityId: created.entityId,
        expectedVersion: 6,
        progressMode: "manual",
      },
    );

    expect(await item(owner, created.entityId))
      .toMatchObject({
        progressMode: "manual",
        progressBasisPoints: 5000,
        version: 7,
      });

    await assertHistory(owner, created.entityId, 7);
  });

  it("preserves units and history across item archive and restore", async () => {
    const owner = user();
    const created = await createItem(owner);
    const lesson = await createUnit(owner, created.entityId);

    await mutate(
      owner,
      "learning.archiveItem",
      {
        entityId: created.entityId,
        expectedVersion: 2,
      },
    );

    expect(
      (await item(owner, created.entityId))?.archivedAt,
    ).toBe(TIMESTAMP);

    await expect(createUnit(
      owner,
      created.entityId,
    )).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    await expect(updateUnit(
      owner,
      lesson.entityId,
      1,
      { status: "completed" },
    )).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    await mutate(
      owner,
      "learning.restoreItem",
      {
        entityId: created.entityId,
        expectedVersion: 3,
      },
    );

    expect(
      (await item(owner, created.entityId))?.archivedAt,
    ).toBeUndefined();

    expect(await unit(owner, lesson.entityId))
      .toMatchObject({
        status: "not-started",
        version: 1,
      });

    await assertHistory(owner, created.entityId, 2);
  });

  it("blocks unit and progress mutations while learning is abandoned", async () => {
    const owner = user();
    const created = await createItem(owner);

    await mutate(
      owner,
      "learning.setStatus",
      {
        entityId: created.entityId,
        expectedVersion: 1,
        status: "abandoned",
      },
    );

    await expect(createUnit(
      owner,
      created.entityId,
    )).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    await expect(setProgress(
      owner,
      created.entityId,
      2,
      5000,
    )).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_LEARNING_UNITS,
    )).toBe(0);

    await assertHistory(owner, created.entityId, 2);
  });

  /* =====================================================
     Concurrency and operation receipts
  ===================================================== */

  it("serializes concurrent unit creation and completion", async () => {
    const owner = user();

    const created = await createItem(owner, {
      progressMode: "units",
    });

    const [first, second] = await Promise.all([
      createUnit(owner, created.entityId, {
        title: "First lesson",
      }),

      createUnit(owner, created.entityId, {
        title: "Second lesson",
        order: 1,
      }),
    ]);

    expect(first.entityId).not.toBe(second.entityId);

    await Promise.all([
      updateUnit(
        owner,
        first.entityId,
        1,
        { status: "completed" },
      ),

      updateUnit(
        owner,
        second.entityId,
        1,
        { status: "completed" },
      ),
    ]);

    expect(await item(owner, created.entityId))
      .toMatchObject({
        totalUnits: 2,
        completedUnits: 2,
        progressBasisPoints: 10000,
        status: "completed",
        version: 5,
      });

    await assertHistory(owner, created.entityId, 5);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(5);
  }, 60000);

  it("replays creation without duplicating entities or events", async () => {
    const owner = user();
    const operationId = randomUUID();

    const payload = {
      title: "Replay course",
      type: "course",
    };

    const first = await mutate(
      owner,
      "learning.createItem",
      payload,
      operationId,
    );

    const replay = await mutate(
      owner,
      "learning.createItem",
      payload,
      operationId,
    );

    expect(replay).toEqual(first);

    await expect(mutate(
      owner,
      "learning.createItem",
      {
        ...payload,
        title: "Different course",
      },
      operationId,
    )).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_LEARNING_ITEMS,
    )).toBe(1);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(1);

    await assertHistory(owner, first.entityId, 1);
  });

  it("detects receipt conflicts across Skills and Learning", async () => {
    const owner = user();
    const operationId = randomUUID();

    await skillMutation(
      owner,
      "skill.createSkill",
      { title: "TypeScript" },
      operationId,
    );

    await expect(mutate(
      owner,
      "learning.createItem",
      {
        title: "TypeScript course",
        type: "course",
      },
      operationId,
    )).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_LEARNING_ITEMS,
    )).toBe(0);

    const secondOperationId = randomUUID();

    await mutate(
      owner,
      "learning.createItem",
      {
        title: "TypeScript course",
        type: "course",
      },
      secondOperationId,
    );

    await expect(skillMutation(
      owner,
      "skill.createSkill",
      { title: "Another skill" },
      secondOperationId,
    )).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });
  });

  it("isolates learning items and units between users", async () => {
    const owner = user();
    const outsider = user();

    const created = await createItem(owner);
    const lesson = await createUnit(owner, created.entityId);

    await expect(setProgress(
      outsider,
      created.entityId,
      2,
      5000,
    )).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await expect(createUnit(
      outsider,
      created.entityId,
    )).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    await expect(updateUnit(
      outsider,
      lesson.entityId,
      1,
      { status: "completed" },
    )).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    expect(await count(
      outsider,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(0);

    await assertHistory(owner, created.entityId, 2);
  });

  /* =====================================================
     Integrity failures and atomic rollback
  ===================================================== */

  it("rejects corrupted unit projections without partial writes", async () => {
    const owner = user();

    const created = await createItem(owner, {
      progressMode: "units",
    });

    const lesson = await createUnit(owner, created.entityId);

    await collection(
      owner,
      COLLECTIONS.GROWTH_LEARNING_ITEMS,
    ).doc(created.entityId).update({
      totalUnits: 2,
    });

    const before = await unit(owner, lesson.entityId);

    await expect(updateUnit(
      owner,
      lesson.entityId,
      1,
      { status: "completed" },
    )).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(await unit(owner, lesson.entityId))
      .toEqual(before);

    expect(await events(owner, created.entityId))
      .toHaveLength(2);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(2);
  });

  it("rejects broken history without persisting a new unit or receipt", async () => {
    const owner = user();
    const created = await createItem(owner);

    await setProgress(owner, created.entityId, 1, 2500);

    const history = await events(owner, created.entityId);

    await collection(
      owner,
      COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
    ).doc(history[0].id).delete();

    const before = await item(owner, created.entityId);

    await expect(createUnit(
      owner,
      created.entityId,
    )).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(await item(owner, created.entityId))
      .toEqual(before);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_LEARNING_UNITS,
    )).toBe(0);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(2);
  });
});
