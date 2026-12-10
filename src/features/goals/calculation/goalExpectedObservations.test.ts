import { describe, expect, it } from "vitest";

import {
  countGoalExpectedObservations,
} from "./goalExpectedObservations";

import type {
  GoalHistoricalAssessmentPeriod,
  GoalMaintainRangeConfiguration,
} from "./goalAssessmentPeriods";

import {
  enumerateGoalAssessmentSlots,
  shiftGoalAssessmentSlot,
  type GoalAssessmentFrequency,
} from "./goalAssessmentSlots";

/* =========================================================
   Test fixtures
   ========================================================= */

const FREQUENCIES = [
  "daily",
  "weekly",
  "monthly",
] as const;

function createPeriod(
  startDateKey: string,
  endDateKey: string,
  frequency: GoalAssessmentFrequency = "daily",
  measurementRevision = 1,
  overrides: Partial<GoalMaintainRangeConfiguration> = {},
): GoalHistoricalAssessmentPeriod {
  return {
    measurementRevision,
    startDateKey,
    endDateKey,
    configuration: {
      type: "numerical",
      mode: "maintain_range",
      unit: "kg",
      decimalPlaces: 2,
      minimum: 6000,
      maximum: 7000,
      assessmentFrequency: frequency,
      ...overrides,
    },
  };
}

function countSuccessfully(
  periods: readonly GoalHistoricalAssessmentPeriod[],
) {
  const result = countGoalExpectedObservations(
    periods,
  );

  expect(result.status).toBe("success");

  if (result.status !== "success") {
    throw new Error(result.errorCode);
  }

  return result;
}

/* =========================================================
   Basic expected observation counting
   ========================================================= */

describe("countGoalExpectedObservations", () => {
  it("returns zero for an empty assessment history", () => {
    expect(
      countGoalExpectedObservations([]),
    ).toEqual({
      status: "success",
      expectedObservationCount: 0,
      intervals: [],
    });
  });

  it.each([
    ["daily", 31],
    ["weekly", 5],
    ["monthly", 1],
  ] as const)(
    "counts December using %s assessments",
    (frequency, expected) => {
      const result = countSuccessfully([
        createPeriod(
          "2026-12-01",
          "2026-12-31",
          frequency,
        ),
      ]);

      expect(
        result.expectedObservationCount,
      ).toBe(expected);
    },
  );

  it.each(FREQUENCIES)(
    "counts a single date using %s assessments",
    (frequency) => {
      expect(
        countSuccessfully([
          createPeriod(
            "2026-12-08",
            "2026-12-08",
            frequency,
          ),
        ]).expectedObservationCount,
      ).toBe(1);
    },
  );

  it("counts partial weekly slots", () => {
    const result = countSuccessfully([
      createPeriod(
        "2026-12-06",
        "2026-12-07",
        "weekly",
      ),
    ]);

    expect(
      result.expectedObservationCount,
    ).toBe(2);

    expect(result.intervals).toEqual([
      {
        frequency: "weekly",
        firstSlotKey: "2026-11-30",
        lastSlotKey: "2026-12-07",
      },
    ]);
  });

  it("counts partial monthly slots", () => {
    const result = countSuccessfully([
      createPeriod(
        "2026-12-31",
        "2027-01-01",
        "monthly",
      ),
    ]);

    expect(
      result.expectedObservationCount,
    ).toBe(2);

    expect(result.intervals).toEqual([
      {
        frequency: "monthly",
        firstSlotKey: "2026-12-01",
        lastSlotKey: "2027-01-01",
      },
    ]);
  });
});

/* =========================================================
   Slot deduplication
   ========================================================= */

