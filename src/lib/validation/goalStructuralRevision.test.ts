import {
  expectTypeOf,
  describe,
  expect,
  it,
} from "vitest";

import type {
  z,
} from "zod";

import {
  milestoneStructureSnapshotSchema,
  actionStructureSnapshotSchema,
  goalStructuralRevisionSchema,
} from "./goalStructuralRevision";

import type {
  MilestoneAllocationSnapshot,
  GoalRevision,
  GoalStructuralRevision,
  MilestoneStructureSnapshot,
  ActionStructureSnapshot,
} from "@/types/goalRevision";

/* =========================================================
   Fixtures
   ========================================================= */

function createMilestone(
  milestoneId: string,
  overrides: Partial<MilestoneStructureSnapshot> = {},
): MilestoneStructureSnapshot {
  return {
    milestoneId,

    dependencyIds: [],

    isApplicable: true,

    isArchived: false,

    ...overrides,
  };
}

function createAction(
  actionId: string,
  overrides: Partial<ActionStructureSnapshot> = {},
): ActionStructureSnapshot {
  return {
    actionId,

    milestoneId: null,

    isRequired: true,

    isApplicable: true,

    isArchived: false,

    ...overrides,
  };
}

function createRevision(
  overrides: Partial<GoalStructuralRevision> = {},
): GoalStructuralRevision {
  return {
    id: "revision-1",

    userId: "user-1",

    goalId: "goal-1",

    type: "structure",

    revision: 1,

    previousRevision: null,

    structuralVersion: 1,

    operationId: "operation-1",

    effectiveDateKey: "2026-12-08",

    createdAt: "2026-12-08T09:00:00.000Z",

    milestones: [],

    actions: [],

    ...overrides,
  };
}

/* =========================================================
   Test assertions
   ========================================================= */

function expectValidRevision(
  revision: GoalStructuralRevision,
): void {
  const result =
    goalStructuralRevisionSchema.safeParse(
      revision,
    );

  if (!result.success) {
    throw new Error(
      JSON.stringify(
        result.error.issues,
        null,
        2,
      ),
    );
  }

  expect(result.success).toBe(true);

  expect(result.data).toEqual(revision);
}

/* =========================================================
   Valid historical structural revisions
   ========================================================= */

describe("Valid historical structural revisions", () => {
  it("accepts an empty initial structural revision", () => {
    expectValidRevision(
      createRevision(),
    );
  });

  it("accepts a single independent milestone", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],
      }),
    );
  });

  it("accepts multiple independent milestones", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
          createMilestone("milestone-2"),
          createMilestone("milestone-3"),
        ],
      }),
    );
  });

  it("accepts a direct milestone dependency", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2", {
            dependencyIds: ["milestone-1"],
          }),
        ],
      }),
    );
  });

  it("accepts a transitive milestone dependency chain", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2", {
            dependencyIds: ["milestone-1"],
          }),

          createMilestone("milestone-3", {
            dependencyIds: ["milestone-2"],
          }),
        ],
      }),
    );
  });

  it("accepts multiple milestone prerequisites", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2"),

          createMilestone("milestone-3", {
            dependencyIds: [
              "milestone-1",
              "milestone-2",
            ],
          }),
        ],
      }),
    );
  });

  it("accepts a goal-level action", () => {
    expectValidRevision(
      createRevision({
        actions: [
          createAction("action-1"),
        ],
      }),
    );
  });

  it("accepts a milestone-level action", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "milestone-1",
          }),
        ],
      }),
    );
  });

  it("accepts mixed goal-level and milestone-level actions", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        actions: [
          createAction("action-1"),

          createAction("action-2", {
            milestoneId: "milestone-1",
          }),
        ],
      }),
    );
  });

  it("accepts multiple actions under one milestone", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "milestone-1",
          }),

          createAction("action-2", {
            milestoneId: "milestone-1",
          }),
        ],
      }),
    );
  });

  it("accepts optional actions", () => {
    expectValidRevision(
      createRevision({
        actions: [
          createAction("action-1", {
            isRequired: false,
          }),
        ],
      }),
    );
  });

  it("accepts non-applicable milestones", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            isApplicable: false,
          }),
        ],
      }),
    );
  });

  it("accepts non-applicable actions", () => {
    expectValidRevision(
      createRevision({
        actions: [
          createAction("action-1", {
            isApplicable: false,
          }),
        ],
      }),
    );
  });

  it("accepts a subsequent structural revision", () => {
    expectValidRevision(
      createRevision({
        id: "revision-2",

        revision: 2,

        previousRevision: 1,

        structuralVersion: 2,

        operationId: "operation-2",
      }),
    );
  });

  it("accepts a revision with an optional reason identifier", () => {
    expectValidRevision(
      createRevision({
        reasonId: "reason-1",
      }),
    );
  });

  it("preserves historical milestone and action ordering", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-3", {
            dependencyIds: [
              "milestone-2",
              "milestone-1",
            ],
          }),

          createMilestone("milestone-2"),

          createMilestone("milestone-1"),
        ],

        actions: [
          createAction("action-2"),

          createAction("action-1"),
        ],
      }),
    );
  });

  it("accepts separate milestone and action identifier namespaces", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("entity-1"),
        ],

        actions: [
          createAction("entity-1", {
            milestoneId: "entity-1",
          }),
        ],
      }),
    );
  });
});

/* =========================================================
   Invalid revision assertions
   ========================================================= */

function expectInvalidRevision(
  revision: unknown,
  expectedPath?: string,
): void {
  const result =
    goalStructuralRevisionSchema.safeParse(
      revision,
    );

  expect(result.success).toBe(false);

  if (result.success) {
    throw new Error(
      "Expected an invalid structural revision.",
    );
  }

  expect(
    result.error.issues.length,
  ).toBeGreaterThan(0);

  if (expectedPath !== undefined) {
    expect(
      result.error.issues.some(
        (issue) =>
          issue.path.join(".") === expectedPath,
      ),
    ).toBe(true);
  }
}

/* =========================================================
   Root document validation
   ========================================================= */

describe("Structural revision root validation", () => {
  it.each([
    null,
    undefined,
    [],
    "",
    42,
    true,
  ])(
    "rejects a non-object revision: %s",
    (value) => {
      expectInvalidRevision(value);
    },
  );

  it("rejects an empty object", () => {
    expectInvalidRevision({});
  });

  it("rejects unknown root properties", () => {
    expectInvalidRevision({
      ...createRevision(),

      unexpectedProperty: true,
    });
  });

  it.each([
    "measurement",
    "planning",
    "configuration",
    "progress",
    "",
    null,
    123,
  ])(
    "rejects an invalid revision discriminator: %s",
    (type) => {
      expectInvalidRevision(
        {
          ...createRevision(),
          type,
        },
        "type",
      );
    },
  );
});

/* =========================================================
   Required revision properties
   ========================================================= */

describe("Required structural revision properties", () => {
  it.each([
    "id",
    "userId",
    "goalId",
    "type",
    "revision",
    "previousRevision",
    "structuralVersion",
    "operationId",
    "effectiveDateKey",
    "createdAt",
    "milestones",
    "actions",
  ])(
    "rejects a missing %s property",
    (property) => {
      const revision: Record<string, unknown> = {
        ...createRevision(),
      };

      delete revision[property];

      expectInvalidRevision(
        revision,
        property,
      );
    },
  );
});

/* =========================================================
   Revision identifier validation
   ========================================================= */

describe("Structural revision identifier validation", () => {
  it.each([
    "id",
    "userId",
    "goalId",
    "operationId",
  ])(
    "rejects an empty %s",
    (property) => {
      expectInvalidRevision(
        {
          ...createRevision(),

          [property]: "",
        },
        property,
      );
    },
  );

  it.each([
    "id",
    "userId",
    "goalId",
    "operationId",
  ])(
    "rejects a non-string %s",
    (property) => {
      expectInvalidRevision(
        {
          ...createRevision(),

          [property]: 123,
        },
        property,
      );
    },
  );

  it("rejects an empty reason identifier", () => {
    expectInvalidRevision(
      {
        ...createRevision(),

        reasonId: "",
      },
      "reasonId",
    );
  });

  it("rejects a non-string reason identifier", () => {
    expectInvalidRevision(
      {
        ...createRevision(),

        reasonId: 123,
      },
      "reasonId",
    );
  });
});

/* =========================================================
   Revision version validation
   ========================================================= */

describe("Structural revision version validation", () => {
  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    "1",
    null,
  ])(
    "rejects an invalid revision number: %s",
    (revision) => {
      expectInvalidRevision(
        {
          ...createRevision(),

          revision,
        },
        "revision",
      );
    },
  );

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    "1",
    null,
  ])(
    "rejects an invalid structural version: %s",
    (structuralVersion) => {
      expectInvalidRevision(
        {
          ...createRevision(),

          structuralVersion,
        },
        "structuralVersion",
      );
    },
  );
});

