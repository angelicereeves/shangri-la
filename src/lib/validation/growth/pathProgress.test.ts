import {
  describe,
  expect,
  it,
} from "vitest";

import {
  GROWTH_PATH_LIMITS,
  GROWTH_INITIAL_PATH_PROGRESS,
} from "@/config/growthPaths";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GROWTH_PATH_COMPLETE_PROGRESS,
} from "@/types/growth/paths";

import {
  calculateGrowthPathProgress,
  growthPathProgressSchema,
  growthPathStepCountSchema,
  growthPathProgressBasisPointsSchema,
  hasValidGrowthPathProgress,
} from "./pathProgress";

/* =========================================================
   Configuration integrity
========================================================= */

describe("Growth path configuration", () => {
  it("defines the supported path capacity", () => {
    expect(GROWTH_PATH_LIMITS.maximumSteps).toBe(200);
  });

  it.each([
    "maximumDependenciesPerStep",
    "maximumSkillAssociations",
    "maximumLearningAssociations",
    "maximumPracticeAssociations",
  ] as const)(
    "aligns %s with shared association limits",
    (key) => {
      expect(GROWTH_PATH_LIMITS[key]).toBe(
        GROWTH_VALIDATION_LIMITS.associationCount,
      );
    },
  );

  it("defines complete progress consistently", () => {
    expect(
      GROWTH_PATH_LIMITS.maximumProgressBasisPoints,
    ).toBe(GROWTH_PATH_COMPLETE_PROGRESS);

    expect(GROWTH_PATH_COMPLETE_PROGRESS).toBe(10000);
  });

  it("starts historical event sequences at one", () => {
    expect(
      GROWTH_PATH_LIMITS.initialEventSequence,
    ).toBe(1);
  });

  it("defines empty initial progress", () => {
    expect(GROWTH_INITIAL_PATH_PROGRESS).toEqual({
      totalSteps: 0,
      completedSteps: 0,
      progressBasisPoints: 0,
    });
  });

  it("protects configuration from mutation", () => {
    expect(Object.isFrozen(GROWTH_PATH_LIMITS))
      .toBe(true);

    expect(Object.isFrozen(GROWTH_INITIAL_PATH_PROGRESS))
      .toBe(true);
  });
});

/* =========================================================
   Exhaustive valid progress combinations
========================================================= */

const validCounts = Array.from(
  {
    length: GROWTH_PATH_LIMITS.maximumSteps + 1,
  },
  (_, totalSteps) =>
    Array.from(
      { length: totalSteps + 1 },
      (_, completedSteps) => ({
        completedSteps,
        totalSteps,
      }),
    ),
).flat();

describe("Growth path exact progress calculation", () => {
  it("covers every supported count combination", () => {
    expect(validCounts).toHaveLength(20301);
  });

  it.each(validCounts)(
    "calculates $completedSteps of $totalSteps steps",
    ({ completedSteps, totalSteps }) => {
      const expected =
        totalSteps === 0
          ? 0
          : Math.floor(
              (completedSteps * 10000) / totalSteps,
            );

      const actual = calculateGrowthPathProgress(
        completedSteps,
        totalSteps,
      );

      expect(actual).toBe(expected);

      expect(Number.isInteger(actual)).toBe(true);

      expect(actual).toBeGreaterThanOrEqual(0);

      expect(actual).toBeLessThanOrEqual(10000);

      expect(actual === 10000).toBe(
        totalSteps > 0 &&
        completedSteps === totalSteps,
      );

      const projection = {
        completedSteps,
        totalSteps,
        progressBasisPoints: actual,
      };

      expect(
        hasValidGrowthPathProgress(projection),
      ).toBe(true);

      expect(
        growthPathProgressSchema.safeParse(projection)
          .success,
      ).toBe(true);
    },
  );
});

/* =========================================================
   Invalid count combinations
========================================================= */

describe("Growth path invalid progress inputs", () => {
  it.each([
    [-1, 0],
    [0, -1],
    [-1, -1],
    [1, 0],
    [2, 1],
    [201, 201],
    [0, 201],
    [200, 201],
    [201, 200],
    [0.5, 1],
    [0, 1.5],
    [NaN, 1],
    [0, NaN],
    [Infinity, 1],
    [0, Infinity],
    [-Infinity, 1],
    [0, -Infinity],
    [Number.MAX_SAFE_INTEGER, 200],
    [0, Number.MAX_SAFE_INTEGER],
    [Number.MAX_SAFE_INTEGER + 1, 200],
    [0, Number.MAX_SAFE_INTEGER + 1],
  ])(
    "rejects completed=%s and total=%s",
    (completedSteps, totalSteps) => {
      expect(() =>
        calculateGrowthPathProgress(
          completedSteps,
          totalSteps,
        ),
      ).toThrow(RangeError);

      expect(
        hasValidGrowthPathProgress({
          completedSteps,
          totalSteps,
          progressBasisPoints: 0,
        }),
      ).toBe(false);
    },
  );
});

