import type { DateKey } from "@/types/common";

import type {
  HabitHistoryDay,
} from "../hooks/useHabitHistory";

import {
  habitDateToUTC,
  getHabitMonthStart,
  getHabitMonthEnd,
  getHabitWeekStart,
  getHabitWeekEnd,
  enumerateHabitDates,
  shiftHabitMonth,
} from "./calendar";

/* =========================================================
   Calendar types
========================================================= */

export interface HabitHistoryCalendarRange {
  startDate: DateKey;
  endDate: DateKey;
}

export interface HabitHistoryCalendarCell {
  dateKey: DateKey;

  dayNumber: number;

  isCurrentMonth: boolean;

  isToday: boolean;

  isFuture: boolean;

  isWithinRange: boolean;

  isSelectable: boolean;

  recordCount: number | null;

  notesCount: number | null;

  hasRecords: boolean;
}

export interface HabitHistoryCalendarWeek {
  startDate: DateKey;

  endDate: DateKey;

  cells: HabitHistoryCalendarCell[];
}

export interface HabitHistoryCalendarMonth {
  monthStart: DateKey;

  monthEnd: DateKey;

  gridStart: DateKey;

  gridEnd: DateKey;

  weeks: HabitHistoryCalendarWeek[];

  recordedDays: number;

  totalRecords: number;

  recordsWithNotes: number;

  selectableDays: number;
}

export interface BuildHabitHistoryCalendarOptions {
  month: DateKey;

  today: DateKey;

  range: HabitHistoryCalendarRange;

  days: readonly HabitHistoryDay[];
}

/* =========================================================
   Validate available history range
========================================================= */

export function validateHabitHistoryCalendarRange(
  range: HabitHistoryCalendarRange,
  today: DateKey
): void {
  habitDateToUTC(range.startDate);
  habitDateToUTC(range.endDate);
  habitDateToUTC(today);

  if (range.startDate > range.endDate) {
    throw new Error(
      "The calendar start date cannot be after its end date."
    );
  }

  if (range.endDate > today) {
    throw new Error(
      "The calendar history range cannot include future dates."
    );
  }
}

/* =========================================================
   Resolve available range for a calendar month
========================================================= */

export function getHabitHistoryCalendarMonthRange(
  month: DateKey,
  today: DateKey
): HabitHistoryCalendarRange | null {
  const monthStart =
    getHabitMonthStart(month);

  const monthEnd =
    getHabitMonthEnd(month);

  habitDateToUTC(today);

  if (monthStart > today) {
    return null;
  }

  return {
    startDate: monthStart,

    endDate:
      monthEnd > today
        ? today
        : monthEnd,
  };
}

/* =========================================================
   Check whether a month overlaps the available range
========================================================= */

export function doesHabitHistoryCalendarMonthOverlapRange(
  month: DateKey,
  range: HabitHistoryCalendarRange
): boolean {
  habitDateToUTC(range.startDate);
  habitDateToUTC(range.endDate);

  if (range.startDate > range.endDate) {
    throw new Error(
      "Invalid calendar history range."
    );
  }

  const monthStart =
    getHabitMonthStart(month);

  const monthEnd =
    getHabitMonthEnd(month);

  return (
    monthStart <= range.endDate &&
    monthEnd >= range.startDate
  );
}

/* =========================================================
   Determine whether a date can be selected
========================================================= */

export function isHabitHistoryCalendarDateSelectable(
  dateKey: DateKey,
  range: HabitHistoryCalendarRange,
  today: DateKey
): boolean {
  habitDateToUTC(dateKey);

  validateHabitHistoryCalendarRange(
    range,
    today
  );

  return (
    dateKey >= range.startDate &&
    dateKey <= range.endDate &&
    dateKey <= today
  );
}

/* =========================================================
   Index filtered history by date

   The existing history filtering pipeline produces one
   group per date. Indexing avoids repeatedly scanning
   the entire history collection for each calendar cell.
========================================================= */

export function indexHabitHistoryCalendarDays(
  days: readonly HabitHistoryDay[]
): Map<DateKey, HabitHistoryDay> {
  const indexedDays = new Map<
    DateKey,
    HabitHistoryDay
  >();

  for (const day of days) {
    habitDateToUTC(day.dateKey);

    if (indexedDays.has(day.dateKey)) {
      throw new Error(
        "Duplicate calendar history date: " +
          day.dateKey
      );
    }

    indexedDays.set(
      day.dateKey,
      day
    );
  }

  return indexedDays;
}

