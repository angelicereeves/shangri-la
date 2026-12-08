import {
  normalizeGoalNegativeZero,
  toGoalExactInteger,
  type GoalArithmeticResult,
} from "./goalArithmetic";

/* =========================================================
   Exact ratio contracts
   ========================================================= */

export interface GoalExactRatio {
  readonly numerator: bigint;
  readonly denominator: bigint;
}

export type GoalRatioComparison = -1 | 0 | 1;

/* =========================================================
   Exact integer constants
   ========================================================= */

const ZERO = BigInt(0);
const ONE = BigInt(1);
const HUNDRED = BigInt(100);

/* =========================================================
   Result construction
   ========================================================= */

function success<T>(
  value: T,
): GoalArithmeticResult<T> {
  return {
    status: "success",
    value,
  };
}

function divisionByZero(): GoalArithmeticResult<never> {
  return {
    status: "error",
    errorCode: "division_by_zero",
  };
}

function arithmeticOverflow(): GoalArithmeticResult<never> {
  return {
    status: "error",
    errorCode: "arithmetic_overflow",
  };
}

/* =========================================================
   Integer helpers
   ========================================================= */

function absoluteInteger(
  value: bigint,
): bigint {
  return value < ZERO
    ? -value
    : value;
}

function greatestCommonDivisor(
  left: bigint,
  right: bigint,
): bigint {
  let a = absoluteInteger(left);
  let b = absoluteInteger(right);

  while (b !== ZERO) {
    const remainder = a % b;

    a = b;
    b = remainder;
  }

  return a;
}

/* =========================================================
   Ratio construction
   ========================================================= */

export function createGoalExactRatio(
  numerator: bigint,
  denominator: bigint,
): GoalArithmeticResult<GoalExactRatio> {
  if (denominator === ZERO) {
    return divisionByZero();
  }

  if (numerator === ZERO) {
    return success({
      numerator: ZERO,
      denominator: ONE,
    });
  }

  if (denominator < ZERO) {
    numerator = -numerator;
    denominator = -denominator;
  }

  const divisor = greatestCommonDivisor(
    numerator,
    denominator,
  );

  return success({
    numerator: numerator / divisor,
    denominator: denominator / divisor,
  });
}

export function createGoalExactRatioFromIntegers(
  numerator: number,
  denominator: number,
): GoalArithmeticResult<GoalExactRatio> {
  const exactNumerator =
    toGoalExactInteger(numerator);

  if (exactNumerator.status === "error") {
    return exactNumerator;
  }

  const exactDenominator =
    toGoalExactInteger(denominator);

  if (exactDenominator.status === "error") {
    return exactDenominator;
  }

  return createGoalExactRatio(
    exactNumerator.value,
    exactDenominator.value,
  );
}

/* =========================================================
   Common ratios
   ========================================================= */

export const GOAL_ZERO_RATIO:
  Readonly<GoalExactRatio> = Object.freeze({
    numerator: ZERO,
    denominator: ONE,
  });

export const GOAL_ONE_RATIO:
  Readonly<GoalExactRatio> = Object.freeze({
    numerator: ONE,
    denominator: ONE,
  });

/* =========================================================
   Ratio validation
   ========================================================= */

/**
 * Internal ratio operations require a positive denominator.
 *
 * Ratios should normally originate from createGoalExactRatio.
 * This guard prevents malformed internal values from silently
 * producing incorrect arithmetic.
 */
function assertValidRatio(
  ratio: Readonly<GoalExactRatio>,
): void {
  if (
    typeof ratio.numerator !== "bigint" ||
    typeof ratio.denominator !== "bigint" ||
    ratio.denominator <= ZERO
  ) {
    throw new TypeError(
      "Invalid internal goal ratio.",
    );
  }
}

/* =========================================================
   Ratio addition
   ========================================================= */

export function addGoalExactRatios(
  left: Readonly<GoalExactRatio>,
  right: Readonly<GoalExactRatio>,
): GoalArithmeticResult<GoalExactRatio> {
  assertValidRatio(left);
  assertValidRatio(right);

  const divisor = greatestCommonDivisor(
    left.denominator,
    right.denominator,
  );

  const leftMultiplier =
    right.denominator / divisor;

  const rightMultiplier =
    left.denominator / divisor;

  return createGoalExactRatio(
    left.numerator * leftMultiplier +
      right.numerator * rightMultiplier,

    left.denominator * leftMultiplier,
  );
}

/* =========================================================
   Ratio subtraction
   ========================================================= */

