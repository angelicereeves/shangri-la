import {
  CheckCircle2,
  CalendarCheck,
  Target,
  TrendingUp,
} from "lucide-react";

import type {
  HabitTodaySummary,
} from "../hooks/useHabitDailyProgress";

interface HabitDailySummaryProps {
  summary: HabitTodaySummary;
}

export default function HabitDailySummary({
  summary,
}: HabitDailySummaryProps) {
  const completionRate =
    summary.completionRate ?? 0;

  const allCompleted =
    summary.dailyHabits > 0 &&
    summary.remainingHabits === 0;

  const metrics = [
    {
      label: "Daily completed",
      value: `${summary.completedHabits}/${summary.dailyHabits}`,
      icon: CheckCircle2,
    },
    {
      label: "Remaining",
      value: summary.remainingHabits,
      icon: Target,
    },
    {
      label: "Today's check-ins",
      value: summary.recordedHabits,
      icon: CalendarCheck,
    },
    {
      label: "Weekly goals",
      value: `${summary.completedWeeklyHabits}/${summary.weeklyHabits}`,
      icon: TrendingUp,
    },
  ];

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-current/10 bg-current/2.5 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm opacity-60">
              Daily progress
            </p>

            <h2 className="mt-1 text-2xl font-semibold">
              {allCompleted
                ? "Daily goals complete!"
                : "Build your momentum"}
            </h2>

            <p className="mt-1 text-sm opacity-65">
              {summary.dailyHabits === 0
                ? "No daily habits scheduled."
                : `${summary.completedHabits} of ${summary.dailyHabits} daily habits completed.`}
            </p>
          </div>

          <div className="shrink-0 text-right">
            <span className="text-3xl font-bold tabular-nums sm:text-4xl">
              {summary.completionRate === null
                ? "—"
                : `${completionRate}%`}
            </span>
          </div>
        </div>

        <div
          role="progressbar"
          aria-label="Daily habit completion"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={completionRate}
          className="mt-5 h-2.5 overflow-hidden rounded-full bg-current/10"
        >
          <div
            className="h-full rounded-full bg-emerald-500 transition-[width] duration-500 motion-reduce:transition-none"
            style={{
              width: `${completionRate}%`,
            }}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {metrics.map((metric) => {
          const Icon = metric.icon;

          return (
            <div
              key={metric.label}
              className="min-w-0 rounded-2xl border border-current/10 bg-current/2.5 p-4"
            >
              <div className="flex items-center gap-2">
                <Icon className="h-4 w-4 shrink-0 opacity-60" />

                <span className="text-xs opacity-65 sm:text-sm">
                  {metric.label}
                </span>
              </div>

              <p className="mt-2 text-2xl font-semibold tabular-nums">
                {metric.value}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}