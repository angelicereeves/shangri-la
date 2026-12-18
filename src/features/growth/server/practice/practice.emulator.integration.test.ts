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
  executeGrowthPracticeMutation,
} from "./executeMutation";

import {
  executeGrowthSkillMutation,
} from "../skills/executeMutation";



import type {
  GrowthPracticeOperation,
} from "@/lib/validation/growth/practiceMutations";

const ENABLED =
  process.env.GROWTH_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la";
const EMULATOR_HOST = testFirestoreHost;
const PREFIX = "growth-practice-test-";

const TIMESTAMP = "2026-12-16T12:00:00.000Z";



const describeEmulator =
  ENABLED ? describe : describe.skip;

describeEmulator("Practice Firestore integration", () => {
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
      `growth-practice-integration-${randomUUID()}`,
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
        COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
        COLLECTIONS.GROWTH_PRACTICE_TIMERS,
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

  function at(minutes: number): string {
    return new Date(
      Date.parse(TIMESTAMP) + minutes * 60000,
    ).toISOString();
  }

  function mutate(
    userId: string,
    operationType: GrowthPracticeOperation,
    payload: object,
    operationId = randomUUID(),
    timestamp = TIMESTAMP,
  ) {
    return executeGrowthPracticeMutation(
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

  function recordSession(
    owner: string,
    payload: object = {},
    operationId = randomUUID(),
  ) {
    return mutate(
      owner,
      "practice.recordSession",
      {
        title: "Guitar practice",
        startedAt: at(-60),
        endedAt: at(-30),
        durationMs: 1800000,
        ...payload,
      },
      operationId,
    );
  }

  function startTimer(
    owner: string,
    payload: object = {},
    operationId = randomUUID(),
    timestamp = TIMESTAMP,
  ) {
    return mutate(
      owner,
      "practice.startTimer",
      {
        title: "Guitar practice",
        ...payload,
      },
      operationId,
      timestamp,
    );
  }

  async function session(
    owner: string,
    id: string,
  ) {
    return (
      await collection(
        owner,
        COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
      ).doc(id).get()
    ).data();
  }

  async function currentTimer(owner: string) {
    return (
      await collection(
        owner,
        COLLECTIONS.GROWTH_PRACTICE_TIMERS,
      ).doc("current").get()
    ).data();
  }

  async function revisions(
    owner: string,
    sessionId: string,
  ) {
    const snapshot = await collection(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    ).where("entityId", "==", sessionId).get();

    return snapshot.docs
      .map((document) => document.data())
      .sort(
        (a, b) =>
          a.revisionNumber - b.revisionNumber,
      );
  }

  async function count(
    owner: string,
    name: string,
  ): Promise<number> {
    return (
      await collection(owner, name).get()
    ).size;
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

  async function assertRevisionChain(
    owner: string,
    sessionId: string,
    actions: readonly string[],
  ) {
    const history =
      await revisions(owner, sessionId);

    const stored =
      await session(owner, sessionId);

    expect(history).toHaveLength(actions.length);

    for (let index = 0; index < history.length; index++) {
      const revision = history[index];

      expect(revision).toMatchObject({
        userId: owner,
        entityId: sessionId,
        entityType: "practice-session",
        revisionNumber: index + 1,
        action: actions[index],
      });

      if (index === 0) {
        expect(revision.previousRevisionId)
          .toBeUndefined();
      } else {
        expect(revision.previousRevisionId)
          .toBe(history[index - 1].id);
      }
    }

    expect(stored?.currentRevisionId)
      .toBe(history.at(-1)?.id);

    expect(stored?.revisionNumber)
      .toBe(actions.length);

    expect(history.at(-1)?.snapshot)
      .toMatchObject({
        title: stored?.title,
        source: stored?.source,
        status: stored?.status,
        startedAt: stored?.startedAt,
        endedAt: stored?.endedAt,
        durationMs: stored?.durationMs,
        skillIds: stored?.skillIds,
        tagIds: stored?.tagIds,
      });
  }

  it("records a canonical manual session and initial revision", async () => {
    const owner = user();

    const created = await recordSession(owner);

    expect(created).toMatchObject({
      version: 1,
      changed: true,
    });

    expect(await session(owner, created.entityId))
      .toMatchObject({
        id: created.entityId,
        userId: owner,
        title: "Guitar practice",
        source: "manual",
        status: "recorded",
        durationMs: 1800000,
        startedAt: at(-60),
        endedAt: at(-30),
        version: 1,
        revisionNumber: 1,
        skillIds: [],
        tagIds: [],
      });

    await assertRevisionChain(
      owner,
      created.entityId,
      ["created"],
    );

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(1);
  });

  it("corrects a session while preserving immutable history", async () => {
    const owner = user();

    const created = await recordSession(owner, {
      notes: "Original notes",
    });

    const updated = await mutate(
      owner,
      "practice.correctSession",
      {
        entityId: created.entityId,
        expectedVersion: 1,
        changes: {
          title: "Fingerstyle practice",
          durationMs: 1200000,
          notes: null,
          reflection: "Improved consistency",
        },
        reason: "Corrected actual duration",
      },
    );

    expect(updated).toMatchObject({
      version: 2,
      changed: true,
    });

    const stored =
      await session(owner, created.entityId);

    expect(stored).toMatchObject({
      title: "Fingerstyle practice",
      durationMs: 1200000,
      source: "manual",
      reflection: "Improved consistency",
    });

    expect(stored?.notes).toBeUndefined();

    const history =
      await revisions(owner, created.entityId);

    expect(history[0].snapshot).toMatchObject({
      title: "Guitar practice",
      durationMs: 1800000,
      notes: "Original notes",
    });

    expect(history[1].reason)
      .toBe("Corrected actual duration");

    await assertRevisionChain(
      owner,
      created.entityId,
      ["created", "corrected"],
    );
  });

  it("preserves no-op versions and rejects stale corrections", async () => {
    const owner = user();
    const created = await recordSession(owner);

    const payload = {
      entityId: created.entityId,
      expectedVersion: 1,
      changes: {
        title: "Guitar practice",
      },
    };

    expect(await mutate(
      owner,
      "practice.correctSession",
      payload,
    )).toMatchObject({
      version: 1,
      changed: false,
    });

    await mutate(
      owner,
      "practice.correctSession",
      {
        ...payload,
        changes: { notes: "New notes" },
      },
    );

    await expect(mutate(
      owner,
      "practice.correctSession",
      payload,
    )).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    await assertRevisionChain(
      owner,
      created.entityId,
      ["created", "corrected"],
    );
  });

  it("rejects future sessions and invalid corrected durations", async () => {
    const owner = user();

    await expect(recordSession(owner, {
      startedAt: at(10),
      endedAt: at(40),
    })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    const created = await recordSession(owner);

    const before =
      await session(owner, created.entityId);

    await expect(mutate(
      owner,
      "practice.correctSession",
      {
        entityId: created.entityId,
        expectedVersion: 1,
        changes: {
          durationMs: 3600000,
        },
      },
    )).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(await session(owner, created.entityId))
      .toEqual(before);

    await assertRevisionChain(
      owner,
      created.entityId,
      ["created"],
    );

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(1);
  });

  it("voids and restores sessions without losing historical data", async () => {
    const owner = user();
    const created = await recordSession(owner);

    await mutate(
      owner,
      "practice.voidSession",
      {
        entityId: created.entityId,
        expectedVersion: 1,
        reason: "Recorded accidentally",
      },
    );

    expect(await session(owner, created.entityId))
      .toMatchObject({
        status: "voided",
        version: 2,
        durationMs: 1800000,
      });

    await expect(mutate(
      owner,
      "practice.correctSession",
      {
        entityId: created.entityId,
        expectedVersion: 2,
        changes: { title: "Updated" },
      },
    )).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    await mutate(
      owner,
      "practice.restoreSession",
      {
        entityId: created.entityId,
        expectedVersion: 2,
      },
    );

    expect(await session(owner, created.entityId))
      .toMatchObject({
        status: "recorded",
        version: 3,
        durationMs: 1800000,
      });

    await assertRevisionChain(
      owner,
      created.entityId,
      ["created", "voided", "restored"],
    );
  });

  it("records associated practice without modifying skill proficiency", async () => {
    const owner = user();

    const skill = await skillMutation(
      owner,
      "skill.createSkill",
      { title: "Guitar" },
    );

    const reference = collection(
      owner,
      COLLECTIONS.GROWTH_SKILLS,
    ).doc(skill.entityId);

    const before = (await reference.get()).data();

    const created = await recordSession(owner, {
      skillIds: [skill.entityId],
    });

    expect(await session(owner, created.entityId))
      .toMatchObject({
        skillIds: [skill.entityId],
      });

    expect((await reference.get()).data())
      .toEqual(before);
  });

  it("rejects missing and foreign skill associations", async () => {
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
      await expect(recordSession(owner, {
        skillIds: [skillId],
      })).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });
    }

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
    )).toBe(0);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    )).toBe(0);
  });

  it("rejects corrupted current revisions without partial writes", async () => {
    const owner = user();
    const created = await recordSession(owner);

    const before =
      await session(owner, created.entityId);

    const history =
      await revisions(owner, created.entityId);

    await collection(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    ).doc(history[0].id).update({
      "snapshot.title": "Corrupted title",
    });

    await expect(mutate(
      owner,
      "practice.correctSession",
      {
        entityId: created.entityId,
        expectedVersion: 1,
        changes: { notes: "Correction" },
      },
    )).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(await session(owner, created.entityId))
      .toEqual(before);

    expect(await revisions(owner, created.entityId))
      .toHaveLength(1);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(1);
  });

  it("creates exactly one persistent timer per user", async () => {
    const owner = user();

    const started = await startTimer(owner);

    expect(started).toMatchObject({
      version: 1,
      changed: true,
    });

    expect(await currentTimer(owner))
      .toMatchObject({
        id: "current",
        timerId: started.entityId,
        userId: owner,
        status: "running",
        startedAt: TIMESTAMP,
        runningSince: TIMESTAMP,
        accumulatedDurationMs: 0,
        version: 1,
      });

    await expect(startTimer(owner))
      .rejects.toMatchObject({
        code: "INVALID_TRANSITION",
      });

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_PRACTICE_TIMERS,
    )).toBe(1);
  });

  it("persists pause and resume and finishes with exact active duration", async () => {
    const owner = user();
    const started = await startTimer(owner);

    const timerId = started.entityId;

    await mutate(
      owner,
      "practice.pauseTimer",
      {
        timerId,
        expectedVersion: 1,
      },
      randomUUID(),
      at(20),
    );

    expect(await currentTimer(owner))
      .toMatchObject({
        status: "paused",
        accumulatedDurationMs: 1200000,
        version: 2,
      });

    expect(
      (await currentTimer(owner))?.runningSince,
    ).toBeUndefined();

    await mutate(
      owner,
      "practice.resumeTimer",
      {
        timerId,
        expectedVersion: 2,
      },
      randomUUID(),
      at(35),
    );

    expect(await currentTimer(owner))
      .toMatchObject({
        status: "running",
        accumulatedDurationMs: 1200000,
        runningSince: at(35),
        version: 3,
      });

    const finished = await mutate(
      owner,
      "practice.finishTimer",
      {
        timerId,
        expectedVersion: 3,
        reflection: "Productive practice",
      },
      randomUUID(),
      at(50),
    );

    expect(await currentTimer(owner))
      .toBeUndefined();

    expect(await session(owner, finished.entityId))
      .toMatchObject({
        source: "timer",
        timerId,
        startedAt: TIMESTAMP,
        endedAt: at(50),
        durationMs: 2100000,
        status: "recorded",
        reflection: "Productive practice",
        version: 1,
      });

    await assertRevisionChain(
      owner,
      finished.entityId,
      ["created"],
    );

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(4);
  });

  it("finishes paused timers without counting paused time", async () => {
    const owner = user();
    const started = await startTimer(owner);

    await mutate(
      owner,
      "practice.pauseTimer",
      {
        timerId: started.entityId,
        expectedVersion: 1,
      },
      randomUUID(),
      at(15),
    );

    const finished = await mutate(
      owner,
      "practice.finishTimer",
      {
        timerId: started.entityId,
        expectedVersion: 2,
      },
      randomUUID(),
      at(90),
    );

    expect(await session(owner, finished.entityId))
      .toMatchObject({
        durationMs: 900000,
        endedAt: at(90),
        source: "timer",
      });

    expect(await currentTimer(owner))
      .toBeUndefined();
  });

  it("rejects zero-duration completion without deleting the timer", async () => {
    const owner = user();
    const started = await startTimer(owner);

    const before = await currentTimer(owner);

    await expect(mutate(
      owner,
      "practice.finishTimer",
      {
        timerId: started.entityId,
        expectedVersion: 1,
      },
    )).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    expect(await currentTimer(owner))
      .toEqual(before);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
    )).toBe(0);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    )).toBe(0);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(1);
  });

  it("discards timers without creating sessions or revisions", async () => {
    const owner = user();
    const started = await startTimer(owner);

    const discarded = await mutate(
      owner,
      "practice.discardTimer",
      {
        timerId: started.entityId,
        expectedVersion: 1,
      },
      randomUUID(),
      at(20),
    );

    expect(discarded).toEqual({
      entityId: started.entityId,
      version: 1,
      changed: true,
    });

    expect(await currentTimer(owner))
      .toBeUndefined();

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
    )).toBe(0);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    )).toBe(0);
  });

  it("rejects stale timer identities after replacement", async () => {
    const owner = user();

    const first = await startTimer(owner);

    await mutate(
      owner,
      "practice.discardTimer",
      {
        timerId: first.entityId,
        expectedVersion: 1,
      },
    );

    const second = await startTimer(owner);

    expect(second.entityId)
      .not.toBe(first.entityId);

    await expect(mutate(
      owner,
      "practice.pauseTimer",
      {
        timerId: first.entityId,
        expectedVersion: 1,
      },
      randomUUID(),
      at(10),
    )).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    expect(await currentTimer(owner))
      .toMatchObject({
        timerId: second.entityId,
        version: 1,
        status: "running",
      });
  });

  it("rejects stale versions and invalid timer transitions", async () => {
    const owner = user();
    const started = await startTimer(owner);

    await expect(mutate(
      owner,
      "practice.resumeTimer",
      {
        timerId: started.entityId,
        expectedVersion: 1,
      },
    )).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    await mutate(
      owner,
      "practice.pauseTimer",
      {
        timerId: started.entityId,
        expectedVersion: 1,
      },
      randomUUID(),
      at(10),
    );

    await expect(mutate(
      owner,
      "practice.resumeTimer",
      {
        timerId: started.entityId,
        expectedVersion: 1,
      },
      randomUUID(),
      at(20),
    )).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    expect(await currentTimer(owner))
      .toMatchObject({
        version: 2,
        status: "paused",
      });
  });

  it("preserves associations archived after timer creation", async () => {
    const owner = user();

    const skill = await skillMutation(
      owner,
      "skill.createSkill",
      { title: "Guitar" },
    );

    const started = await startTimer(owner, {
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

    const finished = await mutate(
      owner,
      "practice.finishTimer",
      {
        timerId: started.entityId,
        expectedVersion: 1,
      },
      randomUUID(),
      at(20),
    );

    expect(await session(owner, finished.entityId))
      .toMatchObject({
        skillIds: [skill.entityId],
        durationMs: 1200000,
      });

    await expect(startTimer(
      owner,
      { skillIds: [skill.entityId] },
      randomUUID(),
      at(30),
    )).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });
  });

  it("allows only one concurrent timer start", async () => {
    const owner = user();

    const outcomes = await Promise.allSettled([
      startTimer(owner),
      startTimer(owner),
    ]);

    expect(outcomes.filter(
      (result) => result.status === "fulfilled",
    )).toHaveLength(1);

    expect(outcomes.find(
      (result) => result.status === "rejected",
    )).toMatchObject({
      status: "rejected",
      reason: {
        code: "INVALID_TRANSITION",
      },
    });

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_PRACTICE_TIMERS,
    )).toBe(1);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(1);
  }, 60000);

  it("allows only one concurrent timer completion", async () => {
    const owner = user();
    const started = await startTimer(owner);

    const payload = {
      timerId: started.entityId,
      expectedVersion: 1,
    };

    const outcomes = await Promise.allSettled([
      mutate(
        owner,
        "practice.finishTimer",
        payload,
        randomUUID(),
        at(20),
      ),

      mutate(
        owner,
        "practice.finishTimer",
        payload,
        randomUUID(),
        at(20),
      ),
    ]);

    expect(outcomes.filter(
      (result) => result.status === "fulfilled",
    )).toHaveLength(1);

    expect(outcomes.find(
      (result) => result.status === "rejected",
    )).toMatchObject({
      status: "rejected",
      reason: { code: "NOT_FOUND" },
    });

    expect(await currentTimer(owner))
      .toBeUndefined();

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
    )).toBe(1);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    )).toBe(1);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(2);
  }, 60000);

  it("replays timer completion without affecting a replacement timer", async () => {
    const owner = user();
    const started = await startTimer(owner);

    const operationId = randomUUID();

    const payload = {
      timerId: started.entityId,
      expectedVersion: 1,
    };

    const finished = await mutate(
      owner,
      "practice.finishTimer",
      payload,
      operationId,
      at(20),
    );

    const replacement = await startTimer(
      owner,
      {},
      randomUUID(),
      at(30),
    );

    const replay = await mutate(
      owner,
      "practice.finishTimer",
      payload,
      operationId,
      at(40),
    );

    expect(replay).toEqual(finished);

    expect(await currentTimer(owner))
      .toMatchObject({
        timerId: replacement.entityId,
        version: 1,
      });

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
    )).toBe(1);
  });

  it("replays manual sessions and rejects conflicting operation IDs", async () => {
    const owner = user();
    const operationId = randomUUID();

    const first = await recordSession(
      owner,
      {},
      operationId,
    );

    expect(await recordSession(
      owner,
      {},
      operationId,
    )).toEqual(first);

    await expect(recordSession(
      owner,
      { title: "Different practice" },
      operationId,
    )).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    await expect(skillMutation(
      owner,
      "skill.createSkill",
      { title: "Guitar" },
      operationId,
    )).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
    )).toBe(1);
  });

  it("isolates sessions and active timers between users", async () => {
    const owner = user();
    const outsider = user();

    const created = await recordSession(owner);

    const first = await startTimer(owner);
    const second = await startTimer(outsider);

    await expect(mutate(
      outsider,
      "practice.correctSession",
      {
        entityId: created.entityId,
        expectedVersion: 1,
        changes: { title: "Unauthorized" },
      },
    )).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await expect(mutate(
      outsider,
      "practice.discardTimer",
      {
        timerId: first.entityId,
        expectedVersion: 1,
      },
    )).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    expect(await currentTimer(owner))
      .toMatchObject({
        timerId: first.entityId,
      });

    expect(await currentTimer(outsider))
      .toMatchObject({
        timerId: second.entityId,
      });
  });

  it("rejects corrupted timers without creating sessions", async () => {
    const owner = user();
    const started = await startTimer(owner);

    await collection(
      owner,
      COLLECTIONS.GROWTH_PRACTICE_TIMERS,
    ).doc("current").update({
      accumulatedDurationMs: 999999999,
    });

    const before = await currentTimer(owner);

    await expect(mutate(
      owner,
      "practice.finishTimer",
      {
        timerId: started.entityId,
        expectedVersion: 1,
      },
      randomUUID(),
      at(20),
    )).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(await currentTimer(owner))
      .toEqual(before);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
    )).toBe(0);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    )).toBe(0);

    expect(await count(
      owner,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    )).toBe(1);
  });
});