/* =========================================================
   Revision sequence validation
   ========================================================= */

describe("Structural revision sequence validation", () => {
  it("rejects an initial revision with a previous revision", () => {
    expectInvalidRevision({
      ...createRevision(),

      revision: 1,

      previousRevision: 1,
    });
  });

  it("rejects a subsequent revision without a previous revision", () => {
    expectInvalidRevision({
      ...createRevision(),

      revision: 2,

      previousRevision: null,

      structuralVersion: 2,
    });
  });

  it("rejects a previous revision equal to the current revision", () => {
    expectInvalidRevision({
      ...createRevision(),

      revision: 2,

      previousRevision: 2,

      structuralVersion: 2,
    });
  });

  it("rejects a previous revision greater than the current revision", () => {
    expectInvalidRevision({
      ...createRevision(),

      revision: 2,

      previousRevision: 3,

      structuralVersion: 2,
    });
  });

  it("rejects a skipped previous revision", () => {
    expectInvalidRevision({
      ...createRevision(),

      revision: 5,

      previousRevision: 2,

      structuralVersion: 5,
    });
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    "1",
  ])(
    "rejects an invalid previous revision: %s",
    (previousRevision) => {
      expectInvalidRevision(
        {
          ...createRevision(),

          revision: 2,

          previousRevision,

          structuralVersion: 2,
        },
        "previousRevision",
      );
    },
  );
});

/* =========================================================
   Historical date validation
   ========================================================= */

describe("Structural revision date validation", () => {
  it.each([
    "",
    "not-a-date",
    "2026-13-01",
    "2026-00-01",
    "2026-12-32",
    "2026-02-30",
    "2026-02-29",
    "12/08/2026",
    123,
    null,
  ])(
    "rejects an invalid effective date: %s",
    (effectiveDateKey) => {
      expectInvalidRevision(
        {
          ...createRevision(),

          effectiveDateKey,
        },
        "effectiveDateKey",
      );
    },
  );

  it.each([
    "",
    "not-a-timestamp",
    "yesterday",
    123,
    null,
  ])(
    "rejects an invalid creation timestamp: %s",
    (createdAt) => {
      expectInvalidRevision(
        {
          ...createRevision(),

          createdAt,
        },
        "createdAt",
      );
    },
  );
});

/* =========================================================
   Structural collection validation
   ========================================================= */

describe("Structural revision collection validation", () => {
  it.each([
    null,
    {},
    "",
    123,
    true,
  ])(
    "rejects an invalid milestone collection: %s",
    (milestones) => {
      expectInvalidRevision(
        {
          ...createRevision(),

          milestones,
        },
        "milestones",
      );
    },
  );

  it.each([
    null,
    {},
    "",
    123,
    true,
  ])(
    "rejects an invalid action collection: %s",
    (actions) => {
      expectInvalidRevision(
        {
          ...createRevision(),

          actions,
        },
        "actions",
      );
    },
  );

  it("rejects null milestone entries", () => {
    expectInvalidRevision(
      {
        ...createRevision(),

        milestones: [null],
      },
      "milestones.0",
    );
  });

  it("rejects null action entries", () => {
    expectInvalidRevision(
      {
        ...createRevision(),

        actions: [null],
      },
      "actions.0",
    );
  });

  it("rejects unknown milestone snapshot properties", () => {
    expectInvalidRevision(
      {
        ...createRevision(),

        milestones: [
          {
            ...createMilestone("milestone-1"),

            unexpectedProperty: true,
          },
        ],
      },
      "milestones.0",
    );
  });

  it("rejects unknown action snapshot properties", () => {
    expectInvalidRevision(
      {
        ...createRevision(),

        actions: [
          {
            ...createAction("action-1"),

            unexpectedProperty: true,
          },
        ],
      },
      "actions.0",
    );
  });
});

/* =========================================================
   Historical milestone snapshot validation
   ========================================================= */

describe("Historical milestone snapshot validation", () => {
  it.each([
    "milestoneId",
    "dependencyIds",
    "isApplicable",
    "isArchived",
  ])(
    "rejects a milestone missing %s",
    (property) => {
      const milestone: Record<string, unknown> = {
        ...createMilestone("milestone-1"),
      };

      delete milestone[property];

      expectInvalidRevision(
        {
          ...createRevision(),

          milestones: [milestone],
        },
        `milestones.0.${property}`,
      );
    },
  );

  it.each([
    "",
    null,
    undefined,
    123,
    true,
    {},
    [],
  ])(
    "rejects an invalid milestone identifier: %s",
    (milestoneId) => {
      expectInvalidRevision(
        {
          ...createRevision(),

          milestones: [
            {
              ...createMilestone("milestone-1"),

              milestoneId,
            },
          ],
        },
        "milestones.0.milestoneId",
      );
    },
  );

  it.each([
    null,
    undefined,
    "",
    123,
    true,
    {},
  ])(
    "rejects an invalid dependency collection: %s",
    (dependencyIds) => {
      expectInvalidRevision(
        {
          ...createRevision(),

          milestones: [
            {
              ...createMilestone("milestone-1"),

              dependencyIds,
            },
          ],
        },
        "milestones.0.dependencyIds",
      );
    },
  );

  it.each([
    "",
    null,
    undefined,
    123,
    true,
    {},
    [],
  ])(
    "rejects an invalid dependency identifier: %s",
    (dependencyId) => {
      expectInvalidRevision(
        {
          ...createRevision(),

          milestones: [
            {
              ...createMilestone("milestone-1"),

              dependencyIds: [dependencyId],
            },
          ],
        },
        "milestones.0.dependencyIds.0",
      );
    },
  );

  it.each([
    null,
    undefined,
    "true",
    "false",
    0,
    1,
  ])(
    "rejects an invalid milestone applicability flag: %s",
    (isApplicable) => {
      expectInvalidRevision(
        {
          ...createRevision(),

          milestones: [
            {
              ...createMilestone("milestone-1"),

              isApplicable,
            },
          ],
        },
        "milestones.0.isApplicable",
      );
    },
  );

  it.each([
    null,
    undefined,
    "true",
    "false",
    0,
    1,
  ])(
    "rejects an invalid milestone archival flag: %s",
    (isArchived) => {
      expectInvalidRevision(
        {
          ...createRevision(),

          milestones: [
            {
              ...createMilestone("milestone-1"),

              isArchived,
            },
          ],
        },
        "milestones.0.isArchived",
      );
    },
  );
});

/* =========================================================
   Historical dependency assertions
   ========================================================= */

function expectDependencyViolation(
  revision: GoalStructuralRevision,
  expectedCode: string,
): void {
  const result =
    goalStructuralRevisionSchema.safeParse(
      revision,
    );

  expect(result.success).toBe(false);

  if (result.success) {
    throw new Error(
      "Expected a historical dependency violation.",
    );
  }

  expect(
    result.error.issues.some(
      (issue) =>
        issue.path.join(".") === "milestones" &&
        issue.message.includes(expectedCode),
    ),
  ).toBe(true);
}

/* =========================================================
   Historical dependency graph validation
   ========================================================= */

describe("Historical dependency graph validation", () => {
  it("rejects duplicate milestone identifiers", () => {
    expectDependencyViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-1"),
        ],
      }),
      "duplicate_milestone",
    );
  });

  it("rejects duplicate dependency identifiers", () => {
    expectDependencyViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2", {
            dependencyIds: [
              "milestone-1",
              "milestone-1",
            ],
          }),
        ],
      }),
      "duplicate_dependency",
    );
  });

  it("rejects a missing dependency", () => {
    expectDependencyViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            dependencyIds: [
              "missing-milestone",
            ],
          }),
        ],
      }),
      "missing_dependency",
    );
  });

  it("rejects a self-referencing dependency", () => {
    expectDependencyViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            dependencyIds: [
              "milestone-1",
            ],
          }),
        ],
      }),
      "self_dependency",
    );
  });

  it("rejects a two-milestone circular dependency", () => {
    expectDependencyViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            dependencyIds: ["milestone-2"],
          }),

          createMilestone("milestone-2", {
            dependencyIds: ["milestone-1"],
          }),
        ],
      }),
      "circular_dependency",
    );
  });

  it("rejects a three-milestone circular dependency", () => {
    expectDependencyViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            dependencyIds: ["milestone-3"],
          }),

          createMilestone("milestone-2", {
            dependencyIds: ["milestone-1"],
          }),

          createMilestone("milestone-3", {
            dependencyIds: ["milestone-2"],
          }),
        ],
      }),
      "circular_dependency",
    );
  });

  it("rejects a cycle in a disconnected graph component", () => {
    expectDependencyViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2", {
            dependencyIds: ["milestone-1"],
          }),

          createMilestone("milestone-3", {
            dependencyIds: ["milestone-4"],
          }),

          createMilestone("milestone-4", {
            dependencyIds: ["milestone-3"],
          }),
        ],
      }),
      "circular_dependency",
    );
  });

  it("accepts a diamond-shaped dependency graph", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2", {
            dependencyIds: ["milestone-1"],
          }),

          createMilestone("milestone-3", {
            dependencyIds: ["milestone-1"],
          }),

          createMilestone("milestone-4", {
            dependencyIds: [
              "milestone-2",
              "milestone-3",
            ],
          }),
        ],
      }),
    );
  });

  it("accepts disconnected valid dependency chains", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2", {
            dependencyIds: ["milestone-1"],
          }),

          createMilestone("milestone-3"),

          createMilestone("milestone-4", {
            dependencyIds: ["milestone-3"],
          }),
        ],
      }),
    );
  });

  it("accepts dependencies declared before their prerequisites", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-3", {
            dependencyIds: ["milestone-2"],
          }),

          createMilestone("milestone-2", {
            dependencyIds: ["milestone-1"],
          }),

          createMilestone("milestone-1"),
        ],
      }),
    );
  });
});

