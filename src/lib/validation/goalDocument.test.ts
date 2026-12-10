import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import { z } from "zod";

import type {
  Goal,
  GoalLifecycleDates,
  GoalOwnedEntity,
} from "@/types/goals";

import {
  goalOwnedEntitySchema,
} from "./goalEntity";

import {
  goalLifecycleDatesSchema,
} from "./goalLifecycle";

import {
  goalDocumentSchema,
} from "./goalDocument";

/* =========================================================
   Test fixtures
   ========================================================= */

const CREATED_AT =
  "2026-12-07T10:00:00Z";

const ACTIVATED_AT =
  "2026-12-07T11:00:00Z";

const CHANGED_AT =
  "2026-12-07T12:00:00Z";

const UPDATED_AT =
  "2026-12-07T13:00:00Z";

const DATE_KEY =
  "2026-12-07";

const ownedEntity = {
  id: "goal-1",
  userId: "user-1",
  version: 1,
  createdAt: CREATED_AT,
  updatedAt: UPDATED_AT,
} satisfies GoalOwnedEntity;

const initialLifecycle = {
  statusChangedAt: CREATED_AT,
  statusChangedDateKey: DATE_KEY,
} satisfies GoalLifecycleDates;

const activeLifecycle = {
  firstActivatedAt: ACTIVATED_AT,
  firstActivationDateKey: DATE_KEY,
  statusChangedAt: ACTIVATED_AT,
  statusChangedDateKey: DATE_KEY,
  activeSince: ACTIVATED_AT,
} satisfies GoalLifecycleDates;

const pausedLifecycle = {
  firstActivatedAt: ACTIVATED_AT,
  firstActivationDateKey: DATE_KEY,
  statusChangedAt: CHANGED_AT,
  statusChangedDateKey: DATE_KEY,
  pausedSince: CHANGED_AT,
} satisfies GoalLifecycleDates;

const completedLifecycle = {
  firstActivatedAt: ACTIVATED_AT,
  firstActivationDateKey: DATE_KEY,
  statusChangedAt: CHANGED_AT,
  statusChangedDateKey: DATE_KEY,
  completedAt: CHANGED_AT,
  completionDateKey: DATE_KEY,
} satisfies GoalLifecycleDates;

const abandonedLifecycle = {
  firstActivatedAt: ACTIVATED_AT,
  firstActivationDateKey: DATE_KEY,
  statusChangedAt: CHANGED_AT,
  statusChangedDateKey: DATE_KEY,
  abandonedAt: CHANGED_AT,
  abandonmentDateKey: DATE_KEY,
} satisfies GoalLifecycleDates;

const baseGoal = {
  ...ownedEntity,

  title: "Learn Albanian",

  status: "not_started",

  lifecycleDates: initialLifecycle,

  measurement: {
    type: "completion",
  },

  measurementProjection: {
    goalId: "goal-1",
    measurementRevision: 1,
    historyVersion: 1,

    status: "ready",

    state: {
      type: "completion",
      isComplete: false,
    },

    latestEffectiveRecordId: null,

    calculatedAt: CREATED_AT,
  },

  planning: {
    type: "open_ended",
    linearPacingEnabled: false,
  },

  associations: {
    visionIds: [],
    valueIds: [],
    aspirationIds: [],
    tags: [],
  },

  isFavorite: false,
  isPinned: false,

  order: 0,

  configurationRevision: 1,
  measurementRevision: 1,
  planningRevision: 1,
  structuralVersion: 1,
  historyVersion: 1,
} satisfies Goal;

const activeGoal = {
  ...baseGoal,
  status: "active",
  lifecycleDates: activeLifecycle,
} as const;

const pausedGoal = {
  ...baseGoal,
  status: "paused",
  lifecycleDates: pausedLifecycle,
} as const;

const completedGoal = {
  ...baseGoal,

  status: "completed",

  lifecycleDates: completedLifecycle,

  measurementProjection: {
    ...baseGoal.measurementProjection,

    state: {
      type: "completion",
      isComplete: true,
    },

    calculatedAt: CHANGED_AT,
  },
} as const;

