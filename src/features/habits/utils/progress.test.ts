import { describe, expect, it } from "vitest";

import {
  getHabitTrackingTarget,
  normalizeHabitPercentage,
  isHabitTrackingCompleted,
  getHabitTrackingPercentage,
  getHabitRecordForDate,
  assertHabitRecordCompatibility,
  calculateHabitDailyProgress,
  calculateHabitProgressRange,
  calculateHabitWeeklyProgress,
} from "./progress";

import {
  TEST_HABIT_ID,
  TEST_TODAY,
  createTestHabitRevision,
  createTestHabitRecord,
  createBooleanHabitFixture,
  createQuantityHabitFixture,
  createDurationHabitFixture,
  createLimitHabitFixture,
  createWeeklyFrequencyHabitFixture,
  createWeeklyTotalHabitFixture,
} from "../testing/fixtures";

import type {
  HabitTracking,
  HabitRevision,
  HabitRecord,
} from "@/types/habits";

/* =========================================================
   Shared tracking configurations
========================================================= */

const booleanTracking: HabitTracking = {
  type: "boolean",
};

const quantityTracking: HabitTracking = {
  type: "quantity",
  target: 20,
  unit: "pages",
};

const durationTracking: HabitTracking = {
  type: "duration",
  target: 30,
};

const limitTracking: HabitTracking = {
  type: "limit",
  target: 0,
  unit: "items",
};

/* =========================================================
   Shared progress helpers
========================================================= */

function dailyProgress(
  revision: HabitRevision,
  records: HabitRecord[] = [],
  dateKey = TEST_TODAY,
  today = TEST_TODAY
) {
  return calculateHabitDailyProgress({
    habitId: revision.habitId,
    revisions: [revision],
    records,
    dateKey,
    today,
  });
}

function weeklyProgress(
  revision: HabitRevision,
  records: HabitRecord[] = [],
  dateKey = TEST_TODAY,
  today = TEST_TODAY
) {
  return calculateHabitWeeklyProgress({
    habitId: revision.habitId,
    revisions: [revision],
    records,
    dateKey,
    today,
  });
}

/* =========================================================
   Tracking targets
========================================================= */

describe("Habit tracking targets", () => {
  it("uses one as the boolean target", () => {
    expect(
      getHabitTrackingTarget(booleanTracking)
    ).toBe(1);
  });

  it("returns the quantity target", () => {
    expect(
      getHabitTrackingTarget(quantityTracking)
    ).toBe(20);
  });

  it("returns the duration target", () => {
    expect(
      getHabitTrackingTarget(durationTracking)
    ).toBe(30);
  });

  it("preserves zero limit targets", () => {
    expect(
      getHabitTrackingTarget(limitTracking)
    ).toBe(0);
  });
});

/* =========================================================
   Percentage normalization
========================================================= */

describe("Habit percentage normalization", () => {
  it.each([
    [0, 0],
    [50, 50],
    [100, 100],
    [150, 100],
    [-20, 0],
    [33.333333, 33.33],
    [66.666666, 66.67],
    [Infinity, 0],
    [NaN, 0],
  ])(
    "normalizes %s to %s",
    (value, expected) => {
      expect(
        normalizeHabitPercentage(value)
      ).toBe(expected);
    }
  );
});

/* =========================================================
   Boolean tracking
========================================================= */

