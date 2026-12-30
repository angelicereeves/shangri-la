"use client";

import {
  CalendarDays,
  CheckCircle2,
  Clock3,
  ArrowRight,
} from "lucide-react";

import type {
  SharedResourceViewResponse,
} from "@/lib/validation/relationship/sharedResourceResponses";

import {
  getOverviewTodaySchedules,
} from "./overviewToday";

import OverviewScheduleActivities from "./OverviewScheduleActivities";

interface Props {
  getParticipantName: (
    connectionId: string,
    ownerUserId: string,
  ) => string;
  details: readonly SharedResourceViewResponse[];
  todayKey: string | null;
  onExplore: () => void;
}

export default function OverviewTodayPanel({
  details,
  getParticipantName,
  todayKey,
  onExplore,
}: Props) {
  const schedules = todayKey
    ? getOverviewTodaySchedules(details, todayKey)
    : [];

  return (
    <section className="surface-card p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-primary-soft p-3 text-primary">
            <CalendarDays size={24} aria-hidden="true" />
          </div>

          <div>
            <h3 className="text-xl font-bold text-foreground">
              Today together
            </h3>

            <p className="mt-1 text-sm text-muted">
              A glimpse into your shared day.
            </p>
          </div>
        </div>

        <button
          type="button"
          className="button-secondary"
          onClick={onExplore}
        >
          Explore shared resources
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>

      {!todayKey ? (
        <p role="status" className="text-sm text-muted">
          Loading your calendar…
        </p>
      ) : schedules.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-6">
          <Clock3
            size={24}
            className="mb-3 text-muted"
            aria-hidden="true"
          />

          <p className="font-medium text-foreground">
            No daily schedules available
          </p>

          <p className="mt-2 text-sm leading-relaxed text-muted">
            Today&apos;s shared daily records will appear here
            when available. Sharing a schedule template alone
            does not expose daily activity progress.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {schedules.map((schedule) => (
            <article
              key={schedule.grantId}
              className="rounded-2xl border border-border bg-surface-secondary p-5"
            >
              <p className="break-words font-semibold text-foreground">
                {schedule.title}
              </p>

              <p className="mt-1 text-xs text-muted">
                {getParticipantName(
                  schedule.connectionId,
                  schedule.ownerUserId,
                )} · {schedule.timezone}
              </p>

              <div className="my-4 flex items-center gap-3">
                <CheckCircle2
                  size={22}
                  className="text-primary"
                  aria-hidden="true"
                />

                <span className="text-3xl font-bold tabular-nums text-foreground">
                  {schedule.completed}/{schedule.total}
                </span>

                <span className="text-sm text-muted">
                  activities completed
                </span>
              </div>

              {schedule.percentage !== null ? (
                <>
                  <div
                    role="progressbar"
                    aria-label={`${schedule.title} activity completion`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={schedule.percentage}
                    className="h-2.5 overflow-hidden rounded-full bg-surface"
                  >
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{
                        width: `${schedule.percentage}%`,
                      }}
                    />
                  </div>

                  <p className="mt-2 text-right text-sm font-medium text-primary">
                    {schedule.percentage}% complete
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted">
                  No activities scheduled.
                </p>
              )}

              <OverviewScheduleActivities
                activities={schedule.activities}
              />
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
