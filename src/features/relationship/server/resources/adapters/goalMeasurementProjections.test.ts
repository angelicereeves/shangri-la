import {
  describe,
  expect,
  it,
} from "vitest";

import {
  projectGoalMeasurement,
  projectGoalMeasurementState,
  projectGoalProgress,
} from "./goalMeasurementProjections";

import {
  projectGoalPlanning,
} from "./goalPlanningProjections";

import type {
  StoredGoal,
} from "./goalAdapterUtilities";

describe("Goal measurement sharing projections", () => {
  it("projects binary completion", () => {
    expect(
      projectGoalMeasurement({
        type: "completion",
      }),
    ).toEqual({
      type: "completion",
    });

    expect(
      projectGoalMeasurementState({
        type: "completion",
        isComplete: true,
      }),
    ).toEqual({
      type: "completion",
      isComplete: true,
    });
  });

  it.each(["increase", "decrease"] as const)(
    "preserves scaled numerical values for %s",
    (mode) => {
      const measurement = {
        type: "numerical",
        mode,
        unit: "kg",
        decimalPlaces: 2,
        baseline: mode === "increase" ? 1000 : 2500,
        target: mode === "increase" ? 2500 : 1000,
      } as const;

      expect(
        projectGoalMeasurement(measurement),
      ).toEqual(measurement);

      expect(
        projectGoalMeasurementState({
          type: "numerical",
          mode,
          currentValue: 1750,
        }),
      ).toEqual({
        type: "numerical",
        mode,
        currentValue: 1750,
      });
    },
  );

  it("projects accumulation measurements", () => {
    const measurement = {
      type: "numerical",
      mode: "accumulate",
      unit: "hours",
      decimalPlaces: 1,
      startingValue: 0,
      target: 1000,
    } as const;

    expect(
      projectGoalMeasurement(measurement),
    ).toEqual(measurement);
  });

  it("projects maintain-range measurements", () => {
    const measurement = {
      type: "numerical",
      mode: "maintain_range",
      unit: "hours",
      decimalPlaces: 1,
      minimum: 70,
      maximum: 90,
      assessmentFrequency: "daily",
    } as const;

    expect(
      projectGoalMeasurement(measurement),
    ).toEqual(measurement);

    expect(
      projectGoalMeasurementState({
        type: "numerical",
        mode: "maintain_range",
        latestObservation: 80,
        latestObservationDateKey: "2026-12-28",
      }),
    ).toEqual({
      type: "numerical",
      mode: "maintain_range",
      latestObservation: 80,
      latestObservationDateKey: "2026-12-28",
    });
  });

  it("preserves percentage basis points", () => {
    expect(
      projectGoalMeasurement({
        type: "percentage",
        startingPercentage: 2500,
      }),
    ).toEqual({
      type: "percentage",
      startingPercentage: 2500,
    });

    expect(
      projectGoalMeasurementState({
        type: "percentage",
        currentPercentage: 7500,
      }),
    ).toEqual({
      type: "percentage",
      currentPercentage: 7500,
    });
  });

  it("projects milestone counts and weighting", () => {
    expect(
      projectGoalMeasurement({
        type: "milestone",
        weightingMode: "custom",
      }),
    ).toEqual({
      type: "milestone",
      weightingMode: "custom",
    });

    expect(
      projectGoalMeasurementState({
        type: "milestone",
        applicableMilestoneCount: 5,
        completedMilestoneCount: 2,
        completedWeight: 4000,
      }),
    ).toEqual({
      type: "milestone",
      applicableMilestoneCount: 5,
      completedMilestoneCount: 2,
      completedWeight: 4000,
    });
  });

  it("excludes private qualitative assessment prompts", () => {
    const result = projectGoalMeasurement({
      type: "qualitative",
      assessmentPrompt: "PRIVATE_ASSESSMENT_PROMPT",
    });

    expect(result).toEqual({
      type: "qualitative",
      initialAssessment: null,
      targetAssessment: null,
    });

    expect(
      JSON.stringify(result),
    ).not.toContain("PRIVATE_ASSESSMENT_PROMPT");
  });

  it("projects hybrid components recursively", () => {
    const measurement = {
      type: "hybrid",
      milestoneComponent: {
        type: "milestone",
        weightingMode: "equal",
      },
      secondaryComponent: {
        type: "percentage",
        startingPercentage: 0,
      },
      milestoneWeight: 6000,
      secondaryWeight: 4000,
    } as const;

    expect(
      projectGoalMeasurement(measurement),
    ).toEqual(measurement);
  });

  it("exposes ready progress without internal record IDs", () => {
    const goal = {
      measurementProjection: {
        status: "ready",
        state: {
          type: "percentage",
          currentPercentage: 5000,
        },
        calculatedAt: "2026-12-28T12:00:00.000Z",
        latestEffectiveRecordId: "PRIVATE_RECORD_ID",
      },
    } as unknown as StoredGoal;

    const result = projectGoalProgress(goal);

    expect(result).toEqual({
      status: "ready",
      available: true,
      state: {
        type: "percentage",
        currentPercentage: 5000,
      },
      calculatedAt: "2026-12-28T12:00:00.000Z",
    });

    expect(
      JSON.stringify(result),
    ).not.toContain("PRIVATE_RECORD_ID");
  });

  it.each([
    "pending",
    "recalculating",
    "interrupted",
    "integrity_error",
  ])("does not expose stale progress for %s", (status) => {
    const goal = {
      measurementProjection: {
        status,
        operationId: "PRIVATE_OPERATION_ID",
        errorCode: "PRIVATE_ERROR_DETAILS",
        lastVerifiedProjection: {
          state: {
            type: "percentage",
            currentPercentage: 5000,
          },
        },
      },
    } as unknown as StoredGoal;

    expect(projectGoalProgress(goal)).toEqual({
      status,
      available: false,
      state: null,
      calculatedAt: null,
    });
  });
});

describe("Goal planning sharing projections", () => {
  it("normalizes optional open-ended planning dates", () => {
    expect(
      projectGoalPlanning({
        type: "open_ended",
        linearPacingEnabled: false,
      }),
    ).toEqual({
      type: "open_ended",
      plannedStartDate: null,
      targetDate: null,
      linearPacingEnabled: false,
    });
  });

  it("preserves bounded planning periods", () => {
    expect(
      projectGoalPlanning({
        type: "monthly",
        periodStartDate: "2026-12-01",
        periodEndDate: "2026-12-31",
        targetDate: "2026-12-31",
        linearPacingEnabled: true,
      }),
    ).toEqual({
      type: "monthly",
      plannedStartDate: null,
      targetDate: "2026-12-31",
      periodStartDate: "2026-12-01",
      periodEndDate: "2026-12-31",
      linearPacingEnabled: true,
    });
  });
});
