"use client";

import { useMemo, useState } from "react";

import {
  Search,
  SlidersHorizontal,
  RotateCcw,
  SearchX,
} from "lucide-react";

import type { Habit } from "@/types/habits";

import type {
  HabitLifecycleAction,
} from "../utils/lifecycle";

import HabitsOverview from "./HabitsOverview";
import HabitsEmptyState from "./HabitsEmptyState";
import HabitManagementCard from "./HabitManagementCard";

/* =========================================================
   Types
========================================================= */

type StatusFilter = "all" | Habit["status"];

type TrackingFilter =
  | "all"
  | Habit["tracking"]["type"];

type SortOption =
  | "newest"
  | "oldest"
  | "name-asc"
  | "name-desc"
  | "updated";

interface HabitsManageProps {
  habits: Habit[];
  onCreate?: () => void;
  onEdit?: (habit: Habit) => void;
  onDuplicate?: (habit: Habit) => void;
  onLifecycle?: (
    habit: Habit,
    action: HabitLifecycleAction
  ) => void;
}

/* =========================================================
   Filter configuration
========================================================= */

const categoryLabels: Record<
  Habit["category"],
  string
> = {
  "physical-wellness": "Physical wellness",
  "mental-wellness": "Mental wellness",
  "personal-growth": "Personal growth",
  "professional-growth": "Professional growth",
  productivity: "Productivity",
  relationships: "Relationships",
  nutrition: "Nutrition",
  sleep: "Sleep",
  household: "Household",
  financial: "Financial",
  custom: "Custom",
};

const statusOptions: {
  value: StatusFilter;
  label: string;
}[] = [
  { value: "all", label: "All habits" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "archived", label: "Archived" },
];

const trackingOptions: {
  value: TrackingFilter;
  label: string;
}[] = [
  { value: "all", label: "All tracking types" },
  { value: "boolean", label: "Completion" },
  { value: "quantity", label: "Quantity" },
  { value: "duration", label: "Duration" },
  { value: "limit", label: "Limit" },
];

const sortOptions: {
  value: SortOption;
  label: string;
}[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "name-asc", label: "Name: A–Z" },
  { value: "name-desc", label: "Name: Z–A" },
  { value: "updated", label: "Recently updated" },
];

/* =========================================================
   Helpers
========================================================= */

function getCategoryLabel(habit: Habit): string {
  return habit.category === "custom"
    ? habit.customCategory || "Custom"
    : categoryLabels[habit.category];
}

function getCategoryKey(habit: Habit): string {
  if (habit.category === "custom") {
    return `custom:${habit.customCategory ?? ""}`;
  }

  return habit.category;
}

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .trim();
}

function compareHabitNames(
  first: Habit,
  second: Habit
): number {
  return (
    first.name.localeCompare(second.name, undefined, {
      sensitivity: "base",
    }) ||
    first.id.localeCompare(second.id)
  );
}

function sortHabits(
  habits: Habit[],
  sort: SortOption
): Habit[] {
  return [...habits].sort((first, second) => {
    switch (sort) {
      case "newest":
        return (
          second.createdAt.localeCompare(
            first.createdAt
          ) ||
          compareHabitNames(first, second)
        );

      case "oldest":
        return (
          first.createdAt.localeCompare(
            second.createdAt
          ) ||
          compareHabitNames(first, second)
        );

      case "name-asc":
        return compareHabitNames(first, second);

      case "name-desc":
        return compareHabitNames(second, first);

      case "updated":
        return (
          second.updatedAt.localeCompare(
            first.updatedAt
          ) ||
          compareHabitNames(first, second)
        );
    }
  });
}

/* =========================================================
   Management workspace
========================================================= */