describe("Boolean habit tracking", () => {
  it("completes a habit with an explicit positive check-in", () => {
    expect(
      isHabitTrackingCompleted(
        booleanTracking,
        1
      )
    ).toBe(true);
  });

  it("does not complete a negative check-in", () => {
    expect(
      isHabitTrackingCompleted(
        booleanTracking,
        0
      )
    ).toBe(false);
  });

  it("does not complete a missing check-in", () => {
    expect(
      isHabitTrackingCompleted(
        booleanTracking,
        null
      )
    ).toBe(false);
  });

  it("returns full progress for successful check-ins", () => {
    expect(
      getHabitTrackingPercentage(
        booleanTracking,
        1
      )
    ).toBe(100);
  });

  it("returns zero progress for unsuccessful check-ins", () => {
    expect(
      getHabitTrackingPercentage(
        booleanTracking,
        0
      )
    ).toBe(0);
  });

  it("returns null progress for missing check-ins", () => {
    expect(
      getHabitTrackingPercentage(
        booleanTracking,
        null
      )
    ).toBeNull();
  });

  it("rejects invalid boolean values", () => {
    expect(() =>
      isHabitTrackingCompleted(
        booleanTracking,
        2
      )
    ).toThrow();
  });
});

/* =========================================================
   Quantity tracking
========================================================= */

describe("Quantity habit tracking", () => {
  it("does not complete partial progress", () => {
    expect(
      isHabitTrackingCompleted(
        quantityTracking,
        10
      )
    ).toBe(false);
  });

  it("completes the exact target", () => {
    expect(
      isHabitTrackingCompleted(
        quantityTracking,
        20
      )
    ).toBe(true);
  });

  it("completes values exceeding the target", () => {
    expect(
      isHabitTrackingCompleted(
        quantityTracking,
        30
      )
    ).toBe(true);
  });

  it("calculates partial progress", () => {
    expect(
      getHabitTrackingPercentage(
        quantityTracking,
        10
      )
    ).toBe(50);
  });

  it("caps progress percentages at 100", () => {
    expect(
      getHabitTrackingPercentage(
        quantityTracking,
        40
      )
    ).toBe(100);
  });

  it("supports fractional quantities", () => {
    expect(
      getHabitTrackingPercentage(
        quantityTracking,
        2.5
      )
    ).toBe(12.5);
  });

  it("distinguishes zero from missing progress", () => {
    expect(
      getHabitTrackingPercentage(
        quantityTracking,
        0
      )
    ).toBe(0);

    expect(
      getHabitTrackingPercentage(
        quantityTracking,
        null
      )
    ).toBeNull();
  });
});

/* =========================================================
   Duration tracking
========================================================= */

describe("Duration habit tracking", () => {
  it("calculates partial duration progress", () => {
    expect(
      getHabitTrackingPercentage(
        durationTracking,
        15
      )
    ).toBe(50);
  });

  it("calculates rounded duration percentages", () => {
    expect(
      getHabitTrackingPercentage(
        durationTracking,
        10
      )
    ).toBe(33.33);
  });

  it("completes the duration target", () => {
    expect(
      isHabitTrackingCompleted(
        durationTracking,
        30
      )
    ).toBe(true);
  });

  it("completes durations exceeding the target", () => {
    expect(
      isHabitTrackingCompleted(
        durationTracking,
        60
      )
    ).toBe(true);
  });

  it("does not complete insufficient durations", () => {
    expect(
      isHabitTrackingCompleted(
        durationTracking,
        29
      )
    ).toBe(false);
  });

  it("does not complete missing durations", () => {
    expect(
      isHabitTrackingCompleted(
        durationTracking,
        null
      )
    ).toBe(false);
  });
});

/* =========================================================
   Limit tracking
========================================================= */

