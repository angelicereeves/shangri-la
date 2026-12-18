"use client";

import ScrollSection from "@/components/shared/ScrollSection";

import {
  useMemo,
  useState,
} from "react";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  RefreshCw,
  LoaderCircle,
  AlertCircle,
  Layers,
  Tags,
} from "lucide-react";

import {
  useGrowthOrganization,
} from "../../hooks/useGrowthOrganization";

import {
  buildOrganizationHierarchy,
  filterOrganizationHierarchy,
  type OrganizationVisibility,
} from "../../shared/organizationHierarchy";

import OrganizationStatistics from "./OrganizationStatistics";
import OrganizationSearch from "./OrganizationSearch";

import {
  searchOrganizationHierarchy,
  countVisibleOrganizationEntities,
} from "../../shared/organizationSearch";
import OrganizationTree from "./OrganizationTree";
import OrganizationTags from "./OrganizationTags";
import OrganizationEditor from "./OrganizationEditor";
import OrganizationMovementEditor from "./OrganizationMovementEditor";

import OrganizationActionEditor, {
  type OrganizationAction,
  type OrganizationActionSelection,
} from "./OrganizationActionEditor";

import {
  resolveOrganizationActionTarget,
  isOrganizationActionTargetCurrent,
  canArchiveOrganizationTarget,
  canRestoreOrganizationTarget,
  buildOrganizationLifecycleRequest,
  buildOrganizationReorderRequest,
} from "../../shared/organizationActions";

import {
  resolveOrganizationMovementTarget,
  getOrganizationMovementDestinations,
  getOrganizationMovementAvailability,
  getOrganizationMovementParentName,
  canMoveOrganizationEntity,
  buildOrganizationMovementRequest,
  type OrganizationMovableKind,
  type OrganizationMovementTarget,
} from "../../shared/organizationMovement";

import {
  buildOrganizationUpdateRequest,
  hasOrganizationEditableChanges,
} from "../../shared/organizationUpdate";

import {
  resolveOrganizationEditTarget,
  getOrganizationEditAvailability,
} from "../../shared/organizationEditTarget";
import OrganizationCreationToolbar from "./OrganizationCreationToolbar";

import {
  buildOrganizationCreationRequest,
  getOrganizationCreationOrder,
} from "../../shared/organizationCreation";

import {
  getOrganizationEditorParents,
} from "../../shared/organizationEditorParents";

import type {
  OrganizationEditorDraft,
  OrganizationEditorKind,
  OrganizationEditorTarget,
} from "./organizationEditorTypes";

