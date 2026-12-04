import {
  habitDateKeySchema,
} from "@/lib/validation/habits";

import {
  getHabitDateDifference,
  shiftHabitDate,
} from "./calendar";

import type {
  Habit,
  HabitRecord,
  HabitRevision,
} from "@/types/habits";

/* =========================================================
   History configuration
========================================================= */

export const HABIT_HISTORY_DEFAULT_DAYS = 30;

export const HABIT_HISTORY_MAX_DAYS = 366;

/* =========================================================
   History types
========================================================= */

export interface HabitHistoryFilters {
  startDate: string;
  endDate: string;
  habitId: string | null;
}

export interface HabitHistoryItem {
  habit: Habit;
  revision: HabitRevision;
  record: HabitRecord;
}

export interface HabitHistoryDay {
  dateKey: string;
  items: HabitHistoryItem[];
}

export interface HabitHistorySummary {
  totalRecords: number;
  recordedDays: number;
  recordedHabits: number;
}

export type HabitHistoryRevisionIndex = ReadonlyMap<
  string,
  HabitRevision
>;

/* =========================================================
   Default filters
========================================================= */

export function createDefaultHabitHistoryFilters(
  today: string
): HabitHistoryFilters {
  return {
    startDate: shiftHabitDate(
      today,
      -(HABIT_HISTORY_DEFAULT_DAYS - 1)
    ),
    endDate: today,
    habitId: null,
  };
}

/* =========================================================
   Validate history filters
========================================================= */

export function validateHabitHistoryFilters(
  filters: HabitHistoryFilters,
  today: string
): void {
  habitDateKeySchema.parse(filters.startDate);
  habitDateKeySchema.parse(filters.endDate);
  habitDateKeySchema.parse(today);

  if (filters.startDate > filters.endDate) {
    throw new Error(
      "The starting date must be before or equal to the ending date."
    );
  }

  if (filters.endDate > today) {
    throw new Error(
      "The history ending date cannot be in the future."
    );
  }

  const rangeDays =
    Math.abs(
      getHabitDateDifference(
        filters.startDate,
        filters.endDate
      )
    ) + 1;

  if (rangeDays > HABIT_HISTORY_MAX_DAYS) {
    throw new Error(
      `Please select a date range of ${HABIT_HISTORY_MAX_DAYS} days or less.`
    );
  }
}

/* =========================================================
   Build historical revision index

   Construct a request-local lookup table so multiple
   historical records can resolve their original revisions
   without repeatedly searching the revision history.
========================================================= */

export function createHabitHistoryRevisionIndex(
  revisions: readonly HabitRevision[]
): HabitHistoryRevisionIndex {
  const index = new Map<string, HabitRevision>();

  for (const revision of revisions) {
    /*
     * Preserve the first matching revision, consistent
     * with the behavior of Array.find().
     */

    if (!index.has(revision.id)) {
      index.set(revision.id, revision);
    }
  }

  return index;
}

/* =========================================================
   Shared historical revision resolution

   Both indexed and backward-compatible resolution paths
   must enforce identical historical integrity checks.
========================================================= */

function resolveHabitHistoryItemWithLookup(
  habit: Habit,
  record: HabitRecord,
  lookupRevision: (
    revisionId: string
  ) => HabitRevision | undefined
): HabitHistoryItem {
  if (
    record.userId !== habit.userId ||
    record.habitId !== habit.id
  ) {
    throw new Error(
      "The historical check-in does not belong to this habit."
    );
  }

  const revision = lookupRevision(
    record.habitRevisionId
  );

  if (!revision) {
    throw new Error(
      "The original revision for a historical check-in could not be found."
    );
  }

  if (
    revision.habitId !== habit.id ||
    revision.userId !== habit.userId
  ) {
    throw new Error(
      "The historical revision does not belong to this habit."
    );
  }

  if (revision.effectiveFrom > record.dateKey) {
    throw new Error(
      "The historical check-in references a revision that was not yet effective."
    );
  }

  if (revision.timezone !== record.timezone) {
    throw new Error(
      "The historical check-in timezone does not match its original revision."
    );
  }

  return {
    habit,
    revision,
    record,
  };
}

/* =========================================================
   Resolve historical revision using an index

   Resolve the original revision through an indexed lookup
   while preserving all existing integrity checks.
========================================================= */

export function resolveIndexedHabitHistoryItem(
  habit: Habit,
  revisionIndex: HabitHistoryRevisionIndex,
  record: HabitRecord
): HabitHistoryItem {
  return resolveHabitHistoryItemWithLookup(
    habit,
    record,
    (revisionId) => revisionIndex.get(revisionId)
  );
}

/* =========================================================
   Resolve original historical revision

   Preserve the existing public interface for callers
   that supply revision arrays instead of indexes.
========================================================= */

export function resolveHabitHistoryItem(
  habit: Habit,
  revisions: readonly HabitRevision[],
  record: HabitRecord
): HabitHistoryItem {
  return resolveHabitHistoryItemWithLookup(
    habit,
    record,
    (revisionId) =>
      revisions.find(
        (candidate) =>
          candidate.id === revisionId
      )
  );
}

/* =========================================================
   Sort historical check-ins
========================================================= */

export function sortHabitHistoryItems(
  items: readonly HabitHistoryItem[]
): HabitHistoryItem[] {
  return [...items].sort((first, second) => {
    const dateComparison =
      second.record.dateKey.localeCompare(
        first.record.dateKey
      );

    if (dateComparison !== 0) {
      return dateComparison;
    }

    const nameComparison =
      first.revision.name.localeCompare(
        second.revision.name
      );

    if (nameComparison !== 0) {
      return nameComparison;
    }

    return first.record.id.localeCompare(
      second.record.id
    );
  });
}

/* =========================================================
   Group check-ins by calendar date
========================================================= */

export function groupHabitHistoryByDate(
  items: readonly HabitHistoryItem[]
): HabitHistoryDay[] {
  const groups = new Map<
    string,
    HabitHistoryItem[]
  >();

  for (const item of sortHabitHistoryItems(items)) {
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
    ([dateKey, dayItems]) => ({
      dateKey,
      items: dayItems,
    })
  );
}

/* =========================================================
   History summary
========================================================= */

export function calculateHabitHistorySummary(
  items: readonly HabitHistoryItem[]
): HabitHistorySummary {
  return {
    totalRecords: items.length,

    recordedDays: new Set(
      items.map((item) => item.record.dateKey)
    ).size,

    recordedHabits: new Set(
      items.map((item) => item.habit.id)
    ).size,
  };
}