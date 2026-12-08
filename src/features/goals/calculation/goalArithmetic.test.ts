import {
  describe,
  expect,
  it,
} from "vitest";

import {
  GOAL_VALIDATION_LIMITS,
} from "@/lib/validation/goalPrimitives";

import {
  addGoalAccumulationContribution,
  addGoalScaledValues,
  convertGoalScaledValue,
  divideGoalExactIntegers,
  fromGoalExactInteger,
  fromGoalExactScaledValue,
  getGoalDecimalScale,
  normalizeGoalNegativeZero,
  subtractGoalAccumulationContribution,
  subtractGoalScaledValues,
  toGoalExactInteger,
  type GoalArithmeticRoundingMode,
  type GoalScaledConversionInput,
} from "./goalArithmetic";

const MAX =
  GOAL_VALIDATION_LIMITS.maximumScaledValue;

const SAFE_MAX = Number.MAX_SAFE_INTEGER;

const DEFAULT_CONVERSION:
  GoalScaledConversionInput = {
    value: 100,
    sourceDecimalPlaces: 0,
    destinationDecimalPlaces: 0,
    numerator: 1,
    denominator: 1,
    roundingMode: "reject",
  };

function convert(
  overrides: Partial<GoalScaledConversionInput> = {},
) {
  return convertGoalScaledValue({
    ...DEFAULT_CONVERSION,
    ...overrides,
  });
}

/* =========================================================
   Exact integer conversion
   ========================================================= */

describe("toGoalExactInteger", () => {
  it.each([
    0,
    -0,
    1,
    -1,
    MAX,
    -MAX,
    SAFE_MAX,
    -SAFE_MAX,
  ])("converts valid integer %s", (value) => {
    expect(
      toGoalExactInteger(value),
    ).toEqual({
      status: "success",
      value: BigInt(value),
    });
  });

  it.each([
    NaN,
    Infinity,
    -Infinity,
    1.5,
    -1.5,
    SAFE_MAX + 1,
    -SAFE_MAX - 1,
    "100",
    null,
    undefined,
    true,
    {},
    [],
    BigInt(1),
  ])("rejects invalid integer %s", (value) => {
    expect(
      toGoalExactInteger(value),
    ).toEqual({
      status: "error",
      errorCode: "invalid_integer",
    });
  });
});

describe("fromGoalExactInteger", () => {
  it.each([
    0,
    1,
    -1,
    SAFE_MAX,
    -SAFE_MAX,
  ])("returns safe integer %s", (value) => {
    expect(
      fromGoalExactInteger(BigInt(value)),
    ).toEqual({
      status: "success",
      value,
    });
  });

  it.each([
    BigInt(SAFE_MAX) + BigInt(1),
    -BigInt(SAFE_MAX) - BigInt(1),
    BigInt(SAFE_MAX) * BigInt(10000),
  ])("rejects unsafe integer %s", (value) => {
    expect(
      fromGoalExactInteger(value),
    ).toEqual({
      status: "error",
      errorCode: "arithmetic_overflow",
    });
  });
});

describe("fromGoalExactScaledValue", () => {
  it.each([
    0,
    1,
    -1,
    MAX,
    -MAX,
  ])("returns valid scaled value %s", (value) => {
    expect(
      fromGoalExactScaledValue(BigInt(value)),
    ).toEqual({
      status: "success",
      value,
    });
  });

  it.each([
    BigInt(MAX) + BigInt(1),
    -BigInt(MAX) - BigInt(1),
    BigInt(SAFE_MAX),
    -BigInt(SAFE_MAX),
  ])("rejects scaled overflow %s", (value) => {
    expect(
      fromGoalExactScaledValue(value),
    ).toEqual({
      status: "error",
      errorCode: "arithmetic_overflow",
    });
  });
});

describe("normalizeGoalNegativeZero", () => {
  it("normalizes negative zero", () => {
    const result =
      normalizeGoalNegativeZero(-0);

    expect(Object.is(result, 0)).toBe(true);
    expect(Object.is(result, -0)).toBe(false);
  });

  it.each([
    1,
    -1,
    MAX,
    -MAX,
  ])("preserves nonzero value %s", (value) => {
    expect(
      normalizeGoalNegativeZero(value),
    ).toBe(value);
  });
});

/* =========================================================
   Exact division and rounding
   ========================================================= */

