import {
  describe,
  expect,
  it,
} from "vitest";

import {
  createGoalOccurrenceId,
  createGoalOccurrenceIdForDate,
  createGoalRecurringRevisionId,
} from "./goalOccurrenceIdentity";

describe("Goal occurrence identity", () => {
  it("generates deterministic occurrence identifiers", () => {
    const period = {
      periodStartDateKey: "2026-12-01",
      periodEndDateKey: "2026-12-31",
    };

    expect(createGoalOccurrenceId(period)).toBe(
      "occurrence-2026-12-01",
    );

    expect(createGoalOccurrenceId(period)).toBe(
      createGoalOccurrenceId(period),
    );
  });

  it("preserves identity when a period end changes", () => {
    expect(
      createGoalOccurrenceId({
        periodStartDateKey: "2026-12-01",
        periodEndDateKey: "2026-12-15",
      }),
    ).toBe(
      createGoalOccurrenceId({
        periodStartDateKey: "2026-12-01",
        periodEndDateKey: "2026-12-31",
      }),
    );
  });

  it("distinguishes different occurrence periods", () => {
    expect(
      createGoalOccurrenceIdForDate("2026-12-01"),
    ).not.toBe(
      createGoalOccurrenceIdForDate("2027-01-01"),
    );
  });

  it("rejects invalid calendar dates", () => {
    expect(() =>
      createGoalOccurrenceIdForDate("2026-02-30"),
    ).toThrow();
  });

  it("rejects reversed periods", () => {
    expect(() =>
      createGoalOccurrenceId({
        periodStartDateKey: "2026-12-31",
        periodEndDateKey: "2026-12-01",
      }),
    ).toThrow();
  });

  it("generates deterministic revision identifiers", () => {
    expect(createGoalRecurringRevisionId(1)).toBe(
      "revision-1",
    );

    expect(createGoalRecurringRevisionId(2)).toBe(
      "revision-2",
    );
  });

  it.each([0, -1, 1.5, Infinity])(
    "rejects invalid revision %s",
    (revision) => {
      expect(() =>
        createGoalRecurringRevisionId(revision),
      ).toThrow();
    },
  );
});
