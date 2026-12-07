import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import { z } from "zod";

import type {
  CreateGoalActionInput,
  GoalAction,
} from "@/types/goals";

import {
  GOAL_ACTION_VALIDATION_LIMITS,
  goalActionDurationSchema,
  createGoalActionInputSchema,
  normalizedCreateGoalActionInputSchema,
  goalActionDocumentSchema,
} from "./goalAction";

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

const minimalInput = {
  goalId: "goal-1",
  title: "Practice Albanian vocabulary",
} satisfies CreateGoalActionInput;

const fullInput = {
  ...minimalInput,

  milestoneId: "milestone-1",

  description:
    "Practice the vocabulary from lesson one.",

  notes:
    "Review difficult words twice.",

  priority: "medium",

  targetDate: "2026-12-14",

  estimatedDurationMinutes: 30,

  isRequired: false,
} satisfies CreateGoalActionInput;

const baseAction = {
  id: "action-1",
  userId: "user-1",
  goalId: "goal-1",

  version: 1,

  title: minimalInput.title,

  status: "pending",

  isRequired: true,

  order: 0,

  createdAt: CREATED_AT,
  updatedAt: UPDATED_AT,

  statusChangedAt: CREATED_AT,
} satisfies GoalAction;

const inProgressAction = {
  ...baseAction,

  status: "in_progress",

  firstActivatedAt: ACTIVATED_AT,
  statusChangedAt: ACTIVATED_AT,
} satisfies GoalAction;

const completedAction = {
  ...baseAction,

  status: "completed",

  firstActivatedAt: ACTIVATED_AT,
  statusChangedAt: CHANGED_AT,

  completedAt: CHANGED_AT,
  completionDateKey: DATE_KEY,
} satisfies GoalAction;

const skippedAction = {
  ...baseAction,

  status: "skipped",

  firstActivatedAt: ACTIVATED_AT,
  statusChangedAt: CHANGED_AT,

  skippedAt: CHANGED_AT,
} satisfies GoalAction;

const cancelledAction = {
  ...baseAction,

  status: "cancelled",

  firstActivatedAt: ACTIVATED_AT,
  statusChangedAt: CHANGED_AT,

  cancelledAt: CHANGED_AT,
} satisfies GoalAction;

const validActions: GoalAction[] = [
  baseAction,
  inProgressAction,
  completedAction,
  skippedAction,
  cancelledAction,
];

/* =========================================================
   Type contracts
   ========================================================= */

describe("Action validation type contracts", () => {
  it("matches the action creation input type", () => {
    expectTypeOf<
      z.infer<typeof createGoalActionInputSchema>
    >().toEqualTypeOf<CreateGoalActionInput>();
  });

  it("matches the persisted action type", () => {
    expectTypeOf<
      z.infer<typeof goalActionDocumentSchema>
    >().toEqualTypeOf<GoalAction>();
  });

  it("requires normalized action requirement state", () => {
    expectTypeOf<
      z.infer<
        typeof normalizedCreateGoalActionInputSchema
      >["isRequired"]
    >().toEqualTypeOf<boolean>();
  });
});

/* =========================================================
   Action creation
   ========================================================= */

describe("Action creation validation", () => {
  it("accepts a minimal action", () => {
    expect(
      createGoalActionInputSchema.parse(
        minimalInput,
      ),
    ).toEqual(minimalInput);
  });

  it("accepts a fully configured action", () => {
    expect(
      createGoalActionInputSchema.parse(
        fullInput,
      ),
    ).toEqual(fullInput);
  });

  it("requires a goal identifier", () => {
    expect(
      createGoalActionInputSchema.safeParse({
        title: minimalInput.title,
      }).success,
    ).toBe(false);
  });

  it("requires a title", () => {
    expect(
      createGoalActionInputSchema.safeParse({
        goalId: minimalInput.goalId,
      }).success,
    ).toBe(false);
  });

  it.each([
    "",
    " ",
    null,
    undefined,
    123,
    "a".repeat(201),
  ])("rejects invalid title %j", (title) => {
    expect(
      createGoalActionInputSchema.safeParse({
        ...minimalInput,
        title,
      }).success,
    ).toBe(false);
  });

  it("trims title whitespace", () => {
    expect(
      createGoalActionInputSchema.parse({
        ...minimalInput,
        title: "  Practice vocabulary  ",
      }).title,
    ).toBe("Practice vocabulary");
  });
});

