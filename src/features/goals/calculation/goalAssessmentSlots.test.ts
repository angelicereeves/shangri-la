import { describe, expect, it } from "vitest";

import {
  countGoalAssessmentSlots,
  enumerateGoalAssessmentSlots,
  getGoalAssessmentSlotKey,
  isGoalAssessmentSlotKey,
  shiftGoalAssessmentSlot,
  MAX_GOAL_ASSESSMENT_SLOTS,
  type GoalAssessmentFrequency,
  type GoalAssessmentPeriod,
} from "./goalAssessmentSlots";

const FREQUENCIES = [
  "daily",
  "weekly",
  "monthly",
] as const;

function createPeriod(
  startDateKey: string,
  endDateKey: string,
  asOfDateKey = endDateKey,
): GoalAssessmentPeriod {
  return {
    startDateKey,
    endDateKey,
    asOfDateKey,
  };
}

/* =========================================================
   Assessment slot normalization
   ========================================================= */

describe("getGoalAssessmentSlotKey", () => {
  it.each([
    ["2026-12-08", "2026-12-08"],
    ["2028-02-29", "2028-02-29"],
    ["2026-01-01", "2026-01-01"],
    ["2026-12-31", "2026-12-31"],
    ["0001-01-01", "0001-01-01"],
    ["9999-12-31", "9999-12-31"],
  ])("normalizes daily slot %s", (date, expected) => {
    expect(
      getGoalAssessmentSlotKey(date, "daily"),
    ).toBe(expected);
  });

  it.each([
    ["2026-12-07", "2026-12-07"],
    ["2026-12-08", "2026-12-07"],
    ["2026-12-09", "2026-12-07"],
    ["2026-12-10", "2026-12-07"],
    ["2026-12-11", "2026-12-07"],
    ["2026-12-12", "2026-12-07"],
    ["2026-12-13", "2026-12-07"],
    ["2026-12-14", "2026-12-14"],
    ["2027-01-01", "2026-12-28"],
    ["2028-02-29", "2028-02-28"],
    ["2026-03-01", "2026-02-23"],
    ["2026-11-01", "2026-10-26"],
    ["0001-01-01", "0001-01-01"],
  ])("normalizes weekly slot %s", (date, expected) => {
    expect(
      getGoalAssessmentSlotKey(date, "weekly"),
    ).toBe(expected);
  });

  it.each([
    ["2026-12-01", "2026-12-01"],
    ["2026-12-08", "2026-12-01"],
    ["2026-12-31", "2026-12-01"],
    ["2028-02-29", "2028-02-01"],
    ["2027-01-31", "2027-01-01"],
    ["2026-04-30", "2026-04-01"],
    ["0001-01-01", "0001-01-01"],
    ["9999-12-31", "9999-12-01"],
  ])("normalizes monthly slot %s", (date, expected) => {
    expect(
      getGoalAssessmentSlotKey(date, "monthly"),
    ).toBe(expected);
  });

  it.each([
    "",
    "invalid",
    "2026-2-01",
    "2026-02-29",
    "2026-02-30",
    "2026-04-31",
    "2026-13-01",
    "2026-00-01",
    "2026-01-00",
    "0000-01-01",
    "10000-01-01",
    "2026-12-08T00:00:00Z",
    " 2026-12-08",
    "2026-12-08 ",
  ])("rejects invalid date %s", (date) => {
    for (const frequency of FREQUENCIES) {
      expect(() =>
        getGoalAssessmentSlotKey(date, frequency),
      ).toThrow();
    }
  });

  it("rejects invalid frequency", () => {
    expect(() =>
      getGoalAssessmentSlotKey(
        "2026-12-08",
        "yearly" as GoalAssessmentFrequency,
      ),
    ).toThrow();
  });
});

/* =========================================================
   Canonical slot validation
   ========================================================= */

describe("isGoalAssessmentSlotKey", () => {
  it.each([
    ["2026-12-08", "daily", true],
    ["2026-12-07", "weekly", true],
    ["2026-12-08", "weekly", false],
    ["2026-12-13", "weekly", false],
    ["2026-12-01", "monthly", true],
    ["2026-12-02", "monthly", false],
    ["2028-02-29", "daily", true],
    ["2026-02-29", "daily", false],
    ["0001-01-01", "weekly", true],
    ["9999-12-31", "monthly", false],
    ["9999-12-01", "monthly", true],
  ] as const)(
    "validates %s for %s",
    (date, frequency, expected) => {
      expect(
        isGoalAssessmentSlotKey(date, frequency),
      ).toBe(expected);
    },
  );

  it.each([
    null,
    undefined,
    123,
    {},
    [],
    "",
    "invalid",
    "0000-01-01",
  ])("rejects malformed date %j", (date) => {
    expect(
      isGoalAssessmentSlotKey(date, "daily"),
    ).toBe(false);
  });

  it.each([
    null,
    undefined,
    123,
    {},
    [],
    "",
    "yearly",
    "DAILY",
  ])("rejects malformed frequency %j", (frequency) => {
    expect(
      isGoalAssessmentSlotKey(
        "2026-12-08",
        frequency,
      ),
    ).toBe(false);
  });
});