/* =========================================================
   Historical archival and applicability relationships
   ========================================================= */

describe("Historical milestone archival relationships", () => {
  it("accepts an archived historical milestone", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            isArchived: true,

            isApplicable: false,
          }),
        ],
      }),
    );
  });

  it("preserves dependencies referencing archived milestones", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            isArchived: true,

            isApplicable: false,
          }),

          createMilestone("milestone-2", {
            dependencyIds: ["milestone-1"],
          }),
        ],
      }),
    );
  });

  it("preserves dependencies referencing non-applicable milestones", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            isApplicable: false,
          }),

          createMilestone("milestone-2", {
            dependencyIds: ["milestone-1"],
          }),
        ],
      }),
    );
  });

  it("rejects missing dependencies on archived milestones", () => {
    expectDependencyViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            isArchived: true,

            isApplicable: false,

            dependencyIds: [
              "missing-milestone",
            ],
          }),
        ],
      }),
      "missing_dependency",
    );
  });

  it("rejects circular dependencies involving archived milestones", () => {
    expectDependencyViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            isArchived: true,

            isApplicable: false,

            dependencyIds: ["milestone-2"],
          }),

          createMilestone("milestone-2", {
            dependencyIds: ["milestone-1"],
          }),
        ],
      }),
      "circular_dependency",
    );
  });

  it("rejects duplicate identifiers across active and archived milestones", () => {
    expectDependencyViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-1", {
            isArchived: true,

            isApplicable: false,
          }),
        ],
      }),
      "duplicate_milestone",
    );
  });
});

/* =========================================================
   Historical action snapshot validation
   ========================================================= */

describe("Historical action snapshot validation", () => {
  it.each([
    "actionId",
    "milestoneId",
    "isRequired",
    "isApplicable",
    "isArchived",
  ])(
    "rejects an action missing %s",
    (property) => {
      const action: Record<string, unknown> = {
        ...createAction("action-1"),
      };

      delete action[property];

      expectInvalidRevision(
        {
          ...createRevision(),

          actions: [action],
        },
        `actions.0.${property}`,
      );
    },
  );

  it.each([
    "",
    null,
    undefined,
    123,
    true,
    {},
    [],
  ])(
    "rejects an invalid action identifier: %s",
    (actionId) => {
      expectInvalidRevision(
        {
          ...createRevision(),

          actions: [
            {
              ...createAction("action-1"),

              actionId,
            },
          ],
        },
        "actions.0.actionId",
      );
    },
  );

  it.each([
    "",
    undefined,
    123,
    true,
    {},
    [],
  ])(
    "rejects an invalid parent milestone identifier: %s",
    (milestoneId) => {
      expectInvalidRevision(
        {
          ...createRevision(),

          actions: [
            {
              ...createAction("action-1"),

              milestoneId,
            },
          ],
        },
        "actions.0.milestoneId",
      );
    },
  );

  describe.each([
    "isRequired",
    "isApplicable",
    "isArchived",
  ])(
    "Action flag validation: %s",
    (property) => {
      it.each([
        null,
        undefined,
        "true",
        "false",
        0,
        1,
      ])(
        "rejects an invalid flag value: %s",
        (value) => {
          expectInvalidRevision(
            {
              ...createRevision(),

              actions: [
                {
                  ...createAction("action-1"),

                  [property]: value,
                },
              ],
            },
            `actions.0.${property}`,
          );
        },
      );
    },
  );
});

/* =========================================================
   Historical action relationship assertions
   ========================================================= */

function expectActionViolation(
  revision: GoalStructuralRevision,
  expectedCode?: string,
): void {
  const result =
    goalStructuralRevisionSchema.safeParse(
      revision,
    );

  expect(result.success).toBe(false);

  if (result.success) {
    throw new Error(
      "Expected a historical action relationship violation.",
    );
  }

  expect(
    result.error.issues.some(
      (issue) =>
        issue.path.join(".") === "actions" &&
        (
          expectedCode === undefined ||
          issue.message.includes(expectedCode)
        ),
    ),
  ).toBe(true);
}

/* =========================================================
   Historical action identity validation
   ========================================================= */

describe("Historical action identity validation", () => {
  it("rejects duplicate goal-level action identifiers", () => {
    expectActionViolation(
      createRevision({
        actions: [
          createAction("action-1"),

          createAction("action-1"),
        ],
      }),
      "duplicate_action",
    );
  });

  it("rejects duplicate actions under the same milestone", () => {
    expectActionViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "milestone-1",
          }),

          createAction("action-1", {
            milestoneId: "milestone-1",
          }),
        ],
      }),
      "duplicate_action",
    );
  });

  it("rejects duplicate actions under different milestones", () => {
    expectActionViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2"),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "milestone-1",
          }),

          createAction("action-1", {
            milestoneId: "milestone-2",
          }),
        ],
      }),
      "duplicate_action",
    );
  });

  it("rejects duplicate identifiers across goal-level and milestone-level actions", () => {
    expectActionViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        actions: [
          createAction("action-1"),

          createAction("action-1", {
            milestoneId: "milestone-1",
          }),
        ],
      }),
      "duplicate_action",
    );
  });

  it("rejects duplicate identifiers across active and archived actions", () => {
    expectActionViolation(
      createRevision({
        actions: [
          createAction("action-1"),

          createAction("action-1", {
            isArchived: true,

            isApplicable: false,
          }),
        ],
      }),
      "duplicate_action",
    );
  });

  it("rejects duplicate identifiers across applicable and non-applicable actions", () => {
    expectActionViolation(
      createRevision({
        actions: [
          createAction("action-1"),

          createAction("action-1", {
            isApplicable: false,
          }),
        ],
      }),
      "duplicate_action",
    );
  });
});

/* =========================================================
   Historical parent milestone validation
   ========================================================= */

describe("Historical action parent validation", () => {
  it("rejects an action referencing a missing milestone", () => {
    expectActionViolation(
      createRevision({
        actions: [
          createAction("action-1", {
            milestoneId: "missing-milestone",
          }),
        ],
      }),
    );
  });

  it("rejects an action referencing an unrelated milestone identifier", () => {
    expectActionViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "milestone-2",
          }),
        ],
      }),
    );
  });

  it("rejects an action referencing another action as its parent", () => {
    expectActionViolation(
      createRevision({
        actions: [
          createAction("action-1"),

          createAction("action-2", {
            milestoneId: "action-1",
          }),
        ],
      }),
    );
  });

  it("rejects an action referencing its own identifier when no matching milestone exists", () => {
    expectActionViolation(
      createRevision({
        actions: [
          createAction("action-1", {
            milestoneId: "action-1",
          }),
        ],
      }),
    );
  });

  it("rejects an action referencing the goal identifier as a milestone", () => {
    expectActionViolation(
      createRevision({
        actions: [
          createAction("action-1", {
            milestoneId: "goal-1",
          }),
        ],
      }),
    );
  });

  it("accepts multiple actions assigned to different milestones", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2"),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "milestone-1",
          }),

          createAction("action-2", {
            milestoneId: "milestone-2",
          }),
        ],
      }),
    );
  });

  it("accepts goal-level actions alongside unrelated milestones", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2"),
        ],

        actions: [
          createAction("action-1"),

          createAction("action-2"),
        ],
      }),
    );
  });

  it("accepts actions attached to milestones with dependencies", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2", {
            dependencyIds: ["milestone-1"],
          }),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "milestone-2",
          }),
        ],
      }),
    );
  });
});

