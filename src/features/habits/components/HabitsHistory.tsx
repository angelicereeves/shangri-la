"use client";

import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";

import {
  History,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  RefreshCw,
  CheckCircle2,
  Target,
  AlertCircle,
  Loader2,
  Filter,
  X,
  List,
  LayoutGrid,
} from "lucide-react";

import { useRegionalClock } from "@/hooks/useRegionalClock";

import {
  createDefaultHabitHistoryFilters,
  validateHabitHistoryFilters,
  useHabitHistory,
  type HabitHistoryFilters,
} from "../hooks/useHabitHistory";

import {
  getHabitDateDifference,
  getHabitMonthStart,
  shiftHabitDate,
} from "../utils/calendar";

import HabitHistoryDayGroup from "./HabitHistoryDayGroup";
import HabitHistoryCalendarGrid from "./HabitHistoryCalendarGrid";
import HabitHistoryCalendarDay from "./HabitHistoryCalendarDay";
import HabitHistoryViewNavigation from "./HabitHistoryViewNavigation";
import HabitHistoryByHabit from "./HabitHistoryByHabit";

import {
  buildHabitHistoryCalendarMonth,
  doesHabitHistoryCalendarMonthOverlapRange,
  getAdjacentHabitHistoryCalendarMonth,
  getHabitHistoryCalendarSelectedDay,
  resolveHabitHistoryCalendarSelectedDate,
} from "../utils/historyCalendar";

import {
  useHabitHistoryViewMode,
  type HabitHistoryViewMode,
} from "../hooks/useHabitHistoryViewMode";
import HabitHistoryAdvancedFilters from "./HabitHistoryAdvancedFilters";

import {
  buildFilteredHabitHistory,
  createDefaultHabitHistoryAdvancedFilters,
  getHabitHistoryCustomCategories,
  hasActiveHabitHistoryAdvancedFilters,
  type HabitHistoryAdvancedFilters as AdvancedFilters,
} from "../utils/historyFilters";

import {
  useHabitHistoryDisplayMode,
} from "../hooks/useHabitHistoryDisplayMode";
import HabitHistoryEditForm from "./HabitHistoryEditForm";
import HabitHistoryDeleteDialog from "./HabitHistoryDeleteDialog";

import {
  useHabitHistoryMutations,
} from "../hooks/useHabitHistoryMutations";

/* =========================================================
   Configuration
========================================================= */

const HISTORY_PAGE_SIZE = 14;

type HistoryPreset =
  | "today"
  | "last-seven"
  | "last-thirty"
  | "this-month"
  | "custom";

const HISTORY_PRESETS: {
  id: HistoryPreset;
  label: string;
}[] = [
  {
    id: "today",
    label: "Today",
  },
  {
    id: "last-seven",
    label: "Last 7 days",
  },
  {
    id: "last-thirty",
    label: "Last 30 days",
  },
  {
    id: "this-month",
    label: "This month",
  },
  {
    id: "custom",
    label: "Custom range",
  },
];

/* =========================================================
   Component props
========================================================= */

interface HabitsHistoryProps {
  disabled?: boolean;
  onInteractionChange?: (active: boolean) => void;
}

/* =========================================================
   Date formatting
========================================================= */

function formatHistoryDate(
  dateKey: string,
  locale: string,
  includeWeekday = false
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    weekday: includeWeekday
      ? "long"
      : undefined,
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(
    new Date(`${dateKey}T12:00:00.000Z`)
  );
}

function formatHistoryMonth(
  monthKey: string,
  locale: string
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(
    new Date(`${monthKey}-01T12:00:00.000Z`)
  );
}

function formatHistoryRange(
  startDate: string,
  endDate: string,
  locale: string
): string {
  if (startDate === endDate) {
    return formatHistoryDate(
      startDate,
      locale
    );
  }

  return (
    formatHistoryDate(startDate, locale) +
    " – " +
    formatHistoryDate(endDate, locale)
  );
}

/* =========================================================
   Preset date ranges
========================================================= */

function getPresetFilters(
  preset: Exclude<HistoryPreset, "custom">,
  today: string,
  habitId: string | null
): HabitHistoryFilters {
  switch (preset) {
    case "today":
      return {
        startDate: today,
        endDate: today,
        habitId,
      };

    case "last-seven":
      return {
        startDate: shiftHabitDate(today, -6),
        endDate: today,
        habitId,
      };

    case "last-thirty":
      return {
        ...createDefaultHabitHistoryFilters(today),
        habitId,
      };

    case "this-month":
      return {
        startDate: `${today.slice(0, 7)}-01`,
        endDate: today,
        habitId,
      };
  }
}

/* =========================================================
   Summary card
========================================================= */

