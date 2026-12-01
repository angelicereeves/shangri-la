"use client";

import {
  useCallback,
  useEffect,
  useMemo,
} from "react";

import { useAuth } from "@/hooks/useAuth";
import { useSchedule } from "@/hooks/useSchedule";
import { useRegionalClock } from "@/hooks/useRegionalClock";

import {
  getDateKey,
} from "@/lib/utils/datetime";

import {
  SCHEDULE_CACHE_LIMITS,
} from "@/config/scheduleState";

import {
  addCalendarDays,
} from "@/features/schedule/utils/recurrence";

import {
  calculateDailyStatistics,
} from "@/features/schedule/utils/statistics";

import {
  getActivityCompletionPercentage,
} from "@/features/schedule/utils/progress";

import {
  hasLoadedScheduleResource,
  isScheduleResourceRefreshing,
} from "@/features/schedule/utils/scheduleState";

import {
  scheduleDateKeySchema,
} from "@/lib/validation/schedule";

import type {
  DateKey,
} from "@/types/common";

import type {
  DailyScheduleRecord,
  DailyScheduleStatistics,
  ScheduleCategoryId,
} from "@/types/schedule";

import type {
  ScheduleError,
  ScheduleAvailability,
} from "@/types/scheduleState";

/* =========================================================
   History filters
========================================================= */

export type ScheduleHistoryFilter =
  | "all"
  | "finalized"
  | "unfinished"
  | "with-progress"
  | "without-progress";

export type ScheduleHistorySort =
  | "newest"
  | "oldest"
  | "completion-high"
  | "completion-low"
  | "actual-duration";

/* =========================================================
   Hook options
========================================================= */

export interface UseScheduleHistoryOptions {
  enabled?: boolean;

  startDate?: DateKey;

  endDate?: DateKey;

  filter?: ScheduleHistoryFilter;

  category?: ScheduleCategoryId | "all";

  search?: string;

  sort?: ScheduleHistorySort;
}

/* =========================================================
   Historical day
========================================================= */

export interface ScheduleHistoryDay {
  dateKey: DateKey;

  record: DailyScheduleRecord;

  statistics: DailyScheduleStatistics;

  hasProgress: boolean;

  isFinalized: boolean;
}

/* =========================================================
   History summary
========================================================= */

export interface ScheduleHistorySummary {
  totalDays: number;

  recordedDays: number;

  unrecordedDays: number;

  finalizedDays: number;

  daysWithProgress: number;

  totalActivities: number;

  completedActivities: number;

  partiallyCompletedActivities: number;

  skippedActivities: number;

  cancelledActivities: number;

  plannedMinutes: number;

  completedMinutes: number;

  recordedActualMinutes: number;

  completionPercentage: number | null;
}

/* =========================================================
   Hook result
========================================================= */

export interface UseScheduleHistoryResult {
  enabled: boolean;

  availability: ScheduleAvailability;

  startDate: DateKey;

  endDate: DateKey;

  dates: DateKey[];

  days: ScheduleHistoryDay[];

  allDays: ScheduleHistoryDay[];

  records: DailyScheduleRecord[];

  unrecordedDates: DateKey[];

  summary: ScheduleHistorySummary | null;

  loading: boolean;

  refreshing: boolean;

  ready: boolean;

  isEmpty: boolean;

  error: ScheduleError | null;

  getDay: (
    dateKey: DateKey
  ) => ScheduleHistoryDay | null;

  refresh: () => Promise<void>;
}

/* =========================================================
   Historical date range
========================================================= */

function getHistoryDateKeys(
  startDate: DateKey,
  endDate: DateKey
): DateKey[] {
  const start =
    scheduleDateKeySchema.parse(startDate);

  const end =
    scheduleDateKeySchema.parse(endDate);

  if (end < start) {
    throw new Error(
      "The history end date cannot be before its start date."
    );
  }

  const dates: DateKey[] = [];

  let currentDate = start;

  while (currentDate <= end) {
    dates.push(currentDate);

    if (
      dates.length >
      SCHEDULE_CACHE_LIMITS.dateRangeDays
    ) {
      throw new Error(
        `History requests cannot exceed ${
          SCHEDULE_CACHE_LIMITS.dateRangeDays
        } days.`
      );
    }

    if (currentDate === end) {
      break;
    }

    currentDate = addCalendarDays(
      currentDate,
      1
    );
  }

  return dates;
}

/* =========================================================
   Recorded progress
========================================================= */

function hasHistoricalProgress(
  record: DailyScheduleRecord
): boolean {
  return record.activities.some(
    ({ progress }) =>
      progress.status !== "pending" ||
      Boolean(progress.startedAt) ||
      Boolean(progress.completedAt) ||
      (progress.actualDurationMinutes ?? 0) > 0 ||
      (progress.completionPercentage ?? 0) > 0
  );
}

