import type {
  EntityId,
} from "@/types/common";

import type {
  GoalNumericalReplayPoint,
  GoalNumericalReplayResult,
  GoalProgressReplayErrorCode,
} from "@/types/goalProgress";

import type {
  GoalMeasurementState,
} from "@/types/goalMeasurement";

import {
  goalMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import {
  goalScaledValueSchema,
  goalVersionSchema,
} from "@/lib/validation/goalPrimitives";

import {
  replayGoalMeasurementProgress,
  type FailedGoalMeasurementReplay,
} from "./goalMeasurementReplay";

import {
  normalizeGoalNegativeZero,
} from "./goalArithmetic";

/* =========================================================
   Numerical replay input
   ========================================================= */

export interface GoalNumericalReplayInput {
  readonly configuration: unknown;
  readonly measurementRevision: unknown;
  readonly initialValue: unknown;
  readonly records: unknown;
}

/* =========================================================
   Numerical replay error construction
   ========================================================= */

function replayError(
  errorCode: GoalProgressReplayErrorCode,
  recordId?: EntityId,
): GoalNumericalReplayResult {
  return {
    status: "error",
    errorCode,
    ...(recordId !== undefined ? { recordId } : {}),
  };
}

/* =========================================================
   Generalized replay error translation
   ========================================================= */

function translateReplayError(
  error: FailedGoalMeasurementReplay,
): GoalNumericalReplayResult {
  switch (error.errorCode) {
    case "invalid_configuration":
    case "incompatible_revision":
      return replayError(
        "incompatible_revision",
        error.recordId,
      );

    case "invalid_initial_state":
    case "incompatible_initial_state":
      return replayError(
        "invalid_initial_value",
        error.recordId,
      );

    case "invalid_record":
    case "duplicate_record":
    case "duplicate_sequence":
    case "incompatible_operation":
      return replayError(
        error.errorCode,
        error.recordId,
      );

    case "operation_application_failure":
      if (
        error.arithmeticErrorCode === "negative_total"
      ) {
        return replayError(
          "negative_total",
          error.recordId,
        );
      }

      if (
        error.arithmeticErrorCode === "arithmetic_overflow"
      ) {
        return replayError(
          "arithmetic_overflow",
          error.recordId,
        );
      }

      return replayError(
        "incompatible_operation",
        error.recordId,
      );
  }
}

/* =========================================================
   Directional numerical state extraction
   ========================================================= */

function extractNumericalValue(
  state: Readonly<GoalMeasurementState>,
  expectedMode:
    | "increase"
    | "decrease"
    | "accumulate",
): number | undefined {
  if (
    state.type !== "numerical" ||
    state.mode === "maintain_range" ||
    state.mode !== expectedMode
  ) {
    return undefined;
  }

  return state.currentValue;
}

/* =========================================================
   Public numerical replay adapter
   ========================================================= */

/**
 * Reconstructs directional numerical measurement history
 * through the authoritative generalized replay engine.
 *
 * Preserves the existing numerical replay input,
 * output, validation precedence, and error contracts.
 *
 * Numerical arithmetic and historical orchestration
 * are delegated rather than independently implemented.
 */
export function replayGoalNumericalProgress(
  input: Readonly<GoalNumericalReplayInput>,
): GoalNumericalReplayResult {
  /* -----------------------------------------------------
     Preserve numerical configuration validation
     ----------------------------------------------------- */

  const configurationResult =
    goalMeasurementConfigSchema.safeParse(
      input.configuration,
    );

  const revisionResult =
    goalVersionSchema.safeParse(
      input.measurementRevision,
    );

  if (
    !configurationResult.success ||
    !revisionResult.success
  ) {
    return replayError("incompatible_revision");
  }

  const configuration = configurationResult.data;

  if (
    configuration.type !== "numerical" ||
    configuration.mode === "maintain_range"
  ) {
    return replayError("incompatible_revision");
  }

  /* -----------------------------------------------------
     Preserve numerical initial value validation
     ----------------------------------------------------- */

  const initialValueResult =
    goalScaledValueSchema.safeParse(
      input.initialValue,
    );

  if (!initialValueResult.success) {
    return replayError("invalid_initial_value");
  }

  const initialValue =
    normalizeGoalNegativeZero(
      initialValueResult.data,
    );

  if (
    configuration.mode === "accumulate" &&
    initialValue < 0
  ) {
    return replayError("invalid_initial_value");
  }

  /* -----------------------------------------------------
     Delegate historical replay
     ----------------------------------------------------- */

  const result = replayGoalMeasurementProgress({
    configuration,

    measurementRevision:
      revisionResult.data,

    initialState: {
      type: "numerical",
      mode: configuration.mode,
      currentValue: initialValue,
    },

    records: input.records,
  });

  if (result.status === "error") {
    return translateReplayError(result);
  }

  /* -----------------------------------------------------
     Extract the final numerical value
     ----------------------------------------------------- */

  const finalValue = extractNumericalValue(
    result.finalState,
    configuration.mode,
  );

  if (finalValue === undefined) {
    return replayError("incompatible_operation");
  }

  /* -----------------------------------------------------
     Adapt historical state snapshots
     ----------------------------------------------------- */

  const points: GoalNumericalReplayPoint[] = [];

  for (const point of result.points) {
    const previousValue =
      extractNumericalValue(
        point.previousState,
        configuration.mode,
      );

    const resultingValue =
      extractNumericalValue(
        point.resultingState,
        configuration.mode,
      );

    if (
      previousValue === undefined ||
      resultingValue === undefined
    ) {
      return replayError(
        "incompatible_operation",
        point.recordId,
      );
    }

    points.push({
      recordId: point.recordId,
      sequence: point.sequence,
      effectiveDateKey: point.effectiveDateKey,
      previousValue,
      resultingValue,
    });
  }

  /* -----------------------------------------------------
     Preserve the numerical replay result contract
     ----------------------------------------------------- */

  return {
    status: "success",
    initialValue,
    finalValue,
    appliedRecordCount:
      result.appliedRecordCount,
    excludedRecordCount:
      result.excludedRecordCount,
    points,
  };
}
