import { describe, expect, it } from "vitest";

import {
  buildGoalChildCreateDraft,
  buildGoalChildEditDraft,
  createInitialGoalChildForm,
  getNextGoalChildOrder,
  moveGoalChild,
  validateGoalChildDraft,
} from "./goalChildForm";

import {
  createGoalChildTransitionDraft,
  createGoalChildReorderDraft,
} from "./goalChildPayload";

import {
  canAdvanceGoalChildVersion,
  getGoalChildTransitions,
} from "./goalChildEligibility";

import type {
  SharedGoalMilestone,
  SharedGoalAction,
} from "@/lib/validation/relationship/projections/goalChildren";

const milestone: SharedGoalMilestone = {
  id: "milestone-a",
  title: "First milestone",
  status: "not_started",
  order: 0,
  priority: "medium",
  weight: null,
  plannedStartDate: "2027-01-01",
  targetDate: "2027-01-31",
  completedAt: null,
  version: 2,
};

const action: SharedGoalAction = {
  id: "action-a",
  title: "First action",
  milestoneId: milestone.id,
  status: "pending",
  order: 1,
  priority: "high",
  isRequired: true,
  targetDate: "2027-01-15",
  estimatedDurationMinutes: 60,
  completedAt: null,
  version: 3,
};

describe("Goal child form initialization", () => {
  it("initializes a blank creation form", () => {
    expect(createInitialGoalChildForm()).toEqual({
      title: "",
      priority: "",
      targetDate: "",
      plannedStartDate: "",
      milestoneId: "",
      estimatedDurationMinutes: "",
      isRequired: true,
    });
  });

  it("initializes milestone fields", () => {
    expect(
      createInitialGoalChildForm(milestone),
    ).toMatchObject({
      title: milestone.title,
      priority: "medium",
      plannedStartDate: "2027-01-01",
      targetDate: "2027-01-31",
    });
  });

  it("initializes action fields", () => {
    expect(
      createInitialGoalChildForm(action),
    ).toMatchObject({
      title: action.title,
      milestoneId: milestone.id,
      estimatedDurationMinutes: "60",
      isRequired: true,
    });
  });
});

describe("Goal child creation", () => {
  it("creates a milestone with supported fields", () => {
    const draft = buildGoalChildCreateDraft(
      "milestone",
      {
        ...createInitialGoalChildForm(),
        title: "  New milestone  ",
        priority: "high",
        plannedStartDate: "2027-01-01",
        targetDate: "2027-01-31",
      },
      5,
      2,
    );

    expect(draft).toEqual({
      operation: "milestone.create",
      payload: {
        expectedGoalVersion: 5,
        order: 2,
        input: {
          title: "New milestone",
          priority: "high",
          plannedStartDate: "2027-01-01",
          targetDate: "2027-01-31",
        },
      },
    });
  });

  it("creates an action assigned to a milestone", () => {
    const draft = buildGoalChildCreateDraft(
      "action",
      {
        ...createInitialGoalChildForm(),
        title: "New action",
        milestoneId: milestone.id,
        estimatedDurationMinutes: "45",
        isRequired: false,
      },
      5,
      2,
    );

    expect(draft).toEqual({
      operation: "action.create",
      payload: {
        expectedGoalVersion: 5,
        order: 2,
        input: {
          title: "New action",
          milestoneId: milestone.id,
          estimatedDurationMinutes: 45,
          isRequired: false,
        },
      },
    });
  });

  it("omits unset optional fields", () => {
    const draft = buildGoalChildCreateDraft(
      "milestone",
      {
        ...createInitialGoalChildForm(),
        title: "New milestone",
      },
      5,
      0,
    );

    expect(draft.payload).toEqual({
      expectedGoalVersion: 5,
      order: 0,
      input: {
        title: "New milestone",
      },
    });
  });

  it.each(["", " ", "   "])(
    "rejects empty titles: %j",
    (title) => {
      expect(() =>
        buildGoalChildCreateDraft(
          "milestone",
          {
            ...createInitialGoalChildForm(),
            title,
          },
          5,
          0,
        ),
      ).toThrow();
    },
  );

  it.each(["0", "-1", "1.5", "abc", "525601"])(
    "rejects invalid action duration: %s",
    (estimatedDurationMinutes) => {
      expect(() =>
        buildGoalChildCreateDraft(
          "action",
          {
            ...createInitialGoalChildForm(),
            title: "Action",
            estimatedDurationMinutes,
          },
          5,
          0,
        ),
      ).toThrow();
    },
  );

  it("rejects invalid calendar dates", () => {
    expect(() =>
      buildGoalChildCreateDraft(
        "milestone",
        {
          ...createInitialGoalChildForm(),
          title: "Milestone",
          targetDate: "2027-02-30",
        },
        5,
        0,
      ),
    ).toThrow();
  });

  it("rejects invalid priorities", () => {
    expect(() =>
      buildGoalChildCreateDraft(
        "milestone",
        {
          ...createInitialGoalChildForm(),
          title: "Milestone",
          priority: "urgent",
        },
        5,
        0,
      ),
    ).toThrow();
  });
});

