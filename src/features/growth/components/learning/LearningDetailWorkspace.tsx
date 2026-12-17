"use client";

import { useState } from "react";

import ScrollSection from "@/components/shared/ScrollSection";
import { useScrollToSection } from "@/hooks/useScrollToSection";

import {
  AlertCircle,
  Archive,
  RotateCcw,
  ChartNoAxesColumnIncreasing,
  SlidersHorizontal,
  ListChecks,
  BookOpen,
  ExternalLink,
  LoaderCircle,
  RefreshCw,
  X,
} from "lucide-react";

import type {
  GrowthLearningItem,
} from "@/types/growth/learning";

import {
  useGrowthLearningDetail,
} from "../../hooks/useGrowthLearningDetail";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  formatLearningProgress,
  LEARNING_STATUS_LABELS,
  LEARNING_TYPE_LABELS,
} from "../../shared/learningPresentation";

import LearningProgressEditor, {
  type LearningProgressAction,
} from "./LearningProgressEditor";

import {
  getLearningProgressActionRestriction,
} from "../../shared/learningLifecycleAvailability";

import LearningUnitsWorkspace from "./LearningUnitsWorkspace";
import LearningLifecycleEditor from "./LearningLifecycleEditor";
import LearningProgressHistory from "./LearningProgressHistory";

interface LearningProgressWorkspaceSelection {
  action: LearningProgressAction;
  original: GrowthLearningItem;
}

import type {
  GrowthAssociationIndex,
} from "../../shared/associationPresentation";

import GrowthAssociationSummary from "../shared/GrowthAssociationSummary";

interface LearningDetailWorkspaceProps {
  item: GrowthLearningItem;
  itemReady: boolean;
  associationIndex: GrowthAssociationIndex;
  onClose: () => void;
}

