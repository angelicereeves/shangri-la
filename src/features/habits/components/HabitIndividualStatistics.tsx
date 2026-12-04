"use client";

import {
  useId,
  useMemo,
  useState,
} from "react";

import {
  Search,
  SlidersHorizontal,
  ListFilter,
  ChevronDown,
  ChevronsDown,
  ChevronsUp,
  RotateCcw,
  ChartNoAxesCombined,
  SearchX,
  Info,
} from "lucide-react";

import type {
  HabitStatisticsItem,
} from "../hooks/useHabitStatistics";

import {
  HABIT_STATISTICS_STATUS_FILTERS,
  HABIT_STATISTICS_SORT_OPTIONS,
  createDefaultIndividualStatisticsFilters,
  filterIndividualHabitStatistics,
  getIndividualHabitStatisticsStatusCounts,
  hasIndividualHabitStatisticsFilters,
  isHabitStatisticsSortOption,
  type IndividualHabitStatisticsFilters,
  type HabitStatisticsStatusFilter,
} from "../utils/individualStatistics";

import HabitIndividualStatisticsCard from "./HabitIndividualStatisticsCard";

import PaginationControls from "@/components/shared/PaginationControls";

import {
  DEFAULT_PAGE_SIZE,
  paginateItems,
  isAllowedPageSize,
} from "@/lib/utils/pagination";

/* =========================================================
   Component properties
========================================================= */

interface HabitIndividualStatisticsProps {
  items: readonly HabitStatisticsItem[];
  locale: string;
}

/* =========================================================
   Individual habit statistics
========================================================= */

