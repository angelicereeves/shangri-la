"use client";

import { useId, useState } from "react";

import {
  Search,
  X,
  SlidersHorizontal,
  ChevronDown,
  ChevronRight,
  RotateCcw,
} from "lucide-react";

import {
  HABIT_CATEGORY_OPTIONS,
} from "@/config/habits";

import {
  HABIT_HISTORY_RESULT_OPTIONS,
} from "../utils/historyStatus";

import {
  createDefaultHabitHistoryAdvancedFilters,
  countActiveHabitHistoryAdvancedFilters,
  hasActiveHabitHistoryAdvancedFilters,
  type HabitHistoryAdvancedFilters as AdvancedFilters,
  type HabitHistoryCustomCategoryOption,
} from "../utils/historyFilters";

/* =========================================================
   Types
========================================================= */

interface HabitHistoryAdvancedFiltersProps {
  filters: AdvancedFilters;

  customCategories:
    readonly HabitHistoryCustomCategoryOption[];

  totalAvailableRecords: number;
  matchingRecords: number;

  locale?: string;
  disabled?: boolean;
  loading?: boolean;
  resultsAvailable?: boolean;

  onChange: (filters: AdvancedFilters) => void;
}

interface FilterOption<T extends string> {
  value: T;
  label: string;
}

interface FilterSelectProps<T extends string> {
  label: string;
  value: T;
  options: readonly FilterOption<T>[];
  disabled?: boolean;
  onChange: (value: T) => void;
}

/* =========================================================
   Filter options
========================================================= */

const CATEGORY_OPTIONS: readonly FilterOption<
  AdvancedFilters["category"]
>[] = [
  {
    value: "all",
    label: "All categories",
  },
  ...HABIT_CATEGORY_OPTIONS,
];

const STATUS_OPTIONS: readonly FilterOption<
  AdvancedFilters["status"]
>[] = [
  {
    value: "all",
    label: "All statuses",
  },
  {
    value: "active",
    label: "Active",
  },
  {
    value: "paused",
    label: "Paused",
  },
  {
    value: "archived",
    label: "Archived",
  },
];

const TRACKING_OPTIONS: readonly FilterOption<
  AdvancedFilters["trackingType"]
>[] = [
  {
    value: "all",
    label: "All tracking types",
  },
  {
    value: "boolean",
    label: "Yes / No",
  },
  {
    value: "quantity",
    label: "Quantity",
  },
  {
    value: "duration",
    label: "Duration",
  },
  {
    value: "limit",
    label: "Limit",
  },
];

const RECURRENCE_OPTIONS: readonly FilterOption<
  AdvancedFilters["recurrence"]
>[] = [
  {
    value: "all",
    label: "All recurrence types",
  },
  {
    value: "daily",
    label: "Daily",
  },
  {
    value: "selected-days",
    label: "Selected days",
  },
  {
    value: "weekly-frequency",
    label: "Weekly frequency",
  },
  {
    value: "weekly-total",
    label: "Weekly total",
  },
];

const RESULT_OPTIONS: readonly FilterOption<
  AdvancedFilters["result"]
>[] = [
  {
    value: "all",
    label: "All results",
  },
  ...HABIT_HISTORY_RESULT_OPTIONS,
];

const NOTES_OPTIONS: readonly FilterOption<
  AdvancedFilters["notes"]
>[] = [
  {
    value: "all",
    label: "All check-ins",
  },
  {
    value: "with-notes",
    label: "With notes",
  },
  {
    value: "without-notes",
    label: "Without notes",
  },
];

const SORT_OPTIONS: readonly FilterOption<
  AdvancedFilters["sortOrder"]
>[] = [
  {
    value: "newest-first",
    label: "Newest first",
  },
  {
    value: "oldest-first",
    label: "Oldest first",
  },
];

/* =========================================================
   Shared filter select
========================================================= */