/* =========================================================
   Build individual calendar cell
========================================================= */

function buildCalendarCell(
  dateKey: DateKey,
  monthStart: DateKey,
  monthEnd: DateKey,
  today: DateKey,
  range: HabitHistoryCalendarRange,
  indexedDays: ReadonlyMap<
    DateKey,
    HabitHistoryDay
  >
): HabitHistoryCalendarCell {
  const isCurrentMonth =
    dateKey >= monthStart &&
    dateKey <= monthEnd;

  const isToday =
    dateKey === today;

  const isFuture =
    dateKey > today;

  const isWithinRange =
    dateKey >= range.startDate &&
    dateKey <= range.endDate;

  const isSelectable =
    isCurrentMonth &&
    isWithinRange &&
    !isFuture;

  const day =
    indexedDays.get(dateKey);

  const recordCount =
    isWithinRange && !isFuture
      ? day?.items.length ?? 0
      : null;

  const notesCount =
    isWithinRange && !isFuture
      ? day?.items.filter(
          (item) =>
            item.record.notes.trim() !== ""
        ).length ?? 0
      : null;

  return {
    dateKey,

    dayNumber:
      habitDateToUTC(dateKey).getUTCDate(),

    isCurrentMonth,

    isToday,

    isFuture,

    isWithinRange,

    isSelectable,

    recordCount,

    notesCount,

    hasRecords:
      recordCount !== null &&
      recordCount > 0,
  };
}

/* =========================================================
   Build monthly calendar

   Calendar weeks begin on Monday.

   Leading and trailing dates complete the first and
   last calendar rows without changing the selected
   history range.
========================================================= */

export function buildHabitHistoryCalendarMonth({
  month,
  today,
  range,
  days,
}: BuildHabitHistoryCalendarOptions):
  HabitHistoryCalendarMonth {
  validateHabitHistoryCalendarRange(
    range,
    today
  );

  const monthStart =
    getHabitMonthStart(month);

  const monthEnd =
    getHabitMonthEnd(month);

  const gridStart =
    getHabitWeekStart(
      monthStart,
      "monday"
    );

  const gridEnd =
    getHabitWeekEnd(
      monthEnd,
      "monday"
    );

  const gridDates =
    enumerateHabitDates(
      gridStart,
      gridEnd
    );

  const indexedDays =
    indexHabitHistoryCalendarDays(days);

  const cells = gridDates.map(
    (dateKey) =>
      buildCalendarCell(
        dateKey,
        monthStart,
        monthEnd,
        today,
        range,
        indexedDays
      )
  );

  const weeks: HabitHistoryCalendarWeek[] =
    [];

  for (
    let index = 0;
    index < cells.length;
    index += 7
  ) {
    const weekCells =
      cells.slice(index, index + 7);

    weeks.push({
      startDate:
        weekCells[0].dateKey,

      endDate:
        weekCells[
          weekCells.length - 1
        ].dateKey,

      cells: weekCells,
    });
  }

  const currentMonthCells =
    cells.filter(
      (cell) => cell.isCurrentMonth
    );

  const recordedDays =
    currentMonthCells.filter(
      (cell) => cell.hasRecords
    ).length;

  const totalRecords =
    currentMonthCells.reduce(
      (total, cell) =>
        total + (cell.recordCount ?? 0),
      0
    );

  const recordsWithNotes =
    currentMonthCells.reduce(
      (total, cell) =>
        total + (cell.notesCount ?? 0),
      0
    );

  const selectableDays =
    currentMonthCells.filter(
      (cell) => cell.isSelectable
    ).length;

  return {
    monthStart,

    monthEnd,

    gridStart,

    gridEnd,

    weeks,

    recordedDays,

    totalRecords,

    recordsWithNotes,

    selectableDays,
  };
}

/* =========================================================
   Resolve calendar navigation
========================================================= */

