import {
  describe,
  expect,
  it,
} from "vitest";

import {
  evaluateMilestoneReadiness,
} from "./goalMilestoneReadiness";

import type {
  MilestoneReadinessInput,
  MilestoneReadinessGoal,
  MilestoneReadinessMilestone,
  MilestoneReadinessAction,
} from "./goalMilestoneReadiness";

/* =========================================================
   Fixtures
   ========================================================= */

const ARCHIVED_AT =
  "2026-12-07T12:00:00Z";

const context = {
  userId: "user-1",
  goalId: "goal-1",
};

const goal: MilestoneReadinessGoal = {
  id: context.goalId,

  userId: context.userId,

  status: "active",
};

function createMilestone(
  id: string,
  overrides:
    Partial<MilestoneReadinessMilestone> = {},
): MilestoneReadinessMilestone {
  return {
    id,

    userId: context.userId,

    goalId: context.goalId,

    status: "not_started",

    dependencyIds: [],

    ...overrides,
  };
}

function createAction(
  id: string,
  overrides:
    Partial<MilestoneReadinessAction> = {},
): MilestoneReadinessAction {
  return {
    id,

    userId: context.userId,

    goalId: context.goalId,

    milestoneId: "target",

    status: "pending",

    isRequired: true,

    ...overrides,
  };
}

function createInput(
  overrides:
    Partial<MilestoneReadinessInput> = {},
): MilestoneReadinessInput {
  return {
    goal: { ...goal },

    milestones: [
      createMilestone("target"),
    ],

    actions: [],

    milestoneId: "target",

    context,

    ...overrides,
  };
}

function evaluate(
  overrides:
    Partial<MilestoneReadinessInput> = {},
) {
  return evaluateMilestoneReadiness(
    createInput(overrides),
  );
}

/* =========================================================
   Basic readiness
   ========================================================= */

describe("Basic milestone completion readiness", () => {
  it("allows completion without prerequisites or actions", () => {
    const result = evaluate();

    expect(result.status).toBe("ready");

    expect(result.blockers).toEqual([]);

    expect(
      result.unsatisfiedPrerequisites,
    ).toEqual([]);

    expect(
      result.unfinishedRequiredActions,
    ).toEqual([]);
  });

  it.each([
    "not_started",
    "in_progress",
  ] as const)(
    "allows completion from %s",
    (status) => {
      const result = evaluate({
        milestones: [
          createMilestone("target", {
            status,
          }),
        ],
      });

      expect(result.status).toBe("ready");
    },
  );

  it("does not require fabricated prerequisites", () => {
    const result = evaluate();

    expect(result.prerequisiteIds).toEqual([]);

    expect(
      result.satisfiedPrerequisiteIds,
    ).toEqual([]);
  });

  it("does not require fabricated actions", () => {
    const result = evaluate();

    expect(result.requiredActionIds).toEqual([]);

    expect(
      result.completedRequiredActionIds,
    ).toEqual([]);
  });
});

/* =========================================================
   Parent goal lifecycle
   ========================================================= */

describe("Parent goal lifecycle restrictions", () => {
  it.each([
    {
      status: "not_started",
      blocker: "goal_activation_required",
    },
    {
      status: "paused",
      blocker: "goal_resume_required",
    },
    {
      status: "completed",
      blocker: "goal_reopen_required",
    },
    {
      status: "abandoned",
      blocker: "goal_reopen_required",
    },
  ] as const)(
    "blocks completion for a $status goal",
    ({ status, blocker }) => {
      const result = evaluate({
        goal: {
          ...goal,
          status,
        },
      });

      expect(result.status).toBe("blocked");

      expect(result.blockers).toContain(
        blocker,
      );
    },
  );

  it("blocks archived active goals", () => {
    const result = evaluate({
      goal: {
        ...goal,

        archivedAt: ARCHIVED_AT,
      },
    });

    expect(result.status).toBe("blocked");

    expect(result.blockers).toContain(
      "goal_archived",
    );
  });

  it("reports archival and lifecycle restrictions together", () => {
    const result = evaluate({
      goal: {
        ...goal,

        status: "paused",

        archivedAt: ARCHIVED_AT,
      },
    });

    expect(result.blockers).toEqual(
      expect.arrayContaining([
        "goal_archived",
        "goal_resume_required",
      ]),
    );
  });
});

