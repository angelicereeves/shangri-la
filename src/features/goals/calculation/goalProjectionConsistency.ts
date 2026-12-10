import type {
  GoalMeasurementState,
  ReadyGoalMeasurementProjection,
} from "@/types/goalMeasurement";

import type {
  GoalProgressRecord,
} from "@/types/goalProgress";

import {
  goalMeasurementProjectionSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  recalculateGoalProgress,
  type GoalProgressRecalculationInput,
  type SuccessfulGoalProgressRecalculation,
  type FailedGoalProgressRecalculation,
} from "./goalProgressRecalculation";

/* =========================================================
   Projection consistency contracts
   ========================================================= */

export interface GoalProjectionConsistencyInput {
  readonly projection: unknown;

  readonly recalculation:
    Readonly<GoalProgressRecalculationInput>;
}

export interface SuccessfulGoalProjectionConsistency {
  status: "success";

  projection: ReadyGoalMeasurementProjection;

  recalculation: SuccessfulGoalProgressRecalculation;
}

export type FailedGoalProjectionConsistency =
  | {
      status: "error";

      errorCode:
        | "invalid_consistency_input"
        | "invalid_projection"
        | "projection_not_ready"
        | "goal_identity_mismatch"
        | "measurement_revision_mismatch"
        | "history_version_mismatch"
        | "measurement_state_mismatch"
        | "latest_effective_record_mismatch";
    }
  | {
      status: "error";

      errorCode: "recalculation_failure";

      cause: FailedGoalProgressRecalculation;
    };

export type GoalProjectionConsistencyResult =
  | SuccessfulGoalProjectionConsistency
  | FailedGoalProjectionConsistency;

/* =========================================================
   Latest effective progress record
   ========================================================= */

/**
 * Selects the final effective record according to historical
 * replay order:
 *
 * 1. Measurement revision
 * 2. Effective date
 * 3. Record sequence
 *
 * Records must originate from validated authoritative history.
 *
 * The selection is linear and does not mutate or sort the
 * supplied collection.
 */
export function resolveLatestEffectiveGoalRecordId(
  records: readonly Readonly<GoalProgressRecord>[],
): string | null {
  let latest: Readonly<GoalProgressRecord> | undefined;

  for (const record of records) {
    if (record.status !== "effective") {
      continue;
    }

    if (
      latest === undefined ||
      record.measurementRevision >
        latest.measurementRevision ||
      (
        record.measurementRevision ===
          latest.measurementRevision &&
        (
          record.effectiveDateKey >
            latest.effectiveDateKey ||
          (
            record.effectiveDateKey ===
              latest.effectiveDateKey &&
            record.sequence > latest.sequence
          )
        )
      )
    ) {
      latest = record;
    }
  }

  return latest?.id ?? null;
}

/* =========================================================
   Measurement state equality
   ========================================================= */

function areStateValuesEqual(
  left: unknown,
  right: unknown,
): boolean {
  if (left === right) {
    return true;
  }

  if (
    left === null ||
    right === null ||
    typeof left !== "object" ||
    typeof right !== "object"
  ) {
    return false;
  }

  if (
    Array.isArray(left) ||
    Array.isArray(right)
  ) {
    return false;
  }

  const leftObject =
    left as Record<string, unknown>;

  const rightObject =
    right as Record<string, unknown>;

  const leftKeys = Object.keys(leftObject);
  const rightKeys = Object.keys(rightObject);

  if (leftKeys.length !== rightKeys.length) {
    return false;
  }

  return leftKeys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(
        rightObject,
        key,
      ) &&
      areStateValuesEqual(
        leftObject[key],
        rightObject[key],
      ),
  );
}

function areMeasurementStatesEqual(
  left: Readonly<GoalMeasurementState>,
  right: Readonly<GoalMeasurementState>,
): boolean {
  return areStateValuesEqual(left, right);
}

/* =========================================================
   Authoritative projection consistency
   ========================================================= */

/**
 * Verifies a ready projection against independently
 * reconstructed and recalculated authoritative state.
 *
 * Non-ready projections and their historical snapshots
 * cannot establish current projection consistency.
 *
 * Database completeness, evidence authenticity and
 * transactional persistence remain caller responsibilities.
 */
export function validateGoalProjectionConsistency(
  input: Readonly<GoalProjectionConsistencyInput>,
): GoalProjectionConsistencyResult {
  if (
    input === null ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    return {
      status: "error",
      errorCode: "invalid_consistency_input",
    };
  }

  const parsedProjection =
    goalMeasurementProjectionSchema.safeParse(
      input.projection,
    );

  if (!parsedProjection.success) {
    return {
      status: "error",
      errorCode: "invalid_projection",
    };
  }

  const projection = parsedProjection.data;

  if (projection.status !== "ready") {
    return {
      status: "error",
      errorCode: "projection_not_ready",
    };
  }

  const recalculation =
    recalculateGoalProgress(input.recalculation);

  if (recalculation.status === "error") {
    return {
      status: "error",
      errorCode: "recalculation_failure",
      cause: recalculation,
    };
  }

  const context =
    recalculation.reconstruction.context;

  if (projection.goalId !== context.goalId) {
    return {
      status: "error",
      errorCode: "goal_identity_mismatch",
    };
  }

  if (
    projection.measurementRevision !==
    context.measurementRevision
  ) {
    return {
      status: "error",
      errorCode: "measurement_revision_mismatch",
    };
  }

  if (
    projection.historyVersion !==
    context.historyVersion
  ) {
    return {
      status: "error",
      errorCode: "history_version_mismatch",
    };
  }

  if (
    !areMeasurementStatesEqual(
      projection.state,
      recalculation.state,
    )
  ) {
    return {
      status: "error",
      errorCode: "measurement_state_mismatch",
    };
  }

  const latestEffectiveRecordId =
    resolveLatestEffectiveGoalRecordId(
      recalculation.reconstruction.history.records,
    );

  if (
    projection.latestEffectiveRecordId !==
    latestEffectiveRecordId
  ) {
    return {
      status: "error",
      errorCode: "latest_effective_record_mismatch",
    };
  }

  return {
    status: "success",
    projection: structuredClone(projection),
    recalculation,
  };
}