/* =========================================================
   Assessment slot arithmetic
   ========================================================= */

describe("shiftGoalAssessmentSlot", () => {
  it.each([
    ["2026-12-08", 0, "2026-12-08"],
    ["2026-12-08", 1, "2026-12-09"],
    ["2026-12-08", -1, "2026-12-07"],
    ["2026-12-31", 1, "2027-01-01"],
    ["2027-01-01", -1, "2026-12-31"],
    ["2028-02-28", 1, "2028-02-29"],
    ["2028-02-29", 1, "2028-03-01"],
    ["2027-02-28", 1, "2027-03-01"],
    ["2026-04-30", 1, "2026-05-01"],
  ] as const)(
    "shifts daily slot %s by %i",
    (date, amount, expected) => {
      expect(
        shiftGoalAssessmentSlot(date, "daily", amount),
      ).toBe(expected);
    },
  );

  it.each([
    ["2026-12-07", 0, "2026-12-07"],
    ["2026-12-07", 1, "2026-12-14"],
    ["2026-12-07", -1, "2026-11-30"],
    ["2026-12-28", 1, "2027-01-04"],
    ["2027-01-04", -1, "2026-12-28"],
    ["2028-02-28", 1, "2028-03-06"],
  ] as const)(
    "shifts weekly slot %s by %i",
    (date, amount, expected) => {
      expect(
        shiftGoalAssessmentSlot(date, "weekly", amount),
      ).toBe(expected);
    },
  );

  it.each([
    ["2026-12-01", 0, "2026-12-01"],
    ["2026-12-01", 1, "2027-01-01"],
    ["2026-12-01", -1, "2026-11-01"],
    ["2026-01-01", 12, "2027-01-01"],
    ["2026-01-01", -12, "2025-01-01"],
    ["2028-02-01", 1, "2028-03-01"],
    ["2026-01-01", 25, "2028-02-01"],
  ] as const)(
    "shifts monthly slot %s by %i",
    (date, amount, expected) => {
      expect(
        shiftGoalAssessmentSlot(date, "monthly", amount),
      ).toBe(expected);
    },
  );

  it.each([
    0.5,
    -0.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid offset %s", (amount) => {
    for (const frequency of FREQUENCIES) {
      expect(() =>
        shiftGoalAssessmentSlot(
          "2026-06-01",
          frequency,
          amount,
        ),
      ).toThrow();
    }
  });

  it("rejects noncanonical weekly slots", () => {
    expect(() =>
      shiftGoalAssessmentSlot(
        "2026-12-08",
        "weekly",
        1,
      ),
    ).toThrow();
  });

  it("rejects noncanonical monthly slots", () => {
    expect(() =>
      shiftGoalAssessmentSlot(
        "2026-12-08",
        "monthly",
        1,
      ),
    ).toThrow();
  });

  it.each(FREQUENCIES)(
    "rejects %s calendar underflow",
    (frequency) => {
      expect(() =>
        shiftGoalAssessmentSlot(
          "0001-01-01",
          frequency,
          -1,
        ),
      ).toThrow();
    },
  );

  it.each(FREQUENCIES)(
    "rejects %s calendar overflow",
    (frequency) => {
      const last = getGoalAssessmentSlotKey(
        "9999-12-31",
        frequency,
      );

      expect(() =>
        shiftGoalAssessmentSlot(last, frequency, 1),
      ).toThrow();
    },
  );

  it("rejects unsafe weekly offsets", () => {
    expect(() =>
      shiftGoalAssessmentSlot(
        "2026-12-07",
        "weekly",
        Number.MAX_SAFE_INTEGER,
      ),
    ).toThrow();
  });
});

/* =========================================================
   Assessment slot counting
   ========================================================= */

