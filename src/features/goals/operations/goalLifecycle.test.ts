import { describe, expect, it } from "vitest";

import { createGoal } from "./goalCreation";
import { editGoal } from "./goalEditing";
import { changeGoalLifecycle } from "./goalLifecycle";
import { changeGoalArchival } from "./goalArchival";

import {
  createIncreaseConfiguration,
} from "../testing/measurementCompatibilityFixtures";

function createFixture(
  overrides: Record<string, unknown> = {},
) {
  const result = createGoal({
    input: {
      title: "Personal development",
      ...overrides,
    },

    metadata: {
      userId: "user-1",
      goalId: "goal-1",
      operationId: "creation-operation",

      configurationRevisionId: "configuration-1",
      measurementRevisionId: "measurement-1",
      planningRevisionId: "planning-1",
      structuralRevisionId: "structure-1",
      historyEventId: "event-1",

      timestamp: "2026-12-09T12:00:00Z",
      effectiveDateKey: "2026-12-09",
      order: 0,
    },
  });

  if (result.status !== "success") {
    throw new Error(result.errorCode);
  }

  return result.goal;
}

type Goal = ReturnType<typeof createFixture>;

function metadataFor(
  goal: Goal,
  overrides: Record<string, unknown> = {},
) {
  const timestamp = new Date(
    Date.parse(goal.updatedAt) + 60_000,
  ).toISOString();

  return {
    userId: goal.userId,
    goalId: goal.id,

    operationId: `operation-${goal.version + 1}`,
    historyEventId: `event-${goal.version + 1}`,

    expectedVersion: goal.version,
    eventSequence: goal.version + 1,

    timestamp,
    effectiveDateKey: timestamp.slice(0, 10),

    ...overrides,
  };
}

function transition(
  goal: Goal,
  operation: string,
  overrides: Record<string, unknown> = {},
) {
  const result = changeGoalLifecycle({
    goal,
    input: {
      operation,
      ...overrides,
    },
    metadata: metadataFor(goal),
  });

  if (result.status !== "success") {
    throw new Error(result.errorCode);
  }

  return result;
}

function archival(
  goal: Goal,
  operation: "archive" | "restore",
) {
  const result = changeGoalArchival({
    goal,
    input: { operation },
    metadata: metadataFor(goal),
  });

  if (result.status !== "success") {
    throw new Error(result.errorCode);
  }

  return result;
}

