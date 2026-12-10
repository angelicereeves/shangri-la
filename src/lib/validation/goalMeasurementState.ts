import { z } from "zod";

import {
  goalBasisPointsSchema,
  goalDateKeySchema,
  goalEntityIdSchema,
  goalNonNegativeIntegerSchema,
  goalNonNegativeScaledValueSchema,
  goalRatingSchema,
  goalScaledValueSchema,
  goalTimestampSchema,
  goalVersionSchema,
} from "./goalPrimitives";

/* =========================================================
   Completion state
   ========================================================= */

export const completionMeasurementStateSchema =
  z.strictObject({
    type: z.literal("completion"),
    isComplete: z.boolean(),
  });

/* =========================================================
   Directional numerical state
   ========================================================= */

export const directionalNumericalMeasurementStateSchema =
  z.strictObject({
    type: z.literal("numerical"),

    mode: z.enum([
      "increase",
      "decrease",
      "accumulate",
    ]),

    currentValue: goalScaledValueSchema,
  }).superRefine((state, context) => {
    if (
      state.mode === "accumulate" &&
      !goalNonNegativeScaledValueSchema
        .safeParse(state.currentValue).success
    ) {
      context.addIssue({
        code: "custom",
        path: ["currentValue"],
        message:
          "Accumulated measurement cannot be negative.",
      });
    }
  });

/* =========================================================
   Maintain-range state
   ========================================================= */

export const maintainRangeMeasurementStateSchema =
  z.strictObject({
    type: z.literal("numerical"),
    mode: z.literal("maintain_range"),

    latestObservation:
      goalScaledValueSchema.nullable(),

    latestObservationDateKey:
      goalDateKeySchema.nullable(),
  }).superRefine((state, context) => {
    const hasObservation =
      state.latestObservation !== null;

    const hasDate =
      state.latestObservationDateKey !== null;

    if (hasObservation !== hasDate) {
      context.addIssue({
        code: "custom",
        path: ["latestObservationDateKey"],
        message:
          "Observation and observation date must exist together.",
      });
    }
  });

export const numericalMeasurementStateSchema =
  z.discriminatedUnion("mode", [
    directionalNumericalMeasurementStateSchema,
    maintainRangeMeasurementStateSchema,
  ]);

/* =========================================================
   Percentage state
   ========================================================= */

export const percentageMeasurementStateSchema =
  z.strictObject({
    type: z.literal("percentage"),

    currentPercentage: goalBasisPointsSchema,
  });

/* =========================================================
   Milestone state
   ========================================================= */

export const milestoneMeasurementStateSchema =
  z.strictObject({
    type: z.literal("milestone"),

    applicableMilestoneCount:
      goalNonNegativeIntegerSchema,

    completedMilestoneCount:
      goalNonNegativeIntegerSchema,

    completedWeight:
      goalBasisPointsSchema.nullable(),
  }).superRefine((state, context) => {
    const {
      applicableMilestoneCount,
      completedMilestoneCount,
      completedWeight,
    } = state;

    if (
      completedMilestoneCount >
      applicableMilestoneCount
    ) {
      context.addIssue({
        code: "custom",
        path: ["completedMilestoneCount"],
        message:
          "Completed milestones cannot exceed applicable milestones.",
      });
    }

    if (
      applicableMilestoneCount === 0 &&
      completedWeight !== null
    ) {
      context.addIssue({
        code: "custom",
        path: ["completedWeight"],
        message:
          "An empty milestone collection has no completed weight.",
      });
    }

    if (completedWeight === null) {
      return;
    }

    if (
      completedMilestoneCount === 0 &&
      completedWeight !== 0
    ) {
      context.addIssue({
        code: "custom",
        path: ["completedWeight"],
        message:
          "No completed milestones must produce zero completed weight.",
      });
    }

    if (
      completedMilestoneCount > 0 &&
      completedWeight === 0
    ) {
      context.addIssue({
        code: "custom",
        path: ["completedWeight"],
        message:
          "Completed weighted milestones must contribute positive weight.",
      });
    }

    if (
      applicableMilestoneCount > 0 &&
      completedMilestoneCount ===
        applicableMilestoneCount &&
      completedWeight !== 10_000
    ) {
      context.addIssue({
        code: "custom",
        path: ["completedWeight"],
        message:
          "All completed weighted milestones must total 100%.",
      });
    }

    if (
      completedMilestoneCount <
        applicableMilestoneCount &&
      completedWeight === 10_000
    ) {
      context.addIssue({
        code: "custom",
        path: ["completedWeight"],
        message:
          "Incomplete weighted milestones cannot total 100%.",
      });
    }
  });

