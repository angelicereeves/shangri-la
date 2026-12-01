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
  resolveDailySchedule,
} from "@/features/schedule/utils/scheduleResolver";

import {
  calculateDailyStatistics,
  calculatePlannedStatistics,
} from "@/features/schedule/utils/statistics";

import {
  hasLoadedScheduleResource,
  isScheduleResourceRefreshing,
  isScheduleDateSaving,
  normalizeScheduleError,
} from "@/features/schedule/utils/scheduleState";

import type {
  DateKey,
} from "@/types/common";

import type {
  DailyScheduleState,
  ScheduleError,
  ScheduleAvailability,
} from "@/types/scheduleState";

/* =========================================================
   Hook options
========================================================= */

interface UseDailyScheduleOptions {
  enabled?: boolean;
}

/* =========================================================
   Hook result
========================================================= */

export interface UseDailyScheduleResult
  extends DailyScheduleState {
  enabled: boolean;

  availability: ScheduleAvailability;

  today: DateKey;

  isToday: boolean;

  isPast: boolean;

  isFuture: boolean;

  isProjection: boolean;

  refresh: () => Promise<void>;
}

/* =========================================================
   Daily schedule hook
========================================================= */

export function useDailySchedule(
  dateKey: DateKey,
  options: UseDailyScheduleOptions = {}
): UseDailyScheduleResult {
  const {
    enabled: locallyEnabled = true,
  } = options;

  const { user, preferences } = useAuth();

  const {
    state,

    enabled: featureEnabled,

    availability,

    loadTemplates,
    loadAssignments,
    loadOverride,
    loadDailyRecord,
  } = useSchedule();

  /* =======================================================
     Feature availability
  ======================================================= */

  const enabled =
    locallyEnabled &&
    featureEnabled &&
    Boolean(user?.uid);

  /* =======================================================
     Regional calendar
  ======================================================= */

  const timezone =
    preferences?.regional.timezone ?? "UTC";

  const today = getDateKey(
    new Date(),
    timezone
  );

  const isToday = dateKey === today;

  const isPast = dateKey < today;

  const isFuture = dateKey > today;

  /* =======================================================
     Cached resources
  ======================================================= */

  const templatesResource =
    state.cache.templates;

  const assignmentsResource =
    state.cache.assignments;

  const overrideResource =
    state.cache.overrides[dateKey];

  const recordResource =
    state.cache.dailyRecords[dateKey];

  const record =
    enabled
      ? recordResource?.data ?? null
      : null;

  const override =
    enabled
      ? overrideResource?.data ?? null
      : null;

  /* =======================================================
     Load schedule resources
  ======================================================= */

  useEffect(() => {
    if (!enabled) {
      return;
    }

    void Promise.allSettled([
      loadTemplates(),

      loadAssignments(),

      loadOverride(dateKey),

      loadDailyRecord(dateKey),
    ]);
  }, [
    enabled,
    dateKey,
    loadTemplates,
    loadAssignments,
    loadOverride,
    loadDailyRecord,
  ]);

  /* =======================================================
     Resource availability
  ======================================================= */

  const templatesLoaded =
    hasLoadedScheduleResource(
      templatesResource
    );

  const assignmentsLoaded =
    hasLoadedScheduleResource(
      assignmentsResource
    );

  const overrideLoaded =
    hasLoadedScheduleResource(
      overrideResource
    );

  const recordLoaded =
    hasLoadedScheduleResource(
      recordResource
    );

  const resourcesLoaded =
    enabled &&
    recordLoaded &&
    (
      record !== null ||
      (
        templatesLoaded &&
        assignmentsLoaded &&
        overrideLoaded
      )
    );

  /* =======================================================
     Resolve daily schedule
  ======================================================= */

  const resolution = useMemo(() => {
    if (!enabled || !resourcesLoaded) {
      return {
        schedule: null,

        error: null,
      };
    }

    try {
      const schedule = resolveDailySchedule({
        dateKey,

        timezone,

        templates:
          templatesResource.data,

        assignments:
          assignmentsResource.data,

        override,

        record,
      });

      return {
        schedule,

        error: null,
      };
    } catch (error) {
      return {
        schedule: null,

        error: normalizeScheduleError(error),
      };
    }
  }, [
    enabled,
    resourcesLoaded,
    dateKey,
    timezone,
    templatesResource.data,
    assignmentsResource.data,
    override,
    record,
  ]);

  const schedule = resolution.schedule;

  /* =======================================================
     Completion statistics
  ======================================================= */

  const statistics = useMemo(() => {
    if (!enabled || !schedule) {
      return null;
    }

    if (record) {
      return calculateDailyStatistics(
        record
      );
    }

    return calculatePlannedStatistics(
      schedule
    );
  }, [
    enabled,
    schedule,
    record,
  ]);

  /* =======================================================
     Error state
  ======================================================= */

  const error: ScheduleError | null =
    !enabled
      ? null
      : resolution.error ??
        recordResource?.error ??
        (
          record
            ? null
            : overrideResource?.error ??
              templatesResource.error ??
              assignmentsResource.error
        ) ??
        null;

  /* =======================================================
     Loading state
  ======================================================= */

  const loading =
    locallyEnabled &&
    (
      availability === "initializing" ||
      (
        enabled &&
        !resourcesLoaded &&
        !error
      )
    );

  const refreshing =
    enabled &&
    resourcesLoaded &&
    (
      isScheduleResourceRefreshing(
        templatesResource
      ) ||
      isScheduleResourceRefreshing(
        assignmentsResource
      ) ||
      isScheduleResourceRefreshing(
        overrideResource
      ) ||
      isScheduleResourceRefreshing(
        recordResource
      )
    );

  const saving =
    enabled &&
    isScheduleDateSaving(
      state.mutations,
      dateKey
    );

  /* =======================================================
     Refresh daily schedule
  ======================================================= */

  const refresh = useCallback(
    async (): Promise<void> => {
      if (!enabled) {
        return;
      }

      const results = await Promise.allSettled([
        loadTemplates({
          force: true,
        }),

        loadAssignments({
          force: true,
        }),

        loadOverride(dateKey, {
          force: true,
        }),

        loadDailyRecord(dateKey, {
          force: true,
        }),
      ]);

      const failure = results.find(
        (result) =>
          result.status === "rejected"
      );

      if (failure?.status === "rejected") {
        throw failure.reason;
      }
    },
    [
      enabled,
      dateKey,
      loadTemplates,
      loadAssignments,
      loadOverride,
      loadDailyRecord,
    ]
  );

  /* =======================================================
     Result
  ======================================================= */

  return {
    enabled,

    availability,

    dateKey,

    today,

    schedule,

    record,

    override,

    statistics,

    loading,

    refreshing,

    saving,

    ready:
      enabled &&
      resourcesLoaded &&
      schedule !== null,

    hasRecord:
      enabled &&
      record !== null,

    isEmpty:
      enabled &&
      schedule !== null &&
      schedule.activities.length === 0,

    isFinalized:
      enabled &&
      Boolean(record?.finalizedAt),

    isToday,

    isPast,

    isFuture,

    isProjection:
      enabled &&
      schedule !== null &&
      record === null,

    error,

    refresh,
  };
}