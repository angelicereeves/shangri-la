import { describe, expect, it } from "vitest";

import type {
  HabitRecurrence,
} from "@/types/habits";

import {
  isWeeklyHabitRecurrence,
  isDailyHabitRecurrence,
  getHabitRecurrenceWeekStart,
  matchesHabitRecurrence,
  getHabitEligibility,
  getHabitRevisionEligibility,
  getEligibleHabitDates,
  getEligibleHabitWeekDates,
  isHabitWithinLifespan,
} from "./recurrence";

import {
  createTestHabit,
  createTestHabitRevision,
  createWeeklyFrequencyHabitFixture,
  createWeeklyTotalHabitFixture,
} from "../testing/fixtures";

/* =========================================================
   Shared recurrence configurations
========================================================= */

const daily: HabitRecurrence = {
  type: "daily",
};

const selectedDays: HabitRecurrence = {
  type: "selected-days",
  days: ["monday", "wednesday", "friday"],
};

const weeklyFrequency: HabitRecurrence = {
  type: "weekly-frequency",
  targetDays: 3,
  weekStartsOn: "monday",
};

const weeklyTotal: HabitRecurrence = {
  type: "weekly-total",
  weekStartsOn: "sunday",
};

/* =========================================================
   Recurrence classification
========================================================= */

describe("Habit recurrence classification", () => {
  it("classifies everyday habits as daily", () => {
    expect(
      isDailyHabitRecurrence(daily)
    ).toBe(true);

    expect(
      isWeeklyHabitRecurrence(daily)
    ).toBe(false);
  });

  it("classifies selected weekdays as daily tracking", () => {
    expect(
      isDailyHabitRecurrence(selectedDays)
    ).toBe(true);

    expect(
      isWeeklyHabitRecurrence(selectedDays)
    ).toBe(false);
  });

  it("classifies weekly frequency habits as weekly", () => {
    expect(
      isWeeklyHabitRecurrence(weeklyFrequency)
    ).toBe(true);

    expect(
      isDailyHabitRecurrence(weeklyFrequency)
    ).toBe(false);
  });

  it("classifies cumulative weekly habits as weekly", () => {
    expect(
      isWeeklyHabitRecurrence(weeklyTotal)
    ).toBe(true);

    expect(
      isDailyHabitRecurrence(weeklyTotal)
    ).toBe(false);
  });
});

/* =========================================================
   Week start preferences
========================================================= */

describe("Habit recurrence week starts", () => {
  it("defaults daily habits to Monday", () => {
    expect(
      getHabitRecurrenceWeekStart(daily)
    ).toBe("monday");
  });

  it("supports a custom fallback week start", () => {
    expect(
      getHabitRecurrenceWeekStart(
        daily,
        "sunday"
      )
    ).toBe("sunday");
  });

  it("uses the configured weekly frequency boundary", () => {
    expect(
      getHabitRecurrenceWeekStart(
        weeklyFrequency,
        "sunday"
      )
    ).toBe("monday");
  });

  it("uses the configured cumulative week boundary", () => {
    expect(
      getHabitRecurrenceWeekStart(
        weeklyTotal,
        "monday"
      )
    ).toBe("sunday");
  });
});

/* =========================================================
   Daily recurrence
========================================================= */

describe("Daily habit recurrence", () => {
  it.each([
    "2026-11-30",
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
    "2026-12-04",
    "2026-12-05",
    "2026-12-06",
  ])("matches every calendar date: %s", (dateKey) => {
    expect(
      matchesHabitRecurrence(
        daily,
        dateKey
      )
    ).toBe(true);
  });
});

/* =========================================================
   Selected weekday recurrence
========================================================= */