interface HistorySummaryCardProps {
  label: string;
  value: number | null;
  description: string;
  icon: typeof History;
  locale: string;
}

function HistorySummaryCard({
  label,
  value,
  description,
  icon: Icon,
  locale,
}: HistorySummaryCardProps) {
  return (
    <div className="rounded-2xl border border-primary/10 bg-primary/2.5 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-muted">
          {label}
        </span>

        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icon className="h-5 w-5" />
        </div>
      </div>

      <p className="mt-3 text-3xl font-semibold tracking-tight">
        {value === null
          ? "—"
          : new Intl.NumberFormat(locale).format(
              value
            )}
      </p>

      <p className="mt-1 text-xs leading-relaxed text-muted">
        {description}
      </p>
    </div>
  );
}

/* =========================================================
   Authenticated history content
========================================================= */

interface HistoryContentProps
  extends HabitsHistoryProps {
  today: string;
  locale: string;
}

function HistoryContent({
  today,
  locale,
  disabled = false,
  onInteractionChange,
}: HistoryContentProps) {
  const [preset, setPreset] =
    useState<HistoryPreset>("last-thirty");

  const [selectedHabitId, setSelectedHabitId] =
    useState<string | null>(null);

  const [customRange, setCustomRange] =
    useState(() =>
      createDefaultHabitHistoryFilters(today)
    );

  const [draftStartDate, setDraftStartDate] =
    useState(customRange.startDate);

  const [draftEndDate, setDraftEndDate] =
    useState(customRange.endDate);

  const [filterError, setFilterError] =
    useState<string | null>(null);

  const [visibleCount, setVisibleCount] =
    useState(HISTORY_PAGE_SIZE);

  const [dayExpansion, setDayExpansion] =
    useState<Record<string, boolean>>({});

  const [advancedFilters, setAdvancedFilters] =
    useState<AdvancedFilters>(
      createDefaultHabitHistoryAdvancedFilters
    );

  const {
    displayMode,
    setDisplayMode,
  } = useHabitHistoryDisplayMode();

  const {
    viewMode,
    setViewMode,
  } = useHabitHistoryViewMode();

  const [requestedCalendarMonth, setRequestedCalendarMonth] =
    useState<string | null>(null);

  const [requestedCalendarDate, setRequestedCalendarDate] =
    useState<string | null>(null);

  /* =======================================================
     Resolve active date range
  ======================================================= */

  const filters: HabitHistoryFilters =
    preset === "custom"
      ? {
          ...customRange,
          habitId: selectedHabitId,
        }
      : getPresetFilters(
          preset,
          today,
          selectedHabitId
        );

  const {
    habits,
    items: availableItems,
    loading,
    error,
    refresh,
  } = useHabitHistory(filters);

  /* =======================================================
     Advanced filtering pipeline
  ======================================================= */

  const filteredHistory = useMemo(
    () =>
      buildFilteredHabitHistory(
        availableItems,
        advancedFilters,
        locale
      ),
    [availableItems, advancedFilters, locale]
  );

  const customCategories = useMemo(
    () =>
      getHabitHistoryCustomCategories(
        availableItems,
        locale
      ),
    [availableItems, locale]
  );

  const {
    items,
    days,
    summary,
    totalAvailableRecords,
    matchingRecords,
  } = filteredHistory;

  const hasAdvancedFilters =
    hasActiveHabitHistoryAdvancedFilters(
      advancedFilters
    );

  const mutations = useHabitHistoryMutations({
    onRefresh: refresh,
  });

  const interactionActive =
    mutations.selection !== null ||
    mutations.isMutating;

  const controlsDisabled =
    disabled || interactionActive;

  useEffect(() => {
    onInteractionChange?.(interactionActive);

    return () => {
      onInteractionChange?.(false);
    };
  }, [interactionActive, onInteractionChange]);

  const visibleDays = days.slice(
    0,
    visibleCount
  );

  const remainingCount = Math.max(
    0,
    days.length - visibleCount
  );

  const numberFormatter =
    new Intl.NumberFormat(locale);

  const allVisibleExpanded =
    visibleDays.length > 0 &&
    visibleDays.every((day) =>
      isDayExpanded(day.dateKey)
    );

  const allVisibleCollapsed =
    visibleDays.every((day) =>
      !isDayExpanded(day.dateKey)
    );

  const rangeLabel = formatHistoryRange(
    filters.startDate,
    filters.endDate,
    locale
  );

  const canNavigateForward =
    filters.endDate < today;

  const selectedHabit = habits.find(
    (habit) => habit.id === selectedHabitId
  );

  /* =======================================================
     Preset selection
  ======================================================= */

  function handlePresetChange(
    nextPreset: HistoryPreset
  ) {
    setFilterError(null);
    setVisibleCount(HISTORY_PAGE_SIZE);

    setRequestedCalendarMonth(null);
    setRequestedCalendarDate(null);

    if (nextPreset === "custom") {
      setCustomRange(filters);
      setDraftStartDate(filters.startDate);
      setDraftEndDate(filters.endDate);
    }

    setPreset(nextPreset);
  }

  /* =======================================================
     Apply custom date range
  ======================================================= */

  function handleApplyRange(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    const nextFilters: HabitHistoryFilters = {
      startDate: draftStartDate,
      endDate: draftEndDate,
      habitId: selectedHabitId,
    };

    try {
      validateHabitHistoryFilters(
        nextFilters,
        today
      );

      setCustomRange(nextFilters);
      setPreset("custom");
      setFilterError(null);
      setVisibleCount(HISTORY_PAGE_SIZE);

      setRequestedCalendarMonth(null);
      setRequestedCalendarDate(null);
    } catch (error) {
      setFilterError(
        error instanceof Error
          ? error.message
          : "Please select a valid date range."
      );
    }
  }

  /* =======================================================
     Navigate between date ranges
  ======================================================= */

  function handleNavigateRange(
    direction: -1 | 1
  ) {
    if (
      direction === 1 &&
      !canNavigateForward
    ) {
      return;
    }

    try {
      const rangeLength =
        Math.abs(
          getHabitDateDifference(
            filters.startDate,
            filters.endDate
          )
        ) + 1;

      const offset = rangeLength * direction;

      let nextStartDate = shiftHabitDate(
        filters.startDate,
        offset
      );

      let nextEndDate = shiftHabitDate(
        filters.endDate,
        offset
      );

      if (nextEndDate > today) {
        nextEndDate = today;

        nextStartDate = shiftHabitDate(
          today,
          -(rangeLength - 1)
        );
      }

      const nextFilters: HabitHistoryFilters = {
        startDate: nextStartDate,
        endDate: nextEndDate,
        habitId: selectedHabitId,
      };

      validateHabitHistoryFilters(
        nextFilters,
        today
      );

      setCustomRange(nextFilters);
      setDraftStartDate(nextStartDate);
      setDraftEndDate(nextEndDate);
      setPreset("custom");
      setVisibleCount(HISTORY_PAGE_SIZE);
      setFilterError(null);

      setRequestedCalendarMonth(null);
      setRequestedCalendarDate(null);
    } catch (error) {
      setFilterError(
        error instanceof Error
          ? error.message
          : "Unable to navigate to this date range."
      );
    }
  }

  /* =======================================================
     Habit filtering
  ======================================================= */

  function handleHabitChange(value: string) {
    setSelectedHabitId(value || null);
    setVisibleCount(HISTORY_PAGE_SIZE);
    setFilterError(null);
  }

  /* =======================================================
     Reset filters
  ======================================================= */

  function handleAdvancedFiltersChange(
    nextFilters: AdvancedFilters
  ) {
    if (controlsDisabled) {
      return;
    }

    setAdvancedFilters(nextFilters);
    setVisibleCount(HISTORY_PAGE_SIZE);
  }

  function handleClearAdvancedFilters() {
    handleAdvancedFiltersChange(
      createDefaultHabitHistoryAdvancedFilters()
    );
  }

  function handleResetFilters() {
    const defaults =
      createDefaultHabitHistoryFilters(today);

    setPreset("last-thirty");
    setSelectedHabitId(null);
    setAdvancedFilters(
      createDefaultHabitHistoryAdvancedFilters()
    );
    setCustomRange(defaults);
    setDraftStartDate(defaults.startDate);
    setDraftEndDate(defaults.endDate);
    setFilterError(null);
    setVisibleCount(HISTORY_PAGE_SIZE);

    setRequestedCalendarMonth(null);
    setRequestedCalendarDate(null);
  }

  function isDayExpanded(dateKey: string): boolean {
    return dayExpansion[dateKey] ?? (dateKey === today);
  }

  function handleToggleDay(dateKey: string) {
    setDayExpansion((previous) => ({
      ...previous,
      [dateKey]: !(previous[dateKey] ?? (dateKey === today)),
    }));
  }

  function handleSetVisibleDaysExpanded(expanded: boolean) {
    setDayExpansion((previous) => {
      const next = { ...previous };

      for (const day of visibleDays) {
        next[day.dateKey] = expanded;
      }

      return next;
    });
  }

  const summaryUnavailable =
    loading || error !== null;

  /* =======================================================
     Resolve calendar month and selected date
  ======================================================= */

  const calendarMonth =
    requestedCalendarMonth !== null &&
    doesHabitHistoryCalendarMonthOverlapRange(
      requestedCalendarMonth,
      filters
    )
      ? requestedCalendarMonth
      : getHabitMonthStart(filters.endDate);

  const calendar = useMemo(
    () => {
      if (
        viewMode !== "calendar" ||
        summaryUnavailable
      ) {
        return null;
      }

      return buildHabitHistoryCalendarMonth({
        month: calendarMonth,
        today,
        range: {
          startDate: filters.startDate,
          endDate: filters.endDate,
        },
        days,
      });
    },
    [
      viewMode,
      summaryUnavailable,
      calendarMonth,
      today,
      filters.startDate,
      filters.endDate,
      days,
    ]
  );

  const selectedCalendarDate =
    calendar === null
      ? null
      : resolveHabitHistoryCalendarSelectedDate(
          calendar,
          requestedCalendarDate
        );

  const selectedCalendarDay =
    calendar === null
      ? null
      : getHabitHistoryCalendarSelectedDay(
          calendar,
          days,
          selectedCalendarDate
        );

  const previousCalendarMonth =
    calendar === null
      ? null
      : getAdjacentHabitHistoryCalendarMonth(
          calendarMonth,
          -1,
          today
        );

  const nextCalendarMonth =
    calendar === null
      ? null
      : getAdjacentHabitHistoryCalendarMonth(
          calendarMonth,
          1,
          today
        );

  const canNavigateCalendarPrevious =
    previousCalendarMonth !== null &&
    doesHabitHistoryCalendarMonthOverlapRange(
      previousCalendarMonth,
      filters
    );

  const canNavigateCalendarNext =
    nextCalendarMonth !== null &&
    doesHabitHistoryCalendarMonthOverlapRange(
      nextCalendarMonth,
      filters
    );

  const canNavigateCalendarToday =
    today >= filters.startDate &&
    today <= filters.endDate &&
    selectedCalendarDate !== today;

  /* =======================================================
     Calendar interaction handlers
  ======================================================= */

  function handleHistoryViewChange(
    nextViewMode: HabitHistoryViewMode
  ) {
    if (controlsDisabled) {
      return;
    }

    setViewMode(nextViewMode);
  }

  function handleNavigateCalendar(
    direction: -1 | 1
  ) {
    if (
      controlsDisabled ||
      summaryUnavailable
    ) {
      return;
    }

    const nextMonth =
      direction === -1
        ? previousCalendarMonth
        : nextCalendarMonth;

    if (
      nextMonth === null ||
      !doesHabitHistoryCalendarMonthOverlapRange(
        nextMonth,
        filters
      )
    ) {
      return;
    }

    setRequestedCalendarMonth(nextMonth);
    setRequestedCalendarDate(null);
  }

  function handleNavigateCalendarToday() {
    if (
      controlsDisabled ||
      summaryUnavailable ||
      !canNavigateCalendarToday
    ) {
      return;
    }

    setRequestedCalendarMonth(
      getHabitMonthStart(today)
    );

    setRequestedCalendarDate(today);
  }

  function handleSelectCalendarDate(
    dateKey: string
  ) {
    if (
      controlsDisabled ||
      summaryUnavailable ||
      calendar === null
    ) {
      return;
    }

    const selectable =
      calendar.weeks.some((week) =>
        week.cells.some(
          (cell) =>
            cell.dateKey === dateKey &&
            cell.isSelectable
        )
      );

    if (!selectable) {
      return;
    }

    setRequestedCalendarMonth(
      calendar.monthStart
    );

    setRequestedCalendarDate(dateKey);
  }

  /* =======================================================
     Render history
  ======================================================= */

  if (mutations.editingItem) {
    const item = mutations.editingItem;

    return (
      <HabitHistoryEditForm
        key={item.record.id + ":" + item.record.version}
        item={item}
        locale={locale}
        onSubmit={mutations.submitEdit}
        onCancel={mutations.cancelSelection}
      />
    );
  }

  return (
    <section className="space-y-6">
      {/* History header */}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <History className="h-6 w-6" />
          </div>

          <div>
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
              Habit history
            </h2>

            <p className="mt-1 text-sm leading-relaxed text-muted">
              Every check-in is a step forward.
              Look back on the progress you have made.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={controlsDisabled || loading}
          onClick={refresh}
          className="inline-flex items-center gap-2 rounded-xl border border-primary/15 px-4 py-2.5 text-sm font-medium text-muted transition-colors hover:bg-primary/5 hover:text-primary disabled:opacity-50"
        >
          <RefreshCw
            className={`h-4 w-4 ${
              loading
                ? "motion-safe:animate-spin"
                : ""
            }`}
          />

          Refresh
        </button>
      </div>

      {/* Historical deletion confirmation */}

      {mutations.deletingItem && (
        <HabitHistoryDeleteDialog
          key={
            mutations.deletingItem.record.id +
            ":" +
            mutations.deletingItem.record.version
          }
          item={mutations.deletingItem}
          locale={locale}
          onConfirm={mutations.confirmDelete}
          onCancel={mutations.cancelSelection}
        />
      )}

      {/* Historical mutation feedback */}

      {mutations.notice && (
        <div
          role={
            mutations.notice.type === "warning"
              ? "alert"
              : "status"
          }
          className={
            "flex items-start gap-3 rounded-2xl border p-4 " +
            (mutations.notice.type === "warning"
              ? "border-amber-500/20 bg-amber-500/5"
              : "border-emerald-500/20 bg-emerald-500/5")
          }
        >
          <div
            className={
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl " +
              (mutations.notice.type === "warning"
                ? "bg-amber-500/10 text-amber-500"
                : "bg-emerald-500/10 text-emerald-500")
            }
          >
            {mutations.notice.type === "warning" ? (
              <AlertCircle className="h-5 w-5" />
            ) : (
              <CheckCircle2 className="h-5 w-5" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold">
              {mutations.notice.title}
            </h3>

            <p className="mt-1 wrap-break-word text-sm leading-relaxed text-muted">
              {mutations.notice.message}
            </p>
          </div>

          <button
            type="button"
            aria-label="Dismiss history notification"
            onClick={mutations.clearNotice}
            className="shrink-0 rounded-lg p-1 text-muted transition-colors hover:bg-current/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* History view navigation */}

      <HabitHistoryViewNavigation
        viewMode={viewMode}
        disabled={controlsDisabled}
        onChange={handleHistoryViewChange}
      />

      {/* History filters */}

      <div className="space-y-5 rounded-3xl border border-primary/10 bg-primary/2.5 p-4 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-primary" />

            <h3 className="font-semibold">
              Filter history
            </h3>
          </div>

          <button
            type="button"
            disabled={controlsDisabled}
            onClick={handleResetFilters}
            className="text-xs font-medium text-primary transition-opacity hover:opacity-70 disabled:opacity-50"
          >
            Reset filters
          </button>
        </div>

        {/* Date presets */}

        <div className="flex flex-wrap gap-2">
          {HISTORY_PRESETS.map((option) => (
            <button
              key={option.id}
              type="button"
              disabled={controlsDisabled}
              aria-pressed={preset === option.id}
              onClick={() =>
                handlePresetChange(option.id)
              }
              className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${
                preset === option.id
                  ? "border-primary/25 bg-primary/15 text-primary"
                  : "border-primary/10 text-muted hover:bg-primary/5 hover:text-primary"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        {/* Period navigation */}

        <div className="flex items-center justify-between gap-2 rounded-2xl border border-primary/10 bg-current/2.5 p-2 sm:gap-4">
          <button
            type="button"
            disabled={controlsDisabled}
            onClick={() =>
              handleNavigateRange(-1)
            }
            aria-label="Previous date range"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted transition-colors hover:bg-primary/10 hover:text-primary disabled:opacity-40"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <div className="min-w-0 flex-1 text-center">
            <div className="flex items-center justify-center gap-1.5 text-xs text-muted">
              <CalendarDays className="h-3.5 w-3.5" />

              Selected period
            </div>

            <p className="mt-1 text-xs font-medium sm:text-sm">
              {rangeLabel}
            </p>
          </div>

          <button
            type="button"
            disabled={
              controlsDisabled ||
              !canNavigateForward
            }
            onClick={() =>
              handleNavigateRange(1)
            }
            aria-label="Next date range"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted transition-colors hover:bg-primary/10 hover:text-primary disabled:opacity-40"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        {/* Custom date range */}

        {preset === "custom" && (
          <form
            onSubmit={handleApplyRange}
            className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto]"
          >
            <div className="min-w-0">
              <label
                htmlFor="habit-history-start"
                className="field-label"
              >
                From
              </label>

              <input
                id="habit-history-start"
                type="date"
                required
                disabled={controlsDisabled}
                value={draftStartDate}
                max={today}
                onChange={(event) => {
                  setDraftStartDate(
                    event.target.value
                  );

                  setFilterError(null);
                }}
                className="input-field w-full"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="habit-history-end"
                className="field-label"
              >
                To
              </label>

              <input
                id="habit-history-end"
                type="date"
                required
                disabled={controlsDisabled}
                value={draftEndDate}
                max={today}
                onChange={(event) => {
                  setDraftEndDate(
                    event.target.value
                  );

                  setFilterError(null);
                }}
                className="input-field w-full"
              />
            </div>

            <button
              type="submit"
              disabled={controlsDisabled}
              className="rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-on-primary transition-opacity hover:opacity-90 disabled:opacity-50 sm:col-span-2 lg:col-span-1"
            >
              Apply range
            </button>
          </form>
        )}

        {/* Habit selector */}

        <div className="max-w-md">
          <label
            htmlFor="habit-history-filter"
            className="field-label"
          >
            Habit
          </label>

          <select
            id="habit-history-filter"
            value={selectedHabitId ?? ""}
            disabled={controlsDisabled || loading}
            onChange={(event) =>
              handleHabitChange(
                event.target.value
              )
            }
            className="input-field w-full"
          >
            <option value="">
              All habits
            </option>

            {selectedHabitId &&
              !selectedHabit && (
                <option value={selectedHabitId}>
                  Selected habit
                </option>
              )}

            {habits.map((habit) => (
              <option
                key={habit.id}
                value={habit.id}
              >
                {habit.name}
                {habit.status !== "active"
                  ? ` (${habit.status})`
                  : ""}
              </option>
            ))}
          </select>

          <p className="mt-2 text-xs text-muted">
            Includes active, paused and archived
            habits.
          </p>
        </div>

        {/* Advanced history filters */}

        <HabitHistoryAdvancedFilters
          filters={advancedFilters}
          customCategories={customCategories}
          totalAvailableRecords={totalAvailableRecords}
          matchingRecords={matchingRecords}
          locale={locale}
          disabled={controlsDisabled}
          loading={loading}
          resultsAvailable={!summaryUnavailable}
          onChange={handleAdvancedFiltersChange}
        />

        {/* Filter validation */}

        {filterError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-danger/20 bg-danger/5 p-3 text-sm text-danger"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />

            <p className="wrap-break-word">
              {filterError}
            </p>
          </div>
        )}
      </div>

      {/* Summary cards */}

      {viewMode !== "by-habit" && (
        <div className="grid gap-3 sm:grid-cols-3">
          <HistorySummaryCard
            label={
              hasAdvancedFilters
                ? "Matching check-ins"
                : "Total check-ins"
            }
            value={
              summaryUnavailable
                ? null
                : summary.totalRecords
            }
            description={
              hasAdvancedFilters
                ? "Check-ins matching your selected filters"
                : "Check-ins recorded in this period"
            }
            icon={CheckCircle2}
            locale={locale}
          />

          <HistorySummaryCard
            label="Recorded days"
            value={
              summaryUnavailable
                ? null
                : summary.recordedDays
            }
            description={
              hasAdvancedFilters
                ? "Days containing matching check-ins"
                : "Days with at least one check-in"
            }
            icon={CalendarDays}
            locale={locale}
          />

          <HistorySummaryCard
            label="Habits tracked"
            value={
              summaryUnavailable
                ? null
                : summary.recordedHabits
            }
            description={
              hasAdvancedFilters
                ? "Different habits matching your filters"
                : "Different habits recorded"
            }
            icon={Target}
            locale={locale}
          />
        </div>
      )}

      {/* Loading state */}

      {loading && (
        <div
          role="status"
          className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-3xl border border-primary/10 bg-primary/2.5 p-6"
        >
          <Loader2 className="h-7 w-7 text-primary motion-safe:animate-spin" />

          <p className="text-sm text-muted">
            Loading your habit history...
          </p>
        </div>
      )}

      {/* Error state */}

      {!loading && error && (
        <div
          role="alert"
          className="space-y-4 rounded-3xl border border-danger/20 bg-danger/5 p-6"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />

            <div>
              <h3 className="font-semibold">
                Unable to load history
              </h3>

              <p className="mt-1 wrap-break-word text-sm text-muted">
                {error}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={controlsDisabled}
            onClick={refresh}
            className="inline-flex items-center gap-2 rounded-xl border border-primary/15 px-4 py-2 text-sm font-medium text-primary hover:bg-primary/5 disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" />

            Try again
          </button>
        </div>
      )}

      {/* Empty timeline history */}

      {viewMode === "timeline" &&
        !loading &&
        !error &&
        availableItems.length === 0 && (
          <div className="flex min-h-64 flex-col items-center justify-center rounded-3xl border border-dashed border-primary/20 p-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <History className="h-8 w-8" />
            </div>

            <h3 className="mt-4 text-lg font-semibold">
              No check-ins recorded
            </h3>

            <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
              There are no recorded check-ins for
              your selected habit and date range.
              Try choosing another period or
              recording a habit from the Today view.
            </p>

            <button
              type="button"
              disabled={controlsDisabled}
              onClick={handleResetFilters}
              className="mt-5 rounded-xl border border-primary/20 px-4 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
            >
              Reset all filters
            </button>
          </div>
        )}

      {/* No matching timeline results */}

      {viewMode === "timeline" &&
        !loading &&
        !error &&
        availableItems.length > 0 &&
        items.length === 0 && (
          <div className="flex min-h-64 flex-col items-center justify-center rounded-3xl border border-dashed border-primary/20 p-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Filter className="h-8 w-8" />
            </div>

            <h3 className="mt-4 text-lg font-semibold">
              No matching check-ins
            </h3>

            <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
              Your selected period contains recorded
              check-ins, but none match your current
              search and advanced filters.
            </p>

            <p className="mt-2 text-xs text-muted">
              {numberFormatter.format(totalAvailableRecords)}{" "}
              {totalAvailableRecords === 1
                ? "check-in is"
                : "check-ins are"}{" "}
              available before advanced filtering.
            </p>

            <button
              type="button"
              disabled={controlsDisabled}
              onClick={handleClearAdvancedFilters}
              className="mt-5 rounded-xl border border-primary/20 px-4 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
            >
              Clear search and advanced filters
            </button>
          </div>
        )}

      {/* History display preference */}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/10 bg-primary/2.5 p-3 sm:p-4">
        <div>
          <h3 className="text-sm font-semibold">
            Display layout
          </h3>

          <p className="mt-0.5 text-xs text-muted">
            Choose how your check-ins are displayed.
          </p>
        </div>

        <div
          role="group"
          aria-label="History display layout"
          className="inline-flex items-center gap-1 rounded-xl border border-primary/10 bg-current/2.5 p-1"
        >
          <button
            type="button"
            disabled={controlsDisabled}
            aria-pressed={displayMode === "compact"}
            onClick={() => setDisplayMode("compact")}
            className={
              "inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors disabled:opacity-50 " +
              (displayMode === "compact"
                ? "bg-primary/15 text-primary"
                : "text-muted hover:bg-primary/5 hover:text-primary")
            }
          >
            <List className="h-4 w-4" />

            Compact
          </button>

          <button
            type="button"
            disabled={controlsDisabled}
            aria-pressed={displayMode === "detailed"}
            onClick={() => setDisplayMode("detailed")}
            className={
              "inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors disabled:opacity-50 " +
              (displayMode === "detailed"
                ? "bg-primary/15 text-primary"
                : "text-muted hover:bg-primary/5 hover:text-primary")
            }
          >
            <LayoutGrid className="h-4 w-4" />

            Detailed
          </button>
        </div>
      </div>

      {/* Historical calendar */}

      {viewMode === "calendar" &&
        !summaryUnavailable &&
        calendar !== null && (
          <div className="space-y-5">
            <HabitHistoryCalendarGrid
              calendar={calendar}
              selectedDate={selectedCalendarDate}
              locale={locale}
              disabled={controlsDisabled}
              canNavigatePrevious={
                canNavigateCalendarPrevious
              }
              canNavigateNext={
                canNavigateCalendarNext
              }
              canNavigateToday={
                canNavigateCalendarToday
              }
              onNavigatePrevious={() =>
                handleNavigateCalendar(-1)
              }
              onNavigateNext={() =>
                handleNavigateCalendar(1)
              }
              onNavigateToday={
                handleNavigateCalendarToday
              }
              onSelectDate={
                handleSelectCalendarDate
              }
            />

            <HabitHistoryCalendarDay
              day={selectedCalendarDay}
              today={today}
              locale={locale}
              displayMode={displayMode}
              hasActiveFilters={
                hasAdvancedFilters ||
                selectedHabitId !== null
              }
              disabled={controlsDisabled}
              onEdit={mutations.openEdit}
              onDelete={mutations.openDelete}
            />
          </div>
        )}

      {/* Historical records grouped by habit */}

      {viewMode === "by-habit" &&
        !summaryUnavailable && (
          <HabitHistoryByHabit
            key={JSON.stringify([
              filters.startDate,
              filters.endDate,
              selectedHabitId,
            ])}
            items={items}
            today={today}
            locale={locale}
            displayMode={displayMode}
            recordSortOrder={
              advancedFilters.sortOrder
            }
            hasActiveFilters={
              hasAdvancedFilters ||
              selectedHabitId !== null
            }
            disabled={controlsDisabled}
            onEdit={mutations.openEdit}
            onDelete={mutations.openDelete}
          />
        )}

      {/* Historical timeline */}

      {viewMode === "timeline" &&
        !loading &&
        !error &&
        visibleDays.length > 0 && (
          <div className="space-y-5">
            {/* Timeline heading */}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold">
                  {hasAdvancedFilters
                    ? "Matching check-ins"
                    : "Your check-ins"}
                </h3>

                <p className="mt-1 text-xs text-muted">
                  Showing {numberFormatter.format(visibleDays.length)} of{" "}
                  {numberFormatter.format(days.length)}{" "}
                  {hasAdvancedFilters
                    ? "matching days"
                    : "recorded days"}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={
                    controlsDisabled ||
                    allVisibleExpanded
                  }
                  onClick={() =>
                    handleSetVisibleDaysExpanded(true)
                  }
                  className="rounded-lg border border-primary/10 px-3 py-2 text-xs font-medium text-primary transition-colors hover:bg-primary/5 disabled:opacity-40"
                >
                  Expand all
                </button>

                <button
                  type="button"
                  disabled={
                    controlsDisabled ||
                    allVisibleCollapsed
                  }
                  onClick={() =>
                    handleSetVisibleDaysExpanded(false)
                  }
                  className="rounded-lg border border-primary/10 px-3 py-2 text-xs font-medium text-primary transition-colors hover:bg-primary/5 disabled:opacity-40"
                >
                  Collapse all
                </button>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-muted">
              {displayMode === "compact"
                ? "Select a date to view its check-ins, then select an individual check-in to explore its details."
                : "Select a date to explore its detailed check-in cards."}
              {" "}Older dates are collapsed by default.
            </p>

            {/* Month headings and collapsible dates */}

            <div className="space-y-3">
              {visibleDays.map((day, index) => {
                const monthKey =
                  day.dateKey.slice(0, 7);

                const previousMonth =
                  index > 0
                    ? visibleDays[index - 1].dateKey.slice(0, 7)
                    : null;

                const showMonthHeading =
                  monthKey !== previousMonth;

                return (
                  <div
                    key={day.dateKey}
                    className="space-y-3"
                  >
                    {showMonthHeading && (
                      <div className="flex items-center gap-3 pt-3">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
                          {formatHistoryMonth(
                            monthKey,
                            locale
                          )}
                        </h4>

                        <div className="h-px flex-1 bg-primary/10" />
                      </div>
                    )}

                    <HabitHistoryDayGroup
                      day={day}
                      today={today}
                      locale={locale}
                      displayMode={displayMode}
                      expanded={isDayExpanded(day.dateKey)}
                      disabled={controlsDisabled}
                      onToggle={() =>
                        handleToggleDay(day.dateKey)
                      }
                      onEdit={mutations.openEdit}
                      onDelete={mutations.openDelete}
                    />
                  </div>
                );
              })}
            </div>

            {/* Date pagination */}

            {remainingCount > 0 && (
              <div className="flex flex-col items-center gap-2 border-t border-primary/10 pt-6">
                <button
                  type="button"
                  disabled={controlsDisabled}
                  onClick={() =>
                    setVisibleCount(
                      (previous) =>
                        previous + HISTORY_PAGE_SIZE
                    )
                  }
                  className="inline-flex items-center gap-2 rounded-xl border border-primary/20 px-5 py-3 text-sm font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
                >
                  <ChevronDown className="h-4 w-4" />

                  Show more days
                </button>

                <p className="text-xs text-muted">
                  {numberFormatter.format(remainingCount)} more{" "}
                  {remainingCount === 1
                    ? "recorded day"
                    : "recorded days"}{" "}
                  available
                </p>
              </div>
            )}

            {visibleCount > HISTORY_PAGE_SIZE && (
              <div className="flex justify-center">
                <button
                  type="button"
                  disabled={controlsDisabled}
                  onClick={() =>
                    setVisibleCount(HISTORY_PAGE_SIZE)
                  }
                  className="text-xs font-medium text-primary transition-opacity hover:opacity-70 disabled:opacity-50"
                >
                  Show fewer days
                </button>
              </div>
            )}

            {remainingCount === 0 && (
              <p className="border-t border-primary/10 pt-5 text-center text-xs text-muted">
                {hasAdvancedFilters
                  ? "You have reached the end of your matching results."
                  : "You have reached the end of this history period."}
              </p>
            )}
          </div>
        )}
    </section>
  );
}

/* =========================================================
   Public history component
========================================================= */

export default function HabitsHistory(
  props: HabitsHistoryProps
) {
  const {
    dateKey,
    locale,
  } = useRegionalClock();

  if (!dateKey) {
    return (
      <div
        role="status"
        className="flex min-h-48 items-center justify-center gap-3 rounded-3xl border border-primary/10"
      >
        <Loader2 className="h-5 w-5 text-primary motion-safe:animate-spin" />

        <span className="text-sm text-muted">
          Preparing habit history...
        </span>
      </div>
    );
  }

  return (
    <HistoryContent
      {...props}
      today={dateKey}
      locale={locale}
    />
  );
}