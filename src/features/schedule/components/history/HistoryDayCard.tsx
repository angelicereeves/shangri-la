"use client";

import {
  CalendarDays,
  CheckCircle2,
  Clock3,
  Timer,
  LockKeyhole,
  NotebookPen,
  ArrowRight,
  CircleDashed,
} from "lucide-react";

import {
  formatHistoryDate,
  getHistoryCompletionPercentage,
} from "@/features/schedule/utils/historyCalendar";

import {
  formatScheduleDuration,
} from "@/features/schedule/utils/statistics";

import type {
  ScheduleHistoryDay,
} from "@/features/schedule/hooks/useScheduleHistory";

import type {
  DateKey,
} from "@/types/common";

/* =========================================================
   Component props
========================================================= */

interface Props {
  day: ScheduleHistoryDay;

  selected?: boolean;

  onSelect: (dateKey: DateKey) => void;
}

/* =========================================================
   Routine name
========================================================= */

function getRoutineName(
  day: ScheduleHistoryDay
): string {
  if (day.record.templateName) {
    return day.record.templateName;
  }

  switch (day.record.source) {
    case "custom":
      return "Custom schedule";

    case "override":
      return "Customized routine";

    case "template":
      return "Saved routine";

    case "empty":
      return "Empty schedule";

    default:
      return "Daily schedule";
  }
}

/* =========================================================
   Completion appearance
========================================================= */

function getCompletionAppearance(
  completion: number | null
) {
  if (completion === null) {
    return {
      text: "text-muted",
      background: "bg-surface-secondary",
      progress: "bg-muted",
    };
  }

  if (completion === 100) {
    return {
      text: "text-success",
      background: "bg-success/10",
      progress: "bg-success",
    };
  }

  if (completion > 0) {
    return {
      text: "text-primary",
      background: "bg-primary/10",
      progress: "bg-primary",
    };
  }

  return {
    text: "text-muted",
    background: "bg-surface-secondary",
    progress: "bg-muted",
  };
}

/* =========================================================
   Activity count
========================================================= */

interface ActivityCountProps {
  label: string;

  count: number;

  colorClassName?: string;
}

function ActivityCount({
  label,
  count,
  colorClassName = "text-foreground",
}: ActivityCountProps) {
  return (
    <div className="min-w-0 rounded-xl bg-surface-secondary p-3">
      <p
        className={[
          "text-xl font-semibold tabular-nums",
          colorClassName,
        ].join(" ")}
      >
        {count}
      </p>

      <p className="mt-1 text-xs leading-relaxed text-muted">
        {label}
      </p>
    </div>
  );
}

/* =========================================================
   Historical day card
========================================================= */

