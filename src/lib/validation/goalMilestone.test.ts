import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import { z } from "zod";

import type {
  CreateGoalMilestoneInput,
  GoalMilestone,
} from "@/types/goals";

import {
  createGoalMilestoneInputSchema,
  normalizedCreateGoalMilestoneInputSchema,
  goalMilestoneDocumentSchema,
} from "./goalMilestone";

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
  title: "Complete introductory lessons",
} satisfies CreateGoalMilestoneInput;

const fullInput = {
  ...minimalInput,

  description: "Complete the first five lessons.",
  successCriteria: "Finish all five exercises.",
  notes: "Use the beginner course.",

  priority: "medium",

  plannedStartDate: "2026-12-07",
  targetDate: "2026-12-31",

  weight: 2500,

  dependencyIds: [
    "milestone-2",
    "milestone-3",
  ],
} satisfies CreateGoalMilestoneInput;

const baseMilestone = {
  id: "milestone-1",
  userId: "user-1",
  goalId: "goal-1",

  version: 1,

  title: "Complete introductory lessons",

  status: "not_started",

  dependencyIds: [],

  order: 0,

  createdAt: CREATED_AT,
  updatedAt: UPDATED_AT,

  statusChangedAt: CREATED_AT,
} satisfies GoalMilestone;

const inProgressMilestone = {
  ...baseMilestone,

  status: "in_progress",

  firstActivatedAt: ACTIVATED_AT,
  statusChangedAt: ACTIVATED_AT,
} satisfies GoalMilestone;

const completedMilestone = {
  ...baseMilestone,

  status: "completed",

  firstActivatedAt: ACTIVATED_AT,
  statusChangedAt: CHANGED_AT,

  completedAt: CHANGED_AT,
  completionDateKey: DATE_KEY,
} satisfies GoalMilestone;

const skippedMilestone = {
  ...baseMilestone,

  status: "skipped",

  firstActivatedAt: ACTIVATED_AT,
  statusChangedAt: CHANGED_AT,

  skippedAt: CHANGED_AT,
} satisfies GoalMilestone;

const cancelledMilestone = {
  ...baseMilestone,

  status: "cancelled",

  firstActivatedAt: ACTIVATED_AT,
  statusChangedAt: CHANGED_AT,

  cancelledAt: CHANGED_AT,
} satisfies GoalMilestone;

const validMilestones: GoalMilestone[] = [
  baseMilestone,
  inProgressMilestone,
  completedMilestone,
  skippedMilestone,
  cancelledMilestone,
];

/* =========================================================
   Type contracts
   ========================================================= */

describe("Milestone validation type contracts", () => {
  it("matches the creation input type", () => {
    expectTypeOf<
      z.infer<typeof createGoalMilestoneInputSchema>
    >().toEqualTypeOf<CreateGoalMilestoneInput>();
  });

  it("matches the persisted milestone type", () => {
    expectTypeOf<
      z.infer<typeof goalMilestoneDocumentSchema>
    >().toEqualTypeOf<GoalMilestone>();
  });
});

/* =========================================================
   Milestone creation
   ========================================================= */

