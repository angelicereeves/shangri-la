"use client";

import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Timer,
  Target,
  LockKeyhole,
  ShieldCheck,
  NotebookPen,
  ListChecks,
  CircleDashed,
  Archive,
  type LucideIcon,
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

import HistoryActivityRecord from "./HistoryActivityRecord";

/* =========================================================
   Component props
========================================================= */

interface Props {
  day: ScheduleHistoryDay;

  onBack: () => void;

  onOpenDailySchedule?: (
    dateKey: DateKey
  ) => void;
}

/* =========================================================
   Statistic card
========================================================= */

interface StatisticCardProps {
  icon: LucideIcon;

  label: string;

  value: string | number;

  description?: string;
}

function StatisticCard({
  icon: Icon,
  label,
  value,
  description,
}: StatisticCardProps) {
  return (
    <article className="min-w-0 space-y-3 rounded-2xl border border-border bg-surface p-4">
      <div className="flex items-center gap-2.5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon
            size={18}
            aria-hidden="true"
          />
        </div>

        <h4 className="text-xs font-medium text-muted sm:text-sm">
          {label}
        </h4>
      </div>

      <p className="break-words text-2xl font-bold tracking-tight text-foreground">
        {value}
      </p>

      {description && (
        <p className="text-xs leading-relaxed text-muted">
          {description}
        </p>
      )}
    </article>
  );
}

/* =========================================================
   Activity breakdown item
========================================================= */

interface BreakdownItemProps {
  label: string;

  count: number;

  className?: string;
}