describe("divideGoalExactIntegers", () => {
  const modes:
    GoalArithmeticRoundingMode[] = [
      "reject",
      "half_up",
      "toward_zero",
    ];

  describe.each(modes)(
    "exact division using %s",
    (mode) => {
      it.each([
        [10, 2, 5],
        [-10, 2, -5],
        [10, -2, -5],
        [-10, -2, 5],
        [0, 5, 0],
      ])(
        "divides %s by %s",
        (numerator, denominator, expected) => {
          expect(
            divideGoalExactIntegers(
              BigInt(numerator),
              BigInt(denominator),
              mode,
            ),
          ).toEqual({
            status: "success",
            value: BigInt(expected),
          });
        },
      );

      it("rejects division by zero", () => {
        expect(
          divideGoalExactIntegers(
            BigInt(10),
            BigInt(0),
            mode,
          ),
        ).toEqual({
          status: "error",
          errorCode: "division_by_zero",
        });
      });
    },
  );

  it.each([
    [1, 2],
    [-1, 2],
    [10, 3],
    [10, -3],
  ])(
    "rejects nonintegral division %s / %s",
    (numerator, denominator) => {
      expect(
        divideGoalExactIntegers(
          BigInt(numerator),
          BigInt(denominator),
          "reject",
        ),
      ).toEqual({
        status: "error",
        errorCode: "precision_loss",
      });
    },
  );

  it.each([
    [1, 2, 1],
    [-1, 2, -1],
    [3, 2, 2],
    [-3, 2, -2],
    [1, 3, 0],
    [-1, 3, 0],
    [2, 3, 1],
    [-2, 3, -1],
    [14, 10, 1],
    [15, 10, 2],
    [16, 10, 2],
    [-14, 10, -1],
    [-15, 10, -2],
    [-16, 10, -2],
    [3, -2, -2],
    [-3, -2, 2],
  ])(
    "half-up rounds %s / %s to %s",
    (numerator, denominator, expected) => {
      expect(
        divideGoalExactIntegers(
          BigInt(numerator),
          BigInt(denominator),
          "half_up",
        ),
      ).toEqual({
        status: "success",
        value: BigInt(expected),
      });
    },
  );

  it.each([
    [1, 2, 0],
    [-1, 2, 0],
    [19, 10, 1],
    [-19, 10, -1],
    [19, -10, -1],
    [-19, -10, 1],
  ])(
    "rounds %s / %s toward zero",
    (numerator, denominator, expected) => {
      expect(
        divideGoalExactIntegers(
          BigInt(numerator),
          BigInt(denominator),
          "toward_zero",
        ),
      ).toEqual({
        status: "success",
        value: BigInt(expected),
      });
    },
  );

  it("rejects unsupported rounding modes", () => {
    expect(
      divideGoalExactIntegers(
        BigInt(10),
        BigInt(2),
        "unknown" as GoalArithmeticRoundingMode,
      ),
    ).toEqual({
      status: "error",
      errorCode: "invalid_rounding_mode",
    });
  });

  it("preserves large exact intermediates", () => {
    const large =
      BigInt(SAFE_MAX) * BigInt(10000);

    expect(
      divideGoalExactIntegers(
        large,
        BigInt(10000),
        "reject",
      ),
    ).toEqual({
      status: "success",
      value: BigInt(SAFE_MAX),
    });
  });
});

/* =========================================================
   Scaled addition and subtraction
   ========================================================= */

describe("addGoalScaledValues", () => {
  it.each([
    [10, 20, 30],
    [-10, 20, 10],
    [-10, -20, -30],
    [MAX, -MAX, 0],
    [MAX - 1, 1, MAX],
    [-MAX + 1, -1, -MAX],
  ])(
    "adds %s and %s",
    (left, right, expected) => {
      expect(
        addGoalScaledValues(left, right),
      ).toEqual({
        status: "success",
        value: expected,
      });
    },
  );

  it.each([
    [MAX, 1],
    [-MAX, -1],
    [MAX, MAX],
    [-MAX, -MAX],
  ])(
    "rejects overflow from %s + %s",
    (left, right) => {
      expect(
        addGoalScaledValues(left, right),
      ).toEqual({
        status: "error",
        errorCode: "arithmetic_overflow",
      });
    },
  );
});

describe("subtractGoalScaledValues", () => {
  it.each([
    [20, 10, 10],
    [10, 20, -10],
    [-10, -20, 10],
    [MAX, MAX, 0],
    [-MAX, -MAX, 0],
    [MAX - 1, -1, MAX],
    [-MAX + 1, 1, -MAX],
  ])(
    "subtracts %s - %s",
    (left, right, expected) => {
      expect(
        subtractGoalScaledValues(left, right),
      ).toEqual({
        status: "success",
        value: expected,
      });
    },
  );

  it.each([
    [MAX, -1],
    [-MAX, 1],
    [MAX, -MAX],
    [-MAX, MAX],
  ])(
    "rejects overflow from %s - %s",
    (left, right) => {
      expect(
        subtractGoalScaledValues(left, right),
      ).toEqual({
        status: "error",
        errorCode: "arithmetic_overflow",
      });
    },
  );
});

