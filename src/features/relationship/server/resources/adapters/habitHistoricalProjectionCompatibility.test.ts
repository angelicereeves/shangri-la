import { describe, expect, it } from "vitest";

import type {
  Habit,
  HabitConfiguration,
  HabitRecord,
  HabitRevision,
  HabitStatus,
} from "@/types/habits";

import {
  createTestHabit,
  createTestHabitRevision,
  createTestHabitRecord,
  createBooleanHabitFixture,
  createQuantityHabitFixture,
  createDurationHabitFixture,
  createLimitHabitFixture,
  createWeeklyFrequencyHabitFixture,
  createWeeklyTotalHabitFixture,
} from "@/features/habits/testing/fixtures";

import {
  createHabitRevisionSnapshot,
  extractHabitConfiguration,
  getHabitStructuralRevisionDate,
} from "@/features/habits/utils/revisions";

import {
  sharedHabitContentSchema,
} from "@/lib/validation/relationship/projections/habits";

import {
  projectHabitSharedContent,
} from "./habitProjections";

/* =========================================================
   Historical projection fixtures
========================================================= */

type HistoricalFixture = {
  habit: Habit;
  revisions: HabitRevision[];
};

function initialFixture(
  fixture: {
    habit: Habit;
    revision: HabitRevision;
  },
): HistoricalFixture {
  return {
    habit: fixture.habit,
    revisions: [fixture.revision],
  };
}

function revise(
  fixture: HistoricalFixture,
  changes: Partial<HabitConfiguration>,
  effectiveFrom: string,
  status: HabitStatus = fixture.habit.status,
  createdOn = effectiveFrom,
): HistoricalFixture {
  const revisionNumber =
    fixture.revisions.length + 1;

  const configuration = extractHabitConfiguration({
    ...fixture.habit,
    ...changes,
  });

  const createdAt =
    `${createdOn}T08:00:00.000Z`;

  const revision = createHabitRevisionSnapshot({
    id: `historical-revision-${revisionNumber}`,
    habit: fixture.habit,
    configuration,
    status,
    effectiveFrom,
    revisionNumber,
    createdAt,
  });

  const habit = createTestHabit({
    ...fixture.habit,
    ...configuration,
    status,
    currentRevisionId: revision.id,
    version: fixture.habit.version + 1,
    updatedAt: createdAt,
  });

  return {
    habit,
    revisions: [
      ...fixture.revisions,
      revision,
    ],
  };
}

function record(
  fixture: HistoricalFixture,
  revisionIndex: number,
  dateKey: string,
  value: number,
  overrides: Partial<HabitRecord> = {},
): HabitRecord {
  return createTestHabitRecord({
    habitId: fixture.habit.id,
    userId: fixture.habit.userId,
    habitRevisionId:
      fixture.revisions[revisionIndex].id,
    dateKey,
    value,
    timezone: fixture.habit.timezone,
    createdAt: `${dateKey}T09:00:00.000Z`,
    updatedAt: `${dateKey}T09:00:00.000Z`,
    ...overrides,
  });
}

function project(
  fixture: HistoricalFixture,
  records: HabitRecord[],
  today: string,
) {
  const raw = projectHabitSharedContent(
    fixture.habit,
    fixture.revisions,
    records,
    new Date(`${today}T12:00:00.000Z`),
  );

  const parsed =
    sharedHabitContentSchema.parse(raw);

  expect(parsed).toEqual(raw);

  return parsed;
}

/* =========================================================
   Historical tracking targets
========================================================= */

describe("historical Habit tracking compatibility", () => {
  it.each([
    [10, 20],
    [20, 10],
  ])(
    "preserves quantity history when target changes from %s to %s",
    (previousTarget, nextTarget) => {
      const initial = initialFixture(
        createQuantityHabitFixture(previousTarget),
      );

      const fixture = revise(
        initial,
        {
          tracking: {
            type: "quantity",
            target: nextTarget,
            unit: "pages",
          },
        },
        "2026-12-03",
        "active",
        "2026-12-02",
      );

      const result = project(
        fixture,
        [
          record(
            fixture, 0,
            "2026-12-02",
            previousTarget,
          ),
          record(
            fixture, 1,
            "2026-12-03",
            nextTarget,
          ),
        ],
        "2026-12-03",
      );

      expect(result.habit.tracking).toEqual({
        type: "quantity",
        target: nextTarget,
        unit: "pages",
      });

      expect(result.currentDay).toMatchObject({
        value: nextTarget,
        target: nextTarget,
        status: "completed",
      });

      expect(
        result.recentHistory.map(
          (entry) => entry.value,
        ),
      ).toEqual([
        previousTarget,
        nextTarget,
      ]);
    },
  );

  it("preserves historical duration values", () => {
    const fixture = revise(
      initialFixture(
        createDurationHabitFixture(30),
      ),
      {
        tracking: {
          type: "duration",
          target: 60,
        },
      },
      "2026-12-03",
      "active",
      "2026-12-02",
    );

    const result = project(
      fixture,
      [
        record(fixture, 0, "2026-12-02", 30),
        record(fixture, 1, "2026-12-03", 45),
      ],
      "2026-12-03",
    );

    expect(result.currentDay).toMatchObject({
      target: 60,
      value: 45,
      progressPercentage: 75,
    });

    expect(result.recentHistory[0].value)
      .toBe(30);
  });

  it("preserves historical limit values", () => {
    const fixture = revise(
      initialFixture(
        createLimitHabitFixture(5),
      ),
      {
        tracking: {
          type: "limit",
          target: 2,
          unit: "cigarettes",
        },
      },
      "2026-12-03",
      "active",
      "2026-12-02",
    );

    const result = project(
      fixture,
      [
        record(fixture, 0, "2026-12-02", 4),
        record(fixture, 1, "2026-12-03", 1),
      ],
      "2026-12-03",
    );

    expect(result.currentDay).toMatchObject({
      target: 2,
      value: 1,
      status: "completed",
    });

    expect(result.recentHistory[0].value)
      .toBe(4);
  });
});

