"use client";

import {
  Target,
  CheckCircle2,
  CalendarCheck,
  Sprout,
  type LucideIcon,
} from "lucide-react";

import type {
  HabitModuleStatistics,
} from "@/types/habits";

/* =========================================================
   Component properties
========================================================= */

interface HabitStatisticsOverviewProps {
  summary: HabitModuleStatistics;
  locale: string;
}

/* =========================================================
   Overview card properties
========================================================= */

interface StatisticsCardProps {
  title: string;
  value: string;
  description: string;
  icon: LucideIcon;
  progress?: number | null;
}

/* =========================================================
   Reusable statistics card
========================================================= */

function StatisticsCard({
  title,
  value,
  description,
  icon: Icon,
  progress,
}: StatisticsCardProps) {
  const showProgress =
    typeof progress === "number" &&
    Number.isFinite(progress);

  const progressValue = showProgress
    ? Math.min(100, Math.max(0, progress))
    : 0;

  return (
    <article className="group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-primary/15 bg-primary/5 p-5 transition-colors hover:border-primary/30 sm:p-6">
      {/* Decorative background */}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-12 h-32 w-32 rounded-full bg-primary/5 blur-2xl transition-colors group-hover:bg-primary/10"
      />

      {/* Card heading */}

      <div className="relative flex items-start justify-between gap-3">
        <h3 className="min-w-0 pt-1 text-sm font-medium leading-relaxed text-muted">
          {title}
        </h3>

        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icon
            aria-hidden="true"
            className="h-5 w-5"
          />
        </div>
      </div>

      {/* Main value */}

      <div className="relative mt-4">
        <p className="break-words text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
          {value}
        </p>
      </div>

      {/* Optional progress indicator */}

      {showProgress && (
        <div
          role="progressbar"
          aria-label={title}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressValue}
          className="relative mt-4 h-2 overflow-hidden rounded-full bg-primary/10"
        >
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out motion-reduce:transition-none"
            style={{
              width: `${progressValue}%`,
            }}
          />
        </div>
      )}

      {/* Supporting information */}

      <p className="relative mt-4 text-xs leading-relaxed text-muted sm:text-sm">
        {description}
      </p>
    </article>
  );
}

/* =========================================================
   Statistics overview
========================================================= */

export default function HabitStatisticsOverview({
  summary,
  locale,
}: HabitStatisticsOverviewProps) {
  /* -------------------------------------------------------
     Number formatting
  ------------------------------------------------------- */

  const numberFormatter =
    new Intl.NumberFormat(locale);

  const percentageFormatter =
    new Intl.NumberFormat(locale, {
      maximumFractionDigits: 1,
    });

  const completionRate =
    summary.averageCompletionRate;

  const completionRateValue =
    completionRate === null
      ? "—"
      : `${percentageFormatter.format(
          completionRate
        )}%`;

  /* -------------------------------------------------------
     Supporting descriptions
  ------------------------------------------------------- */

  const completionDescription =
    completionRate === null
      ? "No eligible reporting periods yet."
      : "Average completion rate across eligible habits.";

  const completedPeriodsDescription =
    summary.totalCompletions === 1
      ? "1 daily or weekly target achieved."
      : `${numberFormatter.format(
          summary.totalCompletions
        )} daily or weekly targets achieved.`;

  const checkInsDescription =
    summary.totalRecords === 1
      ? "1 recorded entry during this period."
      : `${numberFormatter.format(
          summary.totalRecords
        )} recorded entries during this period.`;

  const activeHabitsDescription =
    `${numberFormatter.format(
      summary.totalHabits
    )} ${
      summary.totalHabits === 1
        ? "habit"
        : "habits"
    } in your collection.`;

  /* -------------------------------------------------------
     Overview layout
  ------------------------------------------------------- */

  return (
    <section
      aria-labelledby="habit-statistics-overview-heading"
      className="min-w-0 space-y-4"
    >
      {/* Section heading */}

      <div>
        <h3
          id="habit-statistics-overview-heading"
          className="text-lg font-semibold tracking-tight sm:text-xl"
        >
          Your progress at a glance
        </h3>

        <p className="mt-1 text-sm leading-relaxed text-muted">
          A snapshot of your consistency,
          achievements, and ongoing routines.
        </p>
      </div>

      {/* Overview cards */}

      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatisticsCard
          title="Completion rate"
          value={completionRateValue}
          description={completionDescription}
          icon={Target}
          progress={completionRate}
        />

        <StatisticsCard
          title="Completed periods"
          value={numberFormatter.format(
            summary.totalCompletions
          )}
          description={
            completedPeriodsDescription
          }
          icon={CheckCircle2}
        />

        <StatisticsCard
          title="Total check-ins"
          value={numberFormatter.format(
            summary.totalRecords
          )}
          description={checkInsDescription}
          icon={CalendarCheck}
        />

        <StatisticsCard
          title="Active habits"
          value={numberFormatter.format(
            summary.activeHabits
          )}
          description={activeHabitsDescription}
          icon={Sprout}
        />
      </div>

      {/* Habit collection breakdown */}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-primary/10 px-4 py-3 text-sm sm:px-5">
        <span className="font-medium">
          Current habit status
        </span>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-muted">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-primary"
            />

            <span>
              {numberFormatter.format(
                summary.activeHabits
              )}{" "}
              active
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-amber-500"
            />

            <span>
              {numberFormatter.format(
                summary.pausedHabits
              )}{" "}
              paused
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-current opacity-40"
            />

            <span>
              {numberFormatter.format(
                summary.archivedHabits
              )}{" "}
              archived
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}