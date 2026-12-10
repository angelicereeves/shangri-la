import type {
  EntityId,
} from "@/types/common";

import type {
  GoalProgressResult,
  MaintainRangeAssessmentResult,
} from "@/types/goalMeasurement";

import type {
  GoalMeasurementRevision,
} from "@/types/goalRevision";

import type {
  GoalProgressReplayRecord,
} from "@/types/goalProgress";

import type {
  GoalAssessmentPeriod,
} from "./goalAssessmentSlots";

import type {
  GoalAssessmentHistoryExpectation,
} from "./goalAssessmentHistoryCompleteness";

import {
  DEFAULT_GOAL_ASSESSMENT_POLICY,
  goalAssessmentPolicySchema,
} from "./goalAssessmentPolicy";

import {
  aggregateGoalObservations,
  type GoalObservationAggregationErrorCode,
} from "./goalObservationAggregation";

import {
  createGoalExactRatioFromIntegers,
  compareGoalExactRatios,
  goalExactRatioToPercentage,
  type GoalExactRatio,
} from "./goalRatio";

import {
  createAvailableExactGoalProgress,
  createUnavailableExactGoalProgress,
  toPublicGoalProgress,
  type GoalExactProgressResult,
} from "./goalExactProgress";

import type {
  GoalProgressErrorCode,
} from "./goalProgressResult";

/* =========================================================
   Calculation contracts
   ========================================================= */

export interface GoalMaintainRangeCalculationInput {
  readonly period:
    Readonly<GoalAssessmentPeriod>;

  readonly revisions:
    readonly Readonly<GoalMeasurementRevision>[];

  readonly records:
    readonly Readonly<GoalProgressReplayRecord>[];

  readonly expectation:
    Readonly<GoalAssessmentHistoryExpectation>;

  readonly policy?: unknown;
}

export type GoalMaintainRangeDiagnosticCode =
  | GoalObservationAggregationErrorCode
  | "invalid_assessment_policy"
  | "assessment_arithmetic_error";

export interface GoalMaintainRangeDiagnostic {
  readonly errorCode:
    GoalMaintainRangeDiagnosticCode;

  readonly recordId?: EntityId;
}

export type GoalMaintainRangeCalculationResult =
  | {
      status: "success";

      progress: GoalProgressResult;

      assessment: MaintainRangeAssessmentResult;
    }
  | {
      status: "error";

      progress: Extract<
        GoalProgressResult,
        { status: "invalid" }
      >;

      assessment: null;

      diagnostic: GoalMaintainRangeDiagnostic;
    };

/* =========================================================
   Internal exact calculation contracts
   ========================================================= */

export type GoalMaintainRangeExactCalculationResult =
  | {
      status: "success";

      progress: Exclude<
        GoalExactProgressResult,
        { status: "invalid" }
      >;

      assessment: MaintainRangeAssessmentResult;
    }
  | {
      status: "error";

      progress: Extract<
        GoalExactProgressResult,
        { status: "invalid" }
      >;

      assessment: null;

      diagnostic: GoalMaintainRangeDiagnostic;
    };

/* =========================================================
   Error construction
   ========================================================= */

function createCalculationError(
  errorCode: GoalProgressErrorCode,

  diagnosticCode:
    GoalMaintainRangeDiagnosticCode,

  recordId?: EntityId,
): GoalMaintainRangeExactCalculationResult {
  return {
    status: "error",

    progress: {
      status: "invalid",
      errorCode,
    },

    assessment: null,

    diagnostic: {
      errorCode: diagnosticCode,

      ...(recordId !== undefined
        ? { recordId }
        : {}),
    },
  };
}

function mapAggregationError(
  errorCode: GoalObservationAggregationErrorCode,
): GoalProgressErrorCode {
  switch (errorCode) {
    case "invalid_configuration":
      return "invalid_configuration";

    case "arithmetic_overflow":
      return "arithmetic_overflow";

    default:
      return "integrity_error";
  }
}

/* =========================================================
   Optional exact assessment ratios
   ========================================================= */

type OptionalAssessmentRatioResult =
  | {
      status: "success";
      ratio: GoalExactRatio | null;
      percentage: number | null;
    }
  | {
      status: "error";
    };

/**
 * An absent denominator represents unavailable assessment
 * information rather than zero-percent performance.
 */
function calculateOptionalAssessmentRatio(
  numerator: number,
  denominator: number,
): OptionalAssessmentRatioResult {
  if (denominator === 0) {
    return {
      status: "success",
      ratio: null,
      percentage: null,
    };
  }

  const ratio = createGoalExactRatioFromIntegers(
    numerator,
    denominator,
  );

  if (ratio.status === "error") {
    return {
      status: "error",
    };
  }

  const percentage = goalExactRatioToPercentage(
    ratio.value,
  );

  if (percentage.status === "error") {
    return {
      status: "error",
    };
  }

  return {
    status: "success",
    ratio: ratio.value,
    percentage: percentage.value,
  };
}

/* =========================================================
   Exact maintain-range progress
   ========================================================= */

/**
 * Calculates observation-based maintain-range progress.
 *
 * Consistency:
 *   within-range observations / valid observations
 *
 * Coverage:
 *   valid observations / expected observations
 *
 * Achievement comparisons use exact ratios.
 *
 * Missing observations reduce coverage but do not directly
 * reduce consistency.
 *
 * Historical records retain their original measurement
 * configuration through the aggregation engine.
 *
 * No persistence, lifecycle, or caller-owned state is
 * modified by this calculation.
 */