describe.each([
  addGoalScaledValues,
  subtractGoalScaledValues,
])("scaled arithmetic input validation", (operation) => {
  it.each([
    NaN,
    Infinity,
    -Infinity,
    1.5,
    -1.5,
    MAX + 1,
    -MAX - 1,
    SAFE_MAX + 1,
  ])("rejects invalid operand %s", (value) => {
    const expected = {
      status: "error",
      errorCode: "invalid_scaled_value",
    };

    expect(
      operation(value, 1),
    ).toEqual(expected);

    expect(
      operation(1, value),
    ).toEqual(expected);
  });
});

/* =========================================================
   Accumulation arithmetic
   ========================================================= */

describe("accumulation contributions", () => {
  it("adds a contribution", () => {
    expect(
      addGoalAccumulationContribution(40, 10),
    ).toEqual({
      status: "success",
      value: 50,
    });
  });

  it("subtracts a contribution", () => {
    expect(
      subtractGoalAccumulationContribution(40, 10),
    ).toEqual({
      status: "success",
      value: 30,
    });
  });

  it("allows subtraction to exactly zero", () => {
    expect(
      subtractGoalAccumulationContribution(10, 10),
    ).toEqual({
      status: "success",
      value: 0,
    });
  });

  it("rejects negative resulting totals", () => {
    expect(
      subtractGoalAccumulationContribution(10, 11),
    ).toEqual({
      status: "error",
      errorCode: "negative_total",
    });
  });

  it("rejects accumulation overflow", () => {
    expect(
      addGoalAccumulationContribution(MAX, 1),
    ).toEqual({
      status: "error",
      errorCode: "arithmetic_overflow",
    });
  });

  it.each([
    [0, 0],
    [10, 0],
    [10, -1],
    [-1, 10],
    [NaN, 10],
    [10, Infinity],
    [10, 1.5],
    [MAX + 1, 1],
    [1, MAX + 1],
  ])(
    "rejects invalid accumulation %s and %s",
    (currentValue, amount) => {
      const expected = {
        status: "error",
        errorCode: "invalid_scaled_value",
      };

      expect(
        addGoalAccumulationContribution(
          currentValue,
          amount,
        ),
      ).toEqual(expected);

      expect(
        subtractGoalAccumulationContribution(
          currentValue,
          amount,
        ),
      ).toEqual(expected);
    },
  );
});

/* =========================================================
   Decimal scales
   ========================================================= */

describe("getGoalDecimalScale", () => {
  it.each([
    [0, 1],
    [1, 10],
    [2, 100],
    [3, 1000],
    [4, 10000],
    [5, 100000],
    [6, 1000000],
  ])(
    "returns scale for %s decimal places",
    (decimalPlaces, expected) => {
      expect(
        getGoalDecimalScale(decimalPlaces),
      ).toEqual({
        status: "success",
        value: BigInt(expected),
      });
    },
  );

  it.each([
    -1,
    7,
    1.5,
    NaN,
    Infinity,
    -Infinity,
  ])(
    "rejects invalid precision %s",
    (decimalPlaces) => {
      expect(
        getGoalDecimalScale(decimalPlaces),
      ).toEqual({
        status: "error",
        errorCode: "invalid_decimal_places",
      });
    },
  );
});

/* =========================================================
   Measurement conversion
   ========================================================= */

