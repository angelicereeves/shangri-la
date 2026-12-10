export type GoalTransitionRoundingMode =
  | "reject"
  | "half_up"
  | "toward_zero";

export type GoalTransitionArithmeticResult =
  | {
      status: "success";
      value: number;
    }
  | {
      status: "error";
      errorCode:
        | "invalid_value"
        | "invalid_conversion_factor"
        | "invalid_rounding_mode"
        | "rounding_required"
        | "arithmetic_overflow";
    };

export function convertGoalScaledValue(
  value: number,
  numerator: number,
  denominator: number,
  roundingMode: GoalTransitionRoundingMode,
): GoalTransitionArithmeticResult {
  if (!Number.isSafeInteger(value)) {
    return {
      status: "error",
      errorCode: "invalid_value",
    };
  }

  if (
    !Number.isSafeInteger(numerator) ||
    !Number.isSafeInteger(denominator) ||
    numerator <= 0 ||
    denominator <= 0
  ) {
    return {
      status: "error",
      errorCode: "invalid_conversion_factor",
    };
  }

  if (
    roundingMode !== "reject" &&
    roundingMode !== "half_up" &&
    roundingMode !== "toward_zero"
  ) {
    return {
      status: "error",
      errorCode: "invalid_rounding_mode",
    };
  }

  const dividend = BigInt(value) * BigInt(numerator);
  const divisor = BigInt(denominator);

  let quotient = dividend / divisor;
  const remainder = dividend % divisor;

  if (remainder !== BigInt(0)) {
    switch (roundingMode) {
      case "reject":
        return {
          status: "error",
          errorCode: "rounding_required",
        };

      case "toward_zero":
        break;

      case "half_up": {
        const absoluteRemainder =
          remainder < BigInt(0) ? -remainder : remainder;

        if (absoluteRemainder * BigInt(2) >= divisor) {
          quotient += dividend < BigInt(0) ? -BigInt(1) : BigInt(1);
        }

        break;
      }
    }
  }

  if (
    quotient > BigInt(Number.MAX_SAFE_INTEGER) ||
    quotient < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    return {
      status: "error",
      errorCode: "arithmetic_overflow",
    };
  }

  return {
    status: "success",
    value: quotient === BigInt(0) ? 0 : Number(quotient),
  };
}
