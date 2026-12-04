"use client";

import {
  useId,
  useMemo,
  useState,
} from "react";

import {
  Layers,
  ArrowDownUp,
  ChevronDown,
  ChevronUp,
  ChevronsUp,
  FileText,
  CalendarDays,
  Filter,
} from "lucide-react";

import type {
  HabitHistoryItem,
} from "../hooks/useHabitHistory";

import type {
  HabitHistoryDisplayMode,
} from "../hooks/useHabitHistoryDisplayMode";

import type {
  HabitHistorySortOrder,
} from "../utils/historyFilters";

import {
  buildHabitHistoryGroups,
  HABIT_HISTORY_GROUP_PAGE_SIZE,
  HABIT_HISTORY_GROUP_SORT_OPTIONS,
  DEFAULT_HABIT_HISTORY_GROUP_SORT_ORDER,
  isHabitHistoryGroupSortOrder,
  type HabitHistoryGroupSortOrder,
} from "../utils/historyByHabit";

import HabitHistoryHabitGroup from "./HabitHistoryHabitGroup";

/* =========================================================
   Types
========================================================= */

interface HabitHistoryByHabitProps {
  items: readonly HabitHistoryItem[];

  today: string;

  locale?: string;

  displayMode: HabitHistoryDisplayMode;

  recordSortOrder?: HabitHistorySortOrder;

  hasActiveFilters?: boolean;

  disabled?: boolean;

  onEdit: (item: HabitHistoryItem) => void;

  onDelete: (item: HabitHistoryItem) => void;
}

/* =========================================================
   Summary card
========================================================= */

interface GroupedSummaryCardProps {
  label: string;

  value: number;

  locale: string;
}

