import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GoalProgressUnavailableReason,
} from "@/types/goalMeasurement";

import {
  clampGoalDisplayPercentage,
  createAvailableGoalProgress,
  createGoalProgressFromExactRatio,
  createInvalidGoalProgress,
  createUnavailableGoalProgress,
  type GoalProgressErrorCode,
} from "./goalProgressResult";

import {
  createGoalExactRatio,
  type GoalExactRatio,
} from "./goalRatio";

/* =========================================================
   Test helpers
   ========================================================= */

function ratio(
  numerator: number | bigint,
  denominator: number | bigint,
): GoalExactRatio {
  const result = createGoalExactRatio(
    BigInt(numerator),
    BigInt(denominator),
  );

  if (result.status === "error") {
    throw new Error(
      `Unexpected ratio error: ${result.errorCode}`,
    );
  }

  return result.value;
}

const NULL_PROGRESS_FIELDS = {
  rawPercentage: null,
  displayPercentage: null,
  targetReached: null,
  targetExceeded: null,
};

/* =========================================================
   Display percentage bounding
   ========================================================= */

describe("clampGoalDisplayPercentage", () => {
  it.each([
    [-1000, 0],
    [-100, 0],
    [-0.01, 0],
    [0, 0],
    [0.01, 0.01],
    [25, 25],
    [33.33333333333333, 33.33333333333333],
    [50, 50],
    [99.99, 99.99],
    [100, 100],
    [100.01, 100],
    [150, 100],
    [1000, 100],
  ])(
    "bounds %s to %s",
    (raw, expected) => {
      expect(
        clampGoalDisplayPercentage(raw),
      ).toBe(expected);
    },
  );

  it.each([
    NaN,
    Infinity,
    -Infinity,
  ])(
    "rejects nonfinite percentage %s",
    (value) => {
      expect(() =>
        clampGoalDisplayPercentage(value),
      ).toThrow(TypeError);
    },
  );

  it("normalizes negative zero", () => {
    const result =
      clampGoalDisplayPercentage(-0);

    expect(Object.is(result, 0)).toBe(true);
    expect(Object.is(result, -0)).toBe(false);
  });
});

/* =========================================================
   Unavailable progress
   ========================================================= */

describe("createUnavailableGoalProgress", () => {
  const reasons:
    GoalProgressUnavailableReason[] = [
      "no_applicable_milestones",
      "no_assessment",
      "no_observations",
      "insufficient_observations",
      "insufficient_coverage",
      "missing_component",
      "recalculation_pending",
      "data_unavailable",
    ];

  it.each(reasons)(
    "constructs unavailable progress for %s",
    (reason) => {
      expect(
        createUnavailableGoalProgress(reason),
      ).toEqual({
        status: "unavailable",
        reason,
        ...NULL_PROGRESS_FIELDS,
      });
    },
  );

  it("creates independent result objects", () => {
    const first =
      createUnavailableGoalProgress(
        "no_assessment",
      );

    const second =
      createUnavailableGoalProgress(
        "no_assessment",
      );

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });
});

/* =========================================================
   Invalid progress
   ========================================================= */

describe("createInvalidGoalProgress", () => {
  const errorCodes:
    GoalProgressErrorCode[] = [
      "invalid_configuration",
      "invalid_measurement_state",
      "incompatible_measurement",
      "arithmetic_overflow",
      "integrity_error",
    ];

  it.each(errorCodes)(
    "constructs invalid progress for %s",
    (errorCode) => {
      expect(
        createInvalidGoalProgress(errorCode),
      ).toEqual({
        status: "invalid",
        errorCode,
        ...NULL_PROGRESS_FIELDS,
      });
    },
  );

  it("creates independent result objects", () => {
    const first =
      createInvalidGoalProgress(
        "integrity_error",
      );

    const second =
      createInvalidGoalProgress(
        "integrity_error",
      );

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });
});

/* =========================================================
   Available progress
   ========================================================= */