/* =========================================================
   Qualitative state
   ========================================================= */

export const qualitativeMeasurementStateSchema =
  z.strictObject({
    type: z.literal("qualitative"),

    currentAssessment:
      goalRatingSchema.nullable(),

    latestAssessmentDateKey:
      goalDateKeySchema.nullable(),
  }).superRefine((state, context) => {
    if (
      state.currentAssessment === null &&
      state.latestAssessmentDateKey !== null
    ) {
      context.addIssue({
        code: "custom",
        path: ["latestAssessmentDateKey"],
        message:
          "An assessment date requires an assessment.",
      });
    }
  });

/* =========================================================
   Hybrid state
   ========================================================= */

export const hybridSecondaryMeasurementStateSchema =
  z.discriminatedUnion("type", [
    directionalNumericalMeasurementStateSchema,
    percentageMeasurementStateSchema,
  ]);

export const hybridMeasurementStateSchema =
  z.strictObject({
    type: z.literal("hybrid"),

    milestoneComponent:
      milestoneMeasurementStateSchema,

    secondaryComponent:
      hybridSecondaryMeasurementStateSchema,
  });

/* =========================================================
   Combined measurement state
   ========================================================= */

export const goalMeasurementStateSchema =
  z.discriminatedUnion("type", [
    completionMeasurementStateSchema,
    numericalMeasurementStateSchema,
    percentageMeasurementStateSchema,
    milestoneMeasurementStateSchema,
    qualitativeMeasurementStateSchema,
    hybridMeasurementStateSchema,
  ]);

/* =========================================================
   Measurement projection fields
   ========================================================= */

const projectionFields = {
  goalId: goalEntityIdSchema,

  measurementRevision: goalVersionSchema,
  historyVersion: goalVersionSchema,
};

/* =========================================================
   Ready projection
   ========================================================= */

export const readyGoalMeasurementProjectionSchema =
  z.strictObject({
    ...projectionFields,

    status: z.literal("ready"),

    state: goalMeasurementStateSchema,

    latestEffectiveRecordId:
      goalEntityIdSchema.nullable(),

    calculatedAt: goalTimestampSchema,
  });

/* =========================================================
   Pending projection
   ========================================================= */

export const pendingGoalMeasurementProjectionSchema =
  z.strictObject({
    ...projectionFields,

    status: z.enum([
      "pending",
      "recalculating",
      "interrupted",
    ]),

    operationId: goalEntityIdSchema,

    lastVerifiedProjection:
      readyGoalMeasurementProjectionSchema.nullable(),
  }).superRefine((projection, context) => {
    const previous =
      projection.lastVerifiedProjection;

    if (previous === null) {
      return;
    }

    if (previous.goalId !== projection.goalId) {
      context.addIssue({
        code: "custom",
        path: ["lastVerifiedProjection", "goalId"],
        message:
          "Previous projection must belong to the same goal.",
      });
    }

    if (
      previous.measurementRevision >
      projection.measurementRevision
    ) {
      context.addIssue({
        code: "custom",
        path: [
          "lastVerifiedProjection",
          "measurementRevision",
        ],
        message:
          "Previous measurement revision cannot exceed the requested revision.",
      });
    }

    if (
      previous.historyVersion >
      projection.historyVersion
    ) {
      context.addIssue({
        code: "custom",
        path: [
          "lastVerifiedProjection",
          "historyVersion",
        ],
        message:
          "Previous history version cannot exceed the requested version.",
      });
    }
  });

/* =========================================================
   Invalid projection
   ========================================================= */

export const invalidGoalMeasurementProjectionSchema =
  z.strictObject({
    ...projectionFields,

    status: z.literal("integrity_error"),

    errorCode: z.string().trim().min(1).max(100),

    detectedAt: goalTimestampSchema,
  });

/* =========================================================
   Combined projection schema
   ========================================================= */

export const goalMeasurementProjectionSchema =
  z.discriminatedUnion("status", [
    readyGoalMeasurementProjectionSchema,
    pendingGoalMeasurementProjectionSchema,
    invalidGoalMeasurementProjectionSchema,
  ]);