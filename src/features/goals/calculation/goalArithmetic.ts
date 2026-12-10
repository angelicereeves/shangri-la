import {
  GOAL_VALIDATION_LIMITS,
  goalDecimalPlacesSchema,
  goalScaledValueSchema,
  goalVersionSchema,
} from "@/lib/validation/goalPrimitives";

/* =========================================================
   Arithmetic contracts
   ========================================================= */

export type GoalArithmeticRoundingMode =
  | "reject"
  | "half_up"
  | "toward_zero";

export type GoalArithmeticErrorCode =
  | "invalid_integer"
  | "invalid_scaled_value"
  | "invalid_decimal_places"
  | "invalid_conversion_factor"
  | "invalid_rounding_mode"
  | "division_by_zero"
  | "precision_loss"
  | "arithmetic_overflow"
  | "negative_total";

export type GoalArithmeticResult<T> =
  | {
      status: "success";
      value: T;
    }
  | {
      status: "error";
      errorCode: GoalArithmeticErrorCode;
    };

export interface GoalScaledConversionInput {
  readonly value: number;

  readonly sourceDecimalPlaces: number;
  readonly destinationDecimalPlaces: number;

  readonly numerator: number;
  readonly denominator: number;

  readonly roundingMode: GoalArithmeticRoundingMode;
}

/* =========================================================
   Exact integer constants
   ========================================================= */

const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
const TEN = BigInt(10);

const MAXIMUM_SCALED_VALUE = BigInt(
  GOAL_VALIDATION_LIMITS.maximumScaledValue,
);

const MINIMUM_SCALED_VALUE =
  -MAXIMUM_SCALED_VALUE;

const MAXIMUM_SAFE_INTEGER = BigInt(
  Number.MAX_SAFE_INTEGER,
);

const MINIMUM_SAFE_INTEGER =
  -MAXIMUM_SAFE_INTEGER;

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

function failure(
  errorCode: GoalArithmeticErrorCode,
): GoalArithmeticResult<never> {
  return {
    status: "error",
    errorCode,
  };
}

/* =========================================================
   Integer validation and conversion
   ========================================================= */

export function normalizeGoalNegativeZero(
  value: number,
): number {
  return value === 0 ? 0 : value;
}

export function toGoalExactInteger(
  value: unknown,
): GoalArithmeticResult<bigint> {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value)
  ) {
    return failure("invalid_integer");
  }

  return success(BigInt(value));
}

export function fromGoalExactInteger(
  value: bigint,
): GoalArithmeticResult<number> {
  if (
    value < MINIMUM_SAFE_INTEGER ||
    value > MAXIMUM_SAFE_INTEGER
  ) {
    return failure("arithmetic_overflow");
  }

  return success(
    normalizeGoalNegativeZero(Number(value)),
  );
}

export function fromGoalExactScaledValue(
  value: bigint,
): GoalArithmeticResult<number> {
  if (
    value < MINIMUM_SCALED_VALUE ||
    value > MAXIMUM_SCALED_VALUE
  ) {
    return failure("arithmetic_overflow");
  }

  return success(
    normalizeGoalNegativeZero(Number(value)),
  );
}

/* =========================================================
   Exact integer division
   ========================================================= */

export function divideGoalExactIntegers(
  numerator: bigint,
  denominator: bigint,
  roundingMode: GoalArithmeticRoundingMode,
): GoalArithmeticResult<bigint> {
  if (
    roundingMode !== "reject" &&
    roundingMode !== "half_up" &&
    roundingMode !== "toward_zero"
  ) {
    return failure("invalid_rounding_mode");
  }

  if (denominator === ZERO) {
    return failure("division_by_zero");
  }

  // Normalize the denominator before division.
  if (denominator < ZERO) {
    numerator = -numerator;
    denominator = -denominator;
  }

  const quotient = numerator / denominator;
  const remainder = numerator % denominator;

  if (remainder === ZERO) {
    return success(quotient);
  }

  if (roundingMode === "reject") {
    return failure("precision_loss");
  }

  if (roundingMode === "toward_zero") {
    return success(quotient);
  }

  const absoluteRemainder =
    remainder < ZERO
      ? -remainder
      : remainder;

  if (
    absoluteRemainder * TWO <
    denominator
  ) {
    return success(quotient);
  }

  // Half-up rounding uses ties away from zero.
  return success(
    numerator < ZERO
      ? quotient - ONE
      : quotient + ONE,
  );
}

