"use client";

import ScrollSection from "@/components/shared/ScrollSection";

import { useToast } from "@/components/shared/ToastProvider";

import { useState } from "react";

import {
  AlertCircle,
  CheckCircle2,
  LoaderCircle,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";

import type {
  EntityId,
} from "@/types/common";

import type {
  CreateScheduleTemplateInput,
  ScheduleTemplateType,
  ScheduleTemplate,
} from "@/types/schedule";

import {
  useScheduleTemplates,
  type ScheduleTemplateArchiveFilter,
  type ScheduleTemplateSort,
} from "@/features/schedule/hooks/useScheduleTemplates";

import {
  useTemplateActions,
} from "@/features/schedule/hooks/useTemplateActions";

import TemplateOverview from "./TemplateOverview";
import TemplateToolbar from "./TemplateToolbar";
import TemplateGrid from "./TemplateGrid";
import TemplateEmptyState from "./TemplateEmptyState";
import TemplateEditor from "./TemplateEditor";

/* =========================================================
   Workspace types
========================================================= */

type TemplateWorkspaceMode =
  | "library"
  | "create"
  | "edit";

interface TemplateMessage {
  type: "success" | "info";

  text: string;
}

/* =========================================================
   Schedule templates workspace
========================================================= */

export default function ScheduleTemplatesView() {
  const { notify } = useToast();
  /* -------------------------------------------------------
     Workspace state
  ------------------------------------------------------- */

  const [mode, setMode] =
    useState<TemplateWorkspaceMode>("library");

  const [editingTemplate, setEditingTemplate] =
    useState<ScheduleTemplate | null>(null);

  const [search, setSearch] = useState("");

  const [type, setType] =
    useState<ScheduleTemplateType | "all">("all");

  const [archiveFilter, setArchiveFilter] =
    useState<ScheduleTemplateArchiveFilter>(
      "active"
    );

  const [sort, setSort] =
    useState<ScheduleTemplateSort>("recent");

  const [message, setMessage] =
    useState<TemplateMessage | null>(null);

  const [refreshError, setRefreshError] =
    useState<string | null>(null);

  /* -------------------------------------------------------
     Template data
  ------------------------------------------------------- */

  const {
    templateInformation,
    summary,
    loading,
    refreshing,
    ready,
    usageReady,
    error,
    getTemplate,
    refresh,
  } = useScheduleTemplates({
    search,
    type,
    archiveFilter,
    sort,
  });

  /* -------------------------------------------------------
     Template mutations
  ------------------------------------------------------- */

  const {
    createTemplate,
    saveTemplateDraft,
    isTemplateSaving,
    creating,
  } = useTemplateActions();

  /* -------------------------------------------------------
     Reset filters
  ------------------------------------------------------- */

  function clearFilters(): void {
    setSearch("");
    setType("all");
    setArchiveFilter("active");
    setSort("recent");
  }

  /* -------------------------------------------------------
     Refresh library
  ------------------------------------------------------- */

  async function handleRefresh(): Promise<void> {
    setRefreshError(null);

    try {
      await refresh();
    } catch {
      setRefreshError(
        "Unable to refresh your templates. Please try again."
      );
    }
  }

  /* -------------------------------------------------------
     Open template creation
  ------------------------------------------------------- */

  function handleCreate(): void {
    setMessage(null);
    setEditingTemplate(null);
    setMode("create");

  }

  /* -------------------------------------------------------
     Cancel template creation
  ------------------------------------------------------- */

  function handleCancelEditor(): void {
    setEditingTemplate(null);
    setMode("library");

  }

  /* -------------------------------------------------------
     Persist a new template
  ------------------------------------------------------- */

  async function handleSaveTemplate(
    input: CreateScheduleTemplateInput
  ): Promise<void> {
    const template = editingTemplate
      ? await saveTemplateDraft(editingTemplate.id, input, editingTemplate.version)
      : await createTemplate(input);

    clearFilters();

    notify({
      title: editingTemplate
        ? "Template updated"
        : "Template created",
      description: `"${template.name}" was saved successfully.`,
      tone: "success",
    });

    setEditingTemplate(null);
    setMode("library");

  }

  /* -------------------------------------------------------
     Existing template actions

     These will be connected in the next development
     stage after reviewing editing safeguards.
  ------------------------------------------------------- */

  function handleEdit(
    templateId: EntityId
  ): void {
    const template =
      getTemplate(templateId);

    if (!template || template.archived || isTemplateSaving(templateId)) {
      setMessage({ type: "info", text: "This template is not available for editing right now." });
      return;
    }

    setMessage(null);
    setEditingTemplate(structuredClone(template));
    setMode("edit");
  }

  function handleDuplicate(
    templateId: EntityId
  ): void {
    const template =
      getTemplate(templateId);

    setMessage({
      type: "info",

      text: `Duplication for "${
        template?.name ?? "this template"
      }" is not connected yet.`,
    });
  }

  function handleArchive(
    templateId: EntityId
  ): void {
    const template =
      getTemplate(templateId);

    setMessage({
      type: "info",

      text: `Archiving "${
        template?.name ?? "this template"
      }" will require confirmation.`,
    });
  }

  function handleRestore(
    templateId: EntityId
  ): void {
    const template =
      getTemplate(templateId);

    setMessage({
      type: "info",

      text: `Restoration for "${
        template?.name ?? "this template"
      }" is not connected yet.`,
    });
  }

  /* -------------------------------------------------------
     Empty state
  ------------------------------------------------------- */

  const emptyVariant =
    search.trim() || type !== "all"
      ? "filtered"
      : archiveFilter === "archived"
        ? "archived"
        : archiveFilter === "active" &&
            summary.activeTemplates === 0
          ? "empty"
          : summary.totalTemplates === 0
            ? "empty"
            : "filtered";

  /* -------------------------------------------------------
     Template editor
  ------------------------------------------------------- */

  if (mode === "create" || (mode === "edit" && editingTemplate)) {
    return (
      <ScrollSection trigger={mode} className="min-w-0 lg:px-2">
        <TemplateEditor
          key={editingTemplate?.id ?? "create-template"}
          template={editingTemplate ?? undefined}
          saving={editingTemplate ? isTemplateSaving(editingTemplate.id) : creating}
          onSave={handleSaveTemplate}
          onCancel={handleCancelEditor}
        />
      </ScrollSection>
    );
  }

  /* -------------------------------------------------------
     Initial loading
  ------------------------------------------------------- */

  if (loading && !ready) {
    return (
      <section
        role="status"
        aria-live="polite"
        className="flex min-h-72 flex-col items-center justify-center rounded-3xl border border-border bg-surface p-8 text-center"
      >
        <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <LoaderCircle
            size={26}
            className="motion-safe:animate-spin"
            aria-hidden="true"
          />
        </div>

        <h2 className="mt-5 text-xl font-semibold text-foreground">
          Loading your templates
        </h2>

        <p className="mt-2 text-sm text-muted">
          Getting your routines ready.
        </p>
      </section>
    );
  }

  /* -------------------------------------------------------
     Initial loading error
  ------------------------------------------------------- */

  if (error && !ready) {
    return (
      <section
        role="alert"
        className="flex min-h-72 flex-col items-center justify-center rounded-3xl border border-border bg-surface p-8 text-center"
      >
        <div className="flex size-14 items-center justify-center rounded-2xl bg-danger/10 text-danger">
          <AlertCircle
            size={26}
            aria-hidden="true"
          />
        </div>

        <h2 className="mt-5 text-xl font-semibold text-foreground">
          Unable to load templates
        </h2>

        <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
          Something went wrong while loading your
          schedule templates. Please try again.
        </p>

        <button
          type="button"
          disabled={refreshing}
          onClick={() => {
            void handleRefresh();
          }}
          className="button-primary mt-6"
        >
          <RefreshCw
            size={17}
            className={
              refreshing
                ? "motion-safe:animate-spin"
                : ""
            }
            aria-hidden="true"
          />

          {refreshing
            ? "Retrying..."
            : "Try again"}
        </button>
      </section>
    );
  }

  /* -------------------------------------------------------
     Template library
  ------------------------------------------------------- */

  return (
    <ScrollSection trigger={mode} className="min-w-0 space-y-5 sm:space-y-6 lg:px-2">

      {/* Library header */}

      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            Template library
          </h2>

          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            Create and manage reusable routines
            for different kinds of days.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCreate}
          className="button-primary w-full shrink-0 sm:w-auto"
        >
          <Plus
            size={19}
            aria-hidden="true"
          />

          Create template
        </button>
      </header>

      {/* Background refresh */}

      {refreshing && (
        <div
          role="status"
          className="flex items-center gap-2 text-xs text-muted"
        >
          <LoaderCircle
            size={14}
            className="motion-safe:animate-spin"
            aria-hidden="true"
          />

          Updating your template library...
        </div>
      )}

      {/* Refresh warning */}

      {(refreshError || error) && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-warning/20 bg-warning/5 p-4"
        >
          <AlertCircle
            size={18}
            className="shrink-0 text-warning"
            aria-hidden="true"
          />

          <p className="min-w-0 flex-1 text-sm text-warning">
            {refreshError ||
              "Some template information could not be refreshed. Previously loaded information may still be available."}
          </p>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => {
              void handleRefresh();
            }}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-warning transition-colors hover:bg-warning/10 disabled:opacity-50"
          >
            <RefreshCw
              size={15}
              aria-hidden="true"
            />

            Retry
          </button>
        </div>
      )}

      {/* Workspace notifications */}

      {message && (
        <div
          role="status"
          className={`flex items-center gap-3 rounded-xl border p-4 ${
            message.type === "success"
              ? "border-success/20 bg-success/5"
              : "border-primary/20 bg-primary/5"
          }`}
        >
          {message.type === "success" && (
            <CheckCircle2
              size={20}
              className="shrink-0 text-success"
              aria-hidden="true"
            />
          )}

          <p className="min-w-0 flex-1 text-sm leading-relaxed text-foreground">
            {message.text}
          </p>

          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setMessage(null)}
            className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-secondary hover:text-foreground"
          >
            <X
              size={17}
              aria-hidden="true"
            />
          </button>
        </div>
      )}

      {/* Statistics */}

      <TemplateOverview
        summary={summary}
        usageReady={usageReady}
      />

      {/* Search and filters */}

      <TemplateToolbar
        search={search}
        type={type}
        archiveFilter={archiveFilter}
        sort={sort}
        resultCount={templateInformation.length}
        onSearchChange={setSearch}
        onTypeChange={setType}
        onArchiveFilterChange={setArchiveFilter}
        onSortChange={setSort}
        onClearFilters={clearFilters}
      />

      {/* Template collection */}

      {templateInformation.length > 0 ? (
        <TemplateGrid
          templates={templateInformation}
          usageReady={usageReady}
          onEdit={handleEdit}
          onDuplicate={handleDuplicate}
          onArchive={handleArchive}
          onRestore={handleRestore}
        />
      ) : (
        <TemplateEmptyState
          variant={emptyVariant}
          onCreate={handleCreate}
          onClearFilters={clearFilters}
        />
      )}
    </ScrollSection>
  );
}