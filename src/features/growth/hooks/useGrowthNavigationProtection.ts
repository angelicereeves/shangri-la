"use client";

import {
  useLayoutEffect,
  useRef,
} from "react";

import {
  useConfirmationDialog,
} from "@/hooks/useConfirmationDialog";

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

  const confirmation = useConfirmationDialog();

  const latest = useRef<
    GrowthNavigationProtectionOptions | null
  >(null);

  useLayoutEffect(() => {
    latest.current = {
      dirty,
      saving,
      hasPendingRetry,
      hasUnresolvedOperation,
    };

    return () => {
      latest.current = null;
    };
  }, [
    dirty,
    saving,
    hasPendingRetry,
    hasUnresolvedOperation,
  ]);

  function isBlocked(
    state: GrowthNavigationProtectionOptions,
  ): boolean {
    return (
      state.saving ||
      state.hasPendingRetry ||
      state.hasUnresolvedOperation()
    );
  }

  async function canLeave(): Promise<boolean> {
    const initial = latest.current;

    if (
      !initial ||
      isBlocked(initial) ||
      confirmation.hasPendingConfirmation()
    ) {
      return false;
    }

    if (!initial.dirty) {
      return true;
    }

    const approved = await confirmation.request({
      title: "Discard unsaved changes?",
      description:
        "Your unsaved changes will be lost. You can continue editing instead.",
      confirmLabel: "Discard changes",
      cancelLabel: "Keep editing",
      tone: "warning",
    });

    if (!approved) {
      return false;
    }

    const current = latest.current;

    return (
      current !== null &&
      !isBlocked(current)
    );
  }

  // Register throughout the workspace lifetime so an
  // operation started before the next render is protected.
  useRegisterNavigationGuard(
    true,
    canLeave,
    () => {
      const current = latest.current;

      return (
        current !== null &&
        !isBlocked(current) &&
        !confirmation.hasPendingConfirmation()
      );
    },
  );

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

  return {
    canLeave,
    confirmation,
  };
}
