"use client";

import { useId, useState } from "react";

import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CalendarDays,
  FileText,
  History,
  Layers,
} from "lucide-react";

import {
  HABIT_CATEGORY_OPTIONS,
} from "@/config/habits";

import type {
  HabitHistoryItem,
} from "../hooks/useHabitHistory";

import type {
  HabitHistoryDisplayMode,
} from "../hooks/useHabitHistoryDisplayMode";

import {
  HABIT_HISTORY_GROUP_RECORD_PAGE_SIZE,
  type HabitHistoryGroup,
} from "../utils/historyByHabit";

import {
  formatHabitHistoryCalendarDate,
} from "../utils/historyCalendar";

import HabitVisual from "./HabitVisual";
import HabitHistoryCard from "./HabitHistoryCard";
import HabitHistoryCompactRow from "./HabitHistoryCompactRow";

/* =========================================================
   Types
========================================================= */

interface HabitHistoryHabitGroupProps {
  group: HabitHistoryGroup;

  today: string;

  locale?: string;

  displayMode: HabitHistoryDisplayMode;

  expanded: boolean;

  disabled?: boolean;

  hasActiveFilters?: boolean;

  onToggle: () => void;

  onEdit: (item: HabitHistoryItem) => void;

  onDelete: (item: HabitHistoryItem) => void;
}

/* =========================================================
   Lifecycle status appearance
========================================================= */

