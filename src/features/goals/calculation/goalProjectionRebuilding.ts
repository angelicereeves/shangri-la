import type {
  ReadyGoalMeasurementProjection,
} from "@/types/goalMeasurement";

import {
  goalTimestampSchema,
} from "@/lib/validation/goalPrimitives";

import {
  readyGoalMeasurementProjectionSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  recalculateGoalProgress,
  type GoalProgressRecalculationInput,
  type SuccessfulGoalProgressRecalculation,
  type FailedGoalProgressRecalculation,
} from "./goalProgressRecalculation";

import {
  resolveLatestEffectiveGoalRecordId,
} from "./goalProjectionConsistency";

/* =========================================================
   Projection rebuilding input contracts
   ========================================================= */

export interface GoalProjectionRebuildingInput {
  readonly recalculation:
    Readonly<GoalProgressRecalculationInput>;

  readonly calculatedAt: unknown;
}

/* =========================================================
   Projection rebuilding result contracts
   ========================================================= */

export interface SuccessfulGoalProjectionRebuilding {
  status: "success";

  projection: ReadyGoalMeasurementProjection;

  recalculation: SuccessfulGoalProgressRecalculation;
}

export type FailedGoalProjectionRebuilding =
  | {
      status: "error";

      errorCode:
        | "invalid_rebuilding_input"
        | "invalid_calculation_timestamp"
        | "invalid_rebuilt_projection";
    }
  | {
      status: "error";

      errorCode: "recalculation_failure";

      cause: FailedGoalProgressRecalculation;
    };

export type GoalProjectionRebuildingResult =
  | SuccessfulGoalProjectionRebuilding
  | FailedGoalProjectionRebuilding;

/* =========================================================
   Authoritative projection rebuilding
   ========================================================= */

/**
 * Rebuilds a ready measurement projection exclusively from
 * supplied authoritative reconstruction and calculation
 * evidence.
 *
 * Existing stored projections are never used as inputs.
 *
 * Goal identity, measurement revision, and history version
 * originate exclusively from validated reconstruction context.
 *
 * Measurement state originates from authoritative
 * recalculation, including lifecycle and current milestone
 * evidence where applicable.
 *
 * Latest effective record selection follows deterministic
 * historical replay order across measurement revisions.
 *
 * The calculation timestamp is supplied explicitly by the
 * caller. No system clock dependency is introduced.
 *
 * Successful rebuilding may contain unavailable progress
 * when the underlying measurement state remains valid.
 *
 * A ready projection establishes valid reconstructed state,
 * not necessarily the availability of a progress percentage.
 *
 * Reconstruction and recalculation are performed only once.
 *
 * The completed projection is independently validated against
 * the existing ready projection schema.
 *
 * Returned projection state is isolated from the supporting
 * recalculation result.
 *
 * Database completeness, evidence authenticity, authorization,
 * goal document timestamp consistency, and transactional
 * persistence remain caller responsibilities.
 *
 * No caller-owned documents are mutated.
 * No partial projection is returned on failure.
 */
export function rebuildGoalProjection(
  input: Readonly<GoalProjectionRebuildingInput>,
): GoalProjectionRebuildingResult {
  /* -----------------------------------------------------
     Rebuilding request validation
     ----------------------------------------------------- */

  if (
    input === null ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    return {
      status: "error",
      errorCode: "invalid_rebuilding_input",
    };
  }

  /* -----------------------------------------------------
     Explicit calculation timestamp validation
     ----------------------------------------------------- */

  const calculatedAt =
    goalTimestampSchema.safeParse(
      input.calculatedAt,
    );

  if (
    !calculatedAt.success ||
    !Number.isFinite(
      Date.parse(calculatedAt.data),
    )
  ) {
    return {
      status: "error",
      errorCode: "invalid_calculation_timestamp",
    };
  }

  /* -----------------------------------------------------
     Authoritative progress recalculation
     ----------------------------------------------------- */

  const recalculation =
    recalculateGoalProgress(
      input.recalculation,
    );

  if (recalculation.status === "error") {
    return {
      status: "error",
      errorCode: "recalculation_failure",
      cause: recalculation,
    };
  }

  /* -----------------------------------------------------
     Validated authoritative reconstruction context
     ----------------------------------------------------- */

  const context =
    recalculation.reconstruction.context;

  /* -----------------------------------------------------
     Deterministic latest effective record resolution
     ----------------------------------------------------- */

  const latestEffectiveRecordId =
    resolveLatestEffectiveGoalRecordId(
      recalculation.reconstruction.history.records,
    );

  /* -----------------------------------------------------
     Authoritative ready projection construction
     ----------------------------------------------------- */

  const candidate: ReadyGoalMeasurementProjection = {
    status: "ready",

    goalId: context.goalId,

    measurementRevision:
      context.measurementRevision,

    historyVersion:
      context.historyVersion,

    state:
      structuredClone(recalculation.state),

    latestEffectiveRecordId,

    calculatedAt: calculatedAt.data,
  };

  /* -----------------------------------------------------
     Final ready projection schema validation
     ----------------------------------------------------- */

  const projection =
    readyGoalMeasurementProjectionSchema.safeParse(
      candidate,
    );

  if (!projection.success) {
    return {
      status: "error",
      errorCode: "invalid_rebuilt_projection",
    };
  }

  /* -----------------------------------------------------
     Successful independent rebuilt projection
     ----------------------------------------------------- */

  return {
    status: "success",

    projection: projection.data,

    recalculation,
  };
}