/* =========================================================
   Historical action archival and applicability
   ========================================================= */

describe("Historical action archival relationships", () => {
  it("accepts an archived goal-level action", () => {
    expectValidRevision(
      createRevision({
        actions: [
          createAction("action-1", {
            isArchived: true,

            isApplicable: false,
          }),
        ],
      }),
    );
  });

  it("accepts an archived action attached to an existing milestone", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "milestone-1",

            isArchived: true,

            isApplicable: false,
          }),
        ],
      }),
    );
  });

  it("preserves historical actions attached to archived milestones", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            isArchived: true,

            isApplicable: false,
          }),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "milestone-1",
          }),
        ],
      }),
    );
  });

  it("preserves historical actions attached to non-applicable milestones", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            isApplicable: false,
          }),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "milestone-1",
          }),
        ],
      }),
    );
  });

  it("accepts archived actions attached to archived milestones", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            isArchived: true,

            isApplicable: false,
          }),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "milestone-1",

            isArchived: true,

            isApplicable: false,
          }),
        ],
      }),
    );
  });

  it("rejects an archived action with a missing parent milestone", () => {
    expectActionViolation(
      createRevision({
        actions: [
          createAction("action-1", {
            milestoneId: "missing-milestone",

            isArchived: true,

            isApplicable: false,
          }),
        ],
      }),
    );
  });

  it("rejects a non-applicable action with a missing parent milestone", () => {
    expectActionViolation(
      createRevision({
        actions: [
          createAction("action-1", {
            milestoneId: "missing-milestone",

            isApplicable: false,
          }),
        ],
      }),
    );
  });

  it("rejects an optional action with a missing parent milestone", () => {
    expectActionViolation(
      createRevision({
        actions: [
          createAction("action-1", {
            milestoneId: "missing-milestone",

            isRequired: false,
          }),
        ],
      }),
    );
  });

  it("accepts mixed required and optional milestone actions", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "milestone-1",

            isRequired: true,
          }),

          createAction("action-2", {
            milestoneId: "milestone-1",

            isRequired: false,
          }),
        ],
      }),
    );
  });

  it("accepts a milestone containing applicable and non-applicable actions", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "milestone-1",

            isApplicable: true,
          }),

          createAction("action-2", {
            milestoneId: "milestone-1",

            isApplicable: false,
          }),
        ],
      }),
    );
  });
});

/* =========================================================
   Historical allocation assertions
   ========================================================= */

function expectAllocationViolation(
  revision: unknown,
  expectedMessage?: string,
): void {
  const result =
    goalStructuralRevisionSchema.safeParse(
      revision,
    );

  expect(result.success).toBe(false);

  if (result.success) {
    throw new Error(
      "Expected a historical allocation violation.",
    );
  }

  expect(
    result.error.issues.some(
      (issue) =>
        issue.path[0] === "milestoneAllocation" &&
        (
          expectedMessage === undefined ||
          issue.message.includes(expectedMessage)
        ),
    ),
  ).toBe(true);
}

/* =========================================================
   Valid equal milestone allocations
   ========================================================= */

describe("Historical equal milestone allocations", () => {
  it("accepts an empty equal allocation without milestones", () => {
    expectValidRevision(
      createRevision({
        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [],
        },
      }),
    );
  });

  it("accepts an equal allocation containing one milestone", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-1",
          ],
        },
      }),
    );
  });

  it("accepts an equal allocation containing all applicable milestones", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2"),

          createMilestone("milestone-3"),
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-1",
            "milestone-2",
            "milestone-3",
          ],
        },
      }),
    );
  });

  it("accepts allocation identifiers in a different order", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2"),
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-2",
            "milestone-1",
          ],
        },
      }),
    );
  });

  it("accepts an allocation excluding non-applicable milestones", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2", {
            isApplicable: false,
          }),
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-1",
          ],
        },
      }),
    );
  });

  it("accepts an empty allocation when every milestone is non-applicable", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            isApplicable: false,
          }),

          createMilestone("milestone-2", {
            isApplicable: false,
          }),
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [],
        },
      }),
    );
  });
});

/* =========================================================
   Invalid equal milestone allocations
   ========================================================= */

describe("Invalid historical equal milestone allocations", () => {
  it("rejects an allocation referencing a nonexistent milestone", () => {
    expectAllocationViolation(
      createRevision({
        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "missing-milestone",
          ],
        },
      }),
      "not applicable",
    );
  });

  it("rejects an allocation missing an applicable milestone", () => {
    expectAllocationViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2"),
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-1",
          ],
        },
      }),
      "missing an applicable milestone",
    );
  });

  it("rejects an empty allocation when applicable milestones exist", () => {
    expectAllocationViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [],
        },
      }),
      "missing an applicable milestone",
    );
  });

  it("rejects allocation of a non-applicable milestone", () => {
    expectAllocationViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            isApplicable: false,
          }),
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-1",
          ],
        },
      }),
      "not applicable",
    );
  });

  it("rejects duplicate allocated milestone identifiers", () => {
    expectAllocationViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-1",
            "milestone-1",
          ],
        },
      }),
      "Duplicate applicable milestone identifier",
    );
  });

  it("rejects allocation of an action identifier", () => {
    expectAllocationViolation(
      createRevision({
        actions: [
          createAction("action-1"),
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "action-1",
          ],
        },
      }),
      "not applicable",
    );
  });

  it("rejects an allocation with correct cardinality but incorrect membership", () => {
    expectAllocationViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2"),
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-1",
            "missing-milestone",
          ],
        },
      }),
    );
  });
});

/* =========================================================
   Valid custom milestone allocations
   ========================================================= */

describe("Historical custom milestone allocations", () => {
  it("accepts an empty custom allocation without milestones", () => {
    expectValidRevision(
      createRevision({
        milestoneAllocation: {
          type: "custom",

          weights: [],
        },
      }),
    );
  });

  it("accepts a single milestone with full allocation", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "milestone-1",

              weight: 10000,
            },
          ],
        },
      }),
    );
  });

  it("accepts equally weighted custom milestones", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2"),
        ],

        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "milestone-1",

              weight: 5000,
            },

            {
              milestoneId: "milestone-2",

              weight: 5000,
            },
          ],
        },
      }),
    );
  });

  it("accepts unequally weighted custom milestones", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2"),
        ],

        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "milestone-1",

              weight: 7500,
            },

            {
              milestoneId: "milestone-2",

              weight: 2500,
            },
          ],
        },
      }),
    );
  });

  it("accepts minimum positive basis-point weights", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2"),
        ],

        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "milestone-1",

              weight: 1,
            },

            {
              milestoneId: "milestone-2",

              weight: 9999,
            },
          ],
        },
      }),
    );
  });

  it("preserves custom allocation ordering", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2"),
        ],

        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "milestone-2",

              weight: 3000,
            },

            {
              milestoneId: "milestone-1",

              weight: 7000,
            },
          ],
        },
      }),
    );
  });

  it("accepts custom allocation excluding non-applicable milestones", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2", {
            isApplicable: false,
          }),
        ],

        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "milestone-1",

              weight: 10000,
            },
          ],
        },
      }),
    );
  });

  it("accepts an empty custom allocation when no milestones are applicable", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            isApplicable: false,
          }),
        ],

        milestoneAllocation: {
          type: "custom",

          weights: [],
        },
      }),
    );
  });
});

/* =========================================================
   Invalid custom milestone allocations
   ========================================================= */

describe("Invalid historical custom milestone allocations", () => {
  it.each([
    0,
    -1,
    10001,
    1.5,
    NaN,
    Infinity,
    "10000",
    null,
  ])(
    "rejects an invalid custom milestone weight: %s",
    (weight) => {
      expectAllocationViolation({
        ...createRevision({
          milestones: [
            createMilestone("milestone-1"),
          ],
        }),

        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "milestone-1",

              weight,
            },
          ],
        },
      });
    },
  );

  it("rejects custom weights totaling less than 100%", () => {
    expectAllocationViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2"),
        ],

        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "milestone-1",

              weight: 4000,
            },

            {
              milestoneId: "milestone-2",

              weight: 5000,
            },
          ],
        },
      }),
      "must total 100%",
    );
  });

  it("rejects custom weights totaling more than 100%", () => {
    expectAllocationViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2"),
        ],

        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "milestone-1",

              weight: 6000,
            },

            {
              milestoneId: "milestone-2",

              weight: 5000,
            },
          ],
        },
      }),
      "must total 100%",
    );
  });

  it("rejects duplicate weighted milestone identifiers", () => {
    expectAllocationViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "milestone-1",

              weight: 5000,
            },

            {
              milestoneId: "milestone-1",

              weight: 5000,
            },
          ],
        },
      }),
      "Duplicate weighted milestone identifier",
    );
  });

  it("rejects valid weights referencing a nonexistent milestone", () => {
    expectAllocationViolation(
      createRevision({
        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "missing-milestone",

              weight: 10000,
            },
          ],
        },
      }),
      "not applicable",
    );
  });

  it("rejects valid weights assigned to a non-applicable milestone", () => {
    expectAllocationViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            isApplicable: false,
          }),
        ],

        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "milestone-1",

              weight: 10000,
            },
          ],
        },
      }),
      "not applicable",
    );
  });

  it("rejects custom allocations missing applicable milestones", () => {
    expectAllocationViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2"),
        ],

        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "milestone-1",

              weight: 10000,
            },
          ],
        },
      }),
      "missing an applicable milestone",
    );
  });

  it("rejects empty custom allocations when applicable milestones exist", () => {
    expectAllocationViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        milestoneAllocation: {
          type: "custom",

          weights: [],
        },
      }),
      "missing an applicable milestone",
    );
  });

  it("rejects custom allocations referencing action identifiers", () => {
    expectAllocationViolation(
      createRevision({
        actions: [
          createAction("action-1"),
        ],

        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "action-1",

              weight: 10000,
            },
          ],
        },
      }),
      "not applicable",
    );
  });
});

