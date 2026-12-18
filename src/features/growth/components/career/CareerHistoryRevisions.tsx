"use client";

import { History, LoaderCircle, X } from "lucide-react";

import {
  useGrowthCareerHistoryDetail,
} from "../../hooks/useGrowthCareerHistoryDetail";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  formatCareerDateRange,
} from "../../shared/careerPresentation";

import {
  useCollectionPagination,
} from "@/hooks/useCollectionPagination";

import PaginationControls from "@/components/shared/PaginationControls";

interface Props {
  historyId: string;
  onClose: () => void;
}

export default function CareerHistoryRevisions({
  historyId,
  onClose,
}: Props) {
  const { refreshRevision } = useGrowthMutationContext();

  const detail = useGrowthCareerHistoryDetail(
    historyId,
    { refreshRevision },
  );

  const {
    pagination,
    changePage,
    changePageSize,
  } = useCollectionPagination(
    detail.data?.revisions ?? [],
    20,
  );

  return (
    <section className="min-w-0 space-y-5 rounded-3xl border border-border bg-surface p-5 sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <History className="h-5 w-5" />
          </div>

          <h3 className="text-xl font-semibold">
            Experience revisions
          </h3>

          <p className="mt-1 text-sm text-muted">
            {detail.data?.history.title ??
              "Professional experience history"}
          </p>
        </div>

        <button
          type="button"
          className="button-ghost p-2"
          aria-label="Close revision history"
          onClick={onClose}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {(detail.loading || detail.isRefreshing) && (
        <p
          role="status"
          className="flex items-center gap-2 text-sm text-muted"
        >
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Loading revisions...
        </p>
      )}

      {detail.error && (
        <div role="alert" className="space-y-3 rounded-xl border border-danger/30 p-4">
          <p className="text-sm text-danger">
            {detail.error}
          </p>

          <button
            type="button"
            className="button-secondary"
            onClick={detail.refresh}
          >
            Try again
          </button>
        </div>
      )}

      {detail.isReady && !detail.data && (
        <p className="text-sm text-muted">
          This experience is no longer available.
        </p>
      )}

      {detail.data && (
        <>
          <p className="text-sm text-muted">
            Previous revisions are preserved and cannot be edited.
            The most recent revision appears first.
          </p>

          <div className="space-y-3">
            {pagination.items.map((revision, index) => {
              const snapshot = revision.snapshot;

              return (
                <article
                  key={revision.id}
                  className="space-y-3 rounded-2xl border border-border p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-semibold">
                      {snapshot.title}
                    </h4>

                    {pagination.items[0]?.id ===
                      detail.data?.revisions[0]?.id &&
                      index === 0 && (
                        <span className="rounded-lg bg-primary/10 px-2 py-1 text-xs text-primary">
                          Latest revision
                        </span>
                      )}
                  </div>

                  <p className="text-sm text-muted">
                    {snapshot.organizationName ??
                      "Organization unspecified"}
                  </p>

                  <p className="text-sm text-muted">
                    {formatCareerDateRange(snapshot)}
                  </p>

                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-lg bg-surface-secondary px-2 py-1 text-xs capitalize">
                      {snapshot.experienceType.replaceAll("-", " ")}
                    </span>

                    <span className="rounded-lg bg-surface-secondary px-2 py-1 text-xs capitalize">
                      {snapshot.status}
                    </span>
                  </div>

                  {snapshot.location && (
                    <p className="text-sm text-muted">
                      Location: {snapshot.location}
                    </p>
                  )}

                  {[
                    ["Description", snapshot.description],
                    ["Responsibilities", snapshot.responsibilities],
                    ["Accomplishments", snapshot.accomplishments],
                    ["Notes", snapshot.notes],
                  ].map(([label, value]) =>
                    value ? (
                      <div key={label} className="space-y-1">
                        <h5 className="text-xs font-semibold text-muted">
                          {label}
                        </h5>

                        <p className="whitespace-pre-wrap break-words text-sm">
                          {value}
                        </p>
                      </div>
                    ) : null,
                  )}

                  <div className="flex flex-wrap gap-3 text-xs text-muted">
                    <span>
                      {snapshot.skillIds.length} associated skills
                    </span>

                    <span>
                      {snapshot.directionIds.length} directions
                    </span>

                    <span>
                      {snapshot.roleIds.length} roles
                    </span>

                    <span>
                      {snapshot.tagIds.length} tags
                    </span>
                  </div>
                </article>
              );
            })}
          </div>

          <PaginationControls
            pagination={pagination}
            locale="en"
            itemLabel="revisions"
            navigationLabel="Experience revision pagination"
            onPageChange={changePage}
            onPageSizeChange={changePageSize}
          />
        </>
      )}

      <div className="flex justify-end border-t border-border pt-4">
        <button
          type="button"
          className="button-secondary"
          onClick={onClose}
        >
          Back to career history
        </button>
      </div>
    </section>
  );
}
