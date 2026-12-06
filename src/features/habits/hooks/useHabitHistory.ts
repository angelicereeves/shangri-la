"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import { useAuth } from "@/hooks/useAuth";
import { useRegionalClock } from "@/hooks/useRegionalClock";

import { getDateKey } from "@/lib/utils/datetime";

import {
  throwIfRequestCancelled,
} from "@/lib/utils/requestCancellation";

import {
  loadHabitHistory,
} from "../services/habitHistoryLoader";

import {
  validateHabitHistoryFilters,
  groupHabitHistoryByDate,
  calculateHabitHistorySummary,
  type HabitHistoryFilters,
  type HabitHistoryItem,
} from "../utils/historyCore";

import type {
  Habit,
} from "@/types/habits";

/* =========================================================
   Backward-compatible public exports
========================================================= */

export {
  HABIT_HISTORY_DEFAULT_DAYS,
  HABIT_HISTORY_MAX_DAYS,
  createDefaultHabitHistoryFilters,
  validateHabitHistoryFilters,
  resolveHabitHistoryItem,
  sortHabitHistoryItems,
  groupHabitHistoryByDate,
  calculateHabitHistorySummary,
} from "../utils/historyCore";

export type {
  HabitHistoryFilters,
  HabitHistoryItem,
  HabitHistoryDay,
  HabitHistorySummary,
} from "../utils/historyCore";

/* =========================================================
   History request state
========================================================= */

interface HabitHistorySnapshot {
  requestKey: string;
  habits: Habit[];
  items: HabitHistoryItem[];
}

interface HabitHistoryFailure {
  requestKey: string;
  message: string;
}

/* =========================================================
   Habit history hook
========================================================= */

export function useHabitHistory(
  filters: HabitHistoryFilters | null
) {
  const { user } = useAuth();

  const {
    dateKey,
    timezone,
  } = useRegionalClock();

  const userId = user?.uid ?? null;

  const startDate = filters?.startDate ?? null;
  const endDate = filters?.endDate ?? null;
  const habitId = filters?.habitId ?? null;

  const [refreshVersion, setRefreshVersion] =
    useState(0);

  const [snapshot, setSnapshot] =
    useState<HabitHistorySnapshot | null>(null);

  const [failure, setFailure] =
    useState<HabitHistoryFailure | null>(null);

  const requestKey =
    userId &&
    dateKey &&
    startDate &&
    endDate
      ? JSON.stringify([
          userId,
          dateKey,
          timezone,
          startDate,
          endDate,
          habitId,
          refreshVersion,
        ])
      : null;

  /* =======================================================
     Refresh
  ======================================================= */

  const refresh = useCallback(() => {
    setRefreshVersion(
      (previous) => previous + 1
    );
  }, []);

  /* =======================================================
     Load history
  ======================================================= */

  useEffect(() => {
    if (
      !userId ||
      !dateKey ||
      !startDate ||
      !endDate ||
      !requestKey
    ) {
      return;
    }

    const controller = new AbortController();

    const { signal } = controller;

    const currentFilters: HabitHistoryFilters = {
      startDate,
      endDate,
      habitId,
    };

    async function load() {
      try {
        if (!userId || !requestKey) {
          return;
        }

        const today = getDateKey(
          new Date(),
          timezone
        );

        validateHabitHistoryFilters(
          currentFilters,
          today
        );

        const result = await loadHabitHistory(
          userId,
          currentFilters,
          signal
        );

        throwIfRequestCancelled(signal);

        setSnapshot({
          requestKey,
          habits: result.habits,
          items: result.items,
        });

        setFailure(null);
      } catch (error) {
        if (signal.aborted || !requestKey) {
          return;
        }

        /*
         * Only suppress errors when this request has
         * actually been cancelled.
         *
         * Unexpected database failures must remain
         * visible to the user.
         */

        setFailure({
          requestKey,
          message:
            error instanceof Error
              ? error.message
              : "Unable to load habit history.",
        });
      }
    }

    void load();

    return () => {
      controller.abort();
    };
  }, [
    userId,
    dateKey,
    timezone,
    startDate,
    endDate,
    habitId,
    requestKey,
  ]);

  /* =======================================================
     Resolve current request
  ======================================================= */

  const currentSnapshot =
    snapshot?.requestKey === requestKey
      ? snapshot
      : null;

  const currentFailure =
    failure?.requestKey === requestKey
      ? failure
      : null;

  const habits =
    currentSnapshot?.habits ?? [];

  const { items, days, summary } = useMemo(() => {
    const items = currentSnapshot?.items ?? [];

    return {
      items,
      days: groupHabitHistoryByDate(items),
      summary: calculateHabitHistorySummary(items),
    };
  }, [currentSnapshot]);

  const loading =
    requestKey !== null &&
    currentSnapshot === null &&
    currentFailure === null;

  return {
    habits,
    items,
    days,
    summary,

    loading,

    error:
      currentFailure?.message ?? null,

    refresh,
  };
}
