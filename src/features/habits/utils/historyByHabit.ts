import type { Habit } from "@/types/habits";

import type {
  HabitHistoryDay,
  HabitHistoryItem,
} from "../hooks/useHabitHistory";

import {
  groupFilteredHabitHistoryByDate,
  sortFilteredHabitHistoryItems,
  type HabitHistorySortOrder,
} from "./historyFilters";

/* =========================================================
   Configuration
========================================================= */

export const HABIT_HISTORY_GROUP_PAGE_SIZE = 15;

export const HABIT_HISTORY_GROUP_RECORD_PAGE_SIZE = 20;

/* =========================================================
   Group sorting
========================================================= */

export const HABIT_HISTORY_GROUP_SORT_OPTIONS = [
  {
    value: "alphabetical",
    label: "Alphabetical",
  },
  {
    value: "recently-recorded",
    label: "Most recently recorded",
  },
  {
    value: "most-recorded",
    label: "Most recorded check-ins",
  },
] as const;

export type HabitHistoryGroupSortOrder =
  (typeof HABIT_HISTORY_GROUP_SORT_OPTIONS)[number]["value"];

export const DEFAULT_HABIT_HISTORY_GROUP_SORT_ORDER:
  HabitHistoryGroupSortOrder = "alphabetical";

/* =========================================================
   Types
========================================================= */

export interface HabitHistoryGroupSummary {
  totalRecords: number;

  recordedDays: number;

  recordsWithNotes: number;

  firstRecordedDate: string;

  lastRecordedDate: string;
}

export interface HabitHistoryGroup {
  habitId: string;

  habit: Habit;

  items: HabitHistoryItem[];

  days: HabitHistoryDay[];

  summary: HabitHistoryGroupSummary;

  historicalNames: string[];

  hasHistoricalNameChanges: boolean;
}

export interface HabitHistoryGroupedSummary {
  totalHabits: number;

  totalRecords: number;

  recordedDays: number;

  recordsWithNotes: number;

  activeHabits: number;

  pausedHabits: number;

  archivedHabits: number;
}

export interface HabitHistoryGroupedResult {
  groups: HabitHistoryGroup[];

  summary: HabitHistoryGroupedSummary;
}

export interface BuildHabitHistoryGroupsOptions {
  items: readonly HabitHistoryItem[];

  groupSortOrder?: HabitHistoryGroupSortOrder;

  recordSortOrder?: HabitHistorySortOrder;

  locale?: string;
}

/* =========================================================
   Sorting validation
========================================================= */

export function isHabitHistoryGroupSortOrder(
  value: unknown
): value is HabitHistoryGroupSortOrder {
  return (
    value === "alphabetical" ||
    value === "recently-recorded" ||
    value === "most-recorded"
  );
}

/* =========================================================
   Group historical records by permanent habit ID
========================================================= */

export function indexHabitHistoryItemsByHabit(
  items: readonly HabitHistoryItem[]
): Map<string, HabitHistoryItem[]> {
  const indexed = new Map<
    string,
    HabitHistoryItem[]
  >();

  for (const item of items) {
    const habitId = item.habit.id;

    if (
      item.record.habitId !== habitId ||
      item.revision.habitId !== habitId
    ) {
      throw new Error(
        "Historical record does not belong to habit: " +
          habitId
      );
    }

    const existing = indexed.get(habitId);

    if (existing) {
      existing.push(item);
    } else {
      indexed.set(habitId, [item]);
    }
  }

  return indexed;
}

/* =========================================================
   Resolve current habit information

   Historical items normally share the same current
   habit snapshot. Prefer the highest available
   version if multiple snapshots are supplied.
========================================================= */

export function resolveHabitHistoryGroupHabit(
  items: readonly HabitHistoryItem[]
): Habit {
  if (items.length === 0) {
    throw new Error(
      "Cannot resolve a habit from an empty history group."
    );
  }

  let latestHabit = items[0].habit;

  for (const item of items) {
    if (
      item.habit.id !== latestHabit.id ||
      item.habit.userId !== latestHabit.userId
    ) {
      throw new Error(
        "History group contains different habits."
      );
    }

    if (
      item.habit.version > latestHabit.version
    ) {
      latestHabit = item.habit;
    }
  }

  return latestHabit;
}

/* =========================================================
   Historical habit names

   Preserve names used by matching historical
   revisions, even when the current habit has
   subsequently been renamed.
========================================================= */

export function getHabitHistoryGroupNames(
  items: readonly HabitHistoryItem[],
  locale = "en-US"
): string[] {
  const names = new Set<string>();

  for (const item of items) {
    const name = item.revision.name.trim();

    if (name !== "") {
      names.add(name);
    }
  }

  const collator = new Intl.Collator(
    locale,
    {
      sensitivity: "base",
      numeric: true,
    }
  );

  return Array.from(names).sort(
    (first, second) => {
      const comparison =
        collator.compare(first, second);

      if (comparison !== 0) {
        return comparison;
      }

      if (first < second) {
        return -1;
      }

      if (first > second) {
        return 1;
      }

      return 0;
    }
  );
}

/* =========================================================
   Detect historical name changes
========================================================= */

export function hasHabitHistoryGroupNameChanges(
  habit: Habit,
  historicalNames: readonly string[]
): boolean {
  const currentName = habit.name.trim();

  return historicalNames.some(
    (name) => name !== currentName
  );
}

/* =========================================================
   Individual habit summary
========================================================= */

