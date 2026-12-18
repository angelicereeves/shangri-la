"use client";

import ScrollSection from "@/components/shared/ScrollSection";

import { useState } from "react";

import {
  BookOpen,
  ClipboardCheck,
  NotebookPen,
  Plus,
  RefreshCw,
  LoaderCircle,
  Search,
} from "lucide-react";

import type { Goal } from "@/types/goals";

import type {
  GoalPersonalWritingKind,
  GoalPersonalWritingEntity,
} from "@/services/goalPersonalWritingService";

import { useGoalPersonalWriting } from "../hooks/useGoalPersonalWriting";

import GoalPersonalWritingEditor from "./GoalPersonalWritingEditor";
import GoalPersonalWritingCard from "./GoalPersonalWritingCard";

import {
  writingPresentation,
  getWritingFieldValue,
  getWritingEntryTitle,
} from "./goalPersonalWritingPresentation";

const views = [
  { kind: "reflections", icon: BookOpen },
  { kind: "checkIns", icon: ClipboardCheck },
  { kind: "reviews", icon: NotebookPen },
] as const;

const PAGE_SIZE = 12;

type EditorState =
  | { type: "create" }
  | { type: "edit"; entry: GoalPersonalWritingEntity }
  | null;

interface WorkspaceProps {
  goal: Goal;
  today: string;
  parentReady: boolean;
  onParentChanged: () => void;
}

interface CollectionProps extends WorkspaceProps {
  kind: GoalPersonalWritingKind;
  onBusyChange: (busy: boolean) => void;
}

const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-primary/20 px-4 py-2.5 text-sm font-medium disabled:opacity-40";