describe("Limit habit tracking", () => {
  it("completes an explicit zero-value check-in", () => {
    expect(
      isHabitTrackingCompleted(
        limitTracking,
        0
      )
    ).toBe(true);
  });

  it("does not treat missing records as successful abstinence", () => {
    expect(
      isHabitTrackingCompleted(
        limitTracking,
        null
      )
    ).toBe(false);
  });

  it("does not complete values exceeding the limit", () => {
    expect(
      isHabitTrackingCompleted(
        limitTracking,
        1
      )
    ).toBe(false);
  });

  it("returns full progress for successful zero-limit tracking", () => {
    expect(
      getHabitTrackingPercentage(
        limitTracking,
        0
      )
    ).toBe(100);
  });

  it("returns zero progress for exceeded limits", () => {
    expect(
      getHabitTrackingPercentage(
        limitTracking,
        1
      )
    ).toBe(0);
  });

  it("returns null for missing limit records", () => {
    expect(
      getHabitTrackingPercentage(
        limitTracking,
        null
      )
    ).toBeNull();
  });

  it("accepts values below a positive limit", () => {
    expect(
      isHabitTrackingCompleted(
        {
          type: "limit",
          target: 60,
          unit: "minutes",
        },
        45
      )
    ).toBe(true);
  });

  it("accepts values exactly at a positive limit", () => {
    expect(
      isHabitTrackingCompleted(
        {
          type: "limit",
          target: 60,
          unit: "minutes",
        },
        60
      )
    ).toBe(true);
  });

  it("rejects completion above a positive limit", () => {
    expect(
      isHabitTrackingCompleted(
        {
          type: "limit",
          target: 60,
          unit: "minutes",
        },
        61
      )
    ).toBe(false);
  });
});

/* =========================================================
   Record resolution
========================================================= */

describe("Habit record resolution", () => {
  it("finds the record for a specific habit and date", () => {
    const record = createTestHabitRecord({
      dateKey: TEST_TODAY,
    });

    expect(
      getHabitRecordForDate(
        [record],
        TEST_HABIT_ID,
        TEST_TODAY
      )
    ).toEqual(record);
  });

  it("returns null when no record exists", () => {
    expect(
      getHabitRecordForDate(
        [],
        TEST_HABIT_ID,
        TEST_TODAY
      )
    ).toBeNull();
  });

  it("ignores records belonging to other habits", () => {
    const record = createTestHabitRecord({
      habitId: "another-habit",
      dateKey: TEST_TODAY,
    });

    expect(
      getHabitRecordForDate(
        [record],
        TEST_HABIT_ID,
        TEST_TODAY
      )
    ).toBeNull();
  });

  it("ignores records from other dates", () => {
    const record = createTestHabitRecord({
      dateKey: "2026-12-01",
    });

    expect(
      getHabitRecordForDate(
        [record],
        TEST_HABIT_ID,
        TEST_TODAY
      )
    ).toBeNull();
  });

  it("rejects duplicate records for the same habit and date", () => {
    const first = createTestHabitRecord({
      dateKey: TEST_TODAY,
    });

    const second = createTestHabitRecord({
      id: "duplicate-record",
      dateKey: TEST_TODAY,
    });

    expect(() =>
      getHabitRecordForDate(
        [first, second],
        TEST_HABIT_ID,
        TEST_TODAY
      )
    ).toThrow();
  });
});

/* =========================================================
   Record compatibility
========================================================= */

describe("Habit record compatibility", () => {
  const revision = createTestHabitRevision();

  it("accepts compatible records", () => {
    const record = createTestHabitRecord({
      dateKey: TEST_TODAY,
    });

    expect(() =>
      assertHabitRecordCompatibility(
        record,
        revision,
        TEST_TODAY
      )
    ).not.toThrow();
  });

  it("rejects records belonging to another habit", () => {
    const record = createTestHabitRecord({
      habitId: "another-habit",
      dateKey: TEST_TODAY,
    });

    expect(() =>
      assertHabitRecordCompatibility(
        record,
        revision,
        TEST_TODAY
      )
    ).toThrow();
  });

  it("rejects records belonging to another user", () => {
    const record = createTestHabitRecord({
      userId: "another-user",
      dateKey: TEST_TODAY,
    });

    expect(() =>
      assertHabitRecordCompatibility(
        record,
        revision,
        TEST_TODAY
      )
    ).toThrow();
  });

  it("rejects mismatched record dates", () => {
    const record = createTestHabitRecord({
      dateKey: "2026-12-01",
    });

    expect(() =>
      assertHabitRecordCompatibility(
        record,
        revision,
        TEST_TODAY
      )
    ).toThrow();
  });

  it("rejects incompatible record timezones", () => {
    const record = createTestHabitRecord({
      dateKey: TEST_TODAY,
      timezone: "America/Chicago",
    });

    expect(() =>
      assertHabitRecordCompatibility(
        record,
        revision,
        TEST_TODAY
      )
    ).toThrow();
  });

  it("rejects invalid tracking-specific values", () => {
    const record = createTestHabitRecord({
      dateKey: TEST_TODAY,
      value: 2,
    });

    expect(() =>
      assertHabitRecordCompatibility(
        record,
        revision,
        TEST_TODAY
      )
    ).toThrow();
  });
});