describe("createAvailableGoalProgress", () => {
  it.each([
    [-50, 0],
    [-0.01, 0],
    [0, 0],
    [25, 25],
    [50, 50],
    [99.99, 99.99],
    [100, 100],
    [150, 100],
    [500, 100],
  ])(
    "preserves raw progress %s with display %s",
    (rawPercentage, displayPercentage) => {
      const targetReached =
        rawPercentage >= 100;

      const targetExceeded =
        rawPercentage > 100;

      expect(
        createAvailableGoalProgress({
          rawPercentage,
          targetReached,
          targetExceeded,
        }),
      ).toEqual({
        status: "available",

        rawPercentage,
        displayPercentage,

        targetReached,
        targetExceeded,
      });
    },
  );

  it("preserves fractional precision", () => {
    const rawPercentage = 100 / 3;

    expect(
      createAvailableGoalProgress({
        rawPercentage,
        targetReached: false,
        targetExceeded: false,
      }),
    ).toEqual({
      status: "available",

      rawPercentage,
      displayPercentage: rawPercentage,

      targetReached: false,
      targetExceeded: false,
    });
  });

  it("normalizes negative zero", () => {
    const result =
      createAvailableGoalProgress({
        rawPercentage: -0,
        targetReached: false,
        targetExceeded: false,
      });

    expect(result.status).toBe("available");

    expect(
      Object.is(result.rawPercentage, -0),
    ).toBe(false);

    expect(
      Object.is(result.displayPercentage, -0),
    ).toBe(false);
  });

  it.each([
    NaN,
    Infinity,
    -Infinity,
  ])(
    "rejects nonfinite raw percentage %s",
    (rawPercentage) => {
      expect(
        createAvailableGoalProgress({
          rawPercentage,
          targetReached: false,
          targetExceeded: false,
        }),
      ).toEqual({
        status: "invalid",
        errorCode: "arithmetic_overflow",
        ...NULL_PROGRESS_FIELDS,
      });
    },
  );
});

/* =========================================================
   Achievement flag consistency
   ========================================================= */

describe("achievement flag consistency", () => {
  it.each([
    [true, true],
    [true, false],
    [true, null],
    [false, false],
    [false, null],
    [null, false],
    [null, null],
  ] as const)(
    "preserves reached=%s exceeded=%s",
    (targetReached, targetExceeded) => {
      expect(
        createAvailableGoalProgress({
          rawPercentage: null,
          targetReached,
          targetExceeded,
        }),
      ).toEqual({
        status: "available",

        rawPercentage: null,
        displayPercentage: null,

        targetReached,
        targetExceeded,
      });
    },
  );

  it.each([
    [false, true],
    [null, true],
  ] as const)(
    "rejects contradictory flags %s and %s",
    (targetReached, targetExceeded) => {
      expect(() =>
        createAvailableGoalProgress({
          rawPercentage: 100,
          targetReached,
          targetExceeded,
        }),
      ).toThrow(TypeError);

      expect(() =>
        createGoalProgressFromExactRatio({
          ratio: ratio(1, 1),
          targetReached,
          targetExceeded,
        }),
      ).toThrow(TypeError);
    },
  );

  it.each([
    undefined,
    0,
    1,
    "true",
    "false",
    {},
  ])(
    "rejects malformed achievement flag %s",
    (value) => {
      const invalid =
        value as unknown as boolean;

      expect(() =>
        createAvailableGoalProgress({
          rawPercentage: 50,
          targetReached: invalid,
          targetExceeded: false,
        }),
      ).toThrow(TypeError);

      expect(() =>
        createAvailableGoalProgress({
          rawPercentage: 50,
          targetReached: false,
          targetExceeded: invalid,
        }),
      ).toThrow(TypeError);
    },
  );
});

/* =========================================================
   Independent achievement semantics
   ========================================================= */