/* =========================================================
   Tracking type transitions
========================================================= */

describe("historical Habit tracking transitions", () => {
  it("accepts historical boolean records after switching to quantity", () => {
    const fixture = revise(
      initialFixture(
        createBooleanHabitFixture(),
      ),
      {
        tracking: {
          type: "quantity",
          target: 10,
          unit: "pages",
        },
      },
      "2026-12-03",
      "active",
      "2026-12-02",
    );

    const result = project(
      fixture,
      [
        record(fixture, 0, "2026-12-02", 1),
        record(fixture, 1, "2026-12-03", 10),
      ],
      "2026-12-03",
    );

    expect(result.habit.tracking.type)
      .toBe("quantity");

    expect(
      result.recentHistory.map(
        (entry) => entry.value,
      ),
    ).toEqual([1, 10]);
  });

  it("accepts historical numerical records after switching to boolean", () => {
    const fixture = revise(
      initialFixture(
        createQuantityHabitFixture(10),
      ),
      {
        tracking: {
          type: "boolean",
        },
      },
      "2026-12-03",
      "active",
      "2026-12-02",
    );

    const result = project(
      fixture,
      [
        record(fixture, 0, "2026-12-02", 10),
        record(fixture, 1, "2026-12-03", 1),
      ],
      "2026-12-03",
    );

    expect(result.habit.tracking.type)
      .toBe("boolean");

    expect(
      result.recentHistory.map(
        (entry) => entry.value,
      ),
    ).toEqual([10, 1]);
  });
});

/* =========================================================
   Future-effective revisions
========================================================= */

describe("future-effective Habit projection compatibility", () => {
  it("distinguishes latest tracking configuration from today's target", () => {
    const initial = initialFixture(
      createQuantityHabitFixture(10),
    );

    const effectiveFrom =
      getHabitStructuralRevisionDate(
        initial.habit,
        "2026-12-03",
      );

    expect(effectiveFrom)
      .toBe("2026-12-04");

    const fixture = revise(
      initial,
      {
        tracking: {
          type: "quantity",
          target: 20,
          unit: "pages",
        },
      },
      effectiveFrom,
      "active",
      "2026-12-03",
    );

    const result = project(
      fixture,
      [
        record(fixture, 0, "2026-12-03", 10),
      ],
      "2026-12-03",
    );

    expect(result.habit.tracking)
      .toMatchObject({ target: 20 });

    expect(result.currentDay).toMatchObject({
      target: 10,
      value: 10,
      status: "completed",
    });

    expect(result.concurrency.version)
      .toBe(2);
  });

  it("applies the new target on its effective date", () => {
    const fixture = revise(
      initialFixture(
        createQuantityHabitFixture(10),
      ),
      {
        tracking: {
          type: "quantity",
          target: 20,
          unit: "pages",
        },
      },
      "2026-12-04",
      "active",
      "2026-12-03",
    );

    const result = project(
      fixture,
      [
        record(fixture, 0, "2026-12-03", 10),
        record(fixture, 1, "2026-12-04", 10),
      ],
      "2026-12-04",
    );

    expect(result.currentDay).toMatchObject({
      target: 20,
      value: 10,
      progressPercentage: 50,
    });
  });
});

/* =========================================================
   Historical recurrence transitions
========================================================= */

