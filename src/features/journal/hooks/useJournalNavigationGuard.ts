"use client";

import { useConfirmation } from "@/components/shared/ConfirmationProvider";
import { useToast } from "@/components/shared/ToastProvider";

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
  const confirm = useConfirmation();
  const { notify } = useToast();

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

        const discard = await confirm({
          title: "Discard unsaved writing?",
          description:
            "Your latest journal changes could not be saved. Leaving this page will discard those changes.",
          confirmLabel: "Discard and leave",
          cancelLabel: "Keep writing",
          tone: "danger",
        });

        if (discard) {
          cancelScheduledSave();

          return true;
        }

        return false;
      } catch {
        notify({
          title: "Journal could not be saved",
          description:
            "You have remained in the editor to protect your writing.",
          tone: "error",
          dedupeKey: "journal-navigation-save-error",
        });

        return false;
      } finally {
        setBusy(false);
      }
    }
  );
}