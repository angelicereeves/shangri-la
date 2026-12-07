import { z } from "zod";

import {
  goalDateKeySchema,
  goalDayOfWeekSchema,
  isValidGoalDateKey,
} from "./goalPrimitives";

/* =========================================================
   Calendar constants
   ========================================================= */

const MILLISECONDS_PER_DAY = 86_400_000;

const WEEKDAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

/* =========================================================
   Calendar helpers
   ========================================================= */

function toCalendarDate(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

function calendarDayDifference(
  startDate: string,
  endDate: string,
): number {
  return (
    toCalendarDate(endDate).getTime() -
    toCalendarDate(startDate).getTime()
  ) / MILLISECONDS_PER_DAY;
}

function isFirstDayOfMonth(dateKey: string): boolean {
  return toCalendarDate(dateKey).getUTCDate() === 1;
}

function isLastDayOfMonth(dateKey: string): boolean {
  const date = toCalendarDate(dateKey);

  date.setUTCDate(date.getUTCDate() + 1);

  return date.getUTCDate() === 1;
}

function isFirstDayOfYear(dateKey: string): boolean {
  return dateKey.slice(5) === "01-01";
}

function isLastDayOfYear(dateKey: string): boolean {
  return dateKey.slice(5) === "12-31";
}

function calendarMonthIndex(dateKey: string): number {
  const date = toCalendarDate(dateKey);

  return (
    date.getUTCFullYear() * 12 +
    date.getUTCMonth()
  );
}

/* =========================================================
   Shared planning fields
   ========================================================= */

const sharedPlanningFields = {
  plannedStartDate: goalDateKeySchema.optional(),
  targetDate: goalDateKeySchema.optional(),

  linearPacingEnabled: z.boolean(),
};

const boundedPlanningFields = {
  ...sharedPlanningFields,

  periodStartDate: goalDateKeySchema,
  periodEndDate: goalDateKeySchema,
};

/* =========================================================
   Individual planning schemas
   ========================================================= */

export const openEndedGoalPlanningSchema =
  z.strictObject({
    ...sharedPlanningFields,
    type: z.literal("open_ended"),
  });

export const dailyGoalPlanningSchema =
  z.strictObject({
    ...boundedPlanningFields,
    type: z.literal("daily"),
  });

export const weeklyGoalPlanningSchema =
  z.strictObject({
    ...boundedPlanningFields,
    type: z.literal("weekly"),

    weekStartsOn: goalDayOfWeekSchema,
  });

export const monthlyGoalPlanningSchema =
  z.strictObject({
    ...boundedPlanningFields,
    type: z.literal("monthly"),
  });

export const quarterlyGoalPlanningSchema =
  z.strictObject({
    ...boundedPlanningFields,
    type: z.literal("quarterly"),
  });

export const annualGoalPlanningSchema =
  z.strictObject({
    ...boundedPlanningFields,
    type: z.literal("annual"),
  });

export const multiYearGoalPlanningSchema =
  z.strictObject({
    ...boundedPlanningFields,
    type: z.literal("multi_year"),
  });

export const customGoalPlanningSchema =
  z.strictObject({
    ...boundedPlanningFields,
    type: z.literal("custom"),
  });

/* =========================================================
   Combined planning configuration
   ========================================================= */

export const goalPlanningConfigSchema =
  z.discriminatedUnion("type", [
    openEndedGoalPlanningSchema,
    dailyGoalPlanningSchema,
    weeklyGoalPlanningSchema,
    monthlyGoalPlanningSchema,
    quarterlyGoalPlanningSchema,
    annualGoalPlanningSchema,
    multiYearGoalPlanningSchema,
    customGoalPlanningSchema,
  ]).superRefine((configuration, context) => {
    const {
      plannedStartDate,
      targetDate,
    } = configuration;

    /* -----------------------------------------------------
       Planned date relationships
       ----------------------------------------------------- */

    if (
      plannedStartDate &&
      targetDate &&
      isValidGoalDateKey(plannedStartDate) &&
      isValidGoalDateKey(targetDate) &&
      plannedStartDate > targetDate
    ) {
      context.addIssue({
        code: "custom",
        path: ["targetDate"],
        message:
          "Target date cannot precede the planned start date.",
      });
    }

    /* -----------------------------------------------------
       Open-ended planning
       ----------------------------------------------------- */

    if (configuration.type === "open_ended") {
      return;
    }

    const {
      periodStartDate,
      periodEndDate,
    } = configuration;

    if (
      !isValidGoalDateKey(periodStartDate) ||
      !isValidGoalDateKey(periodEndDate)
    ) {
      return;
    }

    if (periodStartDate > periodEndDate) {
      context.addIssue({
        code: "custom",
        path: ["periodEndDate"],
        message:
          "Planning period cannot end before it starts.",
      });

      return;
    }

    const dayDifference = calendarDayDifference(
      periodStartDate,
      periodEndDate,
    );

    const monthDifference =
      calendarMonthIndex(periodEndDate) -
      calendarMonthIndex(periodStartDate);

    /* -----------------------------------------------------
       Planning type-specific boundaries
       ----------------------------------------------------- */

    switch (configuration.type) {
      case "daily": {
        if (dayDifference !== 0) {
          context.addIssue({
            code: "custom",
            path: ["periodEndDate"],
            message:
              "Daily planning must cover exactly one calendar day.",
          });
        }

        break;
      }

      case "weekly": {
        if (dayDifference !== 6) {
          context.addIssue({
            code: "custom",
            path: ["periodEndDate"],
            message:
              "Weekly planning must cover exactly seven calendar days.",
          });
        }

        const actualStartDay =
          WEEKDAYS[
            toCalendarDate(periodStartDate).getUTCDay()
          ];

        if (
          actualStartDay !== configuration.weekStartsOn
        ) {
          context.addIssue({
            code: "custom",
            path: ["periodStartDate"],
            message:
              "Planning period must begin on the configured weekday.",
          });
        }

        break;
      }

      case "monthly": {
        if (
          !isFirstDayOfMonth(periodStartDate) ||
          !isLastDayOfMonth(periodEndDate) ||
          monthDifference !== 0
        ) {
          context.addIssue({
            code: "custom",
            path: ["periodEndDate"],
            message:
              "Monthly planning must cover one complete calendar month.",
          });
        }

        break;
      }

      case "quarterly": {
        const startMonth =
          toCalendarDate(periodStartDate).getUTCMonth();

        if (
          startMonth % 3 !== 0 ||
          !isFirstDayOfMonth(periodStartDate) ||
          !isLastDayOfMonth(periodEndDate) ||
          monthDifference !== 2
        ) {
          context.addIssue({
            code: "custom",
            path: ["periodEndDate"],
            message:
              "Quarterly planning must cover one complete calendar quarter.",
          });
        }

        break;
      }

      case "annual": {
        if (
          !isFirstDayOfYear(periodStartDate) ||
          !isLastDayOfYear(periodEndDate) ||
          periodStartDate.slice(0, 4) !==
            periodEndDate.slice(0, 4)
        ) {
          context.addIssue({
            code: "custom",
            path: ["periodEndDate"],
            message:
              "Annual planning must cover one complete calendar year.",
          });
        }

        break;
      }

      case "multi_year": {
        const startYear =
          toCalendarDate(periodStartDate)
            .getUTCFullYear();

        const endYear =
          toCalendarDate(periodEndDate)
            .getUTCFullYear();

        if (
          !isFirstDayOfYear(periodStartDate) ||
          !isLastDayOfYear(periodEndDate) ||
          endYear - startYear < 1
        ) {
          context.addIssue({
            code: "custom",
            path: ["periodEndDate"],
            message:
              "Multi-year planning must cover at least two complete calendar years.",
          });
        }

        break;
      }

      case "custom": {
        // Custom periods only require valid, ordered dates.
        break;
      }
    }
  });