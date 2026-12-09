import type {
  GoalMeasurementState,
} from "@/types/goalMeasurement";

import type {
  GoalStatus,
} from "@/types/goals";

import {
  calculateGoalMeasurementExactProgress,
  type GoalMeasurementExactCalculationResult,
} from "./goalMeasurementCalculation";

import {
  type GoalMaintainRangeCalculationInput,
} from "./goalMaintainRangeProgress";

import type {
  GoalAssessmentPeriod,
} from "./goalAssessmentSlots";

import {
  reconstructGoalMeasurementState,
  type GoalStateReconstructionInput,
  type SuccessfulGoalStateReconstruction,
  type FailedGoalStateReconstruction,
} from "./goalStateReconstruction";

import {
  validateGoalTransitionStructuralSource,
  type GoalTransitionStructuralSourceErrorCode,
} from "./goalTransitionStructuralSource";

import {
  deriveGoalMilestoneState,
  type GoalMilestoneDerivationErrorCode,
} from "./goalMilestoneDerivation";

/* =========================================================
   Recalculation input contracts
   ========================================================= */

export interface GoalCurrentMilestoneEvidence {
  readonly structuralRevision: unknown;

  readonly completionEvidence: unknown;
}

export interface GoalCurrentAssessmentEvidence {
  readonly period: unknown;

  readonly expectedProgressRecordCount: unknown;

  readonly policy?: unknown;
}

export interface GoalProgressRecalculationInput {
  readonly reconstruction: Readonly<
    GoalStateReconstructionInput
  >;

  readonly lifecycleStatus?: unknown;

  readonly milestoneEvidence?: unknown;

  /**
   * Current structural version from the authoritative goal
   * snapshot. Historical transitions retain their original
   * structural version requirements.
   */
  readonly currentStructuralVersion?: number;

  readonly assessmentEvidence?: unknown;
}

/* =========================================================
   Recalculation result contracts
   ========================================================= */

export interface SuccessfulGoalProgressRecalculation {
  status: "success";

  reconstruction: SuccessfulGoalStateReconstruction;

  state: GoalMeasurementState;

  calculation: GoalMeasurementExactCalculationResult;
}

export type FailedGoalProgressRecalculation =
  | {
      status: "error";

      errorCode:
        | "invalid_recalculation_input"
        | "missing_lifecycle_status"
        | "invalid_lifecycle_status"
        | "missing_milestone_evidence"
        | "invalid_milestone_evidence"
        | "unexpected_milestone_evidence"
        | "incompatible_reconstructed_state"
        | "missing_assessment_evidence"
        | "invalid_assessment_evidence"
        | "unexpected_assessment_evidence";
    }
  | {
      status: "error";

      errorCode: "reconstruction_failure";

      cause: FailedGoalStateReconstruction;
    }
  | {
      status: "error";

      errorCode: "structural_evidence_failure";

      cause: GoalTransitionStructuralSourceErrorCode;
    }
  | {
      status: "error";

      errorCode: "milestone_derivation_failure";

      cause: GoalMilestoneDerivationErrorCode;
    }
  | {
      status: "error";

      errorCode: "calculation_failure";

      cause: GoalMeasurementExactCalculationResult;
    };

export type GoalProgressRecalculationResult =
  | SuccessfulGoalProgressRecalculation
  | FailedGoalProgressRecalculation;

/* =========================================================
   Authoritative calculation evidence requirements
   ========================================================= */

function isValidLifecycleStatus(
  input: unknown,
): input is GoalStatus {
  return (
    input === "not_started" ||
    input === "active" ||
    input === "paused" ||
    input === "completed" ||
    input === "abandoned"
  );
}

/* =========================================================
   Exact progress calculation from reconstructed state
   ========================================================= */

function calculateReconstructedProgress(
  reconstruction: Readonly<
    SuccessfulGoalStateReconstruction
  >,

  state: Readonly<GoalMeasurementState>,

  maintainRange?: Readonly<
    GoalMaintainRangeCalculationInput
  >,
): GoalMeasurementExactCalculationResult {
  return calculateGoalMeasurementExactProgress({
    configuration:
      reconstruction.measurementRevision.configuration,

    state,

    ...(maintainRange === undefined
      ? {}
      : { maintainRange }),
  });
}

/* =========================================================
   Authoritative progress recalculation
   ========================================================= */