/* =========================================================
   Primitive validation
========================================================= */

describe("Growth path progress primitives", () => {
  it.each([0, 1, 100, 199, 200])(
    "accepts step count %s",
    (value) => {
      expect(
        growthPathStepCountSchema.safeParse(value)
          .success,
      ).toBe(true);
    },
  );

  it.each([
    -1,
    201,
    0.5,
    NaN,
    Infinity,
    -Infinity,
    "1",
    null,
    undefined,
    true,
    {},
    [],
  ])("rejects step count %s", (value) => {
    expect(
      growthPathStepCountSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it.each([0, 1, 3333, 6666, 9999, 10000])(
    "accepts basis points %s",
    (value) => {
      expect(
        growthPathProgressBasisPointsSchema
          .safeParse(value).success,
      ).toBe(true);
    },
  );

  it.each([
    -1,
    10001,
    0.5,
    NaN,
    Infinity,
    -Infinity,
    "10000",
    null,
    undefined,
    true,
    {},
    [],
  ])("rejects basis points %s", (value) => {
    expect(
      growthPathProgressBasisPointsSchema
        .safeParse(value).success,
    ).toBe(false);
  });
});

/* =========================================================
   Projection consistency
========================================================= */

describe("Growth path projection consistency", () => {
  it.each([
    {
      totalSteps: 0,
      completedSteps: 0,
      progressBasisPoints: 10000,
    },
    {
      totalSteps: 3,
      completedSteps: 1,
      progressBasisPoints: 3334,
    },
    {
      totalSteps: 3,
      completedSteps: 2,
      progressBasisPoints: 6667,
    },
    {
      totalSteps: 200,
      completedSteps: 199,
      progressBasisPoints: 10000,
    },
    {
      totalSteps: 1,
      completedSteps: 1,
      progressBasisPoints: 9999,
    },
    {
      totalSteps: 1,
      completedSteps: 2,
      progressBasisPoints: 10000,
    },
    {
      totalSteps: 201,
      completedSteps: 201,
      progressBasisPoints: 10000,
    },
    {
      totalSteps: 1,
      completedSteps: 0,
      progressBasisPoints: -1,
    },
    {
      totalSteps: 1,
      completedSteps: 0,
      progressBasisPoints: NaN,
    },
  ])("rejects inconsistent projection %j", (value) => {
    expect(
      hasValidGrowthPathProgress(value),
    ).toBe(false);

    expect(
      growthPathProgressSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it.each([
    "totalSteps",
    "completedSteps",
    "progressBasisPoints",
  ] as const)(
    "rejects missing field %s",
    (key) => {
      const projection: Record<string, unknown> = {
        ...GROWTH_INITIAL_PATH_PROGRESS,
      };

      delete projection[key];

      expect(
        growthPathProgressSchema.safeParse(projection)
          .success,
      ).toBe(false);
    },
  );

  it("rejects unknown projection fields", () => {
    expect(
      growthPathProgressSchema.safeParse({
        ...GROWTH_INITIAL_PATH_PROGRESS,
        unexpectedField: true,
      }).success,
    ).toBe(false);
  });

  it.each([
    null,
    undefined,
    [],
    "progress",
    0,
    true,
  ])("rejects non-object projection %s", (value) => {
    expect(
      growthPathProgressSchema.safeParse(value)
        .success,
    ).toBe(false);
  });

  it("does not mutate valid input", () => {
    const projection = Object.freeze({
      totalSteps: 3,
      completedSteps: 1,
      progressBasisPoints: 3333,
    });

    expect(
      growthPathProgressSchema.parse(projection),
    ).toEqual(projection);

    expect(
      hasValidGrowthPathProgress(projection),
    ).toBe(true);
  });
});

/* =========================================================
   Mathematical progression guarantees
========================================================= */

describe("Growth path progress guarantees", () => {
  it.each(
    Array.from(
      { length: GROWTH_PATH_LIMITS.maximumSteps },
      (_, index) => index + 1,
    ),
  )(
    "increases strictly with completion across %s steps",
    (totalSteps) => {
      let previous = -1;

      for (
        let completedSteps = 0;
        completedSteps <= totalSteps;
        completedSteps++
      ) {
        const current = calculateGrowthPathProgress(
          completedSteps,
          totalSteps,
        );

        expect(current).toBeGreaterThan(previous);

        previous = current;
      }

      expect(previous).toBe(10000);
    },
  );

  it.each([1, 2, 5, 10, 25, 50, 100])(
    "preserves equivalent completion ratios at scale %s",
    (scale) => {
      expect(
        calculateGrowthPathProgress(scale, scale * 2),
      ).toBe(5000);
    },
  );
});