/* =========================================================
   Milestone lifecycle
   ========================================================= */

describe("Milestone lifecycle restrictions", () => {
  it.each([
    {
      status: "completed",
      blocker: "milestone_already_completed",
    },
    {
      status: "skipped",
      blocker: "milestone_reinstatement_required",
    },
    {
      status: "cancelled",
      blocker: "milestone_reinstatement_required",
    },
  ] as const)(
    "blocks completion for a $status milestone",
    ({ status, blocker }) => {
      const result = evaluate({
        milestones: [
          createMilestone("target", {
            status,
          }),
        ],
      });

      expect(result.status).toBe("blocked");

      expect(result.blockers).toContain(
        blocker,
      );
    },
  );

  it("blocks archived milestones", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target", {
          archivedAt: ARCHIVED_AT,
        }),
      ],
    });

    expect(result.status).toBe("blocked");

    expect(result.blockers).toContain(
      "milestone_archived",
    );
  });

  it("reports a missing target milestone", () => {
    const result = evaluate({
      milestones: [],
    });

    expect(result.status).toBe("blocked");

    expect(result.blockers).toEqual([
      "milestone_not_found",
    ]);
  });
});

/* =========================================================
   Prerequisite satisfaction
   ========================================================= */

describe("Milestone prerequisite satisfaction", () => {
  it("accepts a completed prerequisite", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target", {
          dependencyIds: ["prerequisite"],
        }),

        createMilestone("prerequisite", {
          status: "completed",
        }),
      ],
    });

    expect(result.status).toBe("ready");

    expect(
      result.satisfiedPrerequisiteIds,
    ).toEqual(["prerequisite"]);
  });

  it.each([
    "not_started",
    "in_progress",
    "skipped",
    "cancelled",
  ] as const)(
    "requires an override for a %s prerequisite",
    (status) => {
      const result = evaluate({
        milestones: [
          createMilestone("target", {
            dependencyIds: ["prerequisite"],
          }),

          createMilestone("prerequisite", {
            status,
          }),
        ],
      });

      expect(result.status).toBe(
        "override_required",
      );

      expect(
        result.unsatisfiedPrerequisites,
      ).toEqual([
        {
          milestoneId: "prerequisite",

          reason: status,
        },
      ]);
    },
  );

  it("does not satisfy prerequisites with archived completed milestones", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target", {
          dependencyIds: ["prerequisite"],
        }),

        createMilestone("prerequisite", {
          status: "completed",

          archivedAt: ARCHIVED_AT,
        }),
      ],
    });

    expect(result.status).toBe(
      "override_required",
    );

    expect(
      result.unsatisfiedPrerequisites,
    ).toEqual([
      {
        milestoneId: "prerequisite",

        reason: "archived",
      },
    ]);
  });

  it("accepts multiple completed prerequisites", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target", {
          dependencyIds: ["b", "a"],
        }),

        createMilestone("a", {
          status: "completed",
        }),

        createMilestone("b", {
          status: "completed",
        }),
      ],
    });

    expect(result.status).toBe("ready");

    expect(
      result.satisfiedPrerequisiteIds,
    ).toEqual(["a", "b"]);
  });

  it("distinguishes satisfied and unsatisfied prerequisites", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target", {
          dependencyIds: ["c", "a", "b"],
        }),

        createMilestone("a", {
          status: "completed",
        }),

        createMilestone("b", {
          status: "in_progress",
        }),

        createMilestone("c", {
          status: "cancelled",
        }),
      ],
    });

    expect(result.status).toBe(
      "override_required",
    );

    expect(
      result.satisfiedPrerequisiteIds,
    ).toEqual(["a"]);

    expect(
      result.unsatisfiedPrerequisites,
    ).toEqual([
      {
        milestoneId: "b",

        reason: "in_progress",
      },
      {
        milestoneId: "c",

        reason: "cancelled",
      },
    ]);
  });

  it("does not require unrelated milestones to be completed", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target"),

        createMilestone("unrelated"),
      ],
    });

    expect(result.status).toBe("ready");
  });

  it("preserves completed prerequisites when their own prerequisites reopen", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target", {
          dependencyIds: ["b"],
        }),

        createMilestone("b", {
          status: "completed",

          dependencyIds: ["a"],
        }),

        createMilestone("a", {
          status: "in_progress",
        }),
      ],
    });

    expect(result.status).toBe("ready");

    expect(
      result.satisfiedPrerequisiteIds,
    ).toEqual(["b"]);
  });
});

