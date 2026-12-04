import {
  HABIT_CATEGORY_OPTIONS,
} from "@/config/habits";

import type {
  HabitCategory,
  HabitStatus,
  HabitTrackingType,
  HabitRecurrenceType,
} from "@/types/habits";

import type {
  HabitHistoryItem,
  HabitHistoryDay,
  HabitHistorySummary,
} from "../hooks/useHabitHistory";

import {
  getHabitHistoryResult,
  type HabitHistoryResult,
} from "./historyStatus";

/* =========================================================
   Filter types
========================================================= */

export type HabitHistoryNotesFilter =
  | "all"
  | "with-notes"
  | "without-notes";

export type HabitHistorySortOrder =
  | "newest-first"
  | "oldest-first";

export interface HabitHistoryAdvancedFilters {
  search: string;

  category: HabitCategory | "all";

  customCategory: string | null;

  status: HabitStatus | "all";

  trackingType: HabitTrackingType | "all";

  recurrence: HabitRecurrenceType | "all";

  result: HabitHistoryResult | "all";

  notes: HabitHistoryNotesFilter;

  sortOrder: HabitHistorySortOrder;
}

export interface HabitHistoryCustomCategoryOption {
  value: string;
  label: string;
}

export interface FilteredHabitHistory {
  items: HabitHistoryItem[];
  days: HabitHistoryDay[];
  summary: HabitHistorySummary;

  totalAvailableRecords: number;
  matchingRecords: number;
  excludedRecords: number;
}

/* =========================================================
   Default filters
========================================================= */

export function createDefaultHabitHistoryAdvancedFilters():
  HabitHistoryAdvancedFilters {
  return {
    search: "",
    category: "all",
    customCategory: null,
    status: "all",
    trackingType: "all",
    recurrence: "all",
    result: "all",
    notes: "all",
    sortOrder: "newest-first",
  };
}

/* =========================================================
   Search normalization
========================================================= */

export function normalizeHabitHistorySearch(
  value: string
): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

export function getHabitHistorySearchTokens(
  search: string
): string[] {
  const normalized =
    normalizeHabitHistorySearch(search);

  if (!normalized) {
    return [];
  }

  return [...new Set(normalized.split(" "))];
}

/* =========================================================
   Searchable historical content
========================================================= */

export function getHabitHistorySearchText(
  item: HabitHistoryItem
): string {
  const { habit, revision, record } = item;

  return normalizeHabitHistorySearch(
    [
      revision.name,
      habit.name,
      record.notes,
    ].join(" ")
  );
}

export function matchesHabitHistorySearch(
  item: HabitHistoryItem,
  tokens: readonly string[]
): boolean {
  if (tokens.length === 0) {
    return true;
  }

  const searchableText =
    getHabitHistorySearchText(item);

  return tokens.every((token) =>
    searchableText.includes(token)
  );
}

/* =========================================================
   Category formatting
========================================================= */

export function getHabitHistoryCategoryLabel(
  item: HabitHistoryItem
): string {
  const { revision } = item;

  if (
    revision.category === "custom" &&
    revision.customCategory?.trim()
  ) {
    return revision.customCategory.trim();
  }

  return (
    HABIT_CATEGORY_OPTIONS.find(
      (option) =>
        option.value === revision.category
    )?.label ?? revision.category
  );
}

/* =========================================================
   Available historical custom categories
========================================================= */

export function getHabitHistoryCustomCategories(
  items: readonly HabitHistoryItem[],
  locale = "en-US"
): HabitHistoryCustomCategoryOption[] {
  const categories = new Map<string, string>();

  for (const item of items) {
    const { revision } = item;

    if (revision.category !== "custom") {
      continue;
    }

    const label =
      revision.customCategory?.trim();

    if (!label) {
      continue;
    }

    const value =
      normalizeHabitHistorySearch(label);

    if (!categories.has(value)) {
      categories.set(value, label);
    }
  }

  return Array.from(
    categories,
    ([value, label]) => ({
      value,
      label,
    })
  ).sort((first, second) =>
    first.label.localeCompare(
      second.label,
      locale
    )
  );
}

/* =========================================================
   Category matching
========================================================= */

export function matchesHabitHistoryCategory(
  item: HabitHistoryItem,
  filters: HabitHistoryAdvancedFilters
): boolean {
  const { revision } = item;

  if (filters.category === "all") {
    return true;
  }

  if (revision.category !== filters.category) {
    return false;
  }

  if (
    filters.category !== "custom" ||
    filters.customCategory === null
  ) {
    return true;
  }

  return (
    normalizeHabitHistorySearch(
      revision.customCategory ?? ""
    ) ===
    normalizeHabitHistorySearch(
      filters.customCategory
    )
  );
}

/* =========================================================
   Notes matching
========================================================= */

export function matchesHabitHistoryNotes(
  item: HabitHistoryItem,
  filter: HabitHistoryNotesFilter
): boolean {
  const hasNotes =
    item.record.notes.trim().length > 0;

  switch (filter) {
    case "all":
      return true;

    case "with-notes":
      return hasNotes;

    case "without-notes":
      return !hasNotes;
  }
}

/* =========================================================
   Match individual historical check-in
========================================================= */

