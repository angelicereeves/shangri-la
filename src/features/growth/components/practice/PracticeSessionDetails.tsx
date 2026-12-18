"use client";

import { History, LoaderCircle, X } from "lucide-react";

import type {
  GrowthPracticeSessionSnapshot,
} from "@/types/growth/practice";

import type {
  GrowthLearningItem,
} from "@/types/growth/learning";

import type {
  GrowthAssociationIndex,
} from "../../shared/associationPresentation";

import { useGrowthPracticeDetail } from "../../hooks/useGrowthPracticeDetail";

import { useCollectionPagination } from "@/hooks/useCollectionPagination";

import PaginationControls from "@/components/shared/PaginationControls";

import GrowthAssociationSummary from "../shared/GrowthAssociationSummary";

import { formatPracticeDuration } from "../../shared/practicePresentation";

interface Props {
  sessionId: string;
  refreshRevision: number;
  associationIndex: GrowthAssociationIndex;
  learningItems: readonly GrowthLearningItem[];
  learningReady: boolean;
  onClose: () => void;
}

const ACTION_LABELS = {
  created: "Originally recorded",
  corrected: "Corrected",
  voided: "Voided",
  restored: "Restored",
} as const;

interface SnapshotProps {
  snapshot: GrowthPracticeSessionSnapshot;
  associationIndex: GrowthAssociationIndex;
  learningItems: readonly GrowthLearningItem[];
  learningReady: boolean;
}

function SessionSnapshot({
  snapshot,
  associationIndex,
  learningItems,
  learningReady,
}: SnapshotProps) {
  const learningItem = learningItems.find(
    (item) => item.id === snapshot.learningItemId,
  );

  return (
    <div className="min-w-0 space-y-4">
      <h4 className="break-words font-semibold">
        {snapshot.title}
      </h4>

      <dl className="grid gap-3 rounded-xl bg-surface-secondary p-4 text-sm sm:grid-cols-2">
        {[
          {
            label: "Started",
            value: new Date(
              snapshot.startedAt,
            ).toLocaleString(),
          },
          {
            label: "Ended",
            value: new Date(
              snapshot.endedAt,
            ).toLocaleString(),
          },
          {
            label: "Active practice",
            value: formatPracticeDuration(
              snapshot.durationMs,
              true,
            ),
          },
          {
            label: "Status",
            value: snapshot.status,
          },
          {
            label: "Recording source",
            value: snapshot.source,
          },
        ].map((field) => (
          <div key={field.label}>
            <dt className="text-xs text-muted">
              {field.label}
            </dt>

            <dd className="mt-1 break-words font-medium">
              {field.value}
            </dd>
          </div>
        ))}
      </dl>

      <GrowthAssociationSummary
        references={snapshot}
        index={associationIndex}
        heading="Practice associations"
      />

      <div className="rounded-xl border border-border p-3">
        <p className="text-xs font-medium text-muted">
          Related learning item
        </p>

        <p className="mt-1 break-words text-sm">
          {!snapshot.learningItemId
            ? "None assigned"
            : learningItem
              ? `${learningItem.title}${
                  learningItem.archivedAt
                    ? " (archived)"
                    : ""
                }`
              : learningReady
                ? "Unavailable learning item"
                : "Unverified learning item"}
        </p>

        {!learningReady && snapshot.learningItemId && (
          <p className="mt-1 text-xs text-warning">
            Learning association information may be outdated.
          </p>
        )}
      </div>

      <div>
        <p className="text-xs font-medium text-muted">
          Notes
        </p>

        <p className="mt-1 whitespace-pre-wrap break-words text-sm">
          {snapshot.notes || "No notes recorded."}
        </p>
      </div>

      <div>
        <p className="text-xs font-medium text-muted">
          Reflection
        </p>

        <p className="mt-1 whitespace-pre-wrap break-words text-sm">
          {snapshot.reflection || "No reflection recorded."}
        </p>
      </div>
    </div>
  );
}

