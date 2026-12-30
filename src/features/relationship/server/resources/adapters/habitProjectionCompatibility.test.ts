import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  createTestHabit,
  createTestHabitRevision,
  createTestHabitRecord,
} from "@/features/habits/testing/fixtures";

import {
  sharedHabitContentSchema,
} from "@/lib/validation/relationship/projections/habits";

import {
  projectHabitSharedContent,
} from "./habitProjections";

import type {
  SharedHabitContent,
} from "@/lib/validation/relationship/projections/habits";

/* =========================================================
   Compatibility helpers
========================================================= */

const NOW = new Date(
  "2026-12-04T10:00:00.000Z",
);

function validateProjection(
  projection: unknown,
): SharedHabitContent {
  const result =
    sharedHabitContentSchema.safeParse(projection);

  if (!result.success) {
    throw new Error(
      "Backend Habit projection failed frontend validation:\n" +
        JSON.stringify(
          result.error.issues,
          null,
          2,
        ),
    );
  }

  expect(result.data).toEqual(projection);

  return result.data;
}

/* =========================================================
   Basic backend projection compatibility
========================================================= */

describe("Habit backend projection compatibility", () => {
  it("accepts the authoritative empty-record projection", () => {
    const habit = createTestHabit();
    const revision = createTestHabitRevision();

    const projection = projectHabitSharedContent(
      habit,
      [revision],
      [],
      NOW,
    );

    const content = validateProjection(projection);

    expect(content.currentDay.expectedRecord)
      .toBeNull();

    expect(content.currentDay.value)
      .toBeNull();

    expect(content.recentHistory)
      .toEqual([]);

    expect(content.statistics.totalRecords)
      .toBe(0);

    expect(content.statistics.complete)
      .toBe(false);
  });

  it("accepts the authoritative recorded projection", () => {
    const habit = createTestHabit();
    const revision = createTestHabitRevision();

    const record = createTestHabitRecord({
      dateKey: "2026-12-04",
    });

    const projection = projectHabitSharedContent(
      habit,
      [revision],
      [record],
      NOW,
    );

    const content = validateProjection(projection);

    expect(content.currentDay.value)
      .toBe(record.value);

    expect(content.currentDay.expectedRecord)
      .toEqual({
        version: record.version,
        createdAt: record.createdAt,
      });

    expect(content.recentHistory)
      .toHaveLength(1);
  });

  it("accepts updated record concurrency", () => {
    const habit = createTestHabit({
      version: 7,
    });

    const revision = createTestHabitRevision();

    const record = createTestHabitRecord({
      dateKey: "2026-12-04",
      version: 12,
    });

    const projection = projectHabitSharedContent(
      habit,
      [revision],
      [record],
      NOW,
    );

    const content = validateProjection(projection);

    expect(content.concurrency.version)
      .toBe(7);

    expect(content.currentDay.expectedRecord)
      .toEqual({
        version: 12,
        createdAt: record.createdAt,
      });

    expect(
      content.recentHistory[0].expectedRecord,
    ).toEqual(
      content.currentDay.expectedRecord,
    );
  });

  it("accepts Schedule-origin records", () => {
    const habit = createTestHabit();
    const revision = createTestHabitRevision();

    const record = createTestHabitRecord({
      dateKey: "2026-12-04",
      source: "schedule",
    });

    const projection = projectHabitSharedContent(
      habit,
      [revision],
      [record],
      NOW,
    );

    const content = validateProjection(projection);

    expect(content.currentDay.recordEditable)
      .toBe(false);

    expect(
      content.recentHistory[0].recordEditable,
    ).toBe(false);
  });

  it("accepts manual records", () => {
    const habit = createTestHabit();
    const revision = createTestHabitRevision();

    const record = createTestHabitRecord({
      dateKey: "2026-12-04",
      source: "manual",
    });

    const projection = projectHabitSharedContent(
      habit,
      [revision],
      [record],
      NOW,
    );

    const content = validateProjection(projection);

    expect(content.currentDay.recordEditable)
      .toBe(true);

    expect(
      content.recentHistory[0].recordEditable,
    ).toBe(true);
  });

  it("accepts sorted projections from unordered records", () => {
    const habit = createTestHabit();
    const revision = createTestHabitRevision();

    const records = [
      createTestHabitRecord({
        dateKey: "2026-12-04",
      }),

      createTestHabitRecord({
        dateKey: "2026-12-02",
      }),

      createTestHabitRecord({
        dateKey: "2026-12-03",
      }),
    ];

    const projection = projectHabitSharedContent(
      habit,
      [revision],
      records,
      NOW,
    );

    const content = validateProjection(projection);

    expect(
      content.recentHistory.map(
        (record) => record.dateKey,
      ),
    ).toEqual([
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ]);
  });

  it("accepts historical records without today's record", () => {
    const habit = createTestHabit();
    const revision = createTestHabitRevision();

    const record = createTestHabitRecord({
      dateKey: "2026-12-03",
    });

    const projection = projectHabitSharedContent(
      habit,
      [revision],
      [record],
      NOW,
    );

    const content = validateProjection(projection);

    expect(content.currentDay.expectedRecord)
      .toBeNull();

    expect(content.currentDay.value)
      .toBeNull();

    expect(content.recentHistory)
      .toHaveLength(1);

    expect(content.recentHistory[0].dateKey)
      .toBe("2026-12-03");
  });
});

