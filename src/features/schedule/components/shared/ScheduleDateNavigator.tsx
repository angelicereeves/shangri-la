"use client";

import { useId } from "react";

import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from "lucide-react";

import {
  useScheduleSelection,
} from "@/features/schedule/hooks/useScheduleSelection";

import type { DateKey } from "@/types/common";

/* =========================================================
   Date formatting
========================================================= */

function formatDate(
  dateKey: DateKey,
  options: Intl.DateTimeFormatOptions
): string {
  return new Intl.DateTimeFormat(
    undefined,
    {
      ...options,
      timeZone: "UTC",
    }
  ).format(
    new Date(`${dateKey}T12:00:00Z`)
  );
}

function formatWeekRange(
  startDate: DateKey,
  endDate: DateKey
): string {
  const formatter = new Intl.DateTimeFormat(
    undefined,
    {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }
  );

  return formatter.formatRange(
    new Date(`${startDate}T12:00:00Z`),
    new Date(`${endDate}T12:00:00Z`)
  );
}

/* =========================================================
   Navigation button
========================================================= */

interface NavigationButtonProps {
  direction: "previous" | "next";

  label: string;

  onClick: () => void;

  disabled?: boolean;
}

function NavigationButton({
  direction,
  label,
  onClick,
  disabled = false,
}: NavigationButtonProps) {
  const Icon =
    direction === "previous"
      ? ChevronLeft
      : ChevronRight;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="
        inline-flex h-11 w-11 shrink-0
        items-center justify-center
        rounded-xl
        border border-border
        bg-surface-secondary
        text-foreground

        transition-colors duration-200

        hover:border-primary/30
        hover:bg-primary/10
        hover:text-primary

        focus-visible:outline-2
        focus-visible:outline-offset-2
        focus-visible:outline-primary

        disabled:cursor-not-allowed
        disabled:opacity-40

        motion-reduce:transition-none
      "
    >
      <Icon
        size={21}
        strokeWidth={1.8}
        aria-hidden="true"
      />
    </button>
  );
}

/* =========================================================
   Date navigator
========================================================= */

