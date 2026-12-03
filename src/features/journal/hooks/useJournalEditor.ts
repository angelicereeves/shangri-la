"use client";

import {
  useCallback,
  useMemo,
  useState,
} from "react";

import {
  generateId,
} from "@/lib/utils/id";

import {
  createEmptyJournalDraft,
} from "@/features/journal/utils/defaults";

import {
  journalEntryToDraft,
  areJournalDraftsEqual,
  hasJournalDraftContent,
  addJournalTag,
  removeJournalTag,
} from "@/features/journal/utils/entries";

import {
  countJournalWords,
} from "@/features/journal/utils/statistics";

import type {
  JournalEntry,
  JournalEditorDraft,
  JournalPrompt,
  JournalSaveStatus,
} from "@/types/journal";

import type {
  EntityId,
} from "@/types/common";

/* =========================================================
   Editor session
========================================================= */

export interface JournalEditorSession {
  sessionId: string;

  entryId: EntityId;

  version: number | null;

  draft: JournalEditorDraft;

  savedDraft: JournalEditorDraft;

  saveStatus: JournalSaveStatus;

  error: string | null;
}

/* =========================================================
   Journal editor hook
========================================================= */

export function useJournalEditor(
  timezone?: string
) {
  const [session, setSession] =
    useState<JournalEditorSession | null>(
      null
    );

  /* -------------------------------------------------------
     Create a new editor session
  ------------------------------------------------------- */

  const openNew = useCallback(
    (prompt?: JournalPrompt) => {
      const draft =
        createEmptyJournalDraft(
          timezone,
          prompt
        );

      setSession({
        sessionId: generateId(),

        entryId: generateId(),

        version: null,

        draft,

        savedDraft:
          structuredClone(draft),

        saveStatus: "idle",

        error: null,
      });
    },
    [timezone]
  );

  /* -------------------------------------------------------
     Open an existing entry
  ------------------------------------------------------- */

  const openExisting = useCallback(
    (entry: JournalEntry) => {
      const draft =
        journalEntryToDraft(entry);

      setSession({
        sessionId: generateId(),

        entryId: entry.id,

        version: entry.version,

        draft,

        savedDraft:
          structuredClone(draft),

        saveStatus: "saved",

        error: null,
      });
    },
    []
  );

  /* -------------------------------------------------------
     Close editor
  ------------------------------------------------------- */

  const close = useCallback(() => {
    setSession(null);
  }, []);

  /* -------------------------------------------------------
     Update draft fields
  ------------------------------------------------------- */

  const updateDraft = useCallback(
    (
      changes: Partial<JournalEditorDraft>
    ) => {
      setSession((previous) => {
        if (!previous) {
          return previous;
        }

        const draft = {
          ...previous.draft,
          ...changes,
        };

        if (
          draft.status === "published" &&
          !draft.content.trim()
        ) {
          draft.status = "draft";
        }

        if (
          areJournalDraftsEqual(
            draft,
            previous.draft
          )
        ) {
          return previous;
        }

        return {
          ...previous,

          draft,

          saveStatus:
            previous.saveStatus === "conflict"
              ? "conflict"
              : previous.saveStatus === "saving"
                ? "saving"
                : "unsaved",

          error:
            previous.saveStatus === "conflict"
              ? previous.error
              : null,
        };
      });
    },
    []
  );

  /* -------------------------------------------------------
     Update individual field
  ------------------------------------------------------- */

  const updateField = useCallback(
    <K extends keyof JournalEditorDraft>(
      field: K,
      value: JournalEditorDraft[K]
    ) => {
      updateDraft({
        [field]: value,
      } as Partial<JournalEditorDraft>);
    },
    [updateDraft]
  );

  /* -------------------------------------------------------
     Add tag
  ------------------------------------------------------- */

  const addTag = useCallback(
    (value: string) => {
      if (!session) {
        return;
      }

      const tags = addJournalTag(
        session.draft.tags,
        value
      );

      updateField("tags", tags);
    },
    [session, updateField]
  );

  /* -------------------------------------------------------
     Remove tag
  ------------------------------------------------------- */

  const removeTag = useCallback(
    (value: string) => {
      if (!session) {
        return;
      }

      const tags = removeJournalTag(
        session.draft.tags,
        value
      );

      updateField("tags", tags);
    },
    [session, updateField]
  );

  /* -------------------------------------------------------
     Apply writing prompt
  ------------------------------------------------------- */

  const applyPrompt = useCallback(
    (prompt: JournalPrompt) => {
      updateDraft({
        promptId: prompt.id,

        promptText: prompt.text,

        category: prompt.category,
      });
    },
    [updateDraft]
  );

  /* -------------------------------------------------------
     Remove writing prompt
  ------------------------------------------------------- */

  const removePrompt = useCallback(() => {
    updateDraft({
      promptId: null,

      promptText: null,
    });
  }, [updateDraft]);

  /* -------------------------------------------------------
     Update save status
  ------------------------------------------------------- */

  const setSaveStatus = useCallback(
    (
      sessionId: string,
      saveStatus: JournalSaveStatus,
      error: string | null = null
    ) => {
      setSession((previous) => {
        if (
          !previous ||
          previous.sessionId !== sessionId
        ) {
          return previous;
        }

        return {
          ...previous,

          saveStatus,

          error,
        };
      });
    },
    []
  );

  /* -------------------------------------------------------
     Acknowledge successful save
  ------------------------------------------------------- */

  const acknowledgeSave = useCallback(
    (
      sessionId: string,
      entry: JournalEntry
    ) => {
      setSession((previous) => {
        if (
          !previous ||
          previous.sessionId !== sessionId ||
          previous.entryId !== entry.id
        ) {
          return previous;
        }

        const savedDraft =
          journalEntryToDraft(entry);

        const hasNewChanges =
          !areJournalDraftsEqual(
            previous.draft,
            savedDraft
          );

        return {
          ...previous,

          version: entry.version,

          savedDraft,

          saveStatus: hasNewChanges
            ? "unsaved"
            : "saved",

          error: null,
        };
      });
    },
    []
  );

  /* -------------------------------------------------------
     Derived editor state
  ------------------------------------------------------- */

  const isDirty = useMemo(() => {
    if (!session) {
      return false;
    }

    if (session.version === null) {
      return hasJournalDraftContent(
        session.draft
      );
    }

    return !areJournalDraftsEqual(
      session.draft,
      session.savedDraft
    );
  }, [session]);

  const wordCount = useMemo(() => {
    return session
      ? countJournalWords(
          session.draft.content
        )
      : 0;
  }, [session]);

  const canPublish = Boolean(
    session &&
    session.draft.content.trim().length > 0
  );

  return {
    session,

    isOpen: session !== null,

    isNew:
      session !== null &&
      session.version === null,

    isDirty,

    wordCount,

    canPublish,

    openNew,

    openExisting,

    close,

    updateDraft,

    updateField,

    addTag,

    removeTag,

    applyPrompt,

    removePrompt,

    setSaveStatus,

    acknowledgeSave,
  };
}