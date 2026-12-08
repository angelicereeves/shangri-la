import {
  describe,
  expect,
  it,
} from "vitest";

import {
  addGoalExactRatios,
  clampGoalExactRatioToUnit,
  compareGoalExactRatios,
  createGoalExactRatio,
  createGoalExactRatioFromIntegers,
  divideGoalExactRatios,
  GOAL_ONE_RATIO,
  GOAL_ZERO_RATIO,
  goalExactRatioToNumber,
  goalExactRatioToPercentage,
  multiplyGoalExactRatios,
  subtractGoalExactRatios,
  type GoalExactRatio,
} from "./goalRatio";

import type {
  GoalArithmeticResult,
} from "./goalArithmetic";

/* =========================================================
   Test helpers
   ========================================================= */

function unwrap<T>(
  result: GoalArithmeticResult<T>,
): T {
  if (result.status === "error") {
    throw new Error(
      `Unexpected arithmetic error: ${result.errorCode}`,
    );
  }

  return result.value;
}

function ratio(
  numerator: number | bigint,
  denominator: number | bigint,
): GoalExactRatio {
  return unwrap(
    createGoalExactRatio(
      BigInt(numerator),
      BigInt(denominator),
    ),
  );
}

/* =========================================================
   Ratio construction
   ========================================================= */

describe("createGoalExactRatio", () => {
  it.each([
    [1, 2, 1, 2],
    [2, 4, 1, 2],
    [6, 9, 2, 3],
    [10, 5, 2, 1],
    [-2, 4, -1, 2],
    [2, -4, -1, 2],
    [-2, -4, 1, 2],
    [0, 5, 0, 1],
    [0, -5, 0, 1],
    [10000, 10000, 1, 1],
  ])(
    "normalizes %s/%s to %s/%s",
    (
      numerator,
      denominator,
      expectedNumerator,
      expectedDenominator,
    ) => {
      expect(
        createGoalExactRatio(
          BigInt(numerator),
          BigInt(denominator),
        ),
      ).toEqual({
        status: "success",
        value: {
          numerator: BigInt(
            expectedNumerator,
          ),
          denominator: BigInt(
            expectedDenominator,
          ),
        },
      });
    },
  );

  it.each([0, 1, -1])(
    "rejects zero denominator for numerator %s",
    (numerator) => {
      expect(
        createGoalExactRatio(
          BigInt(numerator),
          BigInt(0),
        ),
      ).toEqual({
        status: "error",
        errorCode: "division_by_zero",
      });
    },
  );

  it("reduces large exact integers", () => {
    const factor =
      BigInt(Number.MAX_SAFE_INTEGER) *
      BigInt(1000000);

    expect(
      ratio(
        factor * BigInt(3),
        factor * BigInt(7),
      ),
    ).toEqual(ratio(3, 7));
  });
});

describe(
  "createGoalExactRatioFromIntegers",
  () => {
    it.each([
      [1, 2],
      [-1, 2],
      [1, -2],
      [0, 2],
      [
        Number.MAX_SAFE_INTEGER,
        Number.MAX_SAFE_INTEGER,
      ],
    ])(
      "constructs ratio from %s and %s",
      (numerator, denominator) => {
        expect(
          createGoalExactRatioFromIntegers(
            numerator,
            denominator,
          ),
        ).toEqual({
          status: "success",
          value: ratio(
            numerator,
            denominator,
          ),
        });
      },
    );

    it.each([
      NaN,
      Infinity,
      -Infinity,
      1.5,
      -1.5,
      Number.MAX_SAFE_INTEGER + 1,
      -Number.MAX_SAFE_INTEGER - 1,
    ])(
      "rejects invalid integer %s",
      (value) => {
        const expected = {
          status: "error",
          errorCode: "invalid_integer",
        };

        expect(
          createGoalExactRatioFromIntegers(
            value,
            1,
          ),
        ).toEqual(expected);

        expect(
          createGoalExactRatioFromIntegers(
            1,
            value,
          ),
        ).toEqual(expected);
      },
    );

    it("rejects a zero denominator", () => {
      expect(
        createGoalExactRatioFromIntegers(
          1,
          0,
        ),
      ).toEqual({
        status: "error",
        errorCode: "division_by_zero",
      });
    });
  },
);

