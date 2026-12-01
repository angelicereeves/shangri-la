"use client";

import { useId } from "react";

import {
  Activity,
  CheckCircle2,
  Circle,
  CircleMinus,
  Clock3,
  Hourglass,
  PieChart,
  PlayCircle,
  Sparkles,
  Target,
  Timer,
  XCircle,
} from "lucide-react";

import type { LucideIcon } from "lucide-react";

import type {
  UseDailyScheduleResult,
} from "@/features/schedule/hooks/useDailySchedule";

import {
  formatScheduleDuration,
  getRemainingPlannedMinutes,
} from "@/features/schedule/utils/statistics";

import {
  createDailyActivityRecords,
} from "@/features/schedule/utils/progress";

/* =========================================================
   Component types
========================================================= */

interface DailyProgressProps {
  daily: UseDailyScheduleResult;
}

interface ProgressRingProps {
  percentage: number;

  hasEligibleActivities: boolean;

  isEmpty: boolean;
}

interface ActivityStatisticProps {
  icon: LucideIcon;

  label: string;

  value: number;

  iconClassName: string;

  backgroundClassName: string;
}

interface TimeStatisticProps {
  icon: LucideIcon;

  label: string;

  minutes: number;

  description?: string;
}

/* =========================================================
   Progress ring configuration
========================================================= */

const RING_SIZE = 200;

const RING_CENTER = RING_SIZE / 2;

const RING_RADIUS = 84;

const RING_CIRCUMFERENCE =
  2 * Math.PI * RING_RADIUS;

/* =========================================================
   Circular progress indicator
========================================================= */