/* =========================================================
   Initial backend privacy compatibility
========================================================= */

describe("Habit backend projection privacy compatibility", () => {
  it("validates the projection without exposing private notes", () => {
    const habit = createTestHabit();
    const revision = createTestHabitRevision();

    const record = createTestHabitRecord({
      dateKey: "2026-12-04",
      notes: "PRIVATE_OWNER_NOTE",
    });

    const projection = projectHabitSharedContent(
      habit,
      [revision],
      [record],
      NOW,
    );

    const content = validateProjection(projection);

    expect(JSON.stringify(projection))
      .not.toContain("PRIVATE_OWNER_NOTE");

    expect(JSON.stringify(content))
      .not.toContain("PRIVATE_OWNER_NOTE");
  });

  it("rejects a private field injected into a real projection", () => {
    const habit = createTestHabit();
    const revision = createTestHabitRevision();

    const projection = projectHabitSharedContent(
      habit,
      [revision],
      [],
      NOW,
    );

    validateProjection(projection);

    expect(
      sharedHabitContentSchema.safeParse({
        ...projection,
        ownerUserId: "PRIVATE_OWNER_ID",
      }).success,
    ).toBe(false);
  });

  it("rejects raw owner records attached to a real projection", () => {
    const habit = createTestHabit();
    const revision = createTestHabitRevision();

    const record = createTestHabitRecord({
      dateKey: "2026-12-04",
      notes: "PRIVATE_OWNER_NOTE",
    });

    const projection = projectHabitSharedContent(
      habit,
      [revision],
      [record],
      NOW,
    );

    validateProjection(projection);

    expect(
      sharedHabitContentSchema.safeParse({
        ...projection,
        records: [record],
      }).success,
    ).toBe(false);
  });
});

/* =========================================================
   Tracking and recurrence compatibility matrix
========================================================= */

type CompatibilityTracking =
  ReturnType<typeof createTestHabit>["tracking"];

type CompatibilityRecurrence =
  ReturnType<typeof createTestHabit>["recurrence"];

interface TrackingCompatibilityCase {
  name: string;
  tracking: CompatibilityTracking;
  partialValue: number;
  completedValue: number;
}

interface RecurrenceCompatibilityCase {
  name: string;
  recurrence: CompatibilityRecurrence;
}

const trackingCases: TrackingCompatibilityCase[] = [
  {
    name: "boolean",
    tracking: {
      type: "boolean",
    },
    partialValue: 0,
    completedValue: 1,
  },
  {
    name: "quantity",
    tracking: {
      type: "quantity",
      target: 8,
      unit: "glasses",
    },
    partialValue: 4,
    completedValue: 8,
  },
  {
    name: "duration",
    tracking: {
      type: "duration",
      target: 60,
    },
    partialValue: 30,
    completedValue: 60,
  },
  {
    name: "limit",
    tracking: {
      type: "limit",
      target: 4,
      unit: "cups",
    },
    partialValue: 6,
    completedValue: 2,
  },
];