describe("Selected weekday recurrence", () => {
  it.each([
    "2026-11-30",
    "2026-12-02",
    "2026-12-04",
  ])("matches scheduled date %s", (dateKey) => {
    expect(
      matchesHabitRecurrence(
        selectedDays,
        dateKey
      )
    ).toBe(true);
  });

  it.each([
    "2026-12-01",
    "2026-12-03",
    "2026-12-05",
    "2026-12-06",
  ])("excludes unscheduled date %s", (dateKey) => {
    expect(
      matchesHabitRecurrence(
        selectedDays,
        dateKey
      )
    ).toBe(false);
  });

  it("supports a single scheduled weekday", () => {
    const recurrence: HabitRecurrence = {
      type: "selected-days",
      days: ["sunday"],
    };

    expect(
      matchesHabitRecurrence(
        recurrence,
        "2026-12-06"
      )
    ).toBe(true);

    expect(
      matchesHabitRecurrence(
        recurrence,
        "2026-12-07"
      )
    ).toBe(false);
  });

  it("continues matching across month boundaries", () => {
    expect(
      matchesHabitRecurrence(
        selectedDays,
        "2026-11-30"
      )
    ).toBe(true);

    expect(
      matchesHabitRecurrence(
        selectedDays,
        "2026-12-02"
      )
    ).toBe(true);
  });
});

/* =========================================================
   Weekly recurrence
========================================================= */

describe("Weekly habit recurrence", () => {
  const dates = [
    "2026-11-30",
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
    "2026-12-04",
    "2026-12-05",
    "2026-12-06",
  ];

  it.each(dates)(
    "allows weekly frequency tracking on %s",
    (dateKey) => {
      expect(
        matchesHabitRecurrence(
          weeklyFrequency,
          dateKey
        )
      ).toBe(true);
    }
  );

  it.each(dates)(
    "allows cumulative weekly tracking on %s",
    (dateKey) => {
      expect(
        matchesHabitRecurrence(
          weeklyTotal,
          dateKey
        )
      ).toBe(true);
    }
  );
});

/* =========================================================
   Habit lifespan
========================================================= */

describe("Habit lifespan", () => {
  const habit = createTestHabit({
    startDate: "2026-12-01",
    endDate: "2026-12-31",
  });

  it("excludes dates before the habit starts", () => {
    expect(
      isHabitWithinLifespan(
        habit,
        "2026-11-30"
      )
    ).toBe(false);
  });

  it("includes the starting date", () => {
    expect(
      isHabitWithinLifespan(
        habit,
        "2026-12-01"
      )
    ).toBe(true);
  });

  it("includes dates during the habit lifespan", () => {
    expect(
      isHabitWithinLifespan(
        habit,
        "2026-12-15"
      )
    ).toBe(true);
  });

  it("includes the ending date", () => {
    expect(
      isHabitWithinLifespan(
        habit,
        "2026-12-31"
      )
    ).toBe(true);
  });

  it("excludes dates after the habit ends", () => {
    expect(
      isHabitWithinLifespan(
        habit,
        "2027-01-01"
      )
    ).toBe(false);
  });

  it("supports habits without an ending date", () => {
    const openEndedHabit = createTestHabit({
      endDate: null,
    });

    expect(
      isHabitWithinLifespan(
        openEndedHabit,
        "2030-01-01"
      )
    ).toBe(true);
  });

  it("keeps lifecycle status separate from lifespan", () => {
    const pausedHabit = createTestHabit({
      status: "paused",
    });

    expect(
      isHabitWithinLifespan(
        pausedHabit,
        "2026-12-04"
      )
    ).toBe(true);
  });
});

/* =========================================================
   Habit eligibility
========================================================= */