describe("historical Habit recurrence compatibility", () => {
  it("preserves daily history after switching to selected days", () => {
    const fixture = revise(
      initialFixture(
        createBooleanHabitFixture(),
      ),
      {
        recurrence: {
          type: "selected-days",
          days: ["monday", "wednesday"],
        },
      },
      "2026-12-03",
      "active",
      "2026-12-02",
    );

    const result = project(
      fixture,
      [
        record(fixture, 0, "2026-12-01", 1),
        record(fixture, 0, "2026-12-02", 1),
      ],
      "2026-12-03",
    );

    expect(result.currentDay).toMatchObject({
      eligible: false,
      status: "not-scheduled",
      recordEditable: false,
    });

    expect(result.recentHistory)
      .toHaveLength(2);
  });

  it("preserves daily progress before a weekly recurrence takes effect", () => {
    const fixture = revise(
      initialFixture(
        createBooleanHabitFixture(),
      ),
      {
        recurrence: {
          type: "weekly-frequency",
          targetDays: 3,
          weekStartsOn: "monday",
        },
      },
      "2026-12-04",
      "active",
      "2026-12-03",
    );

    const result = project(
      fixture,
      [
        record(fixture, 0, "2026-12-03", 1),
      ],
      "2026-12-03",
    );

    expect(result.habit.recurrence.type)
      .toBe("weekly-frequency");

    expect(result.currentWeek).toBeNull();

    expect(result.currentDay.status)
      .toBe("completed");
  });

  it("preserves the effective weekly period before switching to daily", () => {
    const initial = initialFixture(
      createWeeklyFrequencyHabitFixture(3),
    );

    const effectiveFrom =
      getHabitStructuralRevisionDate(
        initial.habit,
        "2026-12-03",
      );

    expect(effectiveFrom)
      .toBe("2026-12-07");

    const fixture = revise(
      initial,
      {
        recurrence: {
          type: "daily",
        },
      },
      effectiveFrom,
      "active",
      "2026-12-03",
    );

    const result = project(
      fixture,
      [
        record(fixture, 0, "2026-12-01", 1),
        record(fixture, 0, "2026-12-02", 1),
      ],
      "2026-12-03",
    );

    expect(result.habit.recurrence.type)
      .toBe("daily");

    expect(result.currentWeek).toMatchObject({
      target: 3,
      weekStart: "2026-11-30",
      weekEnd: "2026-12-06",
      finalized: false,
    });
  });
});

/* =========================================================
   Weekly structural revisions
========================================================= */

describe("historical weekly Habit compatibility", () => {
  it("preserves the effective weekly frequency target", () => {
    const fixture = revise(
      initialFixture(
        createWeeklyFrequencyHabitFixture(3),
      ),
      {
        recurrence: {
          type: "weekly-frequency",
          targetDays: 5,
          weekStartsOn: "monday",
        },
      },
      "2026-12-07",
      "active",
      "2026-12-03",
    );

    const result = project(
      fixture,
      [
        record(fixture, 0, "2026-12-01", 1),
        record(fixture, 0, "2026-12-02", 1),
      ],
      "2026-12-03",
    );

    expect(result.habit.recurrence)
      .toMatchObject({ targetDays: 5 });

    expect(result.currentWeek)
      .toMatchObject({
        target: 3,
        completedDays: 2,
      });
  });

  it("preserves the effective weekly cumulative target", () => {
    const fixture = revise(
      initialFixture(
        createWeeklyTotalHabitFixture(150),
      ),
      {
        tracking: {
          type: "duration",
          target: 300,
        },
      },
      "2026-12-07",
      "active",
      "2026-12-03",
    );

    const result = project(
      fixture,
      [
        record(fixture, 0, "2026-12-01", 30),
        record(fixture, 0, "2026-12-02", 45),
      ],
      "2026-12-03",
    );

    expect(result.habit.tracking)
      .toMatchObject({ target: 300 });

    expect(result.currentWeek)
      .toMatchObject({
        target: 150,
        totalValue: 75,
        progressPercentage: 50,
      });
  });

  it("applies a weekly target revision at the next week boundary", () => {
    const fixture = revise(
      initialFixture(
        createWeeklyTotalHabitFixture(150),
      ),
      {
        tracking: {
          type: "duration",
          target: 300,
        },
      },
      "2026-12-07",
      "active",
      "2026-12-03",
    );

    const result = project(
      fixture,
      [
        record(fixture, 0, "2026-12-02", 150),
        record(fixture, 1, "2026-12-07", 75),
      ],
      "2026-12-07",
    );

    expect(result.currentWeek)
      .toMatchObject({
        weekStart: "2026-12-07",
        target: 300,
        totalValue: 75,
        progressPercentage: 25,
      });

    expect(result.recentHistory)
      .toHaveLength(2);
  });
});

/* =========================================================
   Historical lifecycle revisions
========================================================= */

