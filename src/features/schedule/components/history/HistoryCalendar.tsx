"use client";

import {
  useMemo,
} from "react";

import {
  CalendarDays,
  LockKeyhole,
  Info,
} from "lucide-react";

import {
  buildHistoryCalendar,
  getHistoryCalendarWeekdays,
  formatHistoryDate,
} from "@/features/schedule/utils/historyCalendar";

import type {
  ScheduleHistoryDay,
} from "@/features/schedule/hooks/useScheduleHistory";

import type {
  DateKey,
  DayOfWeek,
} from "@/types/common";

import HistoryCalendarDay from "./HistoryCalendarDay";

/* =========================================================
   Component props
========================================================= */

interface Props {
  monthStartDate: DateKey;

  monthEndDate: DateKey;

  today: DateKey;

  weekStartsOn?: DayOfWeek;

  days: readonly ScheduleHistoryDay[];

  unrecordedDates: readonly DateKey[];

  selectedDate?: DateKey | null;

  onSelectDate: (
    dateKey: DateKey
  ) => void;
}

/* =========================================================
   Calendar legend item
========================================================= */

interface LegendItemProps {
  label: string;

  className: string;
}

function LegendItem({
  label,
  className,
}: LegendItemProps) {
  return (
    <div className="inline-flex items-center gap-2">
      <span
        aria-hidden="true"
        className={[
          "size-3 shrink-0 rounded-sm",

          className,
        ].join(" ")}
      />

      <span className="text-xs text-muted">
        {label}
      </span>
    </div>
  );
}

/* =========================================================
   History calendar
========================================================= */

export default function HistoryCalendar({
  monthStartDate,
  monthEndDate,
  today,
  weekStartsOn = "monday",
  days,
  unrecordedDates,
  selectedDate = null,
  onSelectDate,
}: Props) {
  /* =======================================================
     Calendar information
  ======================================================= */

  const calendar = useMemo(
    () =>
      buildHistoryCalendar({
        monthStartDate,

        monthEndDate,

        today,

        weekStartsOn,

        days,

        unrecordedDates,
      }),
    [
      monthStartDate,
      monthEndDate,
      today,
      weekStartsOn,
      days,
      unrecordedDates,
    ]
  );

  const weekdays = useMemo(
    () =>
      getHistoryCalendarWeekdays(
        weekStartsOn
      ),
    [weekStartsOn]
  );

  const monthLabel =
    formatHistoryDate(
      monthStartDate,
      {
        month: "long",
        year: "numeric",
      }
    );

  /* =======================================================
     Calendar statistics
  ======================================================= */

  const recordedDays =
    calendar.filter(
      (day) =>
        day.historyDay !== null
    ).length;

  const fullyCompletedDays =
    calendar.filter(
      (day) =>
        day.completionPercentage === 100
    ).length;

  const finalizedDays =
    calendar.filter(
      (day) =>
        day.isFinalized
    ).length;

  const isFutureMonth =
    monthStartDate > today;

  /* =======================================================
     Render
  ======================================================= */

  return (
    <section
      aria-labelledby="history-calendar-heading"
      className="min-w-0 space-y-5 rounded-3xl border border-border bg-surface p-3 sm:p-5 lg:p-6"
    >
      {/* =================================================
          Calendar heading
      ================================================= */}

      <header className="flex flex-col gap-4 px-1 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <CalendarDays
              size={22}
              aria-hidden="true"
            />
          </div>

          <div className="min-w-0 space-y-1">
            <h3
              id="history-calendar-heading"
              className="text-lg font-semibold text-foreground sm:text-xl"
            >
              Monthly calendar
            </h3>

            <p className="text-xs leading-relaxed text-muted sm:text-sm">
              Explore your recorded
              progress throughout{" "}
              {monthLabel}.
            </p>
          </div>
        </div>

        <span className="self-start rounded-full border border-border bg-surface-secondary px-3 py-1.5 text-xs font-medium text-muted">
          {recordedDays} recorded{" "}
          {recordedDays === 1
            ? "day"
            : "days"}
        </span>
      </header>

      {/* =================================================
          Calendar summary
      ================================================= */}

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="min-w-0 rounded-xl bg-surface-secondary p-3 sm:p-4">
          <p className="text-[10px] leading-relaxed text-muted sm:text-xs">
            Recorded days
          </p>

          <p className="mt-1 text-xl font-bold tabular-nums text-foreground sm:text-2xl">
            {recordedDays}
          </p>
        </div>

        <div className="min-w-0 rounded-xl bg-success/10 p-3 sm:p-4">
          <p className="text-[10px] leading-relaxed text-muted sm:text-xs">
            100% completion
          </p>

          <p className="mt-1 text-xl font-bold tabular-nums text-success sm:text-2xl">
            {fullyCompletedDays}
          </p>
        </div>

        <div className="min-w-0 rounded-xl bg-surface-secondary p-3 sm:p-4">
          <p className="text-[10px] leading-relaxed text-muted sm:text-xs">
            Finalized days
          </p>

          <p className="mt-1 text-xl font-bold tabular-nums text-foreground sm:text-2xl">
            {finalizedDays}
          </p>
        </div>
      </div>

      {/* =================================================
          Calendar
      ================================================= */}

      <div
        aria-label={`${monthLabel} history calendar`}
        className="min-w-0 space-y-2"
      >
        {/* ===============================================
            Weekday headings
        =============================================== */}

        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {weekdays.map((day) => (
            <div
              key={day.id}
              className="min-w-0 py-2 text-center text-[10px] font-semibold uppercase tracking-wide text-muted sm:text-xs"
            >
              {day.label}
            </div>
          ))}
        </div>

        {/* ===============================================
            Calendar cells
        =============================================== */}

        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {calendar.map((day) => (
            <HistoryCalendarDay
              key={day.dateKey}
              day={day}
              selected={
                selectedDate ===
                day.dateKey
              }
              onSelect={
                onSelectDate
              }
            />
          ))}
        </div>
      </div>

      {/* =================================================
          Calendar legend
      ================================================= */}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-border pt-4">
        <LegendItem
          label="100% complete"
          className="border border-success/30 bg-success/20"
        />

        <LegendItem
          label="Some completion"
          className="border border-primary/30 bg-primary/20"
        />

        <LegendItem
          label="0% or not applicable"
          className="border border-border bg-surface-secondary"
        />

        <LegendItem
          label="Unrecorded"
          className="border border-dashed border-muted/60"
        />

        <LegendItem
          label="Upcoming"
          className="bg-surface-secondary/50"
        />

        <div className="inline-flex items-center gap-2">
          <LockKeyhole
            size={13}
            className="text-muted"
            aria-hidden="true"
          />

          <span className="text-xs text-muted">
            Finalized
          </span>
        </div>
      </div>

      {/* =================================================
          Calendar guidance
      ================================================= */}

      <div className="flex items-start gap-2.5 rounded-xl bg-surface-secondary p-3">
        <Info
          size={16}
          className="mt-0.5 shrink-0 text-primary"
          aria-hidden="true"
        />

        <p className="text-xs leading-relaxed text-muted">
          {isFutureMonth
            ? "This month has not started yet. Historical records will appear as your schedules are recorded."
            : recordedDays === 0
              ? "No saved schedule records are available in this month yet. Unrecorded days are not counted as unsuccessful days."
              : "Select a recorded day to explore its original activities, completion statistics and daily notes. Later routine changes do not replace its saved historical snapshot."}
        </p>
      </div>
    </section>
  );
}