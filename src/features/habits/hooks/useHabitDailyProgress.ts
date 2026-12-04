"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { useAuth } from "@/hooks/useAuth";

import { useRegionalClock } from "@/hooks/useRegionalClock";

import { getDateKey } from "@/lib/utils/datetime";

import {
  listHabits,
} from "@/services/habitService";

import {
  getValidatedHabitRevisionHistory,
  assertCompleteHabitRevisionHistory,
} from "@/services/habitRevisionService";

import {
  listHabitRecordsForHabitDateRange,
} from "@/services/habitRecordService";

import {
  saveHabitRecord,
  deleteHabitRecord,
} from "@/services/habitRecordMutationService";

import {
  getHabitDeletionLock,
} from "@/services/habitDeletionService";

import {
  calculateHabitDailyProgress,
  calculateHabitWeeklyProgress,
} from "../utils/progress";

import {
  getHabitRevisionForDate,
} from "../utils/revisions";

import {
  getHabitWeekRange,
} from "../utils/calendar";

import {
  getHabitRecordIdentity,
} from "../utils/recordConcurrency";

import {
  validateHabitRecordValue,
} from "@/lib/validation/habits";

import type {
  Habit,
  HabitRevision,
  HabitDailyProgress,
  HabitWeeklyProgress,
} from "@/types/habits";

import type { DateKey } from "@/types/common";

/* =========================================================
   Types
========================================================= */

export interface HabitTodayItem {
  habit: Habit;
  revision: HabitRevision;
  progress: HabitDailyProgress;
  weeklyProgress: HabitWeeklyProgress | null;
}

export interface HabitTodaySummary {
  totalHabits: number;
  dailyHabits: number;
  completedHabits: number;
  remainingHabits: number;
  weeklyHabits: number;
  completedWeeklyHabits: number;
  recordedHabits: number;
  completionRate: number | null;
}

interface HabitTodaySnapshot {
  uid: string;
  dateKey: DateKey;
  items: HabitTodayItem[];
}

interface HabitTodayFailure {
  uid: string;
  dateKey: DateKey;
  message: string;
}

/* =========================================================
   Helpers
========================================================= */

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

function isWeeklyHabit(item: HabitTodayItem): boolean {
  return (
    item.revision.recurrence.type === "weekly-frequency" ||
    item.revision.recurrence.type === "weekly-total"
  );
}

function buildSummary(
  items: HabitTodayItem[]
): HabitTodaySummary {
  const daily = items.filter(
    (item) => !isWeeklyHabit(item)
  );

  const weekly = items.filter(isWeeklyHabit);

  const completedHabits = daily.filter(
    (item) => item.progress.status === "completed"
  ).length;

  return {
    totalHabits: items.length,

    dailyHabits: daily.length,

    completedHabits,

    remainingHabits:
      daily.length - completedHabits,

    weeklyHabits: weekly.length,

    completedWeeklyHabits: weekly.filter(
      (item) => item.weeklyProgress?.completed
    ).length,

    recordedHabits: items.filter(
      (item) => item.progress.record !== null
    ).length,

    completionRate:
      daily.length === 0
        ? null
        : Math.round(
            (completedHabits / daily.length) * 100
          ),
  };
}

/* =========================================================
   Load an individual habit
========================================================= */