const recurrenceCases: RecurrenceCompatibilityCase[] = [
  {
    name: "daily",
    recurrence: {
      type: "daily",
    },
  },
  {
    name: "selected-days",
    recurrence: {
      type: "selected-days",
      days: ["monday", "wednesday", "friday"],
    },
  },
  {
    name: "weekly-frequency",
    recurrence: {
      type: "weekly-frequency",
      targetDays: 3,
      weekStartsOn: "monday",
    },
  },
  {
    name: "weekly-total",
    recurrence: {
      type: "weekly-total",
      weekStartsOn: "monday",
    },
  },
];

const compatibilityCases = trackingCases.flatMap(
  (trackingCase) =>
    recurrenceCases
      .filter(
        (recurrenceCase) =>
          !(
            trackingCase.tracking.type === "boolean" &&
            recurrenceCase.recurrence.type === "weekly-total"
          ),
      )
      .map((recurrenceCase) => ({
        name:
          `${trackingCase.name} / ${recurrenceCase.name}`,

        tracking: trackingCase.tracking,

        recurrence: recurrenceCase.recurrence,

        partialValue: trackingCase.partialValue,

        completedValue: trackingCase.completedValue,
      })),
);

/* =========================================================
   All supported tracking and recurrence combinations
========================================================= */

describe("Habit tracking and recurrence compatibility", () => {
  it("covers all 15 supported combinations", () => {
    expect(compatibilityCases).toHaveLength(15);
  });

  describe.each(compatibilityCases)(
    "$name",
    ({
      tracking,
      recurrence,
      partialValue,
      completedValue,
    }) => {
      function configuration() {
        return {
          habit: createTestHabit({
            tracking,
            recurrence,
          }),

          revision: createTestHabitRevision({
            tracking,
            recurrence,
          }),
        };
      }

      it("accepts unrecorded progress", () => {
        const { habit, revision } = configuration();

        const content = validateProjection(
          projectHabitSharedContent(
            habit,
            [revision],
            [],
            NOW,
          ),
        );

        expect(content.habit.tracking)
          .toEqual(tracking);

        expect(content.currentDay.effectiveTracking)
          .toEqual(tracking);

        expect(content.habit.recurrence)
          .toEqual(recurrence);

        expect(content.currentDay.eligible)
          .toBe(true);

        expect(content.currentDay.status)
          .toBe("pending");

        expect(content.currentDay.value)
          .toBeNull();

        expect(content.currentDay.expectedRecord)
          .toBeNull();

        expect(content.currentDay.recordEditable)
          .toBe(true);

        expect(content.statistics.totalRecords)
          .toBe(0);

        expect(content.recentHistory)
          .toEqual([]);
      });

      it("accepts recorded progress below the completion condition", () => {
        const { habit, revision } = configuration();

        const record = createTestHabitRecord({
          dateKey: "2026-12-04",
          value: partialValue,
        });

        const content = validateProjection(
          projectHabitSharedContent(
            habit,
            [revision],
            [record],
            NOW,
          ),
        );

        expect(content.currentDay.value)
          .toBe(partialValue);

        expect(content.currentDay.status)
          .toBe("in-progress");

        expect(content.currentDay.expectedRecord)
          .toEqual({
            version: record.version,
            createdAt: record.createdAt,
          });

        expect(content.statistics.totalRecords)
          .toBe(1);

        expect(content.recentHistory)
          .toHaveLength(1);

        expect(content.recentHistory[0]?.effectiveTracking)
          .toEqual(tracking);
      });

      it("accepts values satisfying the tracking target", () => {
        const { habit, revision } = configuration();

        const record = createTestHabitRecord({
          dateKey: "2026-12-04",
          value: completedValue,
        });

        const content = validateProjection(
          projectHabitSharedContent(
            habit,
            [revision],
            [record],
            NOW,
          ),
        );

        expect(content.currentDay.value)
          .toBe(completedValue);

        if (recurrence.type === "weekly-total") {
          expect(content.currentDay.status)
            .toBe("in-progress");

          expect(content.currentDay.target)
            .toBeNull();

          expect(content.currentDay.progressPercentage)
            .toBeNull();
        } else {
          expect(content.currentDay.status)
            .toBe("completed");

          expect(content.currentDay.progressPercentage)
            .toBe(100);
        }

        expect(content.statistics.totalRecords)
          .toBe(1);
      });

      it("accepts zero-value records", () => {
        const { habit, revision } = configuration();

        const record = createTestHabitRecord({
          dateKey: "2026-12-04",
          value: 0,
        });

        const content = validateProjection(
          projectHabitSharedContent(
            habit,
            [revision],
            [record],
            NOW,
          ),
        );

        expect(content.currentDay.value)
          .toBe(0);

        expect(content.currentDay.expectedRecord)
          .not.toBeNull();

        expect(content.statistics.totalRecords)
          .toBe(1);

        expect(content.statistics.totalValue)
          .toBe(0);

        expect(content.recentHistory[0].value)
          .toBe(0);
      });

      it("accepts the corresponding weekly projection", () => {
        const { habit, revision } = configuration();

        const content = validateProjection(
          projectHabitSharedContent(
            habit,
            [revision],
            [],
            NOW,
          ),
        );

        const weekly =
          recurrence.type === "weekly-frequency" ||
          recurrence.type === "weekly-total";

        if (weekly) {
          expect(content.currentWeek)
            .not.toBeNull();

          expect(content.currentWeek?.finalized)
            .toBe(false);

          expect(content.currentWeek?.weekStart)
            .toBe("2026-11-30");

          expect(content.currentWeek?.weekEnd)
            .toBe("2026-12-06");

          expect(content.statistics.streaks.unit)
            .toBe("weeks");
        } else {
          expect(content.currentWeek)
            .toBeNull();

          expect(content.statistics.streaks.unit)
            .toBe("days");
        }
      });
    },
  );
});

