"use client";

import { useId, useMemo } from "react";

import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
} from "lucide-react";

import {
  formatHabitHistoryCalendarMonth,
  formatHabitHistoryCalendarDate,
  getHabitHistoryCalendarWeekdays,
  type HabitHistoryCalendarMonth,
  type HabitHistoryCalendarCell,
} from "../utils/historyCalendar";

/* =========================================================
   Types
========================================================= */

interface HabitHistoryCalendarGridProps {
  calendar: HabitHistoryCalendarMonth;

  selectedDate: string | null;

  locale?: string;

  disabled?: boolean;

  loading?: boolean;

  canNavigatePrevious: boolean;

  canNavigateNext: boolean;

  canNavigateToday: boolean;

  onNavigatePrevious: () => void;

  onNavigateNext: () => void;

  onNavigateToday: () => void;

  onSelectDate: (dateKey: string) => void;
}

interface CalendarCellProps {
  cell: HabitHistoryCalendarCell;

  selected: boolean;

  locale: string;

  disabled: boolean;

  loading: boolean;

  onSelect: (dateKey: string) => void;
}

/* =========================================================
   Calendar navigation button
========================================================= */

interface CalendarNavigationButtonProps {
  direction: "previous" | "next";

  disabled: boolean;

  onClick: () => void;
}

function CalendarNavigationButton({
  direction,
  disabled,
  onClick,
}: CalendarNavigationButtonProps) {
  const Icon =
    direction === "previous"
      ? ChevronLeft
      : ChevronRight;

  const label =
    direction === "previous"
      ? "Previous month"
      : "Next month";

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/15 text-foreground transition-colors hover:border-primary/30 hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-30"
    >
      <Icon
        aria-hidden="true"
        className="h-5 w-5"
      />
    </button>
  );
}

/* =========================================================
   Individual calendar date
========================================================= */

function CalendarCell({
  cell,
  selected,
  locale,
  disabled,
  loading,
  onSelect,
}: CalendarCellProps) {
  const {
    dateKey,
    dayNumber,
    isCurrentMonth,
    isToday,
    isFuture,
    isWithinRange,
    isSelectable,
    recordCount,
    notesCount,
    hasRecords,
  } = cell;

  const numberFormatter = useMemo(
    () => new Intl.NumberFormat(locale),
    [locale]
  );

  const formattedDate =
    formatHabitHistoryCalendarDate(
      dateKey,
      locale
    );

  const unavailable =
    !isSelectable || disabled || loading;

  const showRecords =
    isCurrentMonth &&
    isWithinRange &&
    !isFuture &&
    !loading;

  /* =======================================================
     Accessible date description
  ======================================================= */

  const accessibleDescription = [
    formattedDate,
  ];

  if (isToday) {
    accessibleDescription.push("Today");
  }

  if (!isCurrentMonth) {
    accessibleDescription.push(
      "Outside displayed month"
    );
  } else if (isFuture) {
    accessibleDescription.push(
      "Future date"
    );
  } else if (!isWithinRange) {
    accessibleDescription.push(
      "Outside selected history range"
    );
  } else if (loading) {
    accessibleDescription.push(
      "Loading check-ins"
    );
  } else if (recordCount !== null) {
    accessibleDescription.push(
      `${numberFormatter.format(recordCount)} ${
        recordCount === 1
          ? "matching check-in"
          : "matching check-ins"
      }`
    );

    if (notesCount !== null && notesCount > 0) {
      accessibleDescription.push(
        `${numberFormatter.format(notesCount)} with notes`
      );
    }
  }

  /* =======================================================
     Cell appearance
  ======================================================= */

  let appearance: string;

  if (!isCurrentMonth) {
    appearance =
      "border-transparent bg-transparent text-muted/40";
  } else if (isFuture || !isWithinRange) {
    appearance =
      "border-primary/5 bg-current/2.5 text-muted/40";
  } else if (selected) {
    appearance =
      "border-primary bg-primary/15 text-foreground ring-1 ring-primary/30";
  } else if (isToday) {
    appearance =
      "border-primary/50 bg-primary/5 text-foreground";
  } else if (hasRecords && !loading) {
    appearance =
      "border-primary/15 bg-primary/5 text-foreground";
  } else {
    appearance =
      "border-primary/10 bg-current/2.5 text-foreground";
  }

  const interactionAppearance =
    unavailable
      ? "cursor-default"
      : "cursor-pointer hover:border-primary/50 hover:bg-primary/10";

  return (
    <button
      type="button"
      disabled={unavailable}
      aria-label={
        accessibleDescription.join(", ")
      }
      aria-pressed={
        isSelectable
          ? selected
          : undefined
      }
      aria-current={
        isToday
          ? "date"
          : undefined
      }
      title={
        accessibleDescription.join(", ")
      }
      onClick={() => onSelect(dateKey)}
      className={`relative flex min-h-14 min-w-0 flex-col items-center justify-between gap-1 rounded-lg border p-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:min-h-20 sm:items-start sm:rounded-xl sm:p-2.5 lg:min-h-24 lg:p-3 ${appearance} ${interactionAppearance}`}
    >
      {/* Date number */}

      <span className="flex w-full items-center justify-center gap-1 sm:justify-between">
        <span
          className={`flex h-6 min-w-6 items-center justify-center rounded-full text-xs font-medium sm:h-7 sm:min-w-7 sm:text-sm ${
            isToday && isCurrentMonth
              ? "bg-primary font-semibold text-primary-foreground"
              : selected
                ? "font-semibold text-primary"
                : ""
          }`}
        >
          {numberFormatter.format(dayNumber)}
        </span>

        {showRecords &&
          notesCount !== null &&
          notesCount > 0 && (
            <FileText
              aria-hidden="true"
              className="hidden h-3.5 w-3.5 shrink-0 text-primary/70 sm:block"
            />
          )}
      </span>

      {/* Matching check-in count */}

      {showRecords &&
        recordCount !== null &&
        recordCount > 0 && (
          <span className="flex max-w-full items-center gap-1 rounded-md bg-primary/10 px-1 py-0.5 text-[10px] font-semibold text-primary sm:gap-1.5 sm:rounded-lg sm:px-2 sm:py-1 sm:text-xs">
            <span
              aria-hidden="true"
              className="hidden h-1.5 w-1.5 shrink-0 rounded-full bg-primary sm:block"
            />

            <span>
              {numberFormatter.format(recordCount)}
            </span>

            <span className="hidden font-medium xl:inline">
              {recordCount === 1
                ? "check-in"
                : "check-ins"}
            </span>
          </span>
        )}

      {/* Empty available date */}

      {showRecords &&
        recordCount === 0 && (
          <span
            aria-hidden="true"
            className="pb-0.5 text-xs text-muted/50"
          >
            —
          </span>
        )}

      {/* Mobile notes indicator */}

      {showRecords &&
        notesCount !== null &&
        notesCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary sm:hidden"
          />
        )}
    </button>
  );
}

