"use client";

import {
  useRef,
  useState,
} from "react";

import { Info } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";

import {
  useScheduleSelection,
} from "@/features/schedule/hooks/useScheduleSelection";

import {
  useScheduleHistory,
  type ScheduleHistoryFilter,
  type ScheduleHistorySort,
} from "@/features/schedule/hooks/useScheduleHistory";

import type {
  DateKey,
} from "@/types/common";

import HistoryHeader from "./HistoryHeader";
import HistoryOverview from "./HistoryOverview";
import HistoryCalendar from "./HistoryCalendar";
import HistoryToolbar from "./HistoryToolbar";
import HistoryEmptyState from "./HistoryEmptyState";
import HistorySkeleton from "./HistorySkeleton";
import HistoryDayList from "./HistoryDayList";
import HistoryDayDetails from "./HistoryDayDetails";

import type {
  HistoryCategoryFilter,
} from "./HistoryToolbar";

import ScheduleErrorState from "../shared/ScheduleErrorState";

/* =========================================================
   History workspace
========================================================= */

export default function ScheduleHistoryView() {
  const { preferences } = useAuth();

  const {
    today,
    monthStartDate,
    monthEndDate,
    goToToday,
    openDay,
  } = useScheduleSelection();

  /* =======================================================
     Regional preferences
  ======================================================= */

  const weekStartsOn =
    preferences?.regional.weekStartsOn ??
    "monday";

  /* =======================================================
     Record library filters
  ======================================================= */

  const [search, setSearch] =
    useState("");

  const [filter, setFilter] =
    useState<ScheduleHistoryFilter>("all");

  const [category, setCategory] =
    useState<HistoryCategoryFilter>("all");

  const [sort, setSort] =
    useState<ScheduleHistorySort>("newest");

  /* =======================================================
     Selected historical record
  ======================================================= */

  const [
    selectedHistoryDate,
    setSelectedHistoryDate,
  ] = useState<DateKey | null>(null);

  /* =======================================================
     Refresh state
  ======================================================= */

  const [
    refreshPending,
    setRefreshPending,
  ] = useState(false);

  const [
    refreshError,
    setRefreshError,
  ] = useState<string | null>(null);

  const refreshLock = useRef(false);

  /* =======================================================
     Historical resources
  ======================================================= */

  const {
    days,
    allDays,
    unrecordedDates,
    summary,
    loading,
    refreshing,
    ready,
    error,
    getDay,
    refresh,
  } = useScheduleHistory({
    startDate: monthStartDate,

    endDate: monthEndDate,

    search,

    filter,

    category,

    sort,
  });

  /* =======================================================
     Derived workspace state
  ======================================================= */

  const futureMonth =
    monthStartDate > today;

  const busy =
    refreshing || refreshPending;

  const hasRecords =
    allDays.length > 0;

  const hasError =
    Boolean(error) ||
    Boolean(refreshError);

  const canRenderHistory =
    ready && summary !== null;

  const selectedDay =
    selectedHistoryDate !== null &&
    selectedHistoryDate >= monthStartDate &&
    selectedHistoryDate <= monthEndDate
      ? getDay(selectedHistoryDate)
      : null;

  /* =======================================================
     Record library state
  ======================================================= */

  const hasActiveFilters =
    search.trim().length > 0 ||
    filter !== "all" ||
    category !== "all";

  const hasCustomSort =
    sort !== "newest";

  /*
   * Changing the month, search, filters or sorting
   * resets the progressive record display.
   *
   * Using a component key avoids synchronizing
   * derived pagination state through an effect.
   */

  const recordListKey = JSON.stringify([
    monthStartDate,
    monthEndDate,
    search.trim().toLowerCase(),
    filter,
    category,
    sort,
  ]);

  /* =======================================================
     Reset record library filters
  ======================================================= */

  function resetFilters() {
    setSearch("");

    setFilter("all");

    setCategory("all");

    setSort("newest");
  }

  /* =======================================================
     Refresh historical resources
  ======================================================= */

  async function handleRefresh(): Promise<void> {
    if (
      refreshLock.current ||
      futureMonth
    ) {
      return;
    }

    refreshLock.current = true;

    setRefreshPending(true);

    setRefreshError(null);

    try {
      await refresh();
    } catch (caughtError) {
      setRefreshError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to refresh your schedule history."
      );
    } finally {
      refreshLock.current = false;

      setRefreshPending(false);
    }
  }

  /* =======================================================
     Historical record selection
  ======================================================= */

  function handleSelectDate(
    dateKey: DateKey
  ) {
    if (
      dateKey < monthStartDate ||
      dateKey > monthEndDate ||
      dateKey > today
    ) {
      return;
    }

    const day = getDay(dateKey);

    if (!day) {
      return;
    }

    setSelectedHistoryDate(dateKey);
  }

  /* =======================================================
     Close historical record details
  ======================================================= */

  function handleCloseDetails() {
    setSelectedHistoryDate(null);
  }

  /* =======================================================
     Open daily schedule
  ======================================================= */

  function handleOpenDay(
    dateKey: DateKey
  ) {
    setSelectedHistoryDate(null);

    openDay(dateKey);
  }

  /* =======================================================
     Navigate to current month
  ======================================================= */

  function handleGoToCurrentMonth() {
    setSelectedHistoryDate(null);

    setRefreshError(null);

    goToToday();
  }

  /* =======================================================
     Navigate to today's schedule
  ======================================================= */

  function handleOpenToday() {
    handleOpenDay(today);
  }

  /* =======================================================
     Dedicated historical detail view
  ======================================================= */

  if (selectedDay) {
    return (
      <HistoryDayDetails
        key={selectedDay.dateKey}
        day={selectedDay}
        onBack={handleCloseDetails}
        onOpenDailySchedule={handleOpenDay}
      />
    );
  }

  /* =======================================================
     Render history workspace
  ======================================================= */

  return (
    <div className="min-w-0 space-y-6 sm:space-y-8">

      {/* =================================================
          History header and month navigation
      ================================================= */}

      <HistoryHeader
        refreshing={busy}
        refreshDisabled={
          loading || futureMonth
        }
        onRefresh={() => {
          void handleRefresh();
        }}
      />

      {/* =================================================
          Resource errors
      ================================================= */}

      {hasError && (
        <ScheduleErrorState
          compact={canRenderHistory}
          title={
            canRenderHistory
              ? "History may be out of date"
              : "Unable to load schedule history"
          }
          message={
            canRenderHistory
              ? "Your previously loaded records are still available. Refresh your history to retrieve the latest information."
              : "We couldn't retrieve your saved schedule records. Please check your connection and try again."
          }
          retrying={busy}
          onRetry={handleRefresh}
        />
      )}

      {/* =================================================
          Background refresh announcement
      ================================================= */}

      {busy && canRenderHistory && (
        <p
          role="status"
          className="text-sm text-muted"
        >
          Updating schedule history...
        </p>
      )}

      {/* =================================================
          Initial loading state
      ================================================= */}

      {loading &&
        !canRenderHistory &&
        !hasError && (
          <HistorySkeleton />
        )}

      {/* =================================================
          Loaded history workspace
      ================================================= */}

      {canRenderHistory && (
        <>
          {/* =============================================
              Monthly statistics
          ============================================= */}

          {!futureMonth && (
            <HistoryOverview
              summary={summary}
            />
          )}

          {/* =============================================
              Interactive monthly calendar
          ============================================= */}

          <HistoryCalendar
            monthStartDate={monthStartDate}
            monthEndDate={monthEndDate}
            today={today}
            weekStartsOn={weekStartsOn}
            days={allDays}
            unrecordedDates={unrecordedDates}
            selectedDate={selectedHistoryDate}
            onSelectDate={handleSelectDate}
          />

          {/* =============================================
              Empty monthly history
          ============================================= */}

          {!hasRecords && (
            <HistoryEmptyState
              futureMonth={futureMonth}
              onGoToCurrentMonth={
                handleGoToCurrentMonth
              }
              onOpenToday={
                handleOpenToday
              }
            />
          )}

          {/* =============================================
              Historical record library

              The calendar and monthly overview always
              represent the complete historical period.

              Only the record cards are progressively
              displayed.
          ============================================= */}

          {hasRecords && (
            <div className="min-w-0 space-y-5">

              {/* Search, filters and sorting */}

              <HistoryToolbar
                search={search}
                filter={filter}
                category={category}
                sort={sort}
                matchingCount={days.length}
                totalCount={allDays.length}
                onSearchChange={setSearch}
                onFilterChange={setFilter}
                onCategoryChange={setCategory}
                onSortChange={setSort}
                onReset={resetFilters}
              />

              {/* Progressive historical records */}

              <HistoryDayList
                key={recordListKey}
                days={days}
                totalRecordedDays={
                  allDays.length
                }
                selectedDate={
                  selectedHistoryDate
                }
                hasActiveFilters={
                  hasActiveFilters ||
                  hasCustomSort
                }
                onSelectDate={
                  handleSelectDate
                }
                onResetFilters={
                  resetFilters
                }
              />
            </div>
          )}

          {/* =============================================
              Historical data explanation
          ============================================= */}

          {!futureMonth && hasRecords && (
            <aside className="flex items-start gap-3 rounded-2xl border border-border bg-surface-secondary p-4 sm:p-5">
              <Info
                size={19}
                className="mt-0.5 shrink-0 text-primary"
                aria-hidden="true"
              />

              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-foreground">
                  Your personal history
                </h4>

                <p className="text-xs leading-relaxed text-muted sm:text-sm">
                  Historical records reflect the
                  activities and progress saved
                  for each individual day. Changes
                  to your recurring routines do not
                  automatically replace those
                  saved records.
                </p>
              </div>
            </aside>
          )}
        </>
      )}

      {/* =================================================
          Unavailable resource fallback
      ================================================= */}

      {!loading &&
        !canRenderHistory &&
        !hasError && (
          <div className="surface-card p-6 text-center">
            <p className="font-semibold text-foreground">
              Schedule history is not available yet
            </p>

            <p className="mt-2 text-sm leading-relaxed text-muted">
              Your saved historical records will
              appear once the schedule resources
              are available.
            </p>

            {!futureMonth && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  void handleRefresh();
                }}
                className="button-secondary mt-4"
              >
                {busy
                  ? "Refreshing..."
                  : "Refresh history"}
              </button>
            )}
          </div>
        )}
    </div>
  );
}