const abandonedGoal = {
  ...baseGoal,
  status: "abandoned",
  lifecycleDates: abandonedLifecycle,
} as const;

const validGoals = [
  baseGoal,
  activeGoal,
  pausedGoal,
  completedGoal,
  abandonedGoal,
];

/* =========================================================
   Type contracts
   ========================================================= */

describe("Persisted goal type contracts", () => {
  it("matches the shared owned entity type", () => {
    expectTypeOf<
      z.infer<typeof goalOwnedEntitySchema>
    >().toEqualTypeOf<GoalOwnedEntity>();
  });

  it("matches the lifecycle date type", () => {
    expectTypeOf<
      z.infer<typeof goalLifecycleDatesSchema>
    >().toEqualTypeOf<GoalLifecycleDates>();
  });

  it("matches the persisted goal type", () => {
    expectTypeOf<
      z.infer<typeof goalDocumentSchema>
    >().toExtend<Goal>();

    expectTypeOf<
      Goal
    >().toExtend<
      z.infer<typeof goalDocumentSchema>
    >();
  });
});

/* =========================================================
   Shared owned entity validation
   ========================================================= */

describe("Shared goal entity validation", () => {
  it("accepts a valid owned entity", () => {
    expect(
      goalOwnedEntitySchema.parse(ownedEntity),
    ).toEqual(ownedEntity);
  });

  it("accepts matching creation and update timestamps", () => {
    expect(
      goalOwnedEntitySchema.safeParse({
        ...ownedEntity,
        updatedAt: CREATED_AT,
      }).success,
    ).toBe(true);
  });

  it("rejects updates before creation", () => {
    expect(
      goalOwnedEntitySchema.safeParse({
        ...ownedEntity,
        updatedAt: "2026-12-06T10:00:00Z",
      }).success,
    ).toBe(false);
  });

  it("accepts valid archive timestamps", () => {
    expect(
      goalOwnedEntitySchema.safeParse({
        ...ownedEntity,
        archivedAt: CHANGED_AT,
      }).success,
    ).toBe(true);
  });

  it("rejects archive timestamps before creation", () => {
    expect(
      goalOwnedEntitySchema.safeParse({
        ...ownedEntity,
        archivedAt: "2026-12-06T10:00:00Z",
      }).success,
    ).toBe(false);
  });

  it("rejects archive timestamps after the latest update", () => {
    expect(
      goalOwnedEntitySchema.safeParse({
        ...ownedEntity,
        archivedAt: "2026-12-08T10:00:00Z",
      }).success,
    ).toBe(false);
  });

  it("compares timestamp instants rather than strings", () => {
    expect(
      goalOwnedEntitySchema.safeParse({
        ...ownedEntity,
        createdAt: "2026-12-07T11:00:00+01:00",
        updatedAt: "2026-12-07T10:00:00Z",
      }).success,
    ).toBe(true);
  });

  it.each([
    "id",
    "userId",
    "version",
    "createdAt",
    "updatedAt",
  ])("requires %s", (field) => {
    expect(
      goalOwnedEntitySchema.safeParse({
        ...ownedEntity,
        [field]: undefined,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Valid lifecycle states
   ========================================================= */

describe("Valid persisted lifecycle states", () => {
  it.each(validGoals)(
    "accepts $status",
    (goal) => {
      expect(
        goalDocumentSchema.parse(goal),
      ).toEqual(goal);
    },
  );

  it.each(validGoals)(
    "supports independent archival of $status",
    (goal) => {
      expect(
        goalDocumentSchema.safeParse({
          ...goal,
          archivedAt: UPDATED_AT,
        }).success,
      ).toBe(true);
    },
  );

  it("supports direct completion without activation", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...completedGoal,

        lifecycleDates: {
          statusChangedAt: CHANGED_AT,
          statusChangedDateKey: DATE_KEY,
          completedAt: CHANGED_AT,
          completionDateKey: DATE_KEY,
        },
      }).success,
    ).toBe(true);
  });

  it("supports direct abandonment without activation", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...abandonedGoal,

        lifecycleDates: {
          statusChangedAt: CHANGED_AT,
          statusChangedDateKey: DATE_KEY,
          abandonedAt: CHANGED_AT,
          abandonmentDateKey: DATE_KEY,
        },
      }).success,
    ).toBe(true);
  });

  it("supports a resumed goal", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...activeGoal,

        lifecycleDates: {
          ...activeLifecycle,
          statusChangedAt: CHANGED_AT,
          activeSince: CHANGED_AT,
        },
      }).success,
    ).toBe(true);
  });

  it("supports an intended resume date", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...pausedGoal,

        lifecycleDates: {
          ...pausedLifecycle,
          intendedResumeDate: "2026-12-14",
        },
      }).success,
    ).toBe(true);
  });
});