/* =========================================================
   Required actions
   ========================================================= */

describe("Required action completion", () => {
  it("accepts completed required actions", () => {
    const result = evaluate({
      actions: [
        createAction("action-1", {
          status: "completed",
        }),
      ],
    });

    expect(result.status).toBe("ready");

    expect(result.requiredActionIds).toEqual([
      "action-1",
    ]);

    expect(
      result.completedRequiredActionIds,
    ).toEqual(["action-1"]);
  });

  it.each([
    "pending",
    "in_progress",
    "skipped",
  ] as const)(
    "requires an override for a %s required action",
    (status) => {
      const result = evaluate({
        actions: [
          createAction("action-1", {
            status,
          }),
        ],
      });

      expect(result.status).toBe(
        "override_required",
      );

      expect(
        result.unfinishedRequiredActions,
      ).toEqual([
        {
          actionId: "action-1",

          status,
        },
      ]);
    },
  );

  it("excludes cancelled required actions", () => {
    const result = evaluate({
      actions: [
        createAction("action-1", {
          status: "cancelled",
        }),
      ],
    });

    expect(result.status).toBe("ready");

    expect(result.requiredActionIds).toEqual([]);
  });

  it("excludes archived required actions", () => {
    const result = evaluate({
      actions: [
        createAction("action-1", {
          archivedAt: ARCHIVED_AT,
        }),
      ],
    });

    expect(result.status).toBe("ready");

    expect(result.requiredActionIds).toEqual([]);
  });

  it.each([
    "pending",
    "in_progress",
    "completed",
    "skipped",
    "cancelled",
  ] as const)(
    "does not block completion for a %s optional action",
    (status) => {
      const result = evaluate({
        actions: [
          createAction("action-1", {
            status,

            isRequired: false,
          }),
        ],
      });

      expect(result.status).toBe("ready");

      expect(result.requiredActionIds).toEqual([]);
    },
  );

  it("excludes goal-level actions", () => {
    const result = evaluate({
      actions: [
        createAction("action-1", {
          milestoneId: undefined,
        }),
      ],
    });

    expect(result.status).toBe("ready");

    expect(result.requiredActionIds).toEqual([]);
  });

  it("excludes actions belonging to other milestones", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target"),

        createMilestone("other"),
      ],

      actions: [
        createAction("action-1", {
          milestoneId: "other",
        }),
      ],
    });

    expect(result.status).toBe("ready");

    expect(result.requiredActionIds).toEqual([]);
  });

  it("distinguishes completed and unfinished required actions", () => {
    const result = evaluate({
      actions: [
        createAction("c", {
          status: "skipped",
        }),

        createAction("a", {
          status: "completed",
        }),

        createAction("b", {
          status: "pending",
        }),
      ],
    });

    expect(result.status).toBe(
      "override_required",
    );

    expect(result.requiredActionIds).toEqual([
      "a",
      "b",
      "c",
    ]);

    expect(
      result.completedRequiredActionIds,
    ).toEqual(["a"]);

    expect(
      result.unfinishedRequiredActions,
    ).toEqual([
      {
        actionId: "b",

        status: "pending",
      },
      {
        actionId: "c",

        status: "skipped",
      },
    ]);
  });
});

/* =========================================================
   Success criteria
   ========================================================= */

describe("Success criteria confirmation", () => {
  it("does not require confirmation when criteria are absent", () => {
    const result = evaluate();

    expect(result.status).toBe("ready");

    expect(
      result.successCriteriaRequired,
    ).toBe(false);
  });

  it.each([
    undefined,
    false,
  ])(
    "requires explicit confirmation when criteria exist",
    (successCriteriaConfirmed) => {
      const result = evaluate({
        milestones: [
          createMilestone("target", {
            successCriteria:
              "Complete all five lessons.",
          }),
        ],

        successCriteriaConfirmed,
      });

      expect(result.status).toBe("blocked");

      expect(result.blockers).toContain(
        "success_criteria_confirmation_required",
      );

      expect(
        result.successCriteriaRequired,
      ).toBe(true);
    },
  );

  it("accepts explicitly confirmed criteria", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target", {
          successCriteria:
            "Complete all five lessons.",
        }),
      ],

      successCriteriaConfirmed: true,
    });

    expect(result.status).toBe("ready");

    expect(
      result.successCriteriaConfirmed,
    ).toBe(true);
  });

  it("does not let criteria confirmation bypass unfinished actions", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target", {
          successCriteria:
            "Complete all five lessons.",
        }),
      ],

      actions: [
        createAction("action-1"),
      ],

      successCriteriaConfirmed: true,
    });

    expect(result.status).toBe(
      "override_required",
    );
  });
});

