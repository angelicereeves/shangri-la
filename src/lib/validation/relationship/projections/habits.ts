import { z } from "zod";

import {
  HABIT_SHARED_HISTORY_DAYS,
} from "@/features/relationship/shared/collaboration/habitHistoryPolicy";

import {
  HABIT_LIMITS,
  HABIT_PROGRESS_STATUSES,
} from "@/config/habits";

import {
  habitCategorySchema,
  habitColorSchema,
  habitIconSchema,
  habitStatusSchema,
  habitDateKeySchema,
  habitTimezoneSchema,
  habitTrackingSchema,
  habitRecurrenceSchema,
  habitRecordValueSchema,
  habitVersionSchema,
  createHabitSchema,
} from "@/lib/validation/habits";

import {
  projectionTrimmedStringSchema,
  hasAscendingProjectionKeys,
} from "./primitives";

/* =========================================================
   Shared tracking configuration
========================================================= */

export const sharedHabitTrackingSchema = z
  .unknown()
  .superRefine((input, context) => {
    if (
      typeof input !== "object" ||
      input === null ||
      !("unit" in input)
    ) {
      return;
    }

    if (
      typeof input.unit === "string" &&
      input.unit !== input.unit.trim()
    ) {
      context.addIssue({
        code: "custom",
        path: ["unit"],
        message: "Tracking units must be canonically trimmed.",
      });
    }
  })
  .pipe(habitTrackingSchema);

/* =========================================================
   Shared recurrence configuration
========================================================= */

export const sharedHabitRecurrenceSchema =
  habitRecurrenceSchema;

/* =========================================================
   Shared Habit configuration
========================================================= */

export const sharedHabitConfigurationSchema = z
  .object({
    name: projectionTrimmedStringSchema(
      HABIT_LIMITS.NAME_LENGTH,
      1,
    ),

    description: projectionTrimmedStringSchema(
      HABIT_LIMITS.DESCRIPTION_LENGTH,
    ),

    category: habitCategorySchema,

    customCategory: projectionTrimmedStringSchema(
      HABIT_LIMITS.CUSTOM_CATEGORY_LENGTH,
      1,
    ).nullable(),

    color: habitColorSchema,

    icon: habitIconSchema,

    tracking: sharedHabitTrackingSchema,

    recurrence: sharedHabitRecurrenceSchema,

    status: habitStatusSchema,

    startDate: habitDateKeySchema,

    endDate: habitDateKeySchema.nullable(),

    timezone: habitTimezoneSchema,
  })
  .strict()
  .superRefine((habit, context) => {
    const configuration = {
      name: habit.name,
      description: habit.description,
      category: habit.category,
      customCategory: habit.customCategory,
      color: habit.color,
      icon: habit.icon,
      tracking: habit.tracking,
      recurrence: habit.recurrence,
      startDate: habit.startDate,
      endDate: habit.endDate,
      timezone: habit.timezone,
    };

    const result = createHabitSchema.safeParse(configuration);

    if (!result.success) {
      for (const issue of result.error.issues) {
        context.addIssue({
          code: "custom",
          path: issue.path,
          message: issue.message,
        });
      }
    }
  });

export type SharedHabitTracking = z.infer<
  typeof sharedHabitTrackingSchema
>;

export type SharedHabitRecurrence = z.infer<
  typeof sharedHabitRecurrenceSchema
>;

export type SharedHabitConfiguration = z.infer<
  typeof sharedHabitConfigurationSchema
>;

/* =========================================================
   Shared Habit record concurrency
========================================================= */

export const sharedHabitRecordConcurrencySchema = z
  .object({
    version: habitVersionSchema,
    createdAt: z.iso.datetime(),
  })
  .strict();

/* =========================================================
   Shared Habit progress primitives
========================================================= */

export const sharedHabitProgressStatusSchema = z.enum(
  HABIT_PROGRESS_STATUSES,
);

export const sharedHabitProgressPercentageSchema = z
  .number()
  .finite()
  .min(0)
  .max(100);

export const sharedHabitProgressTargetSchema = z
  .number()
  .finite()
  .min(0)
  .max(HABIT_LIMITS.MAX_TARGET);

const sharedHabitWeeklyDayCountSchema = z
  .number()
  .int()
  .min(0)
  .max(7);

/* =========================================================
   Shared current-day Habit progress
========================================================= */

