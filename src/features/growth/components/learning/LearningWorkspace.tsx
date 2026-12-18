"use client";

import { useMemo, useState } from "react";

import { useOperationCompletion } from "@/hooks/useOperationCompletion";

import ScrollSection from "@/components/shared/ScrollSection";
import PaginationControls from "@/components/shared/PaginationControls";
import { useCollectionPagination } from "@/hooks/useCollectionPagination";
import { GROWTH_PAGINATION } from "@/config/growth";
import { useScrollToSection } from "@/hooks/useScrollToSection";

import {
  AlertCircle,
  BookOpen,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  Star,
} from "lucide-react";

import {
  GROWTH_LEARNING_ITEM_TYPES,
  type GrowthLearningItemType,
  type GrowthLearningItem,
} from "@/types/growth/learning";

import {
  GROWTH_LEARNING_ITEM_STATUSES,
  type GrowthLearningItemStatus,
} from "@/types/growth/lifecycle";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import {
  useGrowthLearning,
} from "../../hooks/useGrowthLearning";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  filterLearningCatalog,
  getLearningStatistics,
  LEARNING_STATUS_LABELS,
  LEARNING_TYPE_LABELS,
} from "../../shared/learningPresentation";

import { useGrowthOrganization } from "../../hooks/useGrowthOrganization";
import { useGrowthSkills } from "../../hooks/useGrowthSkills";

import {
  buildOrganizationHierarchy,
} from "../../shared/organizationHierarchy";

import {
  buildLearningCreationRequest,
  buildLearningUpdateRequest,
  hasLearningEditableChanges,
  type LearningEditorDraft,
} from "../../shared/learningEditorRequests";

import {
  getLearningEditAvailability,
  validateLearningEditorAssociations,
} from "../../shared/learningEditorAvailability";

import {
  createGrowthAssociationIndex,
} from "../../shared/associationPresentation";

import {
  getGrowthOrganizationOptions,
  getGrowthTagOptions,
} from "../../shared/organizationSelection";

import LearningEditor from "./LearningEditor";
import LearningDetailWorkspace from "./LearningDetailWorkspace";
import LearningCard from "./LearningCard";
import LearningStatistics from "./LearningStatistics";

type LearningEditorSelection =
  | { mode: "create" }
  | { mode: "edit"; original: GrowthLearningItem };

