import { describe, expect, it } from "vitest";

import {
  convertGoalScaledValue,
} from "./goalTransitionArithmetic";

describe("convertGoalScaledValue", () => {
  it.each([
    [100, 2, 1, 200],
    [100, 1, 2, 50],
    [-100, 2, 1, -200],
    [0, 100, 1, 0],
    [Number.MAX_SAFE_INTEGER, 2, 2, Number.MAX_SAFE_INTEGER],
    [Number.MIN_SAFE_INTEGER, 2, 2, Number.MIN_SAFE_INTEGER],
  ])(
    "converts %s by %s/%s exactly",
    (value, numerator, denominator, expected) => {
      expect(
        convertGoalScaledValue(
          value,
          numerator,
          denominator,
          "reject",
        ),
      ).toEqual({
        status: "success",
        value: expected,
      });
    },
  );

  it.each([
    [5, 2, 3],
    [-5, 2, -3],
    [4, 3, 1],
    [-4, 3, -1],
    [5, 3, 2],
    [-5, 3, -2],
    [1, 3, 0],
    [-1, 3, 0],
  ])(
    "rounds %s/%s using half_up",
    (value, denominator, expected) => {
      expect(
        convertGoalScaledValue(
          value,
          1,
          denominator,
          "half_up",
        ),
      ).toEqual({
        status: "success",
        value: expected,
      });
    },
  );

  it.each([
    [5, 2],
    [-5, -2],
    [1, 0],
    [-1, 0],
  ])(
    "truncates %s toward zero",
    (value, expected) => {
      expect(
        convertGoalScaledValue(
          value,
          1,
          2,
          "toward_zero",
        ),
      ).toEqual({
        status: "success",
        value: expected,
      });
    },
  );

  it.each([1, -1, 5, -5])(
    "rejects inexact conversion of %s",
    (value) => {
      expect(
        convertGoalScaledValue(value, 1, 2, "reject"),
      ).toEqual({
        status: "error",
        errorCode: "rounding_required",
      });
    },
  );

  it.each([
    NaN,
    Infinity,
    -Infinity,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    Number.MIN_SAFE_INTEGER - 1,
  ])("rejects invalid value %s", (value) => {
    expect(
      convertGoalScaledValue(value, 1, 1, "reject"),
    ).toEqual({
      status: "error",
      errorCode: "invalid_value",
    });
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid conversion factor %s", (factor) => {
    expect(
      convertGoalScaledValue(100, factor, 1, "reject"),
    ).toEqual({
      status: "error",
      errorCode: "invalid_conversion_factor",
    });

    expect(
      convertGoalScaledValue(100, 1, factor, "reject"),
    ).toEqual({
      status: "error",
      errorCode: "invalid_conversion_factor",
    });
  });

  it.each([
    Number.MAX_SAFE_INTEGER,
    Number.MIN_SAFE_INTEGER,
  ])("rejects overflow for %s", (value) => {
    expect(
      convertGoalScaledValue(value, 2, 1, "reject"),
    ).toEqual({
      status: "error",
      errorCode: "arithmetic_overflow",
    });
  });

  it("normalizes negative zero", () => {
    const result = convertGoalScaledValue(
      -0,
      1,
      1,
      "reject",
    );

    expect(result.status).toBe("success");

    if (result.status === "success") {
      expect(Object.is(result.value, -0)).toBe(false);
    }
  });
});