/* =========================================================
   Allocation schema validation
   ========================================================= */

describe("Historical allocation schema validation", () => {
  it.each([
    null,
    "",
    123,
    true,
    [],
    {},
  ])(
    "rejects a malformed allocation: %s",
    (milestoneAllocation) => {
      expectAllocationViolation({
        ...createRevision(),

        milestoneAllocation,
      });
    },
  );

  it("rejects an unknown allocation strategy", () => {
    expectAllocationViolation({
      ...createRevision(),

      milestoneAllocation: {
        type: "unknown",
      },
    });
  });

  it("rejects an equal allocation without its identifier collection", () => {
    expectAllocationViolation({
      ...createRevision(),

      milestoneAllocation: {
        type: "equal",
      },
    });
  });

  it("rejects a custom allocation without its weight collection", () => {
    expectAllocationViolation({
      ...createRevision(),

      milestoneAllocation: {
        type: "custom",
      },
    });
  });

  it("rejects unknown allocation properties", () => {
    expectAllocationViolation({
      ...createRevision(),

      milestoneAllocation: {
        type: "equal",

        applicableMilestoneIds: [],

        unexpectedProperty: true,
      },
    });
  });

  it("rejects unknown custom weight properties", () => {
    expectAllocationViolation({
      ...createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],
      }),

      milestoneAllocation: {
        type: "custom",

        weights: [
          {
            milestoneId: "milestone-1",

            weight: 10000,

            unexpectedProperty: true,
          },
        ],
      },
    });
  });

  it("rejects an equal allocation containing custom weights", () => {
    expectAllocationViolation({
      ...createRevision(),

      milestoneAllocation: {
        type: "equal",

        applicableMilestoneIds: [],

        weights: [],
      },
    });
  });

  it("rejects a custom allocation containing equal allocation identifiers", () => {
    expectAllocationViolation({
      ...createRevision(),

      milestoneAllocation: {
        type: "custom",

        weights: [],

        applicableMilestoneIds: [],
      },
    });
  });
});

/* =========================================================
   Historical allocation applicability
   ========================================================= */

describe("Historical allocation applicability", () => {
  it("accepts omitted allocation metadata", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],
      }),
    );
  });

  it("excludes archived non-applicable milestones from equal allocation", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2", {
            isArchived: true,

            isApplicable: false,
          }),
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-1",
          ],
        },
      }),
    );
  });

  it("rejects allocation of an archived non-applicable milestone", () => {
    expectAllocationViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            isArchived: true,

            isApplicable: false,
          }),
        ],

        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "milestone-1",

              weight: 10000,
            },
          ],
        },
      }),
      "not applicable",
    );
  });

  it("uses explicit historical applicability rather than inferring it from archival status", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            isArchived: true,

            isApplicable: true,
          }),
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-1",
          ],
        },
      }),
    );
  });

  it("requires allocation of applicable milestones regardless of their dependencies", () => {
    expectAllocationViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),

          createMilestone("milestone-2", {
            dependencyIds: [
              "milestone-1",
            ],
          }),
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-1",
          ],
        },
      }),
      "missing an applicable milestone",
    );
  });
});

/* =========================================================
   Historical revision independence
   ========================================================= */

describe("Historical structural revision independence", () => {
  it("validates an initial revision independently", () => {
    expectValidRevision(
      createRevision(),
    );
  });

  it("validates a later revision without loading previous revisions", () => {
    expectValidRevision(
      createRevision({
        id: "revision-50",
        revision: 50,
        previousRevision: 49,
        structuralVersion: 50,
        operationId: "operation-50",
      }),
    );
  });

  it("validates historical revisions independently of chronological processing order", () => {
    const initial = createRevision();

    const subsequent = createRevision({
      id: "revision-2",
      revision: 2,
      previousRevision: 1,
      structuralVersion: 2,
      operationId: "operation-2",
    });

    expectValidRevision(subsequent);
    expectValidRevision(initial);
    expectValidRevision(subsequent);
  });

  it("preserves historical milestones removed from subsequent revisions", () => {
    const initial = createRevision({
      milestones: [
        createMilestone("milestone-1"),
        createMilestone("milestone-2"),
      ],
    });

    const subsequent = createRevision({
      id: "revision-2",
      revision: 2,
      previousRevision: 1,
      structuralVersion: 2,
      operationId: "operation-2",

      milestones: [
        createMilestone("milestone-1"),
      ],
    });

    expectValidRevision(initial);
    expectValidRevision(subsequent);
    expectValidRevision(initial);
  });

  it("preserves historical dependencies after subsequent dependency changes", () => {
    const initial = createRevision({
      milestones: [
        createMilestone("milestone-1"),

        createMilestone("milestone-2", {
          dependencyIds: ["milestone-1"],
        }),
      ],
    });

    const subsequent = createRevision({
      id: "revision-2",
      revision: 2,
      previousRevision: 1,
      structuralVersion: 2,
      operationId: "operation-2",

      milestones: [
        createMilestone("milestone-1"),
        createMilestone("milestone-2"),
      ],
    });

    expectValidRevision(initial);
    expectValidRevision(subsequent);
    expectValidRevision(initial);
  });

  it("preserves historical action parent relationships after reassignment", () => {
    const milestones = [
      createMilestone("milestone-1"),
      createMilestone("milestone-2"),
    ];

    const initial = createRevision({
      milestones,

      actions: [
        createAction("action-1", {
          milestoneId: "milestone-1",
        }),
      ],
    });

    const subsequent = createRevision({
      id: "revision-2",
      revision: 2,
      previousRevision: 1,
      structuralVersion: 2,
      operationId: "operation-2",

      milestones,

      actions: [
        createAction("action-1", {
          milestoneId: "milestone-2",
        }),
      ],
    });

    expectValidRevision(initial);
    expectValidRevision(subsequent);
    expectValidRevision(initial);
  });

  it("preserves historical applicability after subsequent changes", () => {
    const initial = createRevision({
      milestones: [
        createMilestone("milestone-1"),
      ],

      milestoneAllocation: {
        type: "equal",
        applicableMilestoneIds: [
          "milestone-1",
        ],
      },
    });

    const subsequent = createRevision({
      id: "revision-2",
      revision: 2,
      previousRevision: 1,
      structuralVersion: 2,
      operationId: "operation-2",

      milestones: [
        createMilestone("milestone-1", {
          isApplicable: false,
        }),
      ],

      milestoneAllocation: {
        type: "equal",
        applicableMilestoneIds: [],
      },
    });

    expectValidRevision(initial);
    expectValidRevision(subsequent);
    expectValidRevision(initial);
  });

  it("preserves historical allocation weights after subsequent changes", () => {
    const milestones = [
      createMilestone("milestone-1"),
      createMilestone("milestone-2"),
    ];

    const initial = createRevision({
      milestones,

      milestoneAllocation: {
        type: "custom",

        weights: [
          {
            milestoneId: "milestone-1",
            weight: 7500,
          },
          {
            milestoneId: "milestone-2",
            weight: 2500,
          },
        ],
      },
    });

    const subsequent = createRevision({
      id: "revision-2",
      revision: 2,
      previousRevision: 1,
      structuralVersion: 2,
      operationId: "operation-2",

      milestones,

      milestoneAllocation: {
        type: "custom",

        weights: [
          {
            milestoneId: "milestone-1",
            weight: 2500,
          },
          {
            milestoneId: "milestone-2",
            weight: 7500,
          },
        ],
      },
    });

    expectValidRevision(initial);
    expectValidRevision(subsequent);
    expectValidRevision(initial);
  });

  it("does not allow a subsequent valid revision to repair an invalid historical dependency", () => {
    const initial = createRevision({
      milestones: [
        createMilestone("milestone-1", {
          dependencyIds: ["milestone-2"],
        }),
      ],
    });

    const subsequent = createRevision({
      id: "revision-2",
      revision: 2,
      previousRevision: 1,
      structuralVersion: 2,
      operationId: "operation-2",

      milestones: [
        createMilestone("milestone-1", {
          dependencyIds: ["milestone-2"],
        }),

        createMilestone("milestone-2"),
      ],
    });

    expectDependencyViolation(
      initial,
      "missing_dependency",
    );

    expectValidRevision(subsequent);

    expectDependencyViolation(
      initial,
      "missing_dependency",
    );
  });

  it("does not allow a subsequent revision to repair an invalid historical action parent", () => {
    const initial = createRevision({
      actions: [
        createAction("action-1", {
          milestoneId: "milestone-1",
        }),
      ],
    });

    const subsequent = createRevision({
      id: "revision-2",
      revision: 2,
      previousRevision: 1,
      structuralVersion: 2,
      operationId: "operation-2",

      milestones: [
        createMilestone("milestone-1"),
      ],

      actions: [
        createAction("action-1", {
          milestoneId: "milestone-1",
        }),
      ],
    });

    expectActionViolation(initial);

    expectValidRevision(subsequent);

    expectActionViolation(initial);
  });

  it("does not allow a subsequent revision to repair invalid historical allocation membership", () => {
    const initial = createRevision({
      milestones: [
        createMilestone("milestone-1"),
      ],

      milestoneAllocation: {
        type: "equal",
        applicableMilestoneIds: [],
      },
    });

    const subsequent = createRevision({
      id: "revision-2",
      revision: 2,
      previousRevision: 1,
      structuralVersion: 2,
      operationId: "operation-2",

      milestones: [
        createMilestone("milestone-1"),
      ],

      milestoneAllocation: {
        type: "equal",
        applicableMilestoneIds: [
          "milestone-1",
        ],
      },
    });

    expectAllocationViolation(initial);

    expectValidRevision(subsequent);

    expectAllocationViolation(initial);
  });

  it("does not reuse dependency state between unrelated goals", () => {
    const firstGoal = createRevision({
      goalId: "goal-1",

      milestones: [
        createMilestone("milestone-1"),
      ],
    });

    const secondGoal = createRevision({
      goalId: "goal-2",

      milestones: [
        createMilestone("milestone-2", {
          dependencyIds: ["milestone-1"],
        }),
      ],
    });

    expectValidRevision(firstGoal);

    expectDependencyViolation(
      secondGoal,
      "missing_dependency",
    );

    expectValidRevision(firstGoal);
  });

  it("does not reuse action parent state between different accounts", () => {
    const firstAccount = createRevision({
      userId: "user-1",

      milestones: [
        createMilestone("milestone-1"),
      ],
    });

    const secondAccount = createRevision({
      userId: "user-2",

      actions: [
        createAction("action-1", {
          milestoneId: "milestone-1",
        }),
      ],
    });

    expectValidRevision(firstAccount);

    expectActionViolation(secondAccount);

    expectValidRevision(firstAccount);
  });
});

