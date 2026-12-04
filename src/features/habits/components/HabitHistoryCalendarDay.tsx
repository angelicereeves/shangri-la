"use client";

import { useState } from "react";

import {
  CalendarDays,
  CheckCircle2,
  FileText,
  ChevronDown,
  ChevronUp,
  Filter,
} from "lucide-react";

import type {
  HabitHistoryDay,
  HabitHistoryItem,
} from "../hooks/useHabitHistory";

import type {
  HabitHistoryDisplayMode,
} from "../hooks/useHabitHistoryDisplayMode";

import {
  formatHabitHistoryCalendarDate,
} from "../utils/historyCalendar";

import HabitHistoryCard from "./HabitHistoryCard";
import HabitHistoryCompactRow from "./HabitHistoryCompactRow";

/* =========================================================
   Configuration
========================================================= */

const CALENDAR_DAY_PAGE_SIZE = 20;

/* =========================================================
   Types
========================================================= */

interface HabitHistoryCalendarDayProps {
  day: HabitHistoryDay | null;

  today: string;

  locale?: string;

  displayMode: HabitHistoryDisplayMode;

  hasActiveFilters?: boolean;

  disabled?: boolean;

  onEdit: (item: HabitHistoryItem) => void;

  onDelete: (item: HabitHistoryItem) => void;
}

interface SelectedDayContentProps {
  day: HabitHistoryDay;

  today: string;

  locale: string;

  displayMode: HabitHistoryDisplayMode;

  hasActiveFilters: boolean;

  disabled: boolean;

  onEdit: (item: HabitHistoryItem) => void;

  onDelete: (item: HabitHistoryItem) => void;
}

/* =========================================================
   Selected-day content
========================================================= */