describe("Goal child editing", () => {
  it("submits only changed milestone fields", () => {
    expect(
      buildGoalChildEditDraft(
        "milestone",
        {
          ...createInitialGoalChildForm(milestone),
          title: "Updated milestone",
        },
        milestone,
        5,
      ),
    ).toEqual({
      operation: "milestone.edit",
      payload: {
        expectedGoalVersion: 5,
        entityId: milestone.id,
        expectedVersion: 2,
        updates: {
          title: "Updated milestone",
        },
      },
    });
  });

  it("clears optional milestone fields explicitly", () => {
    expect(
      buildGoalChildEditDraft(
        "milestone",
        {
          ...createInitialGoalChildForm(milestone),
          priority: "",
          targetDate: "",
          plannedStartDate: "",
        },
        milestone,
        5,
      ).payload,
    ).toMatchObject({
      updates: {
        priority: null,
        targetDate: null,
        plannedStartDate: null,
      },
    });
  });

  it("moves an action to the goal level", () => {
    expect(
      buildGoalChildEditDraft(
        "action",
        {
          ...createInitialGoalChildForm(action),
          milestoneId: "",
        },
        action,
        5,
      ).payload,
    ).toMatchObject({
      entityId: action.id,
      expectedVersion: 3,
      updates: {
        milestoneId: null,
      },
    });
  });

  it("updates action-specific fields", () => {
    expect(
      buildGoalChildEditDraft(
        "action",
        {
          ...createInitialGoalChildForm(action),
          estimatedDurationMinutes: "",
          isRequired: false,
        },
        action,
        5,
      ).payload,
    ).toMatchObject({
      updates: {
        estimatedDurationMinutes: null,
        isRequired: false,
      },
    });
  });

  it("rejects an incorrect child type", () => {
    expect(() =>
      buildGoalChildEditDraft(
        "action",
        createInitialGoalChildForm(milestone),
        milestone,
        5,
      ),
    ).toThrow();
  });

  it("returns a validation error for invalid drafts", () => {
    const result = validateGoalChildDraft(() =>
      buildGoalChildCreateDraft(
        "milestone",
        createInitialGoalChildForm(),
        5,
        0,
      ),
    );

    expect(result.valid).toBe(false);
    expect(result.draft).toBeNull();
    expect(result.error).toBeTruthy();
  });
});