/* =========================================================
   Structural integrity restrictions
   ========================================================= */

describe("Non-overridable structural restrictions", () => {
  it("blocks missing prerequisites", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target", {
          dependencyIds: ["missing"],
        }),
      ],
    });

    expect(result.status).toBe("blocked");

    expect(result.blockers).toContain(
      "invalid_structure",
    );

    expect(
      result.structuralIssues,
    ).toHaveLength(1);
  });

  it("blocks circular prerequisites", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target", {
          dependencyIds: ["other"],
        }),

        createMilestone("other", {
          dependencyIds: ["target"],
        }),
      ],
    });

    expect(result.status).toBe("blocked");

    expect(result.blockers).toContain(
      "invalid_structure",
    );
  });

  it("blocks foreign goal ownership", () => {
    const result = evaluate({
      goal: {
        ...goal,

        userId: "another-user",
      },
    });

    expect(result.status).toBe("blocked");

    expect(result.blockers).toContain(
      "invalid_structure",
    );
  });

  it("blocks foreign milestone ownership", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target", {
          userId: "another-user",
        }),
      ],
    });

    expect(result.status).toBe("blocked");
  });

  it("blocks foreign prerequisite ownership", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target", {
          dependencyIds: ["foreign"],
        }),

        createMilestone("foreign", {
          userId: "another-user",

          status: "completed",
        }),
      ],
    });

    expect(result.status).toBe("blocked");
  });

  it("blocks foreign action ownership", () => {
    const result = evaluate({
      actions: [
        createAction("action-1", {
          userId: "another-user",
        }),
      ],
    });

    expect(result.status).toBe("blocked");
  });

  it("blocks actions with missing parents", () => {
    const result = evaluate({
      actions: [
        createAction("action-1", {
          milestoneId: "missing",
        }),
      ],
    });

    expect(result.status).toBe("blocked");
  });

  it("blocks duplicate action identifiers", () => {
    const result = evaluate({
      actions: [
        createAction("action-1"),

        createAction("action-1"),
      ],
    });

    expect(result.status).toBe("blocked");
  });

  it("blocks duplicate milestone identifiers", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target"),

        createMilestone("target"),
      ],
    });

    expect(result.status).toBe("blocked");
  });

  it("does not evaluate completion requirements for invalid structures", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target", {
          dependencyIds: ["missing"],
        }),
      ],

      actions: [
        createAction("action-1"),
      ],
    });

    expect(result.status).toBe("blocked");

    expect(result.requiredActionIds).toEqual([]);

    expect(result.prerequisiteIds).toEqual([]);
  });
});

/* =========================================================
   Combined readiness conditions
   ========================================================= */