function ProgressRing({
  percentage,
  hasEligibleActivities,
  isEmpty,
}: ProgressRingProps) {
  const gradientId = useId();

  const normalizedPercentage = Math.min(
    100,
    Math.max(0, percentage)
  );

  const strokeOffset =
    RING_CIRCUMFERENCE *
    (1 - normalizedPercentage / 100);

  const displayPercentage =
    hasEligibleActivities && !isEmpty;

  const accessibleLabel = isEmpty
    ? "No scheduled activities"
    : !hasEligibleActivities
      ? "No required activities eligible for completion tracking"
      : `${normalizedPercentage}% of required activity progress completed`;

  return (
    <div className="flex flex-col items-center">
      <div
        role="img"
        aria-label={accessibleLabel}
        className="relative size-48 sm:size-52"
      >
        <svg
          viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
          className="size-full overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <linearGradient
              id={gradientId}
              x1="0%"
              y1="0%"
              x2="100%"
              y2="100%"
            >
              <stop
                offset="0%"
                stopColor="var(--primary)"
              />

              <stop
                offset="100%"
                stopColor="var(--primary-light)"
              />
            </linearGradient>
          </defs>

          {/* Background track */}

          <circle
            cx={RING_CENTER}
            cy={RING_CENTER}
            r={RING_RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth={12}
            className="text-border"
          />

          {/* Completed progress */}

          {displayPercentage &&
            normalizedPercentage > 0 && (
              <circle
                cx={RING_CENTER}
                cy={RING_CENTER}
                r={RING_RADIUS}
                fill="none"
                stroke={`url(#${gradientId})`}
                strokeWidth={12}
                strokeLinecap="round"
                strokeDasharray={
                  RING_CIRCUMFERENCE
                }
                strokeDashoffset={
                  strokeOffset
                }
                transform={`rotate(-90 ${RING_CENTER} ${RING_CENTER})`}
                className="transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none"
              />
            )}
        </svg>

        {/* Ring content */}

        <div
          aria-hidden="true"
          className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center"
        >
          {displayPercentage ? (
            <>
              <span className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
                {normalizedPercentage}
                <span className="ml-0.5 text-2xl text-primary">
                  %
                </span>
              </span>

              <span className="mt-1 text-sm font-medium text-muted">
                Daily completion
              </span>
            </>
          ) : (
            <>
              <Target
                size={32}
                strokeWidth={1.6}
                className="text-primary"
              />

              <span className="mt-3 text-sm font-semibold text-foreground">
                {isEmpty
                  ? "No activities"
                  : "No required activities"}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   Activity statistic
========================================================= */

function ActivityStatistic({
  icon: Icon,
  label,
  value,
  iconClassName,
  backgroundClassName,
}: ActivityStatisticProps) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-background p-3">
      <div
        className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${backgroundClassName} ${iconClassName}`}
      >
        <Icon
          size={18}
          strokeWidth={1.8}
          aria-hidden="true"
        />
      </div>

      <div className="min-w-0">
        <p className="text-xl font-semibold tabular-nums leading-none text-foreground">
          {value}
        </p>

        <p className="mt-1 text-xs leading-snug text-muted">
          {label}
        </p>
      </div>
    </div>
  );
}

/* =========================================================
   Time statistic
========================================================= */

function TimeStatistic({
  icon: Icon,
  label,
  minutes,
  description,
}: TimeStatisticProps) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="flex min-w-0 items-start gap-3">
        <Icon
          size={17}
          strokeWidth={1.8}
          className="mt-0.5 shrink-0 text-primary"
          aria-hidden="true"
        />

        <div>
          <dt className="text-sm font-medium text-foreground">
            {label}
          </dt>

          {description && (
            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              {description}
            </p>
          )}
        </div>
      </div>

      <dd className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
        {formatScheduleDuration(minutes)}
      </dd>
    </div>
  );
}

/* =========================================================
   Daily progress dashboard
========================================================= */

export default function DailyProgress({
  daily,
}: DailyProgressProps) {
  const {
    schedule,
    record,
    statistics,
    isProjection,
    isFinalized,
    isFuture,
    isPast,
  } = daily;

  if (!schedule || !statistics) {
    return null;
  }

  /* -------------------------------------------------------
     Resolve activity records

     Unrecorded schedules use projected pending activity
     records without creating a persistent daily record.
  ------------------------------------------------------- */

  const activityRecords =
    record?.activities ??
    createDailyActivityRecords(schedule);

  /* -------------------------------------------------------
     Required activity progress
  ------------------------------------------------------- */

  const eligibleActivities =
    activityRecords.filter(
      ({ activity, progress }) =>
        !activity.optional &&
        progress.status !== "cancelled"
    );

  const eligibleActivityCount =
    eligibleActivities.length;

  const completedRequiredActivities =
    eligibleActivities.filter(
      ({ progress }) =>
        progress.status === "completed"
    ).length;

  const hasEligibleActivities =
    eligibleActivityCount > 0;

  /* -------------------------------------------------------
     Optional activity progress
  ------------------------------------------------------- */

  const optionalActivities =
    activityRecords.filter(
      ({ activity, progress }) =>
        activity.optional &&
        progress.status !== "cancelled"
    );

  const optionalActivityCount =
    optionalActivities.length;

  const completedOptionalActivities =
    optionalActivities.filter(
      ({ progress }) =>
        progress.status === "completed"
    ).length;

  const optionalCompletionPercentage =
    optionalActivityCount > 0
      ? Math.round(
          (completedOptionalActivities /
            optionalActivityCount) *
            100
        )
      : 0;

  /* -------------------------------------------------------
     Time overview
  ------------------------------------------------------- */

  const remainingPlannedMinutes =
    getRemainingPlannedMinutes(
      activityRecords
    );

  const isEmpty =
    statistics.totalActivities === 0;

  const preservedActivityCount =
    record?.removedActivities?.length ?? 0;

  /* -------------------------------------------------------
     Progress description
  ------------------------------------------------------- */

  const completionPercentage = statistics.completionPercentage;

  function getProgressDescription(): string {
    if (isEmpty) {
      return "There are no activities scheduled for this day.";
    }

    if (!hasEligibleActivities) {
      return "There are no active required activities contributing to daily completion.";
    }

    if (isFinalized) {
      return "Your final recorded progress for this day.";
    }

    if (isFuture && isProjection) {
      return "Your planned activities are ready for the day ahead.";
    }

    if (isPast && isProjection) {
      return "No activity progress has been recorded for this day.";
    }

    if (
      completionPercentage === 100
    ) {
      return "You've reached 100% daily completion. Well done!";
    }

    if (
      completionPercentage >= 75
    ) {
      return "You are making great progress toward your daily goals.";
    }

    if (
      completionPercentage >= 50
    ) {
      return "You are halfway there. Keep building on your progress.";
    }

    if (
      completionPercentage > 0
    ) {
      return "Every completed activity is a step forward.";
    }

    return "Your progress begins with one intentional action.";
  }

  /* -------------------------------------------------------
     Main interface
  ------------------------------------------------------- */

  return (
    <div className="space-y-5">
      {/* Main progress card */}

      <section
        aria-label="Daily completion"
        className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm"
      >
        {/* Card heading */}

        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <PieChart
                size={20}
                aria-hidden="true"
              />
            </div>

            <div>
              <h2 className="font-semibold text-foreground">
                Daily Progress
              </h2>

              <p className="mt-0.5 text-xs text-muted">
                Your day at a glance
              </p>
            </div>
          </div>

          {isProjection && (
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
              Planned
            </span>
          )}
        </div>

        <div className="space-y-5 p-5">
          {/* Circular progress */}

          <ProgressRing
            percentage={
              statistics.completionPercentage
            }
            hasEligibleActivities={
              hasEligibleActivities
            }
            isEmpty={isEmpty}
          />

          {/* Progress description */}

          <div className="space-y-2 text-center">
            {hasEligibleActivities && (
              <p className="text-sm font-semibold text-foreground">
                {completedRequiredActivities} of{" "}
                {eligibleActivityCount} required
                activities completed
              </p>
            )}

            <p className="mx-auto max-w-xs text-sm leading-relaxed text-muted">
              {getProgressDescription()}
            </p>
          </div>

          {/* Activity status statistics */}

          <div className="grid grid-cols-2 gap-2.5">
            <ActivityStatistic
              icon={CheckCircle2}
              label="Completed"
              value={
                statistics.completedActivities
              }
              iconClassName="text-success"
              backgroundClassName="bg-success/10"
            />

            <ActivityStatistic
              icon={PlayCircle}
              label="In progress"
              value={
                statistics.inProgressActivities
              }
              iconClassName="text-info"
              backgroundClassName="bg-info/10"
            />

            <ActivityStatistic
              icon={Circle}
              label="Pending"
              value={
                statistics.pendingActivities
              }
              iconClassName="text-muted"
              backgroundClassName="bg-surface-secondary"
            />

            <ActivityStatistic
              icon={CircleMinus}
              label="Partial"
              value={
                statistics.partiallyCompletedActivities
              }
              iconClassName="text-warning"
              backgroundClassName="bg-warning/10"
            />

            <ActivityStatistic
              icon={Hourglass}
              label="Skipped"
              value={
                statistics.skippedActivities
              }
              iconClassName="text-warning"
              backgroundClassName="bg-warning/10"
            />

            <ActivityStatistic
              icon={XCircle}
              label="Cancelled"
              value={
                statistics.cancelledActivities
              }
              iconClassName="text-danger"
              backgroundClassName="bg-danger/10"
            />
          </div>

          {/* Total activities */}

          <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
            <span className="text-sm text-muted">
              Total scheduled activities
            </span>

            <span className="text-sm font-semibold tabular-nums text-foreground">
              {statistics.totalActivities}
            </span>
          </div>
        </div>
      </section>

      {/* Time overview */}

      <section
        aria-label="Daily time overview"
        className="rounded-2xl border border-border bg-surface p-5 shadow-sm"
      >
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Clock3
              size={20}
              aria-hidden="true"
            />
          </div>

          <div>
            <h2 className="font-semibold text-foreground">
              Time Overview
            </h2>

            <p className="mt-0.5 text-xs text-muted">
              Understand where your time goes
            </p>
          </div>
        </div>

        <dl className="mt-4 divide-y divide-border">
          <TimeStatistic
            icon={Clock3}
            label="Planned time"
            minutes={
              statistics.plannedMinutes
            }
            description="Excludes cancelled activities"
          />

          <TimeStatistic
            icon={CheckCircle2}
            label="Credited time"
            minutes={
              statistics.completedMinutes
            }
            description="Completed and partial planned time"
          />

          <TimeStatistic
            icon={Timer}
            label="Actual time"
            minutes={
              statistics.recordedActualMinutes
            }
            description="Duration manually recorded"
          />

          <TimeStatistic
            icon={Hourglass}
            label="Remaining time"
            minutes={
              remainingPlannedMinutes
            }
            description="Unfinished planned activity time"
          />
        </dl>
      </section>

      {/* Optional activities */}

      {optionalActivityCount > 0 && (
        <section
          aria-label="Optional activity progress"
          className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-sm"
        >
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Sparkles
                size={20}
                aria-hidden="true"
              />
            </div>

            <div>
              <h2 className="font-semibold text-foreground">
                Optional Activities
              </h2>

              <p className="mt-0.5 text-xs text-muted">
                A little extra, without the pressure
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-muted">
                Fully completed
              </span>

              <span className="font-semibold tabular-nums text-foreground">
                {completedOptionalActivities} /{" "}
                {optionalActivityCount}
              </span>
            </div>

            <div
              role="progressbar"
              aria-label="Optional activities fully completed"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={
                optionalCompletionPercentage
              }
              className="h-2.5 overflow-hidden rounded-full bg-surface-secondary"
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out motion-reduce:transition-none"
                style={{
                  width: `${optionalCompletionPercentage}%`,
                }}
              />
            </div>
          </div>

          <p className="text-xs leading-relaxed text-muted">
            Optional activities do not reduce
            your main daily completion percentage.
          </p>
        </section>
      )}

      {/* Preserved activity history */}

      {preservedActivityCount > 0 && (
        <section
          aria-label="Preserved activity history"
          className="rounded-2xl border border-border bg-surface p-5 shadow-sm"
        >
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Activity
                size={20}
                aria-hidden="true"
              />
            </div>

            <div>
              <h2 className="font-semibold text-foreground">
                Preserved Progress
              </h2>

              <p className="mt-1 text-sm leading-relaxed text-muted">
                {preservedActivityCount} removed{" "}
                {preservedActivityCount === 1
                  ? "activity has"
                  : "activities have"}{" "}
                recorded progress preserved in
                your history.
              </p>

              <p className="mt-2 text-xs leading-relaxed text-muted">
                These activities are not included
                in your active daily statistics.
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}