function BreakdownItem({
  label,
  count,
  className = "text-foreground",
}: BreakdownItemProps) {
  return (
    <div className="min-w-0 rounded-xl bg-surface-secondary p-3 sm:p-4">
      <p
        className={[
          "text-2xl font-semibold tabular-nums",

          className,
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
   Historical day details
========================================================= */

export default function HistoryDayDetails({
  day,
  onBack,
  onOpenDailySchedule,
}: Props) {
  const {
    dateKey,
    record,
    statistics,
    isFinalized,
    hasProgress,
  } = day;

  /* =======================================================
     Historical information
  ======================================================= */

  const completion =
    getHistoryCompletionPercentage(
      day
    );

  const routineName =
    record.templateName ||
    (
      record.source === "custom"
        ? "Custom schedule"
        : record.source === "override"
          ? "Customized routine"
          : record.source === "empty"
            ? "Empty schedule"
            : "Saved routine"
    );

  const activities =
    record.activities;

  const removedActivityCount =
    record.removedActivities?.length ?? 0;

  const notes =
    record.notes?.trim();

  const actualDurationCount =
    activities.filter(
      ({ progress }) =>
        progress.actualDurationMinutes !==
        undefined
    ).length;

  /* =======================================================
     Render
  ======================================================= */

  return (
    <div className="min-w-0 space-y-6 sm:space-y-8">

      {/* =================================================
          Navigation
      ================================================= */}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="button-ghost inline-flex items-center gap-2"
        >
          <ArrowLeft
            size={17}
            aria-hidden="true"
          />

          Back to history
        </button>

        {onOpenDailySchedule && (
          <button
            type="button"
            onClick={() =>
              onOpenDailySchedule(dateKey)
            }
            className="button-secondary inline-flex items-center gap-2"
          >
            Open daily schedule

            <ArrowRight
              size={16}
              aria-hidden="true"
            />
          </button>
        )}
      </div>

      {/* =================================================
          Historical record header
      ================================================= */}

      <header className="min-w-0 space-y-5 rounded-3xl border border-border bg-surface p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary sm:size-16">
              <CalendarDays
                size={29}
                aria-hidden="true"
              />
            </div>

            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                Historical record
              </p>

              <h2 className="break-words text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                {formatHistoryDate(
                  dateKey,
                  {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                  }
                )}
              </h2>

              <p className="text-sm text-muted">
                {formatHistoryDate(
                  dateKey,
                  {
                    year: "numeric",
                  }
                )}
              </p>
            </div>
          </div>

          {isFinalized ? (
            <span className="inline-flex items-center gap-2 rounded-full border border-success/20 bg-success/10 px-3 py-1.5 text-xs font-semibold text-success">
              <LockKeyhole
                size={14}
                aria-hidden="true"
              />

              Finalized
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-secondary px-3 py-1.5 text-xs font-semibold text-muted">
              <CircleDashed
                size={14}
                aria-hidden="true"
              />

              Unfinished
            </span>
          )}
        </div>

        {/* ===============================================
            Original routine information
        =============================================== */}

        <div className="rounded-2xl bg-surface-secondary p-4">
          <p className="text-xs font-medium text-muted">
            Saved routine
          </p>

          <h3 className="mt-1 break-words text-xl font-semibold text-foreground">
            {routineName}
          </h3>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            {record.templateVersion !==
              undefined && (
              <span>
                Version {record.templateVersion}
              </span>
            )}

            <span>
              {activities.length} saved{" "}
              {activities.length === 1
                ? "activity"
                : "activities"}
            </span>

            <span>
              {record.timezone}
            </span>
          </div>
        </div>

        {/* ===============================================
            Historical protection notice
        =============================================== */}

        <div className="flex items-start gap-3 rounded-xl border border-primary/15 bg-primary/5 p-3">
          <ShieldCheck
            size={19}
            className="mt-0.5 shrink-0 text-primary"
            aria-hidden="true"
          />

          <div className="space-y-1">
            <p className="text-sm font-semibold text-primary">
              Saved historical snapshot
            </p>

            <p className="text-xs leading-relaxed text-muted">
              This view displays the saved
              activities and progress for this
              date. Changes to current routine
              templates and recurring assignments
              do not replace this historical record.
            </p>
          </div>
        </div>
      </header>

      {/* =================================================
          Daily statistics
      ================================================= */}

      <section
        aria-labelledby="history-day-statistics"
        className="space-y-4"
      >
        <div className="space-y-1">
          <h3
            id="history-day-statistics"
            className="text-xl font-semibold text-foreground"
          >
            Daily overview
          </h3>

          <p className="text-sm text-muted">
            A summary of your recorded activity
            for this day.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatisticCard
            icon={Target}
            label="Completion"
            value={
              completion === null
                ? "N/A"
                : `${completion}%`
            }
            description={
              completion === null
                ? "No eligible required activities"
                : "Eligible required activities"
            }
          />

          <StatisticCard
            icon={CheckCircle2}
            label="Completed"
            value={statistics.completedActivities}
            description={`Of ${statistics.totalActivities} recorded activities`}
          />

          <StatisticCard
            icon={Clock3}
            label="Planned time"
            value={
              formatScheduleDuration(
                statistics.plannedMinutes
              )
            }
            description="Excluding cancelled activities"
          />

          <StatisticCard
            icon={Timer}
            label="Actual time"
            value={
              actualDurationCount > 0
                ? formatScheduleDuration(
                    statistics.recordedActualMinutes
                  )
                : "—"
            }
            description={
              actualDurationCount > 0
                ? `${actualDurationCount} activities with logged duration`
                : "No duration recorded"
            }
          />
        </div>

        {/* ===============================================
            Overall completion
        =============================================== */}

        <div className="space-y-4 rounded-2xl border border-border bg-surface p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h4 className="font-semibold text-foreground">
                Daily completion
              </h4>

              <p className="text-xs leading-relaxed text-muted">
                Optional and cancelled activities
                do not reduce your completion
                percentage.
              </p>
            </div>

            <span
              className={[
                "shrink-0 text-3xl font-bold tracking-tight",

                completion === 100
                  ? "text-success"
                  : completion === null
                    ? "text-muted"
                    : "text-primary",
              ].join(" ")}
            >
              {completion === null
                ? "N/A"
                : `${completion}%`}
            </span>
          </div>

          {completion !== null && (
            <div
              role="progressbar"
              aria-label="Recorded daily completion"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={completion}
              className="h-3 overflow-hidden rounded-full bg-surface-secondary"
            >
              <div
                className={[
                  "h-full rounded-full",

                  completion === 100
                    ? "bg-success"
                    : "bg-primary",
                ].join(" ")}
                style={{
                  width: `${completion}%`,
                }}
              />
            </div>
          )}

          {!hasProgress && (
            <p className="text-xs text-muted">
              No activity progress was recorded
              for this day.
            </p>
          )}
        </div>
      </section>

      {/* =================================================
          Activity breakdown
      ================================================= */}

      <section
        aria-labelledby="history-day-breakdown"
        className="space-y-4 rounded-2xl border border-border bg-surface p-5"
      >
        <h3
          id="history-day-breakdown"
          className="font-semibold text-foreground"
        >
          Activity breakdown
        </h3>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <BreakdownItem
            label="Completed"
            count={statistics.completedActivities}
            className="text-success"
          />

          <BreakdownItem
            label="Partially completed"
            count={statistics.partiallyCompletedActivities}
            className="text-primary"
          />

          <BreakdownItem
            label="In progress"
            count={statistics.inProgressActivities}
            className="text-info"
          />

          <BreakdownItem
            label="Pending"
            count={statistics.pendingActivities}
          />

          <BreakdownItem
            label="Skipped"
            count={statistics.skippedActivities}
            className="text-warning"
          />

          <BreakdownItem
            label="Cancelled"
            count={statistics.cancelledActivities}
            className="text-danger"
          />
        </div>
      </section>

      {/* =================================================
          Daily notes
      ================================================= */}

      <section
        aria-labelledby="history-day-notes"
        className="space-y-4 rounded-2xl border border-border bg-surface p-5 sm:p-6"
      >
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <NotebookPen
              size={21}
              aria-hidden="true"
            />
          </div>

          <div>
            <h3
              id="history-day-notes"
              className="font-semibold text-foreground"
            >
              Daily notes
            </h3>

            <p className="mt-0.5 text-xs text-muted">
              Your saved thoughts and reflections
            </p>
          </div>
        </div>

        {notes ? (
          <div className="rounded-xl bg-surface-secondary p-4 sm:p-5">
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
              {notes}
            </p>
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted">
            No daily notes were recorded.
          </p>
        )}
      </section>

      {/* =================================================
          Historical activities
      ================================================= */}

      <section
        aria-labelledby="history-day-activities"
        className="min-w-0 space-y-4"
      >
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <ListChecks
                size={23}
                aria-hidden="true"
              />
            </div>

            <div className="space-y-1">
              <h3
                id="history-day-activities"
                className="text-xl font-semibold text-foreground"
              >
                Recorded activities
              </h3>

              <p className="text-sm leading-relaxed text-muted">
                Review the saved activities and
                their individual progress.
              </p>
            </div>
          </div>

          <span className="rounded-full border border-border bg-surface-secondary px-3 py-1.5 text-xs font-medium text-muted">
            {activities.length} activities
          </span>
        </header>

        {activities.length > 0 ? (
          <div className="grid min-w-0 items-start gap-4 xl:grid-cols-2">
            {activities.map((item) => (
              <HistoryActivityRecord
                key={item.activity.occurrenceId}
                item={item}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border bg-surface p-8 text-center">
            <p className="font-semibold text-foreground">
              No saved activities
            </p>

            <p className="mt-2 text-sm text-muted">
              This historical record does not
              contain any activities.
            </p>
          </div>
        )}
      </section>

      {/* =================================================
          Removed activity history
      ================================================= */}

      {removedActivityCount > 0 && (
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-5">
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-secondary text-muted">
              <Archive
                size={20}
                aria-hidden="true"
              />
            </div>

            <div>
              <h3 className="font-semibold text-foreground">
                Removed activity history
              </h3>

              <p className="mt-1 text-xs text-muted">
                Preserved reconciliation information
              </p>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-muted">
            This record contains{" "}
            <span className="font-semibold text-foreground">
              {removedActivityCount}
            </span>{" "}
            removed{" "}
            {removedActivityCount === 1
              ? "activity"
              : "activities"}{" "}
            preserved from previous schedule
            changes.
          </p>

          <p className="text-xs leading-relaxed text-muted">
            Removed activities are not included
            in the current daily completion
            statistics.
          </p>
        </section>
      )}

      {/* =================================================
          Footer navigation
      ================================================= */}

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
        <div className="flex items-center gap-2 text-xs text-muted">
          <ShieldCheck
            size={16}
            aria-hidden="true"
          />

          Read-only history view
        </div>

        <button
          type="button"
          onClick={onBack}
          className="button-secondary inline-flex items-center gap-2"
        >
          <ArrowLeft
            size={16}
            aria-hidden="true"
          />

          Back to history
        </button>
      </footer>
    </div>
  );
}