describe("Combined completion readiness", () => {
  it("reports unfinished actions and prerequisites together", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target", {
          dependencyIds: ["prerequisite"],
        }),

        createMilestone("prerequisite"),
      ],

      actions: [
        createAction("action-1"),
      ],
    });

    expect(result.status).toBe(
      "override_required",
    );

    expect(
      result.unsatisfiedPrerequisites,
    ).toHaveLength(1);

    expect(
      result.unfinishedRequiredActions,
    ).toHaveLength(1);
  });

  it("prioritizes lifecycle blockers over overridable requirements", () => {
    const result = evaluate({
      goal: {
        ...goal,

        status: "paused",
      },

      actions: [
        createAction("action-1"),
      ],
    });

    expect(result.status).toBe("blocked");

    expect(result.blockers).toContain(
      "goal_resume_required",
    );

    expect(
      result.unfinishedRequiredActions,
    ).toHaveLength(1);
  });

  it("prioritizes success criteria confirmation over overrides", () => {
    const result = evaluate({
      milestones: [
        createMilestone("target", {
          successCriteria: "Finish the course.",
        }),
      ],

      actions: [
        createAction("action-1"),
      ],
    });

    expect(result.status).toBe("blocked");

    expect(result.blockers).toContain(
      "success_criteria_confirmation_required",
    );
  });

  it("reports multiple lifecycle restrictions", () => {
    const result = evaluate({
      goal: {
        ...goal,

        status: "paused",

        archivedAt: ARCHIVED_AT,
      },

      milestones: [
        createMilestone("target", {
          status: "cancelled",

          archivedAt: ARCHIVED_AT,
        }),
      ],
    });

    expect(result.status).toBe("blocked");

    expect(result.blockers).toEqual(
      expect.arrayContaining([
        "goal_archived",
        "goal_resume_required",
        "milestone_archived",
        "milestone_reinstatement_required",
      ]),
    );
  });

  it("becomes ready after prerequisites and actions are completed", () => {
    const input = createInput({
      milestones: [
        createMilestone("target", {
          dependencyIds: ["prerequisite"],
        }),

        createMilestone("prerequisite"),
      ],

      actions: [
        createAction("action-1"),
      ],
    });

    expect(
      evaluateMilestoneReadiness(input).status,
    ).toBe("override_required");

    const updatedInput: MilestoneReadinessInput = {
      ...input,

      milestones: input.milestones.map(
        (milestone) =>
          milestone.id === "prerequisite"
            ? {
                ...milestone,
                status: "completed",
              }
            : milestone,
      ),

      actions: input.actions.map(
        (action) => ({
          ...action,
          status: "completed",
        }),
      ),
    };

    expect(
      evaluateMilestoneReadiness(
        updatedInput,
      ).status,
    ).toBe("ready");
  });
});

/* =========================================================
   Determinism and immutability
   ========================================================= */

describe("Readiness determinism and immutability", () => {
  it("does not mutate supplied entities", () => {
    const input = createInput({
      milestones: [
        createMilestone("target", {
          dependencyIds: ["b", "a"],
        }),

        createMilestone("a"),

        createMilestone("b"),
      ],

      actions: [
        createAction("b"),

        createAction("a"),
      ],
    });

    const original = structuredClone(input);

    evaluateMilestoneReadiness(input);

    expect(input).toEqual(original);
  });

  it("produces deterministic valid-structure results", () => {
    const input = createInput({
      milestones: [
        createMilestone("target", {
          dependencyIds: ["b", "a"],
        }),

        createMilestone("a"),

        createMilestone("b"),
      ],

      actions: [
        createAction("b"),

        createAction("a"),
      ],
    });

    const reversed = {
      ...input,

      milestones: [...input.milestones]
        .reverse()
        .map((milestone) => ({
          ...milestone,

          dependencyIds: [
            ...milestone.dependencyIds,
          ].reverse(),
        })),

      actions: [...input.actions].reverse(),
    };

    expect(
      evaluateMilestoneReadiness(input),
    ).toEqual(
      evaluateMilestoneReadiness(reversed),
    );
  });

  it("returns independent result collections", () => {
    const first = evaluate();

    first.requiredActionIds.push(
      "unexpected",
    );

    const second = evaluate();

    expect(second.requiredActionIds).toEqual([]);
  });
});

/* =========================================================
   Larger readiness evaluations
   ========================================================= */

describe("Larger readiness evaluations", () => {
  it("evaluates 50 completed prerequisites", () => {
    const prerequisites = Array.from(
      { length: 50 },
      (_, index) =>
        createMilestone(
          `prerequisite-${index}`,
          {
            status: "completed",
          },
        ),
    );

    const result = evaluate({
      milestones: [
        createMilestone("target", {
          dependencyIds: prerequisites.map(
            (milestone) => milestone.id,
          ),
        }),

        ...prerequisites,
      ],
    });

    expect(result.status).toBe("ready");

    expect(
      result.satisfiedPrerequisiteIds,
    ).toHaveLength(50);
  });

  it("evaluates 1000 required actions", () => {
    const actions = Array.from(
      { length: 1000 },
      (_, index) =>
        createAction(
          `action-${index}`,
          {
            status:
              index % 2 === 0
                ? "completed"
                : "pending",
          },
        ),
    );

    const result = evaluate({
      actions,
    });

    expect(result.status).toBe(
      "override_required",
    );

    expect(result.requiredActionIds)
      .toHaveLength(1000);

    expect(result.completedRequiredActionIds)
      .toHaveLength(500);

    expect(result.unfinishedRequiredActions)
      .toHaveLength(500);
  });
});