import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GrowthCareerDate,
} from "@/types/growth/career";

import {
  growthDateKeySchema,
} from "./primitives";

import {
  growthCareerYearSchema,
  growthCareerMonthSchema,
  growthCareerDateSchema,
  getGrowthCareerDateBounds,
  isGrowthCareerDateRangeValid,
} from "./careerDates";

/* =========================================================
   Test helpers
========================================================= */

function year(value: string): GrowthCareerDate {
  return {
    precision: "year",
    value,
  };
}

function month(value: string): GrowthCareerDate {
  return {
    precision: "month",
    value,
  };
}

function day(value: string): GrowthCareerDate {
  return {
    precision: "day",
    value,
  };
}

/* =========================================================
   Year validation
========================================================= */

describe("Career year validation", () => {
  it.each([
    "0001",
    "0004",
    "0099",
    "0100",
    "1000",
    "1900",
    "2000",
    "2026",
    "9999",
  ])("accepts year %s", (value) => {
    expect(
      growthCareerYearSchema.parse(value),
    ).toBe(value);
  });

  it.each([
    "",
    "0",
    "0000",
    "1",
    "99",
    "999",
    "10000",
    "-001",
    "+001",
    "20.5",
    "202A",
    "２０２４",
    " 2024",
    "2024 ",
    "2024\n",
    "2024\r",
    "2024\t",
    "2024-01",
    "2024-01-01",
    null,
    undefined,
    2024,
    true,
    {},
    [],
  ])("rejects invalid year %j", (value) => {
    expect(
      growthCareerYearSchema.safeParse(value).success,
    ).toBe(false);
  });
});

/* =========================================================
   Month validation
========================================================= */

describe("Career month validation", () => {
  it.each([
    "0001-01",
    "0001-12",
    "0099-02",
    "1900-02",
    "2000-02",
    "2024-02",
    "2026-01",
    "2026-12",
    "9999-12",
  ])("accepts month %s", (value) => {
    expect(
      growthCareerMonthSchema.parse(value),
    ).toBe(value);
  });

  it.each([
    "",
    "2024",
    "0000-01",
    "2024-00",
    "2024-13",
    "2024-99",
    "2024-1",
    "2024-001",
    "024-01",
    "10000-01",
    "-001-01",
    "2024/01",
    "2024.01",
    "2024-01-01",
    "2024-0A",
    " 2024-01",
    "2024-01 ",
    "2024-01\n",
    "2024-01\r",
    "2024-01\t",
    null,
    undefined,
    202401,
    true,
    {},
    [],
  ])("rejects invalid month %j", (value) => {
    expect(
      growthCareerMonthSchema.safeParse(value).success,
    ).toBe(false);
  });

  it.each(
    Array.from(
      { length: 12 },
      (_, index) =>
        `2026-${String(index + 1).padStart(2, "0")}`,
    ),
  )("accepts every calendar month: %s", (value) => {
    expect(
      growthCareerMonthSchema.safeParse(value).success,
    ).toBe(true);
  });
});

/* =========================================================
   Day validation
========================================================= */

describe("Career day validation", () => {
  it.each([
    "0001-01-01",
    "0004-02-29",
    "0099-12-31",
    "0400-02-29",
    "1600-02-29",
    "1900-02-28",
    "2000-02-29",
    "2024-02-29",
    "2026-04-30",
    "2026-12-31",
    "2400-02-29",
    "9999-12-31",
  ])("accepts calendar day %s", (value) => {
    expect(
      growthCareerDateSchema.parse(day(value)),
    ).toEqual(day(value));
  });

  it.each([
    "",
    "0000-01-01",
    "0001-02-29",
    "0100-02-29",
    "1700-02-29",
    "1800-02-29",
    "1900-02-29",
    "2100-02-29",
    "2200-02-29",
    "2300-02-29",
    "2023-02-29",
    "2024-02-30",
    "2024-04-31",
    "2024-06-31",
    "2024-09-31",
    "2024-11-31",
    "2024-01-00",
    "2024-01-32",
    "2024-00-01",
    "2024-13-01",
    "2024-1-01",
    "2024-01-1",
    "2024-01",
    "2024",
    "2024/01/01",
    "2024-01-01T00:00:00.000Z",
    "2024-01-01\n",
    "2024-01-01 ",
    " 2024-01-01",
    "10000-01-01",
  ])("rejects invalid calendar day %s", (value) => {
    expect(
      growthCareerDateSchema.safeParse(day(value)).success,
    ).toBe(false);
  });
});

