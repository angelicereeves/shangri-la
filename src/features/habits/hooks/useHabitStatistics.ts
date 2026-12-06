"use client";

import {
  useCallback,
  useEffect,
  useState,
} from "react";

import { useAuth } from "@/hooks/useAuth";
import { useRegionalClock } from "@/hooks/useRegionalClock";

import {
  throwIfRequestCancelled,
} from "@/lib/utils/requestCancellation";

import type { DateKey } from "@/types/common";

import type {
  Habit,
  HabitRevision,
  HabitStatistics,
  HabitModuleStatistics,
} from "@/types/habits";

import {
  loadHabitStatistics,
} from "../services/habitStatisticsLoader";

import {
  calculateHabitStatistics,
  calculateHabitModuleStatistics,
} from "../utils/statistics";

import {
  createHabitStatisticsFilters,
  type HabitStatisticsSelection,
} from "../utils/statisticsFilters";

import {
  calculateHabitCompletionTrend,
  type HabitCompletionTrend,
} from "../utils/completionTrends";

import {
  calculateHabitCompletionHeatmap,
  type HabitCompletionHeatmap,
} from "../utils/completionHeatmap";

import {
  getHabitRevisionForDate,
} from "../utils/revisions";

/* =========================================================
   Individual habit statistics
========================================================= */

export interface HabitStatisticsItem {
  habit: Habit;

  /**
   * Historical configuration used to interpret
   * measurement statistics for the reporting period.
   *
   * Null when the habit did not yet have an effective
   * revision at the end of the reporting period.
   */
  referenceRevision: HabitRevision | null;

  statistics: HabitStatistics;
}

/* =========================================================
   Statistics report
========================================================= */

export interface HabitStatisticsReport {
  startDate: DateKey;
  endDate: DateKey;
  today: DateKey;

  items: HabitStatisticsItem[];

  summary: HabitModuleStatistics;

  completionTrend: HabitCompletionTrend;
  completionHeatmap: HabitCompletionHeatmap;
}

/* =========================================================
   Request state
========================================================= */

interface HabitStatisticsSnapshot {
  requestKey: string;
  report: HabitStatisticsReport;
}

interface HabitStatisticsFailure {
  requestKey: string;
  message: string;
}

/* =========================================================
   Empty statistics summary
========================================================= */

const EMPTY_STATISTICS_SUMMARY: HabitModuleStatistics = {
  totalHabits: 0,
  activeHabits: 0,
  pausedHabits: 0,
  archivedHabits: 0,

  totalRecords: 0,
  totalCompletions: 0,

  averageCompletionRate: null,
};

/* =========================================================
   Habit statistics hook
========================================================= */

