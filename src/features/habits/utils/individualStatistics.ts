import type {
  HabitStatisticsItem,
} from "../hooks/useHabitStatistics";

/* =========================================================
   Status filters
========================================================= */

export const HABIT_STATISTICS_STATUS_FILTERS = [
  { value: "all", label: "All habits" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "archived", label: "Archived" },
] as const;

export type HabitStatisticsStatusFilter =
  (typeof HABIT_STATISTICS_STATUS_FILTERS)[number]["value"];

/* =========================================================
   Sorting options
========================================================= */

export const HABIT_STATISTICS_SORT_OPTIONS = [
  {
    value: "name",
    label: "Name (A–Z)",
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
    value: "current-streak",
    label: "Current streak",
  },
  {
    value: "longest-streak",
    label: "Longest streak",
  },
  {
    value: "most-check-ins",
    label: "Most check-ins",
  },
  {
    value: "least-check-ins",
    label: "Fewest check-ins",
  },
] as const;

export type HabitStatisticsSortOption =
  (typeof HABIT_STATISTICS_SORT_OPTIONS)[number]["value"];

/* =========================================================
   Filter configuration
========================================================= */

export interface IndividualHabitStatisticsFilters {
  search: string;
  status: HabitStatisticsStatusFilter;
  sort: HabitStatisticsSortOption;
}

export const DEFAULT_INDIVIDUAL_STATISTICS_FILTERS:
  Readonly<IndividualHabitStatisticsFilters> = Object.freeze({
    search: "",
    status: "all",
    sort: "name",
  });

/* =========================================================
   Filter validation
========================================================= */

export function isHabitStatisticsStatusFilter(
  value: unknown
): value is HabitStatisticsStatusFilter {
  return HABIT_STATISTICS_STATUS_FILTERS.some(
    (filter) => filter.value === value
  );
}

export function isHabitStatisticsSortOption(
  value: unknown
): value is HabitStatisticsSortOption {
  return HABIT_STATISTICS_SORT_OPTIONS.some(
    (option) => option.value === value
  );
}

/* =========================================================
   Default filter creation
========================================================= */

export function createDefaultIndividualStatisticsFilters():
  IndividualHabitStatisticsFilters {
  return {
    ...DEFAULT_INDIVIDUAL_STATISTICS_FILTERS,
  };
}

/* =========================================================
   Search normalization
========================================================= */

export function normalizeHabitStatisticsSearch(
  value: string,
  locale: string
): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase(locale)
    .trim()
    .replace(/\s+/g, " ");
}

/* =========================================================
   Search matching
========================================================= */

function matchesSearch(
  item: HabitStatisticsItem,
  normalizedSearch: string,
  locale: string
): boolean {
  if (!normalizedSearch) {
    return true;
  }

  const normalizedName =
    normalizeHabitStatisticsSearch(
      item.habit.name,
      locale
    );

  const searchTerms =
    normalizedSearch.split(" ");

  return searchTerms.every(
    (term) => normalizedName.includes(term)
  );
}

/* =========================================================
   Status matching
========================================================= */

function matchesStatus(
  item: HabitStatisticsItem,
  status: HabitStatisticsStatusFilter
): boolean {
  return (
    status === "all" ||
    item.habit.status === status
  );
}

/* =========================================================
   Nullable numerical comparison

   Missing statistics always appear last,
   regardless of the requested sort direction.
========================================================= */

function compareNullableNumbers(
  first: number | null,
  second: number | null,
  direction: "ascending" | "descending"
): number {
  if (first === null && second === null) {
    return 0;
  }

  if (first === null) {
    return 1;
  }

  if (second === null) {
    return -1;
  }

  return direction === "ascending"
    ? first - second
    : second - first;
}

/* =========================================================
   Name comparison
========================================================= */

function compareHabitNames(
  first: HabitStatisticsItem,
  second: HabitStatisticsItem,
  collator: Intl.Collator
): number {
  const nameComparison = collator.compare(
    first.habit.name,
    second.habit.name
  );

  if (nameComparison !== 0) {
    return nameComparison;
  }

  if (first.habit.id === second.habit.id) {
    return 0;
  }

  return first.habit.id < second.habit.id
    ? -1
    : 1;
}

/* =========================================================
   Streak comparison

   Daily and weekly streaks are kept in separate
   groups rather than comparing incompatible units.
========================================================= */

