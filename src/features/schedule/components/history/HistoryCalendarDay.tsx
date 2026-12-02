"use client";

import {
  CheckCircle2,
  LockKeyhole,
  Minus,
} from "lucide-react";

import {
  getHistoryCalendarDayDescription,
} from "@/features/schedule/utils/historyCalendar";

import type {
  HistoryCalendarDayInformation,
} from "@/features/schedule/utils/historyCalendar";

import type {
  DateKey,
} from "@/types/common";

/* =========================================================
   Component props
========================================================= */

interface Props {
  day: HistoryCalendarDayInformation;

  selected?: boolean;

  onSelect: (
    dateKey: DateKey
  ) => void;
}

/* =========================================================
   Completion appearance
========================================================= */

function getCompletionAppearance(
  percentage: number | null
): {
  text: string;
  background: string;
  progress: string;
} {
  if (percentage === null) {
    return {
      text: "text-muted",

      background:
        "bg-surface-secondary",

      progress:
        "bg-muted",
    };
  }

  if (percentage >= 100) {
    return {
      text: "text-success",

      background:
        "bg-success/10",

      progress:
        "bg-success",
    };
  }

  if (percentage > 0) {
    return {
      text: "text-primary",

      background:
        "bg-primary/10",

      progress:
        "bg-primary",
    };
  }

  return {
    text: "text-muted",

    background:
      "bg-surface-secondary",

    progress:
      "bg-muted",
  };
}

/* =========================================================
   History calendar day
========================================================= */

export default function HistoryCalendarDay({
  day,
  selected = false,
  onSelect,
}: Props) {
  const {
    dateKey,
    dayNumber,
    isToday,
    isFinalized,
    state,
    completionPercentage,
    historyDay,
  } = day;

  const appearance =
    getCompletionAppearance(
      completionPercentage
    );

  const accessibleDescription =
    getHistoryCalendarDayDescription(
      day
    );

  const selectable =
    historyDay !== null;

  /* =======================================================
     Adjacent month
  ======================================================= */

  if (state === "outside-month") {
    return (
      <div
        aria-hidden="true"
        className="flex min-h-16 min-w-0 items-start justify-center rounded-xl p-2 text-xs text-muted/40 sm:min-h-24 sm:justify-start sm:p-3 sm:text-sm"
      >
        {dayNumber}
      </div>
    );
  }

  /* =======================================================
     Future date
  ======================================================= */

  if (state === "future") {
    return (
      <div
        aria-label={
          accessibleDescription
        }
        className="flex min-h-16 min-w-0 flex-col items-center gap-2 rounded-xl border border-transparent bg-surface-secondary/30 p-2 text-muted/50 sm:min-h-24 sm:items-start sm:p-3"
      >
        <span className="text-xs font-medium sm:text-sm">
          {dayNumber}
        </span>

        <span className="hidden text-[10px] sm:block">
          Upcoming
        </span>
      </div>
    );
  }

  /* =======================================================
     History not loaded
  ======================================================= */

  if (state === "unknown") {
    return (
      <div
        aria-label={
          accessibleDescription
        }
        className="flex min-h-16 min-w-0 flex-col items-center gap-2 rounded-xl border border-border/50 p-2 text-muted sm:min-h-24 sm:items-start sm:p-3"
      >
        <span className="text-xs font-medium sm:text-sm">
          {dayNumber}
        </span>

        <div className="h-2 w-5 animate-pulse rounded-full bg-surface-secondary sm:w-10 motion-reduce:animate-none" />
      </div>
    );
  }

  /* =======================================================
     Unrecorded date
  ======================================================= */

  if (state === "unrecorded") {
    return (
      <div
        aria-label={
          accessibleDescription
        }
        title={
          accessibleDescription
        }
        className={[
          "flex min-h-16 min-w-0 flex-col items-center justify-between gap-2 rounded-xl border border-dashed border-border p-2 sm:min-h-24 sm:items-start sm:p-3",

          isToday
            ? "border-primary/60"
            : "",
        ].join(" ")}
      >
        <span
          className={[
            "flex size-6 items-center justify-center rounded-full text-xs font-medium sm:size-7 sm:text-sm",

            isToday
              ? "bg-primary/15 font-bold text-primary"
              : "text-muted",
          ].join(" ")}
        >
          {dayNumber}
        </span>

        <Minus
          size={13}
          className="text-muted/60 sm:hidden"
          aria-hidden="true"
        />

        <span className="hidden text-[10px] text-muted sm:block">
          No record
        </span>
      </div>
    );
  }

  /* =======================================================
     Recorded date
  ======================================================= */

  return (
    <button
      type="button"
      disabled={!selectable}
      aria-label={
        accessibleDescription
      }
      aria-pressed={selected}
      aria-current={
        isToday
          ? "date"
          : undefined
      }
      title={
        accessibleDescription
      }
      onClick={() =>
        onSelect(dateKey)
      }
      className={[
        "group relative flex min-h-16 min-w-0 flex-col justify-between gap-2 rounded-xl border p-1.5 text-left transition-colors duration-200 sm:min-h-24 sm:p-3",

        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",

        "hover:border-primary/50 hover:bg-primary/15",

        "motion-reduce:transition-none",

        appearance.background,

        selected
          ? "border-primary ring-2 ring-primary/30"
          : isToday
            ? "border-primary/60"
            : "border-transparent",
      ].join(" ")}
    >
      {/* =================================================
          Date and status
      ================================================= */}

      <div className="flex min-w-0 items-center justify-center gap-1 sm:justify-between">
        <span
          className={[
            "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold sm:size-7 sm:text-sm",

            isToday
              ? "bg-primary/20 text-primary"
              : "text-foreground",
          ].join(" ")}
        >
          {dayNumber}
        </span>

        {isFinalized ? (
          <LockKeyhole
            size={12}
            className="hidden shrink-0 text-muted sm:block"
            aria-hidden="true"
          />
        ) : completionPercentage === 100 ? (
          <CheckCircle2
            size={15}
            className="hidden shrink-0 text-success sm:block"
            aria-hidden="true"
          />
        ) : null}
      </div>

      {/* =================================================
          Completion information
      ================================================= */}

      <div className="min-w-0 space-y-1.5">
        <div className="flex items-center justify-center gap-1 sm:justify-between">
          <span
            className={[
              "text-[10px] font-bold tabular-nums sm:text-sm",

              appearance.text,
            ].join(" ")}
          >
            {completionPercentage === null
              ? "N/A"
              : `${completionPercentage}%`}
          </span>

          {isFinalized && (
            <LockKeyhole
              size={10}
              className="shrink-0 text-muted sm:hidden"
              aria-hidden="true"
            />
          )}

          <span className="hidden text-[10px] text-muted lg:inline">
            {completionPercentage === null
              ? ""
              : "Complete"}
          </span>
        </div>

        {completionPercentage !== null ? (
          <div
            aria-hidden="true"
            className="h-1 overflow-hidden rounded-full bg-border/60 sm:h-1.5"
          >
            <div
              className={[
                "h-full rounded-full",

                appearance.progress,
              ].join(" ")}
              style={{
                width: `${completionPercentage}%`,
              }}
            />
          </div>
        ) : (
          <div className="h-1 rounded-full bg-border/60 sm:h-1.5" />
        )}
      </div>
    </button>
  );
}