describe("Habit eligibility", () => {
  it("includes an active scheduled habit", () => {
    const habit = createTestHabit();

    expect(
      getHabitEligibility(
        habit,
        "2026-12-04",
        "2026-12-04"
      )
    ).toEqual({
      eligible: true,
      reason: "eligible",
    });
  });

  it("includes eligible historical dates", () => {
    const habit = createTestHabit();

    expect(
      getHabitEligibility(
        habit,
        "2026-12-01",
        "2026-12-04"
      )
    ).toEqual({
      eligible: true,
      reason: "eligible",
    });
  });

  it("excludes dates before the start", () => {
    const habit = createTestHabit();

    expect(
      getHabitEligibility(
        habit,
        "2026-11-29"
      )
    ).toEqual({
      eligible: false,
      reason: "before-start",
    });
  });

  it("excludes dates after the end", () => {
    const habit = createTestHabit({
      endDate: "2026-12-03",
    });

    expect(
      getHabitEligibility(
        habit,
        "2026-12-04"
      )
    ).toEqual({
      eligible: false,
      reason: "after-end",
    });
  });

  it("excludes paused habits", () => {
    const habit = createTestHabit({
      status: "paused",
    });

    expect(
      getHabitEligibility(
        habit,
        "2026-12-04"
      )
    ).toEqual({
      eligible: false,
      reason: "paused",
    });
  });

  it("excludes archived habits", () => {
    const habit = createTestHabit({
      status: "archived",
    });

    expect(
      getHabitEligibility(
        habit,
        "2026-12-04"
      )
    ).toEqual({
      eligible: false,
      reason: "archived",
    });
  });

  it("excludes unscheduled weekdays", () => {
    const habit = createTestHabit({
      recurrence: selectedDays,
    });

    expect(
      getHabitEligibility(
        habit,
        "2026-12-03"
      )
    ).toEqual({
      eligible: false,
      reason: "not-scheduled",
    });
  });

  it("includes scheduled weekdays", () => {
    const habit = createTestHabit({
      recurrence: selectedDays,
    });

    expect(
      getHabitEligibility(
        habit,
        "2026-12-04"
      )
    ).toEqual({
      eligible: true,
      reason: "eligible",
    });
  });

  it("excludes future dates when today is supplied", () => {
    const habit = createTestHabit();

    expect(
      getHabitEligibility(
        habit,
        "2026-12-05",
        "2026-12-04"
      )
    ).toEqual({
      eligible: false,
      reason: "future",
    });
  });

  it("allows future schedule evaluation without a today boundary", () => {
    const habit = createTestHabit();

    expect(
      getHabitEligibility(
        habit,
        "2026-12-05"
      )
    ).toEqual({
      eligible: true,
      reason: "eligible",
    });
  });

  it("allows weekly frequency check-ins", () => {
    const { habit } =
      createWeeklyFrequencyHabitFixture();

    expect(
      getHabitEligibility(
        habit,
        "2026-12-04"
      ).eligible
    ).toBe(true);
  });

  it("allows weekly cumulative check-ins", () => {
    const { habit } =
      createWeeklyTotalHabitFixture();

    expect(
      getHabitEligibility(
        habit,
        "2026-12-04"
      ).eligible
    ).toBe(true);
  });
});

/* =========================================================
   Historical revision eligibility
========================================================= */

describe("Habit revision eligibility", () => {
  it("excludes dates before a revision takes effect", () => {
    const revision = createTestHabitRevision({
      effectiveFrom: "2026-12-03",
    });

    expect(
      getHabitRevisionEligibility(
        revision,
        "2026-12-02"
      )
    ).toEqual({
      eligible: false,
      reason: "before-revision",
    });
  });

  it("includes the revision effective date", () => {
    const revision = createTestHabitRevision({
      effectiveFrom: "2026-12-03",
    });

    expect(
      getHabitRevisionEligibility(
        revision,
        "2026-12-03"
      )
    ).toEqual({
      eligible: true,
      reason: "eligible",
    });
  });

  it("includes dates after the revision takes effect", () => {
    const revision = createTestHabitRevision({
      effectiveFrom: "2026-12-03",
    });

    expect(
      getHabitRevisionEligibility(
        revision,
        "2026-12-04"
      ).eligible
    ).toBe(true);
  });

  it("excludes paused historical revisions", () => {
    const revision = createTestHabitRevision({
      status: "paused",
      effectiveFrom: "2026-12-03",
    });

    expect(
      getHabitRevisionEligibility(
        revision,
        "2026-12-04"
      )
    ).toEqual({
      eligible: false,
      reason: "paused",
    });
  });

  it("excludes archived historical revisions", () => {
    const revision = createTestHabitRevision({
      status: "archived",
      effectiveFrom: "2026-12-03",
    });

    expect(
      getHabitRevisionEligibility(
        revision,
        "2026-12-04"
      )
    ).toEqual({
      eligible: false,
      reason: "archived",
    });
  });

  it("respects historical recurrence configurations", () => {
    const revision = createTestHabitRevision({
      recurrence: selectedDays,
    });

    expect(
      getHabitRevisionEligibility(
        revision,
        "2026-12-02"
      ).eligible
    ).toBe(true);

    expect(
      getHabitRevisionEligibility(
        revision,
        "2026-12-03"
      ).eligible
    ).toBe(false);
  });
});

/* =========================================================
   Eligible date enumeration
========================================================= */

