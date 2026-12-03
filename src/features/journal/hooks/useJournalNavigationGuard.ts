"use client";

import {
  useRegisterNavigationGuard,
} from "@/hooks/useNavigationGuard";

import type {
  JournalSaveResult,
} from "@/features/journal/hooks/useJournalAutosave";

/* =========================================================
   Hook options
========================================================= */

interface UseJournalNavigationGuardOptions {
  isOpen: boolean;

  isDirty: boolean;

  isSaving: boolean;

  isBusy: boolean;

  flush: () => Promise<JournalSaveResult>;

  cancelScheduledSave: () => void;

  setBusy: (busy: boolean) => void;
}

/* =========================================================
   Journal navigation protection
========================================================= */

export function useJournalNavigationGuard({
  isOpen,
  isDirty,
  isSaving,
  isBusy,
  flush,
  cancelScheduledSave,
  setBusy,
}: UseJournalNavigationGuardOptions) {
  useRegisterNavigationGuard(
    isOpen,

    async () => {
      // Do not interrupt another editor operation.

      if (isBusy) {
        return false;
      }

      // Nothing needs to be saved.

      if (!isDirty && !isSaving) {
        return true;
      }

      setBusy(true);

      cancelScheduledSave();

      try {
        const result = await flush();

        if (result.success) {
          return true;
        }

        const discard = window.confirm(
          "Your latest journal changes could not be saved.\n\n" +
            "Select OK to leave this page and discard " +
            "your unsaved changes.\n\n" +
            "Select Cancel to continue editing."
        );

        if (discard) {
          cancelScheduledSave();

          return true;
        }

        return false;
      } catch {
        window.alert(
          "Your journal could not be saved. " +
            "You have remained in the editor " +
            "to protect your writing."
        );

        return false;
      } finally {
        setBusy(false);
      }
    }
  );
}