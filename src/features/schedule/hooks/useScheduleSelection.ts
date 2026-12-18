"use client";

import { useNavigationGuard } from "@/hooks/useNavigationGuard";

import {
  useCallback,
  useMemo,
} from "react";

import { useAuth } from "@/hooks/useAuth";
import { useSchedule } from "@/hooks/useSchedule";
import { useRegionalClock } from "@/hooks/useRegionalClock";

import {
  getDateKey,
} from "@/lib/utils/datetime";

import {
  addCalendarDays,
  getWeekStartDate,
  getWeekEndDate,
  getWeeklyDateKeys,
  dateKeyToCalendarDate,
  calendarDateToDateKey,
} from "@/features/schedule/utils/recurrence";

import {
  scheduleDateKeySchema,
  scheduleViewSchema,
} from "@/lib/validation/schedule";

import type {
  DateKey,
  EntityId,
} from "@/types/common";

import type {
  ScheduleViewId,
} from "@/types/schedule";

import type { ScheduleAvailability } from "@/types/scheduleState";

/* =========================================================
   Hook result
========================================================= */

export interface UseScheduleSelectionResult {
  enabled: boolean;

  availability: ScheduleAvailability;
  activeView: ScheduleViewId;

  selectedDate: DateKey;

  selectedTemplateId: EntityId | null;

  today: DateKey;

  timezone: string;

  weekStartDate: DateKey;

  weekEndDate: DateKey;

  weekDates: DateKey[];

  monthStartDate: DateKey;

  monthEndDate: DateKey;

  isToday: boolean;

  isPast: boolean;

  isFuture: boolean;

  isCurrentWeek: boolean;

  isCurrentMonth: boolean;

  selectView: (
    view: ScheduleViewId
  ) => void;

  selectDate: (
    dateKey: DateKey
  ) => void;

  selectTemplate: (
    templateId: EntityId | null
  ) => void;

  goToToday: () => void;

  goToPreviousDay: () => void;

  goToNextDay: () => void;

  goToPreviousWeek: () => void;

  goToNextWeek: () => void;

  goToPreviousMonth: () => void;

  goToNextMonth: () => void;

  goToWeekStart: () => void;

  goToWeekEnd: () => void;

  goToMonthStart: () => void;

  goToMonthEnd: () => void;

  goToPrevious: () => void;

  goToNext: () => void;

  openDay: (
    dateKey: DateKey
  ) => void;

  openWeek: (
    dateKey?: DateKey
  ) => void;

  openTemplates: () => void;

  openHistory: () => void;
}

/* =========================================================
   Month boundaries
========================================================= */

function getMonthStart(
  dateKey: DateKey
): DateKey {
  const date =
    dateKeyToCalendarDate(dateKey);

  date.setUTCDate(1);

  return calendarDateToDateKey(date);
}

function getMonthEnd(
  dateKey: DateKey
): DateKey {
  const date =
    dateKeyToCalendarDate(dateKey);

  date.setUTCDate(1);

  date.setUTCMonth(
    date.getUTCMonth() + 1
  );

  date.setUTCDate(0);

  return calendarDateToDateKey(date);
}

/* =========================================================
   Calendar month navigation
========================================================= */

function addCalendarMonths(
  dateKey: DateKey,
  months: number
): DateKey {
  if (!Number.isInteger(months)) {
    throw new Error(
      "Calendar months must be an integer."
    );
  }

  const date =
    dateKeyToCalendarDate(dateKey);

  const originalDay =
    date.getUTCDate();

  date.setUTCDate(1);

  date.setUTCMonth(
    date.getUTCMonth() + months
  );

  const lastDay = new Date(
    date.getTime()
  );

  lastDay.setUTCMonth(
    lastDay.getUTCMonth() + 1
  );

  lastDay.setUTCDate(0);

  date.setUTCDate(
    Math.min(
      originalDay,
      lastDay.getUTCDate()
    )
  );

  return calendarDateToDateKey(date);
}

/* =========================================================
   Schedule selection hook
========================================================= */

