import {
  describe,
  expect,
  it,
} from "vitest";

import {
  validateGoalStructuralIntegrity,
} from "./goalStructuralIntegrity";

import type {
  GoalStructuralAction,
  GoalStructuralMilestone,
  GoalStructuralSnapshot,
  GoalStructuralIntegrityResult,
} from "./goalStructuralIntegrity";

/* =========================================================
   Fixtures
   ========================================================= */

const context = {
  userId: "user-1",
  goalId: "goal-1",
};

const goal = {
  id: context.goalId,
  userId: context.userId,
};

function createMilestone(
  id: string,
  overrides: Partial<GoalStructuralMilestone> = {},
): GoalStructuralMilestone {
  return {
    id,

    userId: context.userId,

    goalId: context.goalId,

    dependencyIds: [],

    ...overrides,
  };
}

function createAction(
  id: string,
  overrides: Partial<GoalStructuralAction> = {},
): GoalStructuralAction {
  return {
    id,

    userId: context.userId,

    goalId: context.goalId,

    ...overrides,
  };
}

function createSnapshot(
  overrides: Partial<GoalStructuralSnapshot> = {},
): GoalStructuralSnapshot {
  return {
    goal: { ...goal },

    milestones: [],

    actions: [],

    ...overrides,
  };
}

function validate(
  overrides: Partial<GoalStructuralSnapshot> = {},
): GoalStructuralIntegrityResult {
  return validateGoalStructuralIntegrity(
    createSnapshot(overrides),
    context,
  );
}

function expectInvalid(
  result: GoalStructuralIntegrityResult,
): void {
  expect(result.valid).toBe(false);

  expect(result.topologicalOrder).toBeNull();

  expect(result.issues.length).toBeGreaterThan(0);
}

/* =========================================================
   Valid structures
   ========================================================= */

describe("Valid goal structures", () => {
  it("accepts an empty goal structure", () => {
    expect(validate()).toEqual({
      valid: true,
      issues: [],
      topologicalOrder: [],
    });
  });

  it("accepts independent milestones", () => {
    const result = validate({
      milestones: [
        createMilestone("a"),
        createMilestone("b"),
      ],
    });

    expect(result).toEqual({
      valid: true,
      issues: [],
      topologicalOrder: ["a", "b"],
    });
  });

  it("accepts goal-level actions", () => {
    const result = validate({
      actions: [
        createAction("action-1"),
        createAction("action-2"),
      ],
    });

    expect(result.valid).toBe(true);
  });

  it("accepts milestone-level actions", () => {
    const result = validate({
      milestones: [
        createMilestone("milestone-1"),
      ],

      actions: [
        createAction("action-1", {
          milestoneId: "milestone-1",
        }),
      ],
    });

    expect(result.valid).toBe(true);
  });

  it("accepts multiple actions under one milestone", () => {
    const result = validate({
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
    });

    expect(result.valid).toBe(true);
  });

  it("accepts actions distributed across milestones", () => {
    const result = validate({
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
    });

    expect(result.valid).toBe(true);
  });

  it("accepts mixed goal-level and milestone-level actions", () => {
    const result = validate({
      milestones: [
        createMilestone("milestone-1"),
      ],

      actions: [
        createAction("action-1"),

        createAction("action-2", {
          milestoneId: "milestone-1",
        }),
      ],
    });

    expect(result.valid).toBe(true);
  });

  it("preserves dependency-first milestone ordering", () => {
    const result = validate({
      milestones: [
        createMilestone("c", {
          dependencyIds: ["b"],
        }),

        createMilestone("b", {
          dependencyIds: ["a"],
        }),

        createMilestone("a"),
      ],
    });

    expect(result.topologicalOrder).toEqual([
      "a",
      "b",
      "c",
    ]);
  });
});

/* =========================================================
   Root goal identity
   ========================================================= */

describe("Root goal identity", () => {
  it("rejects a different root goal", () => {
    const result = validate({
      goal: {
        ...goal,
        id: "goal-2",
      },
    });

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "goal_identity_mismatch",
      entityId: "goal-2",
    });
  });

  it("rejects a root goal owned by another account", () => {
    const result = validate({
      goal: {
        ...goal,
        userId: "user-2",
      },
    });

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "goal_ownership_mismatch",
      entityId: context.goalId,
    });
  });

  it("rejects simultaneous root identity and ownership mismatches", () => {
    const result = validate({
      goal: {
        id: "goal-2",
        userId: "user-2",
      },
    });

    expectInvalid(result);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        {
          code: "goal_identity_mismatch",
          entityId: "goal-2",
        },
        {
          code: "goal_ownership_mismatch",
          entityId: "goal-2",
        },
      ]),
    );
  });

  it("does not trust a consistently foreign snapshot", () => {
    const result = validate({
      goal: {
        id: "goal-2",
        userId: "user-2",
      },

      milestones: [
        createMilestone("milestone-1", {
          goalId: "goal-2",
          userId: "user-2",
        }),
      ],

      actions: [
        createAction("action-1", {
          goalId: "goal-2",
          userId: "user-2",
          milestoneId: "milestone-1",
        }),
      ],
    });

    expectInvalid(result);
  });
});