/* =========================================================
   History search
========================================================= */

function matchesHistorySearch(
  day: ScheduleHistoryDay,
  search: string
): boolean {
  const query =
    search.trim().toLowerCase();

  if (!query) {
    return true;
  }

  const searchableText = [
    day.dateKey,

    day.record.templateName ?? "",

    day.record.notes ?? "",

    ...day.record.activities.flatMap(
      ({ activity, progress }) => [
        activity.title,

        activity.description ?? "",

        activity.notes ?? "",

        progress.notes ?? "",

        activity.category,

        progress.status,
      ]
    ),
  ]
    .join(" ")
    .toLowerCase();

  return searchableText.includes(query);
}

/* =========================================================
   History sorting
========================================================= */

function sortHistoryDays(
  days: ScheduleHistoryDay[],
  sort: ScheduleHistorySort
): ScheduleHistoryDay[] {
  return [...days].sort((first, second) => {
    let comparison = 0;

    switch (sort) {
      case "oldest":
        comparison =
          first.dateKey.localeCompare(
            second.dateKey
          );
        break;

      case "completion-high":
        comparison =
          second.statistics.completionPercentage -
          first.statistics.completionPercentage;
        break;

      case "completion-low":
        comparison =
          first.statistics.completionPercentage -
          second.statistics.completionPercentage;
        break;

      case "actual-duration":
        comparison =
          second.statistics.recordedActualMinutes -
          first.statistics.recordedActualMinutes;
        break;

      case "newest":
      default:
        comparison =
          second.dateKey.localeCompare(
            first.dateKey
          );
        break;
    }

    return (
      comparison ||
      second.dateKey.localeCompare(
        first.dateKey
      )
    );
  });
}

/* =========================================================
   History summary
========================================================= */

function calculateHistorySummary(
  days: ScheduleHistoryDay[],
  totalDays: number
): ScheduleHistorySummary {
  const summary: ScheduleHistorySummary = {
    totalDays,

    recordedDays:
      days.length,

    unrecordedDays:
      totalDays - days.length,

    finalizedDays: 0,

    daysWithProgress: 0,

    totalActivities: 0,

    completedActivities: 0,

    partiallyCompletedActivities: 0,

    skippedActivities: 0,

    cancelledActivities: 0,

    plannedMinutes: 0,

    completedMinutes: 0,

    recordedActualMinutes: 0,

    completionPercentage: null,
  };

  let completionTotal = 0;

  let eligibleActivities = 0;

  for (const day of days) {
    const statistics =
      day.statistics;

    if (day.isFinalized) {
      summary.finalizedDays += 1;
    }

    if (day.hasProgress) {
      summary.daysWithProgress += 1;
    }

    summary.totalActivities +=
      statistics.totalActivities;

    summary.completedActivities +=
      statistics.completedActivities;

    summary.partiallyCompletedActivities +=
      statistics.partiallyCompletedActivities;

    summary.skippedActivities +=
      statistics.skippedActivities;

    summary.cancelledActivities +=
      statistics.cancelledActivities;

    summary.plannedMinutes +=
      statistics.plannedMinutes;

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

      completionTotal +=
        getActivityCompletionPercentage(
          entry.progress
        );
    }
  }

  summary.completionPercentage =
    eligibleActivities > 0
      ? Math.round(
          completionTotal /
          eligibleActivities
        )
      : null;

  return summary;
}

/* =========================================================
   Schedule history hook
========================================================= */

