import { z } from "zod";

import {
  HABIT_CATEGORIES,
  HABIT_STATUSES,
  HABIT_RECORD_SOURCES,
  HABIT_WEEKDAYS,
  HABIT_LIMITS,
} from "@/config/habits";

import { scheduleColors } from "@/config/scheduleColors";
import { scheduleIcons } from "@/config/scheduleIcons";

import type {
  ScheduleColorId,
  ScheduleIconId,
} from "@/types/schedule";

/* =========================================================
   Shared validation
========================================================= */

export const habitEntityIdSchema = z
  .string()
  .min(1)
  .max(HABIT_LIMITS.ENTITY_ID_LENGTH)
  .regex(/^[^/]+$/)
  .refine(
    (value) => value !== "." && value !== "..",
    "Invalid identifier."
  );

export const habitDateKeySchema = z
  .string()
  .regex(
    /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/,
    "Invalid calendar date."
  )
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);

    return (
      !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, "Invalid calendar date.");

export const habitTimezoneSchema = z
  .string()
  .min(1)
  .max(HABIT_LIMITS.TIMEZONE_LENGTH)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en-US", {
        timeZone: value,
      });

      return true;
    } catch {
      return false;
    }
  }, "Invalid timezone.");

export const habitVersionSchema = z
  .number()
  .int()
  .min(1)
  .max(Number.MAX_SAFE_INTEGER);

export const habitCategorySchema = z.enum(
  HABIT_CATEGORIES
);

export const habitStatusSchema = z.enum(
  HABIT_STATUSES
);

export const habitRecordSourceSchema = z.enum(
  HABIT_RECORD_SOURCES
);

export const habitWeekdaySchema = z.enum(
  HABIT_WEEKDAYS
);

/* =========================================================
   Presentation validation
========================================================= */

export const habitColorSchema = z.custom<ScheduleColorId>(
  (value) =>
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(
      scheduleColors,
      value
    ),
  "Invalid habit color."
);

export const habitIconSchema = z.custom<ScheduleIconId>(
  (value) =>
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(
      scheduleIcons,
      value
    ),
  "Invalid habit icon."
);

/* =========================================================
   Text validation
========================================================= */

export const habitNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a habit name.")
  .max(HABIT_LIMITS.NAME_LENGTH);

export const habitDescriptionSchema = z
  .string()
  .trim()
  .max(HABIT_LIMITS.DESCRIPTION_LENGTH);

export const habitCustomCategorySchema = z
  .string()
  .trim()
  .min(1)
  .max(HABIT_LIMITS.CUSTOM_CATEGORY_LENGTH)
  .nullable();

export const habitUnitSchema = z
  .string()
  .trim()
  .min(1, "Enter a measurement unit.")
  .max(HABIT_LIMITS.UNIT_LENGTH);

export const habitNotesSchema = z
  .string()
  .max(HABIT_LIMITS.NOTES_LENGTH);

/* =========================================================
   Numerical validation
========================================================= */

export const habitPositiveTargetSchema = z
  .number()
  .finite()
  .positive("The target must be greater than zero.")
  .max(HABIT_LIMITS.MAX_TARGET);

export const habitLimitTargetSchema = z
  .number()
  .finite()
  .min(0)
  .max(HABIT_LIMITS.MAX_TARGET);

export const habitRecordValueSchema = z
  .number()
  .finite()
  .min(0)
  .max(HABIT_LIMITS.MAX_RECORD_VALUE);

/* =========================================================
   Tracking configurations
========================================================= */

export const booleanHabitTrackingSchema = z
  .object({
    type: z.literal("boolean"),
  })
  .strict();

export const quantityHabitTrackingSchema = z
  .object({
    type: z.literal("quantity"),

    target: habitPositiveTargetSchema,

    unit: habitUnitSchema,
  })
  .strict();

export const durationHabitTrackingSchema = z
  .object({
    type: z.literal("duration"),

    target: habitPositiveTargetSchema,
  })
  .strict();

export const limitHabitTrackingSchema = z
  .object({
    type: z.literal("limit"),

    target: habitLimitTargetSchema,

    unit: habitUnitSchema,
  })
  .strict();

export const habitTrackingSchema =
  z.discriminatedUnion("type", [
    booleanHabitTrackingSchema,
    quantityHabitTrackingSchema,
    durationHabitTrackingSchema,
    limitHabitTrackingSchema,
  ]);

/* =========================================================
   Recurrence configurations
========================================================= */

export const dailyHabitRecurrenceSchema = z
  .object({
    type: z.literal("daily"),
  })
  .strict();

export const selectedDaysHabitRecurrenceSchema = z
  .object({
    type: z.literal("selected-days"),

    days: z
      .array(habitWeekdaySchema)
      .min(1, "Select at least one day.")
      .max(7)
      .refine(
        (days) =>
          new Set(days).size === days.length,
        "Selected weekdays must be unique."
      ),
  })
  .strict();

export const weeklyFrequencyHabitRecurrenceSchema = z
  .object({
    type: z.literal("weekly-frequency"),

    targetDays: z
      .number()
      .int()
      .min(HABIT_LIMITS.MIN_WEEKLY_FREQUENCY)
      .max(HABIT_LIMITS.MAX_WEEKLY_FREQUENCY),

    weekStartsOn: habitWeekdaySchema,
  })
  .strict();

export const weeklyTotalHabitRecurrenceSchema = z
  .object({
    type: z.literal("weekly-total"),

    weekStartsOn: habitWeekdaySchema,
  })
  .strict();

export const habitRecurrenceSchema =
  z.discriminatedUnion("type", [
    dailyHabitRecurrenceSchema,
    selectedDaysHabitRecurrenceSchema,
    weeklyFrequencyHabitRecurrenceSchema,
    weeklyTotalHabitRecurrenceSchema,
  ]);