/* =========================================================
   Common ratios
   ========================================================= */

describe("common goal ratios", () => {
  it("defines canonical zero", () => {
    expect(GOAL_ZERO_RATIO).toEqual(
      ratio(0, 1),
    );
  });

  it("defines canonical one", () => {
    expect(GOAL_ONE_RATIO).toEqual(
      ratio(1, 1),
    );
  });

  it("protects shared constants", () => {
    expect(
      Object.isFrozen(GOAL_ZERO_RATIO),
    ).toBe(true);

    expect(
      Object.isFrozen(GOAL_ONE_RATIO),
    ).toBe(true);
  });
});

/* =========================================================
   Addition
   ========================================================= */

describe("addGoalExactRatios", () => {
  it.each([
    [1, 2, 1, 2, 1, 1],
    [1, 3, 1, 6, 1, 2],
    [1, 3, 1, 7, 10, 21],
    [-1, 2, 1, 2, 0, 1],
    [-1, 3, -1, 6, -1, 2],
    [0, 1, 3, 7, 3, 7],
    [3, 2, 5, 2, 4, 1],
  ])(
    "adds %s/%s and %s/%s",
    (a, b, c, d, e, f) => {
      expect(
        unwrap(
          addGoalExactRatios(
            ratio(a, b),
            ratio(c, d),
          ),
        ),
      ).toEqual(ratio(e, f));
    },
  );
});

/* =========================================================
   Subtraction
   ========================================================= */

describe("subtractGoalExactRatios", () => {
  it.each([
    [1, 2, 1, 2, 0, 1],
    [3, 4, 1, 4, 1, 2],
    [1, 3, 1, 2, -1, 6],
    [-1, 3, -1, 2, 1, 6],
    [0, 1, 3, 7, -3, 7],
    [5, 2, 1, 2, 2, 1],
    [1, 3, 1, 7, 4, 21],
  ])(
    "subtracts %s/%s and %s/%s",
    (a, b, c, d, e, f) => {
      expect(
        unwrap(
          subtractGoalExactRatios(
            ratio(a, b),
            ratio(c, d),
          ),
        ),
      ).toEqual(ratio(e, f));
    },
  );
});

/* =========================================================
   Multiplication
   ========================================================= */

describe("multiplyGoalExactRatios", () => {
  it.each([
    [1, 2, 1, 2, 1, 4],
    [2, 3, 3, 4, 1, 2],
    [-2, 3, 3, 4, -1, 2],
    [-2, 3, -3, 4, 1, 2],
    [0, 1, 3, 7, 0, 1],
    [3, 7, 0, 1, 0, 1],
    [5, 2, 4, 5, 2, 1],
    [1, 3, 3, 10, 1, 10],
  ])(
    "multiplies %s/%s and %s/%s",
    (a, b, c, d, e, f) => {
      expect(
        unwrap(
          multiplyGoalExactRatios(
            ratio(a, b),
            ratio(c, d),
          ),
        ),
      ).toEqual(ratio(e, f));
    },
  );

  it("cross-cancels large exact values", () => {
    const large =
      BigInt(Number.MAX_SAFE_INTEGER) *
      BigInt(1000000);

    expect(
      unwrap(
        multiplyGoalExactRatios(
          ratio(large, 3),
          ratio(3, large),
        ),
      ),
    ).toEqual(GOAL_ONE_RATIO);
  });
});

/* =========================================================
   Division
   ========================================================= */