/* =========================================================
   Daily progress
========================================================= */

describe("Daily habit progress", () => {
  it("marks an unrecorded current habit as pending", () => {
    const { revision } =
      createBooleanHabitFixture();

    const progress = dailyProgress(revision);

    expect(progress.eligible).toBe(true);

    expect(progress.status).toBe("pending");

    expect(progress.value).toBeNull();

    expect(progress.record).toBeNull();
  });

  it("marks successful boolean habits as completed", () => {
    const { revision } =
      createBooleanHabitFixture();

    const record = createTestHabitRecord({
      dateKey: TEST_TODAY,
      value: 1,
    });

    const progress = dailyProgress(
      revision,
      [record]
    );

    expect(progress.status).toBe("completed");

    expect(progress.progressPercentage).toBe(100);

    expect(progress.value).toBe(1);
  });

  it("marks missing historical check-ins as missed", () => {
    const { revision } =
      createBooleanHabitFixture();

    const progress = dailyProgress(
      revision,
      [],
      "2026-12-01"
    );

    expect(progress.status).toBe("missed");
  });

  it("marks partial current quantity progress as in progress", () => {
    const { revision } =
      createQuantityHabitFixture(20);

    const record = createTestHabitRecord({
      dateKey: TEST_TODAY,
      value: 10,
    });

    const progress = dailyProgress(
      revision,
      [record]
    );

    expect(progress.status).toBe("in-progress");

    expect(progress.progressPercentage).toBe(50);

    expect(progress.target).toBe(20);
  });

  it("marks insufficient historical progress as missed", () => {
    const { revision } =
      createQuantityHabitFixture(20);

    const record = createTestHabitRecord({
      dateKey: "2026-12-01",
      value: 10,
    });

    const progress = dailyProgress(
      revision,
      [record],
      "2026-12-01"
    );

    expect(progress.status).toBe("missed");

    expect(progress.progressPercentage).toBe(50);
  });

  it("preserves actual values exceeding the target", () => {
    const { revision } =
      createDurationHabitFixture(30);

    const record = createTestHabitRecord({
      dateKey: TEST_TODAY,
      value: 75,
    });

    const progress = dailyProgress(
      revision,
      [record]
    );

    expect(progress.status).toBe("completed");

    expect(progress.value).toBe(75);

    expect(progress.target).toBe(30);

    expect(progress.progressPercentage).toBe(100);
  });

  it("completes explicit zero-limit check-ins", () => {
    const { revision } =
      createLimitHabitFixture();

    const record = createTestHabitRecord({
      dateKey: TEST_TODAY,
      value: 0,
    });

    const progress = dailyProgress(
      revision,
      [record]
    );

    expect(progress.status).toBe("completed");

    expect(progress.value).toBe(0);
  });

  it("does not complete missing zero-limit check-ins", () => {
    const { revision } =
      createLimitHabitFixture();

    const progress = dailyProgress(revision);

    expect(progress.status).toBe("pending");

    expect(progress.value).toBeNull();
  });

  it("marks exceeded historical limits as missed", () => {
    const { revision } =
      createLimitHabitFixture();

    const record = createTestHabitRecord({
      dateKey: "2026-12-01",
      value: 3,
    });

    const progress = dailyProgress(
      revision,
      [record],
      "2026-12-01"
    );

    expect(progress.status).toBe("missed");

    expect(progress.value).toBe(3);
  });
});