export default function LearningWorkspace() {
  const mutation = useGrowthMutationContext();
  const { refreshRevision } = mutation;

  const query = useGrowthLearning({
    archive: "all",
    refreshRevision,
  });

  const organizationQuery = useGrowthOrganization({
    archive: "all",
    refreshRevision,
  });

  const skillsQuery = useGrowthSkills({
    archive: "all",
    refreshRevision,
  });

  const [editor, setEditor] =
    useState<LearningEditorSelection | null>(null);

  const [detailItemId, setDetailItemId] =
    useState<string | null>(null);

  const [returnDestination, setReturnDestination] =
    useState<{ id: string; revision: number } | null>(null);

  const { ref: libraryRef } =
    useScrollToSection<HTMLDivElement>(
      returnDestination?.revision ?? null,
      {
        enabled: returnDestination?.id === "library",
        force: true,
        onScrolled: () => setReturnDestination(null),
      },
    );

  const detailItem = query.data?.find(
    (item) => item.id === detailItemId,
  );

  const [validationError, setValidationError] =
    useState<string | null>(null);

  const [submittedOperationId, setSubmittedOperationId] =
    useState<string | null>(null);

  const hierarchy = useMemo(() => {
    const snapshot = organizationQuery.data;

    if (!snapshot) {
      return null;
    }

    return buildOrganizationHierarchy({
      domains: snapshot.domains.map((record) => record.entity),
      categories: snapshot.categories.map((record) => record.entity),
      subcategories: snapshot.subcategories.map((record) => record.entity),
      tags: snapshot.tags.map((record) => record.entity),
    });
  }, [organizationQuery.data]);

  const associationsReady =
    organizationQuery.isReady &&
    skillsQuery.isReady &&
    hierarchy !== null &&
    hierarchy.orphanedCategories.length === 0 &&
    hierarchy.orphanedSubcategories.length === 0;

  const associationIndex = useMemo(
    () =>
      createGrowthAssociationIndex({
        organizationOptions: hierarchy
          ? getGrowthOrganizationOptions(hierarchy)
          : [],
        tagOptions: hierarchy
          ? getGrowthTagOptions(hierarchy)
          : [],
        skills: skillsQuery.data ?? [],
        organizationReady:
          organizationQuery.isReady &&
          hierarchy !== null &&
          hierarchy.orphanedCategories.length === 0 &&
          hierarchy.orphanedSubcategories.length === 0,
        skillsReady: skillsQuery.isReady,
      }),
    [
      hierarchy,
      organizationQuery.isReady,
      skillsQuery.data,
      skillsQuery.isReady,
    ],
  );

  const original =
    editor?.mode === "edit" ? editor.original : undefined;

  const editAvailability = getLearningEditAvailability(
    query.data ?? [],
    original,
  );

  const actionsDisabled =
    !query.isReady ||
    !associationsReady ||
    editor !== null ||
    detailItemId !== null ||
    mutation.isSaving ||
    mutation.hasPendingRetry;

  function returnToCatalog(itemId?: string) {
    const found =
      itemId !== undefined &&
      revealItem((item) => item.id === itemId);

    setReturnDestination((previous) => ({
      id: found ? itemId : "library",
      revision: (previous?.revision ?? 0) + 1,
    }));
  }

  function closeDetails() {
    if (mutation.hasUnresolvedOperation()) {
      return;
    }

    const destination =
      visibleItems.some((item) => item.id === detailItemId)
        ? detailItemId ?? undefined
        : undefined;

    setDetailItemId(null);
    mutation.clearError();
    returnToCatalog(destination);
  }

  function openDetails(item: GrowthLearningItem) {
    if (
      !query.isReady ||
      editor !== null ||
      detailItemId !== null ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    setReturnDestination(null);
    mutation.clearError();
    setDetailItemId(item.id);
  }

  function openCreate() {
    if (
      actionsDisabled ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    mutation.clearError();
    setValidationError(null);
    setSubmittedOperationId(null);
    setReturnDestination(null);
    setEditor({ mode: "create" });
  }

  function openEdit(item: GrowthLearningItem) {
    if (
      actionsDisabled ||
      item.archivedAt !== undefined ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    mutation.clearError();
    setValidationError(null);
    setSubmittedOperationId(null);
    setReturnDestination(null);
    setEditor({ mode: "edit", original: item });
  }

  function closeEditor() {
    const destination =
      original &&
      visibleItems.some((item) => item.id === original.id)
        ? original.id
        : undefined;

    returnToCatalog(destination);
    setEditor(null);
    setValidationError(null);
    setSubmittedOperationId(null);
    mutation.clearError();
  }

  async function submitEditor(
    draft: LearningEditorDraft,
  ): Promise<boolean> {
    if (
      !editor ||
      !query.isReady ||
      !associationsReady ||
      !hierarchy ||
      !skillsQuery.data ||
      mutation.hasUnresolvedOperation()
    ) {
      return false;
    }

    if (editAvailability !== "current") {
      setValidationError(
        "This learning item changed. Close the editor and reopen the latest version.",
      );
      return false;
    }

    const associationError =
      validateLearningEditorAssociations(
        draft,
        hierarchy,
        skillsQuery.data,
        original,
      );

    if (associationError) {
      setValidationError(associationError);
      return false;
    }

    if (original) {
      if (!hasLearningEditableChanges(original, draft)) {
        return false;
      }

      const parsed = buildLearningUpdateRequest(
        original,
        draft,
      );

      if (!parsed.success) {
        setValidationError(
          parsed.error.issues.map((issue) =>
            `${issue.path.join(".")}: ${issue.message}`,
          ).join("; "),
        );
        return false;
      }

      setSubmittedOperationId(parsed.data.operationId);

      const outcome = await mutation.execute(parsed.data);
      return outcome.status === "success";
    }

    const parsed = buildLearningCreationRequest(draft);

    if (!parsed.success) {
      setValidationError(
        parsed.error.issues.map((issue) =>
          `${issue.path.join(".")}: ${issue.message}`,
        ).join("; "),
      );
      return false;
    }

    setSubmittedOperationId(parsed.data.operationId);

    const outcome = await mutation.execute(parsed.data);
    return outcome.status === "success";
  }

  const [search, setSearch] = useState("");

  const [archive, setArchive] =
    useState<GrowthArchiveFilter>("active");

  const [type, setType] =
    useState<GrowthLearningItemType | "all">("all");

  const [status, setStatus] =
    useState<GrowthLearningItemStatus | "all">("all");

  const [favoritesOnly, setFavoritesOnly] =
    useState(false);

  const statistics = useMemo(
    () => getLearningStatistics(query.data ?? []),
    [query.data],
  );

  const visibleItems = filterLearningCatalog(
    query.data ?? [],
    {
      search,
      archive,
      type,
      status,
      favoritesOnly,
    },
  );

  const {
    pagination,
    changePage,
    changePageSize,
    resetPage,
    revealItem,
  } = useCollectionPagination(
    visibleItems,
    GROWTH_PAGINATION.learningPageSize,
  );

  const completedEditor = useOperationCompletion({
    operationId: submittedOperationId,
    completedOperationId: mutation.completedOperationId,
    onComplete: closeEditor,
  });

  function resetFilters() {
    setReturnDestination(null);
    resetPage();
    setSearch("");
    setArchive("active");
    setType("all");
    setStatus("all");
    setFavoritesOnly(false);
  }

  return (
    <section className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold">
            Your learning
          </h2>

          <p className="mt-1 text-sm text-muted">
            Explore new knowledge, track your education,
            and turn curiosity into progress.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="button-primary inline-flex items-center gap-2"
            disabled={actionsDisabled}
            onClick={openCreate}
          >
            <Plus className="h-4 w-4" />
            New learning item
          </button>

        <button
          type="button"
          className="button-secondary inline-flex items-center gap-2"
          disabled={
            query.loading ||
            organizationQuery.loading ||
            skillsQuery.loading ||
            mutation.isSaving ||
            mutation.hasPendingRetry
          }
          onClick={() => {
            query.refresh();
            organizationQuery.refresh();
            skillsQuery.refresh();
          }}
        >
          <RefreshCw
            className={`h-4 w-4 ${
              query.loading ? "animate-spin" : ""
            }`}
          />
          Refresh
        </button>
        </div>
      </div>

      {query.error && (
        <div
          role="alert"
          className="rounded-2xl border border-danger/30 bg-danger/5 p-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />

            <div>
              <p className="text-sm font-medium">
                {query.error}
              </p>

              {query.data && (
                <p className="mt-1 text-xs text-muted">
                  Previously loaded data may be outdated.
                </p>
              )}

              <button
                type="button"
                className="mt-3 text-sm font-medium text-primary"
                onClick={query.refresh}
              >
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {query.loading && !query.data && (
        <div
          role="status"
          className="flex items-center justify-center gap-3 rounded-2xl border border-border bg-surface p-12 text-muted"
        >
          <LoaderCircle className="h-5 w-5 animate-spin" />
          Loading your learning library...
        </div>
      )}

      {query.data && (
        <>
          <LearningStatistics statistics={statistics} />

          {detailItem && (
            <ScrollSection
              key={detailItem.id}
              trigger={detailItem.id}
              label="Learning details"
              force
            >
              <LearningDetailWorkspace
                key={detailItem.id}
                item={detailItem}
                associationIndex={associationIndex}
                itemReady={query.isReady}
                onClose={closeDetails}
              />
            </ScrollSection>
          )}

          {detailItemId && !detailItem && query.isReady && (
            <div
              role="alert"
              className="space-y-3 rounded-xl border border-warning/30 p-4"
            >
              <p className="text-sm text-warning">
                The selected learning item is unavailable.
              </p>

              <button
                type="button"
                className="button-secondary"
                disabled={
                  mutation.isSaving ||
                  mutation.hasPendingRetry
                }
                onClick={closeDetails}
              >
                Close details
              </button>
            </div>
          )}

          {(organizationQuery.error || skillsQuery.error) && (
            <div
              role="alert"
              className="rounded-xl border border-warning/30 bg-warning/5 p-4 text-sm"
            >
              Learning associations could not be loaded.
              Refresh before creating or editing items.
            </div>
          )}

          {hierarchy && (
            hierarchy.orphanedCategories.length > 0 ||
            hierarchy.orphanedSubcategories.length > 0
          ) && (
            <p
              role="alert"
              className="rounded-xl border border-danger/30 p-4 text-sm text-danger"
            >
              Organization integrity must be resolved before editing.
            </p>
          )}

          {editor && !completedEditor && hierarchy && skillsQuery.data && (
            <>
              {editAvailability !== "current" && query.isReady && (
                <p
                  role="alert"
                  className="rounded-xl border border-warning/30 p-4 text-sm text-warning"
                >
                  This learning item has changed or is unavailable.
                  Close and reopen the editor before saving.
                </p>
              )}

              <ScrollSection
                trigger={original?.id ?? "create-learning"}
                label="Learning item editor"
                force
              >
                <LearningEditor
                  key={original?.id ?? "create-learning"}
                  original={original}
                  hierarchy={hierarchy}
                  skills={skillsQuery.data}
                  canSubmit={
                    query.isReady &&
                    associationsReady &&
                    editAvailability === "current"
                  }
                  validationError={validationError}
                  onClearValidation={() => setValidationError(null)}
                  onSubmit={submitEditor}
                  onClose={closeEditor}
                />
              </ScrollSection>
            </>
          )}

          {query.isRefreshing && (
            <p role="status" className="text-xs text-muted">
              Updating your learning library...
            </p>
          )}

          <div className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />

              <input
                type="search"
                aria-label="Search learning items"
                placeholder="Search courses, books, providers..."
                className="input-field w-full pl-10"
                value={search}
                onChange={(event) => {
                    setSearch(event.target.value);
                    resetPage();
                    setReturnDestination(null);
                  }}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="space-y-1">
                <span className="text-xs font-medium text-muted">
                  Type
                </span>

                <select
                  className="input-field w-full"
                  value={type}
                  onChange={(event) => {
                    setType(
                      event.target.value as
                        GrowthLearningItemType | "all",
                    );
                    resetPage();
                    setReturnDestination(null);
                  }}
                >
                  <option value="all">All types</option>

                  {GROWTH_LEARNING_ITEM_TYPES.map(
                    (value) => (
                      <option key={value} value={value}>
                        {LEARNING_TYPE_LABELS[value]}
                      </option>
                    ),
                  )}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-muted">
                  Status
                </span>

                <select
                  className="input-field w-full"
                  value={status}
                  onChange={(event) => {
                    setStatus(
                      event.target.value as
                        GrowthLearningItemStatus | "all",
                    );
                    resetPage();
                    setReturnDestination(null);
                  }}
                >
                  <option value="all">All statuses</option>

                  {GROWTH_LEARNING_ITEM_STATUSES.map(
                    (value) => (
                      <option key={value} value={value}>
                        {LEARNING_STATUS_LABELS[value]}
                      </option>
                    ),
                  )}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-xs font-medium text-muted">
                  Visibility
                </span>

                <select
                  className="input-field w-full"
                  value={archive}
                  onChange={(event) => {
                    setArchive(
                      event.target.value as GrowthArchiveFilter,
                    );
                    resetPage();
                    setReturnDestination(null);
                  }}
                >
                  <option value="active">Active</option>
                  <option value="archived">Archived</option>
                  <option value="all">All items</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                aria-pressed={favoritesOnly}
                onClick={() => {
                  setFavoritesOnly((value) => !value);
                  resetPage();
                  setReturnDestination(null);
                }}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${
                  favoritesOnly
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted"
                }`}
              >
                <Star
                  className={`h-4 w-4 ${
                    favoritesOnly ? "fill-current" : ""
                  }`}
                />
                Favorites only
              </button>

              <button
                type="button"
                className="text-sm font-medium text-primary"
                onClick={resetFilters}
              >
                Reset filters
              </button>
            </div>
          </div>

          <div
            ref={libraryRef}
            tabIndex={-1}
            className="flex items-center justify-between"
          >
            <h3 className="font-semibold">
              Learning library
            </h3>

            <span className="text-sm text-muted">
              {visibleItems.length} items
            </span>
          </div>

          {visibleItems.length === 0 ? (
            <div className="rounded-3xl border border-border bg-surface p-10 text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <BookOpen className="h-8 w-8" />
              </div>

              <h3 className="text-lg font-semibold">
                {statistics.total === 0
                  ? "Never stop learning"
                  : "No matching learning items"}
              </h3>

              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
                {statistics.total === 0
                  ? "Your learning library will bring together the courses, books, tutorials, and educational experiences that help you grow."
                  : "Try adjusting your search or filters."}
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {pagination.items.map((item) => (
                <ScrollSection
                  key={item.id}
                  trigger={
                    returnDestination?.id === item.id
                      ? returnDestination.revision
                      : null
                  }
                  className="flex min-w-0 flex-col [&>article]:flex-1"
                  onScrolled={() => setReturnDestination(null)}
                  force
                >
                <LearningCard
                  key={item.id}
                  item={item}
                  associationIndex={associationIndex}
                  actionsDisabled={actionsDisabled}
                  onEdit={openEdit}
                  onDetails={openDetails}
                  detailsDisabled={
                    !query.isReady ||
                    editor !== null ||
                    detailItemId !== null ||
                    mutation.isSaving ||
                    mutation.hasPendingRetry
                  }
                />
                </ScrollSection>
              ))}
            </div>
          )}

          <PaginationControls
            pagination={pagination}
            locale="en"
            itemLabel="learning items"
            navigationLabel="Learning library pagination"
            onPageChange={(page) => {
              setReturnDestination(null);
              changePage(page);
            }}
            onPageSizeChange={(pageSize) => {
              setReturnDestination(null);
              changePageSize(pageSize);
            }}
          />
        </>
      )}
    </section>
  );
}
