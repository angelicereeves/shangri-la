import { z } from "zod";

import type { GoalCreatedEvent } from "@/types/goalHistory";
import type { MilestoneAllocationSnapshot } from "@/types/goalRevision";

import {
  goalUserIdSchema,
  goalEntityIdSchema,
  goalOperationIdSchema,
  goalDateKeySchema,
  goalTimestampSchema,
  goalOrderSchema,
} from "@/lib/validation/goalPrimitives";

import {
  normalizedCreateGoalInputSchema,
} from "@/lib/validation/goals";

import {
  goalDocumentSchema,
} from "@/lib/validation/goalDocument";

import {
  goalConfigurationRevisionSchema,
} from "@/lib/validation/goalConfigurationRevision";

import {
  goalMeasurementRevisionSchema,
} from "@/lib/validation/goalMeasurementRevision";

import {
  goalPlanningRevisionSchema,
} from "@/lib/validation/goalPlanningRevision";

import {
  goalStructuralRevisionSchema,
} from "@/lib/validation/goalStructuralRevision";

import {
  initializeGoalMeasurement,
} from "../calculation/goalMeasurementInitialization";

import {
  calculateGoalMeasurementProgress,
} from "../calculation/goalMeasurementCalculation";

/* =========================================================
   Creation metadata
   ========================================================= */

const goalCreationMetadataSchema = z.strictObject({
  userId: goalUserIdSchema,
  goalId: goalEntityIdSchema,
  operationId: goalOperationIdSchema,

  configurationRevisionId: goalEntityIdSchema,
  measurementRevisionId: goalEntityIdSchema,
  planningRevisionId: goalEntityIdSchema,
  structuralRevisionId: goalEntityIdSchema,
  historyEventId: goalEntityIdSchema,

  timestamp: goalTimestampSchema,
  effectiveDateKey: goalDateKeySchema,

  order: goalOrderSchema,
});

/* =========================================================
   Creation contracts
   ========================================================= */

export interface GoalCreationInput {
  readonly input: unknown;
  readonly metadata: unknown;
}

export interface SuccessfulGoalCreation {
  status: "success";

  goal: z.infer<typeof goalDocumentSchema>;

  configurationRevision:
    z.infer<typeof goalConfigurationRevisionSchema>;

  measurementRevision:
    z.infer<typeof goalMeasurementRevisionSchema>;

  planningRevision:
    z.infer<typeof goalPlanningRevisionSchema>;

  structuralRevision:
    z.infer<typeof goalStructuralRevisionSchema>;

  historyEvent: GoalCreatedEvent;
}

export type GoalCreationErrorCode =
  | "invalid_creation_input"
  | "invalid_goal_input"
  | "invalid_creation_metadata"
  | "measurement_initialization_failure"
  | "measurement_calculation_failure"
  | "invalid_goal_document"
  | "invalid_configuration_revision"
  | "invalid_measurement_revision"
  | "invalid_planning_revision"
  | "invalid_structural_revision";

export interface FailedGoalCreation {
  status: "error";
  errorCode: GoalCreationErrorCode;
}

export type GoalCreationResult =
  | SuccessfulGoalCreation
  | FailedGoalCreation;

/* =========================================================
   Creation failures
   ========================================================= */

function creationError(
  errorCode: GoalCreationErrorCode,
): FailedGoalCreation {
  return {
    status: "error",
    errorCode,
  };
}

/* =========================================================
   Goal creation
   ========================================================= */