export default function ScheduleDateNavigator() {
  const dateInputId = useId();

  /* =======================================================
     Schedule selection
  ======================================================= */

  const {
    enabled,

    activeView,

    selectedDate,
    today,

    weekStartDate,
    weekEndDate,

    isToday,
    isPast,
    isFuture,

    isCurrentWeek,
    isCurrentMonth,

    selectDate,

    goToToday,
    goToPrevious,
    goToNext,
  } = useScheduleSelection();

  /* =======================================================
     View configuration
  ======================================================= */

  const isWeeklyView =
    activeView === "weekly";

  const isHistoryView =
    activeView === "history";

  const isCurrentPeriod =
    isWeeklyView
      ? isCurrentWeek
      : isHistoryView
        ? isCurrentMonth
        : isToday;

  const periodLabel =
    isWeeklyView
      ? "week"
      : isHistoryView
        ? "month"
        : "day";

  const returnLabel =
    isWeeklyView
      ? "This week"
      : isHistoryView
        ? "This month"
        : "Today";

  /* =======================================================
     Date presentation
  ======================================================= */

  const heading =
    isWeeklyView
      ? formatWeekRange(
          weekStartDate,
          weekEndDate
        )
      : isHistoryView
        ? formatDate(selectedDate, {
            month: "long",
            year: "numeric",
          })
        : formatDate(selectedDate, {
            weekday: "long",
            month: "long",
            day: "numeric",
          });

  const subtitle =
    isWeeklyView
      ? "Weekly schedule"
      : isHistoryView
        ? "Schedule history"
        : formatDate(selectedDate, {
            year: "numeric",
          });

  /* =======================================================
     Period status
  ======================================================= */

  const statusLabel =
    isWeeklyView
      ? isCurrentWeek
        ? "Current week"
        : "Selected week"
      : isHistoryView
        ? isCurrentMonth
          ? "Current month"
          : "Selected month"
        : isToday
          ? "Today"
          : isPast
            ? "Past date"
            : isFuture
              ? "Upcoming"
              : "Selected date";

  /* =======================================================
     Date selection
  ======================================================= */

  function handleDateChange(value: string): void {
    if (!value) {
      return;
    }

    selectDate(value as DateKey);
  }

  /* =======================================================
     Unsupported navigation views
  ======================================================= */

  if (activeView === "templates") {
    return null;
  }

  /* =======================================================
     Navigator layout
  ======================================================= */

  return (
    <section
      aria-label="Schedule date navigation"
      className="
        rounded-2xl
        border border-border
        bg-surface
        p-4 shadow-sm
        sm:p-4
      "
    >
      <div
        className="
          flex flex-col gap-3
          lg:flex-row
          lg:items-center
          lg:justify-between
        "
      >
        {/* ================================================
            Date information
        ================================================ */}

        <div
          className="
            flex min-w-0
            items-center gap-3
          "
        >
          {/* Calendar icon */}

          <div
            className="
              hidden h-14 w-14 shrink-0
              items-center justify-center
              rounded-2xl
              border border-primary/15
              bg-primary/10
              text-primary
              sm:flex
            "
          >
            <CalendarDays
              size={26}
              strokeWidth={1.7}
              aria-hidden="true"
            />
          </div>

          {/* Selected period */}

          <div
            aria-live="polite"
            aria-atomic="true"
            className="min-w-0"
          >
            <div
              className="
                mb-1 flex flex-wrap
                items-center gap-2
              "
            >
              <span
                className="
                  text-xs font-medium
                  text-muted
                "
              >
                {subtitle}
              </span>

              {/* Status badge */}

              <span
                className={`
                  inline-flex items-center gap-1.5
                  rounded-full border
                  px-2.5 py-1
                  text-[10px] font-semibold
                  uppercase tracking-wide

                  ${
                    isCurrentPeriod
                      ? `
                        border-primary/20
                        bg-primary/10
                        text-primary
                      `
                      : `
                        border-border
                        bg-surface-secondary
                        text-muted
                      `
                  }
                `}
              >
                <span
                  aria-hidden="true"
                  className={`
                    h-1.5 w-1.5 rounded-full

                    ${
                      isCurrentPeriod
                        ? "bg-primary"
                        : "bg-muted"
                    }
                  `}
                />

                {statusLabel}
              </span>
            </div>

            <h2
              className="
                font-display
                text-xl font-semibold
                leading-tight tracking-tight
                text-foreground
                sm:text-2xl
              "
            >
              {heading}
            </h2>
          </div>
        </div>

        {/* ================================================
            Navigation controls
        ================================================ */}

        <div
          className="
            flex flex-col gap-3
            sm:flex-row
            sm:items-center
            sm:justify-between
            lg:justify-end
          "
        >
          {/* Previous, date picker, and next */}

          <div
            className="
              flex min-w-0
              items-center gap-2
            "
          >
            <NavigationButton
              direction="previous"
              label={`Previous ${periodLabel}`}
              onClick={goToPrevious}
              disabled={!enabled}
            />

            {/* Native calendar input */}

            <div className="min-w-0 flex-1">
              <label
                htmlFor={dateInputId}
                className="sr-only"
              >
                Select schedule date
              </label>

              <input
                id={dateInputId}
                type="date"
                value={selectedDate}
                disabled={!enabled}
                onChange={(event) => {
                  handleDateChange(
                    event.currentTarget.value
                  );
                }}
                className="
                  block h-11
                  w-full min-w-0
                  rounded-xl
                  border border-border
                  bg-surface-secondary
                  px-3
                  text-sm font-medium
                  text-foreground

                  transition-colors

                  hover:border-primary/30

                  focus-visible:outline-2
                  focus-visible:outline-offset-2
                  focus-visible:outline-primary

                  disabled:cursor-not-allowed
                  disabled:opacity-40

                  motion-reduce:transition-none

                  sm:w-40
                "
              />
            </div>

            <NavigationButton
              direction="next"
              label={`Next ${periodLabel}`}
              onClick={goToNext}
              disabled={!enabled}
            />
          </div>

          {/* Return to current period */}

          <button
            type="button"
            onClick={goToToday}
            disabled={
              !enabled || isCurrentPeriod
            }
            aria-label={
              `Return to ${returnLabel.toLowerCase()}`
            }
            className="
              inline-flex min-h-11
              shrink-0 items-center
              justify-center gap-2
              rounded-xl
              border border-primary/20
              bg-primary/10
              px-4 py-2.5
              text-sm font-semibold
              text-primary

              transition-colors duration-200

              hover:bg-primary/20

              focus-visible:outline-2
              focus-visible:outline-offset-2
              focus-visible:outline-primary

              disabled:cursor-default
              disabled:opacity-50

              motion-reduce:transition-none
            "
          >
            <RotateCcw
              size={15}
              strokeWidth={1.8}
              aria-hidden="true"
            />

            {returnLabel}
          </button>
        </div>
      </div>

      {/* Current regional date for assistive technology */}

      <span className="sr-only">
        Current date:{" "}
        {formatDate(today, {
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
        })}
      </span>
    </section>
  );
}