function WritingCollection({
  goal,
  today,
  kind,
  parentReady,
  onParentChanged,
  onBusyChange,
}: CollectionProps) {
  const workspace = useGoalPersonalWriting(
    goal,
    kind,
    onParentChanged,
  );

  const presentation = writingPresentation[kind];

  const [editor, setEditor] =
    useState<EditorState>(null);

  const [archiveTarget, setArchiveTarget] =
    useState<GoalPersonalWritingEntity | null>(null);

  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState(false);

  const busy = workspace.isBusy || pending;
  const canManage = parentReady && workspace.canManage && !pending;
  const interactionOpen = Boolean(editor || archiveTarget);

  const collection = showArchived
    ? workspace.archivedEntries
    : workspace.entries;

  const normalizedSearch = search.trim().toLowerCase();

  const filtered = collection.filter((entry) =>
    presentation.fields.some((field) =>
      getWritingFieldValue(entry, field.key)
        .toLowerCase()
        .includes(normalizedSearch),
    ),
  );

  const totalPages = Math.max(
    1,
    Math.ceil(filtered.length / PAGE_SIZE),
  );

  const currentPage = Math.min(page, totalPages);

  const visible = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  function openCreate() {
    workspace.clearMutationError();
    setEditor({ type: "create" });
    onBusyChange(true);
  }

  function closeEditor() {
    workspace.clearMutationError();
    setEditor(null);
    onBusyChange(false);
  }

  async function handleSubmit(input: unknown) {
    if (!editor || !canManage) return false;

    setPending(true);

    try {
      const result =
        editor.type === "edit"
          ? await workspace.edit(editor.entry, input)
          : await workspace.create(input);

      if (result.status !== "success") return false;

      setEditor(null);
      onBusyChange(false);

      return true;
    } finally {
      setPending(false);
    }
  }

  async function confirmArchive() {
    if (!archiveTarget || !canManage) return;

    setPending(true);

    try {
      const result = await workspace.archive(archiveTarget);

      if (result.status === "success") {
        setArchiveTarget(null);
        onBusyChange(false);
      }
    } finally {
      setPending(false);
    }
  }

  async function restore(entry: GoalPersonalWritingEntity) {
    if (!canManage) return;

    setPending(true);
    onBusyChange(true);

    try {
      await workspace.restore(entry);
    } finally {
      setPending(false);
      onBusyChange(false);
    }
  }

  return (
    <section className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">
            {presentation.label}
          </h2>

          <p className="mt-1 text-sm text-muted">
            {presentation.description}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-label={`Refresh ${presentation.label}`}
            disabled={busy || interactionOpen}
            onClick={workspace.refresh}
            className={buttonClass}
          >
            <RefreshCw className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={!canManage || interactionOpen}
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            New {presentation.singular}
          </button>
        </div>
      </div>

      {goal.archivedAt !== undefined && (
        <p className="rounded-xl bg-primary/5 p-4 text-sm text-muted">
          This goal is archived. Restore it to create or
          modify personal writing entries.
        </p>
      )}

      {editor && (
        <ScrollSection trigger={true}>
          <GoalPersonalWritingEditor
            key={editor.type === "edit" ? editor.entry.id : "create"}
            kind={kind}
            entry={editor.type === "edit" ? editor.entry : undefined}
            today={today}
            userId={goal.userId}
            goalId={goal.id}
            saving={busy}
            canSubmit={canManage}
            error={workspace.mutationError}
            onCancel={closeEditor}
            onSubmit={handleSubmit}
          />
        </ScrollSection>
      )}

      {archiveTarget && (
        <section
          aria-label="Confirm entry archival"
          className="space-y-4 rounded-2xl border border-primary/20 bg-primary/5 p-5"
        >
          <h3 className="font-semibold">
            Archive {getWritingEntryTitle(archiveTarget)}?
          </h3>

          <p className="text-sm text-muted">
            Your entry will be preserved and can be restored later.
          </p>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                workspace.clearMutationError();
                setArchiveTarget(null);
                onBusyChange(false);
              }}
              className={buttonClass}
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={!canManage}
              onClick={() => void confirmArchive()}
              className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary disabled:opacity-50"
            >
              {pending ? "Archiving..." : "Archive"}
            </button>
          </div>
        </section>
      )}

      {workspace.mutationError && !editor && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl bg-danger/10 p-4 text-sm text-danger"
        >
          <p>{workspace.mutationError}</p>

          <button
            type="button"
            onClick={workspace.clearMutationError}
            className="text-xs font-medium"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="space-y-3 rounded-2xl border border-primary/15 bg-primary/5 p-4">
        <label className="relative block">
          <span className="sr-only">
            Search {presentation.label}
          </span>

          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />

          <input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder={`Search ${presentation.label.toLowerCase()}...`}
            className="w-full rounded-xl border border-primary/20 bg-transparent py-2.5 pl-10 pr-3 text-sm outline-none focus:border-primary"
          />
        </label>

        <div className="flex flex-wrap gap-2">
          {[false, true].map((archived) => (
            <button
              key={String(archived)}
              type="button"
              aria-pressed={showArchived === archived}
              onClick={() => {
                setShowArchived(archived);
                setPage(1);
              }}
              className={`rounded-full px-4 py-2 text-xs font-medium ${
                showArchived === archived
                  ? "bg-primary text-on-primary"
                  : "border border-primary/15 text-muted"
              }`}
            >
              {archived
                ? `Archived (${workspace.archivedCount})`
                : `Active (${workspace.activeCount})`}
            </button>
          ))}
        </div>
      </div>

      {workspace.loading ? (
        <div
          role="status"
          className="flex min-h-48 items-center justify-center gap-3 text-sm text-muted"
        >
          <LoaderCircle className="h-5 w-5 animate-spin text-primary" />
          Loading entries...
        </div>
      ) : workspace.error ? (
        <div
          role="alert"
          className="space-y-3 rounded-2xl border border-danger/20 p-5"
        >
          <h3 className="font-semibold">
            Unable to load entries
          </h3>

          <p className="text-sm text-muted">
            {workspace.error}
          </p>

          <button
            type="button"
            onClick={workspace.refresh}
            className="text-sm font-medium text-primary"
          >
            Try again
          </button>
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-primary/20 px-6 py-12 text-center">
          <BookOpen className="mx-auto h-9 w-9 text-primary" />

          <h3 className="mt-4 font-semibold">
            {normalizedSearch
              ? "No matching entries"
              : showArchived
                ? "No archived entries"
                : `No ${presentation.label.toLowerCase()} yet`}
          </h3>

          <p className="mt-2 text-sm text-muted">
            {normalizedSearch
              ? "Try a different search."
              : showArchived
                ? "Archived entries will appear here."
                : presentation.emptyMessage}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
            {visible.map((entry) => (
              <GoalPersonalWritingCard
                key={entry.id}
                kind={kind}
                entry={entry}
                disabled={!canManage || interactionOpen}
                onEdit={() => {
                  workspace.clearMutationError();
                  setEditor({ type: "edit", entry });
                  onBusyChange(true);
                }}
                onArchive={() => {
                  workspace.clearMutationError();
                  setArchiveTarget(entry);
                  onBusyChange(true);
                }}
                onRestore={() => void restore(entry)}
              />
            ))}
          </div>

          {totalPages > 1 && (
            <nav
              aria-label="Personal writing pages"
              className="flex items-center justify-between gap-3"
            >
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setPage(currentPage - 1)}
                className={buttonClass}
              >
                Previous
              </button>

              <span className="text-sm text-muted">
                {currentPage} of {totalPages}
              </span>

              <button
                type="button"
                disabled={currentPage === totalPages}
                onClick={() => setPage(currentPage + 1)}
                className={buttonClass}
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}

export default function GoalPersonalWritingWorkspace(
  props: WorkspaceProps,
) {
  const [kind, setKind] =
    useState<GoalPersonalWritingKind>("reflections");

  const [busy, setBusy] = useState(false);

  return (
    <section className="min-w-0 space-y-6">
      <nav
        aria-label="Personal writing views"
        className="grid grid-cols-1 gap-2 rounded-2xl border border-primary/15 bg-primary/5 p-2 sm:grid-cols-3"
      >
        {views.map(({ kind: item, icon: Icon }) => (
          <button
            key={item}
            type="button"
            aria-pressed={kind === item}
            disabled={busy}
            onClick={() => setKind(item)}
            className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-medium disabled:opacity-60 ${
              kind === item
                ? "bg-primary text-on-primary"
                : "text-muted hover:bg-primary/10"
            }`}
          >
            <Icon className="h-4 w-4" />
            {writingPresentation[item].label}
          </button>
        ))}
      </nav>

      <WritingCollection
        key={kind}
        {...props}
        kind={kind}
        onBusyChange={setBusy}
      />
    </section>
  );
}
