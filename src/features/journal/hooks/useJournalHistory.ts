"use client";

import {
  useMemo,
  useState,
} from "react";

import {
  createDefaultJournalFilters,
} from "@/features/journal/utils/defaults";

import {
  filterJournalEntries,
} from "@/features/journal/utils/filtering";

import {
  getJournalMonthKey,
  shiftJournalMonth,
  getJournalCalendarSummaries,
} from "@/features/journal/utils/calendar";

import type { DateKey } from "@/types/common";

import type {
  JournalEntry,
  JournalFilters,
} from "@/types/journal";

export type JournalHistoryView =
  | "recent"
  | "favorites"
  | "calendar";

export const JOURNAL_HISTORY_PAGE_SIZE = 6;

interface UseJournalHistoryOptions {
  entries: JournalEntry[];
  today: DateKey;
}

export function useJournalHistory({
  entries,
  today,
}: UseJournalHistoryOptions) {
  const [view, setView] =
    useState<JournalHistoryView>("recent");

  const [filters, setFilters] =
    useState<JournalFilters>(
      createDefaultJournalFilters
    );

  const [visibleLimit, setVisibleLimit] =
    useState(JOURNAL_HISTORY_PAGE_SIZE);

  const [selectedDate, setSelectedDate] =
    useState<DateKey>(today);

  const [visibleMonth, setVisibleMonth] =
    useState(() => getJournalMonthKey(today));

  /* -------------------------------------------------------
     Effective filters
  ------------------------------------------------------- */

  const effectiveFilters = useMemo(
    (): JournalFilters => ({
      ...filters,
      favoritesOnly: view === "favorites",
    }),
    [filters, view]
  );

  /* -------------------------------------------------------
     Search the complete journal history
  ------------------------------------------------------- */

  const matchingEntries = useMemo(
    () =>
      filterJournalEntries(
        entries,
        effectiveFilters
      ),
    [entries, effectiveFilters]
  );

  /* -------------------------------------------------------
     Calendar date selection
  ------------------------------------------------------- */

  const selectedDateEntries = useMemo(
    () =>
      matchingEntries.filter(
        (entry) =>
          entry.dateKey === selectedDate
      ),
    [matchingEntries, selectedDate]
  );

  const currentEntries =
    view === "calendar"
      ? selectedDateEntries
      : matchingEntries;

  /* -------------------------------------------------------
     Visible cards
  ------------------------------------------------------- */

  const visibleEntries = useMemo(
    () =>
      currentEntries.slice(0, visibleLimit),
    [currentEntries, visibleLimit]
  );

  const hasMore =
    currentEntries.length > visibleLimit;

  const remainingEntries = Math.max(
    0,
    currentEntries.length -
      visibleEntries.length
  );

  /* -------------------------------------------------------
     Calendar indicators
  ------------------------------------------------------- */

  const calendarSummaries = useMemo(
    () =>
      getJournalCalendarSummaries(
        matchingEntries
      ),
    [matchingEntries]
  );

  const favoriteCount = useMemo(
    () =>
      entries.filter(
        (entry) => entry.favorite
      ).length,
    [entries]
  );

  /* -------------------------------------------------------
     History actions
  ------------------------------------------------------- */

  function resetVisibleLimit() {
    setVisibleLimit(
      JOURNAL_HISTORY_PAGE_SIZE
    );
  }

  function changeView(
    nextView: JournalHistoryView
  ) {
    setView(nextView);

    resetVisibleLimit();
  }

  function changeFilters(
    nextFilters: JournalFilters
  ) {
    setFilters({
      ...nextFilters,
      favoritesOnly: false,
    });

    resetVisibleLimit();
  }

  function resetFilters() {
    setFilters(
      createDefaultJournalFilters()
    );

    resetVisibleLimit();
  }

  function resetHistory() {
    setView("recent");

    setFilters(
      createDefaultJournalFilters()
    );

    setSelectedDate(today);

    setVisibleMonth(
      getJournalMonthKey(today)
    );

    resetVisibleLimit();
  }

  function loadMore() {
    setVisibleLimit(
      (previous) =>
        previous + JOURNAL_HISTORY_PAGE_SIZE
    );
  }

  function selectDate(dateKey: DateKey) {
    setSelectedDate(dateKey);

    setVisibleMonth(
      getJournalMonthKey(dateKey)
    );

    resetVisibleLimit();
  }

  function changeMonth(monthKey: string) {
    setVisibleMonth(monthKey);

    resetVisibleLimit();
  }

  function previousMonth() {
    setVisibleMonth((previous) =>
      shiftJournalMonth(previous, -1)
    );

    resetVisibleLimit();
  }

  function nextMonth() {
    setVisibleMonth((previous) =>
      shiftJournalMonth(previous, 1)
    );

    resetVisibleLimit();
  }

  function goToToday() {
    selectDate(today);
  }

  return {
    view,

    filters: effectiveFilters,

    selectedDate,
    visibleMonth,

    matchingEntries,
    selectedDateEntries,
    currentEntries,
    visibleEntries,

    totalEntries: entries.length,
    favoriteCount,

    matchingCount: matchingEntries.length,
    currentCount: currentEntries.length,
    visibleCount: visibleEntries.length,

    visibleLimit,
    hasMore,
    remainingEntries,

    calendarSummaries,

    changeView,
    changeFilters,
    resetFilters,
    resetHistory,

    loadMore,
    selectDate,
    changeMonth,
    previousMonth,
    nextMonth,
    goToToday,
  };
}