/* =========================================================
   Strict precision-aware contracts
========================================================= */

describe("Career date contracts", () => {
  it.each([
    year("2024"),
    month("2024-06"),
    day("2024-06-15"),
  ])("preserves original precision: %j", (value) => {
    expect(
      growthCareerDateSchema.parse(value),
    ).toStrictEqual(value);
  });

  it.each([
    null,
    undefined,
    "",
    "2024",
    2024,
    true,
    [],
    {},
    { precision: "year" },
    { value: "2024" },
    { precision: "week", value: "2024-01" },
    { precision: "YEAR", value: "2024" },
    { precision: "year", value: 2024 },
    { precision: "year", value: null },
    { precision: "year", value: "2024-01" },
    { precision: "year", value: "2024-01-01" },
    { precision: "month", value: "2024" },
    { precision: "month", value: "2024-01-01" },
    { precision: "day", value: "2024" },
    { precision: "day", value: "2024-01" },
    { precision: "day", value: new Date(0) },
    {
      precision: "year",
      value: "2024",
      earliest: "2024-01-01",
    },
    {
      precision: "month",
      value: "2024-01",
      latest: "2024-01-31",
    },
    {
      precision: "day",
      value: "2024-01-01",
      timezone: "UTC",
    },
  ])("rejects malformed date contract %j", (value) => {
    expect(
      growthCareerDateSchema.safeParse(value).success,
    ).toBe(false);
  });

  it("does not mutate the supplied date", () => {
    const input = Object.freeze({
      precision: "month",
      value: "2024-06",
    } as const);

    expect(
      growthCareerDateSchema.parse(input),
    ).toEqual(input);

    expect(input).toEqual({
      precision: "month",
      value: "2024-06",
    });
  });
});

/* =========================================================
   Calendar interval bounds
========================================================= */

describe("Career date bounds", () => {
  it.each([
    "0001",
    "0099",
    "1900",
    "2000",
    "2024",
    "9999",
  ])("resolves complete year %s", (value) => {
    expect(
      getGrowthCareerDateBounds(year(value)),
    ).toEqual({
      earliest: `${value}-01-01`,
      latest: `${value}-12-31`,
    });
  });

  const monthCases = [
    ["2026-01", "31"],
    ["2026-02", "28"],
    ["2026-03", "31"],
    ["2026-04", "30"],
    ["2026-05", "31"],
    ["2026-06", "30"],
    ["2026-07", "31"],
    ["2026-08", "31"],
    ["2026-09", "30"],
    ["2026-10", "31"],
    ["2026-11", "30"],
    ["2026-12", "31"],
    ["0001-02", "28"],
    ["0004-02", "29"],
    ["0099-02", "28"],
    ["0100-02", "28"],
    ["0400-02", "29"],
    ["1600-02", "29"],
    ["1700-02", "28"],
    ["1800-02", "28"],
    ["1900-02", "28"],
    ["2000-02", "29"],
    ["2024-02", "29"],
    ["2100-02", "28"],
    ["2200-02", "28"],
    ["2300-02", "28"],
    ["2400-02", "29"],
    ["9999-12", "31"],
  ] as const;

  it.each(monthCases)(
    "resolves month %s through day %s",
    (value, finalDay) => {
      expect(
        getGrowthCareerDateBounds(month(value)),
      ).toEqual({
        earliest: `${value}-01`,
        latest: `${value}-${finalDay}`,
      });
    },
  );

  it.each([
    "0001-01-01",
    "0099-12-31",
    "2000-02-29",
    "2024-06-15",
    "9999-12-31",
  ])("preserves exact day %s", (value) => {
    expect(
      getGrowthCareerDateBounds(day(value)),
    ).toEqual({
      earliest: value,
      latest: value,
    });
  });

  it.each([
    year("0000"),
    year("10000"),
    month("2024-13"),
    month("0000-01"),
    day("1900-02-29"),
    day("2024-06-31"),
  ])("rejects invalid bounds input %j", (value) => {
    expect(() =>
      getGrowthCareerDateBounds(value),
    ).toThrow();
  });

  it("returns independent derived bounds", () => {
    const input = Object.freeze({
      precision: "month",
      value: "2024-06",
    } as const);

    const first = getGrowthCareerDateBounds(input);
    const second = getGrowthCareerDateBounds(input);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);

    expect(input).toEqual({
      precision: "month",
      value: "2024-06",
    });
  });
});

