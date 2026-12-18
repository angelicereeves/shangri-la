"use client";

import ScrollSection from "@/components/shared/ScrollSection";

import { useMemo, useState } from "react";

import {
  AlertCircle,
  Brain,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";

import type {
  GrowthArchiveFilter,
  GrowthFavoriteFilter,
} from "@/types/growth/queries";

import { useGrowthSkills } from "../../hooks/useGrowthSkills";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  filterSkillCatalog,
  getSkillStatistics,
} from "../../shared/skillPresentation";

import SkillStatistics from "./SkillStatistics";
import SkillCard from "./SkillCard";
import SkillEditor from "./SkillEditor";
import SkillLifecycleEditor from "./SkillLifecycleEditor";

import {
  GROWTH_PAGINATION,
} from "@/config/growth";

import {
  getGrowthOrganizationOptions,
  getGrowthTagOptions,
} from "../../shared/organizationSelection";
import SkillAssessmentWorkspace
  from "./SkillAssessmentWorkspace";

import type { GrowthSkill } from "@/types/growth/skills";

import type { SkillEditorDraft } from "./skillEditorTypes";

import {
  useGrowthOrganization,
} from "../../hooks/useGrowthOrganization";

import {
  buildOrganizationHierarchy,
} from "../../shared/organizationHierarchy";

import {
  buildSkillCreationRequest,
  buildSkillUpdateRequest,
  hasSkillEditableChanges,
} from "../../shared/skillEditorRequests";

import {
  getSkillEditAvailability,
  validateSkillEditorAssociations,
} from "../../shared/skillEditorAvailability";

type SkillEditorSelection =
  | { mode: "create" }
  | { mode: "edit"; original: GrowthSkill };