/* =========================================================
   Historical structural revision immutability fixtures
   ========================================================= */

function createCompleteStructuralRevision(): GoalStructuralRevision {
  return createRevision({
    milestones: [
      createMilestone("milestone-2", {
        dependencyIds: ["milestone-1"],
      }),

      createMilestone("milestone-1"),
    ],

    actions: [
      createAction("action-2", {
        milestoneId: "milestone-2",
      }),

      createAction("action-1"),
    ],

    milestoneAllocation: {
      type: "custom",

      weights: [
        {
          milestoneId: "milestone-2",
          weight: 3000,
        },
        {
          milestoneId: "milestone-1",
          weight: 7000,
        },
      ],
    },
  });
}

function deepFreezeStructuralValue<T>(value: T): T {
  if (
    value !== null &&
    typeof value === "object" &&
    !Object.isFrozen(value)
  ) {
    for (const child of Object.values(value)) {
      deepFreezeStructuralValue(child);
    }

    Object.freeze(value);
  }

  return value;
}

/* =========================================================
   Historical structural revision immutability
   ========================================================= */

describe("Historical structural revision immutability", () => {
  it("does not mutate a valid revision during validation", () => {
    const revision =
      createCompleteStructuralRevision();

    const original =
      structuredClone(revision);

    expectValidRevision(revision);

    expect(revision).toEqual(original);
  });

  it("does not mutate an invalid revision during validation", () => {
    const revision = createRevision({
      milestones: [
        createMilestone("milestone-1", {
          dependencyIds: ["missing-milestone"],
        }),
      ],
    });

    const original =
      structuredClone(revision);

    expectInvalidRevision(revision);

    expect(revision).toEqual(original);
  });

  it("accepts deeply frozen valid revisions", () => {
    const revision =
      deepFreezeStructuralValue(
        createCompleteStructuralRevision(),
      );

    expectValidRevision(revision);
  });

  it("rejects deeply frozen invalid revisions without throwing", () => {
    const revision =
      deepFreezeStructuralValue(
        createRevision({
          milestones: [
            createMilestone("milestone-1", {
              dependencyIds: [
                "missing-milestone",
              ],
            }),
          ],
        }),
      );

    expectInvalidRevision(revision);
  });

  it("preserves milestone ordering during validation", () => {
    const revision =
      createCompleteStructuralRevision();

    const originalOrder =
      revision.milestones.map(
        (milestone) => milestone.milestoneId,
      );

    expectValidRevision(revision);

    expect(
      revision.milestones.map(
        (milestone) => milestone.milestoneId,
      ),
    ).toEqual(originalOrder);
  });

  it("preserves dependency ordering during validation", () => {
    const revision = createRevision({
      milestones: [
        createMilestone("milestone-3", {
          dependencyIds: [
            "milestone-2",
            "milestone-1",
          ],
        }),

        createMilestone("milestone-1"),
        createMilestone("milestone-2"),
      ],
    });

    const original =
      structuredClone(revision);

    expectValidRevision(revision);

    expect(revision).toEqual(original);
  });

  it("preserves action ordering during validation", () => {
    const revision =
      createCompleteStructuralRevision();

    const originalOrder =
      revision.actions.map(
        (action) => action.actionId,
      );

    expectValidRevision(revision);

    expect(
      revision.actions.map(
        (action) => action.actionId,
      ),
    ).toEqual(originalOrder);
  });

  it("preserves custom allocation ordering during validation", () => {
    const revision =
      createCompleteStructuralRevision();

    const originalAllocation =
      structuredClone(
        revision.milestoneAllocation,
      );

    expectValidRevision(revision);

    expect(
      revision.milestoneAllocation,
    ).toEqual(originalAllocation);
  });

  it("returns an independent parsed revision object", () => {
    const revision =
      createCompleteStructuralRevision();

    const parsed =
      goalStructuralRevisionSchema.parse(
        revision,
      );

    expect(parsed).toEqual(revision);

    expect(parsed).not.toBe(revision);

    expect(parsed.milestones).not.toBe(
      revision.milestones,
    );

    expect(parsed.actions).not.toBe(
      revision.actions,
    );

    expect(parsed.milestoneAllocation).not.toBe(
      revision.milestoneAllocation,
    );
  });

  it("returns independent nested milestone and action objects", () => {
    const revision =
      createCompleteStructuralRevision();

    const parsed =
      goalStructuralRevisionSchema.parse(
        revision,
      );

    expect(parsed.milestones[0]).not.toBe(
      revision.milestones[0],
    );

    expect(
      parsed.milestones[0].dependencyIds,
    ).not.toBe(
      revision.milestones[0].dependencyIds,
    );

    expect(parsed.actions[0]).not.toBe(
      revision.actions[0],
    );
  });

  it("does not mutate the original revision when parsed data changes", () => {
    const revision =
      createCompleteStructuralRevision();

    const original =
      structuredClone(revision);

    const parsed =
      goalStructuralRevisionSchema.parse(
        revision,
      );

    parsed.milestones[0].isApplicable = false;

    parsed.milestones[0].dependencyIds.push(
      "new-dependency",
    );

    parsed.actions[0].isRequired = false;

    parsed.actions[0].milestoneId = null;

    expect(revision).toEqual(original);
  });

  it("does not mutate original allocation weights when parsed weights change", () => {
    const revision =
      createCompleteStructuralRevision();

    const original =
      structuredClone(revision);

    const parsed =
      goalStructuralRevisionSchema.parse(
        revision,
      );

    if (
      parsed.milestoneAllocation?.type !==
      "custom"
    ) {
      throw new Error(
        "Expected a custom allocation.",
      );
    }

    parsed.milestoneAllocation.weights[0].weight =
      5000;

    expect(revision).toEqual(original);
  });

  it("returns consistent results across repeated successful validations", () => {
    const revision =
      createCompleteStructuralRevision();

    const first =
      goalStructuralRevisionSchema.parse(
        revision,
      );

    const second =
      goalStructuralRevisionSchema.parse(
        revision,
      );

    const third =
      goalStructuralRevisionSchema.parse(
        revision,
      );

    expect(first).toEqual(second);
    expect(second).toEqual(third);

    expect(first).not.toBe(second);
    expect(second).not.toBe(third);
  });

  it("returns consistent diagnostics across repeated failed validations", () => {
    const revision = createRevision({
      milestones: [
        createMilestone("milestone-1", {
          dependencyIds: ["missing-milestone"],
        }),
      ],
    });

    const first =
      goalStructuralRevisionSchema.safeParse(
        revision,
      );

    const second =
      goalStructuralRevisionSchema.safeParse(
        revision,
      );

    if (first.success || second.success) {
      throw new Error(
        "Expected both validations to fail.",
      );
    }

    expect(first.error.issues).toEqual(
      second.error.issues,
    );
  });

  it("does not retain failure state after validating an invalid revision", () => {
    const valid =
      createCompleteStructuralRevision();

    const invalid = createRevision({
      actions: [
        createAction("action-1", {
          milestoneId: "missing-milestone",
        }),
      ],
    });

    expectValidRevision(valid);
    expectInvalidRevision(invalid);
    expectValidRevision(valid);
    expectInvalidRevision(invalid);
    expectValidRevision(valid);
  });
});