/* =========================================================
   Daily eligibility
========================================================= */

describe("Daily progress eligibility", () => {
  it("excludes future dates", () => {
    const revision = createTestHabitRevision();

    const progress = dailyProgress(
      revision,
      [],
      "2026-12-05"
    );

    expect(progress.eligible).toBe(false);

    expect(progress.status).toBe("not-scheduled");
  });

  it("excludes dates before the habit starts", () => {
    const revision = createTestHabitRevision();

    const progress = dailyProgress(
      revision,
      [],
      "2026-11-29"
    );

    expect(progress.eligible).toBe(false);
  });

  it("excludes dates after the habit ends", () => {
    const revision = createTestHabitRevision({
      endDate: "2026-12-03",
    });

    const progress = dailyProgress(revision);

    expect(progress.eligible).toBe(false);

    expect(progress.status).toBe("not-scheduled");
  });

  it("excludes unscheduled weekdays", () => {
    const revision = createTestHabitRevision({
      recurrence: {
        type: "selected-days",
        days: ["monday", "wednesday"],
      },
    });

    const progress = dailyProgress(revision);

    expect(progress.eligible).toBe(false);

    expect(progress.status).toBe("not-scheduled");
  });

  it("identifies paused habits", () => {
    const revision = createTestHabitRevision({
      status: "paused",
    });

    const progress = dailyProgress(revision);

    expect(progress.eligible).toBe(false);

    expect(progress.status).toBe("paused");
  });

  it("identifies archived habits", () => {
    const revision = createTestHabitRevision({
      status: "archived",
    });

    const progress = dailyProgress(revision);

    expect(progress.eligible).toBe(false);

    expect(progress.status).toBe("archived");
  });

  it("excludes dates without historical revisions", () => {
    const progress = calculateHabitDailyProgress({
      habitId: TEST_HABIT_ID,
      revisions: [],
      records: [],
      dateKey: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(progress.eligible).toBe(false);

    expect(progress.habitRevisionId).toBeNull();
  });
});

/* =========================================================
   Historical progress preservation
========================================================= */

describe("Historical habit progress", () => {
  const { revision: original } =
    createQuantityHabitFixture(10);

  const updated = createTestHabitRevision({
    ...original,
    id: "revision-updated",
    revisionNumber: 2,
    effectiveFrom: "2026-12-03",
    tracking: {
      type: "quantity",
      target: 20,
      unit: "pages",
    },
  });

  const revisions = [
    original,
    updated,
  ];

  it("preserves completion under the original target", () => {
    const record = createTestHabitRecord({
      dateKey: "2026-12-02",
      value: 10,
    });

    const progress = calculateHabitDailyProgress({
      habitId: TEST_HABIT_ID,
      revisions,
      records: [record],
      dateKey: "2026-12-02",
      today: TEST_TODAY,
    });

    expect(progress.status).toBe("completed");

    expect(progress.target).toBe(10);

    expect(progress.habitRevisionId).toBe(
      original.id
    );
  });

  it("evaluates newer records against the updated target", () => {
    const record = createTestHabitRecord({
      habitRevisionId: updated.id,
      dateKey: TEST_TODAY,
      value: 10,
    });

    const progress = calculateHabitDailyProgress({
      habitId: TEST_HABIT_ID,
      revisions,
      records: [record],
      dateKey: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(progress.status).toBe("in-progress");

    expect(progress.target).toBe(20);

    expect(progress.progressPercentage).toBe(50);
  });

  it("accepts older record references after presentation-only changes", () => {
    const renamed = createTestHabitRevision({
      ...original,
      id: "revision-renamed",
      revisionNumber: 2,
      effectiveFrom: TEST_TODAY,
      name: "Evening Reading",
      color: "purple",
    });

    const record = createTestHabitRecord({
      dateKey: TEST_TODAY,
      value: 10,
    });

    const progress = calculateHabitDailyProgress({
      habitId: TEST_HABIT_ID,
      revisions: [original, renamed],
      records: [record],
      dateKey: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(progress.status).toBe("completed");
  });

  it("rejects records referencing missing revisions", () => {
    const record = createTestHabitRecord({
      habitRevisionId: "missing-revision",
      dateKey: TEST_TODAY,
      value: 10,
    });

    expect(() =>
      calculateHabitDailyProgress({
        habitId: TEST_HABIT_ID,
        revisions,
        records: [record],
        dateKey: TEST_TODAY,
        today: TEST_TODAY,
      })
    ).toThrow();
  });

  it("rejects records referencing incompatible tracking revisions", () => {
    const record = createTestHabitRecord({
      habitRevisionId: original.id,
      dateKey: TEST_TODAY,
      value: 10,
    });

    expect(() =>
      calculateHabitDailyProgress({
        habitId: TEST_HABIT_ID,
        revisions,
        records: [record],
        dateKey: TEST_TODAY,
        today: TEST_TODAY,
      })
    ).toThrow();
  });
});

/* =========================================================
   Progress ranges
========================================================= */

describe("Habit progress ranges", () => {
  it("returns progress for every requested date", () => {
    const revision = createTestHabitRevision();

    const progress = calculateHabitProgressRange({
      habitId: TEST_HABIT_ID,
      revisions: [revision],
      records: [],
      startDate: "2026-12-01",
      endDate: "2026-12-04",
      today: TEST_TODAY,
    });

    expect(progress).toHaveLength(4);

    expect(
      progress.map((item) => item.dateKey)
    ).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ]);
  });

  it("combines completed, missed and pending dates", () => {
    const revision = createTestHabitRevision();

    const records = [
      createTestHabitRecord({
        dateKey: "2026-12-01",
      }),
      createTestHabitRecord({
        dateKey: "2026-12-03",
      }),
    ];

    const progress = calculateHabitProgressRange({
      habitId: TEST_HABIT_ID,
      revisions: [revision],
      records,
      startDate: "2026-12-01",
      endDate: "2026-12-04",
      today: TEST_TODAY,
    });

    expect(
      progress.map((item) => item.status)
    ).toEqual([
      "completed",
      "missed",
      "completed",
      "pending",
    ]);
  });
});

/* =========================================================
   Weekly frequency progress
========================================================= */

describe("Weekly frequency progress", () => {
  const { revision } =
    createWeeklyFrequencyHabitFixture(3);

  it("returns the correct weekly boundaries", () => {
    const progress = weeklyProgress(revision);

    expect(progress?.weekStart).toBe(
      "2026-11-30"
    );

    expect(progress?.weekEnd).toBe(
      "2026-12-06"
    );
  });

  it("counts all eligible days in the current week", () => {
    const progress = weeklyProgress(revision);

    expect(progress?.eligibleDays).toBe(7);

    expect(progress?.finalized).toBe(false);
  });

  it("counts successful check-ins", () => {
    const records = [
      createTestHabitRecord({
        dateKey: "2026-11-30",
        value: 1,
      }),
      createTestHabitRecord({
        dateKey: "2026-12-01",
        value: 0,
      }),
      createTestHabitRecord({
        dateKey: "2026-12-02",
        value: 1,
      }),
    ];

    const progress = weeklyProgress(
      revision,
      records
    );

    expect(progress?.recordedDays).toBe(3);

    expect(progress?.completedDays).toBe(2);

    expect(progress?.completed).toBe(false);

    expect(progress?.progressPercentage).toBe(
      66.67
    );
  });

  it("completes a weekly target before the week ends", () => {
    const records = [
      createTestHabitRecord({
        dateKey: "2026-11-30",
      }),
      createTestHabitRecord({
        dateKey: "2026-12-01",
      }),
      createTestHabitRecord({
        dateKey: "2026-12-02",
      }),
    ];

    const progress = weeklyProgress(
      revision,
      records
    );

    expect(progress?.completedDays).toBe(3);

    expect(progress?.completed).toBe(true);

    expect(progress?.finalized).toBe(false);

    expect(progress?.progressPercentage).toBe(100);
  });

  it("does not count future records", () => {
    const records = [
      createTestHabitRecord({
        dateKey: "2026-12-05",
      }),
      createTestHabitRecord({
        dateKey: "2026-12-06",
      }),
    ];

    const progress = weeklyProgress(
      revision,
      records
    );

    expect(progress?.recordedDays).toBe(0);

    expect(progress?.completedDays).toBe(0);
  });

  it("finalizes a week after its ending date", () => {
    const progress = weeklyProgress(
      revision,
      [],
      TEST_TODAY,
      "2026-12-07"
    );

    expect(progress?.finalized).toBe(true);

    expect(progress?.completed).toBe(false);
  });

  it("does not finalize a week on its final day", () => {
    const progress = weeklyProgress(
      revision,
      [],
      "2026-12-06",
      "2026-12-06"
    );

    expect(progress?.finalized).toBe(false);
  });

  it("does not treat individual missing days as weekly failures", () => {
    const progress = dailyProgress(
      revision,
      [],
      "2026-12-01"
    );

    expect(progress.status).toBe("pending");
  });
});

/* =========================================================
   Weekly cumulative progress
========================================================= */

describe("Weekly cumulative progress", () => {
  const { revision } =
    createWeeklyTotalHabitFixture(150);

  it("accumulates recorded durations", () => {
    const records = [
      createTestHabitRecord({
        dateKey: "2026-11-30",
        value: 30,
      }),
      createTestHabitRecord({
        dateKey: "2026-12-01",
        value: 45,
      }),
      createTestHabitRecord({
        dateKey: "2026-12-02",
        value: 15,
      }),
    ];

    const progress = weeklyProgress(
      revision,
      records
    );

    expect(progress?.totalValue).toBe(90);

    expect(progress?.target).toBe(150);

    expect(progress?.progressPercentage).toBe(60);

    expect(progress?.completed).toBe(false);
  });

  it("completes the cumulative target", () => {
    const records = [
      createTestHabitRecord({
        dateKey: "2026-11-30",
        value: 75,
      }),
      createTestHabitRecord({
        dateKey: "2026-12-01",
        value: 75,
      }),
    ];

    const progress = weeklyProgress(
      revision,
      records
    );

    expect(progress?.totalValue).toBe(150);

    expect(progress?.completed).toBe(true);
  });

  it("preserves totals exceeding the weekly target", () => {
    const records = [
      createTestHabitRecord({
        dateKey: "2026-11-30",
        value: 100,
      }),
      createTestHabitRecord({
        dateKey: "2026-12-01",
        value: 100,
      }),
    ];

    const progress = weeklyProgress(
      revision,
      records
    );

    expect(progress?.totalValue).toBe(200);

    expect(progress?.progressPercentage).toBe(100);
  });

  it("does not apply the weekly target as a daily requirement", () => {
    const record = createTestHabitRecord({
      dateKey: TEST_TODAY,
      value: 30,
    });

    const progress = dailyProgress(
      revision,
      [record]
    );

    expect(progress.target).toBeNull();

    expect(progress.status).toBe("in-progress");

    expect(progress.value).toBe(30);
  });

  it("returns null weekly progress for ordinary daily habits", () => {
    const dailyRevision =
      createTestHabitRevision();

    expect(
      weeklyProgress(dailyRevision)
    ).toBeNull();
  });
});

/* =========================================================
   Weekly limit tracking
========================================================= */

describe("Weekly limit progress", () => {
  const revision = createTestHabitRevision({
    tracking: {
      type: "limit",
      target: 0,
      unit: "items",
    },
    recurrence: {
      type: "weekly-total",
      weekStartsOn: "monday",
    },
  });

  const weekDates = [
    "2026-11-30",
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
    "2026-12-04",
    "2026-12-05",
    "2026-12-06",
  ];

  function createZeroRecords() {
    return weekDates.map((dateKey) =>
      createTestHabitRecord({
        dateKey,
        value: 0,
      })
    );
  }

  it("does not complete an unrecorded weekly limit", () => {
    const progress = weeklyProgress(
      revision,
      [],
      TEST_TODAY,
      "2026-12-07"
    );

    expect(progress?.completed).toBe(false);
  });

  it("does not complete an unfinished weekly limit", () => {
    const progress = weeklyProgress(
      revision,
      createZeroRecords(),
      "2026-12-06",
      "2026-12-06"
    );

    expect(progress?.completed).toBe(false);

    expect(progress?.finalized).toBe(false);
  });

  it("completes a finalized week with every check-in recorded", () => {
    const progress = weeklyProgress(
      revision,
      createZeroRecords(),
      TEST_TODAY,
      "2026-12-07"
    );

    expect(progress?.completed).toBe(true);

    expect(progress?.recordedDays).toBe(7);

    expect(progress?.totalValue).toBe(0);

    expect(progress?.progressPercentage).toBe(100);
  });

  it("does not complete a finalized week with missing check-ins", () => {
    const records = createZeroRecords().slice(
      0,
      6
    );

    const progress = weeklyProgress(
      revision,
      records,
      TEST_TODAY,
      "2026-12-07"
    );

    expect(progress?.completed).toBe(false);

    expect(progress?.recordedDays).toBe(6);
  });

  it("does not complete a week exceeding the limit", () => {
    const records = createZeroRecords();

    records[0] = {
      ...records[0],
      value: 1,
    };

    const progress = weeklyProgress(
      revision,
      records,
      TEST_TODAY,
      "2026-12-07"
    );

    expect(progress?.completed).toBe(false);

    expect(progress?.totalValue).toBe(1);

    expect(progress?.progressPercentage).toBe(0);
  });
});

/* =========================================================
   Partial weekly periods
========================================================= */

describe("Partial weekly progress", () => {
  it("respects a habit starting midway through the week", () => {
    const revision = createTestHabitRevision({
      startDate: "2026-12-03",
      effectiveFrom: "2026-12-03",
      recurrence: {
        type: "weekly-frequency",
        targetDays: 3,
        weekStartsOn: "monday",
      },
    });

    const progress = weeklyProgress(revision);

    expect(progress?.eligibleDays).toBe(4);

    expect(progress?.target).toBe(3);
  });

  it("respects a habit ending midway through the week", () => {
    const revision = createTestHabitRevision({
      endDate: "2026-12-02",
      recurrence: {
        type: "weekly-frequency",
        targetDays: 3,
        weekStartsOn: "monday",
      },
    });

    const progress = weeklyProgress(revision);

    expect(progress?.eligibleDays).toBe(3);
  });

  it("excludes paused dates from weekly eligibility", () => {
    const { revision: original } =
      createWeeklyFrequencyHabitFixture(3);

    const paused = createTestHabitRevision({
      ...original,
      id: "revision-paused",
      revisionNumber: 2,
      effectiveFrom: "2026-12-02",
      status: "paused",
    });

    const resumed = createTestHabitRevision({
      ...original,
      id: "revision-resumed",
      revisionNumber: 3,
      effectiveFrom: "2026-12-04",
      status: "active",
    });

    const progress = calculateHabitWeeklyProgress({
      habitId: TEST_HABIT_ID,
      revisions: [
        original,
        paused,
        resumed,
      ],
      records: [],
      dateKey: TEST_TODAY,
      today: TEST_TODAY,
    });

    expect(progress?.eligibleDays).toBe(5);
  });
});