/* =========================================================
   Complete Gregorian calendar cycle
========================================================= */

describe("Career Gregorian calendar compatibility", () => {
  const calendarMonths = Array.from(
    { length: 400 * 12 },
    (_, index) => {
      const year = 2000 + Math.floor(index / 12);
      const month = (index % 12) + 1;

      return {
        year,
        month,
        value:
          `${year}-${String(month).padStart(2, "0")}`,
      };
    },
  );

  it.each(calendarMonths)(
    "resolves valid Gregorian month $value",
    ({ year: calendarYear, month: calendarMonth, value }) => {
      // Independent UTC calendar calculation.
      const expectedLastDay = new Date(
        Date.UTC(calendarYear, calendarMonth, 0),
      ).getUTCDate();

      const expectedLatest =
        `${value}-${String(expectedLastDay).padStart(2, "0")}`;

      const bounds =
        getGrowthCareerDateBounds(month(value));

      expect(bounds).toEqual({
        earliest: `${value}-01`,
        latest: expectedLatest,
      });

      expect(
        growthDateKeySchema.safeParse(
          bounds.earliest,
        ).success,
      ).toBe(true);

      expect(
        growthDateKeySchema.safeParse(
          bounds.latest,
        ).success,
      ).toBe(true);

      const impossibleDay =
        `${value}-${String(expectedLastDay + 1).padStart(2, "0")}`;

      expect(
        growthCareerDateSchema.safeParse(
          day(impossibleDay),
        ).success,
      ).toBe(false);
    },
  );

  it("contains exactly 97 leap years", () => {
    let leapYears = 0;

    for (let calendarYear = 2000;
      calendarYear < 2400;
      calendarYear += 1
    ) {
      const bounds = getGrowthCareerDateBounds(
        month(`${calendarYear}-02`),
      );

      if (bounds.latest.endsWith("-29")) {
        leapYears += 1;
      }
    }

    expect(leapYears).toBe(97);
  });
});

/* =========================================================
   All nine precision combinations
========================================================= */