/* =========================================================
   Scaled measurement arithmetic
   ========================================================= */

export function addGoalScaledValues(
  left: number,
  right: number,
): GoalArithmeticResult<number> {
  if (
    !goalScaledValueSchema.safeParse(left).success ||
    !goalScaledValueSchema.safeParse(right).success
  ) {
    return failure("invalid_scaled_value");
  }

  return fromGoalExactScaledValue(
    BigInt(left) + BigInt(right),
  );
}

export function subtractGoalScaledValues(
  left: number,
  right: number,
): GoalArithmeticResult<number> {
  if (
    !goalScaledValueSchema.safeParse(left).success ||
    !goalScaledValueSchema.safeParse(right).success
  ) {
    return failure("invalid_scaled_value");
  }

  return fromGoalExactScaledValue(
    BigInt(left) - BigInt(right),
  );
}

/* =========================================================
   Accumulation arithmetic
   ========================================================= */

export function addGoalAccumulationContribution(
  currentValue: number,
  amount: number,
): GoalArithmeticResult<number> {
  if (
    !goalScaledValueSchema.safeParse(currentValue)
      .success ||
    !goalScaledValueSchema.safeParse(amount)
      .success ||
    currentValue < 0 ||
    amount <= 0
  ) {
    return failure("invalid_scaled_value");
  }

  return fromGoalExactScaledValue(
    BigInt(currentValue) + BigInt(amount),
  );
}

export function subtractGoalAccumulationContribution(
  currentValue: number,
  amount: number,
): GoalArithmeticResult<number> {
  if (
    !goalScaledValueSchema.safeParse(currentValue)
      .success ||
    !goalScaledValueSchema.safeParse(amount)
      .success ||
    currentValue < 0 ||
    amount <= 0
  ) {
    return failure("invalid_scaled_value");
  }

  const result =
    BigInt(currentValue) - BigInt(amount);

  if (result < ZERO) {
    return failure("negative_total");
  }

  return fromGoalExactScaledValue(result);
}

/* =========================================================
   Decimal precision
   ========================================================= */

export function getGoalDecimalScale(
  decimalPlaces: number,
): GoalArithmeticResult<bigint> {
  if (
    !goalDecimalPlacesSchema.safeParse(decimalPlaces)
      .success
  ) {
    return failure("invalid_decimal_places");
  }

  return success(
    TEN ** BigInt(decimalPlaces),
  );
}

/* =========================================================
   Scaled measurement conversion
   ========================================================= */

export function convertGoalScaledValue(
  input: Readonly<GoalScaledConversionInput>,
): GoalArithmeticResult<number> {
  if (
    !goalScaledValueSchema.safeParse(input.value)
      .success
  ) {
    return failure("invalid_scaled_value");
  }

  const sourceScale = getGoalDecimalScale(
    input.sourceDecimalPlaces,
  );

  if (sourceScale.status === "error") {
    return sourceScale;
  }

  const destinationScale = getGoalDecimalScale(
    input.destinationDecimalPlaces,
  );

  if (destinationScale.status === "error") {
    return destinationScale;
  }

  if (
    !goalVersionSchema.safeParse(input.numerator)
      .success ||
    !goalVersionSchema.safeParse(input.denominator)
      .success
  ) {
    return failure("invalid_conversion_factor");
  }

  const numerator =
    BigInt(input.value) *
    BigInt(input.numerator) *
    destinationScale.value;

  const denominator =
    BigInt(input.denominator) *
    sourceScale.value;

  const converted = divideGoalExactIntegers(
    numerator,
    denominator,
    input.roundingMode,
  );

  if (converted.status === "error") {
    return converted;
  }

  return fromGoalExactScaledValue(
    converted.value,
  );
}