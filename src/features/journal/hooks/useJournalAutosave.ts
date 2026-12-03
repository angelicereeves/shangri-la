"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";

import {
  JOURNAL_LIMITS,
} from "@/config/journal";

import {
  JournalConflictError,
} from "@/services/journalService";

import {
  createJournalEntrySchema,
} from "@/lib/validation/journal";

import {
  areJournalDraftsEqual,
  hasJournalDraftContent,
  journalEntryToDraft,
} from "@/features/journal/utils/entries";

import type {
  JournalEditorSession,
} from "@/features/journal/hooks/useJournalEditor";

import type {
  JournalEntry,
  JournalEditorDraft,
  JournalSaveStatus,
} from "@/types/journal";

import type {
  EntityId,
} from "@/types/common";

/* =========================================================
   Hook options
========================================================= */

interface UseJournalAutosaveOptions {
  session: JournalEditorSession | null;

  isDirty: boolean;

  enabled?: boolean;

  delay?: number;

  create: (
    input: JournalEditorDraft,
    entryId?: EntityId
  ) => Promise<JournalEntry>;

  saveDraft: (
    entryId: EntityId,
    input: JournalEditorDraft,
    expectedVersion: number
  ) => Promise<JournalEntry>;

  acknowledgeSave: (
    sessionId: string,
    entry: JournalEntry
  ) => void;

  setSaveStatus: (
    sessionId: string,
    status: JournalSaveStatus,
    error?: string | null
  ) => void;
}

/* =========================================================
   Save result
========================================================= */

export interface JournalSaveResult {
  success: boolean;

  entry: JournalEntry | null;

  error: string | null;
}

/* =========================================================
   Error normalization
========================================================= */

function getSaveErrorMessage(
  error: unknown
): string {
  return error instanceof Error
    ? error.message
    : "Your journal entry could not be saved.";
}

/* =========================================================
   Autosave hook
========================================================= */

