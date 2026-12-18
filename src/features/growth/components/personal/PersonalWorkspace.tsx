"use client";

import { useMemo, useRef, useState } from "react";

import {
  Heart,
  Sprout,
  Plus,
  LoaderCircle,
  Search,
} from "lucide-react";

import type {
  GrowthPersonalEntity,
} from "@/types/growth/personal";

import {
  GROWTH_PAGINATION,
} from "@/config/growth";

import ScrollSection from "@/components/shared/ScrollSection";
import PaginationControls from "@/components/shared/PaginationControls";

import {
  useConfirmation,
} from "@/components/shared/ConfirmationProvider";

import {
  useToast,
} from "@/components/shared/ToastProvider";

import {
  useCollectionPagination,
} from "@/hooks/useCollectionPagination";

import {
  useUnsavedDraftProtection,
} from "@/hooks/useUnsavedDraftProtection";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  useGrowthPersonal,
} from "../../hooks/useGrowthPersonal";

import {
  useGrowthOrganization,
} from "../../hooks/useGrowthOrganization";

import {
  buildOrganizationHierarchy,
} from "../../shared/organizationHierarchy";

import {
  getGrowthOrganizationOptions,
  getGrowthTagOptions,
} from "../../shared/organizationSelection";

import {
  createGrowthAssociationIndex,
} from "../../shared/associationPresentation";

import {
  PERSONAL_LABELS,
  filterPersonalEntities,
  getPersonalStatistics,
  type PersonalKind,
  type PersonalFilters,
} from "../../shared/personalPresentation";

import {
  buildPersonalLifecycleRequest,
} from "../../shared/personalEditorRequests";

import PersonalStatistics from "./PersonalStatistics";
import PersonalCard from "./PersonalCard";
import PersonalEditor from "./PersonalEditor";

type Selection =
  | { mode: "create"; kind: PersonalKind }
  | {
      mode: "edit";
      kind: PersonalKind;
      original: GrowthPersonalEntity;
    };

const INITIAL_FILTERS: PersonalFilters = {
  search: "",
  archive: "active",
  favoritesOnly: false,
};

const LIBRARIES = [
  {
    kind: "interest",
    label: "Interests",
    icon: Heart,
  },
  {
    kind: "development-area",
    label: "Development areas",
    icon: Sprout,
  },
] as const;

