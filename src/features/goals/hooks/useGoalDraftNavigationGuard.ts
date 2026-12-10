"use client";

import { useEffect } from "react";
import { useRegisterNavigationGuard } from "@/hooks/useNavigationGuard";

export function useGoalDraftNavigationGuard(dirty: boolean, saving: boolean) {
  const protectedDraft = dirty || saving;

  function canLeave() {
    return !saving && (!dirty || window.confirm("Discard your unsaved changes?"));
  }

  useRegisterNavigationGuard(protectedDraft, canLeave);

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