/* =========================================================
   Habit configuration fields
========================================================= */

const habitConfigurationFields = {
  name: habitNameSchema,

  description: habitDescriptionSchema,

  category: habitCategorySchema,

  customCategory: habitCustomCategorySchema,

  color: habitColorSchema,

  icon: habitIconSchema,

  tracking: habitTrackingSchema,

  recurrence: habitRecurrenceSchema,

  startDate: habitDateKeySchema,

  endDate: habitDateKeySchema.nullable(),

  timezone: habitTimezoneSchema,
};

/* =========================================================
   Cross-field configuration validation
========================================================= */

type HabitConfigurationFields = z.infer<
  z.ZodObject<typeof habitConfigurationFields>
>;

function validateHabitConfiguration(
  data: HabitConfigurationFields,
  context: z.RefinementCtx
) {
  if (
    data.endDate !== null &&
    data.endDate < data.startDate
  ) {
    context.addIssue({
      code: "custom",
      path: ["endDate"],
      message:
        "The end date cannot be before the start date.",
    });
  }

  if (
    data.category === "custom" &&
    data.customCategory === null
  ) {
    context.addIssue({
      code: "custom",
      path: ["customCategory"],
      message: "Enter a custom category.",
    });
  }

  if (
    data.category !== "custom" &&
    data.customCategory !== null
  ) {
    context.addIssue({
      code: "custom",
      path: ["customCategory"],
      message:
        "A custom category requires the Custom category option.",
    });
  }

  if (
    data.recurrence.type === "weekly-total" &&
    data.tracking.type === "boolean"
  ) {
    context.addIssue({
      code: "custom",
      path: ["recurrence"],
      message:
        "Weekly totals require a numerical tracking method. " +
        "Use weekly frequency for yes-or-no habits.",
    });
  }
}

/* =========================================================
   Habit creation
========================================================= */

export const createHabitSchema = z
  .object(habitConfigurationFields)
  .strict()
  .superRefine(validateHabitConfiguration);

/* =========================================================
   Habit updates

   The original start date cannot be changed through
   ordinary habit updates.

   Complete cross-field validation must also be applied
   after merging updates with the existing habit.
========================================================= */

export const updateHabitSchema = z
  .object(habitConfigurationFields)
  .omit({
    startDate: true,
  })
  .partial()
  .strict();

/* =========================================================
   Complete habit definition
========================================================= */

export const habitSchema = z
  .object({
    ...habitConfigurationFields,

    id: habitEntityIdSchema,

    userId: habitEntityIdSchema,

    status: habitStatusSchema,

    currentRevisionId: habitEntityIdSchema,

    version: habitVersionSchema,

    createdAt: z.iso.datetime(),

    updatedAt: z.iso.datetime(),
  })
  .strict()
  .superRefine(validateHabitConfiguration);

/* =========================================================
   Historical habit revisions
========================================================= */

export const habitRevisionSchema = z
  .object({
    ...habitConfigurationFields,

    id: habitEntityIdSchema,

    userId: habitEntityIdSchema,

    habitId: habitEntityIdSchema,

    status: habitStatusSchema,

    effectiveFrom: habitDateKeySchema,

    revisionNumber: habitVersionSchema,

    createdAt: z.iso.datetime(),
  })
  .strict()
  .superRefine(validateHabitConfiguration);

/* =========================================================
   Habit record inputs
========================================================= */

export const saveHabitRecordSchema = z
  .object({
    habitId: habitEntityIdSchema,

    dateKey: habitDateKeySchema,

    value: habitRecordValueSchema,

    notes: habitNotesSchema,

    source: habitRecordSourceSchema,
  })
  .strict();

/* =========================================================
   Complete habit records
========================================================= */

export const habitRecordSchema = z
  .object({
    id: habitEntityIdSchema,

    userId: habitEntityIdSchema,

    habitId: habitEntityIdSchema,

    habitRevisionId: habitEntityIdSchema,

    dateKey: habitDateKeySchema,

    timezone: habitTimezoneSchema,

    value: habitRecordValueSchema,

    notes: habitNotesSchema,

    source: habitRecordSourceSchema,

    version: habitVersionSchema,

    createdAt: z.iso.datetime(),

    updatedAt: z.iso.datetime(),
  })
  .strict();

/* =========================================================
   Tracking-specific record validation
========================================================= */

export function validateHabitRecordValue(
  value: number,
  tracking: z.infer<typeof habitTrackingSchema>
): number {
  const validatedValue =
    habitRecordValueSchema.parse(value);

  const validatedTracking =
    habitTrackingSchema.parse(tracking);

  if (
    validatedTracking.type === "boolean" &&
    validatedValue !== 0 &&
    validatedValue !== 1
  ) {
    throw new Error(
      "Yes-or-no habits must have a value of zero or one."
    );
  }

  return validatedValue;
}

/* =========================================================
   Pagination
========================================================= */

export const habitPageSizeSchema = z
  .number()
  .int()
  .min(1)
  .max(HABIT_LIMITS.MAX_PAGE_SIZE);

/* =========================================================
   Expected document version
========================================================= */

export const habitExpectedVersionSchema =
  habitVersionSchema;

/* =========================================================
   Date range validation
========================================================= */

export const habitDateRangeSchema = z
  .object({
    startDate: habitDateKeySchema,

    endDate: habitDateKeySchema,
  })
  .strict()
  .refine(
    (range) =>
      range.endDate >= range.startDate,
    {
      path: ["endDate"],
      message:
        "The end date cannot be before the start date.",
    }
  );