export default function HabitIndividualStatistics({
  items,
  locale,
}: HabitIndividualStatisticsProps) {
  const searchId = useId();
  const sortId = useId();

  const [page, setPage] = useState(1);

  const [pageSize, setPageSize] =
    useState<number>(DEFAULT_PAGE_SIZE);

  /* -------------------------------------------------------
     Filter state
  ------------------------------------------------------- */

  const [filters, setFilters] =
    useState<IndividualHabitStatisticsFilters>(
      createDefaultIndividualStatisticsFilters
    );

  /* -------------------------------------------------------
     Expanded cards
  ------------------------------------------------------- */

  const [expandedHabitIds, setExpandedHabitIds] =
    useState<ReadonlySet<string>>(
      () => new Set<string>()
    );

  /* =======================================================
     Derived collection
  ======================================================= */

  const filteredItems = useMemo(
    () =>
      filterIndividualHabitStatistics(
        items,
        filters,
        locale
      ),
    [items, filters, locale]
  );

  const pagination = useMemo(
    () =>
      paginateItems(
        filteredItems,
        page,
        pageSize
      ),
    [filteredItems, page, pageSize]
  );

  const visibleItems = pagination.items;

  const statusCounts = useMemo(
    () =>
      getIndividualHabitStatisticsStatusCounts(
        items
      ),
    [items]
  );

  const numberFormatter = useMemo(
    () => new Intl.NumberFormat(locale),
    [locale]
  );

  const hasFilters =
    hasIndividualHabitStatisticsFilters(filters);

  const visibleExpandedCount =
    visibleItems.filter((item) =>
      expandedHabitIds.has(item.habit.id)
    ).length;

  const allVisibleExpanded =
    visibleItems.length > 0 &&
    visibleExpandedCount === visibleItems.length;

  const hasExpandedCards =
    expandedHabitIds.size > 0;

  const sortingByStreak =
    filters.sort === "current-streak" ||
    filters.sort === "longest-streak";

  /* =======================================================
     Search
  ======================================================= */

  function handleSearchChange(search: string) {
    setPage(1);

    setFilters((previous) => ({
      ...previous,
      search,
    }));
  }

  /* =======================================================
     Lifecycle filtering
  ======================================================= */

  function handleStatusChange(
    status: HabitStatisticsStatusFilter
  ) {
    setPage(1);

    setFilters((previous) => ({
      ...previous,
      status,
    }));
  }

  /* =======================================================
     Sorting
  ======================================================= */

  function handleSortChange(value: string) {
    if (!isHabitStatisticsSortOption(value)) {
      return;
    }

    setPage(1);

    setFilters((previous) => ({
      ...previous,
      sort: value,
    }));
  }

  /* =======================================================
     Reset filters
  ======================================================= */

  function handleResetFilters() {
    setPage(1);

    setFilters(
      createDefaultIndividualStatisticsFilters()
    );
  }

  /* =======================================================
     Toggle individual card
  ======================================================= */

  function handlePageChange(nextPage: number) {
    if (
      !Number.isSafeInteger(nextPage) ||
      nextPage < 1 ||
      nextPage > pagination.totalPages
    ) {
      return;
    }

    setPage(nextPage);
  }

  function handlePageSizeChange(nextPageSize: number) {
    if (!isAllowedPageSize(nextPageSize)) {
      return;
    }

    setPageSize(nextPageSize);
    setPage(1);
  }

  function handleToggleHabit(habitId: string) {
    setExpandedHabitIds((previous) => {
      const next = new Set(previous);

      if (next.has(habitId)) {
        next.delete(habitId);
      } else {
        next.add(habitId);
      }

      return next;
    });
  }

  /* =======================================================
     Expand visible cards
  ======================================================= */

  function handleExpandAll() {
    setExpandedHabitIds((previous) => {
      const next = new Set(previous);

      for (const item of visibleItems) {
        next.add(item.habit.id);
      }

      return next;
    });
  }

  /* =======================================================
     Collapse visible cards
  ======================================================= */

  function handleCollapseAll() {
    setExpandedHabitIds(new Set<string>());
  }

  /* =======================================================
     Render
  ======================================================= */

  return (
    <div className="min-w-0 space-y-5">
      {/* ================================================
          Search and sorting controls
      ================================================ */}

      <div
        className="
          space-y-4 rounded-2xl
          border border-primary/10
          bg-primary/5 p-4
        "
      >
        <div className="flex items-center gap-2">
          <SlidersHorizontal
            aria-hidden="true"
            className="h-4 w-4 text-primary"
          />

          <h3 className="text-sm font-semibold">
            Explore your habits
          </h3>
        </div>

        <div
          className="
            grid min-w-0 grid-cols-1 gap-4
            md:grid-cols-[minmax(0,1fr)_minmax(0,240px)]
          "
        >
          {/* --------------------------------------------
              Name search
          -------------------------------------------- */}

          <div className="min-w-0 space-y-2">
            <label
              htmlFor={searchId}
              className="text-xs font-medium text-muted"
            >
              Search habits
            </label>

            <div className="relative">
              <Search
                aria-hidden="true"
                className="
                  pointer-events-none absolute
                  left-3 top-1/2 h-4 w-4
                  -translate-y-1/2 text-muted
                "
              />

              <input
                id={searchId}
                type="search"
                value={filters.search}
                onChange={(event) =>
                  handleSearchChange(event.target.value)
                }
                placeholder="Search by habit name..."
                className="
                  w-full min-w-0 rounded-xl
                  border border-primary/20
                  bg-primary/5 py-3 pl-10 pr-3
                  text-sm outline-none
                  placeholder:text-muted
                  transition-colors
                  focus:border-primary
                  focus:ring-2 focus:ring-primary/20
                "
              />
            </div>
          </div>

          {/* --------------------------------------------
              Sorting
          -------------------------------------------- */}

          <div className="min-w-0 space-y-2">
            <label
              htmlFor={sortId}
              className="text-xs font-medium text-muted"
            >
              Sort by
            </label>

            <div className="relative">
              <ListFilter
                aria-hidden="true"
                className="
                  pointer-events-none absolute
                  left-3 top-1/2 h-4 w-4
                  -translate-y-1/2 text-muted
                "
              />

              <select
                id={sortId}
                value={filters.sort}
                onChange={(event) =>
                  handleSortChange(event.target.value)
                }
                className="
                  w-full min-w-0 cursor-pointer
                  appearance-none rounded-xl
                  border border-primary/20
                  bg-primary/5 py-3 pl-10 pr-9
                  text-sm outline-none
                  transition-colors
                  focus:border-primary
                  focus:ring-2 focus:ring-primary/20
                "
              >
                {HABIT_STATISTICS_SORT_OPTIONS.map(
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

              <ChevronDown
                aria-hidden="true"
                className="
                  pointer-events-none absolute
                  right-3 top-1/2 h-4 w-4
                  -translate-y-1/2 text-muted
                "
              />
            </div>
          </div>
        </div>

        {/* ==============================================
            Lifecycle status filters
        ============================================== */}

        <div className="space-y-2">
          <p className="text-xs font-medium text-muted">
            Habit status
          </p>

          <div
            role="group"
            aria-label="Filter by current habit status"
            className="flex flex-wrap gap-2"
          >
            {HABIT_STATISTICS_STATUS_FILTERS.map(
              (filter) => {
                const selected =
                  filters.status === filter.value;

                const count =
                  statusCounts[filter.value];

                return (
                  <button
                    key={filter.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() =>
                      handleStatusChange(filter.value)
                    }
                    className={`
                      inline-flex cursor-pointer
                      items-center gap-2 rounded-xl
                      border px-3 py-2
                      text-xs font-medium
                      transition-colors
                      focus-visible:outline-2
                      focus-visible:outline-offset-2
                      focus-visible:outline-primary
                      ${
                        selected
                          ? "border-primary/40 bg-primary/15 text-primary"
                          : "border-primary/15 bg-primary/5 text-muted hover:border-primary/30 hover:text-primary"
                      }
                    `}
                  >
                    <span>{filter.label}</span>

                    <span
                      className={`
                        rounded-full px-1.5 py-0.5
                        text-[10px] tabular-nums
                        ${
                          selected
                            ? "bg-primary/15"
                            : "bg-current/5"
                        }
                      `}
                    >
                      {numberFormatter.format(count)}
                    </span>
                  </button>
                );
              }
            )}
          </div>

          <p className="text-xs leading-relaxed text-muted">
            Status filters reflect each habit&apos;s
            current lifecycle status. Historical
            activity remains included in the report.
          </p>
        </div>

        {/* ==============================================
            Reset controls
        ============================================== */}

        {hasFilters && (
          <div className="border-t border-primary/10 pt-3">
            <button
              type="button"
              onClick={handleResetFilters}
              className="
                inline-flex cursor-pointer
                items-center gap-2 rounded-lg
                px-2 py-1.5 text-xs
                font-medium text-primary
                transition-colors
                hover:bg-primary/10
                focus-visible:outline-2
                focus-visible:outline-primary
              "
            >
              <RotateCcw
                aria-hidden="true"
                className="h-3.5 w-3.5"
              />

              Reset filters
            </button>
          </div>
        )}
      </div>

      {/* ================================================
          Results toolbar
      ================================================ */}

      <div
        className="
          flex flex-col gap-3
          sm:flex-row sm:items-center
          sm:justify-between
        "
      >
        <p
          role="status"
          aria-live="polite"
          className="text-sm text-muted"
        >
          <span className="font-semibold text-primary">
            {numberFormatter.format(filteredItems.length)}
          </span>
          {" "}matching habits out of{" "}
          <span className="font-semibold">
            {numberFormatter.format(items.length)}
          </span>
        </p>

        {filteredItems.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExpandAll}
              disabled={allVisibleExpanded}
              className="
                inline-flex cursor-pointer
                items-center gap-1.5 rounded-lg
                border border-primary/15
                bg-primary/5 px-3 py-2
                text-xs font-medium text-primary
                transition-colors
                hover:bg-primary/10
                disabled:cursor-not-allowed
                disabled:opacity-40
                focus-visible:outline-2
                focus-visible:outline-primary
              "
            >
              <ChevronsDown
                aria-hidden="true"
                className="h-4 w-4"
              />

              Expand page
            </button>

            <button
              type="button"
              onClick={handleCollapseAll}
              disabled={!hasExpandedCards}
              className="
                inline-flex cursor-pointer
                items-center gap-1.5 rounded-lg
                border border-primary/15
                bg-primary/5 px-3 py-2
                text-xs font-medium text-primary
                transition-colors
                hover:bg-primary/10
                disabled:cursor-not-allowed
                disabled:opacity-40
                focus-visible:outline-2
                focus-visible:outline-primary
              "
            >
              <ChevronsUp
                aria-hidden="true"
                className="h-4 w-4"
              />

              Collapse all
            </button>
          </div>
        )}
      </div>

      {/* ================================================
          Streak sorting explanation
      ================================================ */}

      {sortingByStreak && filteredItems.length > 0 && (
        <div
          className="
            flex items-start gap-2 rounded-xl
            border border-primary/15
            bg-primary/5 p-3
          "
        >
          <Info
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
          />

          <p className="text-xs leading-relaxed text-muted">
            Daily streaks are listed first, followed
            by weekly streaks. Each group is sorted
            independently because days and weeks
            represent different reporting units.
          </p>
        </div>
      )}

      {/* ================================================
          Empty collection
      ================================================ */}

      {items.length === 0 && (
        <div
          className="
            flex flex-col items-center
            rounded-2xl border border-dashed
            border-primary/20 px-5 py-10
            text-center
          "
        >
          <div
            className="
              mb-4 flex h-14 w-14 items-center
              justify-center rounded-2xl
              bg-primary/10 text-primary
            "
          >
            <ChartNoAxesCombined
              aria-hidden="true"
              className="h-6 w-6"
            />
          </div>

          <h3 className="font-semibold">
            No habits to display
          </h3>

          <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
            Individual statistics will appear here
            once you have habits in your collection.
          </p>
        </div>
      )}

      {/* ================================================
          No matching results
      ================================================ */}

      {items.length > 0 && filteredItems.length === 0 && (
        <div
          className="
            flex flex-col items-center
            rounded-2xl border border-dashed
            border-primary/20 px-5 py-10
            text-center
          "
        >
          <div
            className="
              mb-4 flex h-14 w-14 items-center
              justify-center rounded-2xl
              bg-primary/10 text-primary
            "
          >
            <SearchX
              aria-hidden="true"
              className="h-6 w-6"
            />
          </div>

          <h3 className="font-semibold">
            No matching habits
          </h3>

          <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
            Try a different search term or change
            your filters to explore more habits.
          </p>

          <button
            type="button"
            onClick={handleResetFilters}
            className="
              mt-5 inline-flex cursor-pointer
              items-center gap-2 rounded-xl
              border border-primary/20
              bg-primary/10 px-4 py-2.5
              text-sm font-medium text-primary
              transition-colors
              hover:bg-primary/20
              focus-visible:outline-2
              focus-visible:outline-primary
            "
          >
            <RotateCcw
              aria-hidden="true"
              className="h-4 w-4"
            />

            Reset filters
          </button>
        </div>
      )}

      {/* ================================================
          Individual statistics cards
      ================================================ */}

      {filteredItems.length > 0 && (
        <div className="min-w-0 space-y-3">
          {visibleItems.map((item) => (
            <HabitIndividualStatisticsCard
              key={item.habit.id}
              item={item}
              locale={locale}
              expanded={expandedHabitIds.has(
                item.habit.id
              )}
              onToggle={() =>
                handleToggleHabit(item.habit.id)
              }
            />
          ))}
        </div>
      )}

      {/* ================================================
          Pagination
      ================================================ */}

      {filteredItems.length > 0 && (
        <PaginationControls
          pagination={pagination}
          locale={locale}
          onPageChange={handlePageChange}
          onPageSizeChange={handlePageSizeChange}
          itemLabel="habits"
          navigationLabel="Individual habit statistics pages"
        />
      )}

      {/* ================================================
          Reporting context
      ================================================ */}

      {items.length > 0 && (
        <p className="text-xs leading-relaxed text-muted">
          All statistics reflect the selected reporting
          period. Expanding, searching, filtering,
          or sorting habits does not change the
          underlying report.
        </p>
      )}
    </div>
  );
}