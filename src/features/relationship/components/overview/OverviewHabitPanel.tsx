"use client";

import {
  CheckCircle2,
  Flame,
  ListChecks,
} from "lucide-react";

import type {
  SharedResourceViewResponse,
} from "@/lib/validation/relationship/sharedResourceResponses";

import {
  getOverviewHabits,
  summarizeOverviewHabits,
} from "./overviewHabits";

interface Props {
  getParticipantName: (
    connectionId: string,
    ownerUserId: string,
  ) => string;
  details: readonly SharedResourceViewResponse[];
  todayKey: string | null;
  onExplore: () => void;
}

function ProgressBar({
  title,
  percentage,
}: {
  title: string;
  percentage: number;
}) {
  return (
    <div
      role="progressbar"
      aria-label={title}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percentage}
      className="h-2 overflow-hidden rounded-full bg-surface"
    >
      <div
        className="h-full rounded-full bg-primary"
        style={{ width: `${percentage}%` }}
      />
    </div>
  );
}

export default function OverviewHabitPanel({
  details,
  getParticipantName,
  todayKey,
  onExplore,
}: Props) {
  const habits = getOverviewHabits(details);

  const summary = todayKey
    ? summarizeOverviewHabits(habits, todayKey)
    : null;

  return (
    <section className="surface-card p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-primary-soft p-3 text-primary">
            <ListChecks size={24} aria-hidden="true" />
          </div>

          <div>
            <h3 className="text-xl font-bold text-foreground">
              Building better habits
            </h3>

            <p className="mt-1 text-sm text-muted">
              Shared routines, consistency and progress.
            </p>
          </div>
        </div>

        <button
          type="button"
          className="button-secondary"
          onClick={onExplore}
        >
          Explore shared habits
        </button>
      </div>

      {habits.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted">
          No shared Habit progress is currently available.
        </div>
      ) : (
        <>
          {summary && summary.total > 0 && (
            <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Scheduled", summary.total],
                ["Completed", summary.completed],
                ["In progress", summary.inProgress],
                ["Pending", summary.pending],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-xl border border-border bg-surface-secondary p-4"
                >
                  <p className="text-xs text-muted">
                    {label}
                  </p>

                  <p className="mt-2 text-2xl font-bold tabular-nums text-foreground">
                    {value}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {habits.slice(0, 9).map((habit) => (
              <article
                key={habit.grantId}
                className="min-w-0 rounded-2xl border border-border bg-surface-secondary p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: habit.color }}
                      />

                      <p className="break-words font-semibold text-foreground">
                        {habit.title}
                      </p>
                    </div>

                    <p className="mt-2 text-xs capitalize text-muted">
                      {habit.status.replace(/-/g, " ")}
                    </p>

                    <p className="mt-1 break-words text-xs text-muted">
                      {getParticipantName(
                        habit.connectionId,
                        habit.ownerUserId,
                      )}
                    </p>
                  </div>

                  {habit.status === "completed" && (
                    <CheckCircle2
                      size={21}
                      className="shrink-0 text-primary"
                      aria-label="Completed"
                    />
                  )}
                </div>

                {habit.percentage !== null && (
                  <div className="mt-4 space-y-2">
                    <div className="flex justify-between gap-2 text-xs text-muted">
                      <span>Daily progress</span>
                      <span>{Math.round(habit.percentage)}%</span>
                    </div>

                    <ProgressBar
                      title={`${habit.title} daily progress`}
                      percentage={habit.percentage}
                    />
                  </div>
                )}

                {habit.weeklyPercentage !== null && (
                  <div className="mt-4 space-y-2">
                    <div className="flex justify-between gap-2 text-xs text-muted">
                      <span>Weekly progress</span>
                      <span>{Math.round(habit.weeklyPercentage)}%</span>
                    </div>

                    <ProgressBar
                      title={`${habit.title} weekly progress`}
                      percentage={habit.weeklyPercentage}
                    />
                  </div>
                )}

                <div className="mt-4 flex items-center gap-2 text-sm text-foreground">
                  <Flame
                    size={18}
                    className="text-orange-500"
                    aria-hidden="true"
                  />

                  <span>
                    {habit.streak} {habit.streakUnit} streak
                  </span>
                </div>

                <p className="mt-2 text-xs text-muted">
                  Streak within shared history
                </p>

                <p className="mt-3 text-xs text-muted">
                  {habit.dateKey} · {habit.timezone}
                </p>
              </article>
            ))}
          </div>

          {habits.length > 9 && (
            <p className="mt-4 text-sm text-muted">
              {habits.length - 9} more habits available in
              Shared With Me.
            </p>
          )}
        </>
      )}
    </section>
  );
}
