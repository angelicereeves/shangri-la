import type {
  GoalProgressResult,
  MaintainRangeAssessmentResult,
} from "@/types/goalMeasurement";

import {
  goalMeasurementConfigSchema,
} from "@/lib/validation/goalMeasurement";

import {
  goalMeasurementStateSchema,
} from "@/lib/validation/goalMeasurementState";

import {
  checkGoalMeasurementCompatibility,
} from "@/lib/validation/goalMeasurementCompatibility";

import {
  createInvalidExactGoalProgress,
  createUnavailableExactGoalProgress,
  toPublicGoalProgress,
  type GoalGeneralExactProgressResult,
} from "./goalExactProgress";

import {
  calculateGoalCompletionExactProgress,
} from "./goalCompletionProgress";

import {
  calculateGoalNumericalExactProgress,
} from "./goalNumericalProgress";

import {
  calculateGoalPercentageExactProgress,
} from "./goalPercentageProgress";

import {
  calculateGoalMilestoneExactProgress,
} from "./goalMilestoneProgress";

import {
  calculateGoalQualitativeExactProgress,
} from "./goalQualitativeProgress";

import {
  calculateGoalHybridExactProgress,
} from "./goalHybridProgress";

import {
  calculateGoalMaintainRangeExactProgress,
  type GoalMaintainRangeCalculationInput,
  type GoalMaintainRangeDiagnostic,
} from "./goalMaintainRangeProgress";

/* =========================================================
   Calculation input
   ========================================================= */

export interface GoalMeasurementCalculationInput {
  readonly configuration: unknown;

  readonly state: unknown;

  readonly maintainRange?: Readonly<
    GoalMaintainRangeCalculationInput
  >;
}

/* =========================================================
   Calculation diagnostics
   ========================================================= */

export type GoalMeasurementCalculationDiagnostic =
  | {
      readonly source: "dispatcher";

      readonly errorCode:
        | "invalid_input"
        | "historical_configuration_mismatch"
        | "invalid_configuration"
        | "invalid_measurement_state"
        | "incompatible_measurement"
        | "missing_assessment_history"
        | "unexpected_assessment_history"
        | "invalid_assessment_history"
        | "public_conversion_error";
    }
  | {
      readonly source: "maintain_range";

      readonly detail: GoalMaintainRangeDiagnostic;
    };

/* =========================================================
   Calculation result contracts
   ========================================================= */

export interface GoalMeasurementExactCalculationResult {
  readonly progress: GoalGeneralExactProgressResult;

  readonly assessment:
    | MaintainRangeAssessmentResult
    | null;

  readonly diagnostic:
    | GoalMeasurementCalculationDiagnostic
    | null;
}

export interface GoalMeasurementCalculationResult {
  readonly progress: GoalProgressResult;

  readonly assessment:
    | MaintainRangeAssessmentResult
    | null;

  readonly diagnostic:
    | GoalMeasurementCalculationDiagnostic
    | null;
}

/* =========================================================
   Internal result construction
   ========================================================= */

function createCalculationResult(
  progress: GoalGeneralExactProgressResult,

  assessment:
    | MaintainRangeAssessmentResult
    | null = null,

  diagnostic:
    | GoalMeasurementCalculationDiagnostic
    | null = null,
): GoalMeasurementExactCalculationResult {
  return {
    progress,
    assessment,
    diagnostic,
  };
}

function createDispatcherError(
  errorCode:
    | "invalid_input"
    | "historical_configuration_mismatch"
    | "invalid_configuration"
    | "invalid_measurement_state"
    | "incompatible_measurement"
    | "unexpected_assessment_history"
    | "invalid_assessment_history",
): GoalMeasurementExactCalculationResult {
  const progressErrorCode =
    errorCode === "invalid_input" ||
    errorCode === "historical_configuration_mismatch" ||
    errorCode === "unexpected_assessment_history" ||
    errorCode === "invalid_assessment_history"
      ? "integrity_error"
      : errorCode;

  return createCalculationResult(
    createInvalidExactGoalProgress(
      progressErrorCode,
    ),

    null,

    {
      source: "dispatcher",
      errorCode,
    },
  );
}