/* =========================================================
   Required lifecycle fields
   ========================================================= */

describe("Required lifecycle fields", () => {
  const cases = [
    {
      goal: activeGoal,
      fields: [
        "firstActivatedAt",
        "firstActivationDateKey",
        "activeSince",
      ],
    },
    {
      goal: pausedGoal,
      fields: [
        "firstActivatedAt",
        "firstActivationDateKey",
        "pausedSince",
      ],
    },
    {
      goal: completedGoal,
      fields: [
        "completedAt",
        "completionDateKey",
      ],
    },
    {
      goal: abandonedGoal,
      fields: [
        "abandonedAt",
        "abandonmentDateKey",
      ],
    },
  ];

  for (const { goal, fields } of cases) {
    for (const field of fields) {
      it(
        `requires ${field} for ${goal.status}`,
        () => {
          expect(
            goalDocumentSchema.safeParse({
              ...goal,

              lifecycleDates: {
                ...goal.lifecycleDates,
                [field]: undefined,
              },
            }).success,
          ).toBe(false);
        },
      );
    }
  }
});

/* =========================================================
   Incompatible lifecycle fields
   ========================================================= */

describe("Incompatible lifecycle fields", () => {
  it("rejects activation history on a never-started goal", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,

        lifecycleDates: {
          ...initialLifecycle,
          firstActivatedAt: CREATED_AT,
          firstActivationDateKey: DATE_KEY,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects active intervals on paused goals", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...pausedGoal,

        lifecycleDates: {
          ...pausedLifecycle,
          activeSince: ACTIVATED_AT,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects paused intervals on active goals", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...activeGoal,

        lifecycleDates: {
          ...activeLifecycle,
          pausedSince: ACTIVATED_AT,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects current completion dates on reopened goals", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...activeGoal,

        lifecycleDates: {
          ...activeLifecycle,
          completedAt: ACTIVATED_AT,
          completionDateKey: DATE_KEY,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects current abandonment dates on active goals", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...activeGoal,

        lifecycleDates: {
          ...activeLifecycle,
          abandonedAt: ACTIVATED_AT,
          abandonmentDateKey: DATE_KEY,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects simultaneous completion and abandonment", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...completedGoal,

        lifecycleDates: {
          ...completedLifecycle,
          abandonedAt: CHANGED_AT,
          abandonmentDateKey: DATE_KEY,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects intended resume dates on active goals", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...activeGoal,

        lifecycleDates: {
          ...activeLifecycle,
          intendedResumeDate: "2026-12-14",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects intended resume dates before the pause date", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...pausedGoal,

        lifecycleDates: {
          ...pausedLifecycle,
          intendedResumeDate: "2026-12-06",
        },
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Lifecycle chronology
   ========================================================= */

describe("Goal lifecycle chronology", () => {
  it("rejects status changes before creation", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,

        lifecycleDates: {
          ...initialLifecycle,
          statusChangedAt: "2026-12-06T10:00:00Z",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects status changes after the latest update", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,

        lifecycleDates: {
          ...initialLifecycle,
          statusChangedAt: "2026-12-08T10:00:00Z",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects activation before creation", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...activeGoal,

        lifecycleDates: {
          ...activeLifecycle,
          firstActivatedAt: "2026-12-06T10:00:00Z",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects activation after the current status change", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...activeGoal,

        lifecycleDates: {
          ...activeLifecycle,
          firstActivatedAt: CHANGED_AT,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects inconsistent active interval timestamps", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...activeGoal,

        lifecycleDates: {
          ...activeLifecycle,
          activeSince: CHANGED_AT,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects inconsistent pause timestamps", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...pausedGoal,

        lifecycleDates: {
          ...pausedLifecycle,
          pausedSince: ACTIVATED_AT,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects inconsistent completion timestamps", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...completedGoal,

        lifecycleDates: {
          ...completedLifecycle,
          completedAt: ACTIVATED_AT,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects inconsistent abandonment timestamps", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...abandonedGoal,

        lifecycleDates: {
          ...abandonedLifecycle,
          abandonedAt: ACTIVATED_AT,
        },
      }).success,
    ).toBe(false);
  });

  it("preserves regional date keys independently of UTC dates", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,

        lifecycleDates: {
          ...initialLifecycle,
          statusChangedDateKey: "2026-12-06",
        },
      }).success,
    ).toBe(true);
  });
});

/* =========================================================
   Projection consistency
   ========================================================= */

describe("Goal projection consistency", () => {
  it("rejects projections belonging to another goal", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,

        measurementProjection: {
          ...baseGoal.measurementProjection,
          goalId: "another-goal",
        },
      }).success,
    ).toBe(false);
  });

  it.each([1, 3])(
    "rejects measurement revision mismatch %s",
    (measurementRevision) => {
      expect(
        goalDocumentSchema.safeParse({
          ...baseGoal,

          measurementRevision: 2,

          measurementProjection: {
            ...baseGoal.measurementProjection,
            measurementRevision,
          },
        }).success,
      ).toBe(false);
    },
  );

  it.each([1, 3])(
    "rejects history version mismatch %s",
    (historyVersion) => {
      expect(
        goalDocumentSchema.safeParse({
          ...baseGoal,

          historyVersion: 2,

          measurementProjection: {
            ...baseGoal.measurementProjection,
            historyVersion,
          },
        }).success,
      ).toBe(false);
    },
  );

  it("accepts matching updated revisions", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,

        measurementRevision: 2,
        historyVersion: 5,

        measurementProjection: {
          ...baseGoal.measurementProjection,
          measurementRevision: 2,
          historyVersion: 5,
        },
      }).success,
    ).toBe(true);
  });

  it("rejects incompatible measurement states", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,

        measurementProjection: {
          ...baseGoal.measurementProjection,

          state: {
            type: "percentage",
            currentPercentage: 5000,
          },
        },
      }).success,
    ).toBe(false);
  });

  it("rejects projections calculated before creation", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,

        measurementProjection: {
          ...baseGoal.measurementProjection,
          calculatedAt: "2026-12-06T10:00:00Z",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects projections calculated after the latest update", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,

        measurementProjection: {
          ...baseGoal.measurementProjection,
          calculatedAt: "2026-12-08T10:00:00Z",
        },
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Pending and invalid projections
   ========================================================= */

describe("Non-ready goal projections", () => {
  it.each([
    "pending",
    "recalculating",
    "interrupted",
  ])("accepts %s projection", (status) => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,

        measurementProjection: {
          goalId: baseGoal.id,
          measurementRevision: 1,
          historyVersion: 1,
          status,
          operationId: "operation-1",
          lastVerifiedProjection:
            baseGoal.measurementProjection,
        },
      }).success,
    ).toBe(true);
  });

  it("accepts an integrity error projection", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,

        measurementProjection: {
          goalId: baseGoal.id,
          measurementRevision: 1,
          historyVersion: 1,
          status: "integrity_error",
          errorCode: "invalid_history",
          detectedAt: UPDATED_AT,
        },
      }).success,
    ).toBe(true);
  });

  it("allows an older verified state after measurement changes", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,

        measurementRevision: 2,
        historyVersion: 2,

        measurement: {
          type: "percentage",
          startingPercentage: 0,
        },

        measurementProjection: {
          goalId: baseGoal.id,
          measurementRevision: 2,
          historyVersion: 2,
          status: "recalculating",
          operationId: "operation-1",

          lastVerifiedProjection:
            baseGoal.measurementProjection,
        },
      }).success,
    ).toBe(true);
  });

  it("rejects mismatched pending projection revisions", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,

        measurementProjection: {
          goalId: baseGoal.id,
          measurementRevision: 2,
          historyVersion: 1,
          status: "pending",
          operationId: "operation-1",
          lastVerifiedProjection: null,
        },
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Binary completion consistency
   ========================================================= */

describe("Binary completion consistency", () => {
  it.each([
    baseGoal,
    activeGoal,
    pausedGoal,
    abandonedGoal,
  ])(
    "rejects completed binary state for $status",
    (goal) => {
      expect(
        goalDocumentSchema.safeParse({
          ...goal,

          measurementProjection: {
            ...goal.measurementProjection,

            state: {
              type: "completion",
              isComplete: true,
            },
          },
        }).success,
      ).toBe(false);
    },
  );

  it("rejects incomplete binary state for a completed goal", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...completedGoal,

        measurementProjection: {
          ...completedGoal.measurementProjection,

          state: {
            type: "completion",
            isComplete: false,
          },
        },
      }).success,
    ).toBe(false);
  });

  it("allows numerical or percentage goals to complete below target", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...completedGoal,

        measurement: {
          type: "percentage",
          startingPercentage: 0,
        },

        measurementProjection: {
          ...completedGoal.measurementProjection,

          state: {
            type: "percentage",
            currentPercentage: 7500,
          },
        },
      }).success,
    ).toBe(true);
  });

  it("does not automatically complete goals that reach their targets", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...activeGoal,

        measurement: {
          type: "percentage",
          startingPercentage: 0,
        },

        measurementProjection: {
          ...activeGoal.measurementProjection,

          state: {
            type: "percentage",
            currentPercentage: 10000,
          },
        },
      }).success,
    ).toBe(true);
  });
});