/* =========================================================
   Combined structural violation assertions
   ========================================================= */

function expectCombinedStructuralViolations(
  revision: unknown,
  expectedCollections: readonly string[],
): void {
  const result =
    goalStructuralRevisionSchema.safeParse(
      revision,
    );

  expect(result.success).toBe(false);

  if (result.success) {
    throw new Error(
      "Expected combined structural violations.",
    );
  }

  const affectedCollections = new Set(
    result.error.issues.map(
      (issue) => issue.path[0],
    ),
  );

  for (const collection of expectedCollections) {
    expect(
      affectedCollections.has(collection),
    ).toBe(true);
  }
}

/* =========================================================
   Combined structural failures
   ========================================================= */

describe("Combined historical structural failures", () => {
  it("reports both dependency and action parent violations", () => {
    expectCombinedStructuralViolations(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            dependencyIds: [
              "missing-dependency",
            ],
          }),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "missing-parent",
          }),
        ],
      }),
      ["milestones", "actions"],
    );
  });

  it("reports both dependency and allocation violations", () => {
    expectCombinedStructuralViolations(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            dependencyIds: [
              "missing-dependency",
            ],
          }),
        ],

        milestoneAllocation: {
          type: "equal",
          applicableMilestoneIds: [],
        },
      }),
      ["milestones", "milestoneAllocation"],
    );
  });

  it("reports both action parent and allocation violations", () => {
    expectCombinedStructuralViolations(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "missing-parent",
          }),
        ],

        milestoneAllocation: {
          type: "equal",
          applicableMilestoneIds: [],
        },
      }),
      ["actions", "milestoneAllocation"],
    );
  });

  it("reports dependency, action, and allocation violations together", () => {
    expectCombinedStructuralViolations(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            dependencyIds: [
              "missing-dependency",
            ],
          }),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "missing-parent",
          }),
        ],

        milestoneAllocation: {
          type: "equal",
          applicableMilestoneIds: [],
        },
      }),
      [
        "milestones",
        "actions",
        "milestoneAllocation",
      ],
    );
  });

  it("reports duplicate milestone and action identifiers together", () => {
    expectCombinedStructuralViolations(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
          createMilestone("milestone-1"),
        ],

        actions: [
          createAction("action-1"),
          createAction("action-1"),
        ],
      }),
      ["milestones", "actions"],
    );
  });

  it("reports circular dependencies alongside invalid allocation membership", () => {
    expectCombinedStructuralViolations(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            dependencyIds: ["milestone-2"],
          }),

          createMilestone("milestone-2", {
            dependencyIds: ["milestone-1"],
          }),
        ],

        milestoneAllocation: {
          type: "equal",
          applicableMilestoneIds: [
            "missing-milestone",
          ],
        },
      }),
      ["milestones", "milestoneAllocation"],
    );
  });

  it("reports both unexpected and missing allocation members", () => {
    const revision = createRevision({
      milestones: [
        createMilestone("milestone-1"),
      ],

      milestoneAllocation: {
        type: "equal",
        applicableMilestoneIds: [
          "unexpected-milestone",
        ],
      },
    });

    expectAllocationViolation(
      revision,
      "not applicable",
    );

    expectAllocationViolation(
      revision,
      "missing an applicable milestone",
    );
  });

  it("rejects combined malformed nested snapshot fields", () => {
    expectCombinedStructuralViolations(
      {
        ...createRevision(),

        milestones: [
          {
            ...createMilestone("milestone-1"),
            dependencyIds: null,
          },
        ],

        actions: [
          {
            ...createAction("action-1"),
            isRequired: "true",
          },
        ],
      },
      ["milestones", "actions"],
    );
  });

  it("rejects combined malformed collections without throwing", () => {
    expectCombinedStructuralViolations(
      {
        ...createRevision(),

        milestones: null,

        actions: {},

        milestoneAllocation: false,
      },
      [
        "milestones",
        "actions",
        "milestoneAllocation",
      ],
    );
  });

  it("rejects invalid revision metadata alongside structural violations", () => {
    expectInvalidRevision(
      createRevision({
        revision: 3,

        previousRevision: 1,

        structuralVersion: 3,

        milestones: [
          createMilestone("milestone-1", {
            dependencyIds: [
              "missing-milestone",
            ],
          }),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "missing-parent",
          }),
        ],
      }),
    );
  });

  it("does not mutate revisions containing multiple violations", () => {
    const revision = createRevision({
      milestones: [
        createMilestone("milestone-1", {
          dependencyIds: [
            "missing-dependency",
          ],
        }),
      ],

      actions: [
        createAction("action-1", {
          milestoneId: "missing-parent",
        }),
      ],

      milestoneAllocation: {
        type: "equal",
        applicableMilestoneIds: [],
      },
    });

    const original =
      structuredClone(revision);

    expectCombinedStructuralViolations(
      revision,
      [
        "milestones",
        "actions",
        "milestoneAllocation",
      ],
    );

    expect(revision).toEqual(original);
  });
});

/* =========================================================
   Large structural snapshot fixtures
   ========================================================= */

function createMilestoneChain(
  count: number,
): MilestoneStructureSnapshot[] {
  return Array.from(
    { length: count },
    (_, index) =>
      createMilestone(
        `milestone-${index + 1}`,
        {
          dependencyIds:
            index === 0
              ? []
              : [`milestone-${index}`],
        },
      ),
  );
}

/* =========================================================
   Structural snapshot scalability
   ========================================================= */