/* =========================================================
   Weekly aggregation compatibility
========================================================= */

describe("Habit weekly aggregation compatibility", () => {
  it("accepts a completed weekly-frequency target", () => {
    const tracking = {
      type: "boolean",
    } as const;

    const recurrence = {
      type: "weekly-frequency",
      targetDays: 3,
      weekStartsOn: "monday",
    } as const;

    const habit = createTestHabit({
      tracking,
      recurrence,
    });

    const revision = createTestHabitRevision({
      tracking,
      recurrence,
    });

    const records = [
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ].map((dateKey) =>
      createTestHabitRecord({
        dateKey,
        value: 1,
      }),
    );

    const content = validateProjection(
      projectHabitSharedContent(
        habit,
        [revision],
        records,
        NOW,
      ),
    );

    expect(content.currentWeek).toMatchObject({
      recordedDays: 3,
      completedDays: 3,
      target: 3,
      progressPercentage: 100,
      completed: true,
      finalized: false,
    });
  });

  it("accepts a completed weekly-total quantity target", () => {
    const tracking = {
      type: "quantity",
      target: 12,
      unit: "glasses",
    } as const;

    const recurrence = {
      type: "weekly-total",
      weekStartsOn: "monday",
    } as const;

    const habit = createTestHabit({
      tracking,
      recurrence,
    });

    const revision = createTestHabitRevision({
      tracking,
      recurrence,
    });

    const records = [
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ].map((dateKey) =>
      createTestHabitRecord({
        dateKey,
        value: 4,
      }),
    );

    const content = validateProjection(
      projectHabitSharedContent(
        habit,
        [revision],
        records,
        NOW,
      ),
    );

    expect(content.currentWeek).toMatchObject({
      recordedDays: 3,
      completedDays: 0,
      totalValue: 12,
      target: 12,
      progressPercentage: 100,
      completed: true,
      finalized: false,
    });

    expect(content.currentDay.status)
      .toBe("in-progress");
  });

  it("accepts a completed weekly-total duration target", () => {
    const tracking = {
      type: "duration",
      target: 90,
    } as const;

    const recurrence = {
      type: "weekly-total",
      weekStartsOn: "monday",
    } as const;

    const habit = createTestHabit({
      tracking,
      recurrence,
    });

    const revision = createTestHabitRevision({
      tracking,
      recurrence,
    });

    const records = [
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ].map((dateKey) =>
      createTestHabitRecord({
        dateKey,
        value: 30,
      }),
    );

    const content = validateProjection(
      projectHabitSharedContent(
        habit,
        [revision],
        records,
        NOW,
      ),
    );

    expect(content.currentWeek).toMatchObject({
      recordedDays: 3,
      completedDays: 0,
      totalValue: 90,
      target: 90,
      progressPercentage: 100,
      completed: true,
      finalized: false,
    });
  });

  it("accepts an unfinished weekly limit below its target", () => {
    const tracking = {
      type: "limit",
      target: 10,
      unit: "cups",
    } as const;

    const recurrence = {
      type: "weekly-total",
      weekStartsOn: "monday",
    } as const;

    const habit = createTestHabit({
      tracking,
      recurrence,
    });

    const revision = createTestHabitRevision({
      tracking,
      recurrence,
    });

    const records = [
      createTestHabitRecord({
        dateKey: "2026-12-04",
        value: 2,
      }),
    ];

    const content = validateProjection(
      projectHabitSharedContent(
        habit,
        [revision],
        records,
        NOW,
      ),
    );

    expect(content.currentWeek).toMatchObject({
      totalValue: 2,
      target: 10,
      progressPercentage: null,
      completed: false,
      finalized: false,
    });
  });

  it("accepts a weekly limit exceeding its target", () => {
    const tracking = {
      type: "limit",
      target: 10,
      unit: "cups",
    } as const;

    const recurrence = {
      type: "weekly-total",
      weekStartsOn: "monday",
    } as const;

    const habit = createTestHabit({
      tracking,
      recurrence,
    });

    const revision = createTestHabitRevision({
      tracking,
      recurrence,
    });

    const records = [
      createTestHabitRecord({
        dateKey: "2026-12-04",
        value: 12,
      }),
    ];

    const content = validateProjection(
      projectHabitSharedContent(
        habit,
        [revision],
        records,
        NOW,
      ),
    );

    expect(content.currentWeek).toMatchObject({
      totalValue: 12,
      target: 10,
      progressPercentage: 0,
      completed: false,
      finalized: false,
    });
  });
});