const STATUS_APPEARANCE = {
  active: {
    label: "Active",
    className:
      "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },

  paused: {
    label: "Paused",
    className:
      "border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },

  archived: {
    label: "Archived",
    className:
      "border-primary/15 bg-current/5 text-muted",
  },
} as const;

/* =========================================================
   Summary item
========================================================= */

interface GroupSummaryItemProps {
  label: string;

  value: string;
}

function GroupSummaryItem({
  label,
  value,
}: GroupSummaryItemProps) {
  return (
    <div className="min-w-0 rounded-xl border border-primary/10 bg-background p-3">
      <p className="wrap-break-word text-sm font-semibold tabular-nums text-foreground sm:text-lg">
        {value}
      </p>

      <p className="mt-1 text-xs leading-relaxed text-muted">
        {label}
      </p>
    </div>
  );
}

/* =========================================================
   Expanded habit history
========================================================= */

interface ExpandedHistoryProps {
  group: HabitHistoryGroup;

  today: string;

  locale: string;

  displayMode: HabitHistoryDisplayMode;

  disabled: boolean;

  hasActiveFilters: boolean;

  onEdit: (item: HabitHistoryItem) => void;

  onDelete: (item: HabitHistoryItem) => void;
}

function ExpandedHistory({
  group,
  today,
  locale,
  displayMode,
  disabled,
  hasActiveFilters,
  onEdit,
  onDelete,
}: ExpandedHistoryProps) {
  const [visibleCount, setVisibleCount] =
    useState(
      HABIT_HISTORY_GROUP_RECORD_PAGE_SIZE
    );

  const numberFormatter =
    new Intl.NumberFormat(locale);

  const {
    habit,
    items,
    summary,
    historicalNames,
    hasHistoricalNameChanges,
  } = group;

  const visibleItems =
    items.slice(0, visibleCount);

  const remainingCount =
    Math.max(
      0,
      items.length - visibleItems.length
    );

  const previousNames =
    historicalNames.filter(
      (name) => name !== habit.name.trim()
    );

  const canShowFewer =
    visibleCount >
      HABIT_HISTORY_GROUP_RECORD_PAGE_SIZE &&
    items.length >
      HABIT_HISTORY_GROUP_RECORD_PAGE_SIZE;

  /* =======================================================
     Group visible records by date

     Only visible records are grouped for rendering.
     Their existing chronological order is preserved.
  ======================================================= */

  const visibleDays = new Map<
    string,
    HabitHistoryItem[]
  >();

  for (const item of visibleItems) {
    const dateKey = item.record.dateKey;

    const existing =
      visibleDays.get(dateKey);

    if (existing) {
      existing.push(item);
    } else {
      visibleDays.set(dateKey, [item]);
    }
  }

  /* =======================================================
     Pagination handlers
  ======================================================= */

  function handleShowMore() {
    if (disabled) {
      return;
    }

    setVisibleCount(
      (previous) =>
        previous +
        HABIT_HISTORY_GROUP_RECORD_PAGE_SIZE
    );
  }

  function handleShowFewer() {
    if (disabled) {
      return;
    }

    setVisibleCount(
      HABIT_HISTORY_GROUP_RECORD_PAGE_SIZE
    );
  }

  /* =======================================================
     Render
  ======================================================= */

  return (
    <div className="space-y-5 border-t border-primary/10 p-3 sm:p-5">
      {/* Historical summary */}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
        <GroupSummaryItem
          label={
            hasActiveFilters
              ? "Matching check-ins"
              : "Recorded check-ins"
          }
          value={numberFormatter.format(
            summary.totalRecords
          )}
        />

        <GroupSummaryItem
          label="Recorded days"
          value={numberFormatter.format(
            summary.recordedDays
          )}
        />

        <GroupSummaryItem
          label="Check-ins with notes"
          value={numberFormatter.format(
            summary.recordsWithNotes
          )}
        />
      </div>

      {/* Historical date boundaries */}

      <div className="grid gap-3 rounded-xl border border-primary/10 bg-current/2.5 p-4 sm:grid-cols-2">
        <div className="flex items-start gap-3">
          <CalendarDays
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
          />

          <div className="min-w-0">
            <p className="text-xs text-muted">
              First matching check-in
            </p>

            <p className="mt-1 text-sm font-medium">
              {formatHabitHistoryCalendarDate(
                summary.firstRecordedDate,
                locale
              )}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <History
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
          />

          <div className="min-w-0">
            <p className="text-xs text-muted">
              Latest matching check-in
            </p>

            <p className="mt-1 text-sm font-medium">
              {formatHabitHistoryCalendarDate(
                summary.lastRecordedDate,
                locale
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Historical name changes */}

      {hasHistoricalNameChanges &&
        previousNames.length > 0 && (
          <div className="rounded-xl border border-primary/15 bg-primary/5 p-4">
            <div className="flex items-start gap-3">
              <History
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-primary"
              />

              <div className="min-w-0 flex-1">
                <h5 className="text-sm font-semibold">
                  Previous recorded names
                </h5>

                <p className="mt-1 text-xs leading-relaxed text-muted">
                  This habit was recorded under
                  different names within your
                  selected history range and
                  filters.
                </p>

                <div className="mt-3 flex flex-wrap gap-2">
                  {previousNames.map((name) => (
                    <span
                      key={name}
                      className="max-w-full wrap-break-word rounded-lg border border-primary/15 bg-background px-2.5 py-1.5 text-xs font-medium"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

      {/* Record list heading */}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-primary/10 pt-4">
        <div className="flex items-center gap-2">
          <Layers
            aria-hidden="true"
            className="h-4 w-4 text-primary"
          />

          <h5 className="text-sm font-semibold">
            Historical check-ins
          </h5>
        </div>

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
            items.length
          )}
        </p>
      </div>

      {/* Historical records organized by date */}

      <div className="space-y-4">
        {Array.from(
          visibleDays.entries()
        ).map(([dateKey, dayItems]) => (
          <div
            key={dateKey}
            className="space-y-2"
          >
            <div className="flex flex-wrap items-center gap-2">
              <CalendarDays
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 text-muted"
              />

              <h6 className="text-xs font-medium text-muted">
                {formatHabitHistoryCalendarDate(
                  dateKey,
                  locale
                )}
              </h6>

              {dateKey === today && (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                  Today
                </span>
              )}
            </div>

            {displayMode === "compact" ? (
              <div className="space-y-2">
                {dayItems.map((item) => (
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
              <div className="grid gap-3 lg:grid-cols-2">
                {dayItems.map((item) => (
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
          </div>
        ))}
      </div>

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
                  HABIT_HISTORY_GROUP_RECORD_PAGE_SIZE,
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
          available for this habit.
        </p>
      )}

      {/* End of history */}

      {remainingCount === 0 &&
        items.length >
          HABIT_HISTORY_GROUP_RECORD_PAGE_SIZE && (
          <p className="border-t border-primary/10 pt-4 text-center text-xs text-muted">
            All matching check-ins for this
            habit are displayed.
          </p>
        )}
    </div>
  );
}

/* =========================================================
   Collapsible habit history group
========================================================= */

export default function HabitHistoryHabitGroup({
  group,
  today,
  locale = "en-US",
  displayMode,
  expanded,
  disabled = false,
  hasActiveFilters = false,
  onToggle,
  onEdit,
  onDelete,
}: HabitHistoryHabitGroupProps) {
  const headingId = useId();
  const contentId = useId();

  const {
    habit,
    summary,
    hasHistoricalNameChanges,
  } = group;

  const numberFormatter =
    new Intl.NumberFormat(locale);

  const categoryLabel =
    habit.category === "custom" &&
    habit.customCategory?.trim()
      ? habit.customCategory.trim()
      : HABIT_CATEGORY_OPTIONS.find(
          (option) =>
            option.value === habit.category
        )?.label ?? habit.category;

  const status =
    STATUS_APPEARANCE[habit.status];

  const ExpandIcon =
    expanded
      ? ChevronDown
      : ChevronRight;

  const latestDateLabel =
    formatHabitHistoryCalendarDate(
      summary.lastRecordedDate,
      locale
    );

  return (
    <section
      aria-labelledby={headingId}
      className={`overflow-hidden rounded-2xl border transition-colors ${
        expanded
          ? "border-primary/25 bg-current/2.5"
          : "border-primary/10 bg-current/2.5 hover:border-primary/25"
      }`}
    >
      {/* Collapsible habit heading */}

      <div className="relative flex items-start gap-3 p-3 sm:gap-4 sm:p-4">
        <HabitVisual
          color={habit.color}
          icon={habit.icon}
          size="md"
        />

        <div className="min-w-0 flex-1">
          {/* Habit identity */}

          <div className="flex flex-wrap items-center gap-2">
            <h4
              id={headingId}
              className="wrap-break-word text-sm font-semibold text-foreground sm:text-base"
            >
              {habit.name}
            </h4>

            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${status.className}`}
            >
              {status.label}
            </span>
          </div>

          <p className="mt-1 wrap-break-word text-xs text-muted">
            {categoryLabel}
          </p>

          {/* Collapsed summary */}

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Layers
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 text-primary"
              />

              <span>
                {numberFormatter.format(
                  summary.totalRecords
                )}{" "}
                {summary.totalRecords === 1
                  ? "check-in"
                  : "check-ins"}
              </span>
            </span>

            {summary.recordsWithNotes > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <FileText
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-primary"
                />

                <span>
                  {numberFormatter.format(
                    summary.recordsWithNotes
                  )}{" "}
                  with notes
                </span>
              </span>
            )}

            {hasHistoricalNameChanges && (
              <span className="inline-flex items-center gap-1.5">
                <History
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-primary"
                />

                Previous names
              </span>
            )}
          </div>

          {/* Latest historical activity */}

          <p className="mt-2 text-xs leading-relaxed text-muted">
            Latest matching check-in:{" "}

            <span className="font-medium text-foreground">
              {latestDateLabel}
            </span>
          </p>
        </div>

        {/* Expansion control */}

        <button
          type="button"
          disabled={disabled}
          aria-expanded={expanded}
          aria-controls={contentId}
          aria-label={`${
            expanded ? "Collapse" : "Expand"
          } history for ${habit.name}`}
          onClick={onToggle}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/10 text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-40 after:absolute after:inset-0 after:rounded-2xl after:content-['']"
        >
          <ExpandIcon
            aria-hidden="true"
            className="h-5 w-5"
          />
        </button>
      </div>

      {/* Expanded historical records */}

      <div
        id={contentId}
        hidden={!expanded}
      >
        {expanded && (
          <ExpandedHistory
            key={group.habitId}
            group={group}
            today={today}
            locale={locale}
            displayMode={displayMode}
            disabled={disabled}
            hasActiveFilters={hasActiveFilters}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        )}
      </div>
    </section>
  );
}