export const sharedHabitCurrentDaySchema = z
  .object({
    dateKey: habitDateKeySchema,

    eligible: z.boolean(),

    status: sharedHabitProgressStatusSchema,

    value: habitRecordValueSchema.nullable(),

    target: sharedHabitProgressTargetSchema.nullable(),

    progressPercentage:
      sharedHabitProgressPercentageSchema.nullable(),

    expectedRecord:
      sharedHabitRecordConcurrencySchema.nullable(),

    effectiveTracking: sharedHabitTrackingSchema.nullable().optional(),

    recordEditable: z.boolean(),
  })
  .strict()
  .superRefine((day, context) => {
    if (
      (day.value === null) !==
      (day.expectedRecord === null)
    ) {
      context.addIssue({
        code: "custom",
        path: ["expectedRecord"],
        message:
          "Record concurrency must match record presence.",
      });
    }

    if (!day.eligible) {
      if (
        day.status !== "not-scheduled" &&
        day.status !== "paused" &&
        day.status !== "archived"
      ) {
        context.addIssue({
          code: "custom",
          path: ["status"],
          message:
            "Ineligible days require an ineligible progress status.",
        });
      }

      if (day.target !== null) {
        context.addIssue({
          code: "custom",
          path: ["target"],
          message:
            "Ineligible days cannot expose a progress target.",
        });
      }

      if (day.progressPercentage !== null) {
        context.addIssue({
          code: "custom",
          path: ["progressPercentage"],
          message:
            "Ineligible days cannot expose a progress percentage.",
        });
      }

      if (day.recordEditable) {
        context.addIssue({
          code: "custom",
          path: ["recordEditable"],
          message:
            "Ineligible days cannot be editable.",
        });
      }
    }

    if (
      day.eligible &&
      (
        day.status === "not-scheduled" ||
        day.status === "paused" ||
        day.status === "archived" ||
        day.status === "missed"
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["status"],
        message:
          "Eligible current-day progress has an invalid status.",
      });
    }

    if (
      day.value === null &&
      day.progressPercentage !== null
    ) {
      context.addIssue({
        code: "custom",
        path: ["progressPercentage"],
        message:
          "Unrecorded progress cannot expose a percentage.",
      });
    }

    if (
      day.target === null &&
      day.progressPercentage !== null
    ) {
      context.addIssue({
        code: "custom",
        path: ["progressPercentage"],
        message:
          "Progress percentages require a target.",
      });
    }

    if (
      day.status === "pending" &&
      day.value !== null
    ) {
      context.addIssue({
        code: "custom",
        path: ["value"],
        message:
          "Pending progress cannot contain a recorded value.",
      });
    }

    if (
      (
        day.status === "completed" ||
        day.status === "in-progress"
      ) &&
      day.value === null
    ) {
      context.addIssue({
        code: "custom",
        path: ["value"],
        message:
          "Recorded progress requires a value.",
      });
    }
  });

/* =========================================================
   Shared current-week Habit progress
========================================================= */

export const sharedHabitCurrentWeekSchema = z
  .object({
    weekStart: habitDateKeySchema,

    weekEnd: habitDateKeySchema,

    eligibleDays: sharedHabitWeeklyDayCountSchema,

    recordedDays: sharedHabitWeeklyDayCountSchema,

    completedDays: sharedHabitWeeklyDayCountSchema,

    totalValue: z
      .number()
      .finite()
      .min(0)
      .max(7 * HABIT_LIMITS.MAX_RECORD_VALUE),

    target: sharedHabitProgressTargetSchema,

    progressPercentage:
      sharedHabitProgressPercentageSchema.nullable(),

    completed: z.boolean(),

    finalized: z.boolean(),
  })
  .strict()
  .superRefine((week, context) => {
    const start = Date.parse(
      `${week.weekStart}T00:00:00.000Z`,
    );

    const end = Date.parse(
      `${week.weekEnd}T00:00:00.000Z`,
    );

    const sixDays = 6 * 24 * 60 * 60 * 1000;

    if (end - start !== sixDays) {
      context.addIssue({
        code: "custom",
        path: ["weekEnd"],
        message:
          "Weekly progress must span seven calendar days.",
      });
    }

    if (week.recordedDays > week.eligibleDays) {
      context.addIssue({
        code: "custom",
        path: ["recordedDays"],
        message:
          "Recorded days cannot exceed eligible days.",
      });
    }

    if (week.completedDays > week.recordedDays) {
      context.addIssue({
        code: "custom",
        path: ["completedDays"],
        message:
          "Completed days cannot exceed recorded days.",
      });
    }

    if (
      week.totalValue >
      week.recordedDays * HABIT_LIMITS.MAX_RECORD_VALUE
    ) {
      context.addIssue({
        code: "custom",
        path: ["totalValue"],
        message:
          "Weekly totals exceed the recorded-day value limit.",
      });
    }

    if (week.eligibleDays === 0) {
      if (week.completed) {
        context.addIssue({
          code: "custom",
          path: ["completed"],
          message:
            "Weeks without eligible days cannot be completed.",
        });
      }

      if (week.progressPercentage !== null) {
        context.addIssue({
          code: "custom",
          path: ["progressPercentage"],
          message:
            "Weeks without eligible days cannot expose a percentage.",
        });
      }
    }

    if (
      week.completed &&
      week.progressPercentage !== 100
    ) {
      context.addIssue({
        code: "custom",
        path: ["progressPercentage"],
        message:
          "Completed weeks require 100 percent progress.",
      });
    }
  });

