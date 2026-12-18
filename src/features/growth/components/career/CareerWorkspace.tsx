"use client";

import { useMemo, useRef, useState } from "react";

import {
  BriefcaseBusiness,
  Compass,
  History,
  Plus,
  Search,
  LoaderCircle,
} from "lucide-react";

import type {
  GrowthCareerDirection,
  GrowthCareerRole,
} from "@/types/growth/career";

import {
  GROWTH_PAGINATION,
} from "@/config/growth";

import {
  GROWTH_CAREER_DIRECTION_STATUSES,
} from "@/types/growth/lifecycle";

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
  useGrowthCareer,
} from "../../hooks/useGrowthCareer";

import {
  useGrowthOrganization,
} from "../../hooks/useGrowthOrganization";

import {
  useGrowthSkills,
} from "../../hooks/useGrowthSkills";

import {
  useGrowthPaths,
} from "../../hooks/useGrowthPaths";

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
  filterCareerPlanning,
  getCareerStatistics,
  type CareerPlanningFilters,
} from "../../shared/careerPresentation";

import {
  buildCareerDirectionLifecycleRequest,
  buildCareerRoleLifecycleRequest,
} from "../../shared/careerEditorRequests";

import CareerStatistics from "./CareerStatistics";
import CareerPlanningEditor from "./CareerPlanningEditor";
import CareerPlanningCard from "./CareerPlanningCard";
import CareerDirectionStatusEditor from "./CareerDirectionStatusEditor";

import CareerHistoryWorkspace, {
  type CareerHistorySelection,
} from "./CareerHistoryWorkspace";

type View = "direction" | "role" | "history";

type PlanningRecord =
  | {
      kind: "direction";
      entity: GrowthCareerDirection;
    }
  | {
      kind: "role";
      entity: GrowthCareerRole;
    };

type Selection =
  | {
      mode: "planning";
      kind: "direction";
      original?: GrowthCareerDirection;
    }
  | {
      mode: "planning";
      kind: "role";
      original?: GrowthCareerRole;
    }
  | {
      mode: "status";
      kind: "direction";
      original: GrowthCareerDirection;
    };

const INITIAL_FILTERS: CareerPlanningFilters = {
  search: "",
  archive: "active",
  favoritesOnly: false,
};

const VIEWS = [
  {
    id: "direction",
    label: "Directions",
    icon: Compass,
  },
  {
    id: "role",
    label: "Target roles",
    icon: BriefcaseBusiness,
  },
  {
    id: "history",
    label: "Career history",
    icon: History,
  },
] as const;

