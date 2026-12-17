"use client";

import { useLayoutEffect } from "react";

import {
  useRegisterNavigationGuard,
} from "@/hooks/useNavigationGuard";

export interface GrowthNavigationProtectionOptions {
  dirty: boolean;
  saving: boolean;
  hasPendingRetry: boolean;
  hasUnresolvedOperation: () => boolean;
}

export function canLeaveGrowthWorkspace(
  dirty: boolean,
  unresolved: boolean,
  confirmDiscard: () => boolean,
): boolean {
  if (unresolved) {
    return false;
  }

  if (!dirty) {
    return true;
  }

  return confirmDiscard();
}

export function useGrowthNavigationProtection({
  dirty,
  saving,
  hasPendingRetry,
  hasUnresolvedOperation,
}: GrowthNavigationProtectionOptions) {
  const protectedDraft =
    dirty || saving || hasPendingRetry;

  function canLeave() {
    return canLeaveGrowthWorkspace(
      dirty,
      saving ||
        hasPendingRetry ||
        hasUnresolvedOperation(),
      () =>
        window.confirm(
          "Discard your unsaved Growth changes?",
        ),
    );
  }

  // Register throughout the workspace lifetime so an
  // operation started before the next render is protected.
  useRegisterNavigationGuard(true, canLeave);

  useLayoutEffect(() => {
    function beforeUnload(event: BeforeUnloadEvent) {
      if (
        !protectedDraft &&
        !hasUnresolvedOperation()
      ) {
        return;
      }

      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener(
      "beforeunload",
      beforeUnload,
    );

    return () => {
      window.removeEventListener(
        "beforeunload",
        beforeUnload,
      );
    };
  }, [
    protectedDraft,
    hasUnresolvedOperation,
  ]);

  return canLeave;
}
