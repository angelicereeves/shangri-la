"use client";

import {
  CalendarRange,
  SearchX,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

import {
  useProgressiveList,
} from "@/hooks/useProgressiveList";

import type {
  ScheduleHistoryDay,
} from "@/features/schedule/hooks/useScheduleHistory";

import type {
  DateKey,
} from "@/types/common";

import HistoryDayCard from "./HistoryDayCard";

/* =========================================================
   Configuration
========================================================= */

const INITIAL_RECORD_COUNT = 3;

const RECORD_INCREMENT = 3;

/* =========================================================
   Component props
========================================================= */

interface Props {
  days: readonly ScheduleHistoryDay[];

  totalRecordedDays: number;

  selectedDate?: DateKey | null;

  hasActiveFilters?: boolean;

  onSelectDate: (
    dateKey: DateKey
  ) => void;

  onResetFilters?: () => void;
}

/* =========================================================
   Historical record list
========================================================= */

export default function HistoryDayList({
  days,
  totalRecordedDays,
  selectedDate = null,
  hasActiveFilters = false,
  onSelectDate,
  onResetFilters,
}: Props) {
  /* =======================================================
     Progressive record display
  ======================================================= */

  const {
    visibleItems,
    visibleCount,
    totalCount: matchingCount,
    remainingCount,
    hasMore,
    canCollapse,
    showMore,
    showLess,
  } = useProgressiveList(days, {
    initialCount: INITIAL_RECORD_COUNT,

    increment: RECORD_INCREMENT,
  });

  /* =======================================================
     Derived list state
  ======================================================= */

  const hasRecords =
    totalRecordedDays > 0;

  const hasMatches =
    matchingCount > 0;

  const isFiltered =
    hasActiveFilters ||
    matchingCount < totalRecordedDays;

  const nextRecordCount =
    Math.min(
      RECORD_INCREMENT,
      remainingCount
    );

  /* =======================================================
     Render
  ======================================================= */

  return (
    <section
      aria-labelledby="history-records-heading"
      className="min-w-0 space-y-5"
    >
      {/* =================================================
          Section heading
      ================================================= */}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <CalendarRange
              size={22}
              aria-hidden="true"
            />
          </div>

          <div className="min-w-0 space-y-1">
            <h3
              id="history-records-heading"
              className="text-xl font-semibold text-foreground"
            >
              {isFiltered
                ? "Matching records"
                : "Recent records"}
            </h3>

            <p className="text-sm leading-relaxed text-muted">
              {isFiltered
                ? "Explore the saved days that match your current search and filters."
                : "Revisit your latest saved routines, accomplishments and reflections."}
            </p>
          </div>
        </div>

        {/* Record count */}

        <span
          role="status"
          className="rounded-full border border-border bg-surface-secondary px-3 py-1.5 text-xs font-medium text-muted"
        >
          {isFiltered
            ? `${matchingCount} of ${totalRecordedDays} records match`
            : `${totalRecordedDays} saved ${
                totalRecordedDays === 1
                  ? "record"
                  : "records"
              }`}
        </span>
      </header>

      {/* =================================================
          Filtered empty state
      ================================================= */}

      {hasRecords && !hasMatches && (
        <div className="flex min-h-64 flex-col items-center justify-center rounded-3xl border border-dashed border-border bg-surface p-8 text-center">
          <div className="flex size-16 items-center justify-center rounded-2xl bg-surface-secondary text-muted">
            <SearchX
              size={30}
              aria-hidden="true"
            />
          </div>

          <h4 className="mt-5 text-lg font-semibold text-foreground">
            No matching records
          </h4>

          <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
            No saved days match your current
            search or filters. Try adjusting
            them to find the records you
            are looking for.
          </p>

          {onResetFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="button-secondary mt-5"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {/* =================================================
          Empty monthly history
      ================================================= */}

      {!hasRecords && (
        <div className="flex min-h-56 flex-col items-center justify-center rounded-3xl border border-dashed border-border bg-surface p-8 text-center">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <CalendarRange
              size={27}
              aria-hidden="true"
            />
          </div>

          <h4 className="mt-4 font-semibold text-foreground">
            No recorded days yet
          </h4>

          <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
            Saved daily schedules will appear
            here as you record your activities
            and progress.
          </p>
        </div>
      )}

      {/* =================================================
          Historical record grid
      ================================================= */}

      {hasMatches && (
        <>
          <div
            id="history-record-grid"
            className="grid min-w-0 items-stretch gap-4 md:grid-cols-2 xl:grid-cols-3"
          >
            {visibleItems.map((day) => (
              <HistoryDayCard
                key={day.dateKey}
                day={day}
                selected={
                  selectedDate === day.dateKey
                }
                onSelect={onSelectDate}
              />
            ))}
          </div>

          {/* =============================================
              Progressive display controls
          ============================================= */}

          {(hasMore || canCollapse) && (
            <footer className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-surface p-5 sm:p-6">

              {/* Visible record count */}

              <div className="space-y-1 text-center">
                <p
                  role="status"
                  aria-live="polite"
                  className="text-sm font-medium text-foreground"
                >
                  Showing {visibleCount} of{" "}
                  {matchingCount}{" "}
                  {isFiltered
                    ? "matching records"
                    : "saved records"}
                </p>

                <p className="text-xs leading-relaxed text-muted">
                  {hasMore
                    ? "Explore more records below or select any saved day directly from the calendar."
                    : "You have reached the end of these records."}
                </p>
              </div>

              {/* Display progress */}

              <div
                aria-hidden="true"
                className="h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-surface-secondary"
              >
                <div
                  className="h-full rounded-full bg-primary transition-all duration-300 motion-reduce:transition-none"
                  style={{
                    width: `${
                      (
                        visibleCount /
                        matchingCount
                      ) * 100
                    }%`,
                  }}
                />
              </div>

              {/* Expansion controls */}

              <div className="flex flex-wrap items-center justify-center gap-3">

                {hasMore && (
                  <button
                    type="button"
                    onClick={showMore}
                    aria-controls="history-record-grid"
                    className="button-primary inline-flex items-center justify-center gap-2"
                  >
                    <ChevronDown
                      size={17}
                      aria-hidden="true"
                    />

                    Show {nextRecordCount} more{" "}
                    {nextRecordCount === 1
                      ? "record"
                      : "records"}
                  </button>
                )}

                {canCollapse && (
                  <button
                    type="button"
                    onClick={showLess}
                    aria-controls="history-record-grid"
                    className="button-secondary inline-flex items-center justify-center gap-2"
                  >
                    <ChevronUp
                      size={17}
                      aria-hidden="true"
                    />

                    Show less
                  </button>
                )}
              </div>
            </footer>
          )}
        </>
      )}
    </section>
  );
}