/* =========================================================
   Numerical boundary compatibility
========================================================= */

describe("Habit numerical boundary compatibility", () => {
  it.each([
    {
      value: 0,
      expectedStatus: "completed",
      expectedPercentage: 100,
    },
    {
      value: 1,
      expectedStatus: "in-progress",
      expectedPercentage: 0,
    },
  ])(
    "accepts daily zero-target limit with value $value",
    ({
      value,
      expectedStatus,
      expectedPercentage,
    }) => {
      const tracking = {
        type: "limit",
        target: 0,
        unit: "cups",
      } as const;

      const habit = createTestHabit({
        tracking,
      });

      const revision = createTestHabitRevision({
        tracking,
      });

      const record = createTestHabitRecord({
        dateKey: "2026-12-04",
        value,
      });

      const content = validateProjection(
        projectHabitSharedContent(
          habit,
          [revision],
          [record],
          NOW,
        ),
      );

      expect(content.currentDay).toMatchObject({
        value,
        target: 0,
        status: expectedStatus,
        progressPercentage: expectedPercentage,
      });
    },
  );

  it("accepts an unfinished zero-target weekly limit", () => {
    const tracking = {
      type: "limit",
      target: 0,
      unit: "cups",
    } as const;

    const recurrence = {
      type: "weekly-total",
      weekStartsOn: "monday",
    } as const;

    const habit = createTestHabit({
      tracking,
      recurrence,
    });

    const revision = createTestHabitRevision({
      tracking,
      recurrence,
    });

    const record = createTestHabitRecord({
      dateKey: "2026-12-04",
      value: 0,
    });

    const content = validateProjection(
      projectHabitSharedContent(
        habit,
        [revision],
        [record],
        NOW,
      ),
    );

    expect(content.currentWeek).toMatchObject({
      totalValue: 0,
      target: 0,
      progressPercentage: null,
      completed: false,
      finalized: false,
    });
  });

  it("accepts fractional quantity measurements", () => {
    const tracking = {
      type: "quantity",
      target: 2.5,
      unit: "liters",
    } as const;

    const habit = createTestHabit({
      tracking,
    });

    const revision = createTestHabitRevision({
      tracking,
    });

    const record = createTestHabitRecord({
      dateKey: "2026-12-04",
      value: 1.25,
    });

    const content = validateProjection(
      projectHabitSharedContent(
        habit,
        [revision],
        [record],
        NOW,
      ),
    );

    expect(content.currentDay).toMatchObject({
      value: 1.25,
      target: 2.5,
      progressPercentage: 50,
    });

    expect(content.statistics).toMatchObject({
      totalRecords: 1,
      totalValue: 1.25,
      averageValue: 1.25,
      personalBest: 1.25,
    });
  });

  it("accepts rounded daily progress percentages", () => {
    const tracking = {
      type: "quantity",
      target: 3,
      unit: "liters",
    } as const;

    const habit = createTestHabit({
      tracking,
    });

    const revision = createTestHabitRevision({
      tracking,
    });

    const record = createTestHabitRecord({
      dateKey: "2026-12-04",
      value: 2,
    });

    const content = validateProjection(
      projectHabitSharedContent(
        habit,
        [revision],
        [record],
        NOW,
      ),
    );

    expect(content.currentDay.progressPercentage)
      .toBe(66.67);
  });
});