export function useScheduleHistory(
  options: UseScheduleHistoryOptions = {}
): UseScheduleHistoryResult {
  const {
    enabled: locallyEnabled = true,

    startDate: requestedStartDate,

    endDate: requestedEndDate,

    filter = "all",

    category = "all",

    search = "",

    sort = "newest",
  } = options;

  const { user, preferences } = useAuth();

  const {
    state,
    enabled: featureEnabled,
    availability,
    loadDailyRecordRange,
  } = useSchedule();

  const enabled =
    locallyEnabled &&
    featureEnabled &&
    Boolean(user?.uid);

  const clock = useRegionalClock();

  const timezone =
    preferences?.regional.timezone ??
    "UTC";

  const today =
    clock.dateKey ??
    getDateKey(new Date(), timezone);

  /* =======================================================
     History boundaries
  ======================================================= */

  const requestedEnd =
    requestedEndDate ?? today;

  const requestedStart =
    requestedStartDate ??
    addCalendarDays(
      requestedEnd,
      -29
    );

  const startDate =
    scheduleDateKeySchema.parse(
      requestedStart
    );

  const validatedEndDate =
    scheduleDateKeySchema.parse(
      requestedEnd
    );

  const endDate =
    validatedEndDate > today
      ? today
      : validatedEndDate;

  /* =======================================================
     Calendar dates
  ======================================================= */

  const dates = useMemo(
    () => {
      if (startDate > endDate) {
        return [];
      }

      return getHistoryDateKeys(
        startDate,
        endDate
      );
    },
    [
      startDate,
      endDate,
    ]
  );

  /* =======================================================
     Load historical resources
  ======================================================= */

  useEffect(() => {
    if (
      !enabled ||
      startDate > endDate
    ) {
      return;
    }

    void loadDailyRecordRange({
      startDate,
      endDate,
    }).catch(() => {
      // Resource errors are maintained
      // by the Schedule Provider.
    });
  }, [
    enabled,
    startDate,
    endDate,
    loadDailyRecordRange,
  ]);

  /* =======================================================
     Cached records
  ======================================================= */

  const dailyRecords =
    state.cache.dailyRecords;

  const recordsLoaded =
    enabled &&
    dates.every(
      (dateKey) =>
        hasLoadedScheduleResource(
          dailyRecords[dateKey]
        )
    );

  /* =======================================================
     Historical days
  ======================================================= */

  const allDays = useMemo<
    ScheduleHistoryDay[]
  >(() => {
    if (!enabled) {
      return [];
    }

    return dates.flatMap((dateKey) => {
      const record =
        dailyRecords[dateKey]?.data;

      if (!record) {
        return [];
      }

      return [{
        dateKey,

        record,

        statistics:
          calculateDailyStatistics(record),

        hasProgress:
          hasHistoricalProgress(record),

        isFinalized:
          Boolean(record.finalizedAt),
      }];
    });
  }, [
    enabled,
    dates,
    dailyRecords,
  ]);

  /* =======================================================
     Unrecorded dates
  ======================================================= */

  const unrecordedDates = useMemo(
    () => {
      if (!enabled) {
        return [];
      }

      return dates.filter((dateKey) => {
        const resource =
          dailyRecords[dateKey];

        return (
          hasLoadedScheduleResource(
            resource
          ) &&
          resource?.data === null
        );
      });
    },
    [
      enabled,
      dates,
      dailyRecords,
    ]
  );

  /* =======================================================
     Filter historical days
  ======================================================= */

  const days = useMemo(() => {
    const filtered = allDays.filter(
      (day) => {
        switch (filter) {
          case "finalized":
            if (!day.isFinalized) {
              return false;
            }
            break;

          case "unfinished":
            if (day.isFinalized) {
              return false;
            }
            break;

          case "with-progress":
            if (!day.hasProgress) {
              return false;
            }
            break;

          case "without-progress":
            if (day.hasProgress) {
              return false;
            }
            break;
        }

        if (
          category !== "all" &&
          !day.record.activities.some(
            ({ activity }) =>
              activity.category === category
          )
        ) {
          return false;
        }

        return matchesHistorySearch(
          day,
          search
        );
      }
    );

    return sortHistoryDays(
      filtered,
      sort
    );
  }, [
    allDays,
    filter,
    category,
    search,
    sort,
  ]);

  /* =======================================================
     Historical records
  ======================================================= */

  const records = useMemo(
    () =>
      days.map(
        (day) => day.record
      ),
    [days]
  );

  /* =======================================================
     History summary
  ======================================================= */

  const summary = useMemo(
    () =>
      enabled && recordsLoaded
        ? calculateHistorySummary(
            allDays,
            dates.length
          )
        : null,
    [
      enabled,
      recordsLoaded,
      allDays,
      dates.length,
    ]
  );

  /* =======================================================
     Historical day lookup
  ======================================================= */

  const getDay = useCallback(
    (
      dateKey: DateKey
    ): ScheduleHistoryDay | null => {
      return (
        allDays.find(
          (day) =>
            day.dateKey === dateKey
        ) ?? null
      );
    },
    [allDays]
  );

  /* =======================================================
     Error state
  ======================================================= */

  const error =
    enabled
      ? dates.reduce<ScheduleError | null>(
          (existingError, dateKey) =>
            existingError ??
            dailyRecords[dateKey]?.error ??
            null,
          null
        )
      : null;

  /* =======================================================
     Loading states
  ======================================================= */

  const loading =
    locallyEnabled &&
    (
      availability === "initializing" ||
      (enabled && !recordsLoaded && !error)
    );

  const refreshing =
    enabled &&
    dates.some(
      (dateKey) =>
        isScheduleResourceRefreshing(
          dailyRecords[dateKey]
        )
    );

  const ready = enabled && recordsLoaded;

  /* =======================================================
     Refresh history
  ======================================================= */

  const refresh = useCallback(
    async (): Promise<void> => {
      if (
        !enabled ||
          startDate > endDate
      ) {
        return;
      }

      await loadDailyRecordRange(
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
      loadDailyRecordRange,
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

    days,

    allDays,

    records,

    unrecordedDates,

    summary,

    loading,

    refreshing,

    ready,

    isEmpty:
      ready &&
      days.length === 0,

    error,

    getDay,

    refresh,
  };
}