/* =========================================================
   Historical input boundary validation
   ========================================================= */

/**
 * Validates the basic historical input structure.
 *
 * Detailed historical integrity validation remains the
 * responsibility of the maintain-range calculation engine.
 */
function isRecordObject(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isDenseObjectArray(
  value: unknown,
): value is Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    return false;
  }

  for (let index = 0; index < value.length; index++) {
    if (
      !Object.prototype.hasOwnProperty.call(value, index) ||
      !isRecordObject(value[index])
    ) {
      return false;
    }
  }

  return true;
}

function hasAssessmentHistoryStructure(
  input: unknown,
): input is GoalMaintainRangeCalculationInput {
  if (!isRecordObject(input)) {
    return false;
  }

  if (
    !isRecordObject(input.period) ||
    !isRecordObject(input.expectation) ||
    !isDenseObjectArray(input.revisions) ||
    !isDenseObjectArray(input.records)
  ) {
    return false;
  }

  for (const revision of input.revisions) {
    if (!isRecordObject(revision.configuration)) {
      return false;
    }
  }

  for (const record of input.records) {
    if (!isRecordObject(record.operation)) {
      return false;
    }
  }

  return true;
}

/* =========================================================
   Unified exact measurement calculation
   ========================================================= */

/**
 * Authoritative calculation dispatcher for all supported
 * goal measurement modes.
 *
 * Responsibilities:
 *
 * - Validate measurement configuration.
 * - Validate measurement state.
 * - Validate configuration and state compatibility.
 * - Select the authoritative measurement calculator.
 * - Preserve exact progress arithmetic.
 * - Preserve historical assessment diagnostics.
 *
 * This dispatcher does not modify measurement state,
 * historical records, persistence, or goal lifecycle.
 */
