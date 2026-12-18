"use client";

import { useMemo, useRef, useState } from "react";
import { LoaderCircle, Plus, Route } from "lucide-react";

import type { GrowthPath } from "@/types/growth/paths";

import { generateId } from "@/lib/utils/id";
import { GROWTH_PAGINATION } from "@/config/growth";

import {
  GROWTH_PATH_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/pathMutations";

import { useConfirmation } from "@/components/shared/ConfirmationProvider";
import { useToast } from "@/components/shared/ToastProvider";
import ScrollSection from "@/components/shared/ScrollSection";
import PaginationControls from "@/components/shared/PaginationControls";

import { useCollectionPagination } from "@/hooks/useCollectionPagination";

import { useGrowthPaths } from "../../hooks/useGrowthPaths";
import { useGrowthPathDetail } from "../../hooks/useGrowthPathDetail";
import { useGrowthOrganization } from "../../hooks/useGrowthOrganization";
import { useGrowthSkills } from "../../hooks/useGrowthSkills";
import { useGrowthLearning } from "../../hooks/useGrowthLearning";
import { useGrowthPractice } from "../../hooks/useGrowthPractice";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  buildOrganizationHierarchy,
} from "../../shared/organizationHierarchy";

import {
  filterGrowthPaths,
  getPathStatistics,
  type PathFilters,
} from "../../shared/pathPresentation";


import {
  createGrowthAssociationIndex,
} from "../../shared/associationPresentation";

import {
  getGrowthOrganizationOptions,
  getGrowthTagOptions,
} from "../../shared/organizationSelection";

import PathCard from "./PathCard";
import PathEditor from "./PathEditor";
import PathDetailWorkspace from "./PathDetailWorkspace";
import PathStatistics from "./PathStatistics";

type Selection =
  | { mode: "create" }
  | { mode: "edit"; original: GrowthPath }
  | { mode: "details"; pathId: string };

const INITIAL_FILTERS: PathFilters = {
  search: "",
  archive: "active",
  status: "all",
  favoritesOnly: false,
};

const inputClass =
  "min-w-0 rounded-xl border border-border bg-surface-secondary px-3 py-2.5 text-sm outline-none focus:border-primary";