export default function LearningDetailWorkspace({
  item,
  itemReady,
  associationIndex,
  onClose,
}: LearningDetailWorkspaceProps) {
  const mutation = useGrowthMutationContext();

  const query = useGrowthLearningDetail(item.id, {
    refreshRevision: mutation.refreshRevision,
  });

  const [selection, setSelection] =
    useState<LearningProgressWorkspaceSelection | null>(
      null,
    );

  const [unitEditorOpen, setUnitEditorOpen] =
    useState(false);

  const [lifecycleOriginal, setLifecycleOriginal] =
    useState<GrowthLearningItem | null>(null);

  const [managementReturn, setManagementReturn] =
    useState<"progress" | "lifecycle" | null>(null);

  const { ref: managementRef } =
    useScrollToSection<HTMLDivElement>(
      managementReturn === "progress" ? "progress" : null,
      {
        force: true,
        onScrolled: () => setManagementReturn(null),
      },
    );

  const { ref: lifecycleRef } =
    useScrollToSection<HTMLDivElement>(
      managementReturn === "lifecycle" ? "lifecycle" : null,
      {
        force: true,
        onScrolled: () => setManagementReturn(null),
      },
    );

  const locked =
    mutation.isSaving || mutation.hasPendingRetry;

  const archived = item.archivedAt !== undefined;

  const consistent =
    query.data?.item.id === item.id &&
    query.data.item.version === item.version;

  const ready =
    itemReady &&
    query.isReady &&
    consistent &&
    !locked;

  const progressRestriction =
    getLearningProgressActionRestriction(item, "progress");

  const statusRestriction =
    getLearningProgressActionRestriction(item, "status");

  const modeRestriction =
    getLearningProgressActionRestriction(item, "mode");

  function openAction(action: LearningProgressAction) {
    if (
      !ready ||
      archived ||
      getLearningProgressActionRestriction(item, action) !== null ||
      selection !== null ||
      unitEditorOpen ||
      lifecycleOriginal !== null ||
      !query.data ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    mutation.clearError();

    setManagementReturn(null);

    setSelection({
      action,
      original: query.data.item,
    });
  }

  return (
    <section className="min-w-0 space-y-6 rounded-3xl border border-primary/30 bg-surface p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <BookOpen className="h-6 w-6" />
          </div>

          <div className="min-w-0">
            <p className="text-xs font-medium text-primary">
              {LEARNING_TYPE_LABELS[item.type]}
            </p>

            <h3 className="mt-1 break-words text-xl font-semibold">
              {item.title}
            </h3>

            {item.provider && (
              <p className="mt-1 text-sm text-muted">
                {item.provider}
              </p>
            )}
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            aria-label="Refresh learning details"
            disabled={query.loading || locked}
            className="button-secondary p-2"
            onClick={() => {
              if (!mutation.hasUnresolvedOperation()) {
                mutation.refreshAll();
              }
            }}
          >
            <RefreshCw
              className={`h-4 w-4 ${
                query.loading ? "animate-spin" : ""
              }`}
            />
          </button>

          <button
            type="button"
            aria-label="Close learning details"
            disabled={
              locked ||
              selection !== null ||
              unitEditorOpen ||
              lifecycleOriginal !== null
            }
            className="button-ghost p-2"
            onClick={() => {
              if (
                selection === null &&
                !unitEditorOpen &&
                lifecycleOriginal === null &&
                !mutation.hasUnresolvedOperation()
              ) {
                onClose();
              }
            }}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {archived && (
        <p className="rounded-xl bg-surface-secondary p-3 text-sm text-muted">
          This learning item is archived.
          Its historical information remains available.
        </p>
      )}

      {query.error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/5 p-4"
        >
          <AlertCircle className="h-5 w-5 shrink-0 text-danger" />

          <div>
            <p className="text-sm">{query.error}</p>

            <button
              type="button"
              className="mt-2 text-sm font-medium text-primary"
              onClick={query.refresh}
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {query.loading && (
        <div
          role="status"
          className="flex items-center gap-2 text-sm text-muted"
        >
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Updating learning details...
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl bg-surface-secondary p-4">
          <p className="text-xs text-muted">Status</p>

          <p className="mt-2 font-semibold">
            {LEARNING_STATUS_LABELS[item.status]}
          </p>
        </div>

        <div className="rounded-2xl bg-surface-secondary p-4">
          <p className="text-xs text-muted">Progress</p>

          <p className="mt-2 text-2xl font-semibold text-primary">
            {formatLearningProgress(
              item.progressBasisPoints,
            )}
          </p>
        </div>

        <div className="rounded-2xl bg-surface-secondary p-4">
          <p className="text-xs text-muted">Tracking method</p>

          <p className="mt-2 font-semibold">
            {item.progressMode === "units"
              ? "Unit-based"
              : "Manual"}
          </p>
        </div>
      </div>

      <div
        role="progressbar"
        aria-label="Learning completion"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={item.progressBasisPoints / 100}
        className="h-3 overflow-hidden rounded-full bg-border"
      >
        <div
          className={`h-full rounded-full ${
            item.status === "completed"
              ? "bg-success"
              : "bg-primary"
          }`}
          style={{
            width: `${item.progressBasisPoints / 100}%`,
          }}
        />
      </div>

      {item.description && (
        <div className="space-y-2">
          <h4 className="font-semibold">About this learning item</h4>

          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">
            {item.description}
          </p>
        </div>
      )}

      <GrowthAssociationSummary
        references={item}
        index={associationIndex}
      />

      {item.notes && (
        <div className="space-y-2 rounded-2xl border border-border p-4">
          <h4 className="font-semibold">Personal notes</h4>

          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">
            {item.notes}
          </p>
        </div>
      )}

      {item.targetCompletionDate && (
        <p className="text-sm text-muted">
          Target completion:{" "}
          <span className="font-medium">
            {item.targetCompletionDate}
          </span>
        </p>
      )}

      {item.url && (
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="button-secondary inline-flex items-center gap-2"
        >
          <ExternalLink className="h-4 w-4" />
          Open learning resource
        </a>
      )}

      {itemReady && query.isReady && !consistent && (
        <div
          role="alert"
          className="space-y-3 rounded-xl border border-warning/30 bg-warning/5 p-4"
        >
          <p className="text-sm text-warning">
            The learning catalog and detail information
            have different versions. Refresh before
            making changes.
          </p>

          <button
            type="button"
            disabled={locked}
            className="button-secondary"
            onClick={() => {
              if (!mutation.hasUnresolvedOperation()) {
                mutation.refreshAll();
              }
            }}
          >
            Refresh learning information
          </button>
        </div>
      )}

      {!archived && (
        <div
          ref={managementRef}
          tabIndex={-1}
          className="space-y-4 border-t border-border pt-5"
        >
          <div>
            <h4 className="font-semibold">
              Manage your learning
            </h4>

            <p className="mt-1 text-xs text-muted">
              Update your progress and keep your learning
              journey current.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {item.progressMode === "manual" && (
              <button
                type="button"
                disabled={
                  progressRestriction !== null ||
                  !ready ||
                  selection !== null ||
                  unitEditorOpen ||
                  lifecycleOriginal !== null
                }
                className="button-primary inline-flex items-center gap-2"
                onClick={() => openAction("progress")}
              >
                <ChartNoAxesColumnIncreasing className="h-4 w-4" />
                Update progress
              </button>
            )}

            <button
              type="button"
              disabled={
                  statusRestriction !== null ||
                  !ready ||
                  selection !== null ||
                  unitEditorOpen ||
                  lifecycleOriginal !== null
                }
              className="button-secondary inline-flex items-center gap-2"
              onClick={() => openAction("status")}
            >
              <ListChecks className="h-4 w-4" />
              Change status
            </button>

            <button
              type="button"
              disabled={
                  modeRestriction !== null ||
                  !ready ||
                  selection !== null ||
                  unitEditorOpen ||
                  lifecycleOriginal !== null
                }
              className="button-secondary inline-flex items-center gap-2"
              onClick={() => openAction("mode")}
            >
              <SlidersHorizontal className="h-4 w-4" />
              Tracking method
            </button>
          </div>
        </div>
      )}

      {!archived && item.status === "abandoned" && (
        <div className="rounded-xl border border-warning/30 bg-warning/5 p-4">
          <p className="text-sm font-medium text-warning">
            Learning is abandoned
          </p>

          <p className="mt-1 text-xs text-muted">
            {modeRestriction} Use Change status to resume
            learning when a valid transition is available.
          </p>
        </div>
      )}

      {!archived && statusRestriction && (
        <p className="text-xs text-muted">
          {statusRestriction}
        </p>
      )}

      {selection && (
        <ScrollSection
          trigger={selection.action}
          label="Learning progress editor"
          force
        >
          <LearningProgressEditor
            key={`${selection.action}:${selection.original.id}`}
            original={selection.original}
            action={selection.action}
            canSubmit={
              ready &&
              !archived &&
              getLearningProgressActionRestriction(
                item,
                selection.action,
              ) === null &&
              selection.original.version === item.version
            }
            onClose={() => {
              setSelection(null);
              setManagementReturn("progress");
              mutation.clearError();
            }}
          />
        </ScrollSection>
      )}

      <div
        ref={lifecycleRef}
        tabIndex={-1}
        className="space-y-4 border-t border-border pt-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="font-semibold">
              Learning item lifecycle
            </h4>

            <p className="mt-1 text-xs text-muted">
              Manage whether this item appears in your
              active learning library.
            </p>
          </div>

          <button
            type="button"
            disabled={
              !ready ||
              selection !== null ||
              unitEditorOpen ||
              lifecycleOriginal !== null
            }
            className="button-secondary inline-flex items-center gap-2"
            onClick={() => {
              if (
                !ready ||
                selection !== null ||
                unitEditorOpen ||
                lifecycleOriginal !== null ||
                !query.data ||
                mutation.hasUnresolvedOperation()
              ) {
                return;
              }

              mutation.clearError();
              setManagementReturn(null);
              setLifecycleOriginal(query.data.item);
            }}
          >
            {archived
              ? <RotateCcw className="h-4 w-4" />
              : <Archive className="h-4 w-4" />}

            {archived ? "Restore item" : "Archive item"}
          </button>
        </div>

        {lifecycleOriginal && (
          <ScrollSection
            trigger={lifecycleOriginal.id}
            label="Learning item lifecycle editor"
            force
          >
            <LearningLifecycleEditor
              key={lifecycleOriginal.id}
              original={lifecycleOriginal}
              canSubmit={
                ready &&
                lifecycleOriginal.version === item.version
              }
              onClose={() => {
                setLifecycleOriginal(null);
                setManagementReturn("lifecycle");
                mutation.clearError();
              }}
            />
          </ScrollSection>
        )}
      </div>

      {query.data && (
        <LearningUnitsWorkspace
          key={item.id}
          item={query.data.item}
          units={query.data.units}
          ready={
            ready &&
            selection === null &&
            lifecycleOriginal === null
          }
          editorOpen={unitEditorOpen}
          onEditorOpenChange={setUnitEditorOpen}
        />
      )}

      {query.isReady && consistent && query.data && (
        <LearningProgressHistory
          events={query.data.progressEvents}
          units={query.data.units}
        />
      )}

      {!ready && !archived && (
        <p role="status" className="text-xs text-muted">
          Current data must be available before updating progress.
        </p>
      )}
    </section>
  );
}
