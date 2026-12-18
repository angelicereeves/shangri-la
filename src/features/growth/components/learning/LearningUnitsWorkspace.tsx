"use client";

import {
  getLearningUnitRestriction,
} from "../../shared/learningLifecycleAvailability";

import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import ConfirmationDialogHost from "@/components/shared/ConfirmationDialogHost";
import { useConfirmationDialog } from "@/hooks/useConfirmationDialog";

import ScrollSection from "@/components/shared/ScrollSection";
import { useScrollToSection } from "@/hooks/useScrollToSection";
import PaginationControls from "@/components/shared/PaginationControls";
import { useCollectionPagination } from "@/hooks/useCollectionPagination";
import { GROWTH_PAGINATION } from "@/config/growth";

import {
  Layers,
  Plus,
  Search,
} from "lucide-react";

import type {
  GrowthLearningItem,
  GrowthLearningUnit,
} from "@/types/growth/learning";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  buildLearningUnitArchiveRequest,
  buildLearningUnitRestoreRequest,
  buildLearningUnitStatusRequest,
  getNextLearningUnitOrder,
} from "../../shared/learningUnitRequests";

import LearningUnitCard from "./LearningUnitCard";
import LearningUnitEditor from "./LearningUnitEditor";

type UnitEditorSelection =
  | { mode: "create"; nextOrder: number }
  | { mode: "edit"; original: GrowthLearningUnit };

interface Props {
  item: GrowthLearningItem;
  units: readonly GrowthLearningUnit[];
  ready: boolean;
  editorOpen: boolean;
  onEditorOpenChange: (open: boolean) => void;
}

