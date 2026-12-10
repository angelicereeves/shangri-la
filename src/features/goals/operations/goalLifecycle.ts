import { z } from "zod";

import type {
  GoalStatus,
  GoalLifecycleDates,
} from "@/types/goals";

import type {
  GoalLifecycleEvent,
  GoalCompletedEvent,
  GoalReopenedEvent,
  GoalHistoricalMeasurementSnapshot,
  GoalHistoryEventBase,
} from "@/types/goalHistory";

import {
  goalUserIdSchema,
  goalEntityIdSchema,
  goalOperationIdSchema,
  goalVersionSchema,
  goalTimestampSchema,
  goalDateKeySchema,
} from "@/lib/validation/goalPrimitives";

import {
  goalDocumentSchema,
} from "@/lib/validation/goalDocument";

import {
  calculateGoalMeasurementProgress,
} from "../calculation/goalMeasurementCalculation";

export const goalLifecycleInputSchema = z.strictObject({
  operation: z.enum([
    "start",
    "pause",
    "resume",
    "complete",
    "reopen",
    "abandon",
    "reinstate",
  ]),

  intendedResumeDate: goalDateKeySchema.optional(),

  completionOverride: z.boolean().optional(),
}).superRefine((input, context) => {
  if (
    input.intendedResumeDate !== undefined &&
    input.operation !== "pause"
  ) {
    context.addIssue({
      code: "custom",
      path: ["intendedResumeDate"],
      message: "Only pausing supports an intended resume date.",
    });
  }

  if (
    input.completionOverride !== undefined &&
    input.operation !== "complete"
  ) {
    context.addIssue({
      code: "custom",
      path: ["completionOverride"],
      message: "Only completion supports an override.",
    });
  }
});

const lifecycleMetadataSchema = z.strictObject({
  userId: goalUserIdSchema,
  goalId: goalEntityIdSchema,
  operationId: goalOperationIdSchema,
  historyEventId: goalEntityIdSchema,

  expectedVersion: goalVersionSchema,
  eventSequence: goalVersionSchema,

  timestamp: goalTimestampSchema,
  effectiveDateKey: goalDateKeySchema,

  reasonId: goalEntityIdSchema.optional(),
});

type LifecycleOperation =
  z.infer<typeof goalLifecycleInputSchema>["operation"];

const transitions: Record<
  LifecycleOperation,
  {
    from: readonly GoalStatus[];
    to: GoalStatus;
  }
> = {
  start: {
    from: ["not_started"],
    to: "active",
  },
  pause: {
    from: ["active"],
    to: "paused",
  },
  resume: {
    from: ["paused"],
    to: "active",
  },
  complete: {
    from: ["not_started", "active", "paused"],
    to: "completed",
  },
  reopen: {
    from: ["completed"],
    to: "active",
  },
  abandon: {
    from: ["not_started", "active", "paused"],
    to: "abandoned",
  },
  reinstate: {
    from: ["abandoned"],
    to: "active",
  },
};

export interface GoalLifecycleInput {
  readonly goal: unknown;
  readonly input: unknown;
  readonly metadata: unknown;
}

export type GoalLifecycleErrorCode =
  | "invalid_lifecycle_request"
  | "invalid_existing_goal"
  | "invalid_lifecycle_input"
  | "invalid_lifecycle_metadata"
  | "ownership_mismatch"
  | "goal_identity_mismatch"
  | "version_conflict"
  | "timestamp_conflict"
  | "goal_archived"
  | "invalid_transition"
  | "projection_not_ready"
  | "completion_requirements_not_met"
  | "measurement_calculation_failure"
  | "invalid_updated_goal";

export interface FailedGoalLifecycle {
  status: "error";
  errorCode: GoalLifecycleErrorCode;
}

export interface SuccessfulGoalLifecycle {
  status: "success";

  goal: z.infer<typeof goalDocumentSchema>;

  historyEvent:
    | GoalLifecycleEvent
    | GoalCompletedEvent
    | GoalReopenedEvent;
}

export type GoalLifecycleResult =
  | SuccessfulGoalLifecycle
  | FailedGoalLifecycle;

function lifecycleError(
  errorCode: GoalLifecycleErrorCode,
): FailedGoalLifecycle {
  return {
    status: "error",
    errorCode,
  };
}