describe("expected observation deduplication", () => {
  it("counts a weekly slot once across range revisions", () => {
    const result = countSuccessfully([
      createPeriod(
        "2026-12-07",
        "2026-12-09",
        "weekly",
        1,
      ),
      createPeriod(
        "2026-12-10",
        "2026-12-13",
        "weekly",
        2,
        { minimum: 6500 },
      ),
    ]);

    expect(
      result.expectedObservationCount,
    ).toBe(1);

    expect(result.intervals).toEqual([
      {
        frequency: "weekly",
        firstSlotKey: "2026-12-07",
        lastSlotKey: "2026-12-07",
      },
    ]);
  });

  it("counts a monthly slot once across multiple revisions", () => {
    const result = countSuccessfully([
      createPeriod(
        "2026-12-01",
        "2026-12-10",
        "monthly",
        1,
      ),
      createPeriod(
        "2026-12-11",
        "2026-12-20",
        "monthly",
        2,
      ),
      createPeriod(
        "2026-12-21",
        "2026-12-31",
        "monthly",
        3,
      ),
    ]);

    expect(
      result.expectedObservationCount,
    ).toBe(1);

    expect(result.intervals).toHaveLength(1);
  });

  it.each(FREQUENCIES)(
    "deduplicates identical %s intervals",
    (frequency) => {
      const period = createPeriod(
        "2026-12-01",
        "2026-12-31",
        frequency,
      );

      expect(
        countSuccessfully([
          period,
          period,
          period,
        ]),
      ).toEqual(
        countSuccessfully([period]),
      );
    },
  );

  it("merges partially overlapping daily intervals", () => {
    const result = countSuccessfully([
      createPeriod(
        "2026-12-01",
        "2026-12-10",
      ),
      createPeriod(
        "2026-12-05",
        "2026-12-15",
      ),
    ]);

    expect(
      result.expectedObservationCount,
    ).toBe(15);

    expect(result.intervals).toEqual([
      {
        frequency: "daily",
        firstSlotKey: "2026-12-01",
        lastSlotKey: "2026-12-15",
      },
    ]);
  });

  it("merges nested intervals", () => {
    const result = countSuccessfully([
      createPeriod(
        "2026-12-01",
        "2026-12-31",
      ),
      createPeriod(
        "2026-12-05",
        "2026-12-10",
      ),
      createPeriod(
        "2026-12-15",
        "2026-12-20",
      ),
    ]);

    expect(
      result.expectedObservationCount,
    ).toBe(31);

    expect(result.intervals).toHaveLength(1);
  });

  it("merges transitively overlapping intervals", () => {
    const result = countSuccessfully([
      createPeriod(
        "2026-12-01",
        "2026-12-05",
      ),
      createPeriod(
        "2026-12-09",
        "2026-12-15",
      ),
      createPeriod(
        "2026-12-04",
        "2026-12-10",
      ),
    ]);

    expect(
      result.expectedObservationCount,
    ).toBe(15);

    expect(result.intervals).toHaveLength(1);
  });

  it("does not fill gaps between separate intervals", () => {
    const result = countSuccessfully([
      createPeriod(
        "2026-12-01",
        "2026-12-05",
      ),
      createPeriod(
        "2026-12-10",
        "2026-12-15",
      ),
    ]);

    expect(
      result.expectedObservationCount,
    ).toBe(11);

    expect(result.intervals).toHaveLength(2);
  });

  it("counts adjacent intervals without double counting", () => {
    const result = countSuccessfully([
      createPeriod(
        "2026-12-01",
        "2026-12-05",
      ),
      createPeriod(
        "2026-12-06",
        "2026-12-10",
      ),
    ]);

    expect(
      result.expectedObservationCount,
    ).toBe(10);

    expect(result.intervals).toHaveLength(2);
  });
});

/* =========================================================
   Historical frequency transitions
   ========================================================= */

describe("historical assessment frequency transitions", () => {
  it("counts daily and weekly slots independently", () => {
    const result = countSuccessfully([
      createPeriod(
        "2026-12-07",
        "2026-12-09",
        "daily",
        1,
      ),
      createPeriod(
        "2026-12-10",
        "2026-12-13",
        "weekly",
        2,
      ),
    ]);

    expect(
      result.expectedObservationCount,
    ).toBe(4);
  });

  it("keeps different frequencies with identical keys independent", () => {
    const result = countSuccessfully([
      createPeriod(
        "2026-06-01",
        "2026-06-01",
        "daily",
      ),
      createPeriod(
        "2026-06-01",
        "2026-06-01",
        "weekly",
      ),
      createPeriod(
        "2026-06-01",
        "2026-06-01",
        "monthly",
      ),
    ]);

    expect(
      result.expectedObservationCount,
    ).toBe(3);

    expect(result.intervals).toHaveLength(3);

    expect(
      result.intervals.map(
        (interval) => interval.frequency,
      ),
    ).toEqual(FREQUENCIES);
  });

  it("deduplicates a frequency resumed within the same slot", () => {
    const result = countSuccessfully([
      createPeriod(
        "2026-12-07",
        "2026-12-08",
        "weekly",
        1,
      ),
      createPeriod(
        "2026-12-09",
        "2026-12-10",
        "daily",
        2,
      ),
      createPeriod(
        "2026-12-11",
        "2026-12-13",
        "weekly",
        3,
      ),
    ]);

    expect(
      result.expectedObservationCount,
    ).toBe(3);
  });

  it("does not count inactive calendar periods", () => {
    const result = countSuccessfully([
      createPeriod(
        "2026-12-01",
        "2026-12-05",
        "daily",
        1,
      ),
      createPeriod(
        "2026-12-20",
        "2026-12-25",
        "daily",
        3,
      ),
    ]);

    expect(
      result.expectedObservationCount,
    ).toBe(11);
  });

  it("does not create additional slots for precision changes", () => {
    const result = countSuccessfully([
      createPeriod(
        "2026-12-01",
        "2026-12-15",
        "monthly",
        1,
      ),
      createPeriod(
        "2026-12-16",
        "2026-12-31",
        "monthly",
        2,
        {
          decimalPlaces: 1,
          minimum: 600,
          maximum: 700,
        },
      ),
    ]);

    expect(
      result.expectedObservationCount,
    ).toBe(1);
  });
});