async function loadTodayItem(
  uid: string,
  habit: Habit,
  now: Date
): Promise<HabitTodayItem | null> {
  const today = getDateKey(
    now,
    habit.timezone
  );

  /*
   * Habits undergoing permanent deletion must not
   * appear as available for check-ins.
   */

  const deletionLock =
    await getHabitDeletionLock(
      uid,
      habit.id
    );

  if (deletionLock !== null) {
    return null;
  }

  const revisions =
    await getValidatedHabitRevisionHistory(
      uid,
      habit.id
    );

  assertCompleteHabitRevisionHistory(
    habit,
    revisions
  );

  const revision = getHabitRevisionForDate(
    revisions,
    today
  );

  if (!revision) {
    return null;
  }

  /*
   * Determine eligibility before loading records.
   */

  const eligibility = calculateHabitDailyProgress({
    habitId: habit.id,
    revisions,
    records: [],
    dateKey: today,
    today,
  });

  if (!eligibility.eligible) {
    return null;
  }

  const recurrence = revision.recurrence;

  const weekly =
    recurrence.type === "weekly-frequency" ||
    recurrence.type === "weekly-total";

  const range = weekly
    ? getHabitWeekRange(
        today,
        recurrence.weekStartsOn
      )
    : {
        startDate: today,
        endDate: today,
      };

  const records =
    await listHabitRecordsForHabitDateRange(
      uid,
      habit.id,
      range.startDate,
      today
    );

  const progress = calculateHabitDailyProgress({
    habitId: habit.id,
    revisions,
    records,
    dateKey: today,
    today,
  });

  const weeklyProgress = weekly
    ? calculateHabitWeeklyProgress({
        habitId: habit.id,
        revisions,
        records,
        dateKey: today,
        today,
      })
    : null;

  return {
    habit,
    revision,
    progress,
    weeklyProgress,
  };
}

/* =========================================================
   Load today's habits
========================================================= */

async function loadTodayItems(
  uid: string,
  now: Date
): Promise<HabitTodayItem[]> {
  /*
   * Retrieve every lifecycle status.
   *
   * A recently paused or archived habit may still
   * have an active revision effective today.
   */

  const habits = await listHabits(uid);

  const items: HabitTodayItem[] = [];

  /*
   * Limit concurrent Firestore requests rather than
   * launching every habit request simultaneously.
   */

  const batchSize = 5;

  for (
    let index = 0;
    index < habits.length;
    index += batchSize
  ) {
    const batch = habits.slice(
      index,
      index + batchSize
    );

    const results = await Promise.all(
      batch.map((habit) =>
        loadTodayItem(uid, habit, now)
      )
    );

    for (const result of results) {
      if (result !== null) {
        items.push(result);
      }
    }
  }

  return items.sort((first, second) =>
    first.revision.name.localeCompare(
      second.revision.name
    )
  );
}

/* =========================================================
   Daily progress hook
========================================================= */

