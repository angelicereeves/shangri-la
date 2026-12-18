"use client";

import ScrollSection from "@/components/shared/ScrollSection";

import { useMemo, useState } from "react";
import { useConfirmation } from "@/components/shared/ConfirmationProvider";

import {
  AlertCircle,
  RefreshCw,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { useRegionalClock } from "@/hooks/useRegionalClock";

import FeatureGate from "@/components/shared/FeatureGate";
import LoadingScreen from "@/components/shared/LoadingScreen";

import JournalHeader from "./JournalHeader";
import JournalStatistics from "./JournalStatistics";
import JournalPrompt from "./JournalPrompt";
import JournalHistory from "./JournalHistory";
import ProtectedJournalEditor from "./ProtectedJournalEditor";
import JournalDeleteDialog from "./JournalDeleteDialog";

import { useJournalEntries } from "@/features/journal/hooks/useJournalEntries";
import { useJournalActions } from "@/features/journal/hooks/useJournalActions";
import { useJournalEditor } from "@/features/journal/hooks/useJournalEditor";
import { useJournalAutosave } from "@/features/journal/hooks/useJournalAutosave";
import { useJournalHistory } from "@/features/journal/hooks/useJournalHistory";

import { calculateJournalStatistics } from "@/features/journal/utils/statistics";

import {
  getDailyJournalPrompt,
  getRandomJournalPrompt,
} from "@/features/journal/utils/prompts";

import { getJournalEntry } from "@/services/journalService";
import { getDateKey } from "@/lib/utils/datetime";

import type {
  JournalEntry,
  JournalEditorDraft,
  JournalPrompt as JournalPromptType,
} from "@/types/journal";

/* =========================================================
   Error normalization
========================================================= */

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

/* =========================================================
   Authenticated workspace
========================================================= */

interface AuthenticatedJournalWorkspaceProps {
  userId: string;
}

function AuthenticatedJournalWorkspace({
  userId,
}: AuthenticatedJournalWorkspaceProps) {
  const {
    timezone,
    locale,
    dateKey,
  } = useRegionalClock();

  const today =
    dateKey ?? getDateKey(new Date(), timezone);

  /* -------------------------------------------------------
     Journal collection
  ------------------------------------------------------- */

  const {
    entries,
    loading,
    error: collectionError,
    historyComplete,
    refresh,
    upsertEntry,
    removeEntry,
  } = useJournalEntries(userId);

  /* -------------------------------------------------------
     Journal actions
  ------------------------------------------------------- */

  const actions = useJournalActions({
    userId,
    onEntrySaved: upsertEntry,
    onEntryDeleted: removeEntry,
  });

  /* -------------------------------------------------------
     Editor state
  ------------------------------------------------------- */

  const editor = useJournalEditor(timezone);
  const confirm = useConfirmation();

  const [editorBusy, setEditorBusy] =
    useState(false);

  const [actionError, setActionError] =
    useState<string | null>(null);

  /* -------------------------------------------------------
     Autosave
  ------------------------------------------------------- */

  const autosave = useJournalAutosave({
    session: editor.session,
    isDirty: editor.isDirty,
    enabled: !editorBusy,
    create: actions.create,
    saveDraft: actions.saveDraft,
    acknowledgeSave: editor.acknowledgeSave,
    setSaveStatus: editor.setSaveStatus,
  });

  /* -------------------------------------------------------
     Journal history
  ------------------------------------------------------- */

  const history = useJournalHistory({
    entries,
    today,
  });

  /* -------------------------------------------------------
     Journal statistics
  ------------------------------------------------------- */

  const statistics = useMemo(
    () => calculateJournalStatistics(entries, today),
    [entries, today]
  );

  /* -------------------------------------------------------
     Daily writing prompt
  ------------------------------------------------------- */

  const [customPrompt, setCustomPrompt] =
    useState<{
      dateKey: string;
      prompt: JournalPromptType;
    } | null>(null);

  const dailyPrompt = useMemo(
    () => getDailyJournalPrompt(today),
    [today]
  );

  const activePrompt =
    customPrompt?.dateKey === today
      ? customPrompt.prompt
      : dailyPrompt;

  function handleShufflePrompt() {
    setCustomPrompt({
      dateKey: today,
      prompt: getRandomJournalPrompt(
        activePrompt.id
      ),
    });
  }

  /* -------------------------------------------------------
     Deletion state
  ------------------------------------------------------- */

  const [deleteTarget, setDeleteTarget] =
    useState<JournalEntry | null>(null);

  const [deletePending, setDeletePending] =
    useState(false);

  const [deleteError, setDeleteError] =
    useState<string | null>(null);

  /* -------------------------------------------------------
     Derived workspace state
  ------------------------------------------------------- */

  const workspaceBusy =
    loading ||
    !historyComplete ||
    actions.isPending ||
    editorBusy ||
    deletePending;

  /* -------------------------------------------------------
     Open new entry
  ------------------------------------------------------- */

  function handleNewEntry(
    prompt?: JournalPromptType
  ) {
    if (workspaceBusy) {
      return;
    }

    setActionError(null);

    editor.openNew(prompt);
  }

  /* -------------------------------------------------------
     Open existing entry
  ------------------------------------------------------- */

  function handleOpenEntry(
    entry: JournalEntry
  ) {
    if (workspaceBusy) {
      return;
    }

    setActionError(null);

    editor.openExisting(entry);
  }

  /* -------------------------------------------------------
     Toggle favorite
  ------------------------------------------------------- */

  async function handleFavorite(
    entry: JournalEntry
  ) {
    if (workspaceBusy) {
      return;
    }

    setActionError(null);

    try {
      await actions.toggleFavorite(
        entry.id,
        entry.version
      );
    } catch (error) {
      setActionError(
        getErrorMessage(error)
      );
    }
  }

  /* -------------------------------------------------------
     Request deletion
  ------------------------------------------------------- */

  function handleRequestDelete(
    entry: JournalEntry
  ) {
    if (workspaceBusy) {
      return;
    }

    setDeleteError(null);

    setDeleteTarget(entry);
  }

  /* -------------------------------------------------------
     Cancel deletion
  ------------------------------------------------------- */

  function handleCancelDelete() {
    if (deletePending) {
      return;
    }

    setDeleteTarget(null);

    setDeleteError(null);
  }

  /* -------------------------------------------------------
     Confirm deletion
  ------------------------------------------------------- */

  async function handleConfirmDelete(
    entry: JournalEntry
  ) {
    if (deletePending) {
      return;
    }

    setDeletePending(true);

    setDeleteError(null);

    try {
      await actions.remove(
        entry.id,
        entry.version
      );

      setDeleteTarget(null);
    } catch (error) {
      setDeleteError(
        getErrorMessage(error)
      );
    } finally {
      setDeletePending(false);
    }
  }

  /* -------------------------------------------------------
     Manual save
  ------------------------------------------------------- */

  async function handleSave() {
    if (editorBusy) {
      return;
    }

    setEditorBusy(true);

    try {
      await autosave.saveNow();
    } finally {
      setEditorBusy(false);
    }
  }

  /* -------------------------------------------------------
     Complete entry / return to draft
  ------------------------------------------------------- */

  async function handleStatusChange(
    status: JournalEditorDraft["status"]
  ) {
    if (
      editorBusy ||
      !editor.session ||
      autosave.hasConflict
    ) {
      return;
    }

    if (
      status === "published" &&
      !editor.canPublish
    ) {
      return;
    }

    setEditorBusy(true);

    autosave.cancelScheduledSave();

    editor.updateField("status", status);

    try {
      await autosave.saveNow({
        status,
      });
    } finally {
      setEditorBusy(false);
    }
  }

  /* -------------------------------------------------------
     Retry failed save
  ------------------------------------------------------- */

  async function handleRetry() {
    if (editorBusy) {
      return;
    }

    setEditorBusy(true);

    try {
      await autosave.retry();
    } finally {
      setEditorBusy(false);
    }
  }

  /* -------------------------------------------------------
     Close editor safely
  ------------------------------------------------------- */

  async function handleCloseEditor() {
    if (editorBusy) {
      return;
    }

    setEditorBusy(true);

    try {
      const result = await autosave.flush();

      if (result.success) {
        editor.close();
        return;
      }

      const discard = await confirm({
        title: "Discard unsaved writing?",
        description:
          "Your latest changes could not be saved. Returning to your journal will discard those changes.",
        confirmLabel: "Discard changes",
        cancelLabel: "Keep writing",
        tone: "danger",
      });

      if (discard) {
        autosave.cancelScheduledSave();

        editor.close();

        refresh();
      }
    } finally {
      setEditorBusy(false);
    }
  }

  /* -------------------------------------------------------
     Resolve concurrent editing conflict
  ------------------------------------------------------- */

  async function handleResolveConflict() {
    if (
      editorBusy ||
      !editor.session
    ) {
      return;
    }

    const session = editor.session;

    setEditorBusy(true);

    try {
      const reload = await confirm({
        title: "Load the latest saved version?",
        description:
          "This entry has changed elsewhere. Loading the saved version will discard your unsaved writing. You can cancel and copy your writing first.",
        confirmLabel: "Load saved version",
        cancelLabel: "Keep my writing",
        tone: "danger",
      });

      if (!reload) return;

      autosave.cancelScheduledSave();

      const latestEntry =
        await getJournalEntry(
          userId,
          session.entryId
        );

      if (latestEntry) {
        upsertEntry(latestEntry);

        editor.openExisting(latestEntry);
      } else {
        removeEntry(session.entryId);

        editor.close();

        setActionError(
          "This entry no longer exists."
        );
      }
    } catch (error) {
      editor.setSaveStatus(
        session.sessionId,
        "conflict",
        getErrorMessage(error)
      );
    } finally {
      setEditorBusy(false);
    }
  }

  /* -------------------------------------------------------
     Refresh journal history
  ------------------------------------------------------- */

  function handleRefresh() {
    if (
      loading ||
      actions.isPending ||
      editor.isOpen ||
      deletePending
    ) {
      return;
    }

    setActionError(null);

    refresh();
  }

  /* =======================================================
     Protected writing editor
  ======================================================= */

  if (editor.session) {
    return (
      <div className="mx-auto w-full max-w-7xl pb-8">
        <ScrollSection trigger={editor.session.sessionId}>
          <ProtectedJournalEditor
            key={editor.session.sessionId}
            session={editor.session}
            wordCount={editor.wordCount}
            isDirty={editor.isDirty}
            canPublish={editor.canPublish}
            busy={editorBusy}
            flush={autosave.flush}
            cancelScheduledSave={
              autosave.cancelScheduledSave
            }
            setBusy={setEditorBusy}
            onChange={editor.updateField}
            onAddTag={editor.addTag}
            onRemoveTag={editor.removeTag}
            onRemovePrompt={editor.removePrompt}
            onSave={handleSave}
            onPublish={() =>
              handleStatusChange("published")
            }
            onUnpublish={() =>
              handleStatusChange("draft")
            }
            onRetry={handleRetry}
            onClose={handleCloseEditor}
            onResolveConflict={
              handleResolveConflict
            }
          />
        </ScrollSection>
      </div>
    );
  }

  /* =======================================================
     Journal overview
  ======================================================= */

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 pb-8 sm:space-y-8">
      {/* Header */}

      <JournalHeader
        onNewEntry={() => handleNewEntry()}
        disabled={workspaceBusy}
      />

      {/* Recoverable errors */}

      {(collectionError || actionError) && (
        <div
          role="alert"
          className="flex flex-col gap-4 rounded-2xl border border-danger/20 bg-danger/5 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5"
        >
          <div className="flex min-w-0 items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />

            <div className="min-w-0">
              <p className="font-semibold text-foreground">
                Unable to synchronize your journal
              </p>

              <p className="mt-1 break-words text-sm text-muted">
                {collectionError || actionError}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={
              loading || actions.isPending
            }
            onClick={handleRefresh}
            className="button-secondary inline-flex shrink-0 items-center justify-center gap-2 disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" />

            Try again
          </button>
        </div>
      )}

      {/* Journal statistics */}

      <JournalStatistics
        statistics={statistics}
        loading={
          loading && entries.length === 0
        }
        historyComplete={historyComplete}
        locale={locale}
      />

      {/* Guided writing */}

      <JournalPrompt
        prompt={activePrompt}
        disabled={workspaceBusy}
        onWrite={handleNewEntry}
        onShuffle={handleShufflePrompt}
      />

      {/* Journal history */}

      <JournalHistory
        history={history}
        entries={entries}
        today={today}
        locale={locale}
        loading={loading}
        disabled={workspaceBusy}
        refreshDisabled={
          actions.isPending || deletePending
        }
        collectionError={collectionError}
        onRefresh={handleRefresh}
        onOpen={handleOpenEntry}
        onFavorite={handleFavorite}
        onDelete={handleRequestDelete}
        onNewEntry={() => handleNewEntry()}
      />

      {/* Delete confirmation */}

      <JournalDeleteDialog
        entry={deleteTarget}
        pending={deletePending}
        error={deleteError}
        onCancel={handleCancelDelete}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

/* =========================================================
   Public workspace component
========================================================= */

export default function JournalWorkspace() {
  const {
    user,
    loading,
  } = useAuth();

  if (loading || !user) {
    return (
      <LoadingScreen
        message="Preparing your journal..."
      />
    );
  }

  return (
    <FeatureGate feature="journal">
      <AuthenticatedJournalWorkspace
        key={user.uid}
        userId={user.uid}
      />
    </FeatureGate>
  );
}