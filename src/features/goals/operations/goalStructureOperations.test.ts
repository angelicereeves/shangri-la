import { describe, expect, it } from "vitest";

import { createGoal } from "./goalCreation";
import { createGoalMilestone } from "./goalMilestoneCreation";
import { mutateGoalMilestone } from "./goalMilestoneMutation";

import {
  createGoalAction,
  mutateGoalAction,
} from "./goalActionOperations";

import {
  buildGoalStructureSnapshot,
} from "./goalStructureSnapshot";

import {
  updateGoalStructure,
} from "./goalStructureUpdate";

import {
  buildGoalChildHistory,
} from "./goalChildHistory";

import {
  createEqualMilestoneConfiguration,
  createHybridIncreaseConfiguration,
} from "../testing/measurementCompatibilityFixtures";

import {
  validateGoalTransitionStructuralSource,
} from "../calculation/goalTransitionStructuralSource";

import type {
  Goal,
  GoalMilestone,
  GoalAction,
} from "@/types/goals";

const timestamp = "2026-12-09T12:00:00.000Z";
const updatedAt = "2026-12-09T12:01:00.000Z";
const effectiveDateKey = "2026-12-09";

function success<T extends { status: string }>(
  result: T,
): Extract<T, { status: "success" }> {
  if (result.status !== "success") {
    throw new Error(JSON.stringify(result));
  }

  return result as Extract<T, { status: "success" }>;
}

function fixture(
  measurement: unknown =
    createEqualMilestoneConfiguration(),
) {
  return success(createGoal({
    input: {
      title: "Complete a personal project",
      measurement,
      startImmediately: true,
    },

    metadata: {
      userId: "user-1",
      goalId: "goal-1",
      operationId: "create-goal",

      configurationRevisionId: "configuration-1",
      measurementRevisionId: "measurement-1",
      planningRevisionId: "planning-1",
      structuralRevisionId: "structure-1",
      historyEventId: "event-1",

      timestamp,
      effectiveDateKey,
      order: 0,
    },
  }));
}

function createMilestone(
  goal: Goal,
  milestones: GoalMilestone[] = [],
  overrides: Record<string, unknown> = {},
) {
  return success(createGoalMilestone({
    goal,
    milestones,

    input: {
      goalId: goal.id,
      title: "First milestone",
      ...overrides,
    },

    metadata: {
      userId: goal.userId,
      goalId: goal.id,
      entityId: `milestone-${milestones.length + 1}`,
      timestamp: updatedAt,
      order: milestones.length,
    },
  })).milestone;
}

function createAction(
  goal: Goal,
  milestones: GoalMilestone[],
  actions: GoalAction[] = [],
  overrides: Record<string, unknown> = {},
) {
  return success(createGoalAction({
    goal,
    milestones,
    actions,

    input: {
      goalId: goal.id,
      title: "First action",
      ...overrides,
    },

    metadata: {
      userId: goal.userId,
      goalId: goal.id,
      entityId: `action-${actions.length + 1}`,
      timestamp: updatedAt,
      order: actions.length,
    },
  })).action;
}

function childMetadata(
  goal: Goal,
  child: GoalMilestone | GoalAction,
) {
  return {
    userId: goal.userId,
    goalId: goal.id,
    entityId: child.id,
    expectedVersion: child.version,
    timestamp: updatedAt,
    effectiveDateKey,
  };
}

function updateStructure(
  goal: Goal,
  previousMilestones: GoalMilestone[],
  milestones: GoalMilestone[],
  previousActions: GoalAction[] = [],
  actions: GoalAction[] = [],
) {
  return success(updateGoalStructure({
    goal,
    previousMilestones,
    milestones,
    previousActions,
    actions,

    metadata: {
      userId: goal.userId,
      goalId: goal.id,

      operationId: `operation-${goal.version + 1}`,
      expectedVersion: goal.version,

      structuralRevisionId:
        `structure-${goal.structuralVersion + 1}`,

      measurementRevisionId:
        `measurement-${goal.measurementRevision + 1}`,

      configurationRevisionId:
        `configuration-${goal.configurationRevision + 1}`,

      timestamp: updatedAt,
      effectiveDateKey,
    },
  }));
}