/**
 * Reconstructs authoritative measurement state before
 * calculating exact goal progress.
 *
 * Stored projections are never used as calculation inputs.
 *
 * Binary completion is resolved from independently
 * supplied authoritative lifecycle status.
 *
 * The lifecycle status must originate from the same
 * authoritative goal snapshot as the reconstruction
 * context. This function validates its value but does
 * not authenticate its origin or lifecycle history.
 *
 * Milestone and hybrid milestone components are derived
 * from independently supplied current completion evidence
 * and the governing structural allocation snapshot.
 *
 * Historical replay remains unchanged. Hybrid secondary
 * measurement state continues to originate from replay.
 *
 * The caller remains responsible for authenticating the
 * supplied structural snapshot and completion evidence
 * against the authoritative goal snapshot.
 *
 * Maintain-range progress is calculated from the same
 * validated historical collections used for reconstruction.
 *
 * The caller supplies the assessment period, optional policy,
 * and independently established expected progress record count.
 *
 * Detailed period, policy, observation, and history
 * completeness validation is delegated to the existing
 * authoritative assessment calculation engine.
 *
 * The expected record count must originate from the same
 * authoritative snapshot as the reconstruction context.
 * It must not be inferred from the retrieved collection size.
 *
 * Successful recalculation may contain unavailable
 * progress when the measurement calculator determines
 * that insufficient measurement data exists.
 *
 * Invalid calculation results are never returned as
 * successful recalculations.
 *
 * No persistence or caller-owned mutation is performed.
 */