export default function HistoryDayCard({
  day,
  selected = false,
  onSelect,
}: Props) {
  const {
    dateKey,
    record,
    statistics,
    hasProgress,
    isFinalized,
  } = day;

  const completion =
    getHistoryCompletionPercentage(day);

  const appearance =
    getCompletionAppearance(completion);

  const routineName =
    getRoutineName(day);

  const notes =
    record.notes?.trim();

  const remainingActivities =
    statistics.pendingActivities +
    statistics.inProgressActivities;

  return (
    <article
      className={[
        "flex min-w-0 flex-col overflow-hidden rounded-3xl border bg-surface transition-colors duration-200",

        selected
          ? "border-primary ring-2 ring-primary/20"
          : "border-border",

        "motion-reduce:transition-none",
      ].join(" ")}
    >
      {/* =================================================
          Completion accent
      ================================================= */}

      <div
        aria-hidden="true"
        className="h-1.5 bg-surface-secondary"
      >
        <div
          className={[
            "h-full",
            appearance.progress,
          ].join(" ")}
          style={{
            width: `${completion ?? 0}%`,
          }}
        />
      </div>

      <div className="flex flex-1 flex-col gap-5 p-5">

        {/* ===============================================
            Date and record status
        =============================================== */}

        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <CalendarDays
                size={23}
                aria-hidden="true"
              />
            </div>

            <div className="min-w-0">
              <h4 className="font-semibold text-foreground">
                {formatHistoryDate(dateKey, {
                  weekday: "long",
                  month: "short",
                  day: "numeric",
                })}
              </h4>

              <p className="mt-0.5 text-xs text-muted">
                {formatHistoryDate(dateKey, {
                  year: "numeric",
                })}
              </p>
            </div>
          </div>

          {isFinalized ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-success/20 bg-success/10 px-2.5 py-1 text-xs font-medium text-success">
              <LockKeyhole
                size={12}
                aria-hidden="true"
              />

              Finalized
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-secondary px-2.5 py-1 text-xs font-medium text-muted">
              <CircleDashed
                size={12}
                aria-hidden="true"
              />

              Unfinished
            </span>
          )}
        </header>

        {/* ===============================================
            Original routine
        =============================================== */}

        <div className="min-w-0">
          <p className="text-xs font-medium text-muted">
            Saved routine
          </p>

          <h5 className="mt-1 break-words text-lg font-semibold text-foreground">
            {routineName}
          </h5>

          {record.templateVersion !== undefined && (
            <p className="mt-1 text-xs text-muted">
              Routine version {record.templateVersion}
            </p>
          )}
        </div>

        {/* ===============================================
            Completion summary
        =============================================== */}

        <section
          className={[
            "space-y-3 rounded-2xl p-4",
            appearance.background,
          ].join(" ")}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted">
                Daily completion
              </p>

              <p
                className={[
                  "text-3xl font-bold tracking-tight tabular-nums",
                  appearance.text,
                ].join(" ")}
              >
                {completion === null
                  ? "N/A"
                  : `${completion}%`}
              </p>
            </div>

            {completion === 100 && (
              <CheckCircle2
                size={25}
                className="text-success"
                aria-hidden="true"
              />
            )}
          </div>

          {completion !== null && (
            <div
              role="progressbar"
              aria-label="Daily completion"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={completion}
              className="h-2 overflow-hidden rounded-full bg-border/60"
            >
              <div
                className={[
                  "h-full rounded-full",
                  appearance.progress,
                ].join(" ")}
                style={{
                  width: `${completion}%`,
                }}
              />
            </div>
          )}

          <p className="text-xs leading-relaxed text-muted">
            {completion === null
              ? "No eligible required activities."
              : !hasProgress
                ? "No activity progress recorded."
                : `${statistics.completedActivities} of ${statistics.totalActivities} recorded activities fully completed.`}
          </p>
        </section>

        {/* ===============================================
            Activity breakdown
        =============================================== */}

        <div className="grid grid-cols-2 gap-2">
          <ActivityCount
            label="Completed"
            count={statistics.completedActivities}
            colorClassName="text-success"
          />

          <ActivityCount
            label="Partially completed"
            count={statistics.partiallyCompletedActivities}
            colorClassName="text-primary"
          />

          <ActivityCount
            label="Skipped"
            count={statistics.skippedActivities}
            colorClassName="text-warning"
          />

          <ActivityCount
            label="Remaining"
            count={remainingActivities}
          />
        </div>

        {statistics.cancelledActivities > 0 && (
          <p className="text-xs text-muted">
            {statistics.cancelledActivities} cancelled{" "}
            {statistics.cancelledActivities === 1
              ? "activity"
              : "activities"}
          </p>
        )}

        {/* ===============================================
            Duration information
        =============================================== */}

        <div className="grid grid-cols-2 gap-3 border-y border-border py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-muted">
              <Clock3
                size={14}
                aria-hidden="true"
              />

              <span className="text-xs">
                Planned time
              </span>
            </div>

            <p className="mt-2 font-semibold text-foreground">
              {formatScheduleDuration(
                statistics.plannedMinutes
              )}
            </p>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-muted">
              <Timer
                size={14}
                aria-hidden="true"
              />

              <span className="text-xs">
                Actual logged
              </span>
            </div>

            <p className="mt-2 font-semibold text-foreground">
              {formatScheduleDuration(
                statistics.recordedActualMinutes
              )}
            </p>
          </div>
        </div>

        {/* ===============================================
            Daily notes preview
        =============================================== */}

        {notes && (
          <section className="min-w-0 space-y-2 rounded-xl bg-surface-secondary p-3">
            <div className="flex items-center gap-2 text-muted">
              <NotebookPen
                size={15}
                aria-hidden="true"
              />

              <h5 className="text-xs font-semibold">
                Daily notes
              </h5>
            </div>

            <p className="line-clamp-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
              {notes}
            </p>
          </section>
        )}

        {/* ===============================================
            Record details action
        =============================================== */}

        <div className="mt-auto pt-1">
          <button
            type="button"
            onClick={() => onSelect(dateKey)}
            className={[
              "inline-flex w-full items-center justify-between gap-3",

              selected
                ? "button-primary"
                : "button-secondary",
            ].join(" ")}
            aria-label={`View historical record for ${formatHistoryDate(dateKey)}`}
          >
            <span>
              {selected
                ? "View selected record"
                : "View daily record"}
            </span>

            <ArrowRight
              size={17}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>
    </article>
  );
}