describe("Historical structural snapshot scalability", () => {
  it("accepts 100 independent milestones", () => {
    expectValidRevision(
      createRevision({
        milestones: Array.from(
          { length: 100 },
          (_, index) =>
            createMilestone(
              `milestone-${index + 1}`,
            ),
        ),
      }),
    );
  });

  it("accepts a dependency chain of 100 milestones", () => {
    expectValidRevision(
      createRevision({
        milestones:
          createMilestoneChain(100),
      }),
    );
  });

  it("accepts a dependency chain of 1000 milestones", () => {
    expectValidRevision(
      createRevision({
        milestones:
          createMilestoneChain(1000),
      }),
    );
  });

  it("accepts a dependency chain in reverse snapshot order", () => {
    expectValidRevision(
      createRevision({
        milestones:
          createMilestoneChain(1000).reverse(),
      }),
    );
  });

  it("rejects a cycle in a large dependency chain", () => {
    const milestones =
      createMilestoneChain(1000);

    milestones[0] = createMilestone(
      "milestone-1",
      {
        dependencyIds: [
          "milestone-1000",
        ],
      },
    );

    expectDependencyViolation(
      createRevision({
        milestones,
      }),
      "circular_dependency",
    );
  });

  it("rejects a missing dependency near the end of a large chain", () => {
    const milestones =
      createMilestoneChain(1000);

    milestones[999] = createMilestone(
      "milestone-1000",
      {
        dependencyIds: [
          "missing-milestone",
        ],
      },
    );

    expectDependencyViolation(
      createRevision({
        milestones,
      }),
      "missing_dependency",
    );
  });

  it("rejects duplicate milestone identifiers in a large snapshot", () => {
    const milestones =
      createMilestoneChain(1000);

    milestones.push(
      createMilestone("milestone-1"),
    );

    expectDependencyViolation(
      createRevision({
        milestones,
      }),
      "duplicate_milestone",
    );
  });

  it("accepts 1000 independent goal-level actions", () => {
    expectValidRevision(
      createRevision({
        actions: Array.from(
          { length: 1000 },
          (_, index) =>
            createAction(
              `action-${index + 1}`,
            ),
        ),
      }),
    );
  });

  it("accepts 1000 actions attached to one milestone", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        actions: Array.from(
          { length: 1000 },
          (_, index) =>
            createAction(
              `action-${index + 1}`,
              {
                milestoneId:
                  "milestone-1",
              },
            ),
        ),
      }),
    );
  });

  it("rejects duplicate action identifiers in a large snapshot", () => {
    const actions = Array.from(
      { length: 1000 },
      (_, index) =>
        createAction(
          `action-${index + 1}`,
        ),
    );

    actions.push(
      createAction("action-1"),
    );

    expectActionViolation(
      createRevision({
        actions,
      }),
      "duplicate_action",
    );
  });

  it("rejects a missing parent near the end of a large action collection", () => {
    const actions = Array.from(
      { length: 1000 },
      (_, index) =>
        createAction(
          `action-${index + 1}`,
          {
            milestoneId: "milestone-1",
          },
        ),
    );

    actions[999] = createAction(
      "action-1000",
      {
        milestoneId: "missing-parent",
      },
    );

    expectActionViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
        ],

        actions,
      }),
    );
  });

  it("accepts a large equal allocation", () => {
    const milestones =
      createMilestoneChain(1000);

    expectValidRevision(
      createRevision({
        milestones,

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds:
            milestones.map(
              (milestone) =>
                milestone.milestoneId,
            ),
        },
      }),
    );
  });

  it("rejects an incomplete large equal allocation", () => {
    const milestones =
      createMilestoneChain(1000);

    expectAllocationViolation(
      createRevision({
        milestones,

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds:
            milestones
              .slice(0, -1)
              .map(
                (milestone) =>
                  milestone.milestoneId,
              ),
        },
      }),
      "missing an applicable milestone",
    );
  });

  it("accepts a large custom allocation totaling 100%", () => {
    const milestones =
      createMilestoneChain(100);

    expectValidRevision(
      createRevision({
        milestones,

        milestoneAllocation: {
          type: "custom",

          weights: milestones.map(
            (milestone) => ({
              milestoneId:
                milestone.milestoneId,

              weight: 100,
            }),
          ),
        },
      }),
    );
  });

  it("accepts a large mixed structural snapshot", () => {
    const milestones =
      createMilestoneChain(100);

    const actions = Array.from(
      { length: 1000 },
      (_, index) =>
        createAction(
          `action-${index + 1}`,
          {
            milestoneId:
              `milestone-${(index % 100) + 1}`,
          },
        ),
    );

    expectValidRevision(
      createRevision({
        milestones,

        actions,

        milestoneAllocation: {
          type: "custom",

          weights: milestones.map(
            (milestone) => ({
              milestoneId:
                milestone.milestoneId,

              weight: 100,
            }),
          ),
        },
      }),
    );
  });
});

/* =========================================================
   Structural revision boundary combinations
   ========================================================= */

describe("Historical structural revision boundary combinations", () => {
  it("accepts an empty later structural revision", () => {
    expectValidRevision(
      createRevision({
        id: "revision-100",

        revision: 100,

        previousRevision: 99,

        structuralVersion: 100,

        operationId: "operation-100",

        milestones: [],

        actions: [],
      }),
    );
  });

  it("accepts independent positive revision and structural version counters", () => {
    expectValidRevision(
      createRevision({
        id: "revision-10",

        revision: 10,

        previousRevision: 9,

        structuralVersion: 3,

        operationId: "operation-10",
      }),
    );
  });

  it("accepts a valid leap-day effective date", () => {
    expectValidRevision(
      createRevision({
        effectiveDateKey: "2024-02-29",

        createdAt:
          "2024-02-29T09:00:00.000Z",
      }),
    );
  });

  it("accepts a historical revision with every entity archived", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            isArchived: true,

            isApplicable: false,
          }),

          createMilestone("milestone-2", {
            isArchived: true,

            isApplicable: false,

            dependencyIds: [
              "milestone-1",
            ],
          }),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "milestone-2",

            isArchived: true,

            isApplicable: false,
          }),
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [],
        },
      }),
    );
  });

  it("accepts goal-level actions without applicable milestones", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1", {
            isApplicable: false,
          }),
        ],

        actions: [
          createAction("action-1"),
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [],
        },
      }),
    );
  });

  it("accepts an allocation containing a single basis-point milestone", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-1"),
          createMilestone("milestone-2"),
        ],

        milestoneAllocation: {
          type: "custom",

          weights: [
            {
              milestoneId: "milestone-1",

              weight: 9999,
            },

            {
              milestoneId: "milestone-2",

              weight: 1,
            },
          ],
        },
      }),
    );
  });

  it("preserves identifier case distinctions", () => {
    expectValidRevision(
      createRevision({
        milestones: [
          createMilestone("milestone-A"),

          createMilestone("milestone-a"),
        ],

        actions: [
          createAction("action-A"),

          createAction("action-a"),
        ],
      }),
    );
  });

  it("does not resolve dependency identifiers case-insensitively", () => {
    expectDependencyViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-A"),

          createMilestone("milestone-2", {
            dependencyIds: [
              "milestone-a",
            ],
          }),
        ],
      }),
      "missing_dependency",
    );
  });

  it("does not resolve action parents case-insensitively", () => {
    expectActionViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-A"),
        ],

        actions: [
          createAction("action-1", {
            milestoneId: "milestone-a",
          }),
        ],
      }),
    );
  });

  it("does not resolve allocation membership case-insensitively", () => {
    expectAllocationViolation(
      createRevision({
        milestones: [
          createMilestone("milestone-A"),
        ],

        milestoneAllocation: {
          type: "equal",

          applicableMilestoneIds: [
            "milestone-a",
          ],
        },
      }),
    );
  });
});

/* =========================================================
   Compile-time structural revision contracts
   ========================================================= */

type ParsedStructuralRevision = z.output<
  typeof goalStructuralRevisionSchema
>;

type ParsedMilestoneSnapshot = z.output<
  typeof milestoneStructureSnapshotSchema
>;

type ParsedActionSnapshot = z.output<
  typeof actionStructureSnapshotSchema
>;

describe("Historical structural revision type contracts", () => {
  it("produces a valid domain structural revision", () => {
    expectTypeOf<ParsedStructuralRevision>()
      .toExtend<GoalStructuralRevision>();
  });

  it("accepts the declared domain structural revision contract", () => {
    expectTypeOf<GoalStructuralRevision>()
      .toExtend<ParsedStructuralRevision>();
  });

  it("preserves the structural revision discriminator", () => {
    expectTypeOf<
      ParsedStructuralRevision["type"]
    >().toEqualTypeOf<"structure">();
  });

  it("produces a valid domain milestone snapshot", () => {
    expectTypeOf<ParsedMilestoneSnapshot>()
      .toExtend<MilestoneStructureSnapshot>();
  });

  it("preserves the complete milestone snapshot contract", () => {
    expectTypeOf<MilestoneStructureSnapshot>()
      .toExtend<ParsedMilestoneSnapshot>();
  });

  it("produces a valid domain action snapshot", () => {
    expectTypeOf<ParsedActionSnapshot>()
      .toExtend<ActionStructureSnapshot>();
  });

  it("preserves the complete action snapshot contract", () => {
    expectTypeOf<ActionStructureSnapshot>()
      .toExtend<ParsedActionSnapshot>();
  });

  it("preserves nullable action parent identifiers", () => {
    expectTypeOf<
      ParsedActionSnapshot["milestoneId"]
    >().toEqualTypeOf<string | null>();
  });

  it("preserves optional milestone allocation metadata", () => {
    expectTypeOf<
      ParsedStructuralRevision["milestoneAllocation"]
    >().toExtend<
      MilestoneAllocationSnapshot | undefined
    >();
  });

  it("accepts the declared milestone allocation contract", () => {
    expectTypeOf<
      MilestoneAllocationSnapshot | undefined
    >().toExtend<
      ParsedStructuralRevision["milestoneAllocation"]
    >();
  });

  it("remains compatible with the combined goal revision union", () => {
    expectTypeOf<ParsedStructuralRevision>()
      .toExtend<GoalRevision>();
  });

  it("preserves the structural version counter", () => {
    expectTypeOf<
      ParsedStructuralRevision["structuralVersion"]
    >().toEqualTypeOf<number>();
  });
});