function GroupedSummaryCard({
  label,
  value,
  locale,
}: GroupedSummaryCardProps) {
  return (
    <div className="min-w-0 rounded-xl border border-primary/10 bg-background p-3 sm:p-4">
      <p className="text-xl font-semibold tabular-nums text-foreground sm:text-2xl">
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
   By Habit workspace
========================================================= */

export default function HabitHistoryByHabit({
  items,
  today,
  locale = "en-US",
  displayMode,
  recordSortOrder = "newest-first",
  hasActiveFilters = false,
  disabled = false,
  onEdit,
  onDelete,
}: HabitHistoryByHabitProps) {
  const headingId = useId();
  const sortId = useId();

  /* =======================================================
     Workspace state
  ======================================================= */

  const [groupSortOrder, setGroupSortOrder] =
    useState<HabitHistoryGroupSortOrder>(
      DEFAULT_HABIT_HISTORY_GROUP_SORT_ORDER
    );

  const [visibleCount, setVisibleCount] =
    useState(
      HABIT_HISTORY_GROUP_PAGE_SIZE
    );

  const [expandedHabitIds, setExpandedHabitIds] =
    useState<Set<string>>(
      () => new Set()
    );

  /* =======================================================
     Group historical records
  ======================================================= */

  const groupedHistory = useMemo(
    () =>
      buildHabitHistoryGroups({
        items,
        groupSortOrder,
        recordSortOrder,
        locale,
      }),
    [
      items,
      groupSortOrder,
      recordSortOrder,
      locale,
    ]
  );

  const {
    groups,
    summary,
  } = groupedHistory;

  const numberFormatter = useMemo(
    () => new Intl.NumberFormat(locale),
    [locale]
  );

  /* =======================================================
     Visible groups
  ======================================================= */

  const visibleGroups =
    groups.slice(0, visibleCount);

  const remainingCount =
    Math.max(
      0,
      groups.length - visibleGroups.length
    );

  const visibleExpandedCount =
    visibleGroups.filter(
      (group) =>
        expandedHabitIds.has(
          group.habitId
        )
    ).length;

  const canShowFewer =
    visibleCount >
      HABIT_HISTORY_GROUP_PAGE_SIZE &&
    groups.length >
      HABIT_HISTORY_GROUP_PAGE_SIZE;

  /* =======================================================
     Sorting handlers
  ======================================================= */

  function handleGroupSortChange(
    value: string
  ) {
    if (
      disabled ||
      !isHabitHistoryGroupSortOrder(value)
    ) {
      return;
    }

    if (value === groupSortOrder) {
      return;
    }

    setGroupSortOrder(value);

    setVisibleCount(
      HABIT_HISTORY_GROUP_PAGE_SIZE
    );

    setExpandedHabitIds(
      new Set()
    );
  }

  /* =======================================================
     Group expansion handlers
  ======================================================= */

  function handleToggleHabit(
    habitId: string
  ) {
    if (disabled) {
      return;
    }

    const isVisible =
      visibleGroups.some(
        (group) =>
          group.habitId === habitId
      );

    if (!isVisible) {
      return;
    }

    setExpandedHabitIds(
      (previous) => {
        const next =
          new Set(previous);

        if (next.has(habitId)) {
          next.delete(habitId);
        } else {
          next.add(habitId);
        }

        return next;
      }
    );
  }

  function handleCollapseAll() {
    if (disabled) {
      return;
    }

    setExpandedHabitIds(
      new Set()
    );
  }

  /* =======================================================
     Group pagination handlers
  ======================================================= */

  function handleShowMore() {
    if (disabled) {
      return;
    }

    setVisibleCount(
      (previous) =>
        previous +
        HABIT_HISTORY_GROUP_PAGE_SIZE
    );
  }

  function handleShowFewer() {
    if (disabled) {
      return;
    }

    const retainedHabitIds =
      new Set(
        groups
          .slice(
            0,
            HABIT_HISTORY_GROUP_PAGE_SIZE
          )
          .map(
            (group) =>
              group.habitId
          )
      );

    setExpandedHabitIds(
      (previous) =>
        new Set(
          [...previous].filter(
            (habitId) =>
              retainedHabitIds.has(
                habitId
              )
          )
        )
    );

    setVisibleCount(
      HABIT_HISTORY_GROUP_PAGE_SIZE
    );
  }

  /* =======================================================
     Render
  ======================================================= */

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-5 rounded-3xl border border-primary/15 bg-current/2.5 p-3 sm:p-5 lg:p-6"
    >
      {/* Workspace introduction */}

      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Layers
            aria-hidden="true"
            className="h-5 w-5"
          />
        </div>

        <div className="min-w-0">
          <h3
            id={headingId}
            className="text-base font-semibold sm:text-lg"
          >
            History by habit
          </h3>

          <p className="mt-1 text-xs leading-relaxed text-muted sm:text-sm">
            Explore recorded check-ins
            organized by individual habit.
            Expand a habit to view its
            historical activity.
          </p>
        </div>
      </div>

      {/* Combined history summary */}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        <GroupedSummaryCard
          label={
            hasActiveFilters
              ? "Matching habits"
              : "Recorded habits"
          }
          value={summary.totalHabits}
          locale={locale}
        />

        <GroupedSummaryCard
          label={
            hasActiveFilters
              ? "Matching check-ins"
              : "Recorded check-ins"
          }
          value={summary.totalRecords}
          locale={locale}
        />

        <GroupedSummaryCard
          label="Recorded days"
          value={summary.recordedDays}
          locale={locale}
        />

        <GroupedSummaryCard
          label="Check-ins with notes"
          value={summary.recordsWithNotes}
          locale={locale}
        />
      </div>

      {/* Latest saved lifecycle breakdown */}

      {groups.length > 0 && (
        <div className="space-y-3 rounded-xl border border-primary/10 bg-background p-3 sm:p-4">
          <p className="text-xs font-medium text-muted">
            Latest saved habit statuses
          </p>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-emerald-500"
              />

              {numberFormatter.format(
                summary.activeHabits
              )}{" "}
              active
            </span>

            <span className="inline-flex items-center gap-2 rounded-full border border-amber-500/20 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-amber-500"
              />

              {numberFormatter.format(
                summary.pausedHabits
              )}{" "}
              paused
            </span>

            <span className="inline-flex items-center gap-2 rounded-full border border-primary/15 bg-current/5 px-3 py-1.5 text-xs font-medium text-muted">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-current"
              />

              {numberFormatter.format(
                summary.archivedHabits
              )}{" "}
              archived
            </span>
          </div>

          <p className="text-xs leading-relaxed text-muted">
            Includes only habits represented
            in the matching historical records.
          </p>
        </div>
      )}

      {/* Empty workspace */}

      {groups.length === 0 && (
        <div className="flex min-h-52 flex-col items-center justify-center rounded-2xl border border-dashed border-primary/20 p-6 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
            {hasActiveFilters ? (
              <Filter
                aria-hidden="true"
                className="h-6 w-6"
              />
            ) : (
              <Layers
                aria-hidden="true"
                className="h-6 w-6"
              />
            )}
          </div>

          <h4 className="mt-3 text-sm font-semibold sm:text-base">
            {hasActiveFilters
              ? "No matching habit history"
              : "No recorded habit history"}
          </h4>

          <p className="mt-2 max-w-sm text-xs leading-relaxed text-muted sm:text-sm">
            {hasActiveFilters
              ? "Try adjusting your filters or selecting a different history range."
              : "Habits with recorded check-ins will appear here. Try selecting a different history range or recording your daily activity."}
          </p>
        </div>
      )}

      {/* Group controls and records */}

      {groups.length > 0 && (
        <div className="space-y-4">
          {/* Sorting and expansion controls */}

          <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-primary/10 bg-background p-3 sm:p-4">
            <div className="min-w-0 flex-1 sm:flex-none">
              <label
                htmlFor={sortId}
                className="mb-2 flex items-center gap-2 text-xs font-medium text-muted"
              >
                <ArrowDownUp
                  aria-hidden="true"
                  className="h-3.5 w-3.5"
                />

                Sort habits
              </label>

              <select
                id={sortId}
                value={groupSortOrder}
                disabled={disabled}
                onChange={(event) =>
                  handleGroupSortChange(
                    event.target.value
                  )
                }
                className="w-full rounded-xl border border-primary/15 bg-background px-3 py-2.5 text-sm text-foreground outline-none transition-colors focus:border-primary/50 focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50 sm:min-w-52"
              >
                {HABIT_HISTORY_GROUP_SORT_OPTIONS.map(
                  (option) => (
                    <option
                      key={option.value}
                      value={option.value}
                    >
                      {option.label}
                    </option>
                  )
                )}
              </select>
            </div>

            <button
              type="button"
              disabled={
                disabled ||
                expandedHabitIds.size === 0
              }
              onClick={handleCollapseAll}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-primary/15 px-3 py-2.5 text-xs font-medium text-muted transition-colors hover:bg-primary/5 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
            >
              <ChevronsUp
                aria-hidden="true"
                className="h-4 w-4"
              />

              Collapse all
            </button>
          </div>

          {/* Sorting explanation */}

          <p className="text-xs leading-relaxed text-muted">
            Habit sorting is independent
            of the chronological check-in
            order selected in your advanced
            filters.
          </p>

          {/* Visible group summary */}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-primary/10 pt-4">
            <h4 className="text-sm font-semibold">
              {hasActiveFilters
                ? "Matching habits"
                : "Habit history"}
            </h4>

            <div
              role="status"
              className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted"
            >
              <span>
                Showing{" "}
                {numberFormatter.format(
                  visibleGroups.length
                )}{" "}
                of{" "}
                {numberFormatter.format(
                  groups.length
                )}
              </span>

              {visibleExpandedCount > 0 && (
                <span>
                  {numberFormatter.format(
                    visibleExpandedCount
                  )}{" "}
                  expanded
                </span>
              )}
            </div>
          </div>

          {/* Individual habit groups */}

          <div className="space-y-3">
            {visibleGroups.map(
              (group) => (
                <HabitHistoryHabitGroup
                  key={group.habitId}
                  group={group}
                  today={today}
                  locale={locale}
                  displayMode={displayMode}
                  expanded={
                    expandedHabitIds.has(
                      group.habitId
                    )
                  }
                  disabled={disabled}
                  hasActiveFilters={
                    hasActiveFilters
                  }
                  onToggle={() =>
                    handleToggleHabit(
                      group.habitId
                    )
                  }
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
              )
            )}
          </div>

          {/* Habit group pagination */}

          {(remainingCount > 0 ||
            canShowFewer) && (
            <div className="flex flex-wrap items-center justify-center gap-3 border-t border-primary/10 pt-5">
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
                      HABIT_HISTORY_GROUP_PAGE_SIZE,
                      remainingCount
                    )
                  )}{" "}
                  more habits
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

          {/* Remaining groups */}

          {remainingCount > 0 && (
            <p className="text-center text-xs text-muted">
              {numberFormatter.format(
                remainingCount
              )}{" "}
              more{" "}
              {remainingCount === 1
                ? "habit"
                : "habits"}{" "}
              available in this history range.
            </p>
          )}

          {/* End of grouped history */}

          {remainingCount === 0 &&
            groups.length >
              HABIT_HISTORY_GROUP_PAGE_SIZE && (
              <p className="border-t border-primary/10 pt-4 text-center text-xs text-muted">
                All matching habit groups
                are displayed.
              </p>
            )}
        </div>
      )}

      {/* History interpretation guidance */}

      <div className="space-y-3 border-t border-primary/10 pt-4">
        <div className="flex items-start gap-2">
          <CalendarDays
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
          />

          <p className="text-xs leading-relaxed text-muted">
            Historical counts reflect recorded
            check-ins within the selected date
            range and filters, not habit
            completion rates or streaks.
          </p>
        </div>

        <div className="flex items-start gap-2">
          <FileText
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
          />

          <p className="text-xs leading-relaxed text-muted">
            Habit groups use the latest saved
            habit information. Individual
            check-ins preserve their original
            historical configurations.
          </p>
        </div>
      </div>
    </section>
  );
}