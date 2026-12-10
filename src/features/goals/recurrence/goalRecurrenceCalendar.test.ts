import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GoalRecurrenceConfiguration,
  GoalRecurrenceFrequency,
} from "@/lib/validation/goalRecurrence";

import {
  resolveGoalOccurrencePeriod,
  resolveNextGoalOccurrencePeriod,
  enumerateGoalOccurrencePeriods,
} from "./goalRecurrenceCalendar";

function configuration(
  frequency: GoalRecurrenceFrequency,
  overrides: Partial<GoalRecurrenceConfiguration> = {},
): GoalRecurrenceConfiguration {
  return {
    frequency,
    startDateKey: "2024-01-01",
    enabled: true,
    ...overrides,
  };
}

describe("Goal recurrence calendar", () => {
  it.each([
    ["daily", "2024-02-29", "2024-02-29", "2024-02-29"],
    ["weekly", "2024-02-29", "2024-02-26", "2024-03-03"],
    ["monthly", "2024-02-29", "2024-02-01", "2024-02-29"],
    ["quarterly", "2024-05-15", "2024-04-01", "2024-06-30"],
    ["yearly", "2024-08-15", "2024-01-01", "2024-12-31"],
  ] as const)(
    "resolves %s calendar periods",
    (frequency, date, start, end) => {
      expect(
        resolveGoalOccurrencePeriod(
          configuration(frequency),
          date,
        ),
      ).toEqual({
        periodStartDateKey: start,
        periodEndDateKey: end,
      });
    },
  );

  it("handles non-leap-year February", () => {
    expect(
      resolveGoalOccurrencePeriod(
        configuration("monthly"),
        "2025-02-15",
      ),
    ).toEqual({
      periodStartDateKey: "2025-02-01",
      periodEndDateKey: "2025-02-28",
    });
  });

  it("clips a final weekly period at the maximum supported date", () => {
    const config = configuration("weekly");
    const period = resolveGoalOccurrencePeriod(config, "9999-12-31");

    expect(period).toEqual({
      periodStartDateKey: "9999-12-27",
      periodEndDateKey: "9999-12-31",
    });
    expect(resolveNextGoalOccurrencePeriod(config, period!)).toBeNull();
  });

  it("clips the first period", () => {
    expect(
      resolveGoalOccurrencePeriod(
        configuration("monthly", {
          startDateKey: "2024-02-15",
        }),
        "2024-02-20",
      ),
    ).toEqual({
      periodStartDateKey: "2024-02-15",
      periodEndDateKey: "2024-02-29",
    });
  });

  it("clips the final period", () => {
    expect(
      resolveGoalOccurrencePeriod(
        configuration("monthly", {
          endDateKey: "2024-02-15",
        }),
        "2024-02-10",
      ),
    ).toEqual({
      periodStartDateKey: "2024-02-01",
      periodEndDateKey: "2024-02-15",
    });
  });

  it("returns no period before recurrence begins", () => {
    expect(
      resolveGoalOccurrencePeriod(
        configuration("daily"),
        "2023-12-31",
      ),
    ).toBeNull();
  });

  it("returns no period after recurrence ends", () => {
    expect(
      resolveGoalOccurrencePeriod(
        configuration("daily", {
          endDateKey: "2024-01-10",
        }),
        "2024-01-11",
      ),
    ).toBeNull();
  });

  it("does not generate disabled recurrence periods", () => {
    expect(
      resolveGoalOccurrencePeriod(
        configuration("monthly", {
          enabled: false,
        }),
        "2024-02-10",
      ),
    ).toBeNull();
  });

  it("advances across calendar years", () => {
    expect(
      resolveNextGoalOccurrencePeriod(
        configuration("monthly"),
        {
          periodStartDateKey: "2024-12-01",
          periodEndDateKey: "2024-12-31",
        },
      ),
    ).toEqual({
      periodStartDateKey: "2025-01-01",
      periodEndDateKey: "2025-01-31",
    });
  });

  it("stops at the configured end date", () => {
    expect(
      resolveNextGoalOccurrencePeriod(
        configuration("monthly", {
          endDateKey: "2024-02-15",
        }),
        {
          periodStartDateKey: "2024-02-01",
          periodEndDateKey: "2024-02-15",
        },
      ),
    ).toBeNull();
  });

  it("enumerates periods intersecting the requested range", () => {
    expect(
      enumerateGoalOccurrencePeriods(
        configuration("monthly"),
        "2024-01-15",
        "2024-03-10",
      ),
    ).toEqual([
      {
        periodStartDateKey: "2024-01-01",
        periodEndDateKey: "2024-01-31",
      },
      {
        periodStartDateKey: "2024-02-01",
        periodEndDateKey: "2024-02-29",
      },
      {
        periodStartDateKey: "2024-03-01",
        periodEndDateKey: "2024-03-31",
      },
    ]);
  });

  it("rejects reversed enumeration ranges", () => {
    expect(() =>
      enumerateGoalOccurrencePeriods(
        configuration("daily"),
        "2024-02-01",
        "2024-01-01",
      ),
    ).toThrow();
  });

  it("rejects generation beyond the supplied limit", () => {
    expect(() =>
      enumerateGoalOccurrencePeriods(
        configuration("daily"),
        "2024-01-01",
        "2024-01-10",
        5,
      ),
    ).toThrow();
  });

  it("does not mutate the supplied configuration", () => {
    const input = Object.freeze(
      configuration("monthly"),
    );

    const original = JSON.stringify(input);

    enumerateGoalOccurrencePeriods(
      input,
      "2024-01-01",
      "2024-12-31",
    );

    expect(JSON.stringify(input)).toBe(original);
  });
});