/* =========================================================
   Calendar summary
========================================================= */

interface CalendarSummaryItemProps {
  label: string;

  value: number;

  locale: string;
}

function CalendarSummaryItem({
  label,
  value,
  locale,
}: CalendarSummaryItemProps) {
  return (
    <div className="min-w-0 rounded-xl border border-primary/10 bg-current/2.5 p-3 sm:p-4">
      <p className="text-lg font-semibold tabular-nums text-foreground sm:text-2xl">
        {new Intl.NumberFormat(locale).format(
          value
        )}
      </p>

      <p className="mt-1 text-xs leading-relaxed text-muted">
        {label}
      </p>
    </div>
  );
}

/* =========================================================
   Monthly history calendar
========================================================= */

export default function HabitHistoryCalendarGrid({
  calendar,
  selectedDate,
  locale = "en-US",
  disabled = false,
  loading = false,
  canNavigatePrevious,
  canNavigateNext,
  canNavigateToday,
  onNavigatePrevious,
  onNavigateNext,
  onNavigateToday,
  onSelectDate,
}: HabitHistoryCalendarGridProps) {
  const headingId = useId();
  const descriptionId = useId();

  const weekdays = useMemo(
    () =>
      getHabitHistoryCalendarWeekdays(locale),
    [locale]
  );

  const monthLabel = useMemo(
    () =>
      formatHabitHistoryCalendarMonth(
        calendar.monthStart,
        locale
      ),
    [calendar.monthStart, locale]
  );

  const controlsDisabled =
    disabled || loading;

  return (
    <section
      aria-labelledby={headingId}
      aria-describedby={descriptionId}
      aria-busy={loading}
      className="space-y-5 rounded-3xl border border-primary/15 bg-current/2.5 p-3 sm:p-5 lg:p-6"
    >
      {/* Calendar introduction */}

      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <CalendarDays
            aria-hidden="true"
            className="h-5 w-5"
          />
        </div>

        <div className="min-w-0">
          <h3
            id={headingId}
            className="text-base font-semibold sm:text-lg"
          >
            Monthly calendar
          </h3>

          <p
            id={descriptionId}
            className="mt-1 text-xs leading-relaxed text-muted sm:text-sm"
          >
            Select a date to explore its recorded
            habit check-ins.
          </p>
        </div>
      </div>

      {/* Month navigation */}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/10 bg-background p-3 sm:p-4">
        <div className="flex min-w-0 flex-1 items-center justify-between gap-2 sm:justify-start sm:gap-4">
          <CalendarNavigationButton
            direction="previous"
            disabled={
              controlsDisabled ||
              !canNavigatePrevious
            }
            onClick={onNavigatePrevious}
          />

          <h4
            aria-live="polite"
            aria-atomic="true"
            className="min-w-0 text-center text-sm font-semibold sm:text-lg"
          >
            {monthLabel}
          </h4>

          <CalendarNavigationButton
            direction="next"
            disabled={
              controlsDisabled ||
              !canNavigateNext
            }
            onClick={onNavigateNext}
          />
        </div>

        <button
          type="button"
          disabled={
            controlsDisabled ||
            !canNavigateToday
          }
          onClick={onNavigateToday}
          className="inline-flex items-center gap-2 rounded-xl border border-primary/15 px-3 py-2.5 text-xs font-medium text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
        >
          <CalendarDays
            aria-hidden="true"
            className="h-4 w-4"
          />

          Today
        </button>
      </div>

      {/* Calendar grid */}

      <div
        role="group"
        aria-label={`${monthLabel} calendar dates`}
        className="space-y-1.5 sm:space-y-2"
      >
        {/* Weekday headings */}

        <div
          aria-hidden="true"
          className="grid grid-cols-7 gap-1 sm:gap-2"
        >
          {weekdays.map((weekday) => (
            <div
              key={weekday.id}
              title={weekday.longLabel}
              className="min-w-0 truncate py-2 text-center text-[10px] font-medium text-muted sm:text-xs lg:text-sm"
            >
              {weekday.shortLabel}
            </div>
          ))}
        </div>

        {/* Calendar weeks */}

        {calendar.weeks.map((week) => (
          <div
            key={week.startDate}
            className="grid grid-cols-7 gap-1 sm:gap-2"
          >
            {week.cells.map((cell) => (
              <CalendarCell
                key={cell.dateKey}
                cell={cell}
                selected={
                  cell.dateKey === selectedDate
                }
                locale={locale}
                disabled={disabled}
                loading={loading}
                onSelect={onSelectDate}
              />
            ))}
          </div>
        ))}
      </div>

      {/* Calendar legend */}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-primary/10 pt-4 text-xs text-muted">
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-3 w-3 rounded-full bg-primary"
          />

          Today
        </span>

        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-3.5 w-3.5 rounded border border-primary bg-primary/15"
          />

          Selected date
        </span>

        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-3.5 w-3.5 rounded border border-primary/15 bg-primary/5"
          />

          Recorded check-ins
        </span>

        <span className="inline-flex items-center gap-2">
          <FileText
            aria-hidden="true"
            className="h-3.5 w-3.5 text-primary/70"
          />

          Contains notes
        </span>
      </div>

      {/* Loading state */}

      {loading ? (
        <div
          role="status"
          className="flex items-center justify-center gap-2 rounded-xl border border-primary/10 p-4 text-sm text-muted"
        >
          <Loader2
            aria-hidden="true"
            className="h-4 w-4 animate-spin text-primary"
          />

          Loading calendar history...
        </div>
      ) : (
        <>
          {/* Monthly summary */}

          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <CalendarSummaryItem
              label="Matching check-ins"
              value={calendar.totalRecords}
              locale={locale}
            />

            <CalendarSummaryItem
              label="Recorded days"
              value={calendar.recordedDays}
              locale={locale}
            />

            <CalendarSummaryItem
              label="Check-ins with notes"
              value={calendar.recordsWithNotes}
              locale={locale}
            />
          </div>

          {/* Summary explanation */}

          <p className="text-xs leading-relaxed text-muted">
            Counts reflect matching check-ins within
            the displayed month and selected history
            range. They do not represent habit
            completion rates.
          </p>

          {calendar.selectableDays === 0 && (
            <div className="rounded-xl border border-dashed border-primary/20 p-4 text-center text-sm text-muted">
              No dates in this month are within
              your selected history range.
            </div>
          )}
        </>
      )}
    </section>
  );
}