export function useHabitStatistics(
  selection: HabitStatisticsSelection | null
) {
  const { user } = useAuth();

  const {
    dateKey,
    timezone,
  } = useRegionalClock();

  const userId = user?.uid ?? null;

  const period = selection?.period ?? null;

  const startDate = selection?.startDate ?? null;
  const endDate = selection?.endDate ?? null;

  /* -------------------------------------------------------
     Request state
  ------------------------------------------------------- */

  const [refreshVersion, setRefreshVersion] =
    useState(0);

  const [snapshot, setSnapshot] =
    useState<HabitStatisticsSnapshot | null>(null);

  const [failure, setFailure] =
    useState<HabitStatisticsFailure | null>(null);

  /* -------------------------------------------------------
     Request identity
  ------------------------------------------------------- */

  const requestKey =
    userId &&
    dateKey &&
    period &&
    startDate &&
    endDate
      ? JSON.stringify([
          userId,
          dateKey,
          timezone,
          period,
          startDate,
          endDate,
          refreshVersion,
        ])
      : null;

  /* =======================================================
     Manual refresh
  ======================================================= */

  const refresh = useCallback(() => {
    setRefreshVersion(
      (previous) => previous + 1
    );
  }, []);

  /* =======================================================
     Load statistics
  ======================================================= */

  useEffect(() => {
    if (
      !userId ||
      !dateKey ||
      !period ||
      !startDate ||
      !endDate ||
      !requestKey
    ) {
      return;
    }

    const controller = new AbortController();

    const { signal } = controller;

    const currentUserId = userId;
    const currentRequestKey = requestKey;
    const today = dateKey;

    const currentSelection: HabitStatisticsSelection = {
      period,
      startDate,
      endDate,
    };

    async function load() {
      try {
        /* -----------------------------------------------
           Resolve reporting period
        ----------------------------------------------- */

        const filters =
          createHabitStatisticsFilters(
            currentSelection,
            today
          );

        throwIfRequestCancelled(signal);

        /* -----------------------------------------------
           Retrieve validated statistics dataset
        ----------------------------------------------- */

        const dataset =
          await loadHabitStatistics(
            currentUserId,
            filters,
            signal
          );

        throwIfRequestCancelled(signal);

        /* -----------------------------------------------
           Resolve historical measurement reference date

           This matches the reference date used by
           calculateHabitStatistics.
        ----------------------------------------------- */

        const referenceDate =
          filters.endDate > filters.today
            ? filters.today
            : filters.endDate;

        /* -----------------------------------------------
           Calculate individual habit statistics
        ----------------------------------------------- */

        const items: HabitStatisticsItem[] = [];

        for (const habit of dataset.habits) {
          throwIfRequestCancelled(signal);

          const revisions = dataset.revisions.filter(
            (revision) =>
              revision.habitId === habit.id
          );

          const records = dataset.records.filter(
            (record) =>
              record.habitId === habit.id
          );

          /* ---------------------------------------------
             Resolve historical measurement configuration
          --------------------------------------------- */

          const referenceRevision =
            getHabitRevisionForDate(
              revisions,
              referenceDate
            );

          /* ---------------------------------------------
             Calculate statistics
          --------------------------------------------- */

          const statistics =
            calculateHabitStatistics({
              habitId: habit.id,

              revisions,
              records,

              startDate: filters.startDate,
              endDate: filters.endDate,
              today: filters.today,
            });

          items.push({
            habit,
            referenceRevision,
            statistics,
          });
        }

        throwIfRequestCancelled(signal);

        /* -----------------------------------------------
           Calculate module-wide statistics
        ----------------------------------------------- */

        const summary =
          calculateHabitModuleStatistics(
            {
              habits: dataset.habits,
              revisions: dataset.revisions,
              records: dataset.records,

              startDate: filters.startDate,
              endDate: filters.endDate,
              today: filters.today,
            },
            new Map(
              items.map(({ habit, statistics }) => [
                habit.id,
                statistics,
              ])
            )
          );

        throwIfRequestCancelled(signal);

        /* -----------------------------------------------
           Calculate completion trends
        ----------------------------------------------- */

        const completionTrend =
          calculateHabitCompletionTrend({
            habits: dataset.habits,
            revisions: dataset.revisions,
            records: dataset.records,

            startDate: filters.startDate,
            endDate: filters.endDate,
            today: filters.today,
          });

        throwIfRequestCancelled(signal);

        /* -----------------------------------------------
           Calculate daily completion heatmap
        ----------------------------------------------- */

        const completionHeatmap =
          calculateHabitCompletionHeatmap({
            habits: dataset.habits,
            revisions: dataset.revisions,
            records: dataset.records,

            startDate: filters.startDate,
            endDate: filters.endDate,
            today: filters.today,
          });

        throwIfRequestCancelled(signal);

        /* -----------------------------------------------
           Publish completed report
        ----------------------------------------------- */

        setSnapshot({
          requestKey: currentRequestKey,

          report: {
            startDate: filters.startDate,
            endDate: filters.endDate,
            today: filters.today,

            items,
            summary,
            completionTrend,
            completionHeatmap,
          },
        });

        setFailure(null);
      } catch (error) {
        if (signal.aborted) {
          return;
        }

        setFailure({
          requestKey: currentRequestKey,

          message:
            error instanceof Error
              ? error.message
              : "Unable to load habit statistics.",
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
    period,
    startDate,
    endDate,
    requestKey,
  ]);

  /* =======================================================
     Resolve current request
  ======================================================= */

  const currentSnapshot =
    requestKey !== null &&
    snapshot?.requestKey === requestKey
      ? snapshot
      : null;

  const currentFailure =
    requestKey !== null &&
    failure?.requestKey === requestKey
      ? failure
      : null;

  const report =
    currentFailure === null
      ? currentSnapshot?.report ?? null
      : null;

  /* =======================================================
     Derived statistics state
  ======================================================= */

  const loading =
    requestKey !== null &&
    currentSnapshot === null &&
    currentFailure === null;

  const isReady =
    report !== null;

  const isEmpty =
    report !== null &&
    report.items.length === 0;

  const hasRecords =
    report !== null &&
    report.summary.totalRecords > 0;

  /* =======================================================
     Public interface
  ======================================================= */

  return {
    report,

    items:
      report?.items ?? [],

    summary:
      report?.summary ??
      EMPTY_STATISTICS_SUMMARY,

    completionTrend:
      report?.completionTrend ?? null,

    completionHeatmap:
      report?.completionHeatmap ?? null,

    today: dateKey,

    startDate:
      report?.startDate ?? null,

    endDate:
      report?.endDate ?? null,

    loading,
    isReady,
    isEmpty,
    hasRecords,

    error:
      currentFailure?.message ?? null,

    refresh,
  };
}