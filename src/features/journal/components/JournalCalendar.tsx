"use client";

import { useMemo } from "react";

import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import {
  getJournalCalendarDays,
  getJournalCalendarYears,
  getJournalWeekdayLabels,
  formatJournalMonth,
  formatJournalCalendarDate,
} from "@/features/journal/utils/calendar";

import type {
  JournalCalendarDaySummary,
} from "@/features/journal/utils/calendar";

import type { DateKey } from "@/types/common";

import type {
  JournalEntry,
} from "@/types/journal";

interface JournalCalendarProps {
  entries: JournalEntry[];

  summaries: Map<
    DateKey,
    JournalCalendarDaySummary
  >;

  today: DateKey;
  selectedDate: DateKey;
  visibleMonth: string;

  locale?: string;
  loading?: boolean;

  onSelectDate: (dateKey: DateKey) => void;
  onChangeMonth: (monthKey: string) => void;
  onPreviousMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
}

export default function JournalCalendar({
  entries,
  summaries,
  today,
  selectedDate,
  visibleMonth,
  locale = "en-US",
  loading = false,
  onSelectDate,
  onChangeMonth,
  onPreviousMonth,
  onNextMonth,
  onToday,
}: JournalCalendarProps) {
  const days = useMemo(
    () =>
      getJournalCalendarDays(visibleMonth),
    [visibleMonth]
  );

  const weekdays = useMemo(
    () => getJournalWeekdayLabels(locale),
    [locale]
  );

  const years = useMemo(
    () =>
      getJournalCalendarYears(
        entries,
        today,
        visibleMonth
      ),
    [entries, today, visibleMonth]
  );

  const months = useMemo(() => {
    const formatter =
      new Intl.DateTimeFormat(locale, {
        month: "long",
        calendar: "gregory",
        timeZone: "UTC",
      });

    return Array.from(
      { length: 12 },
      (_, index) => ({
        value: String(index + 1).padStart(
          2,
          "0"
        ),
        label: formatter.format(
          new Date(Date.UTC(2020, index, 1))
        ),
      })
    );
  }, [locale]);

  const [year, month] =
    visibleMonth.split("-");

  const selectedSummary =
    summaries.get(selectedDate);

  const selectedCount =
    selectedSummary?.totalEntries ?? 0;

  const monthLabel = formatJournalMonth(
    visibleMonth,
    locale
  );

  return (
    <section
      aria-label="Journal calendar"
      aria-busy={loading}
      className="surface-card min-w-0 space-y-5 p-3 sm:p-6"
    >
      {/* Calendar heading */}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <CalendarDays className="h-5 w-5" />
          </div>

          <div>
            <h3 className="font-semibold text-foreground">
              Your reflections
            </h3>

            <p className="mt-1 text-xs text-muted">
              Explore your journal by date.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onToday}
          className="button-secondary text-sm"
        >
          Today
        </button>
      </div>

      {/* Month navigation */}

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label="Previous month"
          onClick={onPreviousMonth}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border text-muted transition-colors hover:border-primary/30 hover:bg-primary/5 hover:text-primary"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <h4
          aria-live="polite"
          className="text-center text-base font-semibold text-foreground sm:text-lg"
        >
          {monthLabel}
        </h4>

        <button
          type="button"
          aria-label="Next month"
          onClick={onNextMonth}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border text-muted transition-colors hover:border-primary/30 hover:bg-primary/5 hover:text-primary"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      {/* Jump directly to a month or year */}

      <div className="grid grid-cols-2 gap-3">
        <select
          aria-label="Calendar month"
          value={month}
          onChange={(event) =>
            onChangeMonth(
              `${year}-${event.target.value}`
            )
          }
          className="input-field w-full min-w-0"
        >
          {months.map((option) => (
            <option
              key={option.value}
              value={option.value}
            >
              {option.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Calendar year"
          value={Number(year)}
          onChange={(event) =>
            onChangeMonth(
              `${event.target.value.padStart(4, "0")}-${month}`
            )
          }
          className="input-field w-full min-w-0"
        >
          {years.map((option) => (
            <option
              key={option}
              value={option}
            >
              {option}
            </option>
          ))}
        </select>
      </div>

      {/* Calendar grid */}

      <div className="grid grid-cols-7 gap-1 sm:gap-2">
        {weekdays.map((weekday, index) => (
          <div
            key={index}
            className="py-2 text-center text-[10px] font-semibold uppercase text-muted sm:text-xs"
          >
            {weekday}
          </div>
        ))}

        {days.map((day) => {
          const summary = summaries.get(
            day.dateKey
          );

          const count =
            summary?.totalEntries ?? 0;

          const isToday =
            day.dateKey === today;

          const isSelected =
            day.dateKey === selectedDate;

          const hasCompleted =
            (summary?.completedEntries ?? 0) > 0;

          const hasDraft =
            (summary?.draftEntries ?? 0) > 0;

          const hasFavorite =
            (summary?.favoriteEntries ?? 0) > 0;

          return (
            <button
              key={day.dateKey}
              type="button"
              aria-pressed={isSelected}
              aria-current={
                isToday ? "date" : undefined
              }
              aria-label={`${formatJournalCalendarDate(
                day.dateKey,
                locale
              )}, ${count} ${
                count === 1
                  ? "matching entry"
                  : "matching entries"
              }`}
              onClick={() =>
                onSelectDate(day.dateKey)
              }
              className={`relative flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-0.5 py-2 transition-all sm:min-h-16 sm:rounded-xl ${
                isSelected
                  ? "border-primary bg-primary/15 text-primary ring-1 ring-primary/30"
                  : isToday
                    ? "border-primary/40 bg-primary/5 text-primary"
                    : day.isCurrentMonth
                      ? "border-border bg-surface-secondary/30 text-foreground hover:border-primary/30 hover:bg-primary/5"
                      : "border-transparent text-muted/50 hover:bg-surface-secondary"
              }`}
            >
              <span
                className={`text-sm ${
                  isSelected || isToday
                    ? "font-bold"
                    : "font-medium"
                }`}
              >
                {day.day}
              </span>

              {/* Entry indicators */}

              <div
                aria-hidden="true"
                className="flex h-2 items-center justify-center gap-1"
              >
                {hasCompleted && (
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                )}

                {hasDraft && (
                  <span className="h-1.5 w-1.5 rounded-full bg-warning" />
                )}

                {hasFavorite && (
                  <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                )}
              </div>

              {count > 1 && (
                <span className="hidden text-[10px] leading-none text-muted sm:block">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Indicator legend */}

      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-border pt-4 text-xs text-muted">
        <span className="inline-flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-primary" />
          Completed
        </span>

        <span className="inline-flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-warning" />
          Draft
        </span>

        <span className="inline-flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-accent" />
          Favorite
        </span>
      </div>

      {/* Selected date summary */}

      <div
        aria-live="polite"
        className="rounded-xl border border-primary/10 bg-primary/5 p-4"
      >
        <p className="text-xs font-medium text-primary">
          Selected date
        </p>

        <p className="mt-1 font-semibold text-foreground">
          {formatJournalCalendarDate(
            selectedDate,
            locale
          )}
        </p>

        <p className="mt-1 text-sm text-muted">
          {loading
            ? "Synchronizing journal..."
            : selectedCount === 0
              ? "No matching entries for this day."
              : `${selectedCount} ${
                  selectedCount === 1
                    ? "journal entry"
                    : "journal entries"
                }`}
        </p>
      </div>
    </section>
  );
}