export function calculateGoalMeasurementExactProgress(
  input: Readonly<
    GoalMeasurementCalculationInput
  >,
): GoalMeasurementExactCalculationResult {
  if (!isRecordObject(input)) {
    return createDispatcherError("invalid_input");
  }

  /* ---------------------------------------------------------
     Configuration validation
     --------------------------------------------------------- */

  const configurationResult =
    goalMeasurementConfigSchema.safeParse(
      input.configuration,
    );

  if (!configurationResult.success) {
    return createDispatcherError(
      "invalid_configuration",
    );
  }

  /* ---------------------------------------------------------
     Measurement state validation
     --------------------------------------------------------- */

  const stateResult =
    goalMeasurementStateSchema.safeParse(
      input.state,
    );

  if (!stateResult.success) {
    return createDispatcherError(
      "invalid_measurement_state",
    );
  }

  const configuration =
    configurationResult.data;

  const state =
    stateResult.data;

  /* ---------------------------------------------------------
     Configuration and state compatibility
     --------------------------------------------------------- */

  const compatibility =
    checkGoalMeasurementCompatibility(
      configuration,
      state,
    );

  if (!compatibility.compatible) {
    return createDispatcherError(
      "incompatible_measurement",
    );
  }

  /* ---------------------------------------------------------
     Historical assessment requirements
     --------------------------------------------------------- */

  const requiresAssessmentHistory =
    configuration.type === "numerical" &&
    configuration.mode === "maintain_range";

  if (
    !requiresAssessmentHistory &&
    input.maintainRange !== undefined
  ) {
    return createDispatcherError(
      "unexpected_assessment_history",
    );
  }

  /* ---------------------------------------------------------
     Measurement dispatch
     --------------------------------------------------------- */

  switch (configuration.type) {
    case "completion":
      return createCalculationResult(
        calculateGoalCompletionExactProgress(
          configuration,
          state,
        ),
      );

    case "percentage":
      return createCalculationResult(
        calculateGoalPercentageExactProgress(
          configuration,
          state,
        ),
      );

    case "milestone":
      return createCalculationResult(
        calculateGoalMilestoneExactProgress(
          configuration,
          state,
        ),
      );

    case "qualitative":
      return createCalculationResult(
        calculateGoalQualitativeExactProgress(
          configuration,
          state,
        ),
      );

    case "hybrid":
      return createCalculationResult(
        calculateGoalHybridExactProgress(
          configuration,
          state,
        ),
      );

    case "numerical": {
      if (
        configuration.mode !== "maintain_range"
      ) {
        return createCalculationResult(
          calculateGoalNumericalExactProgress(
            configuration,
            state,
          ),
        );
      }

      /* -----------------------------------------------------
         Missing assessment history
         ----------------------------------------------------- */

      if (
        input.maintainRange === undefined
      ) {
        return createCalculationResult(
          createUnavailableExactGoalProgress(
            "data_unavailable",
          ),

          null,

          {
            source: "dispatcher",
            errorCode:
              "missing_assessment_history",
          },
        );
      }

      /* -----------------------------------------------------
         Historical input structure
         ----------------------------------------------------- */

      if (
        !hasAssessmentHistoryStructure(
          input.maintainRange,
        )
      ) {
        return createDispatcherError(
          "invalid_assessment_history",
        );
      }

      /* -----------------------------------------------------
         Historical assessment calculation
         ----------------------------------------------------- */

      const result =
        calculateGoalMaintainRangeExactProgress(
          input.maintainRange,
        );

      if (result.status === "error") {
        return createCalculationResult(
          result.progress,

          null,

          {
            source: "maintain_range",

            detail: result.diagnostic,
          },
        );
      }

      /* -----------------------------------------------------
         Authoritative configuration consistency

         Historical observations retain their original
         configurations. Only the authoritative latest
         revision must agree with the supplied configuration.
         ----------------------------------------------------- */

      const expectedRevision =
        input.maintainRange.expectation.measurementRevision;

      const latestRevision =
        input.maintainRange.revisions.find(
          (revision) =>
            revision.revision === expectedRevision,
        );

      const latestConfiguration =
        goalMeasurementConfigSchema.safeParse(
          latestRevision?.configuration,
        );

      if (
        !latestConfiguration.success ||
        latestConfiguration.data.type !== "numerical" ||
        latestConfiguration.data.mode !== "maintain_range" ||
        latestConfiguration.data.unit !== configuration.unit ||
        latestConfiguration.data.decimalPlaces !==
          configuration.decimalPlaces ||
        latestConfiguration.data.minimum !== configuration.minimum ||
        latestConfiguration.data.maximum !== configuration.maximum ||
        latestConfiguration.data.assessmentFrequency !==
          configuration.assessmentFrequency
      ) {
        return createDispatcherError(
          "historical_configuration_mismatch",
        );
      }

      return createCalculationResult(
        result.progress,
        result.assessment,
      );
    }
  }
}

/* =========================================================
   Unified public measurement calculation
   ========================================================= */

/**
 * Converts authoritative exact progress into the
 * standardized public calculation result.
 *
 * Historical assessment information and diagnostics
 * remain available to application consumers.
 */
export function calculateGoalMeasurementProgress(
  input: Readonly<
    GoalMeasurementCalculationInput
  >,
): GoalMeasurementCalculationResult {
  const result =
    calculateGoalMeasurementExactProgress(
      input,
    );

  const progress =
    toPublicGoalProgress(
      result.progress,
    );

  if (
    result.progress.status !== "invalid" &&
    progress.status === "invalid"
  ) {
    return {
      progress,

      assessment: null,

      diagnostic: {
        source: "dispatcher",

        errorCode:
          "public_conversion_error",
      },
    };
  }

  return {
    progress,

    assessment: result.assessment,

    diagnostic: result.diagnostic,
  };
}