export function useJournalAutosave({
  session,
  isDirty,
  enabled = true,
  delay = JOURNAL_LIMITS.AUTOSAVE_DELAY_MS,
  create,
  saveDraft,
  acknowledgeSave,
  setSaveStatus,
}: UseJournalAutosaveOptions) {
  const sessionRef =
    useRef<JournalEditorSession | null>(
      session
    );

  const timerRef =
    useRef<ReturnType<typeof setTimeout> | null>(
      null
    );

  const activeSaveRef =
    useRef<Promise<JournalSaveResult> | null>(
      null
    );

  const mountedRef = useRef(true);

  /* -------------------------------------------------------
     Maintain current editor session
  ------------------------------------------------------- */

  useLayoutEffect(() => {
    sessionRef.current = session;
  }, [session]);

  /* -------------------------------------------------------
     Cancel scheduled save
  ------------------------------------------------------- */

  const cancelScheduledSave =
    useCallback(() => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);

        timerRef.current = null;
      }
    }, []);

  /* -------------------------------------------------------
     Lifecycle protection
  ------------------------------------------------------- */

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;

      cancelScheduledSave();
    };
  }, [cancelScheduledSave]);

  /* -------------------------------------------------------
     Execute a single save
  ------------------------------------------------------- */

  const executeSave = useCallback(
    async (
      currentSession: JournalEditorSession,
      override?: Partial<JournalEditorDraft>
    ): Promise<JournalSaveResult> => {
      const sessionId =
        currentSession.sessionId;

      const draft = structuredClone({
        ...currentSession.draft,
        ...override,
      });

      try {
        const validatedDraft =
          createJournalEntrySchema.parse(
            draft
          );

        if (
          currentSession.version === null &&
          !hasJournalDraftContent(
            validatedDraft
          )
        ) {
          return {
            success: true,

            entry: null,

            error: null,
          };
        }

        if (
          currentSession.version !== null &&
          areJournalDraftsEqual(
            validatedDraft,
            currentSession.savedDraft
          )
        ) {
          if (mountedRef.current) {
            setSaveStatus(
              sessionId,
              "saved"
            );
          }

          return {
            success: true,

            entry: null,

            error: null,
          };
        }

        if (mountedRef.current) {
          setSaveStatus(
            sessionId,
            "saving"
          );
        }

        const entry =
          currentSession.version === null
            ? await create(
                validatedDraft,
                currentSession.entryId
              )
            : await saveDraft(
                currentSession.entryId,
                validatedDraft,
                currentSession.version
              );

        const latestSession =
          sessionRef.current;

        if (
          latestSession &&
          latestSession.sessionId === sessionId
        ) {
          const savedDraft =
            journalEntryToDraft(entry);

          const latestDraft =
            latestSession.draft;

          sessionRef.current = {
            ...latestSession,

            version: entry.version,

            savedDraft,

            saveStatus:
              areJournalDraftsEqual(
                latestDraft,
                savedDraft
              )
                ? "saved"
                : "unsaved",

            error: null,
          };
        }

        if (mountedRef.current) {
          acknowledgeSave(
            sessionId,
            entry
          );
        }

        return {
          success: true,

          entry,

          error: null,
        };
      } catch (error) {
        const message =
          getSaveErrorMessage(error);

        const status: JournalSaveStatus =
          error instanceof JournalConflictError
            ? "conflict"
            : "error";

        if (
          sessionRef.current?.sessionId ===
          sessionId
        ) {
          sessionRef.current = {
            ...sessionRef.current,

            saveStatus: status,

            error: message,
          };
        }

        if (mountedRef.current) {
          setSaveStatus(
            sessionId,
            status,
            message
          );
        }

        return {
          success: false,

          entry: null,

          error: message,
        };
      }
    },
    [
      create,
      saveDraft,
      acknowledgeSave,
      setSaveStatus,
    ]
  );

  /* -------------------------------------------------------
     Save immediately
  ------------------------------------------------------- */

  const saveNow = useCallback(
    async (
      override?: Partial<JournalEditorDraft>
    ): Promise<JournalSaveResult> => {
      cancelScheduledSave();

      const requestedSessionId =
        sessionRef.current?.sessionId;

      if (!requestedSessionId) {
        return {
          success: false,

          entry: null,

          error: "No journal entry is open.",
        };
      }

      while (activeSaveRef.current) {
        const previousResult =
          await activeSaveRef.current;

        if (!previousResult.success) {
          return previousResult;
        }
      }

      const currentSession =
        sessionRef.current;

      if (
        !mountedRef.current ||
        !currentSession ||
        currentSession.sessionId !==
          requestedSessionId
      ) {
        return {
          success: false,

          entry: null,

          error:
            "The journal editor session has changed.",
        };
      }

      if (
        currentSession.saveStatus ===
        "conflict"
      ) {
        return {
          success: false,

          entry: null,

          error:
            currentSession.error ??
            "Resolve the save conflict before continuing.",
        };
      }

      const promise = executeSave(
        currentSession,
        override
      );

      activeSaveRef.current = promise;

      try {
        return await promise;
      } finally {
        if (
          activeSaveRef.current === promise
        ) {
          activeSaveRef.current = null;
        }
      }
    },
    [
      cancelScheduledSave,
      executeSave,
    ]
  );

  /* -------------------------------------------------------
     Schedule automatic save
  ------------------------------------------------------- */

  useEffect(() => {
    cancelScheduledSave();

    if (
      !enabled ||
      !session ||
      !isDirty ||
      session.saveStatus === "saving" ||
      session.saveStatus === "conflict" ||
      session.saveStatus === "error"
    ) {
      return;
    }

    timerRef.current = setTimeout(() => {
      timerRef.current = null;

      void saveNow();
    }, delay);

    return cancelScheduledSave;
  }, [
    enabled,
    session,
    isDirty,
    delay,
    saveNow,
    cancelScheduledSave,
  ]);

  /* -------------------------------------------------------
     Retry failed save
  ------------------------------------------------------- */

  const retry = useCallback(
    async (): Promise<JournalSaveResult> => {
      return saveNow();
    },
    [saveNow]
  );

  /* -------------------------------------------------------
     Flush pending changes before closing
  ------------------------------------------------------- */

  const flush = useCallback(
    async (): Promise<JournalSaveResult> => {
      cancelScheduledSave();

      const requestedSessionId =
        sessionRef.current?.sessionId;

      if (!requestedSessionId) {
        return {
          success: true,
          entry: null,
          error: null,
        };
      }

      let lastResult: JournalSaveResult = {
        success: true,
        entry: null,
        error: null,
      };

      while (true) {
        const currentSession =
          sessionRef.current;

        if (
          !currentSession ||
          currentSession.sessionId !==
            requestedSessionId
        ) {
          return {
            success: false,
            entry: null,
            error: "The editor session has changed.",
          };
        }

        const dirty =
          currentSession.version === null
            ? hasJournalDraftContent(
                currentSession.draft
              )
            : !areJournalDraftsEqual(
                currentSession.draft,
                currentSession.savedDraft
              );

        if (
          !dirty &&
          !activeSaveRef.current
        ) {
          return lastResult;
        }

        lastResult = await saveNow();

        if (!lastResult.success) {
          return lastResult;
        }
      }
    },
    [
      cancelScheduledSave,
      saveNow,
    ]
  );

  /* -------------------------------------------------------
     Protect browser navigation
  ------------------------------------------------------- */

  useEffect(() => {
    if (
      !isDirty &&
      session?.saveStatus !== "saving"
    ) {
      return;
    }

    function handleBeforeUnload(
      event: BeforeUnloadEvent
    ) {
      event.preventDefault();

      event.returnValue = "";
    }

    window.addEventListener(
      "beforeunload",
      handleBeforeUnload
    );

    return () => {
      window.removeEventListener(
        "beforeunload",
        handleBeforeUnload
      );
    };
  }, [
    isDirty,
    session?.saveStatus,
  ]);

  return {
    saveNow,

    retry,

    flush,

    cancelScheduledSave,

    isSaving:
      session?.saveStatus === "saving",

    hasConflict:
      session?.saveStatus === "conflict",

    hasError:
      session?.saveStatus === "error",
  };
}