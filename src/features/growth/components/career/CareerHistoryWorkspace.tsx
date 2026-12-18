"use client";

import { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";

import type {
  GrowthCareerHistory,
  GrowthCareerDirection,
  GrowthCareerRole,
} from "@/types/growth/career";

import type { GrowthSkill } from "@/types/growth/skills";

import type {
  OrganizationHierarchy,
} from "../../shared/organizationHierarchy";

import type {
  GrowthAssociationIndex,
} from "../../shared/associationPresentation";

import {
  filterCareerHistory,
  type CareerHistoryFilters,
} from "../../shared/careerPresentation";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  useCollectionPagination,
} from "@/hooks/useCollectionPagination";

import ScrollSection from "@/components/shared/ScrollSection";
import PaginationControls from "@/components/shared/PaginationControls";

import CareerHistoryCard from "./CareerHistoryCard";
import CareerHistoryEditor from "./CareerHistoryEditor";
import CareerHistoryLifecycleEditor from "./CareerHistoryLifecycleEditor";
import CareerHistoryRevisions from "./CareerHistoryRevisions";

interface Props {
  records: readonly GrowthCareerHistory[];
  directions: readonly GrowthCareerDirection[];
  roles: readonly GrowthCareerRole[];
  skills: readonly GrowthSkill[];
  hierarchy: OrganizationHierarchy | null;
  associationIndex: GrowthAssociationIndex;
  ready: boolean;
  associationsReady: boolean;
  selection: CareerHistorySelection | null;
  onSelectionChange: (
    selection: CareerHistorySelection | null,
  ) => void;
}

export type CareerHistorySelection =
  | {
      mode: "edit";
      original?: GrowthCareerHistory;
    }
  | {
      mode: "lifecycle";
      original: GrowthCareerHistory;
    }
  | {
      mode: "revisions";
      historyId: string;
    };

export default function CareerHistoryWorkspace({
  records,
  directions,
  roles,
  skills,
  hierarchy,
  associationIndex,
  ready,
  associationsReady,
  selection,
  onSelectionChange,
}: Props) {
  const mutation = useGrowthMutationContext();

  const [filters, setFilters] =
    useState<CareerHistoryFilters>({
      search: "",
      status: "recorded",
      currentOnly: false,
    });

  const [returnRevision, setReturnRevision] =
    useState(0);

  const visibleRecords = useMemo(
    () => filterCareerHistory(records, filters),
    [records, filters],
  );

  const {
    pagination,
    changePage,
    changePageSize,
    resetPage,
  } = useCollectionPagination(
    visibleRecords,
    25,
  );

  const locked =
    mutation.isSaving ||
    mutation.hasPendingRetry;

  const actionsDisabled =
    locked ||
    !ready ||
    selection !== null;

  const original =
    selection && selection.mode !== "revisions"
      ? selection.original
      : undefined;

  const originalCurrent =
    !original ||
    records.find(
      record => record.id === original.id,
    )?.version === original.version;

  function updateFilters(
    changes: Partial<CareerHistoryFilters>,
  ) {
    setFilters(current => ({
      ...current,
      ...changes,
    }));

    resetPage();
  }

  function open(next: CareerHistorySelection) {
    if (
      actionsDisabled ||
      mutation.hasUnresolvedOperation()
    ) return;

    if (
      next.mode === "edit" &&
      !associationsReady
    ) return;

    mutation.clearError();
    onSelectionChange(next);
  }

  function close() {
    onSelectionChange(null);
    mutation.clearError();
    setReturnRevision(value => value + 1);
  }

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">
            Professional experience
          </h3>

          <p className="mt-1 text-sm text-muted">
            Document employment, projects, volunteering
            and other professional experiences.
          </p>
        </div>

        <button
          type="button"
          className="button-primary inline-flex items-center gap-2"
          disabled={actionsDisabled || !associationsReady}
          onClick={() => open({ mode: "edit" })}
        >
          <Plus className="h-4 w-4" />
          Record experience
        </button>
      </div>

      {selection && (
        <ScrollSection
          trigger={
            selection.mode === "revisions"
              ? `revisions-${selection.historyId}`
              : `${selection.mode}-${selection.original?.id ?? "new"}`
          }
          force
        >
          {selection.mode === "edit" && hierarchy && (
            <CareerHistoryEditor
              key={selection.original?.id ?? "new"}
              original={selection.original}
              hierarchy={hierarchy}
              skills={skills}
              directions={directions}
              roles={roles}
              canSubmit={
                ready &&
                associationsReady &&
                originalCurrent
              }
              onClose={close}
            />
          )}

          {selection.mode === "lifecycle" && (
            <CareerHistoryLifecycleEditor
              key={selection.original.id}
              original={selection.original}
              canSubmit={ready && originalCurrent}
              onClose={close}
            />
          )}

          {selection.mode === "revisions" && (
            <CareerHistoryRevisions
              key={selection.historyId}
              historyId={selection.historyId}
              onClose={close}
            />
          )}
        </ScrollSection>
      )}

      <ScrollSection
        trigger={returnRevision}
        scrollOnMount={false}
        force
      >
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="relative block">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />

              <input
                aria-label="Search professional experience"
                className="input-field w-full pl-10"
                placeholder="Search experiences..."
                value={filters.search}
                onChange={event =>
                  updateFilters({
                    search: event.target.value,
                  })
                }
              />
            </label>

            <select
              aria-label="Experience status"
              className="input-field w-full"
              value={filters.status}
              onChange={event =>
                updateFilters({
                  status:
                    event.target.value as CareerHistoryFilters["status"],
                })
              }
            >
              <option value="recorded">
                Recorded experiences
              </option>

              <option value="voided">
                Voided experiences
              </option>

              <option value="all">
                All experiences
              </option>
            </select>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary"
              checked={filters.currentOnly}
              onChange={event =>
                updateFilters({
                  currentOnly: event.target.checked,
                })
              }
            />

            Current experiences only
          </label>

          {ready && visibleRecords.length === 0 && (
            <div className="space-y-3 rounded-2xl border border-dashed border-border p-8 text-center">
              <p className="font-medium">
                No matching experiences
              </p>

              <p className="text-sm text-muted">
                Record a professional experience or
                adjust your filters.
              </p>

              <button
                type="button"
                className="button-primary"
                disabled={actionsDisabled || !associationsReady}
                onClick={() => open({ mode: "edit" })}
              >
                Record experience
              </button>
            </div>
          )}

          <div className="grid gap-4 xl:grid-cols-2">
            {pagination.items.map(record => (
              <CareerHistoryCard
                key={record.id}
                record={record}
                directions={directions}
                roles={roles}
                associationIndex={associationIndex}
                disabled={actionsDisabled}
                canEdit={associationsReady}
                onCorrect={() =>
                  open({
                    mode: "edit",
                    original: record,
                  })
                }
                onLifecycle={() =>
                  open({
                    mode: "lifecycle",
                    original: record,
                  })
                }
                onHistory={() =>
                  open({
                    mode: "revisions",
                    historyId: record.id,
                  })
                }
              />
            ))}
          </div>

          {records.length > 0 && (
            <PaginationControls
              pagination={pagination}
              locale="en"
              itemLabel="experiences"
              navigationLabel="Career experience pagination"
              onPageChange={changePage}
              onPageSizeChange={changePageSize}
            />
          )}
        </div>
      </ScrollSection>
    </div>
  );
}