describe("Eligible habit date enumeration", () => {
  it("returns all dates for a daily habit", () => {
    const habit = createTestHabit();

    expect(
      getEligibleHabitDates(
        habit,
        "2026-11-30",
        "2026-12-04"
      )
    ).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ]);
  });

  it("returns only scheduled weekdays", () => {
    const habit = createTestHabit({
      recurrence: selectedDays,
    });

    expect(
      getEligibleHabitDates(
        habit,
        "2026-11-30",
        "2026-12-06"
      )
    ).toEqual([
      "2026-11-30",
      "2026-12-02",
      "2026-12-04",
    ]);
  });

  it("respects the habit starting boundary", () => {
    const habit = createTestHabit({
      startDate: "2026-12-02",
    });

    expect(
      getEligibleHabitDates(
        habit,
        "2026-11-30",
        "2026-12-04"
      )
    ).toEqual([
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ]);
  });

  it("respects the habit ending boundary", () => {
    const habit = createTestHabit({
      endDate: "2026-12-02",
    });

    expect(
      getEligibleHabitDates(
        habit,
        "2026-11-30",
        "2026-12-04"
      )
    ).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
  });

  it("excludes future dates when requested", () => {
    const habit = createTestHabit();

    expect(
      getEligibleHabitDates(
        habit,
        "2026-11-30",
        "2026-12-06",
        "2026-12-02"
      )
    ).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
  });

  it("returns no eligible dates for paused habits", () => {
    const habit = createTestHabit({
      status: "paused",
    });

    expect(
      getEligibleHabitDates(
        habit,
        "2026-11-30",
        "2026-12-06"
      )
    ).toEqual([]);
  });

  it("returns no eligible dates for archived habits", () => {
    const habit = createTestHabit({
      status: "archived",
    });

    expect(
      getEligibleHabitDates(
        habit,
        "2026-11-30",
        "2026-12-06"
      )
    ).toEqual([]);
  });

  it("returns no dates when the habit has not started", () => {
    const habit = createTestHabit({
      startDate: "2026-12-10",
    });

    expect(
      getEligibleHabitDates(
        habit,
        "2026-11-30",
        "2026-12-06"
      )
    ).toEqual([]);
  });
});

/* =========================================================
   Weekly eligible dates
========================================================= */

describe("Eligible habit week dates", () => {
  it("returns seven dates for a full active week", () => {
    const { habit } =
      createWeeklyFrequencyHabitFixture();

    expect(
      getEligibleHabitWeekDates(
        habit,
        "2026-12-04"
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

  it("respects a partial starting week", () => {
    const { habit } =
      createWeeklyFrequencyHabitFixture(
        3,
        {
          startDate: "2026-12-03",
        }
      );

    expect(
      getEligibleHabitWeekDates(
        habit,
        "2026-12-04"
      )
    ).toEqual([
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
  });

  it("respects a partial ending week", () => {
    const { habit } =
      createWeeklyFrequencyHabitFixture(
        3,
        {
          endDate: "2026-12-02",
        }
      );

    expect(
      getEligibleHabitWeekDates(
        habit,
        "2026-12-04"
      )
    ).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
  });

  it("excludes future dates when today is supplied", () => {
    const { habit } =
      createWeeklyFrequencyHabitFixture();

    expect(
      getEligibleHabitWeekDates(
        habit,
        "2026-12-04",
        "2026-12-02"
      )
    ).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
  });

  it("respects Sunday-based weekly tracking", () => {
    const { habit } =
      createWeeklyTotalHabitFixture(
        150,
        {
          startDate: "2026-11-29",

          recurrence: {
            type: "weekly-total",
            weekStartsOn: "sunday",
          },
        }
      );

    expect(
      getEligibleHabitWeekDates(
        habit,
        "2026-12-04"
      )
    ).toEqual([
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
    ]);
  });

  it("returns only scheduled weekdays for selected-day habits", () => {
    const habit = createTestHabit({
      recurrence: selectedDays,
    });

    expect(
      getEligibleHabitWeekDates(
        habit,
        "2026-12-04"
      )
    ).toEqual([
      "2026-11-30",
      "2026-12-02",
      "2026-12-04",
    ]);
  });

  it("returns no eligible dates for a paused weekly habit", () => {
    const { habit } =
      createWeeklyFrequencyHabitFixture();

    expect(
      getEligibleHabitWeekDates(
        {
          ...habit,
          status: "paused",
        },
        "2026-12-04"
      )
    ).toEqual([]);
  });
});