/* =========================================================
   Parent identifiers
   ========================================================= */

describe("Action parent identifiers", () => {
  it("supports actions directly under a goal", () => {
    expect(
      createGoalActionInputSchema.parse(
        minimalInput,
      ).milestoneId,
    ).toBeUndefined();
  });

  it("supports actions under a milestone", () => {
    expect(
      createGoalActionInputSchema.safeParse({
        ...minimalInput,
        milestoneId: "milestone-1",
      }).success,
    ).toBe(true);
  });

  it.each([
    "goalId",
    "milestoneId",
  ] as const)(
    "rejects invalid %s identifiers",
    (field) => {
      for (const value of [
        "",
        " ",
        "invalid/path",
        ".",
        "..",
        "__reserved__",
        null,
        123,
        "a".repeat(151),
      ]) {
        expect(
          createGoalActionInputSchema.safeParse({
            ...minimalInput,
            [field]: value,
          }).success,
        ).toBe(false);
      }
    },
  );

  it("supports persisted goal-level actions", () => {
    expect(
      goalActionDocumentSchema.parse(
        baseAction,
      ).milestoneId,
    ).toBeUndefined();
  });

  it("supports persisted milestone-level actions", () => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...baseAction,
        milestoneId: "milestone-1",
      }).success,
    ).toBe(true);
  });

  it("rejects invalid persisted milestone identifiers", () => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...baseAction,
        milestoneId: "invalid/path",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Descriptive fields
   ========================================================= */

describe("Action descriptive fields", () => {
  it.each([
    "description",
    "notes",
  ] as const)(
    "accepts and trims %s",
    (field) => {
      expect(
        createGoalActionInputSchema.parse({
          ...minimalInput,
          [field]: "  Meaningful text  ",
        })[field],
      ).toBe("Meaningful text");
    },
  );

  it.each([
    "description",
    "notes",
  ] as const)(
    "rejects empty %s",
    (field) => {
      expect(
        createGoalActionInputSchema.safeParse({
          ...minimalInput,
          [field]: " ",
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    ["description", 5001],
    ["notes", 10001],
  ] as const)(
    "rejects excessive %s length",
    (field, length) => {
      expect(
        createGoalActionInputSchema.safeParse({
          ...minimalInput,
          [field]: "a".repeat(length),
        }).success,
      ).toBe(false);
    },
  );

  it.each(["low", "medium", "high"])(
    "accepts priority %s",
    (priority) => {
      expect(
        createGoalActionInputSchema.safeParse({
          ...minimalInput,
          priority,
        }).success,
      ).toBe(true);
    },
  );

  it("rejects unsupported priorities", () => {
    expect(
      createGoalActionInputSchema.safeParse({
        ...minimalInput,
        priority: "urgent",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Target dates
   ========================================================= */

describe("Action target dates", () => {
  it("supports an omitted target date", () => {
    expect(
      createGoalActionInputSchema.safeParse(
        minimalInput,
      ).success,
    ).toBe(true);
  });

  it.each([
    "2026-12-07",
    "2026-12-31",
    "2028-02-29",
    "2020-01-01",
  ])("accepts target date %s", (targetDate) => {
    expect(
      createGoalActionInputSchema.safeParse({
        ...minimalInput,
        targetDate,
      }).success,
    ).toBe(true);
  });

  it.each([
    "2026-02-29",
    "2026-02-30",
    "2026-13-01",
    "2026-00-01",
    "2026-12-32",
    "2026-1-1",
    "2026-12-07T10:00:00Z",
    "",
    null,
  ])("rejects invalid target date %j", (targetDate) => {
    expect(
      createGoalActionInputSchema.safeParse({
        ...minimalInput,
        targetDate,
      }).success,
    ).toBe(false);
  });

  it("enforces target dates on persisted actions", () => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...baseAction,
        targetDate: "2026-02-30",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Estimated duration
   ========================================================= */

describe("Action estimated duration", () => {
  const maximum =
    GOAL_ACTION_VALIDATION_LIMITS
      .maximumEstimatedDurationMinutes;

  it.each([
    1,
    15,
    30,
    60,
    1440,
    maximum,
  ])("accepts duration %s minutes", (duration) => {
    expect(
      goalActionDurationSchema.safeParse(
        duration,
      ).success,
    ).toBe(true);
  });

  it.each([
    0,
    -1,
    0.5,
    maximum + 1,
    Number.MAX_SAFE_INTEGER,
    Infinity,
    -Infinity,
    NaN,
    "30",
    null,
    undefined,
  ])("rejects invalid duration %j", (duration) => {
    expect(
      goalActionDurationSchema.safeParse(
        duration,
      ).success,
    ).toBe(false);
  });

  it("supports an omitted estimate", () => {
    expect(
      createGoalActionInputSchema.parse(
        minimalInput,
      ).estimatedDurationMinutes,
    ).toBeUndefined();
  });

  it("supports an explicitly supplied estimate", () => {
    expect(
      createGoalActionInputSchema.parse({
        ...minimalInput,
        estimatedDurationMinutes: 45,
      }).estimatedDurationMinutes,
    ).toBe(45);
  });

  it("enforces duration limits on creation", () => {
    expect(
      createGoalActionInputSchema.safeParse({
        ...minimalInput,
        estimatedDurationMinutes: maximum + 1,
      }).success,
    ).toBe(false);
  });

  it("enforces duration limits on persisted actions", () => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...baseAction,
        estimatedDurationMinutes: maximum + 1,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Required and optional actions
   ========================================================= */

describe("Action requirement validation", () => {
  it.each([true, false])(
    "accepts requirement state %s",
    (isRequired) => {
      expect(
        createGoalActionInputSchema.safeParse({
          ...minimalInput,
          isRequired,
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    0,
    1,
    "true",
    "false",
    null,
    [],
    {},
  ])(
    "rejects invalid requirement state %j",
    (isRequired) => {
      expect(
        createGoalActionInputSchema.safeParse({
          ...minimalInput,
          isRequired,
        }).success,
      ).toBe(false);
    },
  );

  it("defaults new actions to required", () => {
    expect(
      normalizedCreateGoalActionInputSchema.parse(
        minimalInput,
      ).isRequired,
    ).toBe(true);
  });

  it("preserves explicitly optional actions", () => {
    expect(
      normalizedCreateGoalActionInputSchema.parse({
        ...minimalInput,
        isRequired: false,
      }).isRequired,
    ).toBe(false);
  });

  it("preserves explicitly required actions", () => {
    expect(
      normalizedCreateGoalActionInputSchema.parse({
        ...minimalInput,
        isRequired: true,
      }).isRequired,
    ).toBe(true);
  });

  it("requires persisted requirement state", () => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...baseAction,
        isRequired: undefined,
      }).success,
    ).toBe(false);
  });

  it("supports persisted optional actions", () => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...baseAction,
        isRequired: false,
      }).success,
    ).toBe(true);
  });

  it("does not normalize persisted invalid booleans", () => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...baseAction,
        isRequired: "true",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Creation normalization
   ========================================================= */

describe("Action creation normalization", () => {
  it("supplies only the required default", () => {
    expect(
      normalizedCreateGoalActionInputSchema.parse(
        minimalInput,
      ),
    ).toEqual({
      ...minimalInput,
      isRequired: true,
    });
  });

  it("preserves a fully configured action", () => {
    expect(
      normalizedCreateGoalActionInputSchema.parse(
        fullInput,
      ),
    ).toEqual(fullInput);
  });

  it("does not fabricate a milestone association", () => {
    expect(
      normalizedCreateGoalActionInputSchema.parse(
        minimalInput,
      ).milestoneId,
    ).toBeUndefined();
  });

  it("does not fabricate a duration estimate", () => {
    expect(
      normalizedCreateGoalActionInputSchema.parse(
        minimalInput,
      ).estimatedDurationMinutes,
    ).toBeUndefined();
  });

  it("does not mutate the supplied input", () => {
    const input = structuredClone(fullInput);
    const original = structuredClone(input);

    normalizedCreateGoalActionInputSchema.parse(
      input,
    );

    expect(input).toEqual(original);
  });
});

/* =========================================================
   Authoritative field protection
   ========================================================= */

describe("Action creation field protection", () => {
  it.each([
    "id",
    "userId",
    "version",
    "status",
    "order",
    "createdAt",
    "updatedAt",
    "archivedAt",
    "firstActivatedAt",
    "statusChangedAt",
    "completedAt",
    "completionDateKey",
    "skippedAt",
    "cancelledAt",
  ])("rejects authoritative field %s", (field) => {
    expect(
      createGoalActionInputSchema.safeParse({
        ...minimalInput,
        [field]: 1,
      }).success,
    ).toBe(false);
  });

  it.each([
    {
      field: "dependencyIds",
      value: ["action-2"],
    },
    {
      field: "actions",
      value: [],
    },
    {
      field: "parentActionId",
      value: "action-2",
    },
    {
      field: "weight",
      value: 2500,
    },
    {
      field: "progressPercentage",
      value: 50,
    },
  ])(
    "rejects unsupported field $field",
    ({ field, value }) => {
      expect(
        createGoalActionInputSchema.safeParse({
          ...minimalInput,
          [field]: value,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Persisted lifecycle states
   ========================================================= */

describe("Valid action lifecycle states", () => {
  it.each(validActions)(
    "accepts $status",
    (action) => {
      expect(
        goalActionDocumentSchema.parse(action),
      ).toEqual(action);
    },
  );

  it.each(validActions)(
    "supports independent archival of $status",
    (action) => {
      expect(
        goalActionDocumentSchema.safeParse({
          ...action,
          archivedAt: UPDATED_AT,
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    completedAction,
    skippedAction,
    cancelledAction,
  ])(
    "supports direct $status without activation",
    (action) => {
      expect(
        goalActionDocumentSchema.safeParse({
          ...action,
          firstActivatedAt: undefined,
        }).success,
      ).toBe(true);
    },
  );

  it("preserves activation history after resetting to pending", () => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...baseAction,
        firstActivatedAt: ACTIVATED_AT,
        statusChangedAt: CHANGED_AT,
      }).success,
    ).toBe(true);
  });

  it("preserves activation history after reopening", () => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...inProgressAction,
        statusChangedAt: CHANGED_AT,
      }).success,
    ).toBe(true);
  });

  it.each(validActions)(
    "supports optional actions with status $status",
    (action) => {
      expect(
        goalActionDocumentSchema.safeParse({
          ...action,
          isRequired: false,
        }).success,
      ).toBe(true);
    },
  );
});

/* =========================================================
   Required lifecycle fields
   ========================================================= */

describe("Required action lifecycle fields", () => {
  it.each([
    {
      action: inProgressAction,
      field: "firstActivatedAt",
    },
    {
      action: completedAction,
      field: "completedAt",
    },
    {
      action: completedAction,
      field: "completionDateKey",
    },
    {
      action: skippedAction,
      field: "skippedAt",
    },
    {
      action: cancelledAction,
      field: "cancelledAt",
    },
    {
      action: baseAction,
      field: "statusChangedAt",
    },
  ])(
    "requires $field",
    ({ action, field }) => {
      expect(
        goalActionDocumentSchema.safeParse({
          ...action,
          [field]: undefined,
        }).success,
      ).toBe(false);
    },
  );
});

/* =========================================================
   Incompatible lifecycle fields
   ========================================================= */

describe("Incompatible action lifecycle fields", () => {
  const terminalFields = [
    {
      status: "completed",
      field: "completedAt",
      value: CHANGED_AT,
    },
    {
      status: "completed",
      field: "completionDateKey",
      value: DATE_KEY,
    },
    {
      status: "skipped",
      field: "skippedAt",
      value: CHANGED_AT,
    },
    {
      status: "cancelled",
      field: "cancelledAt",
      value: CHANGED_AT,
    },
  ] as const;

  for (const action of validActions) {
    for (
      const { status, field, value }
      of terminalFields
    ) {
      if (action.status === status) {
        continue;
      }

      it(
        `rejects ${field} for ${action.status}`,
        () => {
          expect(
            goalActionDocumentSchema.safeParse({
              ...action,
              [field]: value,
            }).success,
          ).toBe(false);
        },
      );
    }
  }

  it.each([
    "not_started",
    "active",
    "paused",
    "abandoned",
    "archived",
    "unknown",
  ])("rejects unsupported status %s", (status) => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...baseAction,
        status,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Lifecycle chronology
   ========================================================= */

describe("Action lifecycle chronology", () => {
  it.each([
    "firstActivatedAt",
    "statusChangedAt",
  ] as const)(
    "rejects %s before creation",
    (field) => {
      expect(
        goalActionDocumentSchema.safeParse({
          ...inProgressAction,
          [field]: "2026-12-06T10:00:00Z",
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    "firstActivatedAt",
    "statusChangedAt",
  ] as const)(
    "rejects %s after the latest update",
    (field) => {
      expect(
        goalActionDocumentSchema.safeParse({
          ...inProgressAction,
          [field]: "2026-12-08T10:00:00Z",
        }).success,
      ).toBe(false);
    },
  );

  it("rejects activation after the latest status change", () => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...inProgressAction,
        firstActivatedAt: CHANGED_AT,
      }).success,
    ).toBe(false);
  });

  const terminalCases = [
    {
      action: completedAction,
      field: "completedAt",
    },
    {
      action: skippedAction,
      field: "skippedAt",
    },
    {
      action: cancelledAction,
      field: "cancelledAt",
    },
  ] as const;

  describe.each(terminalCases)(
    "$field chronology",
    ({ action, field }) => {
      it.each([
        "2026-12-06T10:00:00Z",
        ACTIVATED_AT,
        UPDATED_AT,
        "2026-12-08T10:00:00Z",
      ])("rejects inconsistent timestamp %s", (value) => {
        expect(
          goalActionDocumentSchema.safeParse({
            ...action,
            [field]: value,
          }).success,
        ).toBe(false);
      });

      it("accepts equivalent timestamp instants", () => {
        expect(
          goalActionDocumentSchema.safeParse({
            ...action,
            [field]:
              "2026-12-07T13:00:00+01:00",
          }).success,
        ).toBe(true);
      });
    },
  );

  it("preserves regional completion date keys", () => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...completedAction,
        completionDateKey: "2026-12-06",
      }).success,
    ).toBe(true);
  });

  it("rejects invalid completion date keys", () => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...completedAction,
        completionDateKey: "2026-02-30",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Shared persisted entity constraints
   ========================================================= */

describe("Persisted action entity constraints", () => {
  it.each([
    "id",
    "userId",
    "goalId",
    "version",
    "title",
    "status",
    "isRequired",
    "order",
    "createdAt",
    "updatedAt",
    "statusChangedAt",
  ])("requires %s", (field) => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...baseAction,
        [field]: undefined,
      }).success,
    ).toBe(false);
  });

  it.each([
    0,
    -1,
    1.5,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid version %s", (version) => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...baseAction,
        version,
      }).success,
    ).toBe(false);
  });

  it.each([
    -1,
    0.5,
    Infinity,
    "0",
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid order %j", (order) => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...baseAction,
        order,
      }).success,
    ).toBe(false);
  });

  it("rejects update timestamps before creation", () => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...baseAction,
        updatedAt: "2026-12-06T10:00:00Z",
      }).success,
    ).toBe(false);
  });

  it("rejects archive timestamps before creation", () => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...baseAction,
        archivedAt: "2026-12-06T10:00:00Z",
      }).success,
    ).toBe(false);
  });

  it("rejects archive timestamps after the latest update", () => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...baseAction,
        archivedAt: "2026-12-08T10:00:00Z",
      }).success,
    ).toBe(false);
  });

  it.each([
    "unexpected",
    "dependencyIds",
    "parentActionId",
    "actions",
    "weight",
  ])("rejects unsupported persisted field %s", (field) => {
    expect(
      goalActionDocumentSchema.safeParse({
        ...baseAction,
        [field]: [],
      }).success,
    ).toBe(false);
  });

  it("does not mutate the supplied action", () => {
    const input = structuredClone(completedAction);
    const original = structuredClone(input);

    goalActionDocumentSchema.parse(input);

    expect(input).toEqual(original);
  });
});