"use client";

import {
  useCallback,
  useEffect,
  useMemo,
} from "react";

import { useAuth } from "@/hooks/useAuth";
import { useSchedule } from "@/hooks/useSchedule";

import {
  getDateKey,
} from "@/lib/utils/datetime";

import {
  getWeeklyDateKeys,
  getCalendarDayOfWeek,
} from "@/features/schedule/utils/recurrence";

import {
  resolveDailySchedule,
} from "@/features/schedule/utils/scheduleResolver";

import {
  calculateDailyStatistics,
  calculatePlannedStatistics,
} from "@/features/schedule/utils/statistics";

import {
  hasLoadedScheduleResource,
  isScheduleResourceRefreshing,
  normalizeScheduleError,
} from "@/features/schedule/utils/scheduleState";

import type {
  DateKey,
} from "@/types/common";

import type {
  WeeklySchedule,
  WeeklyScheduleDay,
} from "@/types/schedule";

import type {
  WeeklyScheduleState,
  ScheduleError,
  ScheduleAvailability,
} from "@/types/scheduleState";

/* =========================================================
   Hook options
========================================================= */

interface UseWeeklyScheduleOptions {
  enabled?: boolean;
}

/* =========================================================
   Weekly summary
========================================================= */

export interface WeeklyScheduleSummary {
  totalActivities: number;

  completedActivities: number;

  partiallyCompletedActivities: number;

  skippedActivities: number;

  plannedMinutes: number;

  completedMinutes: number;

  recordedActualMinutes: number;

  recordedDays: number;

  scheduledDays: number;

  completionPercentage: number | null;
}

/* =========================================================
   Hook result
========================================================= */

export interface UseWeeklyScheduleResult
  extends WeeklyScheduleState {
  enabled: boolean;

  availability: ScheduleAvailability;
  dates: DateKey[];

  today: DateKey;

  includesToday: boolean;

  summary: WeeklyScheduleSummary | null;

  refresh: () => Promise<void>;
}

/* =========================================================
   Weekly summary calculation
========================================================= */

function calculateWeeklySummary(
  schedule: WeeklySchedule
): WeeklyScheduleSummary {
  const summary: WeeklyScheduleSummary = {
    totalActivities: 0,

    completedActivities: 0,

    partiallyCompletedActivities: 0,

    skippedActivities: 0,

    plannedMinutes: 0,

    completedMinutes: 0,

    recordedActualMinutes: 0,

    recordedDays: 0,

    scheduledDays: 0,

    completionPercentage: null,
  };

  let weightedCompletion = 0;

  let eligibleActivities = 0;

  for (const day of schedule.days) {
    const statistics = day.statistics;

    if (!statistics) {
      continue;
    }

    summary.totalActivities +=
      statistics.totalActivities;

    summary.plannedMinutes +=
      statistics.plannedMinutes;

    if (statistics.totalActivities > 0) {
      summary.scheduledDays += 1;
    }

    if (!day.record) {
      continue;
    }

    summary.recordedDays += 1;

    summary.completedActivities +=
      statistics.completedActivities;

    summary.partiallyCompletedActivities +=
      statistics.partiallyCompletedActivities;

    summary.skippedActivities +=
      statistics.skippedActivities;

    summary.completedMinutes +=
      statistics.completedMinutes;

    summary.recordedActualMinutes +=
      statistics.recordedActualMinutes;

    for (const entry of day.record.activities) {
      if (
        entry.activity.optional ||
        entry.progress.status === "cancelled"
      ) {
        continue;
      }

      eligibleActivities += 1;

      switch (entry.progress.status) {
        case "completed":
          weightedCompletion += 100;
          break;

        case "partially-completed":
          weightedCompletion +=
            entry.progress.completionPercentage ??
            50;
          break;

        case "in-progress":
          weightedCompletion +=
            entry.progress.completionPercentage ??
            0;
          break;
      }
    }
  }

  summary.completionPercentage =
    eligibleActivities > 0
      ? Math.round(
          weightedCompletion /
            eligibleActivities
        )
      : null;

  return summary;
}

/* =========================================================
   Weekly schedule hook
========================================================= */