export function calculateGoalMaintainRangeExactProgress(
  input: Readonly<GoalMaintainRangeCalculationInput>,
): GoalMaintainRangeExactCalculationResult {
  /* ---------------------------------------------------------
     Validate assessment policy
     --------------------------------------------------------- */

  const policyResult =
    goalAssessmentPolicySchema.safeParse(
      input.policy === undefined
        ? DEFAULT_GOAL_ASSESSMENT_POLICY
        : input.policy,
    );

  if (!policyResult.success) {
    return createCalculationError(
      "invalid_configuration",
      "invalid_assessment_policy",
    );
  }

  const policy = policyResult.data;

  /* ---------------------------------------------------------
     Aggregate historical observations
     --------------------------------------------------------- */

  const aggregation = aggregateGoalObservations(
    input.period,
    input.revisions,
    input.records,
    input.expectation,
  );

  if (aggregation.status === "error") {
    return createCalculationError(
      mapAggregationError(aggregation.errorCode),
      aggregation.errorCode,
      aggregation.recordId,
    );
  }

  const counts = aggregation.counts;

  /* ---------------------------------------------------------
     Calculate exact consistency and coverage
     --------------------------------------------------------- */

  const consistency =
    calculateOptionalAssessmentRatio(
      counts.withinRangeCount,
      counts.validObservationCount,
    );

  const coverage =
    calculateOptionalAssessmentRatio(
      counts.validObservationCount,
      counts.expectedObservationCount,
    );

  const minimumCoverage =
    createGoalExactRatioFromIntegers(
      policy.minimumCoverage,
      10000,
    );

  const targetConsistency =
    createGoalExactRatioFromIntegers(
      policy.targetConsistency,
      10000,
    );

  if (
    consistency.status === "error" ||
    coverage.status === "error" ||
    minimumCoverage.status === "error" ||
    targetConsistency.status === "error"
  ) {
    return createCalculationError(
      "arithmetic_overflow",
      "assessment_arithmetic_error",
    );
  }

  /* ---------------------------------------------------------
     Evaluate observation sufficiency
     --------------------------------------------------------- */

  const hasSufficientObservations =
    counts.validObservationCount >=
      policy.minimumObservations;

  const hasSufficientCoverage =
    coverage.ratio !== null &&
    compareGoalExactRatios(
      coverage.ratio,
      minimumCoverage.value,
    ) >= 0;

  /* ---------------------------------------------------------
     Evaluate achievement
     --------------------------------------------------------- */

  const targetReached =
    hasSufficientObservations &&
    hasSufficientCoverage &&
    consistency.ratio !== null
      ? compareGoalExactRatios(
          consistency.ratio,
          targetConsistency.value,
        ) >= 0
      : null;

  /* ---------------------------------------------------------
     Construct detailed assessment
     --------------------------------------------------------- */

  const assessment: MaintainRangeAssessmentResult = {
    periodStartDateKey:
      input.period.startDateKey,

    periodEndDateKey:
      input.period.endDateKey,

    ...counts,

    consistencyPercentage:
      consistency.percentage,

    coveragePercentage:
      coverage.percentage,

    hasSufficientObservations,

    hasSufficientCoverage,

    targetReached,
  };

  /* ---------------------------------------------------------
     Resolve progress availability
     --------------------------------------------------------- */

  let progress: GoalExactProgressResult;

  if (counts.expectedObservationCount === 0) {
    progress = createUnavailableExactGoalProgress(
      "data_unavailable",
    );
  } else if (counts.validObservationCount === 0) {
    progress = createUnavailableExactGoalProgress(
      "no_observations",
    );
  } else if (!hasSufficientObservations) {
    progress = createUnavailableExactGoalProgress(
      "insufficient_observations",
    );
  } else if (!hasSufficientCoverage) {
    progress = createUnavailableExactGoalProgress(
      "insufficient_coverage",
    );
  } else if (
    consistency.ratio === null ||
    targetReached === null
  ) {
    return createCalculationError(
      "integrity_error",
      "assessment_arithmetic_error",
    );
  } else {
    progress = createAvailableExactGoalProgress(
      consistency.ratio,
      targetReached,
      false,
    );
  }

  if (progress.status === "invalid") {
    return createCalculationError(
      progress.errorCode,
      "assessment_arithmetic_error",
    );
  }

  return {
    status: "success",
    progress,
    assessment,
  };
}

/* =========================================================
   Public maintain-range progress
   ========================================================= */

/**
 * Converts exact progress into the standardized public
 * progress contract while preserving assessment details.
 */
export function calculateGoalMaintainRangeProgress(
  input: Readonly<GoalMaintainRangeCalculationInput>,
): GoalMaintainRangeCalculationResult {
  const result =
    calculateGoalMaintainRangeExactProgress(input);

  const progress =
    toPublicGoalProgress(result.progress);

  if (result.status === "error") {
    if (progress.status !== "invalid") {
      throw new Error(
        "Invalid maintain-range error conversion.",
      );
    }

    return {
      status: "error",
      progress,
      assessment: null,
      diagnostic: result.diagnostic,
    };
  }

  if (progress.status === "invalid") {
    return {
      status: "error",
      progress,
      assessment: null,

      diagnostic: {
        errorCode: "assessment_arithmetic_error",
      },
    };
  }

  return {
    status: "success",
    progress,
    assessment: result.assessment,
  };
}