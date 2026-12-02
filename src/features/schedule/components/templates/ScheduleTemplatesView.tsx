"use client";

import { useRef, useState } from "react";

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
import ConfirmationDialog from "../shared/ConfirmationDialog";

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
  /* -------------------------------------------------------
     Workspace state
  ------------------------------------------------------- */

  const [mode, setMode] =
    useState<TemplateWorkspaceMode>("library");

  const [editingTemplate, setEditingTemplate] =
    useState<ScheduleTemplate | null>(null);

  const [pendingAction, setPendingAction] = useState<{
    kind: "duplicate" | "archive" | "restore";
    template: ScheduleTemplate;
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const actionLock = useRef(false);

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
    duplicateTemplate,
    archiveTemplate,
    restoreTemplate,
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

    window.scrollTo({
      top: 0,
      behavior: "instant",
    });
  }

  /* -------------------------------------------------------
     Cancel template creation
  ------------------------------------------------------- */

  function handleCancelEditor(): void {
    setEditingTemplate(null);
    setMode("library");

    window.scrollTo({
      top: 0,
      behavior: "instant",
    });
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

    setMessage({
      type: "success",

      text: `"${template.name}" was ${editingTemplate ? "updated" : "created"} successfully.`,
    });

    setEditingTemplate(null);
    setMode("library");

    window.scrollTo({
      top: 0,
      behavior: "instant",
    });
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
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function openAction(kind: "duplicate" | "archive" | "restore", templateId: EntityId): void {
    const template = getTemplate(templateId);
    if (!template || isTemplateSaving(templateId) || actionLock.current) return;
    if (kind === "restore" ? !template.archived : template.archived) return;
    setMessage(null);
    setActionError(null);
    setPendingAction({ kind, template });
  }

  function handleDuplicate(id: EntityId): void { openAction("duplicate", id); }
  function handleArchive(id: EntityId): void { openAction("archive", id); }
  function handleRestore(id: EntityId): void { openAction("restore", id); }

  async function confirmAction(): Promise<void> {
    if (!pendingAction || actionLock.current) return;
    const { kind, template } = pendingAction;
    actionLock.current = true;
    setActionBusy(true);
    setActionError(null);
    try {
      const result = await (kind === "duplicate" ? duplicateTemplate(template.id)
        : kind === "archive" ? archiveTemplate(template.id) : restoreTemplate(template.id));
      clearFilters();
      if (kind === "archive") setArchiveFilter("archived");
      setMessage({ type: "success", text: `"${result.name}" was ${kind === "duplicate" ? "created as a copy" : kind === "archive" ? "archived" : "restored"} successfully.` });
      setPendingAction(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to complete this action. Please try again.");
    } finally {
      actionLock.current = false;
      setActionBusy(false);
    }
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
      <div className="min-w-0 lg:px-2">
        <TemplateEditor
          key={editingTemplate?.id ?? "create-template"}
          template={editingTemplate ?? undefined}
          saving={editingTemplate ? isTemplateSaving(editingTemplate.id) : creating}
          onSave={handleSaveTemplate}
          onCancel={handleCancelEditor}
        />
      </div>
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
    <div className="min-w-0 space-y-5 sm:space-y-6 lg:px-2">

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
      {pendingAction && (
        <ConfirmationDialog
          title={`${pendingAction.kind === "duplicate" ? "Duplicate" : pendingAction.kind === "archive" ? "Archive" : "Restore"} template?`}
          description={pendingAction.kind === "duplicate"
            ? `Create an independent copy of "${pendingAction.template.name}". Existing assignments will not be copied.`
            : pendingAction.kind === "archive"
              ? `Move "${pendingAction.template.name}" to your archived library. Templates in use cannot be archived. Historical records are retained.`
              : `Return "${pendingAction.template.name}" to your active library.`}
          confirmLabel={pendingAction.kind === "duplicate" ? "Duplicate" : pendingAction.kind === "archive" ? "Archive" : "Restore"}
          destructive={pendingAction.kind === "archive"}
          busy={actionBusy}
          error={actionError}
          onConfirm={() => { void confirmAction(); }}
          onCancel={() => { if (!actionLock.current) setPendingAction(null); }}
        />
      )}
    </div>
  );
}