describe("Career chronological compatibility", () => {
  const earlierDates = [
    year("2023"),
    month("2023-06"),
    day("2023-06-15"),
  ];

  const laterDates = [
    year("2025"),
    month("2025-06"),
    day("2025-06-15"),
  ];

  const overlappingDates = [
    year("2024"),
    month("2024-06"),
    day("2024-06-15"),
  ];

  const orderedCases = earlierDates.flatMap(
    (start) =>
      laterDates.map((end) => ({
        start,
        end,
        combination:
          `${start.precision}/${end.precision}`,
      })),
  );

  it.each(orderedCases)(
    "accepts ordered $combination ranges",
    ({ start, end }) => {
      expect(
        isGrowthCareerDateRangeValid(start, end),
      ).toBe(true);
    },
  );

  it.each(orderedCases)(
    "rejects reversed $combination ranges",
    ({ start, end }) => {
      expect(
        isGrowthCareerDateRangeValid(end, start),
      ).toBe(false);
    },
  );

  const overlapCases = overlappingDates.flatMap(
    (start) =>
      overlappingDates.map((end) => ({
        start,
        end,
        combination:
          `${start.precision}/${end.precision}`,
      })),
  );

  it.each(overlapCases)(
    "accepts overlapping $combination ranges",
    ({ start, end }) => {
      expect(
        isGrowthCareerDateRangeValid(start, end),
      ).toBe(true);
    },
  );

  const boundaryCases: Array<{
    start: GrowthCareerDate;
    end: GrowthCareerDate;
    valid: boolean;
  }> = [
    {
      start: day("2024-06-30"),
      end: month("2024-06"),
      valid: true,
    },
    {
      start: month("2024-06"),
      end: day("2024-06-01"),
      valid: true,
    },
    {
      start: day("2024-07-01"),
      end: month("2024-06"),
      valid: false,
    },
    {
      start: month("2024-06"),
      end: day("2024-05-31"),
      valid: false,
    },
    {
      start: day("2024-12-31"),
      end: year("2024"),
      valid: true,
    },
    {
      start: year("2024"),
      end: day("2024-01-01"),
      valid: true,
    },
    {
      start: day("2025-01-01"),
      end: year("2024"),
      valid: false,
    },
    {
      start: year("2024"),
      end: day("2023-12-31"),
      valid: false,
    },
    {
      start: month("2024-02"),
      end: day("2024-02-29"),
      valid: true,
    },
    {
      start: day("2024-02-29"),
      end: month("2024-02"),
      valid: true,
    },
    {
      start: day("2024-03-01"),
      end: month("2024-02"),
      valid: false,
    },
    {
      start: day("2024-06-15"),
      end: day("2024-06-14"),
      valid: false,
    },
    {
      start: day("2024-06-15"),
      end: day("2024-06-15"),
      valid: true,
    },
    {
      start: month("2024-12"),
      end: month("2024-01"),
      valid: false,
    },
    {
      start: year("0001"),
      end: year("9999"),
      valid: true,
    },
    {
      start: year("9999"),
      end: year("0001"),
      valid: false,
    },
    {
      start: day("9999-12-31"),
      end: year("9999"),
      valid: true,
    },
    {
      start: year("0001"),
      end: day("0001-01-01"),
      valid: true,
    },
  ];

  it.each(boundaryCases)(
    "evaluates boundary range $start.value to $end.value",
    ({ start, end, valid }) => {
      expect(
        isGrowthCareerDateRangeValid(start, end),
      ).toBe(valid);
    },
  );
});

/* =========================================================
   Missing dates and invalid inputs
========================================================= */

describe("Career unknown date boundaries", () => {
  it("accepts two unknown dates", () => {
    expect(
      isGrowthCareerDateRangeValid(),
    ).toBe(true);
  });

  it.each([
    year("2024"),
    month("2024-06"),
    day("2024-06-15"),
  ])("accepts unknown start with end %j", (end) => {
    expect(
      isGrowthCareerDateRangeValid(undefined, end),
    ).toBe(true);
  });

  it.each([
    year("2024"),
    month("2024-06"),
    day("2024-06-15"),
  ])("accepts unknown end with start %j", (start) => {
    expect(
      isGrowthCareerDateRangeValid(start, undefined),
    ).toBe(true);
  });

  it.each([
    year("0000"),
    month("2024-13"),
    day("2023-02-29"),
  ])("rejects invalid start even without end %j", (start) => {
    expect(() =>
      isGrowthCareerDateRangeValid(start, undefined),
    ).toThrow();
  });

  it.each([
    year("0000"),
    month("2024-13"),
    day("2023-02-29"),
  ])("rejects invalid end even without start %j", (end) => {
    expect(() =>
      isGrowthCareerDateRangeValid(undefined, end),
    ).toThrow();
  });

  it("does not mutate either chronological boundary", () => {
    const start = Object.freeze({
      precision: "year",
      value: "2024",
    } as const);

    const end = Object.freeze({
      precision: "month",
      value: "2024-06",
    } as const);

    expect(
      isGrowthCareerDateRangeValid(start, end),
    ).toBe(true);

    expect(start).toEqual({
      precision: "year",
      value: "2024",
    });

    expect(end).toEqual({
      precision: "month",
      value: "2024-06",
    });
  });
});