/* =========================================================
   Historical tracking revision compatibility
========================================================= */

describe("Habit historical tracking revision compatibility", () => {
  const historicalTrackingCases: {
    name: string;
    previousTracking: CompatibilityTracking;
    currentTracking: CompatibilityTracking;
    historicalValue: number;
    currentValue: number;
  }[] = [
    {
      name: "quantity to boolean",
      previousTracking: {
        type: "quantity",
        target: 8,
        unit: "glasses",
      },
      currentTracking: {
        type: "boolean",
      },
      historicalValue: 8,
      currentValue: 1,
    },
    {
      name: "duration to boolean",
      previousTracking: {
        type: "duration",
        target: 60,
      },
      currentTracking: {
        type: "boolean",
      },
      historicalValue: 60,
      currentValue: 1,
    },
    {
      name: "limit to boolean",
      previousTracking: {
        type: "limit",
        target: 4,
        unit: "cups",
      },
      currentTracking: {
        type: "boolean",
      },
      historicalValue: 3,
      currentValue: 1,
    },
    {
      name: "boolean to quantity",
      previousTracking: {
        type: "boolean",
      },
      currentTracking: {
        type: "quantity",
        target: 10,
        unit: "glasses",
      },
      historicalValue: 1,
      currentValue: 10,
    },
    {
      name: "quantity target reduction",
      previousTracking: {
        type: "quantity",
        target: 100,
        unit: "repetitions",
      },
      currentTracking: {
        type: "quantity",
        target: 5,
        unit: "repetitions",
      },
      historicalValue: 100,
      currentValue: 5,
    },
    {
      name: "fractional quantity to boolean",
      previousTracking: {
        type: "quantity",
        target: 2.5,
        unit: "litres",
      },
      currentTracking: {
        type: "boolean",
      },
      historicalValue: 2.5,
      currentValue: 1,
    },
    {
      name: "duration to quantity",
      previousTracking: {
        type: "duration",
        target: 120,
      },
      currentTracking: {
        type: "quantity",
        target: 5,
        unit: "sessions",
      },
      historicalValue: 120,
      currentValue: 5,
    },
    {
      name: "quantity to limit",
      previousTracking: {
        type: "quantity",
        target: 20,
        unit: "items",
      },
      currentTracking: {
        type: "limit",
        target: 3,
        unit: "items",
      },
      historicalValue: 20,
      currentValue: 2,
    },
  ];

  it.each(historicalTrackingCases)(
    "preserves historical measurements after $name",
    ({
      previousTracking,
      currentTracking,
      historicalValue,
      currentValue,
    }) => {
      const previousRevision = createTestHabitRevision({
        tracking: previousTracking,
      });

      const currentRevision = createTestHabitRevision({
        id: "historical-tracking-revision-002",
        revisionNumber: 2,
        effectiveFrom: "2026-12-03",
        createdAt: "2026-12-03T08:00:00.000Z",
        tracking: currentTracking,
      });

      const habit = createTestHabit({
        tracking: currentTracking,
        currentRevisionId: currentRevision.id,
        version: 2,
        updatedAt: currentRevision.createdAt,
      });

      const historicalRecord = createTestHabitRecord({
        dateKey: "2026-12-02",
        habitRevisionId: previousRevision.id,
        value: historicalValue,
        notes: "Private historical measurement notes",
        createdAt: "2026-12-02T08:00:00.000Z",
        updatedAt: "2026-12-02T08:00:00.000Z",
      });

      const currentRecord = createTestHabitRecord({
        dateKey: "2026-12-04",
        habitRevisionId: currentRevision.id,
        value: currentValue,
        notes: "Private current measurement notes",
        createdAt: "2026-12-04T08:00:00.000Z",
        updatedAt: "2026-12-04T08:00:00.000Z",
      });

      const content = validateProjection(
        projectHabitSharedContent(
          habit,
          [previousRevision, currentRevision],
          [historicalRecord, currentRecord],
          NOW,
        ),
      );

      expect(content.habit.tracking)
        .toEqual(currentTracking);

      expect(content.concurrency.version)
        .toBe(2);

      expect(content.currentDay.value)
        .toBe(currentValue);

      expect(content.currentDay.expectedRecord)
        .toEqual({
          version: currentRecord.version,
          createdAt: currentRecord.createdAt,
        });

      expect(content.recentHistory)
        .toHaveLength(2);

      expect(content.recentHistory[0])
        .toMatchObject({
          dateKey: historicalRecord.dateKey,
          value: historicalValue,
          expectedRecord: {
            version: historicalRecord.version,
            createdAt: historicalRecord.createdAt,
          },
        });

      expect(content.recentHistory[1])
        .toMatchObject({
          dateKey: currentRecord.dateKey,
          value: currentValue,
        });

      expect(content.statistics.totalRecords)
        .toBe(2);

      const serialized = JSON.stringify(content);

      expect(serialized)
        .not.toContain(historicalRecord.notes);

      expect(serialized)
        .not.toContain(currentRecord.notes);

      expect(serialized)
        .not.toContain(previousRevision.id);

      expect(serialized)
        .not.toContain(currentRevision.id);
    },
  );
});

