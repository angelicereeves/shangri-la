import type {
  AvailableGoalProgress,
  GoalProgressResult,
  GoalProgressUnavailableReason,
  InvalidGoalProgress,
  UnavailableGoalProgress,
} from "@/types/goalMeasurement";

import {
  normalizeGoalNegativeZero,
} from "./goalArithmetic";

import {
  goalExactRatioToPercentage,
  type GoalExactRatio,
} from "./goalRatio";

/* =========================================================
   Result construction contracts
   ========================================================= */

export type GoalProgressErrorCode =
  InvalidGoalProgress["errorCode"];

export interface AvailableGoalProgressInput {
  readonly rawPercentage: number | null;
  readonly targetReached: boolean | null;
  readonly targetExceeded: boolean | null;
}

export interface ExactGoalProgressInput {
  readonly ratio: Readonly<GoalExactRatio> | null;
  readonly targetReached: boolean | null;
  readonly targetExceeded: boolean | null;
}

/* =========================================================
   Internal invariant validation
   ========================================================= */

function assertAchievementFlags(
  targetReached: boolean | null,
  targetExceeded: boolean | null,
): void {
  if (
    targetReached !== true &&
    targetReached !== false &&
    targetReached !== null
  ) {
    throw new TypeError(
      "Invalid targetReached value.",
    );
  }

  if (
    targetExceeded !== true &&
    targetExceeded !== false &&
    targetExceeded !== null
  ) {
    throw new TypeError(
      "Invalid targetExceeded value.",
    );
  }

  if (
    targetExceeded === true &&
    targetReached !== true
  ) {
    throw new TypeError(
      "An exceeded target must also be reached.",
    );
  }
}

/* =========================================================
   Display percentage normalization
   ========================================================= */

export function clampGoalDisplayPercentage(
  rawPercentage: number,
): number {
  if (!Number.isFinite(rawPercentage)) {
    throw new TypeError(
      "Display percentage requires a finite number.",
    );
  }

  return normalizeGoalNegativeZero(
    Math.min(
      100,
      Math.max(0, rawPercentage),
    ),
  );
}

/* =========================================================
   Unavailable progress
   ========================================================= */

export function createUnavailableGoalProgress(
  reason: GoalProgressUnavailableReason,
): UnavailableGoalProgress {
  return {
    status: "unavailable",
    reason,

    rawPercentage: null,
    displayPercentage: null,

    targetReached: null,
    targetExceeded: null,
  };
}

/* =========================================================
   Invalid progress
   ========================================================= */

export function createInvalidGoalProgress(
  errorCode: GoalProgressErrorCode,
): InvalidGoalProgress {
  return {
    status: "invalid",
    errorCode,

    rawPercentage: null,
    displayPercentage: null,

    targetReached: null,
    targetExceeded: null,
  };
}

/* =========================================================
   Available progress
   ========================================================= */

/**
 * Constructs a consistent public progress result.
 *
 * Achievement flags must originate from the governing
 * measurement calculation, not from rounded percentages.
 */
export function createAvailableGoalProgress(
  input: Readonly<AvailableGoalProgressInput>,
): AvailableGoalProgress | InvalidGoalProgress {
  assertAchievementFlags(
    input.targetReached,
    input.targetExceeded,
  );

  if (
    input.rawPercentage !== null &&
    !Number.isFinite(input.rawPercentage)
  ) {
    return createInvalidGoalProgress(
      "arithmetic_overflow",
    );
  }

  const rawPercentage =
    input.rawPercentage === null
      ? null
      : normalizeGoalNegativeZero(
          input.rawPercentage,
        );

  const displayPercentage =
    rawPercentage === null
      ? null
      : clampGoalDisplayPercentage(
          rawPercentage,
        );

  return {
    status: "available",

    rawPercentage,
    displayPercentage,

    targetReached: input.targetReached,
    targetExceeded: input.targetExceeded,
  };
}

/* =========================================================
   Exact ratio progress construction
   ========================================================= */

/**
 * Converts an internal exact ratio into public percentage
 * units without deriving achievement from floating-point
 * values.
 *
 * A null ratio represents available measurement information
 * for which directional percentage progress is not meaningful.
 */
export function createGoalProgressFromExactRatio(
  input: Readonly<ExactGoalProgressInput>,
): GoalProgressResult {
  assertAchievementFlags(
    input.targetReached,
    input.targetExceeded,
  );

  if (input.ratio === null) {
    return createAvailableGoalProgress({
      rawPercentage: null,
      targetReached: input.targetReached,
      targetExceeded: input.targetExceeded,
    });
  }

  const percentage =
    goalExactRatioToPercentage(input.ratio);

  if (percentage.status === "error") {
    if (
      percentage.errorCode ===
      "arithmetic_overflow"
    ) {
      return createInvalidGoalProgress(
        "arithmetic_overflow",
      );
    }

    return createInvalidGoalProgress(
      "integrity_error",
    );
  }

  return createAvailableGoalProgress({
    rawPercentage: percentage.value,

    targetReached: input.targetReached,
    targetExceeded: input.targetExceeded,
  });
}