describe("divideGoalExactRatios", () => {
  it.each([
    [1, 2, 1, 2, 1, 1],
    [2, 3, 4, 5, 5, 6],
    [-2, 3, 4, 5, -5, 6],
    [2, 3, -4, 5, -5, 6],
    [-2, 3, -4, 5, 5, 6],
    [0, 1, 3, 7, 0, 1],
    [1, 3, 2, 3, 1, 2],
  ])(
    "divides %s/%s by %s/%s",
    (a, b, c, d, e, f) => {
      expect(
        unwrap(
          divideGoalExactRatios(
            ratio(a, b),
            ratio(c, d),
          ),
        ),
      ).toEqual(ratio(e, f));
    },
  );

  it.each([
    ratio(1, 2),
    ratio(-1, 2),
    GOAL_ZERO_RATIO,
  ])(
    "rejects division by a zero ratio",
    (value) => {
      expect(
        divideGoalExactRatios(
          value,
          GOAL_ZERO_RATIO,
        ),
      ).toEqual({
        status: "error",
        errorCode: "division_by_zero",
      });
    },
  );
});

/* =========================================================
   Exact comparison
   ========================================================= */

describe("compareGoalExactRatios", () => {
  it.each([
    [1, 2, 1, 2, 0],
    [1, 2, 2, 4, 0],
    [1, 3, 1, 2, -1],
    [1, 2, 1, 3, 1],
    [-1, 2, 0, 1, -1],
    [0, 1, -1, 2, 1],
    [-1, 2, -1, 3, -1],
    [-1, 3, -1, 2, 1],
    [3, 2, 1, 1, 1],
    [1, 1, 3, 2, -1],
  ])(
    "compares %s/%s with %s/%s",
    (a, b, c, d, expected) => {
      expect(
        compareGoalExactRatios(
          ratio(a, b),
          ratio(c, d),
        ),
      ).toBe(expected);
    },
  );

  it("distinguishes values lost by floating-point rounding", () => {
    const large =
      BigInt(Number.MAX_SAFE_INTEGER) *
      BigInt(1000000);

    const almostOne = ratio(
      large - BigInt(1),
      large,
    );

    expect(
      compareGoalExactRatios(
        almostOne,
        GOAL_ONE_RATIO,
      ),
    ).toBe(-1);

    expect(
      unwrap(
        goalExactRatioToNumber(
          almostOne,
        ),
      ),
    ).toBe(1);
  });

  it("compares large ratios exactly", () => {
    const large =
      BigInt(Number.MAX_SAFE_INTEGER) *
      BigInt(1000000);

    expect(
      compareGoalExactRatios(
        ratio(
          large + BigInt(1),
          large,
        ),
        GOAL_ONE_RATIO,
      ),
    ).toBe(1);
  });
});

/* =========================================================
   Unit interval bounding
   ========================================================= */

describe("clampGoalExactRatioToUnit", () => {
  it.each([
    [-5, 2, 0, 1],
    [-1, 100, 0, 1],
    [0, 1, 0, 1],
    [1, 3, 1, 3],
    [1, 2, 1, 2],
    [9999, 10000, 9999, 10000],
    [1, 1, 1, 1],
    [10001, 10000, 1, 1],
    [5, 2, 1, 1],
  ])(
    "bounds %s/%s to %s/%s",
    (a, b, c, d) => {
      expect(
        clampGoalExactRatioToUnit(
          ratio(a, b),
        ),
      ).toEqual(ratio(c, d));
    },
  );
});

/* =========================================================
   Public numerical conversion
   ========================================================= */

describe("goalExactRatioToNumber", () => {
  it.each([
    [0, 1, 0],
    [1, 1, 1],
    [1, 2, 0.5],
    [3, 4, 0.75],
    [-1, 2, -0.5],
    [3, 2, 1.5],
    [1, 8, 0.125],
  ])(
    "converts %s/%s to %s",
    (a, b, expected) => {
      expect(
        goalExactRatioToNumber(
          ratio(a, b),
        ),
      ).toEqual({
        status: "success",
        value: expected,
      });
    },
  );

  it("preserves repeating fractions approximately", () => {
    expect(
      unwrap(
        goalExactRatioToNumber(
          ratio(1, 3),
        ),
      ),
    ).toBeCloseTo(1 / 3, 15);
  });

  it("rejects nonfinite numerical conversion", () => {
    const huge =
      BigInt(10) ** BigInt(400);

    expect(
      goalExactRatioToNumber(
        ratio(huge, 1),
      ),
    ).toEqual({
      status: "error",
      errorCode: "arithmetic_overflow",
    });
  });
});