export default function PathsWorkspace() {
  const mutation = useGrowthMutationContext();
  const confirm = useConfirmation();
  const { notify } = useToast();

  const { refreshRevision } = mutation;

  const paths = useGrowthPaths({ refreshRevision });

  const organization = useGrowthOrganization({
    archive: "all",
    refreshRevision,
  });

  const skills = useGrowthSkills({
    archive: "all",
    refreshRevision,
  });

  const learning = useGrowthLearning({
    archive: "all",
    refreshRevision,
  });

  const practice = useGrowthPractice({
    status: "all",
    refreshRevision,
  });

  const [filters, setFilters] =
    useState<PathFilters>(INITIAL_FILTERS);

  const [selection, setSelection] =
    useState<Selection | null>(null);

  const [returnRevision, setReturnRevision] = useState(0);
  const [lifecyclePending, setLifecyclePending] = useState(false);

  const lifecycleLock = useRef(false);

  const detail = useGrowthPathDetail(
    selection?.mode === "details" ? selection.pathId : null,
    { refreshRevision },
  );

  const hierarchy = useMemo(() => {
    const snapshot = organization.data;

    if (!snapshot) return null;

    return buildOrganizationHierarchy({
      domains: snapshot.domains.map((record) => record.entity),
      categories: snapshot.categories.map((record) => record.entity),
      subcategories: snapshot.subcategories.map((record) => record.entity),
      tags: snapshot.tags.map((record) => record.entity),
    });
  }, [organization.data]);

  const associationsReady =
    organization.isReady &&
    skills.isReady &&
    hierarchy !== null &&
    hierarchy.orphanedCategories.length === 0 &&
    hierarchy.orphanedSubcategories.length === 0;

  const associationIndex = useMemo(
    () => createGrowthAssociationIndex({
      organizationOptions: hierarchy
        ? getGrowthOrganizationOptions(hierarchy)
        : [],
      tagOptions: hierarchy
        ? getGrowthTagOptions(hierarchy)
        : [],
      skills: skills.data ?? [],
      organizationReady:
        organization.isReady &&
        hierarchy !== null &&
        hierarchy.orphanedCategories.length === 0 &&
        hierarchy.orphanedSubcategories.length === 0,
      skillsReady: skills.isReady,
    }),
    [hierarchy, organization.isReady, skills.data, skills.isReady],
  );

  const statistics = useMemo(
    () => getPathStatistics(paths.data ?? []),
    [paths.data],
  );

  const visiblePaths = useMemo(
    () => filterGrowthPaths(paths.data ?? [], filters),
    [paths.data, filters],
  );

  const {
    pagination,
    changePage,
    changePageSize,
    resetPage,
  } = useCollectionPagination(
    visiblePaths,
    GROWTH_PAGINATION.pathsPageSize,
  );

  const locked =
    mutation.isSaving ||
    mutation.hasPendingRetry ||
    lifecyclePending;

  const actionsDisabled =
    locked ||
    !paths.isReady ||
    selection !== null;

  function updateFilters<K extends keyof PathFilters>(
    key: K,
    value: PathFilters[K],
  ) {
    setFilters((current) => ({ ...current, [key]: value }));
    resetPage();
  }

  function open(next: Selection) {
    if (
      actionsDisabled ||
      lifecycleLock.current ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    setSelection(next);
  }

  function close() {
    setSelection(null);
    setReturnRevision((value) => value + 1);
  }

  async function changeArchive(path: GrowthPath) {
    if (
      actionsDisabled ||
      lifecycleLock.current ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    lifecycleLock.current = true;
    setLifecyclePending(true);

    try {
      const archived = path.archivedAt !== undefined;

      if (!archived) {
        const accepted = await confirm({
          title: "Archive development path?",
          description:
            `"${path.title}" will be removed from your active library. Its steps and history will be preserved.`,
          confirmLabel: "Archive path",
          cancelLabel: "Cancel",
          tone: "danger",
        });

        if (!accepted) return;
      }

      if (mutation.hasUnresolvedOperation()) return;

      const payload = {
        entityId: path.id,
        expectedVersion: path.version,
      };

      if (archived) {
        const parsed =
          GROWTH_PATH_REQUEST_SCHEMAS["path.restorePath"].safeParse({
            operationId: generateId(),
            operationType: "path.restorePath",
            payload,
          });

        if (parsed.success) {
          await mutation.execute(parsed.data);
        } else {
          notify({
            title: "Unable to restore path",
            tone: "error",
          });
        }
      } else {
        const parsed =
          GROWTH_PATH_REQUEST_SCHEMAS["path.archivePath"].safeParse({
            operationId: generateId(),
            operationType: "path.archivePath",
            payload,
          });

        if (parsed.success) {
          await mutation.execute(parsed.data);
        } else {
          notify({
            title: "Unable to archive path",
            tone: "error",
          });
        }
      }
    } finally {
      lifecycleLock.current = false;
      setLifecyclePending(false);
    }
  }

  return (
    <div className="min-w-0 space-y-6">
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-3 text-2xl font-semibold">
            <Route className="h-6 w-6 text-primary" />
            Development Paths
          </h2>

          <p className="mt-2 text-sm text-muted">
            Turn meaningful ambitions into structured, achievable steps.
          </p>
        </div>

        <button
          type="button"
          className="button-primary inline-flex items-center gap-2"
          disabled={actionsDisabled || !associationsReady}
          onClick={() => open({ mode: "create" })}
        >
          <Plus className="h-4 w-4" />
          Create path
        </button>
      </section>

      {paths.data && <PathStatistics statistics={statistics} />}

      {(paths.loading || paths.isRefreshing) && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Loading development paths...
        </p>
      )}

      {[
        { label: "Development paths", query: paths },
        { label: "Organization", query: organization },
        { label: "Skills", query: skills },
        { label: "Learning", query: learning },
        { label: "Practice", query: practice },
      ].map(({ label, query }) =>
        query.error ? (
          <div
            key={label}
            role="alert"
            className="space-y-3 rounded-xl border border-danger/30 p-4"
          >
            <p className="text-sm text-danger">
              {label}: {query.error}
            </p>

            <button
              type="button"
              className="button-secondary"
              onClick={query.refresh}
            >
              Try again
            </button>
          </div>
        ) : null,
      )}

      {selection && selection.mode !== "details" && hierarchy && (
        <ScrollSection
          trigger={
            selection.mode === "create"
              ? "create-path"
              : selection.original.id
          }
          force
        >
          <PathEditor
            key={
              selection.mode === "create"
                ? "create"
                : selection.original.id
            }
            original={
              selection.mode === "edit"
                ? selection.original
                : undefined
            }
            hierarchy={hierarchy}
            skills={skills.data ?? []}
            associationsReady={
              associationsReady &&
              paths.isReady &&
              (
                selection.mode !== "edit" ||
                paths.data?.find(
                  (path) => path.id === selection.original.id,
                )?.version === selection.original.version
              )
            }
            onClose={close}
          />
        </ScrollSection>
      )}

      {selection?.mode === "details" && (
        <ScrollSection trigger={selection.pathId} force>
          {(detail.loading || detail.isRefreshing) && (
            <p role="status" className="text-sm text-muted">
              Loading development path...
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

          {detail.data ? (
            <PathDetailWorkspace
              key={selection.pathId}
              path={detail.data.path}
              steps={detail.data.steps}
              events={detail.data.events}
              associationIndex={associationIndex}
              skills={skills.data ?? []}
              learningItems={learning.data ?? []}
              practiceSessions={practice.data ?? []}
              ready={detail.isReady}
              associationsReady={
                skills.isReady &&
                learning.isReady &&
                practice.isReady
              }
              onClose={close}
            />
          ) : (
            <div className="space-y-3">
              {detail.isReady && (
                <p className="text-sm text-muted">
                  This development path is unavailable.
                </p>
              )}

              <button
                type="button"
                className="button-secondary"
                onClick={close}
              >
                Return to paths
              </button>
            </div>
          )}
        </ScrollSection>
      )}

      {paths.data && (
        <ScrollSection
          trigger={returnRevision}
          scrollOnMount={false}
          force
        >
          <section className="min-w-0 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-xl font-semibold">Your paths</h3>

              <span className="text-sm text-muted">
                {visiblePaths.length} paths
              </span>
            </div>

            <div className="grid gap-3 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-2 xl:grid-cols-4">
              <input
                type="search"
                aria-label="Search development paths"
                placeholder="Search paths..."
                className={inputClass}
                value={filters.search}
                onChange={(event) =>
                  updateFilters("search", event.target.value)
                }
              />

              <select
                aria-label="Filter paths by status"
                className={inputClass}
                value={filters.status}
                onChange={(event) =>
                  updateFilters(
                    "status",
                    event.target.value as PathFilters["status"],
                  )
                }
              >
                <option value="all">All statuses</option>
                <option value="planned">Planned</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="completed">Completed</option>
                <option value="abandoned">Abandoned</option>
              </select>

              <select
                aria-label="Filter archived paths"
                className={inputClass}
                value={filters.archive}
                onChange={(event) =>
                  updateFilters(
                    "archive",
                    event.target.value as PathFilters["archive"],
                  )
                }
              >
                <option value="active">Unarchived paths</option>
                <option value="archived">Archived paths</option>
                <option value="all">All paths</option>
              </select>

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-primary"
                  checked={filters.favoritesOnly}
                  onChange={(event) =>
                    updateFilters("favoritesOnly", event.target.checked)
                  }
                />
                Favorites only
              </label>
            </div>

            {visiblePaths.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border p-8 text-center">
                <Route className="mx-auto h-8 w-8 text-muted" />

                <h4 className="mt-3 font-semibold">
                  No development paths found
                </h4>

                <p className="mt-2 text-sm text-muted">
                  Create a path or adjust your filters to get started.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                {pagination.items.map((path) => (
                  <PathCard
                    key={path.id}
                    path={path}
                    disabled={actionsDisabled}
                    canEdit={associationsReady}
                    onOpen={() => open({
                      mode: "details",
                      pathId: path.id,
                    })}
                    onEdit={() => open({
                      mode: "edit",
                      original: path,
                    })}
                    onLifecycle={() => void changeArchive(path)}
                  />
                ))}
              </div>
            )}

            <PaginationControls
              pagination={pagination}
              locale="en"
              itemLabel="paths"
              navigationLabel="Development path pagination"
              onPageChange={changePage}
              onPageSizeChange={changePageSize}
            />
          </section>
        </ScrollSection>
      )}
    </div>
  );
}
