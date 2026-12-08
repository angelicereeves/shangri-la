import type {
  DateKey,
  EntityId,
} from "@/types/common";

import type {
  GoalMeasurementState,
} from "@/types/goalMeasurement";

import {
  goalMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import {
  goalMeasurementStateSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  goalVersionSchema,
} from "@/lib/validation/goalPrimitives";

import {
  checkGoalMeasurementCompatibility,
} from "@/lib/validation/goalMeasurementCompatibility";

import {
  checkGoalProgressCompatibility,
  type GoalProgressCompatibilityError,
} from "../utils/goalProgressCompatibility";

import {
  prepareGoalProgressReplayRecords,
} from "./goalProgressReplayPreparation";

import {
  applyGoalProgressOperation,
  type GoalProgressOperationApplicationErrorCode,
} from "./goalProgressOperationApplication";

import type {
  GoalArithmeticErrorCode,
} from "./goalArithmetic";

/* =========================================================
   Generalized measurement replay contracts
   ========================================================= */

export interface GoalMeasurementReplayInput {
  readonly configuration: unknown;
  readonly measurementRevision: unknown;
  readonly initialState: unknown;
  readonly records: unknown;
}

export interface GoalMeasurementReplayPoint {
  recordId: EntityId;
  sequence: number;
  effectiveDateKey: DateKey;
  previousState: GoalMeasurementState;
  resultingState: GoalMeasurementState;
}

export type GoalMeasurementReplayErrorCode =
  | "invalid_configuration"
  | "invalid_initial_state"
  | "incompatible_initial_state"
  | "invalid_record"
  | "duplicate_record"
  | "duplicate_sequence"
  | "incompatible_revision"
  | "incompatible_operation"
  | "operation_application_failure";

export interface FailedGoalMeasurementReplay {
  status: "error";
  errorCode: GoalMeasurementReplayErrorCode;
  recordId?: EntityId;
  compatibilityReason?: GoalProgressCompatibilityError;
  applicationErrorCode?: GoalProgressOperationApplicationErrorCode;
  arithmeticErrorCode?: GoalArithmeticErrorCode;
}

export interface SuccessfulGoalMeasurementReplay {
  status: "success";
  initialState: GoalMeasurementState;
  finalState: GoalMeasurementState;
  appliedRecordCount: number;
  excludedRecordCount: number;
  points: GoalMeasurementReplayPoint[];
}

export type GoalMeasurementReplayResult =
  | SuccessfulGoalMeasurementReplay
  | FailedGoalMeasurementReplay;

/* =========================================================
   Replay error construction
   ========================================================= */

function replayError(
  errorCode: GoalMeasurementReplayErrorCode,
  recordId?: EntityId,
): FailedGoalMeasurementReplay {
  return {
    status: "error",
    errorCode,
    ...(recordId !== undefined ? { recordId } : {}),
  };
}

/* =========================================================
   Independent measurement state snapshots
   ========================================================= */

/**
 * Creates an independent snapshot of a validated
 * measurement state.
 *
 * Hybrid states contain nested measurement components.
 * All other currently supported states contain scalar
 * values only.
 */
function cloneMeasurementState(
  state: Readonly<GoalMeasurementState>,
): GoalMeasurementState {
  if (state.type === "hybrid") {
    return {
      ...state,
      milestoneComponent: {
        ...state.milestoneComponent,
      },
      secondaryComponent: {
        ...state.secondaryComponent,
      },
    };
  }

  return { ...state };
}

/* =========================================================
   Public generalized measurement replay
   ========================================================= */

/**
 * Reconstructs measurement state from authoritative
 * progress records within a single measurement revision.
 *
 * Effective records are applied chronologically.
 * Voided records are validated but excluded from state
 * reconstruction.
 *
 * Historical measurement transitions, structural events,
 * lifecycle operations, ownership, and persistence remain
 * separate responsibilities.
 */
export function replayGoalMeasurementProgress(
  input: Readonly<GoalMeasurementReplayInput>,
): GoalMeasurementReplayResult {
  /* -----------------------------------------------------
     Validate the governing configuration
     ----------------------------------------------------- */

  const configurationResult =
    goalMeasurementConfigSchema.safeParse(
      input.configuration,
    );

  if (!configurationResult.success) {
    return replayError("invalid_configuration");
  }

  const configuration = configurationResult.data;

  /* -----------------------------------------------------
     Validate the measurement revision
     ----------------------------------------------------- */

  const revisionResult =
    goalVersionSchema.safeParse(
      input.measurementRevision,
    );

  if (!revisionResult.success) {
    return replayError("incompatible_revision");
  }

  const measurementRevision = revisionResult.data;

  /* -----------------------------------------------------
     Validate the authoritative initial state
     ----------------------------------------------------- */

  const stateResult =
    goalMeasurementStateSchema.safeParse(
      input.initialState,
    );

  if (!stateResult.success) {
    return replayError("invalid_initial_state");
  }

  const initialState = stateResult.data;

  const initialCompatibility =
    checkGoalMeasurementCompatibility(
      configuration,
      initialState,
    );

  if (!initialCompatibility.compatible) {
    return replayError("incompatible_initial_state");
  }

  /* -----------------------------------------------------
     Validate and order historical records
     ----------------------------------------------------- */

  const preparation =
    prepareGoalProgressReplayRecords(input.records);

  if (preparation.status === "error") {
    return preparation;
  }

  /* -----------------------------------------------------
     Validate historical measurement compatibility
     ----------------------------------------------------- */

  for (const record of preparation.records) {
    if (
      record.measurementRevision !==
      measurementRevision
    ) {
      return replayError(
        "incompatible_revision",
        record.id,
      );
    }

    const compatibility =
      checkGoalProgressCompatibility(
        configuration,
        record.operation,
      );

    if (!compatibility.compatible) {
      return {
        status: "error",
        errorCode: "incompatible_operation",
        recordId: record.id,
        compatibilityReason: compatibility.reason,
      };
    }
  }

  /* -----------------------------------------------------
     Establish independent replay state
     ----------------------------------------------------- */

  let currentState =
    cloneMeasurementState(initialState);

  const points: GoalMeasurementReplayPoint[] = [];

  /* -----------------------------------------------------
     Apply effective historical operations
     ----------------------------------------------------- */

  for (const record of preparation.effectiveRecords) {
    const previousState =
      cloneMeasurementState(currentState);

    const result = applyGoalProgressOperation({
      configuration,
      state: currentState,
      operation: record.operation,
      effectiveDateKey: record.effectiveDateKey,
    });

    if (result.status === "error") {
      return {
        status: "error",
        errorCode: "operation_application_failure",
        recordId: record.id,
        applicationErrorCode: result.errorCode,

        ...(result.compatibilityReason !== undefined
          ? {
              compatibilityReason:
                result.compatibilityReason,
            }
          : {}),

        ...(result.arithmeticErrorCode !== undefined
          ? {
              arithmeticErrorCode:
                result.arithmeticErrorCode,
            }
          : {}),
      };
    }

    currentState = result.state;

    points.push({
      recordId: record.id,
      sequence: record.sequence,
      effectiveDateKey: record.effectiveDateKey,
      previousState,
      resultingState:
        cloneMeasurementState(currentState),
    });
  }

  /* -----------------------------------------------------
     Successful generalized replay
     ----------------------------------------------------- */

  return {
    status: "success",
    initialState:
      cloneMeasurementState(initialState),
    finalState:
      cloneMeasurementState(currentState),
    appliedRecordCount: points.length,
    excludedRecordCount:
      preparation.excludedRecordCount,
    points,
  };
}
