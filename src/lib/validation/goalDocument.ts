import { z } from "zod";

import {
  goalDescriptionSchema,
  goalOrderSchema,
  goalPrioritySchema,
  goalStatusSchema,
  goalTitleSchema,
  goalVersionSchema,
} from "./goalPrimitives";

import {
  goalOwnedEntityFields,
  validateGoalEntityTimestamps,
} from "./goalEntity";

import {
  goalLifecycleDatesSchema,
  validateGoalLifecycleConsistency,
} from "./goalLifecycle";

import {
  goalMeasurementConfigSchema,
} from "./goalMeasurement";

import {
  goalMeasurementProjectionSchema,
} from "./goalMeasurementState";

import {
  checkGoalMeasurementCompatibility,
} from "./goalMeasurementCompatibility";

import {
  goalPlanningConfigSchema,
} from "./goalPlanning";

import {
  goalAssociationsSchema,
  supportsGoalLinearPacing,
} from "./goals";

/* =========================================================
   Persisted goal document
   ========================================================= */

export const goalDocumentSchema =
  z.strictObject({
    ...goalOwnedEntityFields,

    title: goalTitleSchema,

    description:
      goalDescriptionSchema.optional(),

    motivation:
      goalDescriptionSchema.optional(),

    successCriteria:
      goalDescriptionSchema.optional(),

    status: goalStatusSchema,

    lifecycleDates:
      goalLifecycleDatesSchema,

    measurement:
      goalMeasurementConfigSchema,

    measurementProjection:
      goalMeasurementProjectionSchema,

    planning:
      goalPlanningConfigSchema,

    associations:
      goalAssociationsSchema,

    priority:
      goalPrioritySchema.optional(),

    isFavorite: z.boolean(),
    isPinned: z.boolean(),

    order: goalOrderSchema,

    configurationRevision:
      goalVersionSchema,

    measurementRevision:
      goalVersionSchema,

    planningRevision:
      goalVersionSchema,

    structuralVersion:
      goalVersionSchema,

    historyVersion:
      goalVersionSchema,
  }).superRefine((goal, context) => {
    /* -----------------------------------------------------
       Shared entity timestamps
       ----------------------------------------------------- */

    validateGoalEntityTimestamps(
      goal,
      context,
    );

    /* -----------------------------------------------------
       Lifecycle consistency
       ----------------------------------------------------- */

    validateGoalLifecycleConsistency(
      goal.status,
      goal.lifecycleDates,
      context,
    );

    const statusChangedAt =
      Date.parse(
        goal.lifecycleDates.statusChangedAt,
      );

    const createdAt =
      Date.parse(goal.createdAt);

    const updatedAt =
      Date.parse(goal.updatedAt);

    if (statusChangedAt < createdAt) {
      context.addIssue({
        code: "custom",
        path: [
          "lifecycleDates",
          "statusChangedAt",
        ],
        message:
          "Status change cannot precede goal creation.",
      });
    }

    if (statusChangedAt > updatedAt) {
      context.addIssue({
        code: "custom",
        path: [
          "lifecycleDates",
          "statusChangedAt",
        ],
        message:
          "Status change cannot follow the latest goal update.",
      });
    }

    if (
      goal.lifecycleDates.firstActivatedAt !==
        undefined &&
      Date.parse(
        goal.lifecycleDates.firstActivatedAt,
      ) < createdAt
    ) {
      context.addIssue({
        code: "custom",
        path: [
          "lifecycleDates",
          "firstActivatedAt",
        ],
        message:
          "First activation cannot precede goal creation.",
      });
    }

    /* -----------------------------------------------------
       Planning compatibility
       ----------------------------------------------------- */

    if (
      goal.planning.linearPacingEnabled &&
      !supportsGoalLinearPacing(
        goal.measurement,
      )
    ) {
      context.addIssue({
        code: "custom",
        path: [
          "planning",
          "linearPacingEnabled",
        ],
        message:
          "Measurement does not support linear pacing.",
      });
    }

    /* -----------------------------------------------------
       Projection identity
       ----------------------------------------------------- */

    const projection =
      goal.measurementProjection;

    if (projection.goalId !== goal.id) {
      context.addIssue({
        code: "custom",
        path: [
          "measurementProjection",
          "goalId",
        ],
        message:
          "Measurement projection must belong to this goal.",
      });
    }

    /* -----------------------------------------------------
       Projection revision consistency
       ----------------------------------------------------- */

    if (
      projection.measurementRevision !==
      goal.measurementRevision
    ) {
      context.addIssue({
        code: "custom",
        path: [
          "measurementProjection",
          "measurementRevision",
        ],
        message:
          "Projection measurement revision must match the goal.",
      });
    }

    if (
      projection.historyVersion !==
      goal.historyVersion
    ) {
      context.addIssue({
        code: "custom",
        path: [
          "measurementProjection",
          "historyVersion",
        ],
        message:
          "Projection history version must match the goal.",
      });
    }

    /* -----------------------------------------------------
       Non-ready projections
       ----------------------------------------------------- */

    if (projection.status !== "ready") {
      return;
    }

    /* -----------------------------------------------------
       Measurement configuration compatibility
       ----------------------------------------------------- */

    const compatibility =
      checkGoalMeasurementCompatibility(
        goal.measurement,
        projection.state,
      );

    if (!compatibility.compatible) {
      context.addIssue({
        code: "custom",
        path: [
          "measurementProjection",
          "state",
        ],
        message:
          `Incompatible measurement state: ${compatibility.reason}.`,
      });
    }

    /* -----------------------------------------------------
       Projection timestamp
       ----------------------------------------------------- */

    const calculatedAt =
      Date.parse(projection.calculatedAt);

    if (
      calculatedAt < createdAt ||
      calculatedAt > updatedAt
    ) {
      context.addIssue({
        code: "custom",
        path: [
          "measurementProjection",
          "calculatedAt",
        ],
        message:
          "Projection calculation must occur within the goal's recorded lifetime.",
      });
    }

    /* -----------------------------------------------------
       Binary completion consistency
       ----------------------------------------------------- */

    if (
      goal.measurement.type === "completion" &&
      projection.state.type === "completion" &&
      projection.state.isComplete !==
        (goal.status === "completed")
    ) {
      context.addIssue({
        code: "custom",
        path: [
          "measurementProjection",
          "state",
          "isComplete",
        ],
        message:
          "Binary completion state must match goal completion status.",
      });
    }
  });