function compareStreaks(
  first: HabitStatisticsItem,
  second: HabitStatisticsItem,
  property: "current" | "longest"
): number {
  const firstStreak =
    first.statistics.streaks;

  const secondStreak =
    second.statistics.streaks;

  if (firstStreak.unit !== secondStreak.unit) {
    return firstStreak.unit === "days"
      ? -1
      : 1;
  }

  return (
    secondStreak[property] -
    firstStreak[property]
  );
}

/* =========================================================
   Statistics comparison
========================================================= */

function compareStatisticsItems(
  first: HabitStatisticsItem,
  second: HabitStatisticsItem,
  sort: HabitStatisticsSortOption,
  collator: Intl.Collator
): number {
  let comparison = 0;

  switch (sort) {
    case "name":
      break;

    case "completion-high":
      comparison = compareNullableNumbers(
        first.statistics.completionRate,
        second.statistics.completionRate,
        "descending"
      );
      break;

    case "completion-low":
      comparison = compareNullableNumbers(
        first.statistics.completionRate,
        second.statistics.completionRate,
        "ascending"
      );
      break;

    case "current-streak":
      comparison = compareStreaks(
        first,
        second,
        "current"
      );
      break;

    case "longest-streak":
      comparison = compareStreaks(
        first,
        second,
        "longest"
      );
      break;

    case "most-check-ins":
      comparison =
        second.statistics.totalRecords -
        first.statistics.totalRecords;
      break;

    case "least-check-ins":
      comparison =
        first.statistics.totalRecords -
        second.statistics.totalRecords;
      break;
  }

  if (comparison !== 0) {
    return comparison;
  }

  return compareHabitNames(
    first,
    second,
    collator
  );
}

/* =========================================================
   Filter and sort individual statistics
========================================================= */

export function filterIndividualHabitStatistics(
  items: readonly HabitStatisticsItem[],
  filters: IndividualHabitStatisticsFilters,
  locale: string
): HabitStatisticsItem[] {
  if (!isHabitStatisticsStatusFilter(filters.status)) {
    throw new Error(
      "Invalid individual habit statistics status filter."
    );
  }

  if (!isHabitStatisticsSortOption(filters.sort)) {
    throw new Error(
      "Invalid individual habit statistics sort option."
    );
  }

  const normalizedSearch =
    normalizeHabitStatisticsSearch(
      filters.search,
      locale
    );

  const collator = new Intl.Collator(locale, {
    sensitivity: "base",
    numeric: true,
  });

  return items
    .filter(
      (item) =>
        matchesStatus(item, filters.status) &&
        matchesSearch(
          item,
          normalizedSearch,
          locale
        )
    )
    .sort(
      (first, second) =>
        compareStatisticsItems(
          first,
          second,
          filters.sort,
          collator
        )
    );
}

/* =========================================================
   Status counts
========================================================= */

export interface IndividualHabitStatisticsStatusCounts {
  all: number;
  active: number;
  paused: number;
  archived: number;
}

export function getIndividualHabitStatisticsStatusCounts(
  items: readonly HabitStatisticsItem[]
): IndividualHabitStatisticsStatusCounts {
  const counts: IndividualHabitStatisticsStatusCounts = {
    all: items.length,
    active: 0,
    paused: 0,
    archived: 0,
  };

  for (const item of items) {
    switch (item.habit.status) {
      case "active":
        counts.active += 1;
        break;

      case "paused":
        counts.paused += 1;
        break;

      case "archived":
        counts.archived += 1;
        break;
    }
  }

  return counts;
}

/* =========================================================
   Active filter detection
========================================================= */

export function hasIndividualHabitStatisticsFilters(
  filters: IndividualHabitStatisticsFilters
): boolean {
  return (
    filters.search.trim().length > 0 ||
    filters.status !==
      DEFAULT_INDIVIDUAL_STATISTICS_FILTERS.status ||
    filters.sort !==
      DEFAULT_INDIVIDUAL_STATISTICS_FILTERS.sort
  );
}

/* =========================================================
   Filter equality
========================================================= */

export function areIndividualStatisticsFiltersEqual(
  first: IndividualHabitStatisticsFilters,
  second: IndividualHabitStatisticsFilters
): boolean {
  return (
    first.search === second.search &&
    first.status === second.status &&
    first.sort === second.sort
  );
}