export function calculateHabitHistoryGroupSummary(
  items: readonly HabitHistoryItem[]
): HabitHistoryGroupSummary {
  if (items.length === 0) {
    throw new Error(
      "Cannot summarize an empty habit history group."
    );
  }

  const recordedDates = new Set<string>();

  let recordsWithNotes = 0;

  let firstRecordedDate =
    items[0].record.dateKey;

  let lastRecordedDate =
    items[0].record.dateKey;

  for (const item of items) {
    const {
      dateKey,
      notes,
    } = item.record;

    recordedDates.add(dateKey);

    if (notes.trim() !== "") {
      recordsWithNotes += 1;
    }

    if (dateKey < firstRecordedDate) {
      firstRecordedDate = dateKey;
    }

    if (dateKey > lastRecordedDate) {
      lastRecordedDate = dateKey;
    }
  }

  return {
    totalRecords: items.length,

    recordedDays: recordedDates.size,

    recordsWithNotes,

    firstRecordedDate,

    lastRecordedDate,
  };
}

/* =========================================================
   Build individual habit group
========================================================= */

export function buildHabitHistoryGroup(
  items: readonly HabitHistoryItem[],
  recordSortOrder: HabitHistorySortOrder =
    "newest-first",
  locale = "en-US"
): HabitHistoryGroup {
  const habit =
    resolveHabitHistoryGroupHabit(items);

  const sortedItems =
    sortFilteredHabitHistoryItems(
      items,
      recordSortOrder,
      locale
    );

  const days =
    groupFilteredHabitHistoryByDate(
      sortedItems
    );

  const historicalNames =
    getHabitHistoryGroupNames(
      sortedItems,
      locale
    );

  return {
    habitId: habit.id,

    habit,

    items: sortedItems,

    days,

    summary:
      calculateHabitHistoryGroupSummary(
        sortedItems
      ),

    historicalNames,

    hasHistoricalNameChanges:
      hasHabitHistoryGroupNameChanges(
        habit,
        historicalNames
      ),
  };
}

/* =========================================================
   Deterministic habit ID comparison
========================================================= */

function compareHabitIds(
  first: string,
  second: string
): number {
  if (first < second) {
    return -1;
  }

  if (first > second) {
    return 1;
  }

  return 0;
}

/* =========================================================
   Sort habit groups
========================================================= */

export function sortHabitHistoryGroups(
  groups: readonly HabitHistoryGroup[],
  sortOrder: HabitHistoryGroupSortOrder =
    DEFAULT_HABIT_HISTORY_GROUP_SORT_ORDER,
  locale = "en-US"
): HabitHistoryGroup[] {
  if (!isHabitHistoryGroupSortOrder(sortOrder)) {
    throw new Error(
      "Invalid habit history group sort order."
    );
  }

  const collator = new Intl.Collator(
    locale,
    {
      sensitivity: "base",
      numeric: true,
    }
  );

  function compareAlphabetically(
    first: HabitHistoryGroup,
    second: HabitHistoryGroup
  ): number {
    const nameComparison =
      collator.compare(
        first.habit.name,
        second.habit.name
      );

    if (nameComparison !== 0) {
      return nameComparison;
    }

    return compareHabitIds(
      first.habitId,
      second.habitId
    );
  }

  return [...groups].sort(
    (first, second) => {
      if (
        sortOrder === "recently-recorded"
      ) {
        const firstDate =
          first.summary.lastRecordedDate;

        const secondDate =
          second.summary.lastRecordedDate;

        if (firstDate !== secondDate) {
          return firstDate > secondDate
            ? -1
            : 1;
        }
      }

      if (
        sortOrder === "most-recorded"
      ) {
        const recordDifference =
          second.summary.totalRecords -
          first.summary.totalRecords;

        if (recordDifference !== 0) {
          return recordDifference;
        }
      }

      return compareAlphabetically(
        first,
        second
      );
    }
  );
}

/* =========================================================
   Combined grouped-history summary
========================================================= */

export function calculateHabitHistoryGroupedSummary(
  groups: readonly HabitHistoryGroup[]
): HabitHistoryGroupedSummary {
  const recordedDates = new Set<string>();

  let totalRecords = 0;

  let recordsWithNotes = 0;

  let activeHabits = 0;

  let pausedHabits = 0;

  let archivedHabits = 0;

  for (const group of groups) {
    totalRecords +=
      group.summary.totalRecords;

    recordsWithNotes +=
      group.summary.recordsWithNotes;

    for (const day of group.days) {
      recordedDates.add(day.dateKey);
    }

    switch (group.habit.status) {
      case "active":
        activeHabits += 1;
        break;

      case "paused":
        pausedHabits += 1;
        break;

      case "archived":
        archivedHabits += 1;
        break;
    }
  }

  return {
    totalHabits: groups.length,

    totalRecords,

    recordedDays: recordedDates.size,

    recordsWithNotes,

    activeHabits,

    pausedHabits,

    archivedHabits,
  };
}

/* =========================================================
   Build complete By Habit history

   Input records have already passed the existing
   date-range, habit and advanced history filters.
========================================================= */

export function buildHabitHistoryGroups({
  items,

  groupSortOrder =
    DEFAULT_HABIT_HISTORY_GROUP_SORT_ORDER,

  recordSortOrder = "newest-first",

  locale = "en-US",
}: BuildHabitHistoryGroupsOptions): HabitHistoryGroupedResult {
  const indexed =
    indexHabitHistoryItemsByHabit(items);

  const groups: HabitHistoryGroup[] = [];

  for (const habitItems of indexed.values()) {
    groups.push(
      buildHabitHistoryGroup(
        habitItems,
        recordSortOrder,
        locale
      )
    );
  }

  const sortedGroups =
    sortHabitHistoryGroups(
      groups,
      groupSortOrder,
      locale
    );

  return {
    groups: sortedGroups,

    summary:
      calculateHabitHistoryGroupedSummary(
        sortedGroups
      ),
  };
}