export function useWeeklySchedule(
  dateKey: DateKey,
  options: UseWeeklyScheduleOptions = {}
): UseWeeklyScheduleResult {
  const { enabled: locallyEnabled = true } = options;

  const { user, preferences } = useAuth();

  const {
    state,
    enabled: featureEnabled,
    availability,
    loadDateRange,
  } = useSchedule();

  const enabled =
    locallyEnabled &&
    featureEnabled &&
    Boolean(user?.uid);

  const timezone =
    preferences?.regional.timezone ?? "UTC";

  const weekStartsOn =
    preferences?.regional.weekStartsOn ??
    "monday";

  const today = getDateKey(
    new Date(),
    timezone
  );

  /* =======================================================
     Calendar dates
  ======================================================= */

  const dates = useMemo(
    () =>
      getWeeklyDateKeys(
        dateKey,
        weekStartsOn
      ),
    [
      dateKey,
      weekStartsOn,
    ]
  );

  const startDate = dates[0];

  const endDate = dates[dates.length - 1];

  const includesToday =
    today >= startDate &&
    today <= endDate;

  /* =======================================================
     Load weekly resources
  ======================================================= */

  useEffect(() => {
    if (!enabled) {
      return;
    }

    void loadDateRange({
      startDate,
      endDate,
    }).catch(() => {
      // Individual resource errors are
      // stored by the Schedule Provider.
    });
  }, [
    enabled,
    startDate,
    endDate,
    loadDateRange,
  ]);

  /* =======================================================
     Shared cached resources
  ======================================================= */

  const templatesResource =
    state.cache.templates;

  const assignmentsResource =
    state.cache.assignments;

  const overrides =
    state.cache.overrides;

  const dailyRecords =
    state.cache.dailyRecords;

  /* =======================================================
     Resource availability
  ======================================================= */

  const sharedResourcesLoaded =
    hasLoadedScheduleResource(
      templatesResource
    ) &&
    hasLoadedScheduleResource(
      assignmentsResource
    );

  const datesLoaded = enabled && dates.every(
    (date) => {
      const recordResource =
        dailyRecords[date];

      if (
        !hasLoadedScheduleResource(
          recordResource
        )
      ) {
        return false;
      }

      if (recordResource?.data) {
        return true;
      }

      return (
        sharedResourcesLoaded &&
        hasLoadedScheduleResource(
          overrides[date]
        )
      );
    }
  );

  /* =======================================================
     Resolve weekly schedule
  ======================================================= */

  const resolution = useMemo(() => {
    if (!enabled || !datesLoaded) {
      return {
        schedule: null,

        error: null,
      };
    }

    try {
      const days: WeeklyScheduleDay[] =
        dates.map((date) => {
          const record =
            dailyRecords[date]?.data ??
            null;

          const override =
            overrides[date]?.data ??
            null;

          const schedule =
            resolveDailySchedule({
              dateKey: date,

              timezone,

              templates:
                templatesResource.data,

              assignments:
                assignmentsResource.data,

              override,

              record,
            });

          const statistics = record
            ? calculateDailyStatistics(
                record
              )
            : calculatePlannedStatistics(
                schedule
              );

          return {
            dateKey: date,

            dayOfWeek:
              getCalendarDayOfWeek(date),

            schedule,

            record:
              record ?? undefined,

            statistics,
          };
        });

      const schedule: WeeklySchedule = {
        startDate,

        endDate,

        timezone,

        days,
      };

      return {
        schedule,

        error: null,
      };
    } catch (error) {
      return {
        schedule: null,

        error:
          normalizeScheduleError(error),
      };
    }
  }, [
    enabled,
    datesLoaded,
    dates,
    startDate,
    endDate,
    timezone,
    templatesResource.data,
    assignmentsResource.data,
    overrides,
    dailyRecords,
  ]);

  const schedule = resolution.schedule;

  /* =======================================================
     Weekly summary
  ======================================================= */

  const summary = useMemo(
    () =>
      schedule
        ? calculateWeeklySummary(schedule)
        : null,
    [schedule]
  );

  /* =======================================================
     Error state
  ======================================================= */

  const resourceError =
    dates.reduce<ScheduleError | null>(
      (existingError, date) => {
        if (existingError) {
          return existingError;
        }

        const recordResource =
          dailyRecords[date];

        return (
          recordResource?.error ??
          (
            recordResource?.data
              ? null
              : overrides[date]?.error ??
                templatesResource.error ??
                assignmentsResource.error
          ) ??
          null
        );
      },
      null
    );

  const error =
    enabled
      ? resolution.error ??
        resourceError
      : null;

  /* =======================================================
     Loading state
  ======================================================= */

  const loading =
    locallyEnabled &&
    (
      availability === "initializing" ||
      (enabled && !datesLoaded && !error)
    );

  const refreshing =
    enabled &&
    datesLoaded &&
    (
      isScheduleResourceRefreshing(
        templatesResource
      ) ||
      isScheduleResourceRefreshing(
        assignmentsResource
      ) ||
      dates.some(
        (date) =>
          isScheduleResourceRefreshing(
            overrides[date]
          ) ||
          isScheduleResourceRefreshing(
            dailyRecords[date]
          )
      )
    );

  /* =======================================================
     Refresh weekly schedule
  ======================================================= */

  const refresh = useCallback(
    async (): Promise<void> => {
      if (!enabled) {
        return;
      }

      await loadDateRange(
        {
          startDate,
          endDate,
        },
        {
          force: true,
        }
      );
    },
    [
      enabled,
      startDate,
      endDate,
      loadDateRange,
    ]
  );

  /* =======================================================
     Result
  ======================================================= */

  return {
    enabled,

    availability,

    startDate,

    endDate,

    dates,

    today,

    includesToday,

    schedule,

    summary,

    loading,

    refreshing,

    ready:
      enabled &&
      datesLoaded &&
      schedule !== null,

    error,

    refresh,
  };
}