/* =========================================================
   Action identity
   ========================================================= */

describe("Action identity integrity", () => {
  it("rejects duplicate action identifiers", () => {
    const result = validate({
      actions: [
        createAction("action-1"),
        createAction("action-1"),
      ],
    });

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "duplicate_action",
      entityId: "action-1",
    });
  });

  it("rejects duplicate actions across different parents", () => {
    const result = validate({
      milestones: [
        createMilestone("milestone-1"),
      ],

      actions: [
        createAction("action-1"),

        createAction("action-1", {
          milestoneId: "milestone-1",
        }),
      ],
    });

    expectInvalid(result);
  });

  it("treats action identifiers as case-sensitive", () => {
    const result = validate({
      actions: [
        createAction("Action"),
        createAction("action"),
      ],
    });

    expect(result.valid).toBe(true);
  });

  it("supports separate milestone and action identifier namespaces", () => {
    const result = validate({
      milestones: [
        createMilestone("entity-1"),
      ],

      actions: [
        createAction("entity-1", {
          milestoneId: "entity-1",
        }),
      ],
    });

    expect(result.valid).toBe(true);
  });
});

/* =========================================================
   Action ownership and goal isolation
   ========================================================= */

describe("Action ownership isolation", () => {
  it("rejects an action owned by another account", () => {
    const result = validate({
      actions: [
        createAction("action-1", {
          userId: "user-2",
        }),
      ],
    });

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "action_ownership_mismatch",
      entityId: "action-1",
    });
  });

  it("rejects an action belonging to another goal", () => {
    const result = validate({
      actions: [
        createAction("action-1", {
          goalId: "goal-2",
        }),
      ],
    });

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "action_goal_mismatch",
      entityId: "action-1",
    });
  });

  it("reports simultaneous action ownership and goal mismatches", () => {
    const result = validate({
      actions: [
        createAction("action-1", {
          userId: "user-2",
          goalId: "goal-2",
        }),
      ],
    });

    expectInvalid(result);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        {
          code: "action_ownership_mismatch",
          entityId: "action-1",
        },
        {
          code: "action_goal_mismatch",
          entityId: "action-1",
        },
      ]),
    );
  });
});

/* =========================================================
   Missing parent milestones
   ========================================================= */

describe("Missing action parents", () => {
  it("rejects a missing milestone parent", () => {
    const result = validate({
      actions: [
        createAction("action-1", {
          milestoneId: "missing",
        }),
      ],
    });

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "missing_parent_milestone",
      entityId: "action-1",
      parentId: "missing",
    });
  });

  it("does not treat another action as a milestone parent", () => {
    const result = validate({
      actions: [
        createAction("action-1"),

        createAction("action-2", {
          milestoneId: "action-1",
        }),
      ],
    });

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "missing_parent_milestone",
      entityId: "action-2",
      parentId: "action-1",
    });
  });

  it("rejects case-mismatched parent identifiers", () => {
    const result = validate({
      milestones: [
        createMilestone("Milestone"),
      ],

      actions: [
        createAction("action-1", {
          milestoneId: "milestone",
        }),
      ],
    });

    expectInvalid(result);
  });

  it("reports every missing action parent", () => {
    const result = validate({
      actions: [
        createAction("action-1", {
          milestoneId: "missing-1",
        }),

        createAction("action-2", {
          milestoneId: "missing-2",
        }),
      ],
    });

    expectInvalid(result);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        {
          code: "missing_parent_milestone",
          entityId: "action-1",
          parentId: "missing-1",
        },
        {
          code: "missing_parent_milestone",
          entityId: "action-2",
          parentId: "missing-2",
        },
      ]),
    );
  });
});

/* =========================================================
   Parent ownership consistency
   ========================================================= */

describe("Parent milestone ownership consistency", () => {
  it("rejects a foreign milestone parent", () => {
    const result = validate({
      milestones: [
        createMilestone("milestone-1", {
          userId: "user-2",
        }),
      ],

      actions: [
        createAction("action-1", {
          milestoneId: "milestone-1",
        }),
      ],
    });

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "parent_milestone_ownership_mismatch",
      entityId: "action-1",
      parentId: "milestone-1",
    });
  });

  it("rejects a foreign action attached to an owned milestone", () => {
    const result = validate({
      milestones: [
        createMilestone("milestone-1"),
      ],

      actions: [
        createAction("action-1", {
          userId: "user-2",
          milestoneId: "milestone-1",
        }),
      ],
    });

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "parent_milestone_ownership_mismatch",
      entityId: "action-1",
      parentId: "milestone-1",
    });
  });

  it("rejects matching foreign parent and action ownership", () => {
    const result = validate({
      milestones: [
        createMilestone("milestone-1", {
          userId: "user-2",
        }),
      ],

      actions: [
        createAction("action-1", {
          userId: "user-2",
          milestoneId: "milestone-1",
        }),
      ],
    });

    expectInvalid(result);
  });
});