function FilterSelect<T extends string>({
  label,
  value,
  options,
  disabled = false,
  onChange,
}: FilterSelectProps<T>) {
  const id = useId();

  return (
    <div className="min-w-0 space-y-2">
      <label
        htmlFor={id}
        className="block text-xs font-medium"
      >
        {label}
      </label>

      <div className="relative">
        <select
          id={id}
          value={value}
          disabled={disabled}
          onChange={(event) => {
            const selected = options.find(
              (option) =>
                option.value === event.target.value
            );

            if (selected) {
              onChange(selected.value);
            }
          }}
          className="w-full appearance-none rounded-xl border border-primary/15 bg-background px-3 py-2.5 pr-9 text-sm text-foreground outline-none transition-colors focus:border-primary/50 focus:ring-2 focus:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {options.map((option) => (
            <option
              key={option.value}
              value={option.value}
            >
              {option.label}
            </option>
          ))}
        </select>

        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
        />
      </div>
    </div>
  );
}

/* =========================================================
   Advanced history filters
========================================================= */

export default function HabitHistoryAdvancedFilters({
  filters,
  customCategories,
  totalAvailableRecords,
  matchingRecords,
  locale = "en-US",
  disabled = false,
  loading = false,
  resultsAvailable = true,
  onChange,
}: HabitHistoryAdvancedFiltersProps) {
  const [expanded, setExpanded] =
    useState(false);

  const searchId = useId();
  const panelId = useId();

  const activeFilterCount =
    countActiveHabitHistoryAdvancedFilters(
      filters
    );

  const hasActiveFilters =
    hasActiveHabitHistoryAdvancedFilters(
      filters
    );

  const numberFormatter =
    new Intl.NumberFormat(locale);

  /* =======================================================
     Custom category options
  ======================================================= */

  const customCategoryOptions:
    FilterOption<string>[] = [
      {
        value: "",
        label: "All custom categories",
      },
      ...customCategories,
    ];

  /*
   * Preserve a selected custom category even when
   * the current date range contains no matching
   * records for that category.
   */

  if (
    filters.customCategory &&
    !customCategoryOptions.some(
      (option) =>
        option.value === filters.customCategory
    )
  ) {
    customCategoryOptions.push({
      value: filters.customCategory,
      label: `${filters.customCategory} (not in range)`,
    });
  }

  /* =======================================================
     Filter handlers
  ======================================================= */

  function updateFilter<
    K extends keyof AdvancedFilters
  >(
    key: K,
    value: AdvancedFilters[K]
  ) {
    if (disabled) {
      return;
    }

    onChange({
      ...filters,
      [key]: value,
    });
  }

  function handleCategoryChange(
    category: AdvancedFilters["category"]
  ) {
    if (disabled) {
      return;
    }

    onChange({
      ...filters,
      category,
      customCategory: null,
    });
  }

  function handleReset() {
    if (disabled) {
      return;
    }

    onChange(
      createDefaultHabitHistoryAdvancedFilters()
    );
  }

  /* =======================================================
     Render
  ======================================================= */

  return (
    <div className="space-y-4">
      {/* Search */}

      <div className="space-y-2">
        <label
          htmlFor={searchId}
          className="block text-xs font-medium"
        >
          Search history
        </label>

        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
          />

          <input
            id={searchId}
            type="search"
            value={filters.search}
            disabled={disabled}
            maxLength={200}
            autoComplete="off"
            placeholder="Search habits or notes..."
            onChange={(event) =>
              updateFilter(
                "search",
                event.target.value
              )
            }
            className="w-full rounded-xl border border-primary/15 bg-background py-3 pl-10 pr-11 text-sm text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary/50 focus:ring-2 focus:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50 [&::-webkit-search-cancel-button]:appearance-none"
          />

          {filters.search.length > 0 && (
            <button
              type="button"
              disabled={disabled}
              aria-label="Clear history search"
              onClick={() =>
                updateFilter("search", "")
              }
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition-colors hover:bg-primary/10 hover:text-primary disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <p className="text-xs leading-relaxed text-muted">
          Search original habit names, current habit
          names and recorded notes.
        </p>
      </div>

      {/* Advanced filter container */}

      <div
        className={`overflow-hidden rounded-2xl border transition-colors ${
          activeFilterCount > 0
            ? "border-primary/25 bg-primary/2.5"
            : "border-primary/10 bg-current/2.5"
        }`}
      >
        {/* Advanced filter heading */}

        <button
          type="button"
          disabled={disabled}
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() =>
            setExpanded(
              (previous) => !previous
            )
          }
          className="flex w-full items-center gap-3 p-3.5 text-left transition-colors hover:bg-primary/5 disabled:opacity-50 sm:p-4"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <SlidersHorizontal
              aria-hidden="true"
              className="h-4 w-4"
            />
          </div>

          <div className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">
              Advanced filters
            </span>

            <span className="mt-0.5 block text-xs text-muted">
              Refine and organize your history
            </span>
          </div>

          {activeFilterCount > 0 && (
            <span className="shrink-0 rounded-full bg-primary/15 px-2.5 py-1 text-xs font-semibold text-primary">
              {activeFilterCount} active
            </span>
          )}

          {expanded ? (
            <ChevronDown
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-primary"
            />
          ) : (
            <ChevronRight
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-muted"
            />
          )}
        </button>

        {/* Advanced filter controls */}

        <div
          id={panelId}
          hidden={!expanded}
        >
          {expanded && (
            <div className="space-y-5 border-t border-primary/10 p-4 sm:p-5">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <FilterSelect
                  label="Historical category"
                  value={filters.category}
                  options={CATEGORY_OPTIONS}
                  disabled={disabled}
                  onChange={handleCategoryChange}
                />

                {filters.category === "custom" && (
                  <FilterSelect
                    label="Custom category"
                    value={
                      filters.customCategory ?? ""
                    }
                    options={customCategoryOptions}
                    disabled={disabled}
                    onChange={(value) =>
                      updateFilter(
                        "customCategory",
                        value || null
                      )
                    }
                  />
                )}

                <FilterSelect
                  label="Habit status"
                  value={filters.status}
                  options={STATUS_OPTIONS}
                  disabled={disabled}
                  onChange={(value) =>
                    updateFilter("status", value)
                  }
                />

                <FilterSelect
                  label="Tracking type"
                  value={filters.trackingType}
                  options={TRACKING_OPTIONS}
                  disabled={disabled}
                  onChange={(value) =>
                    updateFilter(
                      "trackingType",
                      value
                    )
                  }
                />

                <FilterSelect
                  label="Recurrence"
                  value={filters.recurrence}
                  options={RECURRENCE_OPTIONS}
                  disabled={disabled}
                  onChange={(value) =>
                    updateFilter(
                      "recurrence",
                      value
                    )
                  }
                />

                <FilterSelect
                  label="Check-in result"
                  value={filters.result}
                  options={RESULT_OPTIONS}
                  disabled={disabled}
                  onChange={(value) =>
                    updateFilter("result", value)
                  }
                />

                <FilterSelect
                  label="Notes"
                  value={filters.notes}
                  options={NOTES_OPTIONS}
                  disabled={disabled}
                  onChange={(value) =>
                    updateFilter("notes", value)
                  }
                />

                <FilterSelect
                  label="Sort order"
                  value={filters.sortOrder}
                  options={SORT_OPTIONS}
                  disabled={disabled}
                  onChange={(value) =>
                    updateFilter(
                      "sortOrder",
                      value
                    )
                  }
                />
              </div>

              {/* Historical filtering explanation */}

              <div className="rounded-xl border border-primary/10 bg-primary/2.5 p-3">
                <p className="text-xs leading-relaxed text-muted">
                  Category, tracking type, recurrence
                  and check-in results use the original
                  habit configuration recorded at the
                  time of each check-in. Habit status
                  uses the latest saved configuration.
                </p>
              </div>

              {/* Reset advanced filters */}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-primary/10 pt-4">
                <p className="text-xs text-muted">
                  Filters can be combined to narrow
                  your results.
                </p>

                <button
                  type="button"
                  disabled={
                    disabled ||
                    !hasActiveFilters
                  }
                  onClick={handleReset}
                  className="inline-flex items-center gap-2 rounded-lg border border-primary/15 px-3 py-2 text-xs font-medium text-primary transition-colors hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5" />

                  Clear search and filters
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Filter result summary */}

      {resultsAvailable &&
        !loading &&
        hasActiveFilters && (
          <div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/15 bg-primary/5 px-4 py-3"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium">
                {numberFormatter.format(
                  matchingRecords
                )}{" "}
                of{" "}
                {numberFormatter.format(
                  totalAvailableRecords
                )}{" "}
                matching check-ins
              </p>

              <p className="mt-0.5 text-xs text-muted">
                Within your selected date range
                and habit selection.
              </p>
            </div>

            <button
              type="button"
              disabled={disabled}
              onClick={handleReset}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" />

              Clear filters
            </button>
          </div>
        )}
    </div>
  );
}