describe("historical Habit lifecycle compatibility", () => {
  it("preserves records when a Habit is paused", () => {
    const fixture = revise(
      initialFixture(
        createBooleanHabitFixture(),
      ),
      {},
      "2026-12-03",
      "paused",
    );

    const result = project(
      fixture,
      [
        record(fixture, 0, "2026-12-02", 1),
      ],
      "2026-12-03",
    );

    expect(result.habit.status)
      .toBe("paused");

    expect(result.currentDay).toMatchObject({
      eligible: false,
      status: "paused",
      recordEditable: false,
    });

    expect(result.recentHistory)
      .toHaveLength(1);
  });

  it("preserves historical records across pause and resume", () => {
    const paused = revise(
      initialFixture(
        createBooleanHabitFixture(),
      ),
      {},
      "2026-12-02",
      "paused",
    );

    const fixture = revise(
      paused,
      {},
      "2026-12-04",
      "active",
    );

    const result = project(
      fixture,
      [
        record(fixture, 0, "2026-12-01", 1),
        record(fixture, 2, "2026-12-04", 1),
      ],
      "2026-12-04",
    );

    expect(result.currentDay).toMatchObject({
      eligible: true,
      status: "completed",
    });

    expect(result.recentHistory)
      .toHaveLength(2);
  });

  it("preserves historical records without editability after archiving", () => {
    const fixture = revise(
      initialFixture(
        createBooleanHabitFixture(),
      ),
      {},
      "2026-12-03",
      "archived",
    );

    const result = project(
      fixture,
      [
        record(fixture, 0, "2026-12-01", 1),
        record(fixture, 0, "2026-12-02", 1),
      ],
      "2026-12-03",
    );

    expect(result.habit.status)
      .toBe("archived");

    expect(result.currentDay.recordEditable)
      .toBe(false);

    expect(result.recentHistory)
      .toHaveLength(2);

    expect(
      result.recentHistory.every(
        (entry) => !entry.recordEditable,
      ),
    ).toBe(true);
  });

  it.each(["paused", "archived"] as const)(
    "accepts an existing current-day record when the Habit becomes %s",
    (status) => {
      const fixture = revise(
        initialFixture(
          createBooleanHabitFixture(),
        ),
        {},
        "2026-12-03",
        status,
      );

      const result = project(
        fixture,
        [
          record(fixture, 0, "2026-12-03", 1),
        ],
        "2026-12-03",
      );

      expect(result.currentDay.recordEditable)
        .toBe(false);

      expect(result.recentHistory)
        .toHaveLength(1);

      expect(result.currentDay.expectedRecord)
        .not.toBeNull();
    },
  );
});

/* =========================================================
   Revision ordering and privacy
========================================================= */

describe("historical Habit projection integrity", () => {
  it("accepts a future-effective original revision", () => {
    const habit = createTestHabit({
      startDate: "2026-12-07",
    });

    const revision = createTestHabitRevision({
      startDate: "2026-12-07",
      effectiveFrom: "2026-12-07",
    });

    const result = project(
      initialFixture({ habit, revision }),
      [],
      "2026-12-03",
    );

    expect(result.currentDay).toMatchObject({
      eligible: false,
      status: "not-scheduled",
      recordEditable: false,
    });

    expect(result.currentWeek).toBeNull();
    expect(result.recentHistory).toEqual([]);
  });

  it("preserves record concurrency without exposing private historical metadata", () => {
    const fixture = revise(
      initialFixture(
        createQuantityHabitFixture(10),
      ),
      {
        tracking: {
          type: "boolean",
        },
      },
      "2026-12-03",
      "active",
      "2026-12-02",
    );

    const historicalRecord = record(
      fixture,
      0,
      "2026-12-02",
      10,
      {
        notes: "PRIVATE_HISTORICAL_NOTE",
        version: 3,
      },
    );

    const result = project(
      fixture,
      [
        historicalRecord,
        record(
          fixture, 1,
          "2026-12-03",
          1,
          { source: "schedule" },
        ),
      ],
      "2026-12-03",
    );

    expect(result.recentHistory[0])
      .toEqual({
        dateKey: "2026-12-02",
        effectiveTracking: { type: "quantity", target: 10, unit: "pages" },
        value: 10,
        expectedRecord: {
          version: 3,
          createdAt: historicalRecord.createdAt,
        },
        recordEditable: true,
      });

    expect(result.currentDay.recordEditable)
      .toBe(false);

    expect(result.recentHistory[1].recordEditable)
      .toBe(false);

    expect(JSON.stringify(result))
      .not.toContain("PRIVATE_HISTORICAL_NOTE");

    expect(result.recentHistory[0])
      .not.toHaveProperty("habitRevisionId");

    expect(result.recentHistory[0])
      .not.toHaveProperty("userId");

    expect(result.recentHistory[0])
      .not.toHaveProperty("notes");

    expect(result.recentHistory[0])
      .not.toHaveProperty("source");
  });
});