/* =========================================================
   Runtime validation
   ========================================================= */

describe("expected observation input validation", () => {
  it("rejects reversed historical periods", () => {
    expect(
      countGoalExpectedObservations([
        createPeriod(
          "2026-12-31",
          "2026-12-01",
        ),
      ]),
    ).toEqual({
      status: "error",
      errorCode: "invalid_period",
    });
  });

  it.each([
    "",
    "invalid",
    "2026-02-29",
    "0000-01-01",
    "10000-01-01",
  ])("rejects invalid date %s", (date) => {
    expect(
      countGoalExpectedObservations([
        createPeriod(
          date,
          "2026-12-31",
        ),
      ]),
    ).toEqual({
      status: "error",
      errorCode: "invalid_period",
    });

    expect(
      countGoalExpectedObservations([
        createPeriod(
          "2026-01-01",
          date,
        ),
      ]),
    ).toEqual({
      status: "error",
      errorCode: "invalid_period",
    });
  });

  it.each([
    { minimum: 8000, maximum: 7000 },
    { minimum: NaN },
    { maximum: Infinity },
    { minimum: 6000.5 },
    { decimalPlaces: -1 },
    { unit: "" },
    { assessmentFrequency: "yearly" },
  ])("rejects invalid configuration %j", (overrides) => {
    const period = createPeriod(
      "2026-12-01",
      "2026-12-31",
      "daily",
      1,
      overrides as Partial<GoalMaintainRangeConfiguration>,
    );

    expect(
      countGoalExpectedObservations([period]),
    ).toEqual({
      status: "error",
      errorCode: "invalid_configuration",
    });
  });

  it("rejects invalid periods after valid periods", () => {
    expect(
      countGoalExpectedObservations([
        createPeriod(
          "2026-12-01",
          "2026-12-10",
        ),
        createPeriod(
          "invalid",
          "2026-12-31",
        ),
      ]),
    ).toEqual({
      status: "error",
      errorCode: "invalid_period",
    });
  });
});

/* =========================================================
   Calendar boundaries and large datasets
   ========================================================= */

describe("expected observation calendar boundaries", () => {
  it.each([
    ["2026-02-01", "2026-02-28", 28],
    ["2028-02-01", "2028-02-29", 29],
    ["1900-02-01", "1900-02-28", 28],
    ["2000-02-01", "2000-02-29", 29],
    ["2026-12-31", "2027-01-01", 2],
  ] as const)(
    "counts daily slots from %s to %s",
    (start, end, expected) => {
      expect(
        countSuccessfully([
          createPeriod(start, end),
        ]).expectedObservationCount,
      ).toBe(expected);
    },
  );

  it.each([
    ["daily", 3652059],
    ["weekly", Math.ceil(3652059 / 7)],
    ["monthly", 119988],
  ] as const)(
    "counts the full supported calendar using %s slots",
    (frequency, expected) => {
      const result = countSuccessfully([
        createPeriod(
          "0001-01-01",
          "9999-12-31",
          frequency,
        ),
      ]);

      expect(
        result.expectedObservationCount,
      ).toBe(expected);

      expect(result.intervals).toHaveLength(1);
    },
  );

  it("deduplicates 10000 overlapping historical periods", () => {
    const periods = Array.from(
      { length: 10000 },
      (_, index) =>
        createPeriod(
          "2026-12-01",
          "2026-12-31",
          "monthly",
          index + 1,
        ),
    );

    const result = countSuccessfully(periods);

    expect(
      result.expectedObservationCount,
    ).toBe(1);

    expect(result.intervals).toHaveLength(1);
  });

  it("counts 10000 separate daily intervals", () => {
    const periods = Array.from(
      { length: 10000 },
      (_, index) => {
        const date = shiftGoalAssessmentSlot(
          "2000-01-01",
          "daily",
          index * 2,
        );

        return createPeriod(
          date,
          date,
          "daily",
          index + 1,
        );
      },
    );

    const result = countSuccessfully(periods);

    expect(
      result.expectedObservationCount,
    ).toBe(10000);

    expect(result.intervals).toHaveLength(10000);
  });
});

