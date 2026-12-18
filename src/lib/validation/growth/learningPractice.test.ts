import { describe, expect, it } from "vitest";

import {
  calculateGrowthUnitProgress,
  growthLearningItemSchema,
  growthLearningUnitSchema,
  growthLearningProgressEventSchema,
  growthLearningUrlSchema,
} from "./learning";

import {
  growthPracticeSessionSchema,
  growthPracticeSessionRevisionSchema,
  growthPracticeTimerSchema,
} from "./practice";

import {
  GROWTH_LEARNING_REQUEST_SCHEMAS,
  isGrowthLearningOperation,
} from "./learningMutations";

import {
  GROWTH_PRACTICE_REQUEST_SCHEMAS,
  isGrowthPracticeOperation,
} from "./practiceMutations";

const CREATED = "2026-12-16T10:00:00.000Z";
const UPDATED = "2026-12-16T12:00:00.000Z";
const STARTED = "2026-12-16T10:30:00.000Z";
const ENDED = "2026-12-16T11:30:00.000Z";

function metadata(id: string) {
  return {
    id,
    userId: "user-001",
    schemaVersion: 1,
    version: 1,
    createdAt: CREATED,
    updatedAt: UPDATED,
  };
}

function learningItem(
  changes: Record<string, unknown> = {},
) {
  return {
    ...metadata("learning-001"),
    title: "TypeScript course",
    normalizedTitle: "typescript course",
    type: "course",
    favorite: false,
    tagIds: [],
    skillIds: [],
    status: "planned",
    progressMode: "manual",
    progressBasisPoints: 0,
    totalUnits: 0,
    completedUnits: 0,
    progressSequence: 1,
    ...changes,
  };
}

function learningUnit(
  changes: Record<string, unknown> = {},
) {
  return {
    ...metadata("unit-001"),
    learningItemId: "learning-001",
    title: "Introduction",
    order: 0,
    status: "not-started",
    ...changes,
  };
}

function progressSnapshot(
  changes: Record<string, unknown> = {},
) {
  return {
    status: "planned",
    progressMode: "manual",
    progressBasisPoints: 0,
    totalUnits: 0,
    completedUnits: 0,
    ...changes,
  };
}

function progressEvent(
  changes: Record<string, unknown> = {},
) {
  return {
    id: "event-001",
    userId: "user-001",
    schemaVersion: 1,
    entityId: "learning-001",
    sequence: 1,
    operationId: "operation-001",
    occurredAt: CREATED,
    recordedAt: CREATED,
    type: "item-created",
    resulting: progressSnapshot(),
    ...changes,
  };
}

function practiceSnapshot(
  changes: Record<string, unknown> = {},
) {
  return {
    title: "Guitar practice",
    tagIds: [],
    skillIds: [],
    source: "manual",
    startedAt: STARTED,
    endedAt: ENDED,
    durationMs: 3600000,
    status: "recorded",
    ...changes,
  };
}

function practiceSession(
  changes: Record<string, unknown> = {},
) {
  return {
    ...metadata("session-001"),
    ...practiceSnapshot(),
    currentRevisionId: "revision-001",
    revisionNumber: 1,
    ...changes,
  };
}

function practiceRevision(
  changes: Record<string, unknown> = {},
) {
  return {
    id: "revision-001",
    userId: "user-001",
    schemaVersion: 1,
    entityType: "practice-session",
    entityId: "session-001",
    operationId: "operation-001",
    recordedAt: UPDATED,
    revisionNumber: 1,
    action: "created",
    snapshot: practiceSnapshot(),
    ...changes,
  };
}

function practiceTimer(
  changes: Record<string, unknown> = {},
) {
  return {
    ...metadata("current"),
    timerId: "timer-001",
    title: "Guitar practice",
    tagIds: [],
    skillIds: [],
    startedAt: CREATED,
    status: "running",
    runningSince: CREATED,
    accumulatedDurationMs: 0,
    ...changes,
  };
}

function request(
  operationType: string,
  payload: unknown,
) {
  return {
    operationId: "operation-001",
    operationType,
    payload,
  };
}

/* =========================================================
   Exact learning progress
========================================================= */

