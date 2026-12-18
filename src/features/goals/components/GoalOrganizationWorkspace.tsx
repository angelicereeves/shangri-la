"use client";

import ScrollSection from "@/components/shared/ScrollSection";

import { useState } from "react";

import {
  Layers,
  Compass,
  Heart,
  Sparkles,
  Plus,
  Search,
  RefreshCw,
  LoaderCircle,
} from "lucide-react";

import type {
  GoalOrganizationKind,
  GoalOrganizationEntity,
} from "@/services/goalOrganizationService";

import { useGoalOrganization } from "../hooks/useGoalOrganization";

import GoalOrganizationEditor from "./GoalOrganizationEditor";
import GoalOrganizationCard from "./GoalOrganizationCard";

import {
  organizationPresentation,
  getOrganizationEntityTitle,
  getOrganizationFieldValue,
} from "./goalOrganizationPresentation";

const navigation = [
  { kind: "goalCategories", icon: Layers },
  { kind: "goalVisions", icon: Compass },
  { kind: "goalValues", icon: Heart },
  { kind: "goalAspirations", icon: Sparkles },
] as const;

type EditorState =
  | { type: "create" }
  | { type: "edit"; entity: GoalOrganizationEntity }
  | null;

interface OrganizationCollectionProps {
  kind: GoalOrganizationKind;
  onBusyChange: (busy: boolean) => void;
}