export default function PracticeSessionDetails({
  sessionId,
  refreshRevision,
  associationIndex,
  learningItems,
  learningReady,
  onClose,
}: Props) {
  const query = useGrowthPracticeDetail(
    sessionId,
    { refreshRevision },
  );

  const detail = query.data;

  const {
    pagination,
    changePage,
    changePageSize,
  } = useCollectionPagination(
    detail?.revisions ?? [],
    25,
  );

  return (
    <section className="min-w-0 space-y-6 rounded-3xl border border-border bg-surface p-5 sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-semibold">
            Practice session details
          </h3>

          <p className="mt-1 text-sm text-muted">
            Review this session and its recorded history.
          </p>
        </div>

        <button
          type="button"
          className="button-ghost p-2"
          aria-label="Close practice details"
          onClick={onClose}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {(query.loading || query.isRefreshing) && (
        <p
          role="status"
          className="flex items-center gap-2 text-sm text-muted"
        >
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Loading session history...
        </p>
      )}

      {query.error && (
        <div
          role="alert"
          className="space-y-3 rounded-xl border border-danger/30 p-4"
        >
          <p className="text-sm text-danger">
            {query.error}
          </p>

          {detail && (
            <p className="text-xs text-muted">
              Previously loaded details may be outdated.
            </p>
          )}

          <button
            type="button"
            className="button-secondary"
            onClick={query.refresh}
          >
            Try again
          </button>
        </div>
      )}

      {query.isReady && detail === null && (
        <p className="text-sm text-muted">
          This practice session is unavailable.
        </p>
      )}

      {detail && (
        <>
          <SessionSnapshot
            snapshot={detail.session}
            associationIndex={associationIndex}
            learningItems={learningItems}
            learningReady={learningReady}
          />

          <section className="space-y-4 border-t border-border pt-6">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <History className="h-5 w-5" />
              </div>

              <div>
                <h4 className="font-semibold">
                  Revision history
                </h4>

                <p className="mt-1 text-xs text-muted">
                  Original recordings, corrections and
                  lifecycle changes are preserved.
                  Association names reflect their current
                  names, not historical names.
                </p>
              </div>
            </div>

            {detail.revisions.length === 0 && (
              <p className="rounded-xl bg-surface-secondary p-4 text-sm text-muted">
                No revision records available.
              </p>
            )}

            {pagination.items.map((revision) => (
              <details
                key={revision.id}
                className="min-w-0 rounded-2xl border border-border p-4"
              >
                <summary className="cursor-pointer space-y-2">
                  <span className="font-medium">
                    Revision {revision.revisionNumber}
                    {" · "}
                    {ACTION_LABELS[revision.action]}
                  </span>

                  {revision.id ===
                    detail.session.currentRevisionId && (
                    <span className="ml-2 inline-flex rounded-lg bg-primary/10 px-2 py-1 text-xs text-primary">
                      Current
                    </span>
                  )}

                  <time
                    dateTime={revision.recordedAt}
                    className="block text-xs text-muted"
                  >
                    {new Date(
                      revision.recordedAt,
                    ).toLocaleString()}
                  </time>
                </summary>

                <div className="mt-4 space-y-4 border-t border-border pt-4">
                  {revision.reason && (
                    <div className="rounded-xl bg-warning/10 p-3">
                      <p className="text-xs font-medium text-warning">
                        Reason for change
                      </p>

                      <p className="mt-1 whitespace-pre-wrap break-words text-sm">
                        {revision.reason}
                      </p>
                    </div>
                  )}

                  <SessionSnapshot
                    snapshot={revision.snapshot}
                    associationIndex={associationIndex}
                    learningItems={learningItems}
                    learningReady={learningReady}
                  />
                </div>
              </details>
            ))}

            <PaginationControls
              pagination={pagination}
              locale="en"
              itemLabel="revisions"
              navigationLabel="Practice revision pagination"
              onPageChange={changePage}
              onPageSizeChange={changePageSize}
            />
          </section>
        </>
      )}
    </section>
  );
}