export function useScheduleSelection():
  UseScheduleSelectionResult {
  const { preferences } = useAuth();
  const { requestNavigation } = useNavigationGuard();

  const {
    state,
    enabled,
    availability,
    setActiveView: updateActiveView,
    setSelectedDate: updateSelectedDate,
    setSelectedTemplate: updateSelectedTemplate,
  } = useSchedule();

  const setActiveView = useCallback(
    (view: ScheduleViewId) => {
      if (enabled) updateActiveView(view);
    },
    [enabled, updateActiveView]
  );

  const setSelectedDate = useCallback(
    (dateKey: DateKey) => {
      if (enabled) updateSelectedDate(dateKey);
    },
    [enabled, updateSelectedDate]
  );

  const setSelectedTemplate = useCallback(
    (templateId: EntityId | null) => {
      if (enabled) updateSelectedTemplate(templateId);
    },
    [enabled, updateSelectedTemplate]
  );

  const clock = useRegionalClock();

  const timezone =
    preferences?.regional.timezone ??
    "UTC";

  const weekStartsOn =
    preferences?.regional.weekStartsOn ??
    "monday";

  const today =
    clock.dateKey ??
    getDateKey(new Date(), timezone);

  const activeView =
    enabled ? state.selection.activeView : "today";

  const selectedDate =
    enabled ? state.selection.selectedDate ?? today : today;

  const selectedTemplateId =
    enabled ? state.selection.selectedTemplateId : null;

  /* =======================================================
     Calendar boundaries
  ======================================================= */

  const weekDates = useMemo(
    () =>
      getWeeklyDateKeys(
        selectedDate,
        weekStartsOn
      ),
    [
      selectedDate,
      weekStartsOn,
    ]
  );

  const weekStartDate = getWeekStartDate(
    selectedDate,
    weekStartsOn
  );

  const weekEndDate = getWeekEndDate(
    selectedDate,
    weekStartsOn
  );

  const monthStartDate =
    getMonthStart(selectedDate);

  const monthEndDate =
    getMonthEnd(selectedDate);

  /* =======================================================
     Selection actions
  ======================================================= */

  const selectView = useCallback(
    (view: ScheduleViewId) => {
      if (!enabled || view === activeView) return;

      const nextView = scheduleViewSchema.parse(view);

      void requestNavigation(() => {
        setActiveView(nextView);
      });
    },
    [enabled, activeView, setActiveView, requestNavigation]
  );

  const selectDate = useCallback(
    (dateKey: DateKey) => {
      if (!enabled || dateKey === selectedDate) return;

      const nextDate = scheduleDateKeySchema.parse(dateKey);

      void requestNavigation(() => {
        setSelectedDate(nextDate);
      });
    },
    [enabled, selectedDate, setSelectedDate, requestNavigation]
  );

  const selectTemplate = useCallback(
    (templateId: EntityId | null) => {
      setSelectedTemplate(templateId);
    },
    [setSelectedTemplate]
  );

  /* =======================================================
     Daily navigation
  ======================================================= */

  const goToToday = useCallback(() => {
    selectDate(today);
  }, [
    today,
    selectDate,
  ]);

  const goToPreviousDay = useCallback(() => {
    selectDate(
      addCalendarDays(
        selectedDate,
        -1
      )
    );
  }, [
    selectedDate,
    selectDate,
  ]);

  const goToNextDay = useCallback(() => {
    selectDate(
      addCalendarDays(
        selectedDate,
        1
      )
    );
  }, [
    selectedDate,
    selectDate,
  ]);

  /* =======================================================
     Weekly navigation
  ======================================================= */

  const goToPreviousWeek = useCallback(() => {
    selectDate(
      addCalendarDays(
        selectedDate,
        -7
      )
    );
  }, [
    selectedDate,
    selectDate,
  ]);

  const goToNextWeek = useCallback(() => {
    selectDate(
      addCalendarDays(
        selectedDate,
        7
      )
    );
  }, [
    selectedDate,
    selectDate,
  ]);

  const goToWeekStart = useCallback(() => {
    selectDate(weekStartDate);
  }, [
    weekStartDate,
    selectDate,
  ]);

  const goToWeekEnd = useCallback(() => {
    selectDate(weekEndDate);
  }, [
    weekEndDate,
    selectDate,
  ]);

  /* =======================================================
     Monthly navigation
  ======================================================= */

  const goToPreviousMonth = useCallback(() => {
    selectDate(
      addCalendarMonths(
        selectedDate,
        -1
      )
    );
  }, [
    selectedDate,
    selectDate,
  ]);

  const goToNextMonth = useCallback(() => {
    selectDate(
      addCalendarMonths(
        selectedDate,
        1
      )
    );
  }, [
    selectedDate,
    selectDate,
  ]);

  const goToMonthStart = useCallback(() => {
    selectDate(monthStartDate);
  }, [
    monthStartDate,
    selectDate,
  ]);

  const goToMonthEnd = useCallback(() => {
    selectDate(monthEndDate);
  }, [
    monthEndDate,
    selectDate,
  ]);

  /* =======================================================
     View-aware navigation
  ======================================================= */

  const goToPrevious = useCallback(() => {
    switch (activeView) {
      case "today":
        goToPreviousDay();
        break;

      case "weekly":
        goToPreviousWeek();
        break;

      case "history":
        goToPreviousMonth();
        break;

      case "templates":
        break;
    }
  }, [
    activeView,
    goToPreviousDay,
    goToPreviousWeek,
    goToPreviousMonth,
  ]);

  const goToNext = useCallback(() => {
    switch (activeView) {
      case "today":
        goToNextDay();
        break;

      case "weekly":
        goToNextWeek();
        break;

      case "history":
        goToNextMonth();
        break;

      case "templates":
        break;
    }
  }, [
    activeView,
    goToNextDay,
    goToNextWeek,
    goToNextMonth,
  ]);

  /* =======================================================
     View shortcuts
  ======================================================= */

  const openDay = useCallback(
    (dateKey: DateKey) => {
      if (!enabled) return;

      const nextDate = scheduleDateKeySchema.parse(dateKey);

      if (activeView === "today" && nextDate === selectedDate) {
        return;
      }

      void requestNavigation(() => {
        setSelectedDate(nextDate);
        setActiveView("today");
      });
    },
    [
      enabled,
      activeView,
      selectedDate,
      setSelectedDate,
      setActiveView,
      requestNavigation,
    ]
  );

  const openWeek = useCallback(
    (dateKey?: DateKey) => {
      if (!enabled) return;

      const nextDate =
        dateKey === undefined
          ? selectedDate
          : scheduleDateKeySchema.parse(dateKey);

      if (activeView === "weekly" && nextDate === selectedDate) {
        return;
      }

      void requestNavigation(() => {
        if (dateKey !== undefined) {
          setSelectedDate(nextDate);
        }

        setActiveView("weekly");
      });
    },
    [
      enabled,
      activeView,
      selectedDate,
      setSelectedDate,
      setActiveView,
      requestNavigation,
    ]
  );

  const openTemplates = useCallback(() => {
    selectView("templates");
  }, [selectView]);

  const openHistory = useCallback(() => {
    selectView("history");
  }, [selectView]);

  /* =======================================================
     Result
  ======================================================= */

  return {
    enabled,

    availability,

    activeView,

    selectedDate,

    selectedTemplateId,

    today,

    timezone,

    weekStartDate,

    weekEndDate,

    weekDates,

    monthStartDate,

    monthEndDate,

    isToday:
      selectedDate === today,

    isPast:
      selectedDate < today,

    isFuture:
      selectedDate > today,

    isCurrentWeek:
      today >= weekStartDate &&
      today <= weekEndDate,

    isCurrentMonth:
      today >= monthStartDate &&
      today <= monthEndDate,

    selectView,

    selectDate,

    selectTemplate,

    goToToday,

    goToPreviousDay,

    goToNextDay,

    goToPreviousWeek,

    goToNextWeek,

    goToPreviousMonth,

    goToNextMonth,

    goToWeekStart,

    goToWeekEnd,

    goToMonthStart,

    goToMonthEnd,

    goToPrevious,

    goToNext,

    openDay,

    openWeek,

    openTemplates,

    openHistory,
  };
}