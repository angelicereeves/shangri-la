"use client";

import { useEffect } from "react";
import { useConfirmation } from "@/components/shared/ConfirmationProvider";
import { useRegisterNavigationGuard } from "@/hooks/useNavigationGuard";

export function useGoalDraftNavigationGuard(dirty: boolean, saving: boolean) {
  const protectedDraft = dirty || saving;

  const confirm = useConfirmation();

  async function canLeave(): Promise<boolean> {
    if (saving) return false;
    if (!dirty) return true;

    return confirm({
      title: "Discard unsaved changes?",
      description: "Your changes have not been saved.",
      confirmLabel: "Discard changes",
      cancelLabel: "Keep editing",
      tone: "danger",
    });
  }

  useRegisterNavigationGuard(protectedDraft, canLeave, () => !saving);

  useEffect(() => {
    if (!protectedDraft) return;

    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [protectedDraft]);

  return canLeave;
}