describe("Learning progress calculation", () => {
  it.each([
    [0, 0, 0],
    [0, 5, 0],
    [1, 3, 3333],
    [2, 3, 6666],
    [3, 5, 6000],
    [5, 5, 10000],
    [99999, 100000, 9999],
    [
      Number.MAX_SAFE_INTEGER - 1,
      Number.MAX_SAFE_INTEGER,
      9999,
    ],
    [
      Number.MAX_SAFE_INTEGER,
      Number.MAX_SAFE_INTEGER,
      10000,
    ],
  ])(
    "calculates %s completed out of %s as %s",
    (completed, total, expected) => {
      expect(
        calculateGrowthUnitProgress(completed, total),
      ).toBe(expected);
    },
  );

  it.each([
    [-1, 5],
    [6, 5],
    [1, 0],
    [0.5, 5],
    [1, 2.5],
    [0, Number.MAX_SAFE_INTEGER + 1],
  ])(
    "rejects invalid counts %s / %s",
    (completed, total) => {
      expect(() =>
        calculateGrowthUnitProgress(completed, total),
      ).toThrow(RangeError);
    },
  );
});

/* =========================================================
   Learning document validation
========================================================= */

describe("Learning item documents", () => {
  it("accepts a planned item", () => {
    expect(
      growthLearningItemSchema.safeParse(
        learningItem(),
      ).success,
    ).toBe(true);
  });

  it("accepts exact unit-based progress", () => {
    expect(
      growthLearningItemSchema.safeParse(
        learningItem({
          progressMode: "units",
          totalUnits: 3,
          completedUnits: 1,
          progressBasisPoints: 3333,
          status: "in-progress",
          startedAt: STARTED,
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts completed learning", () => {
    expect(
      growthLearningItemSchema.safeParse(
        learningItem({
          status: "completed",
          progressBasisPoints: 10000,
          startedAt: STARTED,
          completedAt: ENDED,
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { normalizedTitle: "incorrect" },
    { progressBasisPoints: -1 },
    { progressBasisPoints: 10001 },
    { progressBasisPoints: 10.5 },
    { totalUnits: 2, completedUnits: 3 },
    { status: "completed" },
    { status: "in-progress" },
    { startedAt: STARTED },
    { progressBasisPoints: 100 },
    { completedAt: ENDED },
    {
      progressMode: "units",
      totalUnits: 2,
      completedUnits: 1,
      progressBasisPoints: 0,
    },
    { skillIds: ["skill-001", "skill-001"] },
    { archivedAt: "2026-12-17T10:00:00.000Z" },
    { unexpectedField: true },
  ])("rejects inconsistent item %j", (changes) => {
    expect(
      growthLearningItemSchema.safeParse(
        learningItem(changes),
      ).success,
    ).toBe(false);
  });
});

describe("Learning unit documents", () => {
  it("accepts a new unit", () => {
    expect(
      growthLearningUnitSchema.safeParse(
        learningUnit(),
      ).success,
    ).toBe(true);
  });

  it("accepts a completed unit", () => {
    expect(
      growthLearningUnitSchema.safeParse(
        learningUnit({
          status: "completed",
          completedAt: ENDED,
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { status: "completed" },
    { completedAt: ENDED },
    { order: -1 },
    { estimatedDurationMs: 0 },
    { estimatedDurationMs: 1.5 },
    {
      status: "completed",
      completedAt: "2026-12-17T10:00:00.000Z",
    },
  ])("rejects inconsistent unit %j", (changes) => {
    expect(
      growthLearningUnitSchema.safeParse(
        learningUnit(changes),
      ).success,
    ).toBe(false);
  });
});

describe("Learning URLs", () => {
  it.each([
    "https://example.com/course",
    "http://example.com/course",
  ])("accepts %s", (url) => {
    expect(
      growthLearningUrlSchema.safeParse(url).success,
    ).toBe(true);
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,test",
    "file:///test",
    "https://user:password@example.com",
    "not-a-url",
  ])("rejects %s", (url) => {
    expect(
      growthLearningUrlSchema.safeParse(url).success,
    ).toBe(false);
  });
});

/* =========================================================
   Learning progress history
========================================================= */

describe("Learning progress events", () => {
  it("accepts an initial event", () => {
    expect(
      growthLearningProgressEventSchema.safeParse(
        progressEvent(),
      ).success,
    ).toBe(true);
  });

  it("accepts a subsequent unit event", () => {
    expect(
      growthLearningProgressEventSchema.safeParse(
        progressEvent({
          sequence: 2,
          type: "unit-created",
          unitId: "unit-001",
          previous: progressSnapshot(),
          resulting: progressSnapshot({
            totalUnits: 1,
          }),
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { sequence: 2 },
    { previous: progressSnapshot() },
    { unitId: "unit-001" },
    { type: "progress-updated" },
    {
      sequence: 2,
      type: "unit-created",
      previous: progressSnapshot(),
    },
    {
      occurredAt: "2026-12-17T10:00:00.000Z",
    },
  ])("rejects invalid event %j", (changes) => {
    expect(
      growthLearningProgressEventSchema.safeParse(
        progressEvent(changes),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Practice sessions and revisions
========================================================= */

describe("Practice session documents", () => {
  it("accepts manual practice", () => {
    expect(
      growthPracticeSessionSchema.safeParse(
        practiceSession(),
      ).success,
    ).toBe(true);
  });

  it("accepts timer practice with paused intervals", () => {
    expect(
      growthPracticeSessionSchema.safeParse(
        practiceSession({
          source: "timer",
          timerId: "timer-001",
          durationMs: 1800000,
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { durationMs: 0 },
    { durationMs: -1 },
    { durationMs: 1.5 },
    { durationMs: 3600001 },
    { endedAt: STARTED },
    { startedAt: ENDED },
    { source: "timer" },
    { timerId: "timer-001" },
    { endedAt: "2026-12-17T11:30:00.000Z" },
    { status: "archived" },
  ])("rejects invalid session %j", (changes) => {
    expect(
      growthPracticeSessionSchema.safeParse(
        practiceSession(changes),
      ).success,
    ).toBe(false);
  });
});

describe("Practice session revisions", () => {
  it("accepts an initial revision", () => {
    expect(
      growthPracticeSessionRevisionSchema.safeParse(
        practiceRevision(),
      ).success,
    ).toBe(true);
  });

  it("accepts a void revision", () => {
    expect(
      growthPracticeSessionRevisionSchema.safeParse(
        practiceRevision({
          id: "revision-002",
          action: "voided",
          revisionNumber: 2,
          previousRevisionId: "revision-001",
          snapshot: practiceSnapshot({
            status: "voided",
          }),
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    { revisionNumber: 2 },
    { previousRevisionId: "revision-000" },
    { entityType: "skill-assessment" },
    {
      snapshot: practiceSnapshot({
        status: "voided",
      }),
    },
    {
      action: "corrected",
      revisionNumber: 2,
      previousRevisionId: "revision-001",
    },
    {
      action: "voided",
      revisionNumber: 2,
      previousRevisionId: "revision-000",
    },
  ])("rejects invalid revision %j", (changes) => {
    expect(
      growthPracticeSessionRevisionSchema.safeParse(
        practiceRevision(changes),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Active practice timer validation
========================================================= */

describe("Practice timer documents", () => {
  it("accepts a running timer", () => {
    expect(
      growthPracticeTimerSchema.safeParse(
        practiceTimer(),
      ).success,
    ).toBe(true);
  });

  it("accepts a paused timer", () => {
    const timer = practiceTimer({
      status: "paused",
      accumulatedDurationMs: 1800000,
    });

    const { runningSince, ...pausedTimer } = timer;

    expect(runningSince).toBe(CREATED);

    expect(
      growthPracticeTimerSchema.safeParse(pausedTimer)
        .success,
    ).toBe(true);
  });

  it.each([
    { id: "another-timer" },
    { timerId: "" },
    { status: "paused" },
    { runningSince: undefined },
    { runningSince: "2026-12-17T10:00:00.000Z" },
    { runningSince: "2026-12-15T10:00:00.000Z" },
    { accumulatedDurationMs: -1 },
    { accumulatedDurationMs: 1 },
    { startedAt: STARTED },
  ])("rejects invalid timer %j", (changes) => {
    expect(
      growthPracticeTimerSchema.safeParse(
        practiceTimer(changes),
      ).success,
    ).toBe(false);
  });
});

/* =========================================================
   Mutation request contracts
========================================================= */

describe("Learning mutation requests", () => {
  const schemas = GROWTH_LEARNING_REQUEST_SCHEMAS;

  const createPayload = {
    title: "TypeScript",
    type: "course",
  };

  it("registers exactly eleven operations", () => {
    expect(Object.keys(schemas)).toHaveLength(11);

    for (const operation of Object.keys(schemas)) {
      expect(
        isGrowthLearningOperation(operation),
      ).toBe(true);
    }

    expect(
      isGrowthLearningOperation("learning.unknown"),
    ).toBe(false);

    expect(
      isGrowthLearningOperation("toString"),
    ).toBe(false);
  });

  it("applies safe creation defaults", () => {
    const parsed =
      schemas["learning.createItem"].parse(
        request("learning.createItem", createPayload),
      );

    expect(parsed.payload).toMatchObject({
      progressMode: "manual",
      favorite: false,
      tagIds: [],
      skillIds: [],
    });
  });

  it.each([
    { userId: "another-user" },
    { version: 2 },
    { status: "completed" },
    { progressBasisPoints: 10000 },
    { totalUnits: 5 },
    { completedUnits: 5 },
    { progressSequence: 10 },
    { completedAt: ENDED },
  ])("rejects controlled fields %j", (changes) => {
    expect(
      schemas["learning.createItem"].safeParse(
        request("learning.createItem", {
          ...createPayload,
          ...changes,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects empty updates", () => {
    expect(
      schemas["learning.updateItem"].safeParse(
        request("learning.updateItem", {
          entityId: "learning-001",
          expectedVersion: 1,
          changes: {},
        }),
      ).success,
    ).toBe(false);
  });

  it("allows explicit optional field removal", () => {
    expect(
      schemas["learning.updateItem"].safeParse(
        request("learning.updateItem", {
          entityId: "learning-001",
          expectedVersion: 1,
          changes: {
            description: null,
            organization: null,
            targetCompletionDate: null,
          },
        }),
      ).success,
    ).toBe(true);
  });

  it("rejects changing a unit's parent", () => {
    expect(
      schemas["learning.updateUnit"].safeParse(
        request("learning.updateUnit", {
          entityId: "unit-001",
          expectedVersion: 1,
          changes: {
            learningItemId: "another-item",
          },
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects out-of-range manual progress", () => {
    expect(
      schemas["learning.setProgress"].safeParse(
        request("learning.setProgress", {
          entityId: "learning-001",
          expectedVersion: 1,
          progressBasisPoints: 10001,
        }),
      ).success,
    ).toBe(false);
  });
});

describe("Practice mutation requests", () => {
  const schemas = GROWTH_PRACTICE_REQUEST_SCHEMAS;

  const manualPayload = {
    title: "Guitar practice",
    startedAt: STARTED,
    endedAt: ENDED,
    durationMs: 3600000,
  };

  it("registers exactly nine operations", () => {
    expect(Object.keys(schemas)).toHaveLength(9);

    for (const operation of Object.keys(schemas)) {
      expect(
        isGrowthPracticeOperation(operation),
      ).toBe(true);
    }

    expect(
      isGrowthPracticeOperation("practice.unknown"),
    ).toBe(false);

    expect(
      isGrowthPracticeOperation("constructor"),
    ).toBe(false);
  });

  it("accepts a manual recording request", () => {
    expect(
      schemas["practice.recordSession"].safeParse(
        request(
          "practice.recordSession",
          manualPayload,
        ),
      ).success,
    ).toBe(true);
  });

  it.each([
    { source: "timer" },
    { timerId: "timer-001" },
    { status: "voided" },
    { currentRevisionId: "revision-001" },
    { revisionNumber: 2 },
    { userId: "another-user" },
    { durationMs: 3600001 },
  ])("rejects invalid recording fields %j", (changes) => {
    expect(
      schemas["practice.recordSession"].safeParse(
        request("practice.recordSession", {
          ...manualPayload,
          ...changes,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects client-controlled timer timestamps", () => {
    expect(
      schemas["practice.startTimer"].safeParse(
        request("practice.startTimer", {
          title: "Practice",
          startedAt: STARTED,
        }),
      ).success,
    ).toBe(false);
  });

  it.each([
    "practice.pauseTimer",
    "practice.resumeTimer",
    "practice.finishTimer",
    "practice.discardTimer",
  ] as const)(
    "requires timer identity and version for %s",
    (operation) => {
      const schema = schemas[operation];

      expect(
        schema.safeParse(
          request(operation, {
            timerId: "timer-001",
            expectedVersion: 1,
          }),
        ).success,
      ).toBe(true);

      expect(
        schema.safeParse(
          request(operation, {
            expectedVersion: 1,
          }),
        ).success,
      ).toBe(false);

      expect(
        schema.safeParse(
          request(operation, {
            timerId: "timer-001",
          }),
        ).success,
      ).toBe(false);
    },
  );

  it("rejects client-controlled finish duration", () => {
    expect(
      schemas["practice.finishTimer"].safeParse(
        request("practice.finishTimer", {
          timerId: "timer-001",
          expectedVersion: 1,
          durationMs: 3600000,
        }),
      ).success,
    ).toBe(false);
  });

  it("rejects empty session corrections", () => {
    expect(
      schemas["practice.correctSession"].safeParse(
        request("practice.correctSession", {
          entityId: "session-001",
          expectedVersion: 1,
          changes: {},
        }),
      ).success,
    ).toBe(false);
  });
});
