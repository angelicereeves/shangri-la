import type {
  GoalProgressResult,
  GoalProgressUnavailableReason,
} from "@/types/goalMeasurement";

import type {
  GoalExactRatio,
} from "./goalRatio";

import {
  createGoalProgressFromExactRatio,
  createInvalidGoalProgress,
  createUnavailableGoalProgress,
  type GoalProgressErrorCode,
} from "./goalProgressResult";

/* =========================================================
   Internal exact progress contracts
   ========================================================= */

export type GoalExactProgressResult =
  | {
      readonly status: "available";
      readonly ratio: Readonly<GoalExactRatio>;
      readonly targetReached: boolean;
      readonly targetExceeded: boolean;
    }
  | {
      readonly status: "unavailable";
      readonly reason: GoalProgressUnavailableReason;
    }
  | {
      readonly status: "invalid";
      readonly errorCode: GoalProgressErrorCode;
    };

/**
 * Exact progress that may contain meaningful measurement
 * information without a directional progress ratio.
 *
 * The original strict result remains available for
 * calculators that guarantee a numerical ratio.
 */
export type GoalGeneralExactProgressResult =
  | GoalExactProgressResult
  | {
      readonly status: "available";
      readonly ratio: null;
      readonly targetReached: boolean | null;
      readonly targetExceeded: boolean | null;
    };

/* =========================================================
   Internal result construction
   ========================================================= */

export function createAvailableExactGoalProgress(
  ratio: Readonly<GoalExactRatio>,
  targetReached: boolean,
  targetExceeded: boolean,
): GoalExactProgressResult {
  return {
    status: "available",
    ratio,
    targetReached,
    targetExceeded,
  };
}

export function createNonDirectionalExactGoalProgress(
  targetReached: boolean | null,
  targetExceeded: boolean | null,
): GoalGeneralExactProgressResult {
  return {
    status: "available",
    ratio: null,
    targetReached,
    targetExceeded,
  };
}

export function createUnavailableExactGoalProgress(
  reason: GoalProgressUnavailableReason,
): GoalExactProgressResult {
  return {
    status: "unavailable",
    reason,
  };
}

export function createInvalidExactGoalProgress(
  errorCode: GoalProgressErrorCode,
): GoalExactProgressResult {
  return {
    status: "invalid",
    errorCode,
  };
}

/* =========================================================
   Public result conversion
   ========================================================= */

/**
 * Converts an internal exact calculation result into
 * the standardized public progress result.
 *
 * Floating-point conversion occurs exclusively at this
 * boundary.
 */
export function toPublicGoalProgress(
  result: GoalGeneralExactProgressResult,
): GoalProgressResult {
  switch (result.status) {
    case "available":
      return createGoalProgressFromExactRatio({
        ratio: result.ratio,
        targetReached: result.targetReached,
        targetExceeded: result.targetExceeded,
      });

    case "unavailable":
      return createUnavailableGoalProgress(
        result.reason,
      );

    case "invalid":
      return createInvalidGoalProgress(
        result.errorCode,
      );
  }
}