describe("Goal milestone and action operations", () => {
  it("creates a valid milestone", () => {
    const { goal } = fixture();
    const milestone = createMilestone(goal);

    expect(milestone.status).toBe("not_started");
    expect(milestone.version).toBe(1);
    expect(milestone.goalId).toBe(goal.id);
    expect(milestone.userId).toBe(goal.userId);
  });

  it("creates a goal-level action", () => {
    const { goal } = fixture();
    const action = createAction(goal, []);

    expect(action.status).toBe("pending");
    expect(action.milestoneId).toBeUndefined();
    expect(action.isRequired).toBe(true);
  });

  it("creates an action belonging to a milestone", () => {
    const { goal } = fixture();
    const milestone = createMilestone(goal);

    const action = createAction(
      goal,
      [milestone],
      [],
      { milestoneId: milestone.id },
    );

    expect(action.milestoneId).toBe(milestone.id);
  });

  it("edits a milestone without mutating its original document", () => {
    const { goal } = fixture();
    const milestone = createMilestone(goal);

    const result = success(mutateGoalMilestone({
      goal,
      milestones: [milestone],
      actions: [],

      input: {
        operation: "edit",
        changes: {
          title: "Updated milestone",
        },
      },

      metadata: childMetadata(goal, milestone),
    }));

    expect(result.changed).toBe(true);
    expect(result.milestone.title).toBe("Updated milestone");
    expect(result.milestone.version).toBe(2);
    expect(milestone.title).toBe("First milestone");
  });

  it("starts and completes an action", () => {
    const { goal } = fixture();
    const action = createAction(goal, []);

    const started = success(mutateGoalAction({
      goal,
      milestones: [],
      actions: [action],
      input: { operation: "start" },
      metadata: childMetadata(goal, action),
    })).action;

    expect(started.status).toBe("in_progress");

    const completed = success(mutateGoalAction({
      goal,
      milestones: [],
      actions: [started],
      input: { operation: "complete" },
      metadata: childMetadata(goal, started),
    })).action;

    expect(completed.status).toBe("completed");
    expect(completed.completionDateKey).toBe(effectiveDateKey);
  });

  it("rejects completion with unfinished required actions", () => {
    const { goal } = fixture();
    const milestone = createMilestone(goal);

    const action = createAction(
      goal,
      [milestone],
      [],
      { milestoneId: milestone.id },
    );

    const result = mutateGoalMilestone({
      goal,
      milestones: [milestone],
      actions: [action],
      input: { operation: "complete" },
      metadata: childMetadata(goal, milestone),
    });

    expect(result.status).toBe("error");
  });

  it("completes a milestone after its required action is completed", () => {
    const { goal } = fixture();
    const milestone = createMilestone(goal);

    const action = createAction(
      goal,
      [milestone],
      [],
      { milestoneId: milestone.id },
    );

    const completedAction = success(mutateGoalAction({
      goal,
      milestones: [milestone],
      actions: [action],
      input: { operation: "complete" },
      metadata: childMetadata(goal, action),
    })).action;

    const completed = success(mutateGoalMilestone({
      goal,
      milestones: [milestone],
      actions: [completedAction],
      input: { operation: "complete" },
      metadata: childMetadata(goal, milestone),
    })).milestone;

    expect(completed.status).toBe("completed");
    expect(completed.completionDateKey).toBe(effectiveDateKey);
  });

  it("rejects stale action versions", () => {
    const { goal } = fixture();
    const action = createAction(goal, []);

    const result = mutateGoalAction({
      goal,
      milestones: [],
      actions: [action],
      input: { operation: "complete" },

      metadata: {
        ...childMetadata(goal, action),
        expectedVersion: 2,
      },
    });

    expect(result.status).toBe("error");
  });

  it("rejects child mutations from another account", () => {
    const { goal } = fixture();
    const milestone = createMilestone(goal);

    const result = mutateGoalMilestone({
      goal,
      milestones: [milestone],
      actions: [],
      input: { operation: "start" },

      metadata: {
        ...childMetadata(goal, milestone),
        userId: "other-user",
      },
    });

    expect(result.status).toBe("error");
  });

  it("archives and restores a milestone", () => {
    const { goal } = fixture();
    const milestone = createMilestone(goal);

    const archived = success(mutateGoalMilestone({
      goal,
      milestones: [milestone],
      actions: [],
      input: { operation: "archive" },
      metadata: childMetadata(goal, milestone),
    })).milestone;

    expect(archived.archivedAt).toBe(updatedAt);

    const restored = success(mutateGoalMilestone({
      goal,
      milestones: [archived],
      actions: [],
      input: { operation: "restore" },
      metadata: childMetadata(goal, archived),
    })).milestone;

    expect(restored.archivedAt).toBeUndefined();
    expect(restored.status).toBe("not_started");
  });
});