export function recalculateGoalProgress(
  input: Readonly<GoalProgressRecalculationInput>,
): GoalProgressRecalculationResult {
  if (
    input === null ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    return {
      status: "error",
      errorCode: "invalid_recalculation_input",
    };
  }

  /* -----------------------------------------------------
     Authoritative state reconstruction
     ----------------------------------------------------- */

  const reconstruction =
    reconstructGoalMeasurementState(
      input.reconstruction,
    );

  if (reconstruction.status === "error") {
    return {
      status: "error",
      errorCode: "reconstruction_failure",
      cause: reconstruction,
    };
  }

  /* -----------------------------------------------------
     Authoritative lifecycle state resolution
     ----------------------------------------------------- */

  let state: GoalMeasurementState =
    structuredClone(reconstruction.state);

  const lifecycleStatus = input.lifecycleStatus;

  if (
    lifecycleStatus !== undefined &&
    !isValidLifecycleStatus(lifecycleStatus)
  ) {
    return {
      status: "error",
      errorCode: "invalid_lifecycle_status",
    };
  }

  if (
    reconstruction.measurementRevision.configuration.type ===
    "completion"
  ) {
    if (lifecycleStatus === undefined) {
      return {
        status: "error",
        errorCode: "missing_lifecycle_status",
      };
    }

    state = {
      type: "completion",
      isComplete: lifecycleStatus === "completed",
    };
  }

  /* -----------------------------------------------------
     Authoritative milestone state resolution
     ----------------------------------------------------- */

  const measurementRevision =
    reconstruction.measurementRevision;

  const configuration =
    measurementRevision.configuration;

  const requiresMilestoneEvidence =
    configuration.type === "milestone" ||
    configuration.type === "hybrid";

  const milestoneEvidence =
    input.milestoneEvidence;

  if (
    !requiresMilestoneEvidence &&
    milestoneEvidence !== undefined
  ) {
    return {
      status: "error",
      errorCode: "unexpected_milestone_evidence",
    };
  }

  if (requiresMilestoneEvidence) {
    if (milestoneEvidence === undefined) {
      return {
        status: "error",
        errorCode: "missing_milestone_evidence",
      };
    }

    if (
      milestoneEvidence === null ||
      typeof milestoneEvidence !== "object" ||
      Array.isArray(milestoneEvidence) ||
      !Object.prototype.hasOwnProperty.call(
        milestoneEvidence,
        "structuralRevision",
      ) ||
      !Object.prototype.hasOwnProperty.call(
        milestoneEvidence,
        "completionEvidence",
      )
    ) {
      return {
        status: "error",
        errorCode: "invalid_milestone_evidence",
      };
    }

    const evidence =
      milestoneEvidence as GoalCurrentMilestoneEvidence;

    const currentStructuralVersion =
      input.currentStructuralVersion ??
      measurementRevision.structuralVersion;

    if (
      !Number.isSafeInteger(currentStructuralVersion) ||
      currentStructuralVersion <
        measurementRevision.structuralVersion
    ) {
      return {
        status: "error",
        errorCode: "invalid_milestone_evidence",
      };
    }

    const structuralSource =
      validateGoalTransitionStructuralSource(
        measurementRevision,
        currentStructuralVersion,
        evidence.structuralRevision,
        "current",
      );

    if (structuralSource.status === "error") {
      return {
        status: "error",
        errorCode: "structural_evidence_failure",
        cause: structuralSource.errorCode,
      };
    }

    const milestoneDerivation =
      deriveGoalMilestoneState(
        structuralSource.revision.milestoneAllocation,
        evidence.completionEvidence,
      );

    if (milestoneDerivation.status === "error") {
      return {
        status: "error",
        errorCode: "milestone_derivation_failure",
        cause: milestoneDerivation.errorCode,
      };
    }

    if (configuration.type === "milestone") {
      if (state.type !== "milestone") {
        return {
          status: "error",
          errorCode: "incompatible_reconstructed_state",
        };
      }

      state = milestoneDerivation.state;
    } else {
      if (state.type !== "hybrid") {
        return {
          status: "error",
          errorCode: "incompatible_reconstructed_state",
        };
      }

      state = {
        ...state,

        milestoneComponent:
          milestoneDerivation.state,
      };
    }
  }

  /* -----------------------------------------------------
     Authoritative assessment history resolution
     ----------------------------------------------------- */

  const requiresAssessmentEvidence =
    configuration.type === "numerical" &&
    configuration.mode === "maintain_range";

  const assessmentEvidence =
    input.assessmentEvidence;

  let maintainRange:
    | GoalMaintainRangeCalculationInput
    | undefined;

  if (
    !requiresAssessmentEvidence &&
    assessmentEvidence !== undefined
  ) {
    return {
      status: "error",
      errorCode: "unexpected_assessment_evidence",
    };
  }

  if (requiresAssessmentEvidence) {
    if (assessmentEvidence === undefined) {
      return {
        status: "error",
        errorCode: "missing_assessment_evidence",
      };
    }

    if (
      assessmentEvidence === null ||
      typeof assessmentEvidence !== "object" ||
      Array.isArray(assessmentEvidence) ||
      !Object.prototype.hasOwnProperty.call(
        assessmentEvidence,
        "period",
      ) ||
      !Object.prototype.hasOwnProperty.call(
        assessmentEvidence,
        "expectedProgressRecordCount",
      )
    ) {
      return {
        status: "error",
        errorCode: "invalid_assessment_evidence",
      };
    }

    const evidence =
      assessmentEvidence as GoalCurrentAssessmentEvidence;

    const expectedProgressRecordCount =
      evidence.expectedProgressRecordCount;

    if (
      typeof expectedProgressRecordCount !== "number" ||
      !Number.isSafeInteger(
        expectedProgressRecordCount,
      ) ||
      expectedProgressRecordCount < 0 ||
      evidence.period === null ||
      typeof evidence.period !== "object" ||
      Array.isArray(evidence.period)
    ) {
      return {
        status: "error",
        errorCode: "invalid_assessment_evidence",
      };
    }

    /*
     * Reuse the validated authoritative collections.
     *
     * Assessment evidence cannot replace the records,
     * measurement revisions, or reconstruction identity.
     */

    maintainRange = {
      period:
        evidence.period as GoalAssessmentPeriod,

      revisions:
        reconstruction.history.measurementRevisions,

      records:
        reconstruction.history.records.map(
          (record) => ({
            id: record.id,
            sequence: record.sequence,
            measurementRevision:
              record.measurementRevision,
            effectiveDateKey:
              record.effectiveDateKey,
            operation: record.operation,
            status: record.status,
          }),
        ),

      expectation: {
        userId:
          reconstruction.context.userId,

        goalId:
          reconstruction.context.goalId,

        measurementRevision:
          reconstruction.context.measurementRevision,

        progressRecordCount:
          expectedProgressRecordCount,
      },

      ...(evidence.policy === undefined
        ? {}
        : { policy: evidence.policy }),
    };
  }

  /* -----------------------------------------------------
     Unified exact progress calculation
     ----------------------------------------------------- */

  const calculation =
    calculateReconstructedProgress(
      reconstruction,
      state,
      maintainRange,
    );

  if (calculation.progress.status === "invalid") {
    return {
      status: "error",
      errorCode: "calculation_failure",
      cause: calculation,
    };
  }

  /* -----------------------------------------------------
     Successful authoritative recalculation
     ----------------------------------------------------- */

  return {
    status: "success",
    reconstruction,
    state,
    calculation,
  };
}