export default function OrganizationWorkspace() {
  const mutation = useGrowthMutationContext();

  const query = useGrowthOrganization({
    archive: "all",
    refreshRevision: mutation.refreshRevision,
  });

  const [editorTarget, setEditorTarget] =
    useState<OrganizationEditorTarget | null>(null);

  const [movementTarget, setMovementTarget] =
    useState<OrganizationMovementTarget | null>(null);

  const [actionSelection, setActionSelection] =
    useState<OrganizationActionSelection | null>(null);

  const hasOpenEditor =
    editorTarget !== null ||
    movementTarget !== null ||
    actionSelection !== null;

  const [validationError, setValidationError] =
    useState<string | null>(null);

  const [submittedOperationId, setSubmittedOperationId] =
    useState<string | null>(null);

  const [visibility, setVisibility] =
    useState<OrganizationVisibility>("active");

  const [search, setSearch] = useState("");

  const hierarchy = useMemo(() => {
    if (!query.data) {
      return null;
    }

    return buildOrganizationHierarchy({
      domains: query.data.domains.map(
        (record) => record.entity,
      ),
      categories: query.data.categories.map(
        (record) => record.entity,
      ),
      subcategories: query.data.subcategories.map(
        (record) => record.entity,
      ),
      tags: query.data.tags.map(
        (record) => record.entity,
      ),
    });
  }, [query.data]);

  const visible = useMemo(
    () =>
      hierarchy
        ? filterOrganizationHierarchy(
            hierarchy,
            visibility,
          )
        : null,
    [hierarchy, visibility],
  );

  const searchResults = useMemo(
    () =>
      visible
        ? searchOrganizationHierarchy(
            visible,
            search,
          )
        : null,
    [visible, search],
  );

  const searchResultCount = searchResults
    ? countVisibleOrganizationEntities(searchResults)
    : 0;

  const editorParents = useMemo(
    () =>
      hierarchy && editorTarget
        ? getOrganizationEditorParents(
            hierarchy,
            editorTarget.kind,
          )
        : [],
    [hierarchy, editorTarget],
  );

  const editAvailability =
    hierarchy && editorTarget
      ? getOrganizationEditAvailability(
          hierarchy,
          editorTarget,
        )
      : "current";

  const movementDestinations = useMemo(
    () =>
      hierarchy && movementTarget
        ? getOrganizationMovementDestinations(
            hierarchy,
            movementTarget,
          )
        : [],
    [hierarchy, movementTarget],
  );

  const movementAvailability =
    hierarchy && movementTarget
      ? getOrganizationMovementAvailability(
          hierarchy,
          movementTarget,
        )
      : "current";

  const movementParentName =
    hierarchy && movementTarget
      ? getOrganizationMovementParentName(
          hierarchy,
          movementTarget,
        )
      : null;

  const actionAvailable =
    hierarchy !== null &&
    actionSelection !== null &&
    isOrganizationActionTargetCurrent(
      hierarchy,
      actionSelection.target,
    ) &&
    (
      actionSelection.action === "archive"
        ? canArchiveOrganizationTarget(
            actionSelection.target,
          )
        : actionSelection.action === "restore"
          ? canRestoreOrganizationTarget(
              hierarchy,
              actionSelection.target,
            )
          : actionSelection.target.kind !== "tag" &&
            actionSelection.target.archiveStatus === "active"
    );

  const completedEditor =
    submittedOperationId !== null &&
    mutation.completedOperationId ===
      submittedOperationId;

  // A successful original submission or retry
  // completes the corresponding editor.
  if (completedEditor) {
    setEditorTarget(null);
    setMovementTarget(null);
    setActionSelection(null);
    setSubmittedOperationId(null);
    setValidationError(null);
  }

  function closeEditor() {
    setEditorTarget(null);
    setMovementTarget(null);
    setActionSelection(null);
    setSubmittedOperationId(null);
    setValidationError(null);
    mutation.clearError();
  }

  function openEditor(
    kind: OrganizationEditorKind,
  ) {
    if (
      !hierarchy ||
      !query.isReady ||
      hasOpenEditor ||
      hasIntegrityIssue ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    mutation.clearError();
    setValidationError(null);
    setSubmittedOperationId(null);

    setEditorTarget({ kind });
  }

  function openEdit(
    kind: OrganizationEditorKind,
    entityId: string,
  ) {
    if (
      !hierarchy ||
      !query.isReady ||
      hasOpenEditor ||
      hasIntegrityIssue ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    const target = resolveOrganizationEditTarget(
      hierarchy,
      kind,
      entityId,
    );

    if (!target) {
      return;
    }

    mutation.clearError();
    setValidationError(null);
    setSubmittedOperationId(null);
    setEditorTarget(target);
  }

  async function submitEditor(
    draft: OrganizationEditorDraft,
  ): Promise<boolean> {
    if (
      !hierarchy ||
      !query.isReady ||
      !editorTarget ||
      hasIntegrityIssue ||
      mutation.hasUnresolvedOperation()
    ) {
      return false;
    }

    const kind = editorTarget.kind;

    if (editorTarget.entity) {
      if (editAvailability !== "current") {
        setValidationError(
          "This entity changed while you were editing. Close the editor and reopen it using the latest data.",
        );

        return false;
      }

      if (
        !hasOrganizationEditableChanges(
          kind,
          editorTarget.entity,
          draft,
        )
      ) {
        return false;
      }

      const parsed = buildOrganizationUpdateRequest(
        kind,
        editorTarget.entity,
        draft,
      );

      if (!parsed.success) {
        setValidationError(
          parsed.error.issues
            .map((issue) => issue.message)
            .join(" "),
        );

        return false;
      }

      setValidationError(null);

      setSubmittedOperationId(
        parsed.data.operationId,
      );

      const outcome =
        await mutation.execute(parsed.data);

      return outcome.status === "success";
    }

    if (
      (kind === "category" ||
        kind === "subcategory") &&
      !getOrganizationEditorParents(
        hierarchy,
        kind,
      ).some(
        (parent) => parent.id === draft.parentId,
      )
    ) {
      setValidationError(
        "Select an active parent.",
      );

      return false;
    }

    const order =
      getOrganizationCreationOrder(
        hierarchy,
        kind,
        draft.parentId,
      );

    const parsed =
      buildOrganizationCreationRequest(
        kind,
        draft,
        order,
      );

    if (!parsed.success) {
      setValidationError(
        parsed.error.issues
          .map((issue) => issue.message)
          .join(" "),
      );

      return false;
    }

    setValidationError(null);

    setSubmittedOperationId(
      parsed.data.operationId,
    );

    const outcome =
      await mutation.execute(parsed.data);

    return outcome.status === "success";
  }

  function openMovement(
    kind: OrganizationMovableKind,
    entityId: string,
  ) {
    if (
      !hierarchy ||
      !query.isReady ||
      hasOpenEditor ||
      hasIntegrityIssue ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    const target =
      resolveOrganizationMovementTarget(
        hierarchy,
        kind,
        entityId,
      );

    if (!target) {
      return;
    }

    mutation.clearError();
    setValidationError(null);
    setSubmittedOperationId(null);
    setMovementTarget(target);
  }

  async function submitMovement(
    destinationId: string,
  ): Promise<boolean> {
    if (
      !hierarchy ||
      !query.isReady ||
      !movementTarget ||
      hasIntegrityIssue ||
      mutation.hasUnresolvedOperation()
    ) {
      return false;
    }

    if (
      !canMoveOrganizationEntity(
        hierarchy,
        movementTarget,
        destinationId,
      )
    ) {
      setValidationError(
        "The selected movement is no longer available. Review the current entity and destination.",
      );

      return false;
    }

    const parsed =
      buildOrganizationMovementRequest(
        movementTarget,
        destinationId,
      );

    if (!parsed.success) {
      setValidationError(
        parsed.error.issues
          .map((issue) => issue.message)
          .join(" "),
      );

      return false;
    }

    setValidationError(null);

    setSubmittedOperationId(
      parsed.data.operationId,
    );

    const request = parsed.data;

    const outcome =
      request.operationType === "organization.moveCategory"
        ? await mutation.execute(request)
        : await mutation.execute(request);

    return outcome.status === "success";
  }

  function openAction(
    action: OrganizationAction,
    kind: OrganizationEditorKind,
    entityId: string,
  ) {
    if (
      !hierarchy ||
      !query.isReady ||
      hasOpenEditor ||
      hasIntegrityIssue ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    const target = resolveOrganizationActionTarget(
      hierarchy,
      kind,
      entityId,
    );

    if (!target) {
      return;
    }

    if (
      action === "archive" &&
      !canArchiveOrganizationTarget(target)
    ) {
      return;
    }

    if (
      action === "reorder" &&
      (
        target.kind === "tag" ||
        target.archiveStatus !== "active"
      )
    ) {
      return;
    }

    mutation.clearError();
    setValidationError(null);
    setSubmittedOperationId(null);

    setActionSelection({
      action,
      target,
    });
  }

  async function submitAction(
    order?: number,
  ): Promise<boolean> {
    if (
      !hierarchy ||
      !query.isReady ||
      !actionSelection ||
      !actionAvailable ||
      hasIntegrityIssue ||
      mutation.hasUnresolvedOperation()
    ) {
      return false;
    }

    const { action, target } = actionSelection;

    if (action === "reorder") {
      if (
        target.kind === "tag" ||
        order === undefined ||
        order === target.order
      ) {
        return false;
      }

      const parsed = buildOrganizationReorderRequest(
        {
          ...target,
          kind: target.kind,
        },
        order,
      );

      if (!parsed.success) {
        setValidationError(
          parsed.error.issues
            .map((issue) => issue.message)
            .join(" "),
        );

        return false;
      }

      setValidationError(null);
      setSubmittedOperationId(
        parsed.data.operationId,
      );

      const outcome =
        await mutation.execute(parsed.data);

      return outcome.status === "success";
    }

    const parsed = buildOrganizationLifecycleRequest(
      target,
      action,
    );

    if (!parsed.success) {
      setValidationError(
        parsed.error.issues
          .map((issue) => issue.message)
          .join(" "),
      );

      return false;
    }

    setValidationError(null);
    setSubmittedOperationId(
      parsed.data.operationId,
    );

    const outcome =
      await mutation.execute(parsed.data);

    return outcome.status === "success";
  }

  const filters = [
    {
      id: "active",
      label: "Active",
      count: hierarchy?.statistics.active,
    },
    {
      id: "archived",
      label: "Archived",
      count: hierarchy
        ? hierarchy.statistics.directlyArchived +
          hierarchy.statistics.inheritedArchived
        : undefined,
    },
    {
      id: "all",
      label: "All",
      count: hierarchy
        ? hierarchy.statistics.active +
          hierarchy.statistics.directlyArchived +
          hierarchy.statistics.inheritedArchived
        : undefined,
    },
  ] as const;

  const hasIntegrityIssue =
    hierarchy !== null &&
    (
      hierarchy.orphanedCategories.length > 0 ||
      hierarchy.orphanedSubcategories.length > 0
    );

  return (
    <section className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">
            Organization
          </h2>

          <p className="mt-1 max-w-2xl text-sm text-muted">
            Create structure around your interests,
            ambitions and development. Organize your
            growth in a way that makes sense to you.
          </p>
        </div>

        <button
          type="button"
          disabled={query.loading}
          onClick={query.refresh}
          className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-medium text-primary hover:bg-primary/10 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-4 w-4 ${
              query.loading ? "animate-spin" : ""
            }`}
          />

          Refresh
        </button>
      </div>

      {query.loading && !hierarchy && (
        <div
          role="status"
          className="flex min-h-64 items-center justify-center gap-3 text-sm text-muted"
        >
          <LoaderCircle className="h-6 w-6 animate-spin text-primary" />
          Loading your organization...
        </div>
      )}

      {query.error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-danger/20 bg-danger/5 p-4"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />

          <div>
            <h3 className="font-semibold">
              Unable to load organization
            </h3>

            <p className="mt-1 text-sm text-muted">
              {query.error}
            </p>

            {hierarchy && (
              <p className="mt-2 text-xs text-muted">
                Previously loaded data is shown below
                and may be outdated.
              </p>
            )}

            <button
              type="button"
              onClick={query.refresh}
              className="mt-3 text-sm font-medium text-primary"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {query.isRefreshing && (
        <p
          role="status"
          className="flex items-center gap-2 text-sm text-muted"
        >
          <LoaderCircle className="h-4 w-4 animate-spin text-primary" />
          Refreshing organization...
        </p>
      )}

      {hasIntegrityIssue && (
        <div
          role="alert"
          className="rounded-xl border border-warning/20 bg-warning/10 p-4 text-sm"
        >
          Some organization records have missing parent
          references. Affected records are excluded
          from the hierarchy.
        </div>
      )}

      {hierarchy && visible && (
        <>
          <OrganizationStatistics
            statistics={hierarchy.statistics}
          />

          <OrganizationCreationToolbar
            disabled={
              !query.isReady ||
              hasOpenEditor ||
              mutation.isSaving ||
              mutation.hasPendingRetry ||
              hasIntegrityIssue
            }
            canCreateCategory={
              getOrganizationEditorParents(
                hierarchy,
                "category",
              ).length > 0
            }
            canCreateSubcategory={
              getOrganizationEditorParents(
                hierarchy,
                "subcategory",
              ).length > 0
            }
            onCreate={openEditor}
          />

          {actionSelection && !completedEditor && (
            <ScrollSection trigger={true}>
              <OrganizationActionEditor
                key={`${actionSelection.action}:${actionSelection.target.kind}:${actionSelection.target.entityId}`}
                selection={actionSelection}
                canSubmit={
                  query.isReady &&
                  !hasIntegrityIssue &&
                  actionAvailable
                }
                validationError={
                  !actionAvailable
                    ? actionSelection.action === "restore"
                      ? "Restoration is unavailable. The entity may have changed, or its parent must be restored first."
                      : "This entity changed or is no longer eligible for the selected action. Close and reopen the editor."
                    : validationError
                }
                onClearValidation={() =>
                  setValidationError(null)
                }
                onSubmit={submitAction}
                onClose={closeEditor}
              />
            </ScrollSection>
          )}

          {movementTarget && !completedEditor && (
            <ScrollSection trigger={true}>
              <OrganizationMovementEditor
                key={`${movementTarget.kind}:${movementTarget.entityId}`}
                target={movementTarget}
                currentParentName={
                  movementParentName ?? "Unavailable parent"
                }
                destinations={movementDestinations}
                availability={movementAvailability}
                canSubmit={
                  query.isReady &&
                  !hasIntegrityIssue &&
                  movementAvailability === "current"
                }
                validationError={validationError}
                onClearValidation={() =>
                  setValidationError(null)
                }
                onSubmit={submitMovement}
                onClose={closeEditor}
              />
            </ScrollSection>
          )}

          {editorTarget && !completedEditor && (
            <ScrollSection trigger={true}>
              <OrganizationEditor
                key={`${editorTarget.kind}:${editorTarget.entity?.id ?? "new"}`}
                target={editorTarget}
                parents={editorParents}
                canSubmit={
                  query.isReady &&
                  !hasIntegrityIssue &&
                  editAvailability === "current"
                }
                validationError={
                  editAvailability === "changed"
                    ? "This entity has changed since you opened the editor. Your draft is preserved, but saving is disabled. Close and reopen the editor to use the latest version."
                    : editAvailability === "unavailable"
                      ? "This entity is no longer available for editing."
                      : validationError
                }
                onClearValidation={() =>
                  setValidationError(null)
                }
                onSubmit={submitEditor}
                onClose={closeEditor}
              />
            </ScrollSection>
          )}

          <OrganizationSearch
            value={search}
            resultCount={searchResultCount}
            onChange={setSearch}
          />

          <div className="flex flex-wrap gap-2 rounded-2xl border border-border bg-surface p-3">
            {filters.map((filter) => (
              <button
                key={filter.id}
                type="button"
                aria-pressed={visibility === filter.id}
                onClick={() => setVisibility(filter.id)}
                className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
                  visibility === filter.id
                    ? "bg-primary text-on-primary"
                    : "text-muted hover:bg-primary/10 hover:text-primary"
                }`}
              >
                {filter.label} ({filter.count ?? 0})
              </button>
            ))}
          </div>

          <section className="space-y-4">
            <div className="flex items-center gap-3">
              <Layers className="h-5 w-5 text-primary" />

              <div>
                <h3 className="font-semibold">
                  Domains &amp; categories
                </h3>

                <p className="text-sm text-muted">
                  Your personal growth hierarchy
                </p>
              </div>
            </div>

            <OrganizationTree
              domains={
                searchResults?.domains ?? visible.domains
              }
              onAction={openAction}
              onMove={openMovement}
              actionsDisabled={
                !query.isReady ||
                hasOpenEditor ||
                mutation.isSaving ||
                mutation.hasPendingRetry ||
                hasIntegrityIssue
              }
              onEdit={openEdit}
            />
          </section>

          <section className="space-y-4">
            <div className="flex items-center gap-3">
              <Tags className="h-5 w-5 text-primary" />

              <div>
                <h3 className="font-semibold">
                  Tags
                </h3>

                <p className="text-sm text-muted">
                  Connect related interests across domains
                </p>
              </div>
            </div>

            <OrganizationTags
              tags={
                searchResults?.tags ?? visible.tags
              }
              onAction={openAction}
              actionsDisabled={
                !query.isReady ||
                hasOpenEditor ||
                mutation.isSaving ||
                mutation.hasPendingRetry ||
                hasIntegrityIssue
              }
              onEdit={openEdit}
            />
          </section>
        </>
      )}
    </section>
  );
}