describe("Goal structural integration", () => {
  it("derives an empty milestone allocation", () => {
    const { goal } = fixture();

    const snapshot = success(buildGoalStructureSnapshot({
      goal,
      milestones: [],
      actions: [],
    }));

    expect(snapshot.milestoneAllocation).toEqual({
      type: "equal",
      applicableMilestoneIds: [],
    });

    expect(snapshot.milestoneState?.applicableMilestoneCount)
      .toBe(0);
  });

  it("creates structural and measurement revisions when adding a milestone", () => {
    const { goal } = fixture();
    const milestone = createMilestone(goal);

    const result = updateStructure(
      goal,
      [],
      [milestone],
    );

    expect(result.structureChanged).toBe(true);
    expect(result.allocationChanged).toBe(true);

    expect(result.goal.version).toBe(2);
    expect(result.goal.structuralVersion).toBe(2);
    expect(result.goal.measurementRevision).toBe(2);
    expect(result.goal.configurationRevision).toBe(2);
    expect(result.goal.historyVersion).toBe(2);

    expect(result.structuralRevision?.type).toBe("structure");

    expect(result.measurementRevision?.transition).toEqual({
      type: "derived",
      structuralVersion: 2,
    });

    expect(result.configurationRevision?.structuralVersion)
      .toBe(2);

    expect(goal.version).toBe(1);
  });

  it("updates milestone completion without changing its allocation", () => {
    const { goal } = fixture();
    const milestone = createMilestone(goal);

    const added = updateStructure(
      goal,
      [],
      [milestone],
    );

    const completed = success(mutateGoalMilestone({
      goal: added.goal,
      milestones: [milestone],
      actions: [],
      input: { operation: "complete" },
      metadata: childMetadata(added.goal, milestone),
    })).milestone;

    const result = updateStructure(
      added.goal,
      [milestone],
      [completed],
    );

    expect(result.structureChanged).toBe(false);
    expect(result.allocationChanged).toBe(false);
    expect(result.measurementStateChanged).toBe(true);

    expect(result.structuralRevision).toBeNull();
    expect(result.measurementRevision).toBeNull();

    expect(result.goal.measurementRevision)
      .toBe(added.goal.measurementRevision);

    expect(result.goal.historyVersion)
      .toBe(added.goal.historyVersion + 1);

    const projection = result.goal.measurementProjection;

    expect(projection.status).toBe("ready");

    if (
      projection.status === "ready" &&
      projection.state.type === "milestone"
    ) {
      expect(projection.state.completedMilestoneCount).toBe(1);
    } else {
      throw new Error("Expected milestone projection.");
    }
  });

  it("adds actions without creating a measurement revision", () => {
    const { goal } = fixture();
    const action = createAction(goal, []);

    const result = updateStructure(
      goal,
      [],
      [],
      [],
      [action],
    );

    expect(result.structureChanged).toBe(true);
    expect(result.allocationChanged).toBe(false);
    expect(result.measurementRevision).toBeNull();

    expect(result.goal.measurementRevision)
      .toBe(goal.measurementRevision);

    expect(result.goal.structuralVersion)
      .toBe(goal.structuralVersion + 1);
  });

  it("excludes archived milestones from current allocation", () => {
    const { goal } = fixture();
    const milestone = createMilestone(goal);

    const added = updateStructure(goal, [], [milestone]);

    const archived = success(mutateGoalMilestone({
      goal: added.goal,
      milestones: [milestone],
      actions: [],
      input: { operation: "archive" },
      metadata: childMetadata(added.goal, milestone),
    })).milestone;

    const result = updateStructure(
      added.goal,
      [milestone],
      [archived],
    );

    expect(result.allocationChanged).toBe(true);

    expect(result.structuralRevision?.milestones).toEqual([
      {
        milestoneId: milestone.id,
        dependencyIds: [],
        isApplicable: false,
        isArchived: true,
      },
    ]);

    expect(result.structuralRevision?.milestoneAllocation)
      .toEqual({
        type: "equal",
        applicableMilestoneIds: [],
      });
  });

  it("preserves hybrid secondary progress when adding milestones", () => {
    const { goal } = fixture(
      createHybridIncreaseConfiguration(),
    );

    const projection = goal.measurementProjection;

    if (
      projection.status !== "ready" ||
      projection.state.type !== "hybrid" ||
      projection.state.secondaryComponent.type !== "numerical"
    ) {
      throw new Error("Expected numerical hybrid projection.");
    }

    const secondary = structuredClone(
      projection.state.secondaryComponent,
    );

    const milestone = createMilestone(goal);

    const result = updateStructure(goal, [], [milestone]);

    const updated = result.goal.measurementProjection;

    if (
      updated.status !== "ready" ||
      updated.state.type !== "hybrid"
    ) {
      throw new Error("Expected hybrid projection.");
    }

    expect(updated.state.secondaryComponent).toEqual(secondary);

    expect(updated.state.milestoneComponent.applicableMilestoneCount)
      .toBe(1);
  });

  it("generates a milestone creation event and derivation evidence", () => {
    const { goal } = fixture();
    const milestone = createMilestone(goal);

    const update = updateStructure(goal, [], [milestone]);

    const history = success(buildGoalChildHistory({
      entityType: "milestone",
      previousGoal: goal,
      previous: null,
      current: milestone,
      update,
      milestones: [milestone],
      actions: [],

      metadata: {
        operationId: "operation-2",
        historyEventId: "event-2",
        eventSequence: 2,
        timestamp: updatedAt,
        effectiveDateKey,
      },
    }));

    expect(history.historyEvent?.type).toBe("structure_changed");

    expect(history.derivationEvidence?.measurementRevision)
      .toBe(2);

    expect(history.derivationEvidence?.completionEvidence)
      .toEqual([
        {
          milestoneId: milestone.id,
          isComplete: false,
        },
      ]);
  });

  it("accepts newer current structural versions without weakening historical validation", () => {
    const created = fixture();

    const action = createAction(created.goal, []);

    const update = updateStructure(
      created.goal,
      [],
      [],
      [],
      [action],
    );

    const historical = validateGoalTransitionStructuralSource(
      created.measurementRevision,
      2,
      update.structuralRevision,
    );

    expect(historical.status).toBe("error");

    const current = validateGoalTransitionStructuralSource(
      created.measurementRevision,
      2,
      update.structuralRevision,
      "current",
    );

    expect(current.status).toBe("success");
  });

  it("rejects changed allocations even in current structural mode", () => {
    const created = fixture();

    const milestone = createMilestone(created.goal);

    const update = updateStructure(
      created.goal,
      [],
      [milestone],
    );

    const result = validateGoalTransitionStructuralSource(
      created.measurementRevision,
      2,
      update.structuralRevision,
      "current",
    );

    expect(result).toEqual({
      status: "error",
      errorCode: "structural_allocation_mismatch",
    });
  });
});