/* =========================================================
   Determinism and immutability
   ========================================================= */

describe("expected observation counting purity", () => {
  it("produces deterministic results for unsorted periods", () => {
    const periods = [
      createPeriod(
        "2026-12-20",
        "2026-12-31",
        "monthly",
      ),
      createPeriod(
        "2026-12-01",
        "2026-12-10",
        "daily",
      ),
      createPeriod(
        "2026-12-05",
        "2026-12-15",
        "daily",
      ),
      createPeriod(
        "2026-12-07",
        "2026-12-13",
        "weekly",
      ),
    ];

    expect(
      countSuccessfully(periods),
    ).toEqual(
      countSuccessfully([...periods].reverse()),
    );
  });

  it("does not mutate frozen input periods", () => {
    const period = createPeriod(
      "2026-12-01",
      "2026-12-31",
      "weekly",
    );

    Object.freeze(period.configuration);
    Object.freeze(period);

    const periods = Object.freeze([period]);

    const original = JSON.stringify(periods);

    countSuccessfully(periods);

    expect(
      JSON.stringify(periods),
    ).toBe(original);
  });

  it("returns independent result arrays", () => {
    const periods = [
      createPeriod(
        "2026-12-01",
        "2026-12-31",
      ),
    ];

    const first = countSuccessfully(periods);
    const second = countSuccessfully(periods);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);

    expect(first.intervals).not.toBe(
      second.intervals,
    );

    expect(first.intervals[0]).not.toBe(
      second.intervals[0],
    );

    first.intervals.pop();

    expect(second.intervals).toHaveLength(1);
  });
});

/* =========================================================
   Enumeration consistency verification
   ========================================================= */

function countByEnumeration(
  periods: readonly GoalHistoricalAssessmentPeriod[],
): number {
  const uniqueSlots = new Set<string>();

  for (const period of periods) {
    const frequency =
      period.configuration.assessmentFrequency;

    const slots = enumerateGoalAssessmentSlots(
      {
        startDateKey: period.startDateKey,
        endDateKey: period.endDateKey,
        asOfDateKey: period.endDateKey,
      },
      frequency,
    );

    for (const slot of slots) {
      uniqueSlots.add(frequency + ":" + slot);
    }
  }

  return uniqueSlots.size;
}

describe("optimized counting consistency", () => {
  it("matches explicit enumeration across 540 generated scenarios", () => {
    let scenarios = 0;

    for (const firstFrequency of FREQUENCIES) {
      for (const secondFrequency of FREQUENCIES) {
        for (const thirdFrequency of FREQUENCIES) {
          for (let offset = 0; offset < 20; offset++) {
            const start = shiftGoalAssessmentSlot(
              "2026-12-01",
              "daily",
              offset,
            );

            const dateAt = (days: number) =>
              shiftGoalAssessmentSlot(
                start,
                "daily",
                days,
              );

            const periods = [
              createPeriod(
                dateAt(0),
                dateAt(10),
                firstFrequency,
                1,
              ),
              createPeriod(
                dateAt(5),
                dateAt(20),
                secondFrequency,
                2,
              ),
              createPeriod(
                dateAt(15),
                dateAt(35),
                thirdFrequency,
                3,
              ),
            ];

            const expected =
              countByEnumeration(periods);

            expect(
              countSuccessfully(periods)
                .expectedObservationCount,
            ).toBe(expected);

            expect(
              countSuccessfully(
                [...periods].reverse(),
              ).expectedObservationCount,
            ).toBe(expected);

            scenarios++;
          }
        }
      }
    }

    expect(scenarios).toBe(540);
  });
});