export default function CareerWorkspace() {
  const mutation = useGrowthMutationContext();
  const confirm = useConfirmation();
  const { notify } = useToast();

  const { refreshRevision } = mutation;

  const career = useGrowthCareer({
    refreshRevision,
  });

  const organization = useGrowthOrganization({
    archive: "all",
    refreshRevision,
  });

  const skills = useGrowthSkills({
    archive: "all",
    refreshRevision,
  });

  const paths = useGrowthPaths({
    archive: "all",
    refreshRevision,
  });

  const [view, setView] =
    useState<View>("direction");

  const [filters, setFilters] =
    useState<Record<"direction" | "role", CareerPlanningFilters>>({
      direction: { ...INITIAL_FILTERS },
      role: { ...INITIAL_FILTERS },
    });

  const [directionStatus, setDirectionStatus] =
    useState<"all" | GrowthCareerDirection["status"]>("all");

  const [selection, setSelection] =
    useState<Selection | null>(null);

  const [historySelection, setHistorySelection] =
    useState<CareerHistorySelection | null>(null);

  const [returnRevision, setReturnRevision] =
    useState(0);

  const [lifecyclePending, setLifecyclePending] =
    useState(false);

  const lifecycleLock = useRef(false);

  const hierarchy = useMemo(() => {
    if (!organization.data) return null;

    return buildOrganizationHierarchy({
      domains: organization.data.domains.map(
        record => record.entity,
      ),
      categories: organization.data.categories.map(
        record => record.entity,
      ),
      subcategories: organization.data.subcategories.map(
        record => record.entity,
      ),
      tags: organization.data.tags.map(
        record => record.entity,
      ),
    });
  }, [organization.data]);

  const organizationReady =
    organization.isReady &&
    hierarchy !== null &&
    hierarchy.orphanedCategories.length === 0 &&
    hierarchy.orphanedSubcategories.length === 0;

  const associationsReady =
    organizationReady &&
    skills.isReady &&
    paths.isReady &&
    career.isReady;

  const associationIndex = useMemo(
    () => createGrowthAssociationIndex({
      organizationOptions: hierarchy
        ? getGrowthOrganizationOptions(hierarchy)
        : [],
      tagOptions: hierarchy
        ? getGrowthTagOptions(hierarchy)
        : [],
      skills: skills.data ?? [],
      organizationReady,
      skillsReady: skills.isReady,
    }),
    [
      hierarchy,
      organizationReady,
      skills.data,
      skills.isReady,
    ],
  );

  const statistics = useMemo(
    () => career.data
      ? getCareerStatistics(
          career.data.directions,
          career.data.roles,
          career.data.history,
        )
      : null,
    [career.data],
  );

  const visibleRecords = useMemo<PlanningRecord[]>(() => {
    if (!career.data || view === "history") {
      return [];
    }

    if (view === "direction") {
      return filterCareerPlanning(
        career.data.directions,
        filters.direction,
      )
        .filter(entity =>
          directionStatus === "all" ||
          entity.status === directionStatus,
        )
        .map(entity => ({
          kind: "direction",
          entity,
        }));
    }

    return filterCareerPlanning(
      career.data.roles,
      filters.role,
    ).map(entity => ({
      kind: "role",
      entity,
    }));
  }, [career.data, view, filters, directionStatus]);

  const {
    pagination,
    changePage,
    changePageSize,
    resetPage,
  } = useCollectionPagination(
    visibleRecords,
    GROWTH_PAGINATION.careerPageSize,
  );

  const locked =
    mutation.isSaving ||
    mutation.hasPendingRetry ||
    lifecyclePending;

  const actionsDisabled =
    locked ||
    !career.isReady ||
    selection !== null;

  useUnsavedDraftProtection({
    dirty: false,
    saving: locked,
    isSubmissionLocked: () =>
      lifecycleLock.current ||
      mutation.hasUnresolvedOperation(),
  });

  const originalCurrent =
    !selection?.original ||
    (
      selection.kind === "direction"
        ? career.data?.directions
        : career.data?.roles
    )?.find(
      entity => entity.id === selection.original?.id,
    )?.version === selection.original.version;

  function changeView(next: View) {
    if (
      selection ||
      historySelection ||
      locked ||
      lifecycleLock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    setView(next);
    resetPage();
  }

  function updateFilters(
    changes: Partial<CareerPlanningFilters>,
  ) {
    if (view === "history") return;

    setFilters(current => ({
      ...current,
      [view]: {
        ...current[view],
        ...changes,
      },
    }));

    resetPage();
  }

  function open(next: Selection) {
    if (
      actionsDisabled ||
      lifecycleLock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    if (
      next.mode === "planning" &&
      !associationsReady
    ) return;

    mutation.clearError();
    setSelection(next);
  }

  function openCreate() {
    if (view === "direction") {
      open({
        mode: "planning",
        kind: "direction",
      });
    } else if (view === "role") {
      open({
        mode: "planning",
        kind: "role",
      });
    }
  }

  function close() {
    setSelection(null);
    mutation.clearError();
    setReturnRevision(value => value + 1);
  }

  async function changeLifecycle(record: PlanningRecord) {
    if (
      actionsDisabled ||
      lifecycleLock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    lifecycleLock.current = true;
    setLifecyclePending(true);
    mutation.clearError();

    try {
      if (record.entity.archivedAt === undefined) {
        const accepted = await confirm({
          title: `Archive career ${record.kind}?`,
          description:
            `"${record.entity.title}" will be removed from your active library. You can restore it later.`,
          confirmLabel: "Archive",
          cancelLabel: "Cancel",
          tone: "danger",
        });

        if (!accepted) return;
      }

      const parsed = record.kind === "direction"
        ? buildCareerDirectionLifecycleRequest(
            record.entity,
          )
        : buildCareerRoleLifecycleRequest(
            record.entity,
          );

      if (!parsed.success) {
        notify({
          title: "Unable to submit career change",
          description:
            parsed.error.issues[0]?.message ??
            "Refresh the workspace and try again.",
          tone: "error",
        });

        return;
      }

      const request = parsed.data;

      switch (request.operationType) {
        case "career.archiveDirection":
          await mutation.execute(request);
          break;

        case "career.restoreDirection":
          await mutation.execute(request);
          break;

        case "career.archiveRole":
          await mutation.execute(request);
          break;

        case "career.restoreRole":
          await mutation.execute(request);
          break;
      }
    } finally {
      lifecycleLock.current = false;
      setLifecyclePending(false);
    }
  }

  const queries = [
    { label: "Career", query: career },
    { label: "Organization", query: organization },
    { label: "Skills", query: skills },
    { label: "Development paths", query: paths },
  ];

  const currentFilters =
    view === "history" ? null : filters[view];

  const label =
    view === "direction" ? "direction" : "role";

  return (
    <div className="min-w-0 space-y-6">
      <section className="rounded-3xl border border-border bg-surface p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <BriefcaseBusiness className="h-6 w-6" />
            </div>

            <h2 className="text-2xl font-semibold">
              Career Development
            </h2>

            <p className="mt-2 text-sm leading-relaxed text-muted">
              Define your professional ambitions, explore
              potential roles, identify skill gaps and
              document your career journey.
            </p>
          </div>

          {view !== "history" && (
            <button
              type="button"
              className="button-primary inline-flex items-center gap-2"
              disabled={actionsDisabled || !associationsReady}
              onClick={openCreate}
            >
              <Plus className="h-4 w-4" />
              New {label}
            </button>
          )}
        </div>
      </section>

      {statistics && (
        <CareerStatistics statistics={statistics} />
      )}

      {queries.some(({ query }) =>
        query.loading || query.isRefreshing,
      ) && (
        <div
          role="status"
          className="flex items-center gap-2 text-sm text-muted"
        >
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Loading career development...
        </div>
      )}

      {queries.map(({ label: title, query }) =>
        query.error ? (
          <div
            key={title}
            role="alert"
            className="space-y-3 rounded-xl border border-danger/30 p-4"
          >
            <p className="font-medium text-danger">
              Unable to load {title.toLowerCase()}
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

      {selection && (
        <ScrollSection
          trigger={`${selection.mode}-${selection.kind}-${selection.original?.id ?? "new"}`}
          force
        >
          {selection.mode === "status" ? (
            <CareerDirectionStatusEditor
              key={selection.original.id}
              original={selection.original}
              canSubmit={career.isReady && originalCurrent}
              onClose={close}
            />
          ) : hierarchy ? (
            <CareerPlanningEditor
              key={`${selection.kind}-${selection.original?.id ?? "new"}`}
              selection={selection}
              hierarchy={hierarchy}
              skills={skills.data ?? []}
              paths={paths.data ?? []}
              directions={career.data?.directions ?? []}
              canSubmit={associationsReady && originalCurrent}
              onClose={close}
            />
          ) : null}
        </ScrollSection>
      )}

      <ScrollSection
        trigger={returnRevision}
        scrollOnMount={false}
        force
      >
        <section className="min-w-0 space-y-5 rounded-3xl border border-border bg-surface p-5 sm:p-7">
          <div
            className="grid grid-cols-3 gap-2 rounded-2xl bg-surface-secondary p-2"
            aria-label="Career development sections"
          >
            {VIEWS.map(({ id, label: title, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={view === id}
                disabled={
                  selection !== null ||
                  historySelection !== null ||
                  locked
                }
                className={
                  "flex min-w-0 flex-col items-center justify-center gap-2 rounded-xl px-2 py-3 text-xs font-medium sm:flex-row sm:text-sm " +
                  (
                    view === id
                      ? "bg-primary text-white"
                      : "text-muted hover:bg-primary/10"
                  )
                }
                onClick={() => changeView(id)}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{title}</span>
              </button>
            ))}
          </div>

          <ScrollSection
            trigger={view}
            scrollOnMount={false}
          >
            {view === "history" ? (
              <CareerHistoryWorkspace
                records={career.data?.history ?? []}
                directions={career.data?.directions ?? []}
                roles={career.data?.roles ?? []}
                skills={skills.data ?? []}
                hierarchy={hierarchy}
                associationIndex={associationIndex}
                ready={career.isReady}
                associationsReady={
                  organizationReady &&
                  skills.isReady &&
                  career.isReady
                }
                selection={historySelection}
                onSelectionChange={setHistorySelection}
              />
            ) : currentFilters && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-lg font-semibold">
                    {view === "direction"
                      ? "Career directions"
                      : "Target roles"}
                  </h3>

                  <p className="mt-1 text-sm text-muted">
                    {view === "direction"
                      ? "Define your long-term professional direction."
                      : "Explore roles and assess your skill readiness."}
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="relative block">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                      aria-hidden="true"
                    />

                    <input
                      aria-label={`Search career ${label}s`}
                      className="input-field w-full pl-10"
                      placeholder={`Search ${label}s...`}
                      value={currentFilters.search}
                      onChange={event =>
                        updateFilters({
                          search: event.target.value,
                        })
                      }
                    />
                  </label>

                  <select
                    aria-label="Archive visibility"
                    className="input-field w-full"
                    value={currentFilters.archive}
                    onChange={event =>
                      updateFilters({
                        archive:
                          event.target.value as CareerPlanningFilters["archive"],
                      })
                    }
                  >
                    <option value="active">Active</option>
                    <option value="archived">Archived</option>
                    <option value="all">All records</option>
                  </select>

                  {view === "direction" && (
                    <select
                      aria-label="Direction status"
                      className="input-field w-full"
                      value={directionStatus}
                      onChange={event => {
                        setDirectionStatus(
                          event.target.value as typeof directionStatus,
                        );

                        resetPage();
                      }}
                    >
                      <option value="all">All statuses</option>

                      {GROWTH_CAREER_DIRECTION_STATUSES.map(status => (
                        <option key={status} value={status}>
                          {status.replaceAll("-", " ")}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={currentFilters.favoritesOnly}
                    onChange={event =>
                      updateFilters({
                        favoritesOnly: event.target.checked,
                      })
                    }
                  />

                  Favorites only
                </label>

                {career.data && visibleRecords.length === 0 && (
                  <div className="space-y-3 rounded-2xl border border-dashed border-border p-8 text-center">
                    <p className="font-medium">
                      No matching {label}s
                    </p>

                    <p className="text-sm text-muted">
                      Create something new or adjust your filters.
                    </p>

                    <button
                      type="button"
                      className="button-primary"
                      disabled={actionsDisabled || !associationsReady}
                      onClick={openCreate}
                    >
                      Create {label}
                    </button>
                  </div>
                )}

                <div className="grid gap-4 xl:grid-cols-2">
                  {pagination.items.map(record => (
                    <CareerPlanningCard
                      key={`${record.kind}-${record.entity.id}`}
                      {...record}
                      skills={skills.data ?? []}
                      paths={paths.data ?? []}
                      directions={career.data?.directions ?? []}
                      associationIndex={associationIndex}
                      skillsReady={skills.isReady}
                      disabled={actionsDisabled}
                      canEdit={associationsReady}
                      onEdit={() => {
                        if (record.kind === "direction") {
                          open({
                            mode: "planning",
                            kind: "direction",
                            original: record.entity,
                          });
                        } else {
                          open({
                            mode: "planning",
                            kind: "role",
                            original: record.entity,
                          });
                        }
                      }}
                      onLifecycle={() =>
                        void changeLifecycle(record)
                      }
                      onChangeStatus={
                        record.kind === "direction"
                          ? () => open({
                              mode: "status",
                              kind: "direction",
                              original: record.entity,
                            })
                          : undefined
                      }
                    />
                  ))}
                </div>

                {career.data && (
                  <PaginationControls
                    pagination={pagination}
                    locale="en"
                    itemLabel={`${label}s`}
                    navigationLabel={`Career ${label}s pagination`}
                    onPageChange={changePage}
                    onPageSizeChange={changePageSize}
                  />
                )}
              </div>
            )}
          </ScrollSection>
        </section>
      </ScrollSection>
    </div>
  );
}