/* =========================================================
   Historical recurrence revision compatibility
========================================================= */

describe("Habit historical recurrence revision compatibility", () => {
  it("preserves historical records across a recurrence revision", () => {
    const originalRevision = createTestHabitRevision();

    const revisedConfiguration = createTestHabitRevision({
      ...originalRevision,
      id: "historical-recurrence-revision-002",
      revisionNumber: 2,
      effectiveFrom: "2026-12-03",
      createdAt: "2026-12-03T08:00:00.000Z",
      recurrence: {
        type: "daily",
      },
    });

    const habit = createTestHabit({
      recurrence: revisedConfiguration.recurrence,
      currentRevisionId: revisedConfiguration.id,
      version: 2,
      updatedAt: revisedConfiguration.createdAt,
    });

    const historicalRecord = createTestHabitRecord({
      dateKey: "2026-12-02",
      habitRevisionId: originalRevision.id,
      createdAt: "2026-12-02T08:00:00.000Z",
      updatedAt: "2026-12-02T08:00:00.000Z",
    });

    const boundaryRecord = createTestHabitRecord({
      dateKey: "2026-12-03",
      habitRevisionId: revisedConfiguration.id,
      createdAt: "2026-12-03T09:00:00.000Z",
      updatedAt: "2026-12-03T09:00:00.000Z",
    });

    const currentRecord = createTestHabitRecord({
      dateKey: "2026-12-04",
      habitRevisionId: revisedConfiguration.id,
      createdAt: "2026-12-04T08:00:00.000Z",
      updatedAt: "2026-12-04T08:00:00.000Z",
    });

    const content = validateProjection(
      projectHabitSharedContent(
        habit,
        [originalRevision, revisedConfiguration],
        [historicalRecord, boundaryRecord, currentRecord],
        NOW,
      ),
    );

    expect(content.habit.recurrence)
      .toEqual(revisedConfiguration.recurrence);

    expect(content.concurrency.version)
      .toBe(2);

    expect(content.recentHistory.map((record) => record.dateKey))
      .toEqual([
        "2026-12-02",
        "2026-12-03",
        "2026-12-04",
      ]);

    expect(content.recentHistory.map((record) => record.value))
      .toEqual([
        historicalRecord.value,
        boundaryRecord.value,
        currentRecord.value,
      ]);

    expect(content.statistics.totalRecords)
      .toBe(3);

    expect(content.currentDay.value)
      .toBe(currentRecord.value);

    expect(JSON.stringify(content))
      .not.toContain(originalRevision.id);

    expect(JSON.stringify(content))
      .not.toContain(revisedConfiguration.id);
  });
});