describe("Milestone creation validation", () => {
  it("accepts a minimal milestone", () => {
    expect(
      createGoalMilestoneInputSchema.parse(
        minimalInput,
      ),
    ).toEqual(minimalInput);
  });

  it("accepts a fully configured milestone", () => {
    expect(
      createGoalMilestoneInputSchema.parse(
        fullInput,
      ),
    ).toEqual(fullInput);
  });

  it("requires a goal identifier", () => {
    expect(
      createGoalMilestoneInputSchema.safeParse({
        title: minimalInput.title,
      }).success,
    ).toBe(false);
  });

  it("requires a title", () => {
    expect(
      createGoalMilestoneInputSchema.safeParse({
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
      createGoalMilestoneInputSchema.safeParse({
        ...minimalInput,
        title,
      }).success,
    ).toBe(false);
  });

  it("trims title whitespace", () => {
    expect(
      createGoalMilestoneInputSchema.parse({
        ...minimalInput,
        title: "  My milestone  ",
      }).title,
    ).toBe("My milestone");
  });

  it.each([
    "",
    " ",
    "invalid/path",
    ".",
    "..",
    null,
    123,
  ])("rejects invalid goal ID %j", (goalId) => {
    expect(
      createGoalMilestoneInputSchema.safeParse({
        ...minimalInput,
        goalId,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Optional descriptive fields
   ========================================================= */

describe("Milestone descriptive fields", () => {
  it.each([
    "description",
    "successCriteria",
    "notes",
  ] as const)(
    "accepts and trims %s",
    (field) => {
      const result =
        createGoalMilestoneInputSchema.parse({
          ...minimalInput,
          [field]: "  Meaningful text  ",
        });

      expect(result[field]).toBe(
        "Meaningful text",
      );
    },
  );

  it.each([
    "description",
    "successCriteria",
    "notes",
  ] as const)(
    "rejects empty %s",
    (field) => {
      expect(
        createGoalMilestoneInputSchema.safeParse({
          ...minimalInput,
          [field]: " ",
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    ["description", 5001],
    ["successCriteria", 5001],
    ["notes", 10001],
  ] as const)(
    "rejects excessive %s length",
    (field, length) => {
      expect(
        createGoalMilestoneInputSchema.safeParse({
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
        createGoalMilestoneInputSchema.safeParse({
          ...minimalInput,
          priority,
        }).success,
      ).toBe(true);
    },
  );

  it("rejects unsupported priorities", () => {
    expect(
      createGoalMilestoneInputSchema.safeParse({
        ...minimalInput,
        priority: "urgent",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Planning dates
   ========================================================= */

describe("Milestone planning dates", () => {
  it("supports an omitted planning period", () => {
    expect(
      createGoalMilestoneInputSchema.safeParse(
        minimalInput,
      ).success,
    ).toBe(true);
  });

  it("supports a start date without a target", () => {
    expect(
      createGoalMilestoneInputSchema.safeParse({
        ...minimalInput,
        plannedStartDate: DATE_KEY,
      }).success,
    ).toBe(true);
  });

  it("supports a target without a start date", () => {
    expect(
      createGoalMilestoneInputSchema.safeParse({
        ...minimalInput,
        targetDate: DATE_KEY,
      }).success,
    ).toBe(true);
  });

  it("supports matching start and target dates", () => {
    expect(
      createGoalMilestoneInputSchema.safeParse({
        ...minimalInput,
        plannedStartDate: DATE_KEY,
        targetDate: DATE_KEY,
      }).success,
    ).toBe(true);
  });

  it("rejects reversed planned dates", () => {
    expect(
      createGoalMilestoneInputSchema.safeParse({
        ...minimalInput,
        plannedStartDate: "2026-12-08",
        targetDate: "2026-12-07",
      }).success,
    ).toBe(false);
  });

  it.each([
    "plannedStartDate",
    "targetDate",
  ] as const)(
    "rejects invalid calendar date in %s",
    (field) => {
      expect(
        createGoalMilestoneInputSchema.safeParse({
          ...minimalInput,
          [field]: "2026-02-30",
        }).success,
      ).toBe(false);
    },
  );

  it("supports leap-day deadlines", () => {
    expect(
      createGoalMilestoneInputSchema.safeParse({
        ...minimalInput,
        targetDate: "2028-02-29",
      }).success,
    ).toBe(true);
  });

  it("enforces planned dates on persisted documents", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...baseMilestone,
        plannedStartDate: "2026-12-08",
        targetDate: "2026-12-07",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Milestone weights
   ========================================================= */

describe("Milestone weight validation", () => {
  it("supports an omitted weight", () => {
    expect(
      createGoalMilestoneInputSchema.safeParse(
        minimalInput,
      ).success,
    ).toBe(true);
  });

  it.each([1, 2500, 5000, 9999, 10000])(
    "accepts weight %s basis points",
    (weight) => {
      expect(
        createGoalMilestoneInputSchema.safeParse({
          ...minimalInput,
          weight,
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    0,
    -1,
    10001,
    0.5,
    Infinity,
    NaN,
    "2500",
    null,
  ])("rejects invalid weight %j", (weight) => {
    expect(
      createGoalMilestoneInputSchema.safeParse({
        ...minimalInput,
        weight,
      }).success,
    ).toBe(false);
  });

  it("enforces weight limits on persisted milestones", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...baseMilestone,
        weight: 0,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Dependency identifiers
   ========================================================= */

describe("Milestone dependency identifiers", () => {
  it("supports omitted dependencies", () => {
    expect(
      createGoalMilestoneInputSchema.safeParse(
        minimalInput,
      ).success,
    ).toBe(true);
  });

  it("supports an empty dependency collection", () => {
    expect(
      createGoalMilestoneInputSchema.safeParse({
        ...minimalInput,
        dependencyIds: [],
      }).success,
    ).toBe(true);
  });

  it("supports multiple dependencies", () => {
    expect(
      createGoalMilestoneInputSchema.safeParse({
        ...minimalInput,
        dependencyIds: [
          "milestone-2",
          "milestone-3",
        ],
      }).success,
    ).toBe(true);
  });

  it.each([
    {
      name: "duplicate identifiers",
      dependencyIds: ["milestone-2", "milestone-2"],
    },
    {
      name: "invalid identifiers",
      dependencyIds: ["invalid/path"],
    },
    {
      name: "empty identifiers",
      dependencyIds: [""],
    },
    {
      name: "non-string identifiers",
      dependencyIds: [123],
    },
    {
      name: "null collection",
      dependencyIds: null,
    },
    {
      name: "non-array collection",
      dependencyIds: "milestone-2",
    },
    {
      name: "excessive dependency count",
      dependencyIds: Array.from(
        { length: 51 },
        (_, index) => `milestone-${index + 2}`,
      ),
    },
  ])(
    "rejects $name",
    ({ dependencyIds }) => {
      expect(
        createGoalMilestoneInputSchema.safeParse({
          ...minimalInput,
          dependencyIds,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects direct self-dependency", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...baseMilestone,
        dependencyIds: [baseMilestone.id],
      }).success,
    ).toBe(false);
  });

  it("rejects self-dependency among valid dependencies", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...baseMilestone,
        dependencyIds: [
          "milestone-2",
          baseMilestone.id,
          "milestone-3",
        ],
      }).success,
    ).toBe(false);
  });

  it("requires persisted dependency collections", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...baseMilestone,
        dependencyIds: undefined,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Creation normalization
   ========================================================= */

describe("Milestone creation normalization", () => {
  it("supplies an empty dependency collection", () => {
    expect(
      normalizedCreateGoalMilestoneInputSchema.parse(
        minimalInput,
      ),
    ).toEqual({
      ...minimalInput,
      dependencyIds: [],
    });
  });

  it("preserves explicitly supplied dependencies", () => {
    expect(
      normalizedCreateGoalMilestoneInputSchema.parse(
        fullInput,
      ),
    ).toEqual(fullInput);
  });

  it("does not fabricate a milestone weight", () => {
    expect(
      normalizedCreateGoalMilestoneInputSchema.parse(
        minimalInput,
      ).weight,
    ).toBeUndefined();
  });

  it("creates independent default arrays", () => {
    const first =
      normalizedCreateGoalMilestoneInputSchema.parse(
        minimalInput,
      );

    const second =
      normalizedCreateGoalMilestoneInputSchema.parse(
        minimalInput,
      );

    first.dependencyIds.push("milestone-2");

    expect(second.dependencyIds).toEqual([]);
  });

  it("does not mutate supplied inputs", () => {
    const input = structuredClone(fullInput);
    const original = structuredClone(input);

    normalizedCreateGoalMilestoneInputSchema.parse(
      input,
    );

    expect(input).toEqual(original);
  });
});

/* =========================================================
   Authoritative field protection
   ========================================================= */

describe("Milestone creation field protection", () => {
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
      createGoalMilestoneInputSchema.safeParse({
        ...minimalInput,
        [field]: 1,
      }).success,
    ).toBe(false);
  });

  it("rejects nested action collections", () => {
    expect(
      createGoalMilestoneInputSchema.safeParse({
        ...minimalInput,
        actions: [],
      }).success,
    ).toBe(false);
  });

  it("rejects unsupported parent milestone fields", () => {
    expect(
      createGoalMilestoneInputSchema.safeParse({
        ...minimalInput,
        parentMilestoneId: "milestone-2",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Persisted lifecycle states
   ========================================================= */

describe("Valid milestone lifecycle states", () => {
  it.each(validMilestones)(
    "accepts $status",
    (milestone) => {
      expect(
        goalMilestoneDocumentSchema.parse(
          milestone,
        ),
      ).toEqual(milestone);
    },
  );

  it.each(validMilestones)(
    "supports independent archival of $status",
    (milestone) => {
      expect(
        goalMilestoneDocumentSchema.safeParse({
          ...milestone,
          archivedAt: UPDATED_AT,
        }).success,
      ).toBe(true);
    },
  );

  it("supports direct completion without activation", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...completedMilestone,
        firstActivatedAt: undefined,
      }).success,
    ).toBe(true);
  });

  it("supports direct skipping without activation", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...skippedMilestone,
        firstActivatedAt: undefined,
      }).success,
    ).toBe(true);
  });

  it("supports direct cancellation without activation", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...cancelledMilestone,
        firstActivatedAt: undefined,
      }).success,
    ).toBe(true);
  });

  it("preserves first activation after reinstatement", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...baseMilestone,
        firstActivatedAt: ACTIVATED_AT,
        statusChangedAt: CHANGED_AT,
      }).success,
    ).toBe(true);
  });

  it("preserves first activation after reopening", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...inProgressMilestone,
        statusChangedAt: CHANGED_AT,
      }).success,
    ).toBe(true);
  });
});

/* =========================================================
   Required lifecycle fields
   ========================================================= */

describe("Required milestone lifecycle fields", () => {
  it("requires activation for in-progress milestones", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...inProgressMilestone,
        firstActivatedAt: undefined,
      }).success,
    ).toBe(false);
  });

  it.each([
    {
      milestone: completedMilestone,
      field: "completedAt",
    },
    {
      milestone: completedMilestone,
      field: "completionDateKey",
    },
    {
      milestone: skippedMilestone,
      field: "skippedAt",
    },
    {
      milestone: cancelledMilestone,
      field: "cancelledAt",
    },
  ])(
    "requires $field",
    ({ milestone, field }) => {
      expect(
        goalMilestoneDocumentSchema.safeParse({
          ...milestone,
          [field]: undefined,
        }).success,
      ).toBe(false);
    },
  );

  it("requires a status change timestamp", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...baseMilestone,
        statusChangedAt: undefined,
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Incompatible lifecycle fields
   ========================================================= */

describe("Incompatible milestone lifecycle fields", () => {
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

  for (const milestone of validMilestones) {
    for (
      const { status, field, value }
      of terminalFields
    ) {
      if (milestone.status === status) {
        continue;
      }

      it(
        `rejects ${field} for ${milestone.status}`,
        () => {
          expect(
            goalMilestoneDocumentSchema.safeParse({
              ...milestone,
              [field]: value,
            }).success,
          ).toBe(false);
        },
      );
    }
  }

  it("rejects archival as a milestone status", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...baseMilestone,
        status: "archived",
      }).success,
    ).toBe(false);
  });

  it("rejects unsupported lifecycle statuses", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...baseMilestone,
        status: "paused",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Lifecycle chronology
   ========================================================= */

describe("Milestone lifecycle chronology", () => {
  it.each([
    "firstActivatedAt",
    "statusChangedAt",
  ] as const)(
    "rejects %s before creation",
    (field) => {
      expect(
        goalMilestoneDocumentSchema.safeParse({
          ...inProgressMilestone,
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
        goalMilestoneDocumentSchema.safeParse({
          ...inProgressMilestone,
          [field]: "2026-12-08T10:00:00Z",
        }).success,
      ).toBe(false);
    },
  );

  it("rejects activation after the latest status change", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...inProgressMilestone,
        firstActivatedAt: CHANGED_AT,
      }).success,
    ).toBe(false);
  });

  it.each([
    {
      milestone: completedMilestone,
      field: "completedAt",
    },
    {
      milestone: skippedMilestone,
      field: "skippedAt",
    },
    {
      milestone: cancelledMilestone,
      field: "cancelledAt",
    },
  ])(
    "rejects inconsistent $field",
    ({ milestone, field }) => {
      expect(
        goalMilestoneDocumentSchema.safeParse({
          ...milestone,
          [field]: ACTIVATED_AT,
        }).success,
      ).toBe(false);
    },
  );

  it("compares equivalent timestamp instants", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...completedMilestone,
        completedAt:
          "2026-12-07T13:00:00+01:00",
      }).success,
    ).toBe(true);
  });

  it("preserves regional completion date keys", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...completedMilestone,
        completionDateKey: "2026-12-06",
      }).success,
    ).toBe(true);
  });

  it("rejects invalid completion date keys", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...completedMilestone,
        completionDateKey: "2026-02-30",
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Shared persisted entity constraints
   ========================================================= */

describe("Persisted milestone entity constraints", () => {
  it.each([
    "id",
    "userId",
    "goalId",
    "version",
    "title",
    "status",
    "order",
    "createdAt",
    "updatedAt",
  ])("requires %s", (field) => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...baseMilestone,
        [field]: undefined,
      }).success,
    ).toBe(false);
  });

  it.each([0, -1, 1.5, Infinity])(
    "rejects invalid version %s",
    (version) => {
      expect(
        goalMilestoneDocumentSchema.safeParse({
          ...baseMilestone,
          version,
        }).success,
      ).toBe(false);
    },
  );

  it.each([-1, 0.5, Infinity, "0"])(
    "rejects invalid order %j",
    (order) => {
      expect(
        goalMilestoneDocumentSchema.safeParse({
          ...baseMilestone,
          order,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects update timestamps before creation", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...baseMilestone,
        updatedAt: "2026-12-06T10:00:00Z",
      }).success,
    ).toBe(false);
  });

  it("rejects archive timestamps before creation", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...baseMilestone,
        archivedAt: "2026-12-06T10:00:00Z",
      }).success,
    ).toBe(false);
  });

  it("rejects archive timestamps after the latest update", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...baseMilestone,
        archivedAt: "2026-12-08T10:00:00Z",
      }).success,
    ).toBe(false);
  });

  it("rejects unknown persisted fields", () => {
    expect(
      goalMilestoneDocumentSchema.safeParse({
        ...baseMilestone,
        unexpected: true,
      }).success,
    ).toBe(false);
  });

  it("does not mutate the supplied milestone", () => {
    const input =
      structuredClone(completedMilestone);

    const original =
      structuredClone(input);

    goalMilestoneDocumentSchema.parse(input);

    expect(input).toEqual(original);
  });
});