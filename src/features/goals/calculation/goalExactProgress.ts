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
  result: GoalExactProgressResult,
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