/* =========================================================
   Inferred Habit progress types
========================================================= */

export type SharedHabitRecordConcurrency = z.infer<
  typeof sharedHabitRecordConcurrencySchema
>;

export type SharedHabitCurrentDay = z.infer<
  typeof sharedHabitCurrentDaySchema
>;

export type SharedHabitCurrentWeek = z.infer<
  typeof sharedHabitCurrentWeekSchema
>;

/* =========================================================
   Shared Habit statistics primitives
========================================================= */

const sharedHabitHistoryCountSchema = z
  .number()
  .int()
  .min(0)
  .max(HABIT_SHARED_HISTORY_DAYS);

const sharedHabitStatisticValueSchema = z
  .number()
  .finite()
  .min(0)
  .max(HABIT_LIMITS.MAX_RECORD_VALUE);

const sharedHabitStatisticTotalSchema = z
  .number()
  .finite()
  .min(0)
  .max(
    HABIT_SHARED_HISTORY_DAYS *
      HABIT_LIMITS.MAX_RECORD_VALUE,
  );

/* =========================================================
   Shared Habit streaks
========================================================= */

export const sharedHabitStreaksSchema = z
  .object({
    unit: z.enum(["days", "weeks"]),

    current: sharedHabitHistoryCountSchema,

    longest: sharedHabitHistoryCountSchema,

    lastCompletedDate:
      habitDateKeySchema.nullable(),
  })
  .strict()
  .superRefine((streaks, context) => {
    if (streaks.current > streaks.longest) {
      context.addIssue({
        code: "custom",
        path: ["current"],
        message:
          "The current streak cannot exceed the longest streak.",
      });
    }
  });

/* =========================================================
   Shared Habit statistics
========================================================= */

export const sharedHabitStatisticsSchema = z
  .object({
    eligiblePeriods:
      sharedHabitHistoryCountSchema,

    completedPeriods:
      sharedHabitHistoryCountSchema,

    missedPeriods:
      sharedHabitHistoryCountSchema,

    completionRate:
      sharedHabitProgressPercentageSchema.nullable(),

    totalRecords:
      sharedHabitHistoryCountSchema,

    totalValue:
      sharedHabitStatisticTotalSchema,

    averageValue:
      sharedHabitStatisticValueSchema.nullable(),

    personalBest:
      sharedHabitStatisticValueSchema.nullable(),

    streaks:
      sharedHabitStreaksSchema,

    historyStart:
      habitDateKeySchema,

    historyEnd:
      habitDateKeySchema,

    complete: z.literal(false),
  })
  .strict()
  .superRefine((statistics, context) => {
    const start = Date.parse(
      `${statistics.historyStart}T00:00:00.000Z`,
    );

    const end = Date.parse(
      `${statistics.historyEnd}T00:00:00.000Z`,
    );

    const expectedDuration =
      (HABIT_SHARED_HISTORY_DAYS - 1) *
      24 * 60 * 60 * 1000;

    if (end - start !== expectedDuration) {
      context.addIssue({
        code: "custom",
        path: ["historyEnd"],
        message:
          "Statistics must cover the configured shared history window.",
      });
    }

    if (
      statistics.completedPeriods +
        statistics.missedPeriods !==
      statistics.eligiblePeriods
    ) {
      context.addIssue({
        code: "custom",
        path: ["eligiblePeriods"],
        message:
          "Eligible periods must equal completed and missed periods.",
      });
    }

    if (
      statistics.eligiblePeriods === 0 &&
      statistics.completionRate !== null
    ) {
      context.addIssue({
        code: "custom",
        path: ["completionRate"],
        message:
          "Statistics without eligible periods cannot expose a completion rate.",
      });
    }

    if (
      statistics.eligiblePeriods > 0 &&
      statistics.completionRate === null
    ) {
      context.addIssue({
        code: "custom",
        path: ["completionRate"],
        message:
          "Eligible periods require a completion rate.",
      });
    }

    if (
      statistics.totalValue >
      statistics.totalRecords *
        HABIT_LIMITS.MAX_RECORD_VALUE
    ) {
      context.addIssue({
        code: "custom",
        path: ["totalValue"],
        message:
          "The statistics total exceeds the recorded-value limit.",
      });
    }

    if (statistics.totalRecords === 0) {
      if (statistics.averageValue !== null) {
        context.addIssue({
          code: "custom",
          path: ["averageValue"],
          message:
            "Statistics without records cannot expose an average.",
        });
      }

      if (statistics.personalBest !== null) {
        context.addIssue({
          code: "custom",
          path: ["personalBest"],
          message:
            "Statistics without records cannot expose a personal best.",
        });
      }
    }

    if (
      statistics.streaks.lastCompletedDate !== null &&
      statistics.streaks.lastCompletedDate >
        statistics.historyEnd
    ) {
      context.addIssue({
        code: "custom",
        path: ["streaks", "lastCompletedDate"],
        message:
          "The last completed date cannot follow the statistics window.",
      });
    }
  });

