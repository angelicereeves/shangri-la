import { withStableHabitDeletionGeneration } from "./withStableHabitDeletionGeneration";

import {
  throwIfRequestCancelled,
} from "@/lib/utils/requestCancellation";

import {
  listHabits,
} from "@/services/habitService";

import {
  listHabitRecordsForDateRange,
  listHabitRecordsForHabitDateRange,
} from "@/services/habitRecordService";

import {
  assertCompleteHabitRevisionHistory,
  getValidatedHabitRevisionHistory,
} from "@/services/habitRevisionService";

import {
  listHabitDeletionLocks,
} from "@/services/habitDeletionService";

import {
  createHabitHistoryRevisionIndex,
  resolveIndexedHabitHistoryItem,
  sortHabitHistoryItems,
  type HabitHistoryFilters,
  type HabitHistoryItem,
} from "../utils/historyCore";

import type {
  Habit,
  HabitRecord,
} from "@/types/habits";

/* =========================================================
   History loader configuration
========================================================= */

const HISTORY_BATCH_SIZE = 5;

/* =========================================================
   Load habits and historical check-ins
========================================================= */

export async function loadHabitHistory(
  userId: string,
  filters: HabitHistoryFilters,
  signal: AbortSignal
): Promise<{
  habits: Habit[];
  items: HabitHistoryItem[];
}> {
  throwIfRequestCancelled(signal);

  return withStableHabitDeletionGeneration(userId, signal, () =>
    loadHabitHistoryAttempt(userId, filters, signal)
  );
}

async function loadHabitHistoryAttempt(
  userId: string,
  filters: HabitHistoryFilters,
  signal: AbortSignal
): Promise<{ habits: Habit[]; items: HabitHistoryItem[] }> {
  const allHabits = await listHabits(userId);

  throwIfRequestCancelled(signal);

  /*
   * Retrieve existing deletion locks in one
   * account-scoped collection request.
   *
   * Habits undergoing permanent deletion must
   * be excluded because their records and
   * revisions may already be partially removed.
   */

  const deletionLocks =
    await listHabitDeletionLocks(
      userId,
      { signal }
    );

  throwIfRequestCancelled(signal);

  const lockedHabitIds = new Set(
    deletionLocks.map(
      (lock) => lock.habitId
    )
  );

  const availableHabits = allHabits.filter(
    (habit) => !lockedHabitIds.has(habit.id)
  );

  throwIfRequestCancelled(signal);

  const habitsById = new Map(
    availableHabits.map((habit) => [
      habit.id,
      habit,
    ])
  );

  /*
   * Retrieve records through the existing paginated
   * services.
   *
   * When a specific habit is selected, apply its
   * identifier directly to the Firestore query.
   *
   * Unavailable or locked selected habits do not
   * trigger habit-specific record queries.
   *
   * Module-wide queries may return their records,
   * which are excluded before revision retrieval
   * and historical item resolution.
   */

  throwIfRequestCancelled(signal);

  let records: HabitRecord[];

  if (filters.habitId === null) {
    records =
      await listHabitRecordsForDateRange(
        userId,
        filters.startDate,
        filters.endDate,
        { signal }
      );
  } else if (
    habitsById.has(filters.habitId)
  ) {
    records =
      await listHabitRecordsForHabitDateRange(
        userId,
        filters.habitId,
        filters.startDate,
        filters.endDate,
        { signal }
      );
  } else {
    records = [];
  }

  throwIfRequestCancelled(signal);

  const recordsByHabit = new Map<
    string,
    HabitRecord[]
  >();

  for (const record of records) {
    if (
      filters.habitId !== null &&
      record.habitId !== filters.habitId
    ) {
      continue;
    }

    if (!habitsById.has(record.habitId)) {
      continue;
    }

    const existing = recordsByHabit.get(
      record.habitId
    );

    if (existing) {
      existing.push(record);
    } else {
      recordsByHabit.set(
        record.habitId,
        [record]
      );
    }
  }

  /*
   * Retrieve revision histories only for habits
   * that have records within the selected range.
   */

  const recordedHabits = availableHabits.filter(
    (habit) => recordsByHabit.has(habit.id)
  );

  const items: HabitHistoryItem[] = [];

  for (
    let index = 0;
    index < recordedHabits.length;
    index += HISTORY_BATCH_SIZE
  ) {
    throwIfRequestCancelled(signal);

    const batch = recordedHabits.slice(
      index,
      index + HISTORY_BATCH_SIZE
    );

    const results = await Promise.all(
      batch.map(async (habit) => {
        throwIfRequestCancelled(signal);

        const revisions =
          await getValidatedHabitRevisionHistory(
            userId,
            habit.id,
            { signal }
          );

        throwIfRequestCancelled(signal);

        /*
         * Validate the complete revision chain before
         * constructing an index or resolving records.
         *
         * Indexing must never replace or bypass
         * historical integrity validation.
         */

        const validatedRevisions =
          assertCompleteHabitRevisionHistory(
            habit,
            revisions
          );

        throwIfRequestCancelled(signal);

        /*
         * Construct one request-local revision index
         * for this habit.
         *
         * Every historical record associated with
         * this habit reuses the same index instead
         * of repeatedly searching the revision array.
         *
         * Index construction: O(R)
         * Record resolution: O(N) average
         *
         * R = number of revisions
         * N = number of historical records
         */

        const revisionIndex =
          createHabitHistoryRevisionIndex(
            validatedRevisions
          );

        throwIfRequestCancelled(signal);

        const habitRecords =
          recordsByHabit.get(habit.id) ?? [];

        return habitRecords.map((record) =>
          resolveIndexedHabitHistoryItem(
            habit,
            revisionIndex,
            record
          )
        );
      })
    );

    throwIfRequestCancelled(signal);

    items.push(...results.flat());
  }

  throwIfRequestCancelled(signal);

  return {
    habits: availableHabits.sort(
      (first, second) =>
        first.name.localeCompare(second.name)
    ),

    items: sortHabitHistoryItems(items),
  };
}