describe("Goal lifecycle", () => {
  it("starts a goal and establishes first activation", () => {
    const goal = createFixture();
    const result = transition(goal, "start");

    expect(result.goal.status).toBe("active");

    expect(result.goal.lifecycleDates).toMatchObject({
      firstActivatedAt: result.goal.updatedAt,
      firstActivationDateKey: "2026-12-09",
      activeSince: result.goal.updatedAt,
      statusChangedAt: result.goal.updatedAt,
    });

    expect(result.goal.version).toBe(2);
    expect(result.goal.historyVersion).toBe(2);

    expect(result.historyEvent).toMatchObject({
      type: "goal_status_changed",
      previousStatus: "not_started",
      resultingStatus: "active",
    });
  });

  it("pauses and resumes while preserving first activation", () => {
    const active = transition(
      createFixture(),
      "start",
    ).goal;

    const paused = transition(active, "pause", {
      intendedResumeDate: "2026-12-15",
    }).goal;

    expect(paused.status).toBe("paused");

    expect(paused.lifecycleDates.activeSince)
      .toBeUndefined();

    expect(paused.lifecycleDates.pausedSince)
      .toBe(paused.updatedAt);

    expect(paused.lifecycleDates.intendedResumeDate)
      .toBe("2026-12-15");

    const resumed = transition(paused, "resume").goal;

    expect(resumed.status).toBe("active");

    expect(resumed.lifecycleDates.firstActivatedAt)
      .toBe(active.lifecycleDates.firstActivatedAt);

    expect(resumed.lifecycleDates.activeSince)
      .toBe(resumed.updatedAt);

    expect(resumed.lifecycleDates.pausedSince)
      .toBeUndefined();

    expect(resumed.lifecycleDates.intendedResumeDate)
      .toBeUndefined();
  });

  it("completes a binary goal and records achievement", () => {
    const goal = createFixture({
      startImmediately: true,
      planning: {
        type: "open_ended",
        linearPacingEnabled: false,
        targetDate: "2026-12-31",
      },
    });

    const result = transition(goal, "complete");

    expect(result.goal.status).toBe("completed");

    expect(result.goal.lifecycleDates.completedAt)
      .toBe(result.goal.updatedAt);

    expect(result.goal.lifecycleDates.activeSince)
      .toBeUndefined();

    expect(result.goal.measurementProjection)
      .toMatchObject({
        status: "ready",
        historyVersion: 2,
        state: {
          type: "completion",
          isComplete: true,
        },
      });

    expect(result.historyEvent).toMatchObject({
      type: "goal_completed",
      category: "achievement",
      previousStatus: "active",
      targetDateKey: "2026-12-31",
      completionOverrideUsed: false,
    });
  });

  it("allows completion without first starting", () => {
    const result = transition(
      createFixture(),
      "complete",
    );

    expect(result.goal.status).toBe("completed");

    expect(result.goal.lifecycleDates.firstActivatedAt)
      .toBeUndefined();
  });

  it("reopens a completed goal and reverses binary completion", () => {
    const completed = transition(
      createFixture({ startImmediately: true }),
      "complete",
    ).goal;

    const result = transition(completed, "reopen");

    expect(result.goal.status).toBe("active");

    expect(result.goal.lifecycleDates.completedAt)
      .toBeUndefined();

    expect(result.goal.lifecycleDates.completionDateKey)
      .toBeUndefined();

    expect(result.goal.measurementProjection)
      .toMatchObject({
        status: "ready",
        state: {
          type: "completion",
          isComplete: false,
        },
      });

    expect(result.historyEvent).toMatchObject({
      type: "goal_reopened",
      category: "achievement_reversal",
      previousStatus: "completed",
    });
  });

  it("abandons and reinstates a goal", () => {
    const active = createFixture({
      startImmediately: true,
    });

    const abandoned = transition(
      active,
      "abandon",
    ).goal;

    expect(abandoned.status).toBe("abandoned");

    expect(abandoned.lifecycleDates.abandonedAt)
      .toBe(abandoned.updatedAt);

    const result = transition(
      abandoned,
      "reinstate",
    );

    expect(result.goal.status).toBe("active");

    expect(result.goal.lifecycleDates.abandonedAt)
      .toBeUndefined();

    expect(result.goal.lifecycleDates.firstActivatedAt)
      .toBe(active.lifecycleDates.firstActivatedAt);

    expect(result.historyEvent).toMatchObject({
      type: "goal_reopened",
      category: "lifecycle",
      previousStatus: "abandoned",
    });
  });

  it("rejects completion when a numerical target is unmet", () => {
    const goal = createFixture({
      measurement: createIncreaseConfiguration(),
      startImmediately: true,
    });

    expect(
      changeGoalLifecycle({
        goal,
        input: { operation: "complete" },
        metadata: metadataFor(goal),
      }),
    ).toEqual({
      status: "error",
      errorCode: "completion_requirements_not_met",
    });
  });

  it("supports an explicit completion override without altering progress", () => {
    const goal = createFixture({
      measurement: createIncreaseConfiguration(),
      startImmediately: true,
    });

    const result = transition(goal, "complete", {
      completionOverride: true,
    });

    expect(result.goal.status).toBe("completed");

    if (
      goal.measurementProjection.status !== "ready" ||
      result.goal.measurementProjection.status !== "ready"
    ) {
      throw new Error("Expected ready projections.");
    }

    expect(result.goal.measurementProjection.state)
      .toEqual(goal.measurementProjection.state);

    expect(result.historyEvent).toMatchObject({
      type: "goal_completed",
      completionOverrideUsed: true,
    });
  });

  it("allows natural completion when a numerical target is reached", () => {
    const goal = createFixture({
      measurement: createIncreaseConfiguration(),
      startImmediately: true,
    });

    if (
      goal.measurementProjection.status !== "ready" ||
      goal.measurementProjection.state.type !== "numerical" ||
      goal.measurementProjection.state.mode !== "increase"
    ) {
      throw new Error("Unexpected measurement fixture.");
    }

    // The increase fixture has a target of 100.
    goal.measurementProjection.state.currentValue = 100;

    const result = transition(goal, "complete");

    expect(result.goal.status).toBe("completed");

    expect(result.historyEvent).toMatchObject({
      type: "goal_completed",
      completionOverrideUsed: false,
    });
  });

  it.each([
    "pause",
    "resume",
    "reopen",
    "reinstate",
  ])("rejects invalid initial transition: %s", (operation) => {
    const goal = createFixture();

    expect(
      changeGoalLifecycle({
        goal,
        input: { operation },
        metadata: metadataFor(goal),
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_transition",
    });
  });

  it.each([
    [{ expectedVersion: 99 }, "version_conflict"],
    [{ userId: "other-user" }, "ownership_mismatch"],
    [{ goalId: "other-goal" }, "goal_identity_mismatch"],
    [
      { timestamp: "2026-12-08T12:00:00Z" },
      "timestamp_conflict",
    ],
  ])("rejects conflicting metadata %#", (overrides, errorCode) => {
    const goal = createFixture();

    expect(
      changeGoalLifecycle({
        goal,
        input: { operation: "start" },
        metadata: metadataFor(goal, overrides),
      }),
    ).toEqual({
      status: "error",
      errorCode,
    });
  });

  it("rejects a resume date preceding the pause date", () => {
    const goal = createFixture({
      startImmediately: true,
    });

    expect(
      changeGoalLifecycle({
        goal,
        input: {
          operation: "pause",
          intendedResumeDate: "2026-12-08",
        },
        metadata: metadataFor(goal),
      }),
    ).toEqual({
      status: "error",
      errorCode: "invalid_updated_goal",
    });
  });

  it("does not mutate the original goal", () => {
    const goal = createFixture();
    const snapshot = structuredClone(goal);

    Object.freeze(goal.lifecycleDates);
    Object.freeze(goal.measurementProjection);
    Object.freeze(goal);

    transition(goal, "start");

    expect(goal).toEqual(snapshot);
  });
});

describe("Goal archival", () => {
  it("archives without changing lifecycle or measurement history", () => {
    const goal = createFixture({
      startImmediately: true,
    });

    const result = archival(goal, "archive");

    expect(result.goal.archivedAt)
      .toBe(result.goal.updatedAt);

    expect(result.goal.version).toBe(2);
    expect(result.goal.status).toBe(goal.status);

    expect(result.goal.lifecycleDates)
      .toEqual(goal.lifecycleDates);

    expect(result.goal.historyVersion)
      .toBe(goal.historyVersion);

    expect(result.goal.measurementProjection)
      .toEqual(goal.measurementProjection);

    expect(result.historyEvent).toMatchObject({
      type: "goal_archived",
      category: "archival",
      preservedStatus: "active",
    });
  });

  it("restores an archived goal without resetting progress", () => {
    const completed = transition(
      createFixture(),
      "complete",
    ).goal;

    const archived = archival(
      completed,
      "archive",
    ).goal;

    const result = archival(archived, "restore");

    expect(result.goal.archivedAt).toBeUndefined();
    expect(result.goal.status).toBe("completed");

    expect(result.goal.measurementProjection)
      .toEqual(completed.measurementProjection);

    expect(result.historyEvent).toMatchObject({
      type: "goal_restored",
      restoredStatus: "completed",
    });
  });

  it("rejects duplicate archival", () => {
    const goal = archival(
      createFixture(),
      "archive",
    ).goal;

    expect(
      changeGoalArchival({
        goal,
        input: { operation: "archive" },
        metadata: metadataFor(goal),
      }),
    ).toEqual({
      status: "error",
      errorCode: "already_archived",
    });
  });

  it("rejects restoration of a non-archived goal", () => {
    const goal = createFixture();

    expect(
      changeGoalArchival({
        goal,
        input: { operation: "restore" },
        metadata: metadataFor(goal),
      }),
    ).toEqual({
      status: "error",
      errorCode: "not_archived",
    });
  });

  it("rejects stale archival requests", () => {
    const goal = createFixture();

    expect(
      changeGoalArchival({
        goal,
        input: { operation: "archive" },
        metadata: metadataFor(goal, {
          expectedVersion: 99,
        }),
      }),
    ).toEqual({
      status: "error",
      errorCode: "version_conflict",
    });
  });

  it("prevents lifecycle changes while archived", () => {
    const goal = archival(
      createFixture(),
      "archive",
    ).goal;

    expect(
      changeGoalLifecycle({
        goal,
        input: { operation: "start" },
        metadata: metadataFor(goal),
      }),
    ).toEqual({
      status: "error",
      errorCode: "goal_archived",
    });
  });

  it("prevents ordinary editing while archived", () => {
    const goal = archival(
      createFixture(),
      "archive",
    ).goal;

    expect(
      editGoal({
        goal,
        input: { title: "Updated title" },

        metadata: {
          userId: goal.userId,
          goalId: goal.id,

          operationId: "editing-operation",
          configurationRevisionId: "configuration-2",

          expectedVersion: goal.version,

          timestamp: goal.updatedAt,
          effectiveDateKey: "2026-12-09",
        },
      }),
    ).toEqual({
      status: "error",
      errorCode: "goal_archived",
    });
  });

  it("allows lifecycle changes after restoration", () => {
    const archived = archival(
      createFixture(),
      "archive",
    ).goal;

    const restored = archival(
      archived,
      "restore",
    ).goal;

    expect(
      transition(restored, "start").goal.status,
    ).toBe("active");
  });
});
