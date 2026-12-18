"use client";

import { useEffect } from "react";

import { useConfirmation } from "@/components/shared/ConfirmationProvider";
import { useRegisterNavigationGuard } from "@/hooks/useNavigationGuard";

interface UnsavedDraftProtectionOptions {
  dirty: boolean;
  saving?: boolean;
  description?: string;
  isSubmissionLocked?: () => boolean;
  protectBrowserExit?: boolean;
}

export function useUnsavedDraftProtection({
  dirty,
  saving = false,
  description = "Your changes have not been saved.",
  isSubmissionLocked,
  protectBrowserExit = true,
}: UnsavedDraftProtectionOptions) {
  const confirm = useConfirmation();

  async function canLeave(): Promise<boolean> {
    if (saving || isSubmissionLocked?.()) {
      return false;
    }

    if (!dirty) {
      return true;
    }

    return confirm({
      title: "Discard unsaved changes?",
      description,
      confirmLabel: "Discard changes",
      cancelLabel: "Keep editing",
      tone: "danger",
    });
  }

  useRegisterNavigationGuard(
    dirty || saving,
    canLeave,
    () => !saving && !isSubmissionLocked?.(),
  );

  useEffect(() => {
    if (!protectBrowserExit || (!dirty && !saving)) {
      return;
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener(
      "beforeunload",
      handleBeforeUnload,
    );

    return () => {
      window.removeEventListener(
        "beforeunload",
        handleBeforeUnload,
      );
    };
  }, [dirty, saving, protectBrowserExit]);

  return { canLeave };
}