function OrganizationCollection({
  kind,
  onBusyChange,
}: OrganizationCollectionProps) {
  const workspace = useGoalOrganization(kind);
  const presentation = organizationPresentation[kind];

  const [editor, setEditor] =
    useState<EditorState>(null);

  const [archiveTarget, setArchiveTarget] =
    useState<GoalOrganizationEntity | null>(null);

  const [showArchived, setShowArchived] =
    useState(false);

  const [search, setSearch] = useState("");

  const [pending, setPending] = useState(false);

  const busy = workspace.isBusy || pending;
  const canManage = workspace.canManage && !pending;

  const collection = showArchived
    ? workspace.archivedEntities
    : workspace.entities;

  const normalizedSearch = search.trim().toLowerCase();

  const visible = collection.filter((entity) =>
    presentation.fields.some((field) =>
      getOrganizationFieldValue(entity, field.key)
        .toLowerCase()
        .includes(normalizedSearch),
    ),
  );

  async function runMutation<T>(
    operation: () => Promise<T>,
  ): Promise<T> {
    setPending(true);
    onBusyChange(true);

    try {
      return await operation();
    } finally {
      setPending(false);
      onBusyChange(false);
    }
  }

  function openCreate() {
    workspace.clearMutationError();
    setArchiveTarget(null);
    setEditor({ type: "create" });
    onBusyChange(true);
  }

  function openEdit(entity: GoalOrganizationEntity) {
    workspace.clearMutationError();
    setArchiveTarget(null);
    setEditor({ type: "edit", entity });
    onBusyChange(true);
  }

  function closeEditor() {
    workspace.clearMutationError();
    setEditor(null);
    onBusyChange(false);
  }

  async function handleSubmit(
    input: Record<string, unknown>,
  ) {
    if (!editor || pending) return false;

    const result = await runMutation(() =>
      editor.type === "edit"
        ? workspace.edit(editor.entity, input)
        : workspace.create(input),
    );

    if (result.status !== "success") {
      onBusyChange(true);
      return false;
    }

    setEditor(null);
    setShowArchived(false);
    setSearch("");

    return true;
  }

  async function confirmArchive() {
    if (!archiveTarget || pending) return;

    const result = await runMutation(() =>
      workspace.archive(archiveTarget),
    );

    if (result.status === "success") {
      setArchiveTarget(null);
    } else {
      onBusyChange(true);
    }
  }

  async function restore(entity: GoalOrganizationEntity) {
    if (pending) return;

    await runMutation(() => workspace.restore(entity));
  }

  async function move(
    entity: GoalOrganizationEntity,
    direction: -1 | 1,
  ) {
    if (pending || normalizedSearch) return;

    const ids = workspace.entities.map(
      (item) => item.id,
    );

    const index = ids.indexOf(entity.id);
    const target = index + direction;

    if (
      index < 0 ||
      target < 0 ||
      target >= ids.length
    ) {
      return;
    }

    [ids[index], ids[target]] = [
      ids[target],
      ids[index],
    ];

    await runMutation(() => workspace.reorder(ids));
  }

  return (
    <section className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold">
            {presentation.label}
          </h2>

          <p className="mt-1 text-sm text-muted">
            {presentation.description}
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            aria-label={`Refresh ${presentation.label}`}
            disabled={busy || Boolean(editor || archiveTarget)}
            onClick={workspace.refresh}
            className="rounded-xl border border-primary/15 p-3 text-primary disabled:opacity-40"
          >
            <RefreshCw className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={
              !canManage ||
              Boolean(editor || archiveTarget)
            }
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            New {presentation.singular}
          </button>
        </div>
      </div>

      {editor && (
        <ScrollSection trigger={true}>
          <GoalOrganizationEditor
            key={
              editor.type === "edit"
                ? editor.entity.id
                : "create"
            }
            kind={kind}
            entity={
              editor.type === "edit"
                ? editor.entity
                : undefined
            }
            saving={busy}
            error={workspace.mutationError}
            onCancel={closeEditor}
            onSubmit={handleSubmit}
          />
        </ScrollSection>
      )}

      {archiveTarget && (
        <section
          aria-label="Confirm archival"
          className="space-y-4 rounded-2xl border border-primary/20 bg-primary/5 p-5"
        >
          <h3 className="font-semibold">
            Archive {getOrganizationEntityTitle(archiveTarget)}?
          </h3>

          <p className="text-sm text-muted">
            This item will be hidden from your active
            collection. Existing goal associations will
            be preserved, and you can restore it later.
          </p>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                workspace.clearMutationError();
                setArchiveTarget(null);
                onBusyChange(false);
              }}
              className="rounded-xl border border-primary/20 px-4 py-2 text-sm"
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={!canManage}
              onClick={() => void confirmArchive()}
              className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary disabled:opacity-50"
            >
              {busy ? "Archiving..." : "Archive"}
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
            onChange={(event) =>
              setSearch(event.target.value)
            }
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
              onClick={() => setShowArchived(archived)}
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
          Loading {presentation.label.toLowerCase()}...
        </div>
      ) : workspace.error ? (
        <div
          role="alert"
          className="space-y-3 rounded-2xl border border-danger/20 p-5"
        >
          <h3 className="font-semibold">
            Unable to load collection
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
          <Layers className="mx-auto h-9 w-9 text-primary" />

          <h3 className="mt-4 font-semibold">
            {normalizedSearch
              ? "No matching items"
              : showArchived
                ? "No archived items"
                : `No ${presentation.label.toLowerCase()} yet`}
          </h3>

          <p className="mt-2 text-sm text-muted">
            {normalizedSearch
              ? "Try a different search."
              : showArchived
                ? "Archived items will appear here."
                : presentation.emptyMessage}
          </p>

          {!showArchived && !normalizedSearch && (
            <button
              type="button"
              disabled={
                !canManage ||
                Boolean(editor || archiveTarget)
              }
              onClick={openCreate}
              className="mt-4 text-sm font-medium text-primary disabled:opacity-50"
            >
              Create your first {presentation.singular}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {visible.map((entity) => {
            const index = workspace.entities.findIndex(
              (item) => item.id === entity.id,
            );

            return (
              <GoalOrganizationCard
                key={entity.id}
                kind={kind}
                entity={entity}
                disabled={
                  !canManage ||
                  Boolean(editor || archiveTarget)
                }
                canMoveUp={
                  !normalizedSearch && index > 0
                }
                canMoveDown={
                  !normalizedSearch &&
                  index >= 0 &&
                  index < workspace.entities.length - 1
                }
                onEdit={() => openEdit(entity)}
                onArchive={() => {
                  workspace.clearMutationError();
                  setArchiveTarget(entity);
                  onBusyChange(true);
                }}
                onRestore={() => void restore(entity)}
                onMoveUp={() => void move(entity, -1)}
                onMoveDown={() => void move(entity, 1)}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}

export default function GoalOrganizationWorkspace() {
  const [kind, setKind] =
    useState<GoalOrganizationKind>("goalCategories");

  const [busy, setBusy] = useState(false);

  return (
    <section className="min-w-0 space-y-6">
      <div>
        <h2 className="text-xl font-semibold">
          Organization
        </h2>

        <p className="mt-1 text-sm text-muted">
          Build the foundation behind your goals and
          connect your ambitions to what matters most.
        </p>
      </div>

      <nav
        aria-label="Organization views"
        className="grid grid-cols-2 gap-2 rounded-2xl border border-primary/10 bg-primary/5 p-2 lg:grid-cols-4"
      >
        {navigation.map(({ kind: item, icon: Icon }) => (
          <button
            key={item}
            type="button"
            aria-current={kind === item ? "page" : undefined}
            disabled={busy}
            onClick={() => setKind(item)}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-medium transition-colors disabled:opacity-60 ${
              kind === item
                ? "bg-primary text-on-primary shadow-sm"
                : "text-muted hover:bg-primary/10 hover:text-primary"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {organizationPresentation[item].label}
          </button>
        ))}
      </nav>

      <OrganizationCollection
        key={kind}
        kind={kind}
        onBusyChange={setBusy}
      />
    </section>
  );
}