export default function HabitsManage({
  habits,
  onCreate,
  onEdit,
  onDuplicate,
  onLifecycle,
}: HabitsManageProps) {
  const [search, setSearch] = useState("");

  const [status, setStatus] =
    useState<StatusFilter>("all");

  const [category, setCategory] =
    useState("all");

  const [tracking, setTracking] =
    useState<TrackingFilter>("all");

  const [sort, setSort] =
    useState<SortOption>("newest");

  const [showFilters, setShowFilters] =
    useState(false);

  /* -------------------------------------------------------
     Available categories
  ------------------------------------------------------- */

  const categoryOptions = useMemo(() => {
    const categories = new Map<string, string>();

    for (const habit of habits) {
      categories.set(
        getCategoryKey(habit),
        getCategoryLabel(habit)
      );
    }

    return Array.from(
      categories,
      ([value, label]) => ({
        value,
        label,
      })
    ).sort((first, second) =>
      first.label.localeCompare(second.label)
    );
  }, [habits]);

  /* -------------------------------------------------------
     Status counts
  ------------------------------------------------------- */

  const statusCounts = useMemo(
    () => ({
      all: habits.length,

      active: habits.filter(
        (habit) => habit.status === "active"
      ).length,

      paused: habits.filter(
        (habit) => habit.status === "paused"
      ).length,

      archived: habits.filter(
        (habit) => habit.status === "archived"
      ).length,
    }),
    [habits]
  );

  /* -------------------------------------------------------
     Filter and sort collection
  ------------------------------------------------------- */

  const filteredHabits = useMemo(() => {
    const query = normalizeSearch(search);

    const terms = query
      .split(/\s+/)
      .filter(Boolean);

    const matchingHabits = habits.filter(
      (habit) => {
        if (
          status !== "all" &&
          habit.status !== status
        ) {
          return false;
        }

        if (
          category !== "all" &&
          getCategoryKey(habit) !== category
        ) {
          return false;
        }

        if (
          tracking !== "all" &&
          habit.tracking.type !== tracking
        ) {
          return false;
        }

        if (terms.length > 0) {
          const searchableText = normalizeSearch(
            [
              habit.name,
              habit.description,
              getCategoryLabel(habit),
              habit.tracking.type,
              habit.status,
            ].join(" ")
          );

          if (
            !terms.every((term) =>
              searchableText.includes(term)
            )
          ) {
            return false;
          }
        }

        return true;
      }
    );

    return sortHabits(matchingHabits, sort);
  }, [
    habits,
    search,
    status,
    category,
    tracking,
    sort,
  ]);

  /* -------------------------------------------------------
     Filter state
  ------------------------------------------------------- */

  const activeFilterCount = [
    status !== "all",
    category !== "all",
    tracking !== "all",
  ].filter(Boolean).length;

  const advancedFilterCount = [
    category !== "all",
    tracking !== "all",
  ].filter(Boolean).length;

  const hasFilters =
    search.trim() !== "" ||
    activeFilterCount > 0 ||
    sort !== "newest";

  function resetFilters() {
    setSearch("");
    setStatus("all");
    setCategory("all");
    setTracking("all");
    setSort("newest");
  }

  /* =======================================================
     Render
  ======================================================= */

  return (
    <section className="space-y-6">
      {/* Collection overview */}

      <HabitsOverview habits={habits} />

      {/* Section heading */}

      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">
            My habits
          </h2>

          <p className="mt-1 text-sm text-muted">
            Build and manage your personal routines.
          </p>
        </div>

        <span className="shrink-0 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary">
          {habits.length}{" "}
          {habits.length === 1 ? "habit" : "habits"}
        </span>
      </div>

      {habits.length === 0 ? (
        <HabitsEmptyState
          title="Make room for better habits"
          description="Your personal habit collection will live here. Create routines that support the person you want to become."
          onCreate={onCreate}
        />
      ) : (
        <>
          {/* Search and filtering toolbar */}

          <div className="space-y-4 rounded-2xl border border-primary/10 bg-primary/2.5 p-4 sm:p-5">
            {/* Status filters */}

            <div
              role="group"
              aria-label="Filter habits by status"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {statusOptions.map((option) => {
                const selected =
                  status === option.value;

                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() =>
                      setStatus(option.value)
                    }
                    className={`flex min-h-10 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors sm:text-sm ${
                      selected
                        ? "border-primary/20 bg-primary/15 text-primary"
                        : "border-current/10 text-muted hover:bg-current/5"
                    }`}
                  >
                    {option.label}

                    <span
                      className={`rounded-md px-1.5 py-0.5 text-xs tabular-nums ${
                        selected
                          ? "bg-primary/15"
                          : "bg-current/5"
                      }`}
                    >
                      {statusCounts[option.value]}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Search and sorting */}

            <div className="flex flex-col gap-3 lg:flex-row">
              <div className="relative min-w-0 flex-1">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                />

                <input
                  type="search"
                  aria-label="Search habits"
                  placeholder="Search your habits..."
                  value={search}
                  onChange={(event) =>
                    setSearch(event.target.value)
                  }
                  className="input-field min-h-11 w-full pl-10"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Sort habits"
                  value={sort}
                  onChange={(event) =>
                    setSort(
                      event.target.value as SortOption
                    )
                  }
                  className="input-field min-h-11 min-w-0 flex-1 lg:w-44"
                >
                  {sortOptions.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  aria-expanded={showFilters}
                  aria-controls="habit-advanced-filters"
                  onClick={() =>
                    setShowFilters(
                      (previous) => !previous
                    )
                  }
                  className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors ${
                    showFilters ||
                    advancedFilterCount > 0
                      ? "border-primary/20 bg-primary/10 text-primary"
                      : "border-current/10 hover:bg-current/5"
                  }`}
                >
                  <SlidersHorizontal className="h-4 w-4" />

                  Filters

                  {advancedFilterCount > 0 && (
                    <span className="rounded-md bg-primary/15 px-1.5 py-0.5 text-xs tabular-nums">
                      {advancedFilterCount}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Advanced filters */}

            {showFilters && (
              <div
                id="habit-advanced-filters"
                className="grid gap-4 border-t border-current/10 pt-4 sm:grid-cols-2"
              >
                <div className="min-w-0 space-y-2">
                  <label
                    htmlFor="habit-category-filter"
                    className="field-label"
                  >
                    Category
                  </label>

                  <select
                    id="habit-category-filter"
                    value={category}
                    onChange={(event) =>
                      setCategory(event.target.value)
                    }
                    className="input-field w-full"
                  >
                    <option value="all">
                      All categories
                    </option>

                    {categoryOptions.map(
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

                <div className="min-w-0 space-y-2">
                  <label
                    htmlFor="habit-tracking-filter"
                    className="field-label"
                  >
                    Tracking type
                  </label>

                  <select
                    id="habit-tracking-filter"
                    value={tracking}
                    onChange={(event) =>
                      setTracking(
                        event.target
                          .value as TrackingFilter
                      )
                    }
                    className="input-field w-full"
                  >
                    {trackingOptions.map(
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
            )}

            {/* Results count and reset */}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-current/10 pt-3">
              <p
                aria-live="polite"
                className="text-xs text-muted sm:text-sm"
              >
                Showing{" "}
                <span className="font-semibold text-primary">
                  {filteredHabits.length}
                </span>{" "}
                of {habits.length}{" "}
                {habits.length === 1
                  ? "habit"
                  : "habits"}
              </p>

              {hasFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
                >
                  <RotateCcw className="h-3.5 w-3.5" />

                  Reset filters
                </button>
              )}
            </div>
          </div>

          {/* Filtered collection */}

          {filteredHabits.length === 0 ? (
            <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-primary/20 bg-primary/2.5 p-6 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <SearchX className="h-7 w-7" />
              </div>

              <h3 className="mt-4 text-lg font-semibold">
                No matching habits
              </h3>

              <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
                No habits match your current search
                and filters. Try adjusting your
                selections.
              </p>

              <button
                type="button"
                onClick={resetFilters}
                className="mt-5 inline-flex items-center gap-2 rounded-xl border border-primary/20 bg-primary/10 px-4 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary/15"
              >
                <RotateCcw className="h-4 w-4" />

                Clear filters
              </button>
            </div>
          ) : (
            <div className="grid items-stretch gap-4 lg:grid-cols-2 2xl:grid-cols-3">
              {filteredHabits.map((habit) => (
                <HabitManagementCard
                onDuplicate={onDuplicate}
                  key={habit.id}
                  habit={habit}
                  onEdit={onEdit}
                  onPause={
                    onLifecycle
                      ? (habit) => onLifecycle(habit, "pause")
                      : undefined
                  }
                  onResume={
                    onLifecycle
                      ? (habit) => onLifecycle(habit, "resume")
                      : undefined
                  }
                  onArchive={
                    onLifecycle
                      ? (habit) => onLifecycle(habit, "archive")
                      : undefined
                  }
                  onRestore={
                    onLifecycle
                      ? (habit) => onLifecycle(habit, "restore")
                      : undefined
                  }
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}