export default function PersonalWorkspace() {
  const mutation = useGrowthMutationContext();
  const confirm = useConfirmation();
  const { notify } = useToast();

  const { refreshRevision } = mutation;

  const personal = useGrowthPersonal({
    refreshRevision,
  });

  const organization = useGrowthOrganization({
    archive: "all",
    refreshRevision,
  });

  const [kind, setKind] =
    useState<PersonalKind>("interest");

  const [libraryFilters, setLibraryFilters] =
    useState<Record<PersonalKind, PersonalFilters>>({
      interest: { ...INITIAL_FILTERS },
      "development-area": { ...INITIAL_FILTERS },
    });

  const [selection, setSelection] =
    useState<Selection | null>(null);

  const [returnRevision, setReturnRevision] =
    useState(0);

  const [lifecyclePending, setLifecyclePending] =
    useState(false);

  const lifecycleLock = useRef(false);

  const hierarchy = useMemo(() => {
    if (!organization.data) return null;

    return buildOrganizationHierarchy({
      domains: organization.data.domains.map(
        (record) => record.entity,
      ),
      categories: organization.data.categories.map(
        (record) => record.entity,
      ),
      subcategories: organization.data.subcategories.map(
        (record) => record.entity,
      ),
      tags: organization.data.tags.map(
        (record) => record.entity,
      ),
    });
  }, [organization.data]);

  const associationsReady =
    organization.isReady &&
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
      skills: [],
      organizationReady: associationsReady,
      skillsReady: true,
    }),
    [hierarchy, associationsReady],
  );

  const statistics = useMemo(
    () => personal.data
      ? getPersonalStatistics(personal.data)
      : null,
    [personal.data],
  );

  const filters = libraryFilters[kind];

  const visibleEntities = useMemo(() => {
    const entities = kind === "interest"
      ? personal.data?.interests
      : personal.data?.developmentAreas;

    return filterPersonalEntities(
      entities ?? [],
      filters,
    );
  }, [kind, personal.data, filters]);

  const {
    pagination,
    changePage,
    changePageSize,
    resetPage,
  } = useCollectionPagination(
    visibleEntities,
    kind === "interest"
      ? GROWTH_PAGINATION.interestsPageSize
      : GROWTH_PAGINATION.developmentAreasPageSize,
  );

  const locked =
    mutation.isSaving ||
    mutation.hasPendingRetry ||
    lifecyclePending;

  const actionsDisabled =
    locked ||
    !personal.isReady ||
    selection !== null;

  useUnsavedDraftProtection({
    dirty: false,
    saving: locked,
    isSubmissionLocked: () =>
      lifecycleLock.current ||
      mutation.hasUnresolvedOperation(),
  });

  const labels = PERSONAL_LABELS[kind];

  const original = selection?.mode === "edit"
    ? selection.original
    : undefined;

  const originalCurrent =
    !original ||
    (
      selection?.kind === "interest"
        ? personal.data?.interests
        : personal.data?.developmentAreas
    )?.find(
      (entity) => entity.id === original.id,
    )?.version === original.version;

  function changeLibrary(next: PersonalKind) {
    if (
      selection ||
      locked ||
      lifecycleLock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    setKind(next);
    resetPage();
  }

  function updateFilters(
    changes: Partial<PersonalFilters>,
  ) {
    setLibraryFilters((current) => ({
      ...current,
      [kind]: {
        ...current[kind],
        ...changes,
      },
    }));

    resetPage();
  }

  function open(next: Selection) {
    if (
      actionsDisabled ||
      !associationsReady ||
      lifecycleLock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    mutation.clearError();
    setSelection(next);
  }

  function close() {
    setSelection(null);
    mutation.clearError();
    setReturnRevision((value) => value + 1);
  }

  async function changeLifecycle(
    entity: GrowthPersonalEntity,
  ) {
    if (
      actionsDisabled ||
      lifecycleLock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    lifecycleLock.current = true;
    setLifecyclePending(true);
    mutation.clearError();

    try {
      if (entity.archivedAt === undefined) {
        const accepted = await confirm({
          title: `Archive ${labels.lowercase}?`,
          description:
            `"${entity.title}" will be removed from your active library. You can restore it later.`,
          confirmLabel: "Archive",
          cancelLabel: "Cancel",
          tone: "danger",
        });

        if (!accepted) return;
      }

      const parsed = buildPersonalLifecycleRequest(
        kind,
        entity,
      );

      if (!parsed.success) {
        notify({
          title: "Unable to submit this change",
          description: "Refresh the workspace and try again.",
          tone: "error",
        });

        return;
      }

      const request = parsed.data;

      switch (request.operationType) {
        case "personal.archiveInterest":
          await mutation.execute(request);
          break;

        case "personal.restoreInterest":
          await mutation.execute(request);
          break;

        case "personal.archiveDevelopmentArea":
          await mutation.execute(request);
          break;

        case "personal.restoreDevelopmentArea":
          await mutation.execute(request);
          break;
      }
    } finally {
      lifecycleLock.current = false;
      setLifecyclePending(false);
    }
  }

  return (
    <div className="min-w-0 space-y-6">
      <section className="rounded-3xl border border-border bg-surface p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Sprout className="h-6 w-6" />
            </div>

            <h2 className="text-2xl font-semibold">
              Personal Development
            </h2>

            <p className="mt-2 text-sm leading-relaxed text-muted">
              Explore your interests, understand what motivates
              you and intentionally develop the qualities that
              matter most to you.
            </p>
          </div>

          <button
            type="button"
            className="button-primary inline-flex items-center gap-2"
            disabled={actionsDisabled || !associationsReady}
            onClick={() => open({
              mode: "create",
              kind,
            })}
          >
            <Plus className="h-4 w-4" />
            New {labels.lowercase}
          </button>
        </div>
      </section>

      {statistics && (
        <PersonalStatistics statistics={statistics} />
      )}

      {(personal.loading || organization.loading ||
        personal.isRefreshing || organization.isRefreshing) && (
        <div
          role="status"
          className="flex items-center gap-2 text-sm text-muted"
        >
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Loading personal development...
        </div>
      )}

      {[
        { label: "Personal development", query: personal },
        { label: "Organization", query: organization },
      ].map(({ label, query }) =>
        query.error ? (
          <div
            key={label}
            role="alert"
            className="space-y-3 rounded-xl border border-danger/30 p-4"
          >
            <p className="font-medium text-danger">
              Unable to load {label.toLowerCase()}
            </p>

            <p className="text-sm text-muted">
              {query.error}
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

      {selection && hierarchy && (
        <ScrollSection
          trigger={
            selection.mode === "create"
              ? `create-${selection.kind}`
              : `${selection.kind}-${selection.original.id}`
          }
          force
        >
          <PersonalEditor
            key={
              selection.mode === "create"
                ? `create-${selection.kind}`
                : `${selection.kind}-${selection.original.id}`
            }
            kind={selection.kind}
            original={original}
            hierarchy={hierarchy}
            canSubmit={
              personal.isReady &&
              associationsReady &&
              originalCurrent
            }
            onClose={close}
          />
        </ScrollSection>
      )}

      <ScrollSection
        trigger={returnRevision}
        scrollOnMount={false}
        force
      >
        <section className="min-w-0 space-y-5 rounded-3xl border border-border bg-surface p-5 sm:p-7">
          <div
            className="grid grid-cols-2 gap-2 rounded-2xl bg-surface-secondary p-2"
            aria-label="Personal development libraries"
          >
            {LIBRARIES.map(({ kind: value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                aria-pressed={kind === value}
                disabled={selection !== null || locked}
                className={
                  "flex min-w-0 items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-medium transition-colors " +
                  (
                    kind === value
                      ? "bg-primary text-white"
                      : "text-muted hover:bg-primary/10"
                  )
                }
                onClick={() => changeLibrary(value)}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div>
            <h3 className="text-lg font-semibold">
              {labels.plural}
            </h3>

            <p className="mt-1 text-sm text-muted">
              {kind === "interest"
                ? "Make space for curiosity and the things you enjoy."
                : "Give direction and purpose to your personal growth."}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="relative block">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />

              <input
                aria-label={`Search ${labels.plural.toLowerCase()}`}
                className="input-field w-full pl-10"
                placeholder={`Search ${labels.plural.toLowerCase()}...`}
                value={filters.search}
                onChange={(event) =>
                  updateFilters({
                    search: event.target.value,
                  })
                }
              />
            </label>

            <select
              aria-label="Archive visibility"
              className="input-field w-full"
              value={filters.archive}
              onChange={(event) =>
                updateFilters({
                  archive:
                    event.target.value as PersonalFilters["archive"],
                })
              }
            >
              <option value="active">Active</option>
              <option value="archived">Archived</option>
              <option value="all">All records</option>
            </select>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary"
              checked={filters.favoritesOnly}
              onChange={(event) =>
                updateFilters({
                  favoritesOnly: event.target.checked,
                })
              }
            />

            Favorites only
          </label>

          {personal.data && visibleEntities.length === 0 && (
            <div className="space-y-3 rounded-2xl border border-dashed border-border p-8 text-center">
              <p className="font-medium">
                No matching {labels.plural.toLowerCase()}
              </p>

              <p className="text-sm text-muted">
                Create something new or adjust your filters.
              </p>

              <button
                type="button"
                className="button-primary"
                disabled={actionsDisabled || !associationsReady}
                onClick={() => open({
                  mode: "create",
                  kind,
                })}
              >
                Create {labels.lowercase}
              </button>
            </div>
          )}

          <div className="grid gap-4 xl:grid-cols-2">
            {pagination.items.map((entity) => (
              <PersonalCard
                key={`${kind}-${entity.id}`}
                kind={kind}
                entity={entity}
                associationIndex={associationIndex}
                disabled={actionsDisabled || !associationsReady}
                onEdit={() => open({
                  mode: "edit",
                  kind,
                  original: entity,
                })}
                onLifecycle={() =>
                  void changeLifecycle(entity)
                }
              />
            ))}
          </div>

          {personal.data && (
            <PaginationControls
              pagination={pagination}
              locale="en"
              itemLabel={labels.plural.toLowerCase()}
              navigationLabel={`${labels.plural} pagination`}
              onPageChange={changePage}
              onPageSizeChange={changePageSize}
            />
          )}
        </section>
      </ScrollSection>
    </div>
  );
}