describe("countGoalAssessmentSlots", () => {
  it.each([
    ["2026-12-01", "2026-12-01", 1],
    ["2026-12-01", "2026-12-07", 7],
    ["2026-12-01", "2026-12-31", 31],
    ["2027-02-01", "2027-02-28", 28],
    ["2028-02-01", "2028-02-29", 29],
    ["2026-01-01", "2026-12-31", 365],
    ["2028-01-01", "2028-12-31", 366],
    ["2026-12-31", "2027-01-01", 2],
  ] as const)(
    "counts daily slots from %s to %s",
    (start, end, expected) => {
      expect(
        countGoalAssessmentSlots(
          createPeriod(start, end),
          "daily",
        ),
      ).toBe(expected);
    },
  );

  it.each([
    ["2026-12-07", "2026-12-13", 1],
    ["2026-12-09", "2026-12-13", 1],
    ["2026-12-13", "2026-12-14", 2],
    ["2026-12-07", "2026-12-20", 2],
    ["2026-12-28", "2027-01-03", 1],
    ["2026-12-28", "2027-01-04", 2],
  ] as const)(
    "counts weekly slots from %s to %s",
    (start, end, expected) => {
      expect(
        countGoalAssessmentSlots(
          createPeriod(start, end),
          "weekly",
        ),
      ).toBe(expected);
    },
  );

  it.each([
    ["2026-12-01", "2026-12-31", 1],
    ["2026-12-08", "2026-12-09", 1],
    ["2026-12-31", "2027-01-01", 2],
    ["2026-01-01", "2026-12-31", 12],
    ["2026-01-01", "2027-12-31", 24],
    ["2028-02-29", "2028-03-01", 2],
  ] as const)(
    "counts monthly slots from %s to %s",
    (start, end, expected) => {
      expect(
        countGoalAssessmentSlots(
          createPeriod(start, end),
          "monthly",
        ),
      ).toBe(expected);
    },
  );

  it.each(FREQUENCIES)(
    "excludes entirely future %s periods",
    (frequency) => {
      expect(
        countGoalAssessmentSlots(
          createPeriod(
            "2027-01-01",
            "2027-12-31",
            "2026-12-31",
          ),
          frequency,
        ),
      ).toBe(0);
    },
  );

  it.each([
    ["daily", 8],
    ["weekly", 2],
    ["monthly", 1],
  ] as const)(
    "truncates future %s slots",
    (frequency, expected) => {
      expect(
        countGoalAssessmentSlots(
          createPeriod(
            "2026-12-01",
            "2027-12-31",
            "2026-12-08",
          ),
          frequency,
        ),
      ).toBe(expected);
    },
  );

  it.each(FREQUENCIES)(
    "rejects reversed %s periods",
    (frequency) => {
      expect(() =>
        countGoalAssessmentSlots(
          createPeriod(
            "2026-12-31",
            "2026-12-01",
          ),
          frequency,
        ),
      ).toThrow();
    },
  );

  it.each([
    "startDateKey",
    "endDateKey",
    "asOfDateKey",
  ] as const)("validates period field %s", (field) => {
    const period = {
      ...createPeriod("2026-12-01", "2026-12-31"),
      [field]: "invalid",
    };

    expect(() =>
      countGoalAssessmentSlots(period, "daily"),
    ).toThrow();
  });

  it("counts the full supported calendar range", () => {
    const period = createPeriod(
      "0001-01-01",
      "9999-12-31",
    );

    expect(
      countGoalAssessmentSlots(period, "daily"),
    ).toBe(3_652_059);

    expect(
      countGoalAssessmentSlots(period, "monthly"),
    ).toBe(119_988);

    expect(
      countGoalAssessmentSlots(period, "weekly"),
    ).toBe(Math.ceil(3_652_059 / 7));
  });
});

/* =========================================================
   Assessment slot enumeration
   ========================================================= */

