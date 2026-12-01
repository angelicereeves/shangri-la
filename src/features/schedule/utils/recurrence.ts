import type {
  DateKey,
  DayOfWeek,
} from "@/types/common";

import type {
  ScheduleAssignment,
  ScheduleRecurrence,
  ScheduleTemplate,
} from "@/types/schedule";

import {
  scheduleDateKeySchema,
  scheduleRecurrenceSchema,
} from "@/lib/validation/schedule";

/* =========================================================
   Calendar day configuration
========================================================= */

const CALENDAR_DAYS: DayOfWeek[] = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

/* =========================================================
   Calendar date conversion
========================================================= */

export function dateKeyToCalendarDate(
  dateKey: DateKey
): Date {
  const validatedDate =
    scheduleDateKeySchema.parse(dateKey);

  return new Date(
    `${validatedDate}T00:00:00.000Z`
  );
}

export function calendarDateToDateKey(
  date: Date
): DateKey {
  return scheduleDateKeySchema.parse(
    date.toISOString().slice(0, 10)
  );
}

/* =========================================================
   Calendar day of week
========================================================= */

export function getCalendarDayOfWeek(
  dateKey: DateKey
): DayOfWeek {
  const date = dateKeyToCalendarDate(dateKey);

  return CALENDAR_DAYS[date.getUTCDay()];
}

/* =========================================================
   Add calendar days
========================================================= */

export function addCalendarDays(
  dateKey: DateKey,
  amount: number
): DateKey {
  if (!Number.isInteger(amount)) {
    throw new Error(
      "Calendar day adjustments must be whole numbers."
    );
  }

  const date = dateKeyToCalendarDate(dateKey);

  date.setUTCDate(
    date.getUTCDate() + amount
  );

  return calendarDateToDateKey(date);
}

/* =========================================================
   Compare calendar dates
========================================================= */

export function compareDateKeys(
  first: DateKey,
  second: DateKey
): number {
  scheduleDateKeySchema.parse(first);
  scheduleDateKeySchema.parse(second);

  if (first < second) {
    return -1;
  }

  if (first > second) {
    return 1;
  }

  return 0;
}

/* =========================================================
   Date range membership
========================================================= */

export function isDateWithinRange(
  dateKey: DateKey,
  startDate: DateKey,
  endDate?: DateKey
): boolean {
  scheduleDateKeySchema.parse(dateKey);
  scheduleDateKeySchema.parse(startDate);

  if (endDate) {
    scheduleDateKeySchema.parse(endDate);
  }

  if (dateKey < startDate) {
    return false;
  }

  if (endDate && dateKey > endDate) {
    return false;
  }

  return true;
}

/* =========================================================
   Recurrence matching
========================================================= */

export function doesRecurrenceApply(
  recurrence: ScheduleRecurrence,
  dateKey: DateKey
): boolean {
  const validatedRecurrence =
    scheduleRecurrenceSchema.parse(recurrence);

  if (
    !isDateWithinRange(
      dateKey,
      validatedRecurrence.startDate,
      validatedRecurrence.endDate
    )
  ) {
    return false;
  }

  switch (validatedRecurrence.type) {
    case "daily":
      return true;

    case "date-range":
      return true;

    case "weekly": {
      const dayOfWeek =
        getCalendarDayOfWeek(dateKey);

      return (
        validatedRecurrence.daysOfWeek?.includes(
          dayOfWeek
        ) ?? false
      );
    }

    default:
      return false;
  }
}

/* =========================================================
   Assignment matching
========================================================= */

export function doesAssignmentApply(
  assignment: ScheduleAssignment,
  dateKey: DateKey
): boolean {
  if (!assignment.enabled) {
    return false;
  }

  return doesRecurrenceApply(
    assignment.recurrence,
    dateKey
  );
}

/* =========================================================
   Assignment precedence
========================================================= */

export function sortScheduleAssignments(
  assignments: readonly ScheduleAssignment[]
): ScheduleAssignment[] {
  return [...assignments].sort(
    (first, second) => {
      // Higher priority wins.

      if (first.priority !== second.priority) {
        return second.priority - first.priority;
      }

      // More recently effective assignments win.

      const startDateComparison =
        second.recurrence.startDate.localeCompare(
          first.recurrence.startDate
        );

      if (startDateComparison !== 0) {
        return startDateComparison;
      }

      // More recently created assignments win.

      const creationComparison =
        second.createdAt.localeCompare(
          first.createdAt
        );

      if (creationComparison !== 0) {
        return creationComparison;
      }

      // Stable deterministic fallback.

      return first.id.localeCompare(second.id);
    }
  );
}

/* =========================================================
   Find applicable assignments
========================================================= */

export function getApplicableAssignments(
  assignments: readonly ScheduleAssignment[],
  dateKey: DateKey
): ScheduleAssignment[] {
  return sortScheduleAssignments(
    assignments.filter((assignment) =>
      doesAssignmentApply(
        assignment,
        dateKey
      )
    )
  );
}

/* =========================================================
   Resolve winning assignment
========================================================= */

export function getWinningScheduleAssignment(
  assignments: readonly ScheduleAssignment[],
  templates: readonly ScheduleTemplate[],
  dateKey: DateKey
): ScheduleAssignment | null {
  const activeTemplateIds = new Set(
    templates
      .filter((template) => !template.archived)
      .map((template) => template.id)
  );

  const applicableAssignments =
    getApplicableAssignments(
      assignments,
      dateKey
    );

  return (
    applicableAssignments.find(
      (assignment) =>
        activeTemplateIds.has(
          assignment.templateId
        )
    ) ?? null
  );
}

/* =========================================================
   Detect competing assignments
========================================================= */

export function hasCompetingAssignments(
  assignments: readonly ScheduleAssignment[],
  dateKey: DateKey
): boolean {
  return (
    getApplicableAssignments(
      assignments,
      dateKey
    ).length > 1
  );
}

/* =========================================================
   Weekly calendar boundaries
========================================================= */

export function getWeekStartDate(
  dateKey: DateKey,
  weekStartsOn: DayOfWeek = "monday"
): DateKey {
  const currentDay =
    getCalendarDayOfWeek(dateKey);

  const currentIndex =
    CALENDAR_DAYS.indexOf(currentDay);

  const startIndex =
    CALENDAR_DAYS.indexOf(weekStartsOn);

  const difference =
    (currentIndex - startIndex + 7) % 7;

  return addCalendarDays(
    dateKey,
    -difference
  );
}

export function getWeekEndDate(
  dateKey: DateKey,
  weekStartsOn: DayOfWeek = "monday"
): DateKey {
  return addCalendarDays(
    getWeekStartDate(
      dateKey,
      weekStartsOn
    ),
    6
  );
}

/* =========================================================
   Generate weekly date keys
========================================================= */

export function getWeeklyDateKeys(
  dateKey: DateKey,
  weekStartsOn: DayOfWeek = "monday"
): DateKey[] {
  const startDate = getWeekStartDate(
    dateKey,
    weekStartsOn
  );

  return Array.from(
    { length: 7 },
    (_, index) =>
      addCalendarDays(startDate, index)
  );
}