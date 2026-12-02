"use client";

import {
  Search,
  SlidersHorizontal,
  ArrowDownUp,
  RotateCcw,
  X,
} from "lucide-react";

import {
  ACTIVITY_CATEGORY_OPTIONS,
} from "@/features/schedule/utils/activityAppearance";

import type {
  ScheduleHistoryFilter,
  ScheduleHistorySort,
} from "@/features/schedule/hooks/useScheduleHistory";

import type {
  ScheduleCategoryId,
} from "@/types/schedule";

/* =========================================================
   Component types
========================================================= */

export type HistoryCategoryFilter =
  ScheduleCategoryId | "all";

interface Props {
  search: string;

  filter: ScheduleHistoryFilter;

  category: HistoryCategoryFilter;

  sort: ScheduleHistorySort;

  matchingCount: number;

  totalCount: number;

  disabled?: boolean;

  onSearchChange: (value: string) => void;

  onFilterChange: (
    value: ScheduleHistoryFilter
  ) => void;

  onCategoryChange: (
    value: HistoryCategoryFilter
  ) => void;

  onSortChange: (
    value: ScheduleHistorySort
  ) => void;

  onReset: () => void;
}

/* =========================================================
   Filter options
========================================================= */

const FILTER_OPTIONS: readonly {
  value: ScheduleHistoryFilter;
  label: string;
}[] = [
  {
    value: "all",
    label: "All records",
  },
  {
    value: "finalized",
    label: "Finalized",
  },
  {
    value: "unfinished",
    label: "Unfinished",
  },
  {
    value: "with-progress",
    label: "With recorded progress",
  },
  {
    value: "without-progress",
    label: "Without recorded progress",
  },
];

/* =========================================================
   Sorting options
========================================================= */

const SORT_OPTIONS: readonly {
  value: ScheduleHistorySort;
  label: string;
}[] = [
  {
    value: "newest",
    label: "Newest first",
  },
  {
    value: "oldest",
    label: "Oldest first",
  },
  {
    value: "completion-high",
    label: "Highest completion",
  },
  {
    value: "completion-low",
    label: "Lowest completion",
  },
  {
    value: "actual-duration",
    label: "Most time logged",
  },
];

/* =========================================================
   History toolbar
========================================================= */

export default function HistoryToolbar({
  search,
  filter,
  category,
  sort,
  matchingCount,
  totalCount,
  disabled = false,
  onSearchChange,
  onFilterChange,
  onCategoryChange,
  onSortChange,
  onReset,
}: Props) {
  const hasActiveFilters =
    search.trim().length > 0 ||
    filter !== "all" ||
    category !== "all";

  const hasCustomSort =
    sort !== "newest";

  const canReset =
    hasActiveFilters || hasCustomSort;

  const activeFilterCount =
    Number(search.trim().length > 0) +
    Number(filter !== "all") +
    Number(category !== "all");

  return (
    <section
      aria-labelledby="history-toolbar-heading"
      className="min-w-0 space-y-5 rounded-2xl border border-border bg-surface p-4 sm:p-5"
    >
      {/* ===============================================
          Toolbar heading
      =============================================== */}

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <SlidersHorizontal
              size={20}
              aria-hidden="true"
            />
          </div>

          <div className="space-y-1">
            <h3
              id="history-toolbar-heading"
              className="font-semibold text-foreground"
            >
              Explore your records
            </h3>

            <p className="text-xs leading-relaxed text-muted">
              Search, filter and organize your
              saved daily schedules.
            </p>
          </div>
        </div>

        {activeFilterCount > 0 && (
          <span className="rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
            {activeFilterCount} active{" "}
            {activeFilterCount === 1
              ? "filter"
              : "filters"}
          </span>
        )}
      </header>

      {/* ===============================================
          Search field
      =============================================== */}

      <div className="space-y-2">
        <label
          htmlFor="history-search"
          className="field-label"
        >
          Search records
        </label>

        <div className="relative">
          <Search
            size={18}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />

          <input
            id="history-search"
            type="search"
            value={search}
            disabled={disabled}
            onChange={(event) =>
              onSearchChange(
                event.target.value
              )
            }
            placeholder="Search routines, activities or notes..."
            className="input-field w-full pl-10 pr-11 [&::-webkit-search-cancel-button]:hidden"
          />

          {search.length > 0 && (
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onSearchChange("")
              }
              aria-label="Clear history search"
              className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-secondary hover:text-foreground disabled:opacity-50"
            >
              <X
                size={17}
                aria-hidden="true"
              />
            </button>
          )}
        </div>

        <p className="text-xs text-muted">
          Searches dates, routine names,
          activity details and recorded notes.
        </p>
      </div>

      {/* ===============================================
          Filter controls
      =============================================== */}

      <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {/* Record status */}

        <div className="min-w-0 space-y-2">
          <label
            htmlFor="history-status"
            className="field-label"
          >
            Record status
          </label>

          <select
            id="history-status"
            value={filter}
            disabled={disabled}
            onChange={(event) =>
              onFilterChange(
                event.target.value as ScheduleHistoryFilter
              )
            }
            className="input-field w-full"
          >
            {FILTER_OPTIONS.map(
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

        {/* Activity category */}

        <div className="min-w-0 space-y-2">
          <label
            htmlFor="history-category"
            className="field-label"
          >
            Activity category
          </label>

          <select
            id="history-category"
            value={category}
            disabled={disabled}
            onChange={(event) =>
              onCategoryChange(
                event.target.value as HistoryCategoryFilter
              )
            }
            className="input-field w-full"
          >
            <option value="all">
              All categories
            </option>

            {ACTIVITY_CATEGORY_OPTIONS.map(
              (option) => (
                <option
                  key={option.id}
                  value={option.id}
                >
                  {option.label}
                </option>
              )
            )}
          </select>
        </div>

        {/* Sorting */}

        <div className="min-w-0 space-y-2 sm:col-span-2 xl:col-span-1">
          <label
            htmlFor="history-sort"
            className="field-label inline-flex items-center gap-2"
          >
            <ArrowDownUp
              size={14}
              aria-hidden="true"
            />

            Sort records
          </label>

          <select
            id="history-sort"
            value={sort}
            disabled={disabled}
            onChange={(event) =>
              onSortChange(
                event.target.value as ScheduleHistorySort
              )
            }
            className="input-field w-full"
          >
            {SORT_OPTIONS.map(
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
      </div>

      {/* ===============================================
          Results and reset
      =============================================== */}

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <div className="space-y-1">
          <p
            role="status"
            aria-live="polite"
            className="text-sm font-medium text-foreground"
          >
            Showing {matchingCount} of{" "}
            {totalCount}{" "}
            {totalCount === 1
              ? "record"
              : "records"}
          </p>

          <p className="text-xs leading-relaxed text-muted">
            Filters apply only to the record
            library, not the monthly overview
            or calendar.
          </p>
        </div>

        <button
          type="button"
          disabled={disabled || !canReset}
          onClick={onReset}
          className="button-secondary inline-flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RotateCcw
            size={15}
            aria-hidden="true"
          />

          Reset filters
        </button>
      </footer>
    </section>
  );
}