function SelectedDayContent({
  day,
  today,
  locale,
  displayMode,
  hasActiveFilters,
  disabled,
  onEdit,
  onDelete,
}: SelectedDayContentProps) {
  const [visibleCount, setVisibleCount] =
    useState(CALENDAR_DAY_PAGE_SIZE);

  const numberFormatter =
    new Intl.NumberFormat(locale);

  const isToday =
    day.dateKey === today;

  const formattedDate =
    formatHabitHistoryCalendarDate(
      day.dateKey,
      locale
    );

  const totalRecords =
    day.items.length;

  const notesCount =
    day.items.filter(
      (item) =>
        item.record.notes.trim() !== ""
    ).length;

  const visibleItems =
    day.items.slice(0, visibleCount);

  const remainingCount =
    Math.max(
      0,
      totalRecords - visibleItems.length
    );

  const canShowFewer =
    visibleCount > CALENDAR_DAY_PAGE_SIZE &&
    totalRecords > CALENDAR_DAY_PAGE_SIZE;

  /* =======================================================
     Pagination handlers
  ======================================================= */

  function handleShowMore() {
    if (disabled) {
      return;
    }

    setVisibleCount(
      (previous) =>
        previous + CALENDAR_DAY_PAGE_SIZE
    );
  }

  function handleShowFewer() {
    if (disabled) {
      return;
    }

    setVisibleCount(
      CALENDAR_DAY_PAGE_SIZE
    );
  }

  /* =======================================================
     Render
  ======================================================= */

  return (
    <section
      aria-label={`Habit check-ins for ${formattedDate}`}
      className="space-y-5 rounded-3xl border border-primary/15 bg-current/2.5 p-4 sm:p-5 lg:p-6"
    >
      {/* Selected date heading */}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <CalendarDays
              aria-hidden="true"
              className="h-5 w-5"
            />
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold sm:text-lg">
                {isToday
                  ? "Today's check-ins"
                  : formattedDate}
              </h3>

              {isToday && (
                <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-semibold text-primary">
                  Today
                </span>
              )}
            </div>

            {isToday && (
              <p className="mt-1 text-sm text-muted">
                {formattedDate}
              </p>
            )}

            <p className="mt-1 text-xs leading-relaxed text-muted sm:text-sm">
              {hasActiveFilters
                ? "Check-ins matching your selected filters."
                : "Recorded habit activity for this date."}
            </p>
          </div>
        </div>
      </div>

      {/* Daily record summary */}

      <div className="grid grid-cols-2 gap-3">
        <div className="flex min-w-0 items-start gap-3 rounded-xl border border-primary/10 bg-background p-3 sm:p-4">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary sm:h-10 sm:w-10">
            <CheckCircle2
              aria-hidden="true"
              className="h-4 w-4 sm:h-5 sm:w-5"
            />
          </div>

          <div className="min-w-0">
            <p className="text-lg font-semibold tabular-nums sm:text-2xl">
              {numberFormatter.format(
                totalRecords
              )}
            </p>

            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              {hasActiveFilters
                ? "Matching check-ins"
                : "Recorded check-ins"}
            </p>
          </div>
        </div>

        <div className="flex min-w-0 items-start gap-3 rounded-xl border border-primary/10 bg-background p-3 sm:p-4">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary sm:h-10 sm:w-10">
            <FileText
              aria-hidden="true"
              className="h-4 w-4 sm:h-5 sm:w-5"
            />
          </div>

          <div className="min-w-0">
            <p className="text-lg font-semibold tabular-nums sm:text-2xl">
              {numberFormatter.format(
                notesCount
              )}
            </p>

            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              Check-ins with notes
            </p>
          </div>
        </div>
      </div>

      {/* Empty selected date */}

      {totalRecords === 0 && (
        <div className="flex min-h-48 flex-col items-center justify-center rounded-2xl border border-dashed border-primary/20 p-5 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
            {hasActiveFilters ? (
              <Filter
                aria-hidden="true"
                className="h-6 w-6"
              />
            ) : (
              <CalendarDays
                aria-hidden="true"
                className="h-6 w-6"
              />
            )}
          </div>

          <h4 className="mt-3 text-sm font-semibold sm:text-base">
            {hasActiveFilters
              ? "No matching check-ins"
              : "No recorded check-ins"}
          </h4>

          <p className="mt-2 max-w-sm text-xs leading-relaxed text-muted sm:text-sm">
            {hasActiveFilters
              ? "No check-ins on this date match your current filters. Try adjusting your filters or selecting another date."
              : "There are no recorded habit check-ins for this date. Select another date to explore your history."}
          </p>
        </div>
      )}

      {/* Recorded check-ins */}

      {totalRecords > 0 && (
        <div className="space-y-4">
          {/* Record list heading */}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-primary/10 pt-4">
            <h4 className="text-sm font-semibold">
              {hasActiveFilters
                ? "Matching check-ins"
                : "Recorded check-ins"}
            </h4>

            <p
              role="status"
              className="text-xs text-muted"
            >
              Showing{" "}
              {numberFormatter.format(
                visibleItems.length
              )}{" "}
              of{" "}
              {numberFormatter.format(
                totalRecords
              )}
            </p>
          </div>

          {/* Compact or detailed layout */}

          {displayMode === "compact" ? (
            <div className="space-y-2">
              {visibleItems.map((item) => (
                <HabitHistoryCompactRow
                  key={item.record.id}
                  item={item}
                  locale={locale}
                  disabled={disabled}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
              ))}
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {visibleItems.map((item) => (
                <HabitHistoryCard
                  key={item.record.id}
                  item={item}
                  locale={locale}
                  disabled={disabled}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
              ))}
            </div>
          )}

          {/* Incremental rendering controls */}

          {(remainingCount > 0 ||
            canShowFewer) && (
            <div className="flex flex-wrap items-center justify-center gap-3 border-t border-primary/10 pt-4">
              {remainingCount > 0 && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={handleShowMore}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-4 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ChevronDown
                    aria-hidden="true"
                    className="h-4 w-4"
                  />

                  Show{" "}
                  {numberFormatter.format(
                    Math.min(
                      CALENDAR_DAY_PAGE_SIZE,
                      remainingCount
                    )
                  )}{" "}
                  more
                </button>
              )}

              {canShowFewer && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={handleShowFewer}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-primary/15 px-4 py-2.5 text-sm font-medium text-muted transition-colors hover:bg-primary/5 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ChevronUp
                    aria-hidden="true"
                    className="h-4 w-4"
                  />

                  Show fewer
                </button>
              )}
            </div>
          )}

          {/* Remaining record count */}

          {remainingCount > 0 && (
            <p className="text-center text-xs text-muted">
              {numberFormatter.format(
                remainingCount
              )}{" "}
              more{" "}
              {remainingCount === 1
                ? "check-in"
                : "check-ins"}{" "}
              available for this date.
            </p>
          )}

          {/* End of selected date */}

          {remainingCount === 0 &&
            totalRecords >
              CALENDAR_DAY_PAGE_SIZE && (
              <p className="border-t border-primary/10 pt-4 text-center text-xs text-muted">
                All check-ins for this date
                are displayed.
              </p>
            )}
        </div>
      )}
    </section>
  );
}

/* =========================================================
   Selected-day workspace
========================================================= */

export default function HabitHistoryCalendarDay({
  day,
  today,
  locale = "en-US",
  displayMode,
  hasActiveFilters = false,
  disabled = false,
  onEdit,
  onDelete,
}: HabitHistoryCalendarDayProps) {
  if (day === null) {
    return (
      <section className="flex min-h-48 flex-col items-center justify-center rounded-3xl border border-dashed border-primary/20 p-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <CalendarDays
            aria-hidden="true"
            className="h-6 w-6"
          />
        </div>

        <h3 className="mt-3 text-base font-semibold">
          Select a date
        </h3>

        <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
          Choose an available date on the
          calendar to view its recorded
          habit check-ins.
        </p>
      </section>
    );
  }

  return (
    <SelectedDayContent
      key={day.dateKey}
      day={day}
      today={today}
      locale={locale}
      displayMode={displayMode}
      hasActiveFilters={hasActiveFilters}
      disabled={disabled}
      onEdit={onEdit}
      onDelete={onDelete}
    />
  );
}