describe("goalExactRatioToPercentage", () => {
  it.each([
    [0, 1, 0],
    [1, 1, 100],
    [1, 2, 50],
    [3, 4, 75],
    [1, 8, 12.5],
    [1, 10000, 0.01],
    [-1, 2, -50],
    [3, 2, 150],
    [5, 1, 500],
  ])(
    "converts %s/%s to %s percent",
    (a, b, expected) => {
      expect(
        goalExactRatioToPercentage(
          ratio(a, b),
        ),
      ).toEqual({
        status: "success",
        value: expected,
      });
    },
  );

  it("does not round repeating percentages", () => {
    expect(
      unwrap(
        goalExactRatioToPercentage(
          ratio(1, 3),
        ),
      ),
    ).toBeCloseTo(100 / 3, 14);
  });

  it("normalizes zero", () => {
    const result = unwrap(
      goalExactRatioToPercentage(
        ratio(0, -1),
      ),
    );

    expect(
      Object.is(result, -0),
    ).toBe(false);

    expect(result).toBe(0);
  });

  it("rejects percentage overflow", () => {
    const huge =
      BigInt(10) ** BigInt(308);

    expect(
      goalExactRatioToPercentage(
        ratio(huge, 1),
      ),
    ).toEqual({
      status: "error",
      errorCode: "arithmetic_overflow",
    });
  });
});

/* =========================================================
   Internal invariant enforcement
   ========================================================= */

describe("internal ratio validation", () => {
  const malformedRatios:
    GoalExactRatio[] = [
      {
        numerator: BigInt(1),
        denominator: BigInt(0),
      },
      {
        numerator: BigInt(1),
        denominator: BigInt(-1),
      },
      {
        numerator: 1 as unknown as bigint,
        denominator: BigInt(1),
      },
      {
        numerator: BigInt(1),
        denominator: 1 as unknown as bigint,
      },
    ];

  it.each(malformedRatios)(
    "rejects malformed internal ratios",
    (invalid) => {
      const valid = ratio(1, 2);

      expect(() =>
        addGoalExactRatios(invalid, valid),
      ).toThrow(TypeError);

      expect(() =>
        addGoalExactRatios(valid, invalid),
      ).toThrow(TypeError);

      expect(() =>
        subtractGoalExactRatios(invalid, valid),
      ).toThrow(TypeError);

      expect(() =>
        subtractGoalExactRatios(valid, invalid),
      ).toThrow(TypeError);

      expect(() =>
        multiplyGoalExactRatios(invalid, valid),
      ).toThrow(TypeError);

      expect(() =>
        multiplyGoalExactRatios(valid, invalid),
      ).toThrow(TypeError);

      expect(() =>
        divideGoalExactRatios(invalid, valid),
      ).toThrow(TypeError);

      expect(() =>
        divideGoalExactRatios(valid, invalid),
      ).toThrow(TypeError);

      expect(() =>
        compareGoalExactRatios(invalid, valid),
      ).toThrow(TypeError);

      expect(() =>
        compareGoalExactRatios(valid, invalid),
      ).toThrow(TypeError);

      expect(() =>
        clampGoalExactRatioToUnit(invalid),
      ).toThrow(TypeError);

      expect(() =>
        goalExactRatioToNumber(invalid),
      ).toThrow(TypeError);

      expect(() =>
        goalExactRatioToPercentage(invalid),
      ).toThrow(TypeError);
    },
  );
});

/* =========================================================
   Calculation integration
   ========================================================= */