export function useHabitDailyProgress() {
  const { user } = useAuth();

  const { dateKey } = useRegionalClock();

  const uid = user?.uid ?? null;

  const [snapshot, setSnapshot] =
    useState<HabitTodaySnapshot | null>(null);

  const [failure, setFailure] =
    useState<HabitTodayFailure | null>(null);

  const [mutationError, setMutationError] =
    useState<string | null>(null);

  const [savingHabitId, setSavingHabitId] =
    useState<string | null>(null);

  const [refreshVersion, setRefreshVersion] =
    useState(0);

  const mutationInProgress = useRef(false);

  const requestVersion = useRef(0);

  /* -------------------------------------------------------
     Refresh
  ------------------------------------------------------- */

  const refresh = useCallback(() => {
    requestVersion.current += 1;

    setSnapshot(null);
    setFailure(null);

    setRefreshVersion(
      (previous) => previous + 1
    );
  }, []);

  /* -------------------------------------------------------
     Load today's progress
  ------------------------------------------------------- */

  useEffect(() => {
    if (!uid || !dateKey) {
      return;
    }

    const currentRequest =
      ++requestVersion.current;

    let cancelled = false;

    async function load() {
      if (!uid || !dateKey) {
        return;
      }

      try {
        const items = await loadTodayItems(
          uid,
          new Date()
        );

        if (
          cancelled ||
          currentRequest !== requestVersion.current
        ) {
          return;
        }

        setSnapshot({
          uid,
          dateKey,
          items,
        });

        setFailure(null);
      } catch (error) {
        if (
          cancelled ||
          currentRequest !== requestVersion.current
        ) {
          return;
        }

        setFailure({
          uid,
          dateKey,
          message: getErrorMessage(error),
        });
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [
    uid,
    dateKey,
    refreshVersion,
  ]);

  /* -------------------------------------------------------
     Account and date isolation
  ------------------------------------------------------- */

  const currentSnapshot =
    snapshot?.uid === uid &&
    snapshot?.dateKey === dateKey
      ? snapshot
      : null;

  const currentFailure =
    failure?.uid === uid &&
    failure?.dateKey === dateKey
      ? failure
      : null;

  const items =
    currentSnapshot?.items ?? [];

  const dailyItems = items.filter(
    (item) => !isWeeklyHabit(item)
  );

  const weeklyItems = items.filter(
    isWeeklyHabit
  );

  const summary = buildSummary(items);

  const loading =
    Boolean(uid && dateKey) &&
    currentSnapshot === null &&
    currentFailure === null;

  /* -------------------------------------------------------
     Save a check-in
  ------------------------------------------------------- */

  const saveCheckIn = useCallback(
    async (
      item: HabitTodayItem,
      value: number,
      notes?: string
    ): Promise<boolean> => {
      if (
        !uid ||
        item.habit.userId !== uid ||
        mutationInProgress.current
      ) {
        return false;
      }

      mutationInProgress.current = true;

      setSavingHabitId(item.habit.id);
      setMutationError(null);

      try {
        const today = getDateKey(
          new Date(),
          item.revision.timezone
        );

        if (item.progress.dateKey !== today) {
          throw new Error(
            "The date has changed. Refresh before checking in."
          );
        }

        const validatedValue =
          validateHabitRecordValue(
            value,
            item.revision.tracking
          );

        const existingRecord =
          item.progress.record;

        await saveHabitRecord(uid, {
          input: {
            habitId: item.habit.id,

            dateKey: item.progress.dateKey,

            value: validatedValue,

            notes:
              notes ??
              existingRecord?.notes ??
              "",

            source: "manual",
          },

          expectation: existingRecord
            ? getHabitRecordIdentity(
                existingRecord
              )
            : null,
        });

        refresh();

        return true;
      } catch (error) {
        setMutationError(
          getErrorMessage(error)
        );

        refresh();

        return false;
      } finally {
        mutationInProgress.current = false;

        setSavingHabitId(null);
      }
    },
    [uid, refresh]
  );

  /* -------------------------------------------------------
     Undo a check-in
  ------------------------------------------------------- */

  const undoCheckIn = useCallback(
    async (
      item: HabitTodayItem
    ): Promise<boolean> => {
      const record = item.progress.record;

      if (
        !uid ||
        item.habit.userId !== uid ||
        !record ||
        mutationInProgress.current
      ) {
        return false;
      }

      mutationInProgress.current = true;

      setSavingHabitId(item.habit.id);
      setMutationError(null);

      try {
        const today = getDateKey(
          new Date(),
          item.revision.timezone
        );

        if (item.progress.dateKey !== today) {
          throw new Error(
            "The date has changed. Refresh before undoing this check-in."
          );
        }

        await deleteHabitRecord(uid, {
          habitId: item.habit.id,

          dateKey: item.progress.dateKey,

          expectation:
            getHabitRecordIdentity(record),
        });

        refresh();

        return true;
      } catch (error) {
        setMutationError(
          getErrorMessage(error)
        );

        refresh();

        return false;
      } finally {
        mutationInProgress.current = false;

        setSavingHabitId(null);
      }
    },
    [uid, refresh]
  );

  /* -------------------------------------------------------
     Boolean check-in
  ------------------------------------------------------- */

  const toggleBooleanHabit = useCallback(
    async (
      item: HabitTodayItem
    ): Promise<boolean> => {
      if (
        item.revision.tracking.type !== "boolean"
      ) {
        return false;
      }

      if (item.progress.value === 1) {
        return undoCheckIn(item);
      }

      return saveCheckIn(item, 1);
    },
    [saveCheckIn, undoCheckIn]
  );

  /* -------------------------------------------------------
     Public interface
  ------------------------------------------------------- */

  return {
    dateKey,

    items,
    dailyItems,
    weeklyItems,

    summary,

    loading,

    error: currentFailure?.message ?? null,

    mutationError,

    savingHabitId,

    isSaving: savingHabitId !== null,

    refresh,

    saveCheckIn,
    undoCheckIn,
    toggleBooleanHabit,

    clearMutationError: () =>
      setMutationError(null),
  };
}