/* =========================================================
   Parent goal consistency
   ========================================================= */

describe("Parent milestone goal consistency", () => {
  it("rejects a parent belonging to another goal", () => {
    const result = validate({
      milestones: [
        createMilestone("milestone-1", {
          goalId: "goal-2",
        }),
      ],

      actions: [
        createAction("action-1", {
          milestoneId: "milestone-1",
        }),
      ],
    });

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "parent_milestone_goal_mismatch",
      entityId: "action-1",
      parentId: "milestone-1",
    });
  });

  it("rejects a foreign-goal action attached to an owned milestone", () => {
    const result = validate({
      milestones: [
        createMilestone("milestone-1"),
      ],

      actions: [
        createAction("action-1", {
          goalId: "goal-2",
          milestoneId: "milestone-1",
        }),
      ],
    });

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "parent_milestone_goal_mismatch",
      entityId: "action-1",
      parentId: "milestone-1",
    });
  });
});

/* =========================================================
   Dependency graph integration
   ========================================================= */

describe("Structural dependency graph integration", () => {
  it("rejects duplicate milestone identifiers", () => {
    const result = validate({
      milestones: [
        createMilestone("a"),
        createMilestone("a"),
      ],
    });

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "invalid_dependency_graph",
      entityId: "a",

      dependencyIssue: {
        code: "duplicate_milestone",
        milestoneId: "a",
      },
    });
  });

  it("rejects missing milestone prerequisites", () => {
    const result = validate({
      milestones: [
        createMilestone("a", {
          dependencyIds: ["missing"],
        }),
      ],
    });

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "invalid_dependency_graph",
      entityId: "a",

      dependencyIssue: {
        code: "missing_dependency",
        milestoneId: "a",
        dependencyId: "missing",
      },
    });
  });

  it("rejects circular milestone dependencies", () => {
    const result = validate({
      milestones: [
        createMilestone("a", {
          dependencyIds: ["b"],
        }),

        createMilestone("b", {
          dependencyIds: ["a"],
        }),
      ],
    });

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "invalid_dependency_graph",
      entityId: "b",

      dependencyIssue: {
        code: "circular_dependency",
        milestoneId: "b",
        dependencyId: "a",
        cycle: ["a", "b", "a"],
      },
    });
  });

  it("rejects foreign milestone ownership", () => {
    const result = validate({
      milestones: [
        createMilestone("a", {
          userId: "user-2",
        }),
      ],
    });

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "invalid_dependency_graph",
      entityId: "a",

      dependencyIssue: {
        code: "ownership_mismatch",
        milestoneId: "a",
      },
    });
  });

  it("rejects milestones belonging to another goal", () => {
    const result = validate({
      milestones: [
        createMilestone("a", {
          goalId: "goal-2",
        }),
      ],
    });

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "invalid_dependency_graph",
      entityId: "a",

      dependencyIssue: {
        code: "goal_mismatch",
        milestoneId: "a",
      },
    });
  });
});

/* =========================================================
   Proposed structural changes
   ========================================================= */

describe("Proposed structural changes", () => {
  it("accepts moving a goal-level action into a milestone", () => {
    const snapshot = createSnapshot({
      milestones: [
        createMilestone("milestone-1"),
      ],

      actions: [
        createAction("action-1"),
      ],
    });

    const proposed = {
      ...snapshot,

      actions: snapshot.actions.map((action) => ({
        ...action,
        milestoneId: "milestone-1",
      })),
    };

    expect(
      validateGoalStructuralIntegrity(
        proposed,
        context,
      ).valid,
    ).toBe(true);
  });

  it("accepts moving an action between milestones", () => {
    const result = validate({
      milestones: [
        createMilestone("milestone-1"),
        createMilestone("milestone-2"),
      ],

      actions: [
        createAction("action-1", {
          milestoneId: "milestone-2",
        }),
      ],
    });

    expect(result.valid).toBe(true);
  });

  it("accepts moving an action back to its goal", () => {
    const result = validate({
      milestones: [
        createMilestone("milestone-1"),
      ],

      actions: [
        createAction("action-1"),
      ],
    });

    expect(result.valid).toBe(true);
  });

  it("rejects deleting a milestone with remaining actions", () => {
    const snapshot = createSnapshot({
      milestones: [
        createMilestone("milestone-1"),
      ],

      actions: [
        createAction("action-1", {
          milestoneId: "milestone-1",
        }),
      ],
    });

    expect(
      validateGoalStructuralIntegrity(
        snapshot,
        context,
      ).valid,
    ).toBe(true);

    const result =
      validateGoalStructuralIntegrity(
        {
          ...snapshot,
          milestones: [],
        },
        context,
      );

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "missing_parent_milestone",
      entityId: "action-1",
      parentId: "milestone-1",
    });
  });

  it("accepts a structurally resolved milestone removal", () => {
    const result = validate({
      milestones: [],

      actions: [
        createAction("action-1"),
      ],
    });

    expect(result.valid).toBe(true);
  });
});