export default function LearningUnitsWorkspace({
  item,
  units,
  ready,
  editorOpen,
  onEditorOpenChange,
}: Props) {
  const mutation = useGrowthMutationContext();
  const confirmation = useConfirmationDialog();

  const [editor, setEditor] =
    useState<UnitEditorSelection | null>(null);

  const [search, setSearch] = useState("");

  const [returnDestination, setReturnDestination] =
    useState<{
      id: string;
      revision: number;
    } | null>(null);

  const { ref: unitsHeaderRef } =
    useScrollToSection<HTMLDivElement>(
      returnDestination?.id === "units-header"
        ? returnDestination.revision
        : null,
      {
        force: true,
        onScrolled: () => setReturnDestination(null),
      },
    );

  const [visibility, setVisibility] =
    useState<"active" | "archived" | "all">("active");

  const [error, setError] =
    useState<string | null>(null);

  const unitRestriction =
    getLearningUnitRestriction(item);

  const readOnly = unitRestriction !== null;

  const locked =
    mutation.isSaving || mutation.hasPendingRetry;

  const actionsDisabled =
    !ready ||
    readOnly ||
    locked ||
    editorOpen ||
    editor !== null ||
    confirmation.isOpen;

  const latestState = useRef<{
    item: GrowthLearningItem;
    units: readonly GrowthLearningUnit[];
    ready: boolean;
    readOnly: boolean;
    editorOpen: boolean;
    locked: boolean;
  } | null>(null);

  useLayoutEffect(() => {
    latestState.current = {
      item,
      units,
      ready,
      readOnly,
      editorOpen: editorOpen || editor !== null,
      locked,
    };

    return () => {
      latestState.current = null;
    };
  }, [
    item,
    units,
    ready,
    readOnly,
    editorOpen,
    editor,
    locked,
  ]);

  function canExecuteConfirmedAction(
    originalUnit: GrowthLearningUnit,
  ): boolean {
    const latest = latestState.current;

    if (
      !latest ||
      !latest.ready ||
      latest.readOnly ||
      latest.editorOpen ||
      latest.locked ||
      mutation.hasUnresolvedOperation() ||
      latest.item.id !== item.id ||
      latest.item.version !== item.version
    ) {
      return false;
    }

    const currentUnit = latest.units.find(
      (unit) => unit.id === originalUnit.id,
    );

    return (
      currentUnit !== undefined &&
      currentUnit.version === originalUnit.version &&
      currentUnit.archivedAt === originalUnit.archivedAt &&
      currentUnit.status === originalUnit.status
    );
  }

  const original =
    editor?.mode === "edit"
      ? editor.original
      : undefined;

  const currentUnit = original
    ? units.find((unit) => unit.id === original.id)
    : undefined;

  const originalCurrent =
    !original ||
    (
      currentUnit !== undefined &&
      currentUnit.version === original.version &&
      currentUnit.archivedAt === undefined
    );

  const activeUnits = units.filter(
    (unit) => unit.archivedAt === undefined,
  );

  const completedUnits = activeUnits.filter(
    (unit) => unit.status === "completed",
  ).length;

  const visibleUnits = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return units.filter((unit) => {
      const archived = unit.archivedAt !== undefined;

      if (visibility === "active" && archived) {
        return false;
      }

      if (visibility === "archived" && !archived) {
        return false;
      }

      return [
        unit.title,
        unit.description,
        unit.notes,
      ].some(
        (value) =>
          value?.toLowerCase().includes(normalizedSearch),
      );
    });
  }, [units, search, visibility]);

  const {
    pagination,
    changePage,
    changePageSize,
    resetPage,
    revealItem,
  } = useCollectionPagination(
    visibleUnits,
    GROWTH_PAGINATION.learningPageSize,
  );

  function openCreate() {
    if (
      actionsDisabled ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    mutation.clearError();
    setError(null);

    setReturnDestination(null);

    setEditor({
      mode: "create",
      nextOrder: getNextLearningUnitOrder(units),
    });

    onEditorOpenChange(true);
  }

  function openEdit(unit: GrowthLearningUnit) {
    if (
      actionsDisabled ||
      unit.archivedAt !== undefined ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    mutation.clearError();
    setError(null);
    setReturnDestination(null);
    setEditor({ mode: "edit", original: unit });
    onEditorOpenChange(true);
  }

  function closeEditor() {
    if (mutation.hasUnresolvedOperation()) {
      return;
    }

    const destination =
      original &&
      revealItem((unit) => unit.id === original.id)
        ? original.id
        : "units-header";

    setReturnDestination((previous) => ({
      id: destination,
      revision: (previous?.revision ?? 0) + 1,
    }));

    setEditor(null);
    onEditorOpenChange(false);
    mutation.clearError();
  }

  async function toggleCompletion(
    unit: GrowthLearningUnit,
  ) {
    if (
      confirmation.hasPendingConfirmation() ||
      actionsDisabled ||
      unit.archivedAt !== undefined ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    setError(null);
    mutation.clearError();

    const nextStatus =
      unit.status === "completed"
        ? "not-started"
        : "completed";

    if (unit.status === "completed") {
      const confirmed = await confirmation.request({
        title: "Reopen learning unit?",
        description:
          `Reopen "${unit.title}"? This may reduce your overall learning progress.`,
        confirmLabel: "Reopen unit",
        tone: "warning",
      });

      if (!confirmed) {
        return;
      }

      if (!canExecuteConfirmedAction(unit)) {
        if (latestState.current) {
          setError(
            "Learning information changed. Review the latest version before trying again.",
          );
        }

        return;
      }
    }

    const parsed = buildLearningUnitStatusRequest(
      unit,
      nextStatus,
    );

    if (!parsed.success) {
      setError(
        parsed.error.issues
          .map((issue) => issue.message)
          .join(" "),
      );
      return;
    }

    await mutation.execute(parsed.data);
  }

  async function changeLifecycle(
    unit: GrowthLearningUnit,
  ) {
    if (
      confirmation.hasPendingConfirmation() ||
      actionsDisabled ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    const restoring = unit.archivedAt !== undefined;

    const confirmed = await confirmation.request({
      title: restoring
        ? "Restore learning unit?"
        : "Archive learning unit?",
      description: restoring
        ? `Restore "${unit.title}" to your active learning units?`
        : `Archive "${unit.title}"? Its history will be preserved, but your overall learning progress may change.`,
      confirmLabel: restoring
        ? "Restore unit"
        : "Archive unit",
      tone: restoring ? "standard" : "warning",
    });

    if (!confirmed) {
      return;
    }

    if (!canExecuteConfirmedAction(unit)) {
      if (latestState.current) {
        setError(
          "Learning information changed. Review the latest version before trying again.",
        );
      }

      return;
    }

    setError(null);
    mutation.clearError();

    if (restoring) {
      const parsed = buildLearningUnitRestoreRequest(unit);

      if (!parsed.success) {
        setError(
          parsed.error.issues
            .map((issue) => issue.message)
            .join(" "),
        );
        return;
      }

      await mutation.execute(parsed.data);
      return;
    }

    const parsed = buildLearningUnitArchiveRequest(unit);

    if (!parsed.success) {
      setError(
        parsed.error.issues
          .map((issue) => issue.message)
          .join(" "),
      );
      return;
    }

    await mutation.execute(parsed.data);
  }

  return (
    <section className="min-w-0 space-y-5 border-t border-border pt-6">
      <ConfirmationDialogHost controller={confirmation} />

      {unitRestriction && (
        <p
          role="status"
          className="rounded-xl border border-border bg-background p-3 text-xs text-muted"
        >
          {unitRestriction}
        </p>
      )}
      <div
        ref={unitsHeaderRef}
        tabIndex={-1}
        className="flex flex-wrap items-start justify-between gap-3"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Layers className="h-5 w-5" />
          </div>

          <div>
            <h4 className="font-semibold">
              Learning units
            </h4>

            <p className="mt-1 text-sm text-muted">
              {completedUnits} of {activeUnits.length} active
              units completed
            </p>
          </div>
        </div>

        {!readOnly && (
          <button
            type="button"
            disabled={actionsDisabled}
            className="button-primary inline-flex items-center gap-2"
            onClick={openCreate}
          >
            <Plus className="h-4 w-4" />
            Add unit
          </button>
        )}
      </div>

      <p className="text-xs leading-relaxed text-muted">
        {item.progressMode === "units"
          ? "Completing active units contributes to your overall learning progress."
          : "Units organize your learning, but your overall progress is tracked manually."}
      </p>

      {editor && (
        <ScrollSection
          trigger={original?.id ?? "create-unit"}
          label="Learning unit editor"
          force
        >
          <LearningUnitEditor
            key={original?.id ?? "create-unit"}
            learningItemId={item.id}
            original={original}
            nextOrder={
              editor.mode === "create"
                ? editor.nextOrder
                : 0
            }
            canSubmit={
              ready &&
              !readOnly &&
              originalCurrent
            }
            onClose={closeEditor}
          />
        </ScrollSection>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />

          <input
            type="search"
            aria-label="Search learning units"
            className="input-field w-full pl-10"
            placeholder="Search units..."
            value={search}
            onChange={(event) => {
                    setSearch(event.target.value);
                    resetPage();
                    setReturnDestination(null);
                  }}
          />
        </div>

        <select
          aria-label="Unit visibility"
          className="input-field w-full"
          value={visibility}
          onChange={(event) => {
                    setVisibility(
              event.target.value as typeof visibility,
            );
                    resetPage();
                    setReturnDestination(null);
                  }}
        >
          <option value="active">Active units</option>
          <option value="archived">Archived units</option>
          <option value="all">All units</option>
        </select>
      </div>

      {visibleUnits.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-8 text-center">
          <Layers className="mx-auto mb-3 h-8 w-8 text-muted" />

          <p className="font-medium">
            {units.length === 0
              ? "Break your learning into smaller steps"
              : "No matching units"}
          </p>

          <p className="mt-2 text-sm text-muted">
            {units.length === 0
              ? "Add chapters, lessons, or milestones to organize your progress."
              : "Try changing your search or visibility filter."}
          </p>
        </div>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {pagination.items.map((unit) => (
            <ScrollSection
              key={unit.id}
              trigger={
                returnDestination?.id === unit.id
                  ? returnDestination.revision
                  : null
              }
              className="flex min-w-0 flex-col [&>article]:flex-1"
              onScrolled={() => setReturnDestination(null)}
              force
            >
              <LearningUnitCard
                unit={unit}
                readOnly={readOnly}
                actionsDisabled={actionsDisabled}
                onEdit={openEdit}
                onToggleCompletion={toggleCompletion}
                onLifecycle={changeLifecycle}
              />
            </ScrollSection>
          ))}
        </div>
      )}

      <PaginationControls
        pagination={pagination}
        locale="en"
        itemLabel="learning units"
        navigationLabel="Learning unit pagination"
        onPageChange={(page) => {
          setReturnDestination(null);
          changePage(page);
        }}
        onPageSizeChange={(pageSize) => {
          setReturnDestination(null);
          changePageSize(pageSize);
        }}
      />
    </section>
  );
}