export function getAdjacentHabitHistoryCalendarMonth(
  month: DateKey,
  direction: -1 | 1,
  today: DateKey
): DateKey | null {
  habitDateToUTC(today);

  if (
    direction !== -1 &&
    direction !== 1
  ) {
    throw new Error(
      "Invalid calendar navigation direction."
    );
  }

  const nextMonth =
    getHabitMonthStart(
      shiftHabitMonth(
        getHabitMonthStart(month),
        direction
      )
    );

  if (
    nextMonth >
    getHabitMonthStart(today)
  ) {
    return null;
  }

  return nextMonth;
}

/* =========================================================
   Resolve selected calendar date

   Selection priority:

   1. Preserve the selected date when still available.
   2. Select today when available.
   3. Select the latest date containing matching records.
   4. Select the latest available date.
   5. Return null when no dates are selectable.
========================================================= */

export function resolveHabitHistoryCalendarSelectedDate(
  calendar: HabitHistoryCalendarMonth,
  selectedDate: DateKey | null
): DateKey | null {
  const selectableCells =
    calendar.weeks
      .flatMap((week) => week.cells)
      .filter((cell) => cell.isSelectable);

  if (selectableCells.length === 0) {
    return null;
  }

  if (
    selectedDate !== null &&
    selectableCells.some(
      (cell) =>
        cell.dateKey === selectedDate
    )
  ) {
    return selectedDate;
  }

  const todayCell =
    selectableCells.find(
      (cell) => cell.isToday
    );

  if (todayCell) {
    return todayCell.dateKey;
  }

  for (
    let index =
      selectableCells.length - 1;
    index >= 0;
    index -= 1
  ) {
    if (selectableCells[index].hasRecords) {
      return selectableCells[index].dateKey;
    }
  }

  return selectableCells[
    selectableCells.length - 1
  ].dateKey;
}

/* =========================================================
   Retrieve selected day's matching records

   A selectable date with no matching records returns
   an empty daily group rather than an unavailable date.
========================================================= */

export function getHabitHistoryCalendarSelectedDay(
  calendar: HabitHistoryCalendarMonth,
  days: readonly HabitHistoryDay[],
  selectedDate: DateKey | null
): HabitHistoryDay | null {
  if (selectedDate === null) {
    return null;
  }

  const isSelectable =
    calendar.weeks.some(
      (week) =>
        week.cells.some(
          (cell) =>
            cell.dateKey === selectedDate &&
            cell.isSelectable
        )
    );

  if (!isSelectable) {
    return null;
  }

  return (
    days.find(
      (day) =>
        day.dateKey === selectedDate
    ) ?? {
      dateKey: selectedDate,
      items: [],
    }
  );
}

/* =========================================================
   Localized calendar formatting
========================================================= */

export function formatHabitHistoryCalendarMonth(
  month: DateKey,
  locale = "en-US"
): string {
  return new Intl.DateTimeFormat(
    locale,
    {
      timeZone: "UTC",
      calendar: "gregory",
      month: "long",
      year: "numeric",
    }
  ).format(
    habitDateToUTC(month)
  );
}

export function formatHabitHistoryCalendarDate(
  dateKey: DateKey,
  locale = "en-US"
): string {
  return new Intl.DateTimeFormat(
    locale,
    {
      timeZone: "UTC",
      calendar: "gregory",
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    }
  ).format(
    habitDateToUTC(dateKey)
  );
}

/* =========================================================
   Localized Monday-first weekday headings
========================================================= */

export interface HabitHistoryCalendarWeekday {
  id: string;

  shortLabel: string;

  longLabel: string;
}

export function getHabitHistoryCalendarWeekdays(
  locale = "en-US"
): HabitHistoryCalendarWeekday[] {
  const referenceDates =
    enumerateHabitDates(
      "2024-01-01",
      "2024-01-07"
    );

  const weekdayIds = [
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
  ];

  const shortFormatter =
    new Intl.DateTimeFormat(
      locale,
      {
        timeZone: "UTC",
        calendar: "gregory",
        weekday: "short",
      }
    );

  const longFormatter =
    new Intl.DateTimeFormat(
      locale,
      {
        timeZone: "UTC",
        calendar: "gregory",
        weekday: "long",
      }
    );

  return referenceDates.map(
    (dateKey, index) => {
      const date =
        habitDateToUTC(dateKey);

      return {
        id: weekdayIds[index],

        shortLabel:
          shortFormatter.format(date),

        longLabel:
          longFormatter.format(date),
      };
    }
  );
}