/* =========================================================
   Inferred Habit statistics types
========================================================= */

export type SharedHabitStreaks = z.infer<
  typeof sharedHabitStreaksSchema
>;

export type SharedHabitStatistics = z.infer<
  typeof sharedHabitStatisticsSchema
>;

/* =========================================================
   Shared Habit configuration concurrency
========================================================= */

export const sharedHabitConcurrencySchema = z
  .object({
    version: habitVersionSchema,
  })
  .strict();

/* =========================================================
   Shared Habit historical record
========================================================= */

export const sharedHabitHistoryRecordSchema = z
  .object({
    dateKey: habitDateKeySchema,

    value: habitRecordValueSchema,

    expectedRecord:
      sharedHabitRecordConcurrencySchema,

    effectiveTracking: sharedHabitTrackingSchema.nullable().optional(),

    recordEditable: z.boolean(),
  })
  .strict();

/* =========================================================
   Shared Habit recent history
========================================================= */

export const sharedHabitRecentHistorySchema = z
  .array(sharedHabitHistoryRecordSchema)
  .max(HABIT_SHARED_HISTORY_DAYS)
  .superRefine((records, context) => {
    const dates = records.map(
      (record) => record.dateKey,
    );

    if (!hasAscendingProjectionKeys(dates)) {
      context.addIssue({
        code: "custom",
        message:
          "Historical record dates must be unique and chronologically ordered.",
      });
    }
  });

/* =========================================================
   Inferred Habit history and concurrency types
========================================================= */

export type SharedHabitConcurrency = z.infer<
  typeof sharedHabitConcurrencySchema
>;

export type SharedHabitHistoryRecord = z.infer<
  typeof sharedHabitHistoryRecordSchema
>;

export type SharedHabitRecentHistory = z.infer<
  typeof sharedHabitRecentHistorySchema
>;

/* =========================================================
   Complete shared Habit content
========================================================= */

