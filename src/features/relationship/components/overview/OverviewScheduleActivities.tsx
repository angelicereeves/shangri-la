"use client";

import {
  CheckCircle2,
  Circle,
  Clock3,
} from "lucide-react";

import type {
  SharedDailyActivityRecord,
} from "@/lib/validation/relationship/projections/schedule";

interface Props {
  activities: readonly SharedDailyActivityRecord[];
}

export default function OverviewScheduleActivities({
  activities,
}: Props) {
  if (activities.length === 0) return null;

  return (
    <div className="mt-5 border-t border-border pt-4">
      <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">
        Daily activities
      </h4>

      <ul className="space-y-2">
        {activities.slice(0, 5).map((record) => {
          const status = record.progress.status;

          const title = record.activity.title;
          const timing = record.activity.timing;
          const timingLabel = timing.mode === "all-day"
            ? "All day"
            : timing.startTime && timing.endTime
              ? `${timing.startTime} – ${timing.endTime}`
              : timing.startTime
                ? timing.startTime
                : timing.durationMinutes !== null
                  ? `${timing.durationMinutes} min`
                  : null;

          const Icon = status === "completed"
            ? CheckCircle2
            : status === "in-progress"
              ? Clock3
              : Circle;

          return (
            <li
              key={record.occurrenceId}
              className="flex items-start gap-3 rounded-xl border border-border bg-surface p-3"
            >
              <Icon
                size={18}
                aria-hidden="true"
                className={
                  status === "completed"
                    ? "mt-0.5 shrink-0 text-primary"
                    : "mt-0.5 shrink-0 text-muted"
                }
              />

              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-medium text-foreground">
                  {title}
                </p>

                {timingLabel && (
                  <p className="mt-1 text-xs tabular-nums text-muted">
                    {timingLabel}
                  </p>
                )}
              </div>

              <span className="max-w-28 break-words rounded-lg bg-surface-secondary px-2 py-1 text-xs capitalize text-muted">
                {status.replace(/-/g, " ")}
              </span>
            </li>
          );
        })}
      </ul>

      {activities.length > 5 && (
        <p className="mt-3 text-xs text-muted">
          {activities.length - 5} additional activities
          available in the shared daily record.
        </p>
      )}
    </div>
  );
}
