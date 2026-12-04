import type {
  DateKey,
  DayOfWeek,
} from "@/types/common";

import type {
  HabitRecurrence,
  HabitRevision,
  HabitStatus,
} from "@/types/habits";

import {
  habitDateKeySchema,
  habitRecurrenceSchema,
} from "@/lib/validation/habits";

import {
  enumerateHabitDates,
  getHabitDayOfWeek,
  getHabitWeekRange,
  isHabitDateWithinRange,
} from "./calendar";

/* =========================================================
   Recurrence classification
========================================================= */

export function isWeeklyHabitRecurrence(
  recurrence: HabitRecurrence
): boolean {
  return (
    recurrence.type === "weekly-frequency" ||
    recurrence.type === "weekly-total"
  );
}

export function isDailyHabitRecurrence(
  recurrence: HabitRecurrence
): boolean {
  return (
    recurrence.type === "daily" ||
    recurrence.type === "selected-days"
  );
}

/* =========================================================
   Recurrence week start
========================================================= */

export function getHabitRecurrenceWeekStart(
  recurrence: HabitRecurrence,
  fallback: DayOfWeek = "monday"
): DayOfWeek {
  if (
    recurrence.type === "weekly-frequency" ||
    recurrence.type === "weekly-total"
  ) {
    return recurrence.weekStartsOn;
  }

  return fallback;
}

/* =========================================================
   Determine whether a date matches recurrence
========================================================= */

export function matchesHabitRecurrence(
  recurrence: HabitRecurrence,
  dateKey: DateKey
): boolean {
  const validatedRecurrence =
    habitRecurrenceSchema.parse(
      recurrence
    );

  habitDateKeySchema.parse(dateKey);

  switch (validatedRecurrence.type) {
    case "daily":
      return true;

    case "selected-days":
      return validatedRecurrence.days.includes(
        getHabitDayOfWeek(dateKey)
      );

    case "weekly-frequency":
    case "weekly-total":
      return true;
  }
}

/* =========================================================
   Date eligibility
========================================================= */

export type HabitEligibilityReason =
  | "eligible"
  | "before-start"
  | "after-end"
  | "before-revision"
  | "not-scheduled"
  | "paused"
  | "archived"
  | "future";

export interface HabitEligibility {
  eligible: boolean;

  reason: HabitEligibilityReason;
}

export interface HabitEligibilityInput {
  startDate: DateKey;

  endDate: DateKey | null;

  recurrence: HabitRecurrence;

  status: HabitStatus;

  effectiveFrom?: DateKey;
}

/* =========================================================
   Evaluate habit eligibility
========================================================= */

export function getHabitEligibility(
  habit: HabitEligibilityInput,
  dateKey: DateKey,
  today?: DateKey
): HabitEligibility {
  habitDateKeySchema.parse(dateKey);

  habitDateKeySchema.parse(
    habit.startDate
  );

  if (habit.endDate !== null) {
    habitDateKeySchema.parse(
      habit.endDate
    );
  }

  if (habit.effectiveFrom !== undefined) {
    habitDateKeySchema.parse(
      habit.effectiveFrom
    );
  }

  if (today !== undefined) {
    habitDateKeySchema.parse(today);
  }

  if (dateKey < habit.startDate) {
    return {
      eligible: false,
      reason: "before-start",
    };
  }

  if (
    habit.endDate !== null &&
    dateKey > habit.endDate
  ) {
    return {
      eligible: false,
      reason: "after-end",
    };
  }

  if (
    habit.effectiveFrom !== undefined &&
    dateKey < habit.effectiveFrom
  ) {
    return {
      eligible: false,
      reason: "before-revision",
    };
  }

  if (
    today !== undefined &&
    dateKey > today
  ) {
    return {
      eligible: false,
      reason: "future",
    };
  }

  if (habit.status === "paused") {
    return {
      eligible: false,
      reason: "paused",
    };
  }

  if (habit.status === "archived") {
    return {
      eligible: false,
      reason: "archived",
    };
  }

  if (
    !matchesHabitRecurrence(
      habit.recurrence,
      dateKey
    )
  ) {
    return {
      eligible: false,
      reason: "not-scheduled",
    };
  }

  return {
    eligible: true,
    reason: "eligible",
  };
}

/* =========================================================
   Historical revision eligibility
========================================================= */

export function getHabitRevisionEligibility(
  revision: HabitRevision,
  dateKey: DateKey,
  today?: DateKey
): HabitEligibility {
  return getHabitEligibility(
    revision,
    dateKey,
    today
  );
}

/* =========================================================
   Eligible dates within a configuration period
========================================================= */

export function getEligibleHabitDates(
  habit: HabitEligibilityInput,
  startDate: DateKey,
  endDate: DateKey,
  today?: DateKey
): DateKey[] {
  return enumerateHabitDates(
    startDate,
    endDate
  ).filter(
    (dateKey) =>
      getHabitEligibility(
        habit,
        dateKey,
        today
      ).eligible
  );
}

/* =========================================================
   Weekly eligible dates
========================================================= */

export function getEligibleHabitWeekDates(
  habit: HabitEligibilityInput,
  dateKey: DateKey,
  today?: DateKey,
  fallbackWeekStart: DayOfWeek = "monday"
): DateKey[] {
  const weekStartsOn =
    getHabitRecurrenceWeekStart(
      habit.recurrence,
      fallbackWeekStart
    );

  const range = getHabitWeekRange(
    dateKey,
    weekStartsOn
  );

  return getEligibleHabitDates(
    habit,
    range.startDate,
    range.endDate,
    today
  );
}

/* =========================================================
   Determine whether a habit is within its lifespan
========================================================= */

export function isHabitWithinLifespan(
  habit: Pick<
    HabitEligibilityInput,
    "startDate" | "endDate"
  >,
  dateKey: DateKey
): boolean {
  return isHabitDateWithinRange(
    dateKey,
    habit.startDate,
    habit.endDate
  );
}

/* =========================================================
   Count eligible dates
========================================================= */

export function countEligibleHabitDates(
  habit: HabitEligibilityInput,
  startDate: DateKey,
  endDate: DateKey,
  today?: DateKey
): number {
  return getEligibleHabitDates(
    habit,
    startDate,
    endDate,
    today
  ).length;
}