export default function SkillsWorkspace() {
  const mutation = useGrowthMutationContext();

  const { refreshRevision } = mutation;

  const query = useGrowthSkills({
    archive: "all",
    refreshRevision,
  });

  const organizationQuery = useGrowthOrganization({
    archive: "all",
    refreshRevision,
  });

  const [editor, setEditor] =
    useState<SkillEditorSelection | null>(null);

  const [lifecycleSkill, setLifecycleSkill] =
    useState<GrowthSkill | null>(null);

  const currentLifecycleSkill = query.data?.find(
    (skill) => skill.id === lifecycleSkill?.id,
  );

  const [assessmentSkillId, setAssessmentSkillId] =
    useState<string | null>(null);

  const assessmentSkill = query.data?.find(
    (skill) => skill.id === assessmentSkillId,
  );

  const [validationError, setValidationError] =
    useState<string | null>(null);

  const [submittedOperationId, setSubmittedOperationId] =
    useState<string | null>(null);

  const hierarchy = useMemo(() => {
    const data = organizationQuery.data;

    if (!data) {
      return null;
    }

    return buildOrganizationHierarchy({
      domains: data.domains.map((record) => record.entity),
      categories: data.categories.map((record) => record.entity),
      subcategories: data.subcategories.map((record) => record.entity),
      tags: data.tags.map((record) => record.entity),
    });
  }, [organizationQuery.data]);

  const organizationOptions = useMemo(
    () => hierarchy
      ? getGrowthOrganizationOptions(hierarchy)
      : [],
    [hierarchy],
  );

  const tagOptions = useMemo(
    () => hierarchy
      ? getGrowthTagOptions(hierarchy)
      : [],
    [hierarchy],
  );

  const original =
    editor?.mode === "edit"
      ? editor.original
      : undefined;

  const editAvailability = getSkillEditAvailability(
    query.data ?? [],
    original,
  );

  const associationsReady =
    organizationQuery.isReady &&
    hierarchy !== null &&
    hierarchy.orphanedCategories.length === 0 &&
    hierarchy.orphanedSubcategories.length === 0;

  const completedEditor =
    submittedOperationId !== null &&
    mutation.completedOperationId === submittedOperationId;

  if (completedEditor) {
    setEditor(null);
    setSubmittedOperationId(null);
    setValidationError(null);
  }

  const actionsDisabled =
    !query.isReady ||
    !associationsReady ||
    editor !== null ||
    assessmentSkillId !== null ||
    lifecycleSkill !== null ||
    mutation.isSaving ||
    mutation.hasPendingRetry;

  function openLifecycle(skill: GrowthSkill) {
    if (
      actionsDisabled ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    mutation.clearError();
    setLifecycleSkill(skill);
  }

  function openAssessments(skill: GrowthSkill) {
    if (
      !query.isReady ||
      editor !== null ||
      assessmentSkillId !== null ||
      lifecycleSkill !== null ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    mutation.clearError();
    setAssessmentSkillId(skill.id);
  }

  function closeEditor() {
    setEditor(null);
    setValidationError(null);
    setSubmittedOperationId(null);
    mutation.clearError();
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
    setEditor({ mode: "create" });
  }

  function openEdit(skill: GrowthSkill) {
    if (
      actionsDisabled ||
      mutation.hasUnresolvedOperation() ||
      skill.archivedAt !== undefined
    ) {
      return;
    }

    mutation.clearError();
    setValidationError(null);
    setSubmittedOperationId(null);
    setEditor({
      mode: "edit",
      original: skill,
    });
  }

  async function submitEditor(
    draft: SkillEditorDraft,
  ): Promise<boolean> {
    if (
      !editor ||
      !query.isReady ||
      !associationsReady ||
      !hierarchy ||
      !query.data ||
      mutation.hasUnresolvedOperation()
    ) {
      return false;
    }

    if (editAvailability !== "current") {
      setValidationError(
        "This skill has changed. Close the editor and reopen it.",
      );
      return false;
    }

    const associationError =
      validateSkillEditorAssociations(
        draft,
        hierarchy,
        query.data,
        original,
      );

    if (associationError) {
      setValidationError(associationError);
      return false;
    }

    if (editor.mode === "edit") {
      if (!hasSkillEditableChanges(editor.original, draft)) {
        return false;
      }

      const parsed = buildSkillUpdateRequest(
        editor.original,
        draft,
      );

      if (!parsed.success) {
        setValidationError(
          parsed.error.issues.map((issue) => issue.message).join(" "),
        );
        return false;
      }

      setValidationError(null);
      setSubmittedOperationId(parsed.data.operationId);

      const outcome = await mutation.execute(parsed.data);

      return outcome.status === "success";
    }

    const parsed = buildSkillCreationRequest(draft);

    if (!parsed.success) {
      setValidationError(
        parsed.error.issues.map((issue) => issue.message).join(" "),
      );
      return false;
    }

    setValidationError(null);
    setSubmittedOperationId(parsed.data.operationId);

    const outcome = await mutation.execute(parsed.data);

    return outcome.status === "success";
  }

  const [page, setPage] = useState(1);

  const [search, setSearch] = useState("");

  const [archive, setArchive] =
    useState<GrowthArchiveFilter>("active");

  const [favorite, setFavorite] =
    useState<GrowthFavoriteFilter>("all");

  const statistics = useMemo(
    () => getSkillStatistics(query.data ?? []),
    [query.data],
  );

  const visibleSkills = useMemo(
    () =>
      filterSkillCatalog(query.data ?? [], {
        search,
        archive,
        favorite,
      }),
    [query.data, search, archive, favorite],
  );

  const pageSize = GROWTH_PAGINATION.skillsPageSize;

  const pageCount = Math.max(
    1,
    Math.ceil(visibleSkills.length / pageSize),
  );

  const currentPage = Math.min(page, pageCount);

  const pageStart = (currentPage - 1) * pageSize;

  const paginatedSkills = visibleSkills.slice(
    pageStart,
    pageStart + pageSize,
  );

  return (
    <section className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Brain className="h-6 w-6" />
          </div>

          <div>
            <h2 className="text-xl font-bold">
              Your skills
            </h2>

            <p className="mt-1 text-sm text-muted">
              Build capabilities and track your development.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={actionsDisabled}
            onClick={openCreate}
            className="button-primary inline-flex items-center gap-2"
          >
            <Plus className="h-4 w-4" />
            New skill
          </button>

        <button
          type="button"
          className="button-secondary inline-flex items-center gap-2"
          disabled={query.loading || organizationQuery.loading}
          onClick={() => {
            query.refresh();
            organizationQuery.refresh();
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

      {organizationQuery.error && (
        <div
          role="alert"
          className="rounded-xl border border-warning/30 bg-warning/5 p-4 text-sm"
        >
          <p className="font-medium">
            Organization data is unavailable.
          </p>
          <p className="mt-1 text-muted">
            Skill editing is temporarily disabled.
          </p>
          <button
            type="button"
            onClick={organizationQuery.refresh}
            className="mt-2 font-medium text-primary"
          >
            Retry organization loading
          </button>
        </div>
      )}

      {hierarchy && (
        hierarchy.orphanedCategories.length > 0 ||
        hierarchy.orphanedSubcategories.length > 0
      ) && (
        <p role="alert" className="rounded-xl bg-warning/10 p-4 text-sm text-warning">
          Organization integrity requires attention before skills can be edited.
        </p>
      )}

      {query.error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-danger/30 bg-danger/5 p-4"
        >
          <AlertCircle className="h-5 w-5 shrink-0 text-danger" />

          <div className="min-w-0 flex-1">
            <p className="font-medium">
              Unable to load skills
            </p>

            <p className="mt-1 text-sm text-muted">
              {query.error}
            </p>

            {query.data && (
              <p className="mt-1 text-xs text-muted">
                Previously loaded data is shown below.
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
      )}

      {query.loading && !query.data && (
        <div
          role="status"
          className="flex items-center justify-center gap-3 rounded-2xl border border-border bg-surface p-12 text-muted"
        >
          <LoaderCircle className="h-5 w-5 animate-spin" />
          Loading your skills...
        </div>
      )}

      {query.data && (
        <>
          <SkillStatistics statistics={statistics} />

          {lifecycleSkill && (
            <ScrollSection trigger={true}>
              <SkillLifecycleEditor
                key={lifecycleSkill.id}
                original={lifecycleSkill}
                canSubmit={
                  query.isReady &&
                  currentLifecycleSkill?.version ===
                    lifecycleSkill.version
                }
                onClose={() => {
                  setLifecycleSkill(null);
                  mutation.clearError();
                }}
              />
            </ScrollSection>
          )}

          {assessmentSkill && (
            <ScrollSection trigger={true}>
              <SkillAssessmentWorkspace
                key={assessmentSkill.id}
                skill={assessmentSkill}
                skillReady={query.isReady}
                onClose={() => setAssessmentSkillId(null)}
              />
            </ScrollSection>
          )}

          {assessmentSkillId !== null &&
            !assessmentSkill &&
            query.isReady && (
              <div role="alert" className="rounded-xl border border-warning/30 p-4">
                <p>This skill is no longer available.</p>

                <button
                  type="button"
                  disabled={mutation.isSaving || mutation.hasPendingRetry}
                  onClick={() => {
                    if (!mutation.hasUnresolvedOperation()) {
                      setAssessmentSkillId(null);
                    }
                  }}
                  className="button-secondary mt-3"
                >
                  Close
                </button>
              </div>
            )}

          {editor && hierarchy && !completedEditor && (
            <ScrollSection trigger={true}>
              <SkillEditor
                key={original?.id ?? "new-skill"}
                original={original}
                hierarchy={hierarchy}
                skills={query.data}
                canSubmit={
                  query.isReady &&
                  associationsReady &&
                  editAvailability === "current"
                }
                validationError={
                  editAvailability === "changed"
                    ? "This skill has changed. Reopen the editor before saving."
                    : editAvailability === "unavailable"
                      ? "This skill is no longer available for editing."
                      : validationError
                }
                onClearValidation={() => setValidationError(null)}
                onSubmit={submitEditor}
                onClose={closeEditor}
              />
            </ScrollSection>
          )}

          {query.isRefreshing && (
            <p
              role="status"
              className="flex items-center gap-2 text-xs text-muted"
            >
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Refreshing skills...
            </p>
          )}

          <div className="space-y-4 rounded-2xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-semibold">
                Skill catalog
              </h3>

              <span className="text-xs text-muted">
                {visibleSkills.length} shown
              </span>
            </div>

            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto_auto]">
              <div className="relative min-w-0">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />

                <input
                  type="search"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Search your skills..."
                  aria-label="Search skills"
                  className="input-field w-full !pl-10"
                />
              </div>

              <select
                value={archive}
                aria-label="Skill archive filter"
                onChange={(event) => {
                  setArchive(
                    event.target.value as GrowthArchiveFilter,
                  );
                  setPage(1);
                }}
                className="input-field"
              >
                <option value="active">
                  Active skills
                </option>

                <option value="archived">
                  Archived skills
                </option>

                <option value="all">
                  All skills
                </option>
              </select>

              <select
                value={favorite}
                aria-label="Skill favorite filter"
                onChange={(event) => {
                  setFavorite(
                    event.target.value as GrowthFavoriteFilter,
                  );
                  setPage(1);
                }}
                className="input-field"
              >
                <option value="all">
                  All skills
                </option>

                <option value="favorites">
                  Favorites only
                </option>

                <option value="non-favorites">
                  Non-favorites
                </option>
              </select>
            </div>
          </div>

          {visibleSkills.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border bg-surface p-8 text-center sm:p-12">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Brain className="h-7 w-7" />
              </div>

              <h3 className="font-semibold">
                {query.data.length === 0
                  ? "Your growth starts here"
                  : "No matching skills"}
              </h3>

              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
                {query.data.length === 0
                  ? "Your skill catalog will bring together the abilities you want to develop, improve and master."
                  : "Try changing your search or filters to find more skills."}
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {paginatedSkills.map((skill) => (
                <SkillCard
                  key={skill.id}
                  skill={skill}
                  actionsDisabled={actionsDisabled}
                  onEdit={openEdit}
                  onAssessments={openAssessments}
                  onLifecycle={openLifecycle}
                  organizationOptions={organizationOptions}
                  tagOptions={tagOptions}
                />
              ))}
            </div>
          )}

          {pageCount > 1 && (
            <nav
              aria-label="Skill catalog pagination"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4"
            >
              <p className="text-xs text-muted">
                Showing {pageStart + 1}–{
                  Math.min(
                    pageStart + pageSize,
                    visibleSkills.length,
                  )
                } of {visibleSkills.length} skills
              </p>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}
                  className="button-secondary text-sm"
                >
                  Previous
                </button>

                <span className="text-sm text-muted">
                  {currentPage} / {pageCount}
                </span>

                <button
                  type="button"
                  disabled={currentPage === pageCount}
                  onClick={() => setPage(currentPage + 1)}
                  className="button-secondary text-sm"
                >
                  Next
                </button>
              </div>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
