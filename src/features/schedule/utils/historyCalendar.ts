import type {
  DateKey,
  DayOfWeek,
} from "@/types/common";

import type {
  ScheduleHistoryDay,
} from "@/features/schedule/hooks/useScheduleHistory";

import {
  addCalendarDays,
  dateKeyToCalendarDate,
  getWeekStartDate,
  getWeekEndDate,
} from "./recurrence";

/* =========================================================
   Calendar day state
========================================================= */

export type HistoryCalendarDayState =
  | "outside-month"
  | "future"
  | "unknown"
  | "unrecorded"
  | "not-applicable"
  | "no-progress"
  | "recorded";

/* =========================================================
   Calendar day information
========================================================= */

export interface HistoryCalendarDayInformation {
  dateKey: DateKey;

  dayNumber: number;

  isCurrentMonth: boolean;

  isToday: boolean;

  isFuture: boolean;

  isFinalized: boolean;

  state: HistoryCalendarDayState;

  completionPercentage: number | null;

  historyDay: ScheduleHistoryDay | null;
}

/* =========================================================
   Calendar generation options
========================================================= */

interface BuildHistoryCalendarOptions {
  monthStartDate: DateKey;

  monthEndDate: DateKey;

  today: DateKey;

  weekStartsOn?: DayOfWeek;

  days: readonly ScheduleHistoryDay[];

  unrecordedDates: readonly DateKey[];
}

/* =========================================================
   Calendar weekday labels
========================================================= */

const WEEKDAYS: readonly DayOfWeek[] = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

const WEEKDAY_LABELS: Record<
  DayOfWeek,
  string
> = {
  sunday: "Sun",
  monday: "Mon",
  tuesday: "Tue",
  wednesday: "Wed",
  thursday: "Thu",
  friday: "Fri",
  saturday: "Sat",
};

/* =========================================================
   Ordered weekdays
========================================================= */

export function getHistoryCalendarWeekdays(
  weekStartsOn: DayOfWeek = "monday"
): {
  id: DayOfWeek;
  label: string;
}[] {
  const startIndex =
    WEEKDAYS.indexOf(weekStartsOn);

  return Array.from(
    { length: 7 },
    (_, index) => {
      const day =
        WEEKDAYS[
          (startIndex + index) % 7
        ];

      return {
        id: day,

        label:
          WEEKDAY_LABELS[day],
      };
    }
  );
}

/* =========================================================
   Eligible required activities
========================================================= */

export function getHistoryEligibleActivityCount(
  day: ScheduleHistoryDay
): number {
  return day.record.activities.filter(
    ({ activity, progress }) =>
      !activity.optional &&
      progress.status !== "cancelled"
  ).length;
}

/* =========================================================
   Historical completion percentage

   A day without eligible required activities
   must not be represented as 0% completion.
========================================================= */

export function getHistoryCompletionPercentage(
  day: ScheduleHistoryDay
): number | null {
  const eligibleActivities =
    getHistoryEligibleActivityCount(day);

  if (eligibleActivities === 0) {
    return null;
  }

  return Math.max(
    0,
    Math.min(
      100,
      day.statistics.completionPercentage
    )
  );
}

/* =========================================================
   Format historical date
========================================================= */

export function formatHistoryDate(
  dateKey: DateKey,
  options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }
): string {
  return new Intl.DateTimeFormat(
    undefined,
    {
      ...options,

      timeZone: "UTC",
    }
  ).format(
    dateKeyToCalendarDate(dateKey)
  );
}

/* =========================================================
   Build monthly calendar
========================================================= */

export function buildHistoryCalendar({
  monthStartDate,
  monthEndDate,
  today,
  weekStartsOn = "monday",
  days,
  unrecordedDates,
}: BuildHistoryCalendarOptions):
  HistoryCalendarDayInformation[] {
  if (monthEndDate < monthStartDate) {
    throw new Error(
      "The calendar end date cannot precede its start date."
    );
  }

  /* =======================================================
     Calendar boundaries
  ======================================================= */

  const calendarStart =
    getWeekStartDate(
      monthStartDate,
      weekStartsOn
    );

  const calendarEnd =
    getWeekEndDate(
      monthEndDate,
      weekStartsOn
    );

  /* =======================================================
     Efficient historical record lookup
  ======================================================= */

  const recordsByDate = new Map(
    days.map((day) => [
      day.dateKey,
      day,
    ])
  );

  const unrecordedDateSet =
    new Set(unrecordedDates);

  const calendar:
    HistoryCalendarDayInformation[] = [];

  let dateKey =
    calendarStart;

  /* =======================================================
     Generate calendar cells
  ======================================================= */

  while (dateKey <= calendarEnd) {
    if (calendar.length >= 42) {
      throw new Error(
        "A monthly calendar cannot contain more than 42 days."
      );
    }

    const isCurrentMonth =
      dateKey >= monthStartDate &&
      dateKey <= monthEndDate;

    const isToday =
      dateKey === today;

    const isFuture =
      dateKey > today;

    const historyDay =
      isCurrentMonth && !isFuture
        ? recordsByDate.get(dateKey) ??
          null
        : null;

    const completionPercentage =
      historyDay
        ? getHistoryCompletionPercentage(
            historyDay
          )
        : null;

    let state:
      HistoryCalendarDayState;

    if (!isCurrentMonth) {
      state = "outside-month";
    } else if (isFuture) {
      state = "future";
    } else if (historyDay) {
      if (completionPercentage === null) {
        state = "not-applicable";
      } else if (
        completionPercentage === 0
      ) {
        state = "no-progress";
      } else {
        state = "recorded";
      }
    } else if (
      unrecordedDateSet.has(dateKey)
    ) {
      state = "unrecorded";
    } else {
      state = "unknown";
    }

    calendar.push({
      dateKey,

      dayNumber:
        dateKeyToCalendarDate(
          dateKey
        ).getUTCDate(),

      isCurrentMonth,

      isToday,

      isFuture,

      isFinalized:
        historyDay?.isFinalized ??
        false,

      state,

      completionPercentage,

      historyDay,
    });

    if (dateKey === calendarEnd) {
      break;
    }

    dateKey =
      addCalendarDays(
        dateKey,
        1
      );
  }

  return calendar;
}

/* =========================================================
   Accessible calendar day description
========================================================= */

export function getHistoryCalendarDayDescription(
  day: HistoryCalendarDayInformation
): string {
  const description = [
    formatHistoryDate(day.dateKey),
  ];

  if (day.isToday) {
    description.push("Today");
  }

  switch (day.state) {
    case "outside-month":
      description.push(
        "Outside selected month"
      );
      break;

    case "future":
      description.push(
        "Upcoming date"
      );
      break;

    case "unknown":
      description.push(
        "History not loaded"
      );
      break;

    case "unrecorded":
      description.push(
        "No saved schedule record"
      );
      break;

    case "not-applicable":
      description.push(
        "Recorded day",
        "No eligible required activities"
      );
      break;

    case "no-progress":
    case "recorded":
      description.push(
        `${day.completionPercentage ?? 0}% completion`
      );
      break;
  }

  if (day.isFinalized) {
    description.push(
      "Finalized"
    );
  }

  return description.join(", ");
}