import {
  describe,
  expect,
  it,
} from "vitest";

import {
  habitDateToUTC,
  utcToHabitDate,
  shiftHabitDate,
  getHabitDateDifference,
  getHabitDayOfWeek,
  isHabitDateWithinRange,
  getHabitWeekStart,
  getHabitWeekEnd,
  getHabitWeekRange,
  getHabitMonthStart,
  getHabitMonthEnd,
  getHabitMonthRange,
  shiftHabitMonth,
  enumerateHabitDates,
  getHabitWeekDates,
  getHabitMonthDates,
  getHabitCalendarPeriodState,
} from "./calendar";

describe("Habit calendar utilities", () => {
  describe("Calendar date conversion", () => {
    it("converts a date key into a UTC date", () => {
      expect(
        habitDateToUTC("2026-12-04").toISOString()
      ).toBe("2026-12-04T00:00:00.000Z");
    });

    it("converts a UTC date into a date key", () => {
      expect(
        utcToHabitDate(
          new Date("2026-12-04T18:30:00.000Z")
        )
      ).toBe("2026-12-04");
    });

    it("rejects an impossible calendar date", () => {
      expect(() =>
        habitDateToUTC("2026-02-30")
      ).toThrow();
    });

    it("rejects an invalid date object", () => {
      expect(() =>
        utcToHabitDate(new Date("invalid"))
      ).toThrow();
    });

    it("accepts February 29 during a leap year", () => {
      expect(
        habitDateToUTC("2028-02-29").toISOString()
      ).toBe("2028-02-29T00:00:00.000Z");
    });

    it("rejects February 29 during a non-leap year", () => {
      expect(() =>
        habitDateToUTC("2026-02-29")
      ).toThrow();
    });
  });

  describe("Calendar date arithmetic", () => {
    it("shifts forward one day", () => {
      expect(
        shiftHabitDate("2026-12-04", 1)
      ).toBe("2026-12-05");
    });

    it("shifts backward one day", () => {
      expect(
        shiftHabitDate("2026-12-04", -1)
      ).toBe("2026-12-03");
    });

    it("crosses a month boundary", () => {
      expect(
        shiftHabitDate("2026-11-30", 1)
      ).toBe("2026-12-01");
    });

    it("crosses a year boundary", () => {
      expect(
        shiftHabitDate("2026-12-31", 1)
      ).toBe("2027-01-01");
    });

    it("crosses a year boundary backward", () => {
      expect(
        shiftHabitDate("2027-01-01", -1)
      ).toBe("2026-12-31");
    });

    it("handles leap-year February", () => {
      expect(
        shiftHabitDate("2028-02-28", 1)
      ).toBe("2028-02-29");

      expect(
        shiftHabitDate("2028-02-29", 1)
      ).toBe("2028-03-01");
    });

    it("handles non-leap-year February", () => {
      expect(
        shiftHabitDate("2026-02-28", 1)
      ).toBe("2026-03-01");
    });

    it("rejects fractional day offsets", () => {
      expect(() =>
        shiftHabitDate("2026-12-04", 1.5)
      ).toThrow();
    });

    it("preserves calendar arithmetic across daylight saving transitions", () => {
      expect(
        shiftHabitDate("2026-03-28", 2)
      ).toBe("2026-03-30");

      expect(
        getHabitDateDifference(
          "2026-03-28",
          "2026-03-30"
        )
      ).toBe(2);
    });
  });

  describe("Calendar date differences", () => {
    it("calculates positive differences", () => {
      expect(
        getHabitDateDifference(
          "2026-12-01",
          "2026-12-04"
        )
      ).toBe(3);
    });

    it("calculates negative differences", () => {
      expect(
        getHabitDateDifference(
          "2026-12-04",
          "2026-12-01"
        )
      ).toBe(-3);
    });

    it("returns zero for identical dates", () => {
      expect(
        getHabitDateDifference(
          "2026-12-04",
          "2026-12-04"
        )
      ).toBe(0);
    });

    it("calculates differences across years", () => {
      expect(
        getHabitDateDifference(
          "2026-12-31",
          "2027-01-02"
        )
      ).toBe(2);
    });
  });

  describe("Weekday resolution", () => {
    it.each([
      ["2026-11-30", "monday"],
      ["2026-12-01", "tuesday"],
      ["2026-12-02", "wednesday"],
      ["2026-12-03", "thursday"],
      ["2026-12-04", "friday"],
      ["2026-12-05", "saturday"],
      ["2026-12-06", "sunday"],
    ] as const)(
      "resolves %s as %s",
      (dateKey, expectedDay) => {
        expect(
          getHabitDayOfWeek(dateKey)
        ).toBe(expectedDay);
      }
    );
  });

  describe("Date range comparisons", () => {
    it("includes the starting boundary", () => {
      expect(
        isHabitDateWithinRange(
          "2026-12-01",
          "2026-12-01",
          "2026-12-31"
        )
      ).toBe(true);
    });

    it("includes the ending boundary", () => {
      expect(
        isHabitDateWithinRange(
          "2026-12-31",
          "2026-12-01",
          "2026-12-31"
        )
      ).toBe(true);
    });

    it("excludes dates before the start", () => {
      expect(
        isHabitDateWithinRange(
          "2026-11-30",
          "2026-12-01",
          "2026-12-31"
        )
      ).toBe(false);
    });

    it("excludes dates after the end", () => {
      expect(
        isHabitDateWithinRange(
          "2027-01-01",
          "2026-12-01",
          "2026-12-31"
        )
      ).toBe(false);
    });

    it("supports open-ended ranges", () => {
      expect(
        isHabitDateWithinRange(
          "2030-01-01",
          "2026-12-01",
          null
        )
      ).toBe(true);
    });
  });

  describe("Weekly boundaries", () => {
    it("defaults to Monday as the week start", () => {
      expect(
        getHabitWeekStart("2026-12-04")
      ).toBe("2026-11-30");
    });

    it("supports Sunday as the week start", () => {
      expect(
        getHabitWeekStart(
          "2026-12-04",
          "sunday"
        )
      ).toBe("2026-11-29");
    });

    it("supports Saturday as the week start", () => {
      expect(
        getHabitWeekStart(
          "2026-12-04",
          "saturday"
        )
      ).toBe("2026-11-28");
    });

    it("resolves the correct week end", () => {
      expect(
        getHabitWeekEnd(
          "2026-12-04",
          "monday"
        )
      ).toBe("2026-12-06");
    });

    it("resolves a week spanning two years", () => {
      expect(
        getHabitWeekRange(
          "2027-01-01",
          "monday"
        )
      ).toEqual({
        startDate: "2026-12-28",
        endDate: "2027-01-03",
      });
    });

    it("returns exactly seven calendar dates", () => {
      expect(
        getHabitWeekDates(
          "2026-12-04",
          "monday"
        )
      ).toEqual([
        "2026-11-30",
        "2026-12-01",
        "2026-12-02",
        "2026-12-03",
        "2026-12-04",
        "2026-12-05",
        "2026-12-06",
      ]);
    });
  });

  describe("Monthly boundaries", () => {
    it("resolves the first day of a month", () => {
      expect(
        getHabitMonthStart("2026-12-15")
      ).toBe("2026-12-01");
    });

    it("resolves the last day of a 31-day month", () => {
      expect(
        getHabitMonthEnd("2026-12-15")
      ).toBe("2026-12-31");
    });

    it("resolves the last day of a 30-day month", () => {
      expect(
        getHabitMonthEnd("2026-11-15")
      ).toBe("2026-11-30");
    });

    it("handles leap-year month boundaries", () => {
      expect(
        getHabitMonthRange("2028-02-15")
      ).toEqual({
        startDate: "2028-02-01",
        endDate: "2028-02-29",
      });
    });

    it("returns 28 dates for non-leap-year February", () => {
      expect(
        getHabitMonthDates("2026-02-15")
      ).toHaveLength(28);
    });

    it("returns 29 dates for leap-year February", () => {
      expect(
        getHabitMonthDates("2028-02-15")
      ).toHaveLength(29);
    });
  });

  describe("Month shifting", () => {
    it("shifts forward one month", () => {
      expect(
        shiftHabitMonth("2026-11-15", 1)
      ).toBe("2026-12-15");
    });

    it("shifts backward one month", () => {
      expect(
        shiftHabitMonth("2026-12-15", -1)
      ).toBe("2026-11-15");
    });

    it("clamps January 31 to February 28", () => {
      expect(
        shiftHabitMonth("2026-01-31", 1)
      ).toBe("2026-02-28");
    });

    it("clamps January 31 to February 29 in leap years", () => {
      expect(
        shiftHabitMonth("2028-01-31", 1)
      ).toBe("2028-02-29");
    });

    it("crosses year boundaries", () => {
      expect(
        shiftHabitMonth("2026-12-15", 1)
      ).toBe("2027-01-15");
    });

    it("rejects fractional month offsets", () => {
      expect(() =>
        shiftHabitMonth("2026-12-04", 1.5)
      ).toThrow();
    });
  });

  describe("Calendar enumeration", () => {
    it("includes both range boundaries", () => {
      expect(
        enumerateHabitDates(
          "2026-12-01",
          "2026-12-04"
        )
      ).toEqual([
        "2026-12-01",
        "2026-12-02",
        "2026-12-03",
        "2026-12-04",
      ]);
    });

    it("supports a single-day range", () => {
      expect(
        enumerateHabitDates(
          "2026-12-04",
          "2026-12-04"
        )
      ).toEqual(["2026-12-04"]);
    });

    it("rejects reversed date ranges", () => {
      expect(() =>
        enumerateHabitDates(
          "2026-12-04",
          "2026-12-01"
        )
      ).toThrow();
    });

    it("rejects excessively large date ranges", () => {
      expect(() =>
        enumerateHabitDates(
          "2026-01-01",
          "2040-01-01"
        )
      ).toThrow();
    });
  });

  describe("Calendar period state", () => {
    it("identifies completed historical periods", () => {
      expect(
        getHabitCalendarPeriodState(
          "2026-11-01",
          "2026-11-30",
          "2026-12-04"
        )
      ).toBe("past");
    });

    it("identifies current periods", () => {
      expect(
        getHabitCalendarPeriodState(
          "2026-12-01",
          "2026-12-31",
          "2026-12-04"
        )
      ).toBe("current");
    });

    it("identifies future periods", () => {
      expect(
        getHabitCalendarPeriodState(
          "2027-01-01",
          "2027-01-31",
          "2026-12-04"
        )
      ).toBe("future");
    });

    it("treats the final day as current", () => {
      expect(
        getHabitCalendarPeriodState(
          "2026-12-01",
          "2026-12-31",
          "2026-12-31"
        )
      ).toBe("current");
    });

    it("rejects invalid periods", () => {
      expect(() =>
        getHabitCalendarPeriodState(
          "2026-12-31",
          "2026-12-01",
          "2026-12-04"
        )
      ).toThrow();
    });
  });
});