export function createGoal(
  request: Readonly<GoalCreationInput>,
): GoalCreationResult {
  if (
    request === null ||
    typeof request !== "object" ||
    Array.isArray(request)
  ) {
    return creationError("invalid_creation_input");
  }

  const inputResult =
    normalizedCreateGoalInputSchema.safeParse(
      request.input,
    );

  if (!inputResult.success) {
    return creationError("invalid_goal_input");
  }

  const metadataResult =
    goalCreationMetadataSchema.safeParse(
      request.metadata,
    );

  if (!metadataResult.success) {
    return creationError("invalid_creation_metadata");
  }

  const input = inputResult.data;
  const metadata = metadataResult.data;

  if (!Number.isFinite(Date.parse(metadata.timestamp))) {
    return creationError("invalid_creation_metadata");
  }

  const {
    userId,
    goalId,
    operationId,
    timestamp,
    effectiveDateKey,
  } = metadata;

  /* -------------------------------------------------------
     Initial lifecycle
     ------------------------------------------------------- */

  const initialStatus =
    input.startImmediately
      ? "active" as const
      : "not_started" as const;

  const lifecycleDates = {
    statusChangedAt: timestamp,
    statusChangedDateKey: effectiveDateKey,

    ...(input.startImmediately
      ? {
          firstActivatedAt: timestamp,
          firstActivationDateKey: effectiveDateKey,
          activeSince: timestamp,
        }
      : {}),
  };

  /* -------------------------------------------------------
     Initial milestone allocation
     ------------------------------------------------------- */

  const milestoneConfiguration =
    input.measurement.type === "milestone"
      ? input.measurement
      : input.measurement.type === "hybrid"
        ? input.measurement.milestoneComponent
        : undefined;

  const allocation:
    MilestoneAllocationSnapshot | undefined =
      milestoneConfiguration === undefined
        ? undefined
        : milestoneConfiguration.weightingMode === "equal"
          ? {
              type: "equal",
              applicableMilestoneIds: [],
            }
          : {
              type: "custom",
              weights: [],
            };

  const allocationFields =
    allocation === undefined
      ? {}
      : { milestoneAllocation: allocation };

  /* -------------------------------------------------------
     Initial measurement state
     ------------------------------------------------------- */

  const initialization =
    initializeGoalMeasurement(
      input.measurement,
      allocation,
    );

  if (initialization.status === "error") {
    return creationError(
      "measurement_initialization_failure",
    );
  }

  const state = initialization.state;

  const calculation =
    calculateGoalMeasurementProgress({
      configuration: input.measurement,
      state,
    });

  if (calculation.progress.status === "invalid") {
    return creationError(
      "measurement_calculation_failure",
    );
  }

  /* -------------------------------------------------------
     Initial version counters
     ------------------------------------------------------- */

  const versions = {
    configurationRevision: 1,
    measurementRevision: 1,
    planningRevision: 1,
    structuralVersion: 1,
    historyVersion: 1,
  };

  const revisionBase = {
    userId,
    goalId,
    operationId,
    revision: 1,
    previousRevision: null,
    effectiveDateKey,
    createdAt: timestamp,
  };

  /* -------------------------------------------------------
     Goal document
     ------------------------------------------------------- */

  const goal = goalDocumentSchema.safeParse({
    id: goalId,
    userId,
    version: 1,

    createdAt: timestamp,
    updatedAt: timestamp,

    title: input.title,

    ...(input.description !== undefined
      ? { description: input.description }
      : {}),

    ...(input.motivation !== undefined
      ? { motivation: input.motivation }
      : {}),

    ...(input.successCriteria !== undefined
      ? { successCriteria: input.successCriteria }
      : {}),

    ...(input.priority !== undefined
      ? { priority: input.priority }
      : {}),

    status: initialStatus,
    lifecycleDates,

    measurement: input.measurement,

    measurementProjection: {
      status: "ready",
      goalId,
      measurementRevision: 1,
      historyVersion: 1,
      state: structuredClone(state),
      latestEffectiveRecordId: null,
      calculatedAt: timestamp,
    },

    planning: input.planning,
    associations: input.associations,

    isFavorite: input.isFavorite,
    isPinned: input.isPinned,

    order: metadata.order,

    ...versions,
  });

  if (!goal.success) {
    return creationError("invalid_goal_document");
  }

  /* -------------------------------------------------------
     Configuration revision
     ------------------------------------------------------- */

  const configurationRevision =
    goalConfigurationRevisionSchema.safeParse({
      ...revisionBase,

      id: metadata.configurationRevisionId,
      type: "configuration",

      title: input.title,
      associations: input.associations,

      measurementRevision: 1,
      planningRevision: 1,
      structuralVersion: 1,
    });

  if (!configurationRevision.success) {
    return creationError(
      "invalid_configuration_revision",
    );
  }

  /* -------------------------------------------------------
     Measurement revision
     ------------------------------------------------------- */

  const measurementRevision =
    goalMeasurementRevisionSchema.safeParse({
      ...revisionBase,

      id: metadata.measurementRevisionId,
      type: "measurement",

      configuration: input.measurement,

      transition: {
        type: "initial",
        initialState: structuredClone(state),
      },

      structuralVersion: 1,
      historyVersion: 1,

      ...allocationFields,
    });

  if (!measurementRevision.success) {
    return creationError(
      "invalid_measurement_revision",
    );
  }

  /* -------------------------------------------------------
     Planning revision
     ------------------------------------------------------- */

  const planningRevision =
    goalPlanningRevisionSchema.safeParse({
      ...revisionBase,

      id: metadata.planningRevisionId,
      type: "planning",

      configuration: input.planning,
    });

  if (!planningRevision.success) {
    return creationError(
      "invalid_planning_revision",
    );
  }

  /* -------------------------------------------------------
     Structural revision
     ------------------------------------------------------- */

  const structuralRevision =
    goalStructuralRevisionSchema.safeParse({
      ...revisionBase,

      id: metadata.structuralRevisionId,
      type: "structure",

      structuralVersion: 1,

      milestones: [],
      actions: [],

      ...allocationFields,
    });

  if (!structuralRevision.success) {
    return creationError(
      "invalid_structural_revision",
    );
  }

  /* -------------------------------------------------------
     Creation history event
     ------------------------------------------------------- */

  const historyEvent: GoalCreatedEvent = {
    id: metadata.historyEventId,

    userId,
    goalId,
    operationId,

    sequence: 1,

    effectiveDateKey,
    recordedAt: timestamp,

    ...versions,

    type: "goal_created",
    category: "creation",

    initialStatus,

    initialMeasurement: {
      measurementRevision: 1,
      historyVersion: 1,

      state: structuredClone(state),
      progress: structuredClone(calculation.progress),
    },
  };

  /* -------------------------------------------------------
     Complete creation bundle
     ------------------------------------------------------- */

  return {
    status: "success",

    goal: goal.data,

    configurationRevision:
      configurationRevision.data,

    measurementRevision:
      measurementRevision.data,

    planningRevision:
      planningRevision.data,

    structuralRevision:
      structuralRevision.data,

    historyEvent,
  };
}