export function subtractGoalExactRatios(
  left: Readonly<GoalExactRatio>,
  right: Readonly<GoalExactRatio>,
): GoalArithmeticResult<GoalExactRatio> {
  assertValidRatio(left);
  assertValidRatio(right);

  const divisor = greatestCommonDivisor(
    left.denominator,
    right.denominator,
  );

  const leftMultiplier =
    right.denominator / divisor;

  const rightMultiplier =
    left.denominator / divisor;

  return createGoalExactRatio(
    left.numerator * leftMultiplier -
      right.numerator * rightMultiplier,

    left.denominator * leftMultiplier,
  );
}

/* =========================================================
   Ratio multiplication
   ========================================================= */

export function multiplyGoalExactRatios(
  left: Readonly<GoalExactRatio>,
  right: Readonly<GoalExactRatio>,
): GoalArithmeticResult<GoalExactRatio> {
  assertValidRatio(left);
  assertValidRatio(right);

  if (
    left.numerator === ZERO ||
    right.numerator === ZERO
  ) {
    return success({
      ...GOAL_ZERO_RATIO,
    });
  }

  // Cross-cancel before multiplication to limit
  // unnecessary intermediate integer growth.
  const firstDivisor = greatestCommonDivisor(
    left.numerator,
    right.denominator,
  );

  const secondDivisor = greatestCommonDivisor(
    right.numerator,
    left.denominator,
  );

  return createGoalExactRatio(
    (left.numerator / firstDivisor) *
      (right.numerator / secondDivisor),

    (left.denominator / secondDivisor) *
      (right.denominator / firstDivisor),
  );
}

/* =========================================================
   Ratio division
   ========================================================= */

export function divideGoalExactRatios(
  left: Readonly<GoalExactRatio>,
  right: Readonly<GoalExactRatio>,
): GoalArithmeticResult<GoalExactRatio> {
  assertValidRatio(left);
  assertValidRatio(right);

  if (right.numerator === ZERO) {
    return divisionByZero();
  }

  const reciprocal = createGoalExactRatio(
    right.denominator,
    right.numerator,
  );

  if (reciprocal.status === "error") {
    return reciprocal;
  }

  return multiplyGoalExactRatios(
    left,
    reciprocal.value,
  );
}

/* =========================================================
   Exact ratio comparison
   ========================================================= */

export function compareGoalExactRatios(
  left: Readonly<GoalExactRatio>,
  right: Readonly<GoalExactRatio>,
): GoalRatioComparison {
  assertValidRatio(left);
  assertValidRatio(right);

  const leftValue =
    left.numerator * right.denominator;

  const rightValue =
    right.numerator * left.denominator;

  if (leftValue < rightValue) {
    return -1;
  }

  if (leftValue > rightValue) {
    return 1;
  }

  return 0;
}

/* =========================================================
   Ratio bounding
   ========================================================= */

export function clampGoalExactRatioToUnit(
  ratio: Readonly<GoalExactRatio>,
): GoalExactRatio {
  assertValidRatio(ratio);

  if (ratio.numerator <= ZERO) {
    return {
      ...GOAL_ZERO_RATIO,
    };
  }

  if (
    ratio.numerator >= ratio.denominator
  ) {
    return {
      ...GOAL_ONE_RATIO,
    };
  }

  return {
    numerator: ratio.numerator,
    denominator: ratio.denominator,
  };
}

/* =========================================================
   Public numerical conversion
   ========================================================= */

/**
 * Converts an exact ratio into a public numerical value.
 *
 * The result may be a floating-point approximation.
 * It must not be used for authoritative achievement comparisons.
 */
export function goalExactRatioToNumber(
  ratio: Readonly<GoalExactRatio>,
): GoalArithmeticResult<number> {
  assertValidRatio(ratio);

  const numerator = Number(
    ratio.numerator,
  );

  const denominator = Number(
    ratio.denominator,
  );

  if (
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator)
  ) {
    return arithmeticOverflow();
  }

  const value = numerator / denominator;

  if (!Number.isFinite(value)) {
    return arithmeticOverflow();
  }

  return success(
    normalizeGoalNegativeZero(value),
  );
}

/**
 * Converts an exact ratio into percentage units.
 *
 * Example:
 * 3/4 becomes 75, not 0.75 or 7500.
 */
export function goalExactRatioToPercentage(
  ratio: Readonly<GoalExactRatio>,
): GoalArithmeticResult<number> {
  assertValidRatio(ratio);

  const percentageRatio =
    createGoalExactRatio(
      ratio.numerator * HUNDRED,
      ratio.denominator,
    );

  if (percentageRatio.status === "error") {
    return percentageRatio;
  }

  return goalExactRatioToNumber(
    percentageRatio.value,
  );
}