describe("convertGoalScaledValue", () => {
  it("supports identity conversion", () => {
    expect(convert()).toEqual({
      status: "success",
      value: 100,
    });
  });

  it("converts kilometers to meters", () => {
    expect(
      convert({
        value: 5,
        numerator: 1000,
      }),
    ).toEqual({
      status: "success",
      value: 5000,
    });
  });

  it("converts meters to kilometers", () => {
    expect(
      convert({
        value: 5000,
        denominator: 1000,
      }),
    ).toEqual({
      status: "success",
      value: 5,
    });
  });

  it("increases decimal precision", () => {
    expect(
      convert({
        value: 125,
        sourceDecimalPlaces: 1,
        destinationDecimalPlaces: 3,
      }),
    ).toEqual({
      status: "success",
      value: 12500,
    });
  });

  it("decreases decimal precision exactly", () => {
    expect(
      convert({
        value: 12500,
        sourceDecimalPlaces: 3,
        destinationDecimalPlaces: 1,
      }),
    ).toEqual({
      status: "success",
      value: 125,
    });
  });

  it("combines unit and precision conversion", () => {
    expect(
      convert({
        value: 125,
        sourceDecimalPlaces: 2,
        destinationDecimalPlaces: 1,
        numerator: 1000,
      }),
    ).toEqual({
      status: "success",
      value: 12500,
    });
  });

  it("rejects precision loss", () => {
    expect(
      convert({
        value: 125,
        sourceDecimalPlaces: 2,
        destinationDecimalPlaces: 1,
      }),
    ).toEqual({
      status: "error",
      errorCode: "precision_loss",
    });
  });

  it.each([
    [125, "half_up", 13],
    [-125, "half_up", -13],
    [124, "half_up", 12],
    [-124, "half_up", -12],
    [129, "toward_zero", 12],
    [-129, "toward_zero", -12],
    [-1, "toward_zero", 0],
  ] as const)(
    "converts %s using %s",
    (value, roundingMode, expected) => {
      expect(
        convert({
          value,
          sourceDecimalPlaces: 2,
          destinationDecimalPlaces: 1,
          roundingMode,
        }),
      ).toEqual({
        status: "success",
        value: expected,
      });
    },
  );

  it("supports large exact intermediate products", () => {
    expect(
      convert({
        value: MAX,
        sourceDecimalPlaces: 6,
        destinationDecimalPlaces: 6,
        numerator: SAFE_MAX,
        denominator: SAFE_MAX,
      }),
    ).toEqual({
      status: "success",
      value: MAX,
    });
  });

  it.each([
    MAX,
    -MAX,
  ])(
    "rejects final storage overflow for %s",
    (value) => {
      expect(
        convert({
          value,
          numerator: 2,
        }),
      ).toEqual({
        status: "error",
        errorCode: "arithmetic_overflow",
      });
    },
  );

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    SAFE_MAX + 1,
  ])(
    "rejects invalid conversion factor %s",
    (factor) => {
      const expected = {
        status: "error",
        errorCode: "invalid_conversion_factor",
      };

      expect(
        convert({
          numerator: factor,
        }),
      ).toEqual(expected);

      expect(
        convert({
          denominator: factor,
        }),
      ).toEqual(expected);
    },
  );

  it.each([
    -1,
    7,
    1.5,
    NaN,
    Infinity,
  ])(
    "rejects invalid conversion precision %s",
    (decimalPlaces) => {
      const expected = {
        status: "error",
        errorCode: "invalid_decimal_places",
      };

      expect(
        convert({
          sourceDecimalPlaces: decimalPlaces,
        }),
      ).toEqual(expected);

      expect(
        convert({
          destinationDecimalPlaces: decimalPlaces,
        }),
      ).toEqual(expected);
    },
  );

  it.each([
    NaN,
    Infinity,
    -Infinity,
    1.5,
    MAX + 1,
    -MAX - 1,
  ])(
    "rejects invalid conversion value %s",
    (value) => {
      expect(
        convert({ value }),
      ).toEqual({
        status: "error",
        errorCode: "invalid_scaled_value",
      });
    },
  );

  it("normalizes rounded negative zero", () => {
    const result = convert({
      value: -1,
      sourceDecimalPlaces: 1,
      destinationDecimalPlaces: 0,
      roundingMode: "toward_zero",
    });

    expect(result.status).toBe("success");

    if (result.status === "success") {
      expect(
        Object.is(result.value, -0),
      ).toBe(false);

      expect(result.value).toBe(0);
    }
  });

  it("does not mutate conversion inputs", () => {
    const input = Object.freeze({
      ...DEFAULT_CONVERSION,
      numerator: 2,
    });

    const original = {
      ...input,
    };

    expect(
      convertGoalScaledValue(input),
    ).toEqual({
      status: "success",
      value: 200,
    });

    expect(input).toEqual(original);
  });

  it("produces deterministic results", () => {
    const input = Object.freeze({
      ...DEFAULT_CONVERSION,
      numerator: 3,
      denominator: 7,
      roundingMode: "half_up" as const,
    });

    const expected =
      convertGoalScaledValue(input);

    for (let index = 0; index < 100; index++) {
      expect(
        convertGoalScaledValue(input),
      ).toEqual(expected);
    }
  });

  it("produces serializable public conversion results", () => {
    const result = convert({
      numerator: 2,
    });

    expect(
      JSON.parse(JSON.stringify(result)),
    ).toEqual(result);
  });
});