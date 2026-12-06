import { withStableHabitDeletionGeneration } from "./withStableHabitDeletionGeneration";

import type { DateKey } from "@/types/common";

import type {
  Habit,
  HabitRecord,
  HabitRevision,
} from "@/types/habits";

import {
  validateHabitStatisticsDateRange,
} from "../utils/statisticsFilters";

import {
  throwIfRequestCancelled,
} from "@/lib/utils/requestCancellation";

import {
  listHabits,
} from "@/services/habitService";

import {
  listHabitRecordsForDateRange,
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
} from "../utils/historyCore";

/* =========================================================
   Configuration
========================================================= */

const STATISTICS_BATCH_SIZE = 5;

/* =========================================================
   Statistics retrieval parameters
========================================================= */

export interface HabitStatisticsFilters {
  startDate: DateKey;
  endDate: DateKey;
  today: DateKey;
}

/* =========================================================
   Statistics dataset
========================================================= */

export interface HabitStatisticsDataset {
  habits: Habit[];
  revisions: HabitRevision[];
  records: HabitRecord[];
}

/* =========================================================
   Load statistics dataset
========================================================= */

export async function loadHabitStatistics(
  userId: string,
  filters: HabitStatisticsFilters,
  signal: AbortSignal
): Promise<HabitStatisticsDataset> {
  throwIfRequestCancelled(signal);

  /* -------------------------------------------------------
     Validate request parameters
  ------------------------------------------------------- */

  if (
    typeof userId !== "string" ||
    userId.trim().length === 0
  ) {
    throw new Error(
      "A valid user ID is required."
    );
  }

  validateHabitStatisticsDateRange(
    {
      startDate: filters.startDate,
      endDate: filters.endDate,
    },
    filters.today
  );

  /* -------------------------------------------------------
     Retrieve habits
  ------------------------------------------------------- */

  return withStableHabitDeletionGeneration(userId, signal, () =>
    loadHabitStatisticsAttempt(userId, filters, signal)
  );
}

async function loadHabitStatisticsAttempt(
  userId: string,
  filters: HabitStatisticsFilters,
  signal: AbortSignal
): Promise<HabitStatisticsDataset> {
  const allHabits = await listHabits(userId);

  throwIfRequestCancelled(signal);

  for (const habit of allHabits) {
    if (habit.userId !== userId) {
      throw new Error(
        "A habit does not belong to the requested user."
      );
    }
  }

  /* -------------------------------------------------------
     Retrieve permanent deletion locks
  ------------------------------------------------------- */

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

  /*
   * Paused and archived habits remain available
   * for historical reporting.
   *
   * Habits undergoing permanent deletion must
   * be excluded.
   */

  const availableHabits = allHabits.filter(
    (habit) => !lockedHabitIds.has(habit.id)
  );

  /* -------------------------------------------------------
     Empty account
  ------------------------------------------------------- */

  if (availableHabits.length === 0) {
    return {
      habits: [],
      revisions: [],
      records: [],
    };
  }

  const habitsById = new Map(
    availableHabits.map((habit) => [
      habit.id,
      habit,
    ])
  );

  /* -------------------------------------------------------
     Retrieve records for the reporting period
  ------------------------------------------------------- */

  const allRecords =
    await listHabitRecordsForDateRange(
      userId,
      filters.startDate,
      filters.endDate,
      { signal }
    );

  throwIfRequestCancelled(signal);

  const recordsByHabit = new Map<
    string,
    HabitRecord[]
  >();

  for (const record of allRecords) {
    if (record.userId !== userId) {
      throw new Error(
        "A habit record does not belong to the requested user."
      );
    }

    if (!habitsById.has(record.habitId)) {
      continue;
    }

    if (
      record.dateKey < filters.startDate ||
      record.dateKey > filters.endDate
    ) {
      throw new Error(
        "A habit record falls outside the requested statistics period."
      );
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

  /* -------------------------------------------------------
     Retrieve complete revision histories
  ------------------------------------------------------- */

  const revisions: HabitRevision[] = [];

  const records: HabitRecord[] = [];

  /*
   * Unlike the History loader, Statistics requires
   * revision histories for every available habit.
   *
   * Habits without records may still contain
   * eligible missed periods.
   */

  for (
    let index = 0;
    index < availableHabits.length;
    index += STATISTICS_BATCH_SIZE
  ) {
    throwIfRequestCancelled(signal);

    const batch = availableHabits.slice(
      index,
      index + STATISTICS_BATCH_SIZE
    );

    const results = await Promise.all(
      batch.map(async (habit) => {
        throwIfRequestCancelled(signal);

        const history =
          await getValidatedHabitRevisionHistory(
            userId,
            habit.id,
            { signal }
          );

        throwIfRequestCancelled(signal);

        const validatedRevisions =
          assertCompleteHabitRevisionHistory(
            habit,
            history
          );

        throwIfRequestCancelled(signal);

        /* -----------------------------------------------
           Validate historical record references
        ----------------------------------------------- */

        const revisionIndex =
          createHabitHistoryRevisionIndex(
            validatedRevisions
          );

        const habitRecords =
          recordsByHabit.get(habit.id) ?? [];

        const validatedRecords: HabitRecord[] = [];

        const seenDates = new Set<DateKey>();

        for (const record of habitRecords) {
          throwIfRequestCancelled(signal);

          if (seenDates.has(record.dateKey)) {
            throw new Error(
              "Multiple habit records exist for the same date."
            );
          }

          seenDates.add(record.dateKey);

          const item =
            resolveIndexedHabitHistoryItem(
              habit,
              revisionIndex,
              record
            );

          validatedRecords.push(
            item.record
          );
        }

        throwIfRequestCancelled(signal);

        return {
          revisions: validatedRevisions,
          records: validatedRecords,
        };
      })
    );

    throwIfRequestCancelled(signal);

    for (const result of results) {
      revisions.push(
        ...result.revisions
      );

      records.push(
        ...result.records
      );
    }
  }

  /* -------------------------------------------------------
     Finalize dataset
  ------------------------------------------------------- */

  throwIfRequestCancelled(signal);

  return {
    habits: [...availableHabits].sort(
      (first, second) =>
        first.name.localeCompare(second.name) ||
        first.id.localeCompare(second.id)
    ),

    revisions,

    records: records.sort(
      (first, second) =>
        first.dateKey.localeCompare(second.dateKey) ||
        first.habitId.localeCompare(second.habitId) ||
        first.id.localeCompare(second.id)
    ),
  };
}