"use client";

import { useState } from "react";

import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
} from "lucide-react";

import type {
  HabitHistoryDay,
  HabitHistoryItem,
} from "../hooks/useHabitHistory";

import HabitHistoryCard from "./HabitHistoryCard";
import HabitHistoryCompactRow from "./HabitHistoryCompactRow";

import type {
  HabitHistoryDisplayMode,
} from "../hooks/useHabitHistoryDisplayMode";

/* =========================================================
   Configuration
========================================================= */

const DAILY_RECORD_PAGE_SIZE = 20;

/* =========================================================
   Types
========================================================= */

interface HabitHistoryDayGroupProps {
  day: HabitHistoryDay;
  today: string;
  locale: string;
  displayMode: HabitHistoryDisplayMode;
  expanded: boolean;
  disabled?: boolean;
  onToggle: () => void;
  onEdit: (item: HabitHistoryItem) => void;
  onDelete: (item: HabitHistoryItem) => void;
}

/* =========================================================
   Formatting
========================================================= */

function formatDay(
  dateKey: string,
  locale: string
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(
    new Date(`${dateKey}T12:00:00.000Z`)
  );
}

/* =========================================================
   Daily history group
========================================================= */

export default function HabitHistoryDayGroup({
  day,
  today,
  locale,
  displayMode,
  expanded,
  disabled = false,
  onToggle,
  onEdit,
  onDelete,
}: HabitHistoryDayGroupProps) {
  const [visibleCount, setVisibleCount] =
    useState(DAILY_RECORD_PAGE_SIZE);

  const isToday = day.dateKey === today;

  const formattedDate = formatDay(
    day.dateKey,
    locale
  );

  const numberFormatter =
    new Intl.NumberFormat(locale);

  const visibleItems = day.items.slice(
    0,
    visibleCount
  );

  const remainingCount = Math.max(
    0,
    day.items.length - visibleCount
  );

  const notesCount = day.items.filter(
    (item) => item.record.notes.trim() !== ""
  ).length;

  const contentId =
    `habit-history-day-${day.dateKey}`;

  return (
    <section
      className={`overflow-hidden rounded-2xl border transition-colors ${
        expanded
          ? "border-primary/20 bg-primary/2.5"
          : "border-primary/10 bg-current/2.5"
      }`}
    >
      {/* Collapsible date heading */}

      <h4>
        <button
          type="button"
          disabled={disabled}
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={onToggle}
          className="flex w-full items-center gap-3 p-4 text-left transition-colors hover:bg-primary/5 disabled:opacity-50 sm:p-5"
        >
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              expanded
                ? "bg-primary/15 text-primary"
                : "bg-primary/5 text-muted"
            }`}
          >
            <CalendarDays className="h-5 w-5" />
          </div>

          <div className="min-w-0 flex-1">
            <span className="block text-sm font-semibold sm:text-base">
              {isToday
                ? "Today"
                : formattedDate}
            </span>

            {isToday && (
              <span className="mt-0.5 block text-xs font-normal text-muted">
                {formattedDate}
              </span>
            )}

            {notesCount > 0 && (
              <span className="mt-1 block text-xs font-normal text-muted">
                {numberFormatter.format(notesCount)}{" "}
                {notesCount === 1
                  ? "check-in with notes"
                  : "check-ins with notes"}
              </span>
            )}
          </div>

          <span className="shrink-0 rounded-full border border-primary/10 bg-primary/5 px-2.5 py-1 text-xs font-medium text-primary">
            {numberFormatter.format(
              day.items.length
            )}{" "}
            <span className="hidden sm:inline">
              {day.items.length === 1
                ? "check-in"
                : "check-ins"}
            </span>
          </span>

          {expanded ? (
            <ChevronDown className="h-5 w-5 shrink-0 text-primary" />
          ) : (
            <ChevronRight className="h-5 w-5 shrink-0 text-muted" />
          )}
        </button>
      </h4>

      {/* Expandable check-in content */}

      <div
        id={contentId}
        hidden={!expanded}
      >
        {expanded && (
          <div className="space-y-4 border-t border-primary/10 p-3 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted">
                Recorded check-ins
              </p>

              <p className="text-xs text-muted">
                Showing{" "}
                {numberFormatter.format(
                  visibleItems.length
                )}{" "}
                of{" "}
                {numberFormatter.format(
                  day.items.length
                )}
              </p>
            </div>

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
              <div className="grid gap-3 xl:grid-cols-2">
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

            {/* Per-day pagination */}

            {remainingCount > 0 && (
              <div className="flex flex-col items-center gap-2 border-t border-primary/10 pt-4">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    setVisibleCount(
                      (previous) =>
                        previous +
                        DAILY_RECORD_PAGE_SIZE
                    )
                  }
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-primary/15 px-4 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
                >
                  <ChevronDown className="h-4 w-4" />

                  Show more check-ins
                </button>

                <p className="text-xs text-muted">
                  {numberFormatter.format(
                    remainingCount
                  )}{" "}
                  more available on this date
                </p>
              </div>
            )}

            {visibleCount >
              DAILY_RECORD_PAGE_SIZE && (
              <div className="flex justify-center">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    setVisibleCount(
                      DAILY_RECORD_PAGE_SIZE
                    )
                  }
                  className="text-xs font-medium text-primary transition-opacity hover:opacity-70 disabled:opacity-50"
                >
                  Show fewer check-ins
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}