export function matchesHabitHistoryAdvancedFilters(
  item: HabitHistoryItem,
  filters: HabitHistoryAdvancedFilters,
  searchTokens: readonly string[] =
    getHabitHistorySearchTokens(filters.search)
): boolean {
  const { habit, revision } = item;

  /*
   * Category, tracking and recurrence use the
   * original historical revision.
   */

  if (
    !matchesHabitHistoryCategory(
      item,
      filters
    )
  ) {
    return false;
  }

  /*
   * Lifecycle status represents the latest
   * saved habit definition.
   */

  if (
    filters.status !== "all" &&
    habit.status !== filters.status
  ) {
    return false;
  }

  if (
    filters.trackingType !== "all" &&
    revision.tracking.type !==
      filters.trackingType
  ) {
    return false;
  }

  if (
    filters.recurrence !== "all" &&
    revision.recurrence.type !==
      filters.recurrence
  ) {
    return false;
  }

  if (
    filters.result !== "all" &&
    getHabitHistoryResult(item) !==
      filters.result
  ) {
    return false;
  }

  if (
    !matchesHabitHistoryNotes(
      item,
      filters.notes
    )
  ) {
    return false;
  }

  return matchesHabitHistorySearch(
    item,
    searchTokens
  );
}

/* =========================================================
   Filter historical check-ins
========================================================= */

export function filterHabitHistoryItems(
  items: readonly HabitHistoryItem[],
  filters: HabitHistoryAdvancedFilters
): HabitHistoryItem[] {
  const searchTokens =
    getHabitHistorySearchTokens(filters.search);

  return items.filter((item) =>
    matchesHabitHistoryAdvancedFilters(
      item,
      filters,
      searchTokens
    )
  );
}

/* =========================================================
   Sort historical check-ins
========================================================= */

export function sortFilteredHabitHistoryItems(
  items: readonly HabitHistoryItem[],
  sortOrder: HabitHistorySortOrder,
  locale = "en-US"
): HabitHistoryItem[] {
  const collator = new Intl.Collator(locale, {
    sensitivity: "base",
    numeric: true,
  });

  return [...items].sort((first, second) => {
    const firstDate = first.record.dateKey;
    const secondDate = second.record.dateKey;

    if (firstDate !== secondDate) {
      const ascending =
        firstDate < secondDate ? -1 : 1;

      return sortOrder === "oldest-first"
        ? ascending
        : -ascending;
    }

    /*
     * Habits remain alphabetical within each day,
     * regardless of the chronological sort order.
     */

    const nameComparison = collator.compare(
      first.revision.name,
      second.revision.name
    );

    if (nameComparison !== 0) {
      return nameComparison;
    }

    /*
     * Stable identifier comparison ensures
     * deterministic ordering when names match.
     */

    if (first.record.id === second.record.id) {
      return 0;
    }

    return first.record.id < second.record.id
      ? -1
      : 1;
  });
}

/* =========================================================
   Group filtered history
========================================================= */

export function groupFilteredHabitHistoryByDate(
  sortedItems: readonly HabitHistoryItem[]
): HabitHistoryDay[] {
  const groups = new Map<
    string,
    HabitHistoryItem[]
  >();

  for (const item of sortedItems) {
    const dateKey = item.record.dateKey;

    const existing = groups.get(dateKey);

    if (existing) {
      existing.push(item);
    } else {
      groups.set(dateKey, [item]);
    }
  }

  return Array.from(
    groups,
    ([dateKey, items]) => ({
      dateKey,
      items,
    })
  );
}

/* =========================================================
   Calculate filtered summary
========================================================= */

export function calculateFilteredHabitHistorySummary(
  items: readonly HabitHistoryItem[]
): HabitHistorySummary {
  const recordedDays = new Set<string>();

  const recordedHabits = new Set<string>();

  for (const item of items) {
    recordedDays.add(item.record.dateKey);
    recordedHabits.add(item.habit.id);
  }

  return {
    totalRecords: items.length,
    recordedDays: recordedDays.size,
    recordedHabits: recordedHabits.size,
  };
}

/* =========================================================
   Count active advanced filters
========================================================= */

export function countActiveHabitHistoryAdvancedFilters(
  filters: HabitHistoryAdvancedFilters
): number {
  let count = 0;

  if (filters.category !== "all") {
    count += 1;
  }

  if (filters.status !== "all") {
    count += 1;
  }

  if (filters.trackingType !== "all") {
    count += 1;
  }

  if (filters.recurrence !== "all") {
    count += 1;
  }

  if (filters.result !== "all") {
    count += 1;
  }

  if (filters.notes !== "all") {
    count += 1;
  }

  if (filters.sortOrder !== "newest-first") {
    count += 1;
  }

  return count;
}

/* =========================================================
   Detect active filtering
========================================================= */

export function hasActiveHabitHistoryAdvancedFilters(
  filters: HabitHistoryAdvancedFilters
): boolean {
  return (
    getHabitHistorySearchTokens(
      filters.search
    ).length > 0 ||

    countActiveHabitHistoryAdvancedFilters(
      filters
    ) > 0
  );
}

/* =========================================================
   Complete filtered history pipeline
========================================================= */

export function buildFilteredHabitHistory(
  items: readonly HabitHistoryItem[],
  filters: HabitHistoryAdvancedFilters,
  locale = "en-US"
): FilteredHabitHistory {
  const matchingItems =
    filterHabitHistoryItems(
      items,
      filters
    );

  const sortedItems =
    sortFilteredHabitHistoryItems(
      matchingItems,
      filters.sortOrder,
      locale
    );

  const days =
    groupFilteredHabitHistoryByDate(
      sortedItems
    );

  const summary =
    calculateFilteredHabitHistorySummary(
      sortedItems
    );

  return {
    items: sortedItems,
    days,
    summary,

    totalAvailableRecords: items.length,

    matchingRecords: sortedItems.length,

    excludedRecords:
      items.length - sortedItems.length,
  };
}