describe("Goal child lifecycle transitions", () => {
  it.each([
    "start",
    "complete",
    "skip",
    "cancel",
    "reopen",
    "reinstate",
  ] as const)("builds a %s transition", (transition) => {
    expect(
      createGoalChildTransitionDraft("milestone", {
        expectedGoalVersion: 5,
        entityId: milestone.id,
        expectedVersion: 2,
        transition,
      }),
    ).toEqual({
      operation: "milestone.transition",
      payload: {
        expectedGoalVersion: 5,
        entityId: milestone.id,
        expectedVersion: 2,
        transition,
      },
    });
  });

  it("builds an action transition", () => {
    expect(
      createGoalChildTransitionDraft("action", {
        expectedGoalVersion: 5,
        entityId: action.id,
        expectedVersion: 3,
        transition: "complete",
      }).operation,
    ).toBe("action.transition");
  });

  it("supports initial milestone transitions", () => {
    expect(getGoalChildTransitions(milestone)).toEqual([
      "start",
      "complete",
      "skip",
      "cancel",
    ]);
  });

  it("supports initial action transitions", () => {
    expect(getGoalChildTransitions(action)).toEqual([
      "start",
      "complete",
      "skip",
      "cancel",
    ]);
  });

  it("supports in-progress transitions", () => {
    expect(
      getGoalChildTransitions({
        ...milestone,
        status: "in_progress",
      }),
    ).toEqual(["complete", "skip", "cancel"]);
  });

  it("allows reopening completed children", () => {
    expect(
      getGoalChildTransitions({
        ...action,
        status: "completed",
      }),
    ).toEqual(["reopen"]);
  });

  it.each(["skipped", "cancelled"] as const)(
    "allows reinstating %s children",
    (status) => {
      expect(
        getGoalChildTransitions({
          ...milestone,
          status,
        }),
      ).toEqual(["reinstate"]);
    },
  );
});

describe("Goal child ordering", () => {
  it("starts empty collections at zero", () => {
    expect(getNextGoalChildOrder([])).toBe(0);
  });

  it("appends after the highest existing order", () => {
    expect(
      getNextGoalChildOrder([
        milestone,
        { ...milestone, id: "other", order: 8 },
      ]),
    ).toBe(9);
  });

  it("rejects order overflow", () => {
    expect(() =>
      getNextGoalChildOrder([
        {
          ...milestone,
          order: Number.MAX_SAFE_INTEGER,
        },
      ]),
    ).toThrow();
  });

  it("moves children upward without mutating input", () => {
    const original = ["a", "b", "c"];

    expect(moveGoalChild(original, "b", "up"))
      .toEqual(["b", "a", "c"]);

    expect(original).toEqual(["a", "b", "c"]);
  });

  it("moves children downward", () => {
    expect(moveGoalChild(["a", "b", "c"], "b", "down"))
      .toEqual(["a", "c", "b"]);
  });

  it("preserves ordering at boundaries", () => {
    expect(moveGoalChild(["a", "b"], "a", "up"))
      .toEqual(["a", "b"]);

    expect(moveGoalChild(["a", "b"], "b", "down"))
      .toEqual(["a", "b"]);
  });

  it("preserves ordering for unknown IDs", () => {
    expect(moveGoalChild(["a", "b"], "c", "up"))
      .toEqual(["a", "b"]);
  });

  it.each(["milestone", "action"] as const)(
    "builds a complete %s reorder request",
    (kind) => {
      expect(
        createGoalChildReorderDraft(kind, {
          expectedGoalVersion: 5,
          orderedIds: ["b", "a"],
        }),
      ).toEqual({
        operation: `${kind}.reorder`,
        payload: {
          expectedGoalVersion: 5,
          orderedIds: ["b", "a"],
        },
      });
    },
  );

  it("rejects duplicate ordering identifiers", () => {
    expect(() =>
      createGoalChildReorderDraft("milestone", {
        expectedGoalVersion: 5,
        orderedIds: ["a", "a"],
      }),
    ).toThrow();
  });

  it("rejects oversized ordering requests", () => {
    expect(() =>
      createGoalChildReorderDraft("action", {
        expectedGoalVersion: 5,
        orderedIds: Array.from(
          { length: 101 },
          (_, index) => `action-${index}`,
        ),
      }),
    ).toThrow();
  });
});

describe("Goal child concurrency boundaries", () => {
  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER,
  ])("rejects non-advanceable version %s", (version) => {
    expect(canAdvanceGoalChildVersion(version)).toBe(false);
  });

  it.each([
    1,
    2,
    100,
    Number.MAX_SAFE_INTEGER - 1,
  ])("accepts advanceable version %s", (version) => {
    expect(canAdvanceGoalChildVersion(version)).toBe(true);
  });
});