describe("enumerateGoalAssessmentSlots", () => {
  it("enumerates consecutive daily slots", () => {
    expect(
      enumerateGoalAssessmentSlots(
        createPeriod("2028-02-27", "2028-03-02"),
        "daily",
      ),
    ).toEqual([
      "2028-02-27",
      "2028-02-28",
      "2028-02-29",
      "2028-03-01",
      "2028-03-02",
    ]);
  });

  it("enumerates consecutive weekly slots", () => {
    expect(
      enumerateGoalAssessmentSlots(
        createPeriod("2026-12-09", "2027-01-05"),
        "weekly",
      ),
    ).toEqual([
      "2026-12-07",
      "2026-12-14",
      "2026-12-21",
      "2026-12-28",
      "2027-01-04",
    ]);
  });

  it("enumerates consecutive monthly slots", () => {
    expect(
      enumerateGoalAssessmentSlots(
        createPeriod("2026-11-15", "2027-02-10"),
        "monthly",
      ),
    ).toEqual([
      "2026-11-01",
      "2026-12-01",
      "2027-01-01",
      "2027-02-01",
    ]);
  });

  it.each(FREQUENCIES)(
    "returns no future %s slots",
    (frequency) => {
      expect(
        enumerateGoalAssessmentSlots(
          createPeriod(
            "2027-01-01",
            "2027-12-31",
            "2026-12-31",
          ),
          frequency,
        ),
      ).toEqual([]);
    },
  );

  it("excludes future daily slots", () => {
    expect(
      enumerateGoalAssessmentSlots(
        createPeriod(
          "2026-12-01",
          "2026-12-31",
          "2026-12-03",
        ),
        "daily",
      ),
    ).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ]);
  });

  it.each(FREQUENCIES)(
    "enforces the %s enumeration limit",
    (frequency) => {
      const first = getGoalAssessmentSlotKey(
        "2000-01-01",
        frequency,
      );

      const last = shiftGoalAssessmentSlot(
        first,
        frequency,
        MAX_GOAL_ASSESSMENT_SLOTS - 1,
      );

      expect(
        enumerateGoalAssessmentSlots(
          createPeriod(first, last),
          frequency,
        ),
      ).toHaveLength(MAX_GOAL_ASSESSMENT_SLOTS);

      const excessiveEnd = shiftGoalAssessmentSlot(
        first,
        frequency,
        MAX_GOAL_ASSESSMENT_SLOTS,
      );

      const excessivePeriod = createPeriod(
        first,
        excessiveEnd,
      );

      expect(
        countGoalAssessmentSlots(
          excessivePeriod,
          frequency,
        ),
      ).toBe(MAX_GOAL_ASSESSMENT_SLOTS + 1);

      expect(() =>
        enumerateGoalAssessmentSlots(
          excessivePeriod,
          frequency,
        ),
      ).toThrow(RangeError);
    },
  );
});

/* =========================================================
   Determinism and immutability
   ========================================================= */

describe("assessment slot purity", () => {
  it.each(FREQUENCIES)(
    "does not mutate %s period inputs",
    (frequency) => {
      const period = Object.freeze(
        createPeriod(
          "2026-01-01",
          "2026-12-31",
          "2026-06-15",
        ),
      );

      const original = { ...period };

      countGoalAssessmentSlots(period, frequency);
      enumerateGoalAssessmentSlots(period, frequency);

      expect(period).toEqual(original);
    },
  );

  it.each(FREQUENCIES)(
    "returns independent %s arrays",
    (frequency) => {
      const period = createPeriod(
        "2026-01-01",
        "2026-12-31",
      );

      const first = enumerateGoalAssessmentSlots(
        period,
        frequency,
      );

      const second = enumerateGoalAssessmentSlots(
        period,
        frequency,
      );

      expect(first).toEqual(second);
      expect(first).not.toBe(second);

      first.pop();

      expect(first.length).toBe(second.length - 1);
    },
  );
});

/* =========================================================
   Exhaustive consistency verification
   ========================================================= */

describe("assessment slot consistency", () => {
  it.each(FREQUENCIES)(
    "keeps %s counting and enumeration consistent",
    (frequency) => {
      const lengths = [
        1, 2, 7, 14, 28, 29, 30,
        31, 60, 90, 180, 365, 366,
      ];

      const startDates = [
        "2026-01-01",
        "2026-02-01",
        "2026-03-15",
        "2026-12-15",
        "2028-02-01",
        "2028-02-29",
      ];

      for (const start of startDates) {
        for (const length of lengths) {
          const end = shiftGoalAssessmentSlot(
            start,
            "daily",
            length - 1,
          );

          const period = createPeriod(start, end);

          const slots = enumerateGoalAssessmentSlots(
            period,
            frequency,
          );

          expect(slots).toHaveLength(
            countGoalAssessmentSlots(
              period,
              frequency,
            ),
          );

          expect(new Set(slots).size).toBe(
            slots.length,
          );

          expect(slots[0]).toBe(
            getGoalAssessmentSlotKey(
              start,
              frequency,
            ),
          );

          expect(slots.at(-1)).toBe(
            getGoalAssessmentSlotKey(
              end,
              frequency,
            ),
          );

          for (
            let index = 0;
            index < slots.length;
            index++
          ) {
            expect(
              isGoalAssessmentSlotKey(
                slots[index],
                frequency,
              ),
            ).toBe(true);

            if (index > 0) {
              expect(
                slots[index] > slots[index - 1],
              ).toBe(true);

              expect(
                shiftGoalAssessmentSlot(
                  slots[index - 1],
                  frequency,
                  1,
                ),
              ).toBe(slots[index]);
            }
          }
        }
      }
    },
  );
});