describe("exact ratio calculation integration", () => {
  it("calculates exact weighted hybrid progress", () => {
    const milestoneProgress =
      ratio(1, 3);

    const milestoneWeight =
      ratio(3000, 10000);

    const secondaryProgress =
      ratio(1, 2);

    const secondaryWeight =
      ratio(7000, 10000);

    const milestoneContribution =
      unwrap(
        multiplyGoalExactRatios(
          milestoneProgress,
          milestoneWeight,
        ),
      );

    const secondaryContribution =
      unwrap(
        multiplyGoalExactRatios(
          secondaryProgress,
          secondaryWeight,
        ),
      );

    const combined = unwrap(
      addGoalExactRatios(
        milestoneContribution,
        secondaryContribution,
      ),
    );

    expect(combined).toEqual(
      ratio(9, 20),
    );

    expect(
      unwrap(
        goalExactRatioToPercentage(
          combined,
        ),
      ),
    ).toBe(45);
  });

  it("supports directional differences beyond storage limits", () => {
    const baseline =
      BigInt(-1000000000000);

    const target =
      BigInt(1000000000000);

    const current =
      BigInt(0);

    const progress = ratio(
      current - baseline,
      target - baseline,
    );

    expect(progress).toEqual(
      ratio(1, 2),
    );
  });

  it("supports exact assessment threshold comparisons", () => {
    const coverage = ratio(4, 5);

    const threshold =
      ratio(8000, 10000);

    expect(
      compareGoalExactRatios(
        coverage,
        threshold,
      ),
    ).toBe(0);

    expect(
      compareGoalExactRatios(
        ratio(7999, 10000),
        threshold,
      ),
    ).toBe(-1);
  });

  it("preserves exact repeated fractional additions", () => {
    let total = ratio(0, 1);

    const contribution =
      ratio(1, 1000);

    for (
      let index = 0;
      index < 1000;
      index++
    ) {
      total = unwrap(
        addGoalExactRatios(
          total,
          contribution,
        ),
      );
    }

    expect(total).toEqual(
      GOAL_ONE_RATIO,
    );
  });
});

/* =========================================================
   Immutability and determinism
   ========================================================= */

describe("ratio immutability", () => {
  it("preserves frozen input ratios", () => {
    const left = Object.freeze(
      ratio(2, 3),
    );

    const right = Object.freeze(
      ratio(3, 7),
    );

    const originalLeft = {
      ...left,
    };

    const originalRight = {
      ...right,
    };

    addGoalExactRatios(left, right);
    subtractGoalExactRatios(left, right);
    multiplyGoalExactRatios(left, right);
    divideGoalExactRatios(left, right);
    compareGoalExactRatios(left, right);
    clampGoalExactRatioToUnit(left);
    goalExactRatioToNumber(left);
    goalExactRatioToPercentage(left);

    expect(left).toEqual(originalLeft);
    expect(right).toEqual(originalRight);
  });

  it("does not expose mutable shared zero constants", () => {
    const result =
      clampGoalExactRatioToUnit(
        ratio(-1, 2),
      );

    expect(result).toEqual(
      GOAL_ZERO_RATIO,
    );

    expect(result).not.toBe(
      GOAL_ZERO_RATIO,
    );
  });

  it("does not expose mutable shared one constants", () => {
    const result =
      clampGoalExactRatioToUnit(
        ratio(2, 1),
      );

    expect(result).toEqual(
      GOAL_ONE_RATIO,
    );

    expect(result).not.toBe(
      GOAL_ONE_RATIO,
    );
  });

  it("produces deterministic arithmetic results", () => {
    const left = ratio(13, 17);
    const right = ratio(19, 23);

    const expected =
      multiplyGoalExactRatios(
        left,
        right,
      );

    for (
      let index = 0;
      index < 100;
      index++
    ) {
      expect(
        multiplyGoalExactRatios(
          left,
          right,
        ),
      ).toEqual(expected);
    }
  });

  it("produces serializable public numerical results", () => {
    const result =
      goalExactRatioToPercentage(
        ratio(3, 4),
      );

    expect(
      JSON.parse(
        JSON.stringify(result),
      ),
    ).toEqual(result);
  });
});