export const sharedHabitContentSchema = z
  .object({
    habit: sharedHabitConfigurationSchema,

    concurrency: sharedHabitConcurrencySchema,

    currentDay: sharedHabitCurrentDaySchema,

    currentWeek:
      sharedHabitCurrentWeekSchema.nullable(),

    statistics: sharedHabitStatisticsSchema,

    recentHistory: sharedHabitRecentHistorySchema,
  })
  .strict()
  .superRefine((content, context) => {
    const {
      habit,
      currentDay,
      currentWeek,
      statistics,
      recentHistory,
    } = content;

    /* -----------------------------------------------------
       Statistics window consistency
    ----------------------------------------------------- */

    if (
      statistics.historyEnd !== currentDay.dateKey
    ) {
      context.addIssue({
        code: "custom",
        path: ["statistics", "historyEnd"],
        message:
          "The statistics window must end on the current day.",
      });
    }

    /* -----------------------------------------------------
       Historical record boundaries
    ----------------------------------------------------- */

    for (
      let index = 0;
      index < recentHistory.length;
      index += 1
    ) {
      const record = recentHistory[index];

      if (
        record.dateKey < statistics.historyStart ||
        record.dateKey > statistics.historyEnd
      ) {
        context.addIssue({
          code: "custom",
          path: ["recentHistory", index, "dateKey"],
          message:
            "Historical records must fall within the shared history window.",
        });
      }

      if (
        habit.status === "archived" &&
        record.recordEditable
      ) {
        context.addIssue({
          code: "custom",
          path: [
            "recentHistory",
            index,
            "recordEditable",
          ],
          message:
            "Archived Habit records cannot be editable.",
        });
      }
    }

    /* -----------------------------------------------------
       Statistics record count
    ----------------------------------------------------- */

    if (
      statistics.totalRecords >
      recentHistory.length
    ) {
      context.addIssue({
        code: "custom",
        path: ["statistics", "totalRecords"],
        message:
          "Statistics cannot include more records than the shared history contains.",
      });
    }

    /* -----------------------------------------------------
       Current-day record consistency
    ----------------------------------------------------- */

    const currentHistoryIndex =
      recentHistory.findIndex(
        (record) =>
          record.dateKey === currentDay.dateKey,
      );

    const currentHistoryRecord =
      currentHistoryIndex >= 0
        ? recentHistory[currentHistoryIndex]
        : null;

    if (
      (currentDay.expectedRecord === null) !==
      (currentHistoryRecord === null)
    ) {
      context.addIssue({
        code: "custom",
        path: ["currentDay", "expectedRecord"],
        message:
          "Current-day record presence must match recent history.",
      });
    }

    if (
      currentHistoryRecord !== null &&
      currentDay.expectedRecord !== null
    ) {
      if (
        currentDay.value !==
        currentHistoryRecord.value
      ) {
        context.addIssue({
          code: "custom",
          path: ["currentDay", "value"],
          message:
            "Current-day values must match recent history.",
        });
      }

      if (
        currentDay.expectedRecord.version !==
        currentHistoryRecord.expectedRecord.version
      ) {
        context.addIssue({
          code: "custom",
          path: [
            "currentDay",
            "expectedRecord",
            "version",
          ],
          message:
            "Current-day record versions must match recent history.",
        });
      }

      if (
        currentDay.expectedRecord.createdAt !==
        currentHistoryRecord.expectedRecord.createdAt
      ) {
        context.addIssue({
          code: "custom",
          path: [
            "currentDay",
            "expectedRecord",
            "createdAt",
          ],
          message:
            "Current-day record creation timestamps must match recent history.",
        });
      }

      const expectedEditability =
        currentDay.eligible &&
        currentHistoryRecord.recordEditable;

      if (
        currentDay.recordEditable !==
        expectedEditability
      ) {
        context.addIssue({
          code: "custom",
          path: ["currentDay", "recordEditable"],
          message:
            "Current-day editability must match eligibility and historical record editability.",
        });
      }
    }

    /* -----------------------------------------------------
       Unrecorded current-day editability
    ----------------------------------------------------- */

    if (currentDay.expectedRecord === null) {
      const expectedEditability =
        currentDay.eligible &&
        habit.status !== "archived";

      if (
        currentDay.recordEditable !==
        expectedEditability
      ) {
        context.addIssue({
          code: "custom",
          path: ["currentDay", "recordEditable"],
          message:
            "Unrecorded current-day editability is inconsistent.",
        });
      }
    }

    /* -----------------------------------------------------
       Archived Habit restrictions
    ----------------------------------------------------- */

    if (
      habit.status === "archived" &&
      currentDay.recordEditable
    ) {
      context.addIssue({
        code: "custom",
        path: ["currentDay", "recordEditable"],
        message:
          "Archived Habits cannot expose editable daily progress.",
      });
    }

    /* -----------------------------------------------------
       Current-week consistency
    ----------------------------------------------------- */

    if (currentWeek !== null) {
      if (
        currentDay.dateKey < currentWeek.weekStart ||
        currentDay.dateKey > currentWeek.weekEnd
      ) {
        context.addIssue({
          code: "custom",
          path: ["currentWeek"],
          message:
            "The current day must fall within the current week.",
        });
      }

      if (currentWeek.finalized) {
        context.addIssue({
          code: "custom",
          path: ["currentWeek", "finalized"],
          message:
            "The current week cannot already be finalized.",
        });
      }
    }
  });

export type SharedHabitContent = z.infer<
  typeof sharedHabitContentSchema
>;