/* =========================================================
   Planning compatibility
   ========================================================= */

describe("Persisted planning compatibility", () => {
  it("rejects linear pacing for binary completion", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,

        planning: {
          ...baseGoal.planning,
          linearPacingEnabled: true,
        },
      }).success,
    ).toBe(false);
  });

  it("accepts linear pacing for percentage measurements", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,

        measurement: {
          type: "percentage",
          startingPercentage: 0,
        },

        measurementProjection: {
          ...baseGoal.measurementProjection,

          state: {
            type: "percentage",
            currentPercentage: 2500,
          },
        },

        planning: {
          ...baseGoal.planning,
          linearPacingEnabled: true,
        },
      }).success,
    ).toBe(true);
  });
});

/* =========================================================
   Persisted document protection
   ========================================================= */

describe("Persisted goal document protection", () => {
  it.each([
    "version",
    "configurationRevision",
    "measurementRevision",
    "planningRevision",
    "structuralVersion",
    "historyVersion",
  ])("rejects invalid counter %s", (field) => {
    for (const value of [
      0,
      -1,
      1.5,
      Infinity,
      undefined,
    ]) {
      expect(
        goalDocumentSchema.safeParse({
          ...baseGoal,
          [field]: value,
        }).success,
      ).toBe(false);
    }
  });

  it.each([
    "measurement",
    "measurementProjection",
    "planning",
    "associations",
    "lifecycleDates",
    "isFavorite",
    "isPinned",
    "order",
  ])("requires persisted field %s", (field) => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,
        [field]: undefined,
      }).success,
    ).toBe(false);
  });

  it("rejects unsupported document fields", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,
        unexpected: true,
      }).success,
    ).toBe(false);
  });

  it("rejects creation-only fields", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,
        startImmediately: true,
      }).success,
    ).toBe(false);
  });

  it("rejects archival as a lifecycle status", () => {
    expect(
      goalDocumentSchema.safeParse({
        ...baseGoal,
        status: "archived",
      }).success,
    ).toBe(false);
  });

  it("does not mutate the supplied document", () => {
    const input = structuredClone(baseGoal);
    const original = structuredClone(input);

    goalDocumentSchema.parse(input);

    expect(input).toEqual(original);
  });
});