export function changeGoalLifecycle(
  request: Readonly<GoalLifecycleInput>,
): GoalLifecycleResult {
  if (
    request === null ||
    typeof request !== "object" ||
    Array.isArray(request)
  ) {
    return lifecycleError("invalid_lifecycle_request");
  }

  const goalResult =
    goalDocumentSchema.safeParse(request.goal);

  if (!goalResult.success) {
    return lifecycleError("invalid_existing_goal");
  }

  const inputResult =
    goalLifecycleInputSchema.safeParse(request.input);

  if (!inputResult.success) {
    return lifecycleError("invalid_lifecycle_input");
  }

  const metadataResult =
    lifecycleMetadataSchema.safeParse(request.metadata);

  if (!metadataResult.success) {
    return lifecycleError("invalid_lifecycle_metadata");
  }

  const existing = goalResult.data;
  const input = inputResult.data;
  const metadata = metadataResult.data;

  if (existing.userId !== metadata.userId) {
    return lifecycleError("ownership_mismatch");
  }

  if (existing.id !== metadata.goalId) {
    return lifecycleError("goal_identity_mismatch");
  }

  if (existing.version !== metadata.expectedVersion) {
    return lifecycleError("version_conflict");
  }

  if (
    !Number.isFinite(Date.parse(metadata.timestamp)) ||
    Date.parse(metadata.timestamp) <
      Date.parse(existing.updatedAt)
  ) {
    return lifecycleError("timestamp_conflict");
  }

  if (existing.archivedAt !== undefined) {
    return lifecycleError("goal_archived");
  }

  const transition = transitions[input.operation];

  if (!transition.from.includes(existing.status)) {
    return lifecycleError("invalid_transition");
  }

  if (existing.measurementProjection.status !== "ready") {
    return lifecycleError("projection_not_ready");
  }

  const previousState =
    structuredClone(existing.measurementProjection.state);

  const previousCalculation =
    calculateGoalMeasurementProgress({
      configuration: existing.measurement,
      state: previousState,
    });

  if (previousCalculation.progress.status === "invalid") {
    return lifecycleError("measurement_calculation_failure");
  }

  const candidate = structuredClone(existing);

  const timestamp = metadata.timestamp;
  const dateKey = metadata.effectiveDateKey;

  const dates: GoalLifecycleDates = {
    statusChangedAt: timestamp,
    statusChangedDateKey: dateKey,

    ...(existing.lifecycleDates.firstActivatedAt !== undefined
      ? {
          firstActivatedAt:
            existing.lifecycleDates.firstActivatedAt,

          firstActivationDateKey:
            existing.lifecycleDates.firstActivationDateKey,
        }
      : {}),
  };

  switch (transition.to) {
    case "active":
      dates.firstActivatedAt ??= timestamp;
      dates.firstActivationDateKey ??= dateKey;
      dates.activeSince = timestamp;
      break;

    case "paused":
      dates.pausedSince = timestamp;

      if (input.intendedResumeDate !== undefined) {
        dates.intendedResumeDate =
          input.intendedResumeDate;
      }

      break;

    case "completed":
      dates.completedAt = timestamp;
      dates.completionDateKey = dateKey;
      break;

    case "abandoned":
      dates.abandonedAt = timestamp;
      dates.abandonmentDateKey = dateKey;
      break;
  }

  candidate.status = transition.to;
  candidate.lifecycleDates = dates;

  candidate.version += 1;
  candidate.historyVersion += 1;
  candidate.updatedAt = timestamp;

  const nextState = structuredClone(previousState);

  if (nextState.type === "completion") {
    nextState.isComplete =
      transition.to === "completed";
  }

  const nextCalculation =
    calculateGoalMeasurementProgress({
      configuration: candidate.measurement,
      state: nextState,
    });

  if (nextCalculation.progress.status === "invalid") {
    return lifecycleError("measurement_calculation_failure");
  }

  const completionRequirementsMet =
    candidate.measurement.type === "completion" ||
    (
      nextCalculation.progress.status === "available" &&
      nextCalculation.progress.targetReached === true
    );

  const completionOverrideUsed =
    input.operation === "complete" &&
    !completionRequirementsMet &&
    input.completionOverride === true;

  if (
    input.operation === "complete" &&
    !completionRequirementsMet &&
    !completionOverrideUsed
  ) {
    return lifecycleError(
      "completion_requirements_not_met",
    );
  }

  candidate.measurementProjection = {
    ...existing.measurementProjection,

    historyVersion: candidate.historyVersion,
    calculatedAt: timestamp,
    state: nextState,
  };

  const updatedResult =
    goalDocumentSchema.safeParse(candidate);

  if (!updatedResult.success) {
    return lifecycleError("invalid_updated_goal");
  }

  const before: GoalHistoricalMeasurementSnapshot = {
    measurementRevision: existing.measurementRevision,
    historyVersion: existing.historyVersion,

    state: previousState,
    progress: previousCalculation.progress,
  };

  const after: GoalHistoricalMeasurementSnapshot = {
    measurementRevision: candidate.measurementRevision,
    historyVersion: candidate.historyVersion,

    state: structuredClone(nextState),
    progress: nextCalculation.progress,
  };

  const eventBase: GoalHistoryEventBase = {
    id: metadata.historyEventId,

    userId: candidate.userId,
    goalId: candidate.id,
    operationId: metadata.operationId,

    sequence: metadata.eventSequence,

    effectiveDateKey: dateKey,
    recordedAt: timestamp,

    configurationRevision:
      candidate.configurationRevision,

    measurementRevision:
      candidate.measurementRevision,

    planningRevision:
      candidate.planningRevision,

    structuralVersion:
      candidate.structuralVersion,

    historyVersion:
      candidate.historyVersion,

    ...(metadata.reasonId !== undefined
      ? { reasonId: metadata.reasonId }
      : {}),
  };

  let historyEvent:
    | GoalLifecycleEvent
    | GoalCompletedEvent
    | GoalReopenedEvent;

  if (
    input.operation === "complete" &&
    existing.status !== "completed"
  ) {
    historyEvent = {
      ...eventBase,

      type: "goal_completed",
      category: "achievement",

      previousStatus: existing.status,

      measurement: after,

      targetDateKey:
        candidate.planning.targetDate ?? null,

      completionOverrideUsed,
    };
  } else if (
    existing.status === "completed" ||
    existing.status === "abandoned"
  ) {
    historyEvent = {
      ...eventBase,

      type: "goal_reopened",

      category:
        existing.status === "completed"
          ? "achievement_reversal"
          : "lifecycle",

      previousStatus: existing.status,

      measurementChange: {
        before,
        after,
      },
    };
  } else {
    historyEvent = {
      ...eventBase,

      type: "goal_status_changed",
      category: "lifecycle",

      previousStatus: existing.status,
      resultingStatus: candidate.status,
    };
  }

  return {
    status: "success",
    goal: updatedResult.data,
    historyEvent,
  };
}
