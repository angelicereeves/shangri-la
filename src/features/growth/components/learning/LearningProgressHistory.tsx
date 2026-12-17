"use client";

import { useMemo, useState } from "react";

import {
  ArrowDownRight,
  ArrowUpRight,
  History,
  Minus,
} from "lucide-react";

import type {
  GrowthLearningProgressEvent,
  GrowthLearningUnit,
} from "@/types/growth/learning";

import {
  formatLearningProgress,
  LEARNING_STATUS_LABELS,
} from "../../shared/learningPresentation";

import {
  formatLearningProgressChange,
  formatLearningEventTimestamp,
  formatLearningEventChartDate,
  describeLearningProgressChange,
  getLearningEventLabel,
  getLearningHistoryStatistics,
  getLearningProgressChange,
} from "../../shared/learningHistoryPresentation";

interface Props {
  events: readonly GrowthLearningProgressEvent[];
  units: readonly GrowthLearningUnit[];
}

const PAGE_SIZE = 15;

export default function LearningProgressHistory({
  events,
  units,
}: Props) {
  const [page, setPage] = useState(1);

  const [changesOnly, setChangesOnly] =
    useState(false);

  const statistics = useMemo(
    () => getLearningHistoryStatistics(events),
    [events],
  );

  const unitNames = useMemo(
    () => new Map(
      units.map((unit) => [unit.id, unit.title]),
    ),
    [units],
  );

  const filteredEvents = useMemo(
    () => events.filter((event) => {
      if (!changesOnly) {
        return true;
      }

      const previous = event.previous;

      return previous !== undefined && (
        previous.progressBasisPoints !==
          event.resulting.progressBasisPoints ||
        previous.status !== event.resulting.status ||
        previous.progressMode !==
          event.resulting.progressMode
      );
    }),
    [events, changesOnly],
  );

  const pageCount = Math.max(
    1,
    Math.ceil(filteredEvents.length / PAGE_SIZE),
  );

  const currentPage = Math.min(page, pageCount);

  const visibleEvents = filteredEvents.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const recentEvents = events.slice(0, 12).reverse();

  return (
    <section className="min-w-0 space-y-5 border-t border-border pt-6">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <History className="h-5 w-5" />
        </div>

        <div>
          <h4 className="font-semibold">
            Progress history
          </h4>

          <p className="mt-1 text-sm text-muted">
            Review how your learning has changed over time.
          </p>
        </div>
      </div>

      {events.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-6 text-center">
          <History className="mx-auto mb-3 h-8 w-8 text-muted" />

          <p className="font-medium">
            No recorded progress history
          </p>

          <p className="mt-2 text-sm text-muted">
            Historical events will appear here as your
            learning progresses.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              {
                label: "Recorded events",
                value: statistics.eventCount,
              },
              {
                label: "Highest progress",
                value:
                  statistics.highestBasisPoints === null
                    ? "—"
                    : formatLearningProgress(
                        statistics.highestBasisPoints,
                      ),
              },
              {
                label: "Progress increases",
                value: statistics.increases,
              },
              {
                label: "Progress decreases",
                value: statistics.decreases,
              },
            ].map((statistic) => (
              <div
                key={statistic.label}
                className="rounded-2xl bg-surface-secondary p-4"
              >
                <p className="text-xs text-muted">
                  {statistic.label}
                </p>

                <p className="mt-2 text-xl font-semibold">
                  {statistic.value}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-border p-4 sm:p-5">
            <h5 className="text-sm font-semibold">
              Recent recorded progress
            </h5>

            <p className="mt-1 text-xs text-muted">
              Last {recentEvents.length} events, oldest
              to newest. Spacing represents events,
              not elapsed time.
            </p>

            <div className="mt-5 flex items-end gap-1.5 sm:gap-3">
              {recentEvents.map((event, index) => {
                const percentage =
                  event.resulting.progressBasisPoints / 100;

                return (
                  <div
                    key={event.id}
                    className="min-w-0 flex-1 space-y-2"
                  >
                    <div className="flex h-32 items-end overflow-hidden rounded-lg bg-surface-secondary">
                      <div
                        role="img"
                        aria-label={`Event ${index + 1}, ${formatLearningEventTimestamp(event.occurredAt)}: ${formatLearningProgress(event.resulting.progressBasisPoints)}`}
                        title={`${formatLearningEventTimestamp(event.occurredAt)} · ${formatLearningProgress(event.resulting.progressBasisPoints)}`}
                        className="w-full rounded-t-md bg-primary"
                        style={{
                          height: `${percentage}%`,
                        }}
                      />
                    </div>

                    <p className="truncate text-center text-[10px] text-muted sm:text-xs">
                      {percentage}%
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="mt-3 flex justify-between gap-3 text-xs text-muted">
              <time dateTime={recentEvents[0].occurredAt}>
                {formatLearningEventChartDate(
                  recentEvents[0].occurredAt,
                )}
              </time>

              {recentEvents.length > 1 && (
                <time
                  dateTime={
                    recentEvents[recentEvents.length - 1].occurredAt
                  }
                >
                  {formatLearningEventChartDate(
                    recentEvents[recentEvents.length - 1].occurredAt,
                  )}
                </time>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <h5 className="font-semibold">
              Recorded events
            </h5>

            <label className="flex items-center gap-2 text-sm text-muted">
              <input
                type="checkbox"
                checked={changesOnly}
                className="accent-primary"
                onChange={(event) => {
                  setChangesOnly(event.target.checked);
                  setPage(1);
                }}
              />

              Progress, status or mode changes only
            </label>
          </div>

          {visibleEvents.length === 0 && (
            <p className="rounded-xl bg-surface-secondary p-4 text-sm text-muted">
              No events match this filter.
            </p>
          )}

          <div className="space-y-3">
            {visibleEvents.map((event) => {
              const change =
                getLearningProgressChange(event);

              const ChangeIcon =
                change !== null && change > 0
                  ? ArrowUpRight
                  : change !== null && change < 0
                    ? ArrowDownRight
                    : Minus;

              const changeColor =
                change !== null && change > 0
                  ? "text-success"
                  : change !== null && change < 0
                    ? "text-warning"
                    : "text-muted";

              return (
                <article
                  key={event.id}
                  className="min-w-0 space-y-3 rounded-2xl border border-border p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {getLearningEventLabel(event.type)}
                      </p>

                      <time
                        dateTime={event.occurredAt}
                        className="mt-1 block text-xs text-muted"
                      >
                        {formatLearningEventTimestamp(
                          event.occurredAt,
                        )}
                      </time>

                      {event.unitId && (
                        <p className="mt-1 break-words text-xs text-muted">
                          Unit (current name):{" "}
                          {unitNames.get(event.unitId) ??
                            "Unavailable unit"}
                        </p>
                      )}
                    </div>

                    {change !== null && (
                      <span className={`inline-flex items-center gap-1 text-sm font-medium ${changeColor}`}>
                        <ChangeIcon className="h-4 w-4" />

                        {formatLearningProgressChange(change)}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-muted">
                    {describeLearningProgressChange(change)}
                  </p>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {event.previous && (
                      <div className="rounded-xl bg-surface-secondary p-3">
                        <p className="text-xs text-muted">
                          Previous
                        </p>

                        <p className="mt-1 font-semibold">
                          {formatLearningProgress(
                            event.previous.progressBasisPoints,
                          )}
                        </p>

                        <p className="mt-1 text-xs text-muted">
                          {LEARNING_STATUS_LABELS[
                            event.previous.status
                          ]}
                          {" · "}
                          {event.previous.progressMode === "units"
                            ? "Unit-based"
                            : "Manual"}
                        </p>
                      </div>
                    )}

                    <div className="rounded-xl bg-primary/5 p-3">
                      <p className="text-xs text-muted">
                        Resulting
                      </p>

                      <p className="mt-1 font-semibold text-primary">
                        {formatLearningProgress(
                          event.resulting.progressBasisPoints,
                        )}
                      </p>

                      <p className="mt-1 text-xs text-muted">
                        {LEARNING_STATUS_LABELS[
                          event.resulting.status
                        ]}
                        {" · "}
                        {event.resulting.progressMode === "units"
                          ? "Unit-based"
                          : "Manual"}
                      </p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {pageCount > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted">
                Page {currentPage} of {pageCount}
                {" · "}
                {filteredEvents.length} events
              </p>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  className="button-secondary"
                  onClick={() => setPage(currentPage - 1)}
                >
                  Previous
                </button>

                <button
                  type="button"
                  disabled={currentPage === pageCount}
                  className="button-secondary"
                  onClick={() => setPage(currentPage + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
