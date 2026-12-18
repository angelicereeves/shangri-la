"use client";

import { History } from "lucide-react";

import type {
  GrowthPathEvent,
  GrowthPathStep,
} from "@/types/growth/paths";

import { useCollectionPagination } from "@/hooks/useCollectionPagination";
import PaginationControls from "@/components/shared/PaginationControls";

import PathProgress from "./PathProgress";

interface Props {
  events: readonly GrowthPathEvent[];
  steps: readonly GrowthPathStep[];
}

const EVENT_LABELS: Record<GrowthPathEvent["type"], string> = {
  "path-created": "Development path created",
  "status-changed": "Path status changed",
  "step-created": "Development step added",
  "step-status-changed": "Step status changed",
  "step-archived": "Step archived",
  "step-restored": "Step restored",
  "step-reordered": "Step reordered",
  "step-dependencies-changed": "Prerequisites changed",
  "path-archived": "Development path archived",
  "path-restored": "Development path restored",
};

export default function PathHistory({
  events,
  steps,
}: Props) {
  const ordered = [...events].sort(
    (left, right) => right.sequence - left.sequence,
  );

  const {
    pagination,
    changePage,
    changePageSize,
  } = useCollectionPagination(ordered, 25);

  function stepTitle(id: string) {
    return steps.find((step) => step.id === id)?.title ??
      "Unavailable step";
  }

  return (
    <section className="min-w-0 space-y-4 border-t border-border pt-5">
      <div>
        <h4 className="flex items-center gap-2 text-lg font-semibold">
          <History className="h-5 w-5 text-primary" />
          Development history
        </h4>

        <p className="mt-1 text-sm text-muted">
          Review recorded milestones, status transitions and progress.
          Step names reflect their current titles.
        </p>
      </div>

      {events.length === 0 && (
        <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted">
          No historical events are available.
        </p>
      )}

      {pagination.items.map((event) => (
        <details
          key={event.sequence}
          className="rounded-xl border border-border bg-surface-secondary p-4"
        >
          <summary className="cursor-pointer">
            <span className="break-words text-sm font-medium">
              {EVENT_LABELS[event.type]}
            </span>

            <span className="ml-2 text-xs text-muted">
              Event #{event.sequence}
            </span>

            {event.stepId && (
              <span className="mt-1 block break-words text-xs text-muted">
                {stepTitle(event.stepId)}
              </span>
            )}
          </summary>

          <div className="mt-4 space-y-4">
            {event.previous && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted">
                  Previous progress
                </p>

                <PathProgress progress={event.previous} />
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-medium text-muted">
                Resulting progress
              </p>

              <PathProgress progress={event.resulting} />
            </div>

            {event.previous &&
              event.previous.status !== event.resulting.status && (
                <p className="text-sm capitalize">
                  Path status: {event.previous.status}
                  {" → "}
                  {event.resulting.status}
                </p>
              )}

            {event.resultingStep && (
              <div className="space-y-2 rounded-xl bg-surface p-3 text-sm">
                <p className="font-medium">Step state</p>

                <p className="capitalize text-muted">
                  Status: {event.resultingStep.status.replaceAll("-", " ")}
                </p>

                <p className="text-muted">
                  Order: {event.resultingStep.order}
                </p>

                {event.resultingStep.archivedAt && (
                  <p className="text-muted">Archived</p>
                )}

                {event.resultingStep.completedAt && (
                  <p className="text-muted">
                    Completed:{" "}
                    {new Date(
                      event.resultingStep.completedAt,
                    ).toLocaleString()}
                  </p>
                )}

                <p className="text-muted">
                  Prerequisites:{" "}
                  {event.resultingStep.dependencyIds.length
                    ? event.resultingStep.dependencyIds
                        .map(stepTitle)
                        .join(", ")
                    : "None"}
                </p>
              </div>
            )}
          </div>
        </details>
      ))}

      <PaginationControls
        pagination={pagination}
        locale="en"
        itemLabel="events"
        navigationLabel="Development history pagination"
        onPageChange={changePage}
        onPageSizeChange={changePageSize}
      />
    </section>
  );
}
