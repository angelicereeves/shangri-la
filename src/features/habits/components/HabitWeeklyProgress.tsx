import { CheckCircle2 } from "lucide-react";

import { getScheduleColor } from "@/config/scheduleColors";

import type {
  HabitRevision,
  HabitWeeklyProgress as WeeklyProgress,
} from "@/types/habits";

interface HabitWeeklyProgressProps {
  revision: HabitRevision;
  progress: WeeklyProgress;
}

export default function HabitWeeklyProgress({
  revision,
  progress,
}: HabitWeeklyProgressProps) {
  const palette = getScheduleColor(revision.color);

  const frequency =
    revision.recurrence.type === "weekly-frequency";

  const limit =
    revision.recurrence.type === "weekly-total" &&
    revision.tracking.type === "limit";

  const unit = frequency
    ? "days"
    : revision.tracking.type === "duration"
      ? "min"
      : revision.tracking.type === "quantity" ||
          revision.tracking.type === "limit"
        ? revision.tracking.unit
        : "";

  const currentValue = frequency
    ? progress.completedDays
    : progress.totalValue;

  const exceededLimit =
    limit && currentValue > progress.target;

  const percentage =
    progress.progressPercentage ?? 0;

  return (
    <div className="space-y-3 rounded-xl bg-current/[0.035] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">
          Weekly progress
        </span>

        {progress.completed ? (
          <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-500">
            <CheckCircle2 className="h-4 w-4" />
            Goal reached
          </span>
        ) : (
          <span className="text-xs opacity-60">
            {progress.weekStart} – {progress.weekEnd}
          </span>
        )}
      </div>

      <div className="flex items-baseline justify-between gap-3">
        <p className="text-xl font-semibold tabular-nums">
          {Number(currentValue.toFixed(2))}
          <span className="text-sm font-normal opacity-60">
            {" / "}
            {progress.target} {unit}
          </span>
        </p>

        {!limit && (
          <span className="text-sm tabular-nums opacity-70">
            {Math.round(percentage)}%
          </span>
        )}
      </div>

      {limit ? (
        <div className="space-y-2">
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from(
              { length: 7 },
              (_, index) => (
                <div
                  key={index}
                  className="h-2 rounded-full"
                  style={{
                    backgroundColor:
                      index < progress.recordedDays
                        ? palette.hex
                        : `${palette.hex}20`,
                  }}
                />
              )
            )}
          </div>

          <p
            className={`text-xs ${
              exceededLimit
                ? "text-red-500"
                : "opacity-65"
            }`}
          >
            {exceededLimit
              ? "Weekly limit exceeded."
              : `${progress.recordedDays} of ${progress.eligibleDays} eligible days recorded. Weekly success is confirmed when the week ends.`}
          </p>
        </div>
      ) : (
        <div
          role="progressbar"
          aria-label={`${revision.name} weekly progress`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percentage}
          className="h-2 overflow-hidden rounded-full bg-current/10"
        >
          <div
            className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
            style={{
              width: `${percentage}%`,
              backgroundColor: palette.hex,
            }}
          />
        </div>
      )}
    </div>
  );
}