/* =========================================================
   Multiple structural failures
   ========================================================= */

describe("Multiple structural failures", () => {
  it("reports independent failures together", () => {
    const result = validate({
      goal: {
        ...goal,
        userId: "user-2",
      },

      milestones: [
        createMilestone("a", {
          dependencyIds: ["missing"],
        }),
      ],

      actions: [
        createAction("action-1", {
          milestoneId: "missing-parent",
        }),

        createAction("action-2", {
          goalId: "goal-2",
        }),
      ],
    });

    expectInvalid(result);

    expect(
      result.issues.map((issue) => issue.code),
    ).toEqual(
      expect.arrayContaining([
        "goal_ownership_mismatch",
        "invalid_dependency_graph",
        "missing_parent_milestone",
        "action_goal_mismatch",
      ]),
    );
  });

  it("does not expose a partial topological order", () => {
    const result = validate({
      milestones: [
        createMilestone("a"),
        createMilestone("b"),
      ],

      actions: [
        createAction("action-1", {
          milestoneId: "missing",
        }),
      ],
    });

    expectInvalid(result);
  });
});

/* =========================================================
   Input immutability
   ========================================================= */

describe("Structural validation immutability", () => {
  it("does not mutate valid structures", () => {
    const snapshot = createSnapshot({
      milestones: [
        createMilestone("a"),
        createMilestone("b", {
          dependencyIds: ["a"],
        }),
      ],

      actions: [
        createAction("action-1", {
          milestoneId: "b",
        }),
      ],
    });

    const original = structuredClone(snapshot);

    validateGoalStructuralIntegrity(
      snapshot,
      context,
    );

    expect(snapshot).toEqual(original);
  });

  it("does not mutate invalid structures", () => {
    const snapshot = createSnapshot({
      actions: [
        createAction("action-1", {
          milestoneId: "missing",
        }),
      ],
    });

    const original = structuredClone(snapshot);

    validateGoalStructuralIntegrity(
      snapshot,
      context,
    );

    expect(snapshot).toEqual(original);
  });

  it("supports frozen structural snapshots", () => {
    const milestone = createMilestone("a");

    const action = createAction("action-1", {
      milestoneId: "a",
    });

    Object.freeze(milestone.dependencyIds);
    Object.freeze(milestone);
    Object.freeze(action);

    const snapshot = createSnapshot({
      milestones: Object.freeze([milestone]),
      actions: Object.freeze([action]),
    });

    Object.freeze(snapshot.goal);
    Object.freeze(snapshot);

    expect(
      validateGoalStructuralIntegrity(
        snapshot,
        context,
      ).valid,
    ).toBe(true);
  });
});

/* =========================================================
   Larger structures
   ========================================================= */

describe("Larger goal structures", () => {
  it("validates 100 milestones and 1000 actions", () => {
    const milestones = Array.from(
      { length: 100 },
      (_, index) =>
        createMilestone(`milestone-${index}`),
    );

    const actions = Array.from(
      { length: 1000 },
      (_, index) =>
        createAction(`action-${index}`, {
          milestoneId: `milestone-${index % 100}`,
        }),
    );

    const result = validate({
      milestones,
      actions,
    });

    expect(result.valid).toBe(true);

    expect(result.topologicalOrder).toHaveLength(100);
  });

  it("detects an invalid parent within a large structure", () => {
    const milestones = Array.from(
      { length: 100 },
      (_, index) =>
        createMilestone(`milestone-${index}`),
    );

    const actions = Array.from(
      { length: 1000 },
      (_, index) =>
        createAction(`action-${index}`, {
          milestoneId: `milestone-${index % 100}`,
        }),
    );

    actions.push(
      createAction("invalid-action", {
        milestoneId: "missing",
      }),
    );

    const result = validate({
      milestones,
      actions,
    });

    expectInvalid(result);

    expect(result.issues).toContainEqual({
      code: "missing_parent_milestone",
      entityId: "invalid-action",
      parentId: "missing",
    });
  });
});