describe("independent achievement semantics", () => {
  it("preserves achievement below 100 percent", () => {
    expect(
      createAvailableGoalProgress({
        rawPercentage: 80,
        targetReached: true,
        targetExceeded: false,
      }),
    ).toEqual({
      status: "available",

      rawPercentage: 80,
      displayPercentage: 80,

      targetReached: true,
      targetExceeded: false,
    });
  });

  it("does not infer achievement from 100 percent", () => {
    expect(
      createAvailableGoalProgress({
        rawPercentage: 100,
        targetReached: false,
        targetExceeded: false,
      }),
    ).toEqual({
      status: "available",

      rawPercentage: 100,
      displayPercentage: 100,

      targetReached: false,
      targetExceeded: false,
    });
  });

  it("preserves achievement without percentages", () => {
    expect(
      createAvailableGoalProgress({
        rawPercentage: null,
        targetReached: true,
        targetExceeded: null,
      }),
    ).toEqual({
      status: "available",

      rawPercentage: null,
      displayPercentage: null,

      targetReached: true,
      targetExceeded: null,
    });
  });

  it("supports available indeterminate progress", () => {
    expect(
      createAvailableGoalProgress({
        rawPercentage: null,
        targetReached: null,
        targetExceeded: null,
      }),
    ).toEqual({
      status: "available",
      ...NULL_PROGRESS_FIELDS,
    });
  });
});

/* =========================================================
   Exact ratio integration
   ========================================================= */

describe("createGoalProgressFromExactRatio", () => {
  it.each([
    [0, 1, 0, 0],
    [1, 4, 25, 25],
    [1, 2, 50, 50],
    [3, 4, 75, 75],
    [1, 1, 100, 100],
    [3, 2, 150, 100],
    [-1, 2, -50, 0],
    [1, 10000, 0.01, 0.01],
  ])(
    "constructs progress from %s/%s",
    (
      numerator,
      denominator,
      rawPercentage,
      displayPercentage,
    ) => {
      const targetReached =
        numerator >= denominator;

      const targetExceeded =
        numerator > denominator;

      expect(
        createGoalProgressFromExactRatio({
          ratio: ratio(
            numerator,
            denominator,
          ),
          targetReached,
          targetExceeded,
        }),
      ).toEqual({
        status: "available",

        rawPercentage,
        displayPercentage,

        targetReached,
        targetExceeded,
      });
    },
  );

  it("preserves repeating percentages", () => {
    const result =
      createGoalProgressFromExactRatio({
        ratio: ratio(1, 3),
        targetReached: false,
        targetExceeded: false,
      });

    expect(result.status).toBe("available");

    expect(
      result.rawPercentage,
    ).toBeCloseTo(100 / 3, 14);

    expect(
      result.displayPercentage,
    ).toBe(result.rawPercentage);
  });

  it("supports available progress without a ratio", () => {
    expect(
      createGoalProgressFromExactRatio({
        ratio: null,
        targetReached: true,
        targetExceeded: null,
      }),
    ).toEqual({
      status: "available",

      rawPercentage: null,
      displayPercentage: null,

      targetReached: true,
      targetExceeded: null,
    });
  });

  it("preserves exact achievement despite numerical rounding", () => {
    const large =
      BigInt(Number.MAX_SAFE_INTEGER) *
      BigInt(1000000);

    const almostComplete = ratio(
      large - BigInt(1),
      large,
    );

    const result =
      createGoalProgressFromExactRatio({
        ratio: almostComplete,
        targetReached: false,
        targetExceeded: false,
      });

    expect(result.status).toBe("available");

    expect(
      result.rawPercentage,
    ).toBeCloseTo(100, 12);

    expect(result.targetReached).toBe(false);
    expect(result.targetExceeded).toBe(false);
  });

  it("maps percentage overflow to invalid progress", () => {
    const huge =
      BigInt(10) ** BigInt(400);

    expect(
      createGoalProgressFromExactRatio({
        ratio: ratio(huge, 1),
        targetReached: true,
        targetExceeded: true,
      }),
    ).toEqual({
      status: "invalid",
      errorCode: "arithmetic_overflow",
      ...NULL_PROGRESS_FIELDS,
    });
  });

  it("does not conceal malformed internal ratios", () => {
    expect(() =>
      createGoalProgressFromExactRatio({
        ratio: {
          numerator: BigInt(1),
          denominator: BigInt(0),
        },
        targetReached: false,
        targetExceeded: false,
      }),
    ).toThrow(TypeError);
  });
});

/* =========================================================
   Result status distinctions
   ========================================================= */

describe("progress status distinctions", () => {
  it("distinguishes zero from unavailable and invalid", () => {
    const zero =
      createAvailableGoalProgress({
        rawPercentage: 0,
        targetReached: false,
        targetExceeded: false,
      });

    const unavailable =
      createUnavailableGoalProgress(
        "no_applicable_milestones",
      );

    const invalid =
      createInvalidGoalProgress(
        "invalid_measurement_state",
      );

    expect(zero.status).toBe("available");
    expect(zero.rawPercentage).toBe(0);

    expect(unavailable.status).toBe(
      "unavailable",
    );

    expect(
      unavailable.rawPercentage,
    ).toBeNull();

    expect(invalid.status).toBe("invalid");
    expect(invalid.rawPercentage).toBeNull();
  });

  it("distinguishes available null progress from unavailable", () => {
    const available =
      createAvailableGoalProgress({
        rawPercentage: null,
        targetReached: null,
        targetExceeded: null,
      });

    const unavailable =
      createUnavailableGoalProgress(
        "no_assessment",
      );

    expect(available.status).toBe(
      "available",
    );

    expect(unavailable.status).toBe(
      "unavailable",
    );

    expect(available).not.toEqual(
      unavailable,
    );
  });
});

/* =========================================================
   Immutability and determinism
   ========================================================= */

describe("progress result immutability", () => {
  it("preserves frozen available progress inputs", () => {
    const input = Object.freeze({
      rawPercentage: 150,
      targetReached: true,
      targetExceeded: true,
    });

    const original = {
      ...input,
    };

    createAvailableGoalProgress(input);

    expect(input).toEqual(original);
  });

  it("preserves frozen exact ratio inputs", () => {
    const exactRatio = Object.freeze(
      ratio(3, 7),
    );

    const input = Object.freeze({
      ratio: exactRatio,
      targetReached: false,
      targetExceeded: false,
    });

    const original = {
      ...exactRatio,
    };

    createGoalProgressFromExactRatio(input);

    expect(exactRatio).toEqual(original);
    expect(input.ratio).toBe(exactRatio);
  });

  it("produces deterministic results", () => {
    const input = Object.freeze({
      ratio: Object.freeze(ratio(3, 7)),
      targetReached: false,
      targetExceeded: false,
    });

    const expected =
      createGoalProgressFromExactRatio(input);

    for (
      let index = 0;
      index < 100;
      index++
    ) {
      expect(
        createGoalProgressFromExactRatio(input),
      ).toEqual(expected);
    }
  });
});

/* =========================================================
   Public result serialization
   ========================================================= */

describe("progress result serialization", () => {
  const results = [
    createAvailableGoalProgress({
      rawPercentage: 0,
      targetReached: false,
      targetExceeded: false,
    }),

    createAvailableGoalProgress({
      rawPercentage: null,
      targetReached: null,
      targetExceeded: null,
    }),

    createGoalProgressFromExactRatio({
      ratio: ratio(1, 3),
      targetReached: false,
      targetExceeded: false,
    }),

    createUnavailableGoalProgress(
      "missing_component",
    ),

    createInvalidGoalProgress(
      "integrity_error",
    ),
  ];

  it.each(results)(
    "serializes $status progress without BigInt",
    (result) => {
      expect(
        JSON.parse(
          JSON.stringify(result),
        ),
      ).toEqual(result);
    },
  );
});