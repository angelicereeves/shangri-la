import {
  describe,
  expect,
  it,
} from "vitest";

import {
  projectGoalCalculatedProgress,
} from "./goalCalculatedProgress";

import type {
  StoredGoal,
} from "./goalAdapterUtilities";

function createGoal(
  measurement: unknown,
  state: unknown,
  status = "ready",
): StoredGoal {
  return {
    measurement,
    measurementProjection: {
      status,
      state,
      calculatedAt: "2026-12-28T12:00:00.000Z",
      latestEffectiveRecordId: "PRIVATE_RECORD_ID",
    },
  } as unknown as StoredGoal;
}

describe("Shared Goal calculated progress", () => {
  it.each([false, true])(
    "calculates completion progress for %s",
    (isComplete) => {
      const result = projectGoalCalculatedProgress(
        createGoal(
          { type: "completion" },
          { type: "completion", isComplete },
        ),
      );

      expect(result).toMatchObject({
        status: "available",
        displayPercentage: isComplete ? 100 : 0,
        targetReached: isComplete,
      });
    },
  );

  it("calculates numerical progress", () => {
    const result = projectGoalCalculatedProgress(
      createGoal(
        {
          type: "numerical",
          mode: "increase",
          unit: "kg",
          decimalPlaces: 2,
          baseline: 1000,
          target: 2500,
        },
        {
          type: "numerical",
          mode: "increase",
          currentValue: 1750,
        },
      ),
    );

    expect(result).toMatchObject({
      status: "available",
      rawPercentage: 50,
      displayPercentage: 50,
      targetReached: false,
      targetExceeded: false,
    });
  });

  it("calculates percentage progress", () => {
    const result = projectGoalCalculatedProgress(
      createGoal(
        {
          type: "percentage",
          startingPercentage: 0,
        },
        {
          type: "percentage",
          currentPercentage: 7500,
        },
      ),
    );

    expect(result).toMatchObject({
      status: "available",
      displayPercentage: 75,
      targetReached: false,
    });
  });

  it("calculates weighted milestone progress", () => {
    const result = projectGoalCalculatedProgress(
      createGoal(
        {
          type: "milestone",
          weightingMode: "custom",
        },
        {
          type: "milestone",
          applicableMilestoneCount: 5,
          completedMilestoneCount: 2,
          completedWeight: 4000,
        },
      ),
    );

    expect(result).toMatchObject({
      status: "available",
      displayPercentage: 40,
      targetReached: false,
    });
  });

  it("does not invent progress for empty milestones", () => {
    const result = projectGoalCalculatedProgress(
      createGoal(
        {
          type: "milestone",
          weightingMode: "equal",
        },
        {
          type: "milestone",
          applicableMilestoneCount: 0,
          completedMilestoneCount: 0,
          completedWeight: null,
        },
      ),
    );

    expect(result).toMatchObject({
      status: "unavailable",
      displayPercentage: null,
    });
  });

  it("requires historical evidence for maintain-range Goals", () => {
    const result = projectGoalCalculatedProgress(
      createGoal(
        {
          type: "numerical",
          mode: "maintain_range",
          unit: "hours",
          decimalPlaces: 1,
          minimum: 70,
          maximum: 90,
          assessmentFrequency: "daily",
        },
        {
          type: "numerical",
          mode: "maintain_range",
          latestObservation: 80,
          latestObservationDateKey: "2026-12-28",
        },
      ),
    );

    expect(result).toMatchObject({
      status: "unavailable",
      reason: "assessment_history_required",
      displayPercentage: null,
      targetReached: null,
    });
  });

  it.each([
    "pending",
    "recalculating",
    "interrupted",
    "integrity_error",
  ])("does not calculate stale %s projections", (status) => {
    const result = projectGoalCalculatedProgress(
      createGoal(
        { type: "percentage", startingPercentage: 0 },
        { type: "percentage", currentPercentage: 7500 },
        status,
      ),
    );

    expect(result).toMatchObject({
      status: "unavailable",
      reason: "projection_unavailable",
      displayPercentage: null,
    });
  });

  it("handles incompatible measurement state safely", () => {
    const result = projectGoalCalculatedProgress(
      createGoal(
        { type: "completion" },
        { type: "percentage", currentPercentage: 7500 },
      ),
    );

    expect(result).toMatchObject({
      status: "unavailable",
      reason: "calculation_unavailable",
    });
  });

  it("does not expose internal projection metadata", () => {
    const result = projectGoalCalculatedProgress(
      createGoal(
        { type: "completion" },
        { type: "completion", isComplete: true },
      ),
    );

    expect(JSON.stringify(result))
      .not.toContain("PRIVATE_RECORD_ID");
  });
});
