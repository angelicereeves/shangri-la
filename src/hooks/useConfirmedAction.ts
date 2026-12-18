"use client";

import {
  useLayoutEffect,
  useRef,
} from "react";

import {
  useConfirmationDialog,
  type ConfirmationRequest,
} from "./useConfirmationDialog";

export function useConfirmedAction(
  allowed: boolean,
  hasUnresolvedOperation: () => boolean,
  identity: string,
) {
  const confirmation = useConfirmationDialog();

  const latest = useRef<{
    allowed: boolean;
    identity: string;
    hasUnresolvedOperation: () => boolean;
  } | null>(null);

  useLayoutEffect(() => {
    latest.current = {
      allowed,
      identity,
      hasUnresolvedOperation,
    };

    return () => {
      latest.current = null;
    };
  }, [
    allowed,
    identity,
    hasUnresolvedOperation,
  ]);

  async function confirmAction(
    request: ConfirmationRequest,
  ): Promise<boolean> {
    const initial = latest.current;

    if (
      !initial ||
      !initial.allowed ||
      initial.hasUnresolvedOperation() ||
      confirmation.hasPendingConfirmation()
    ) {
      return false;
    }

    const confirmed =
      await confirmation.request(request);

    if (!confirmed) {
      return false;
    }

    const current = latest.current;

    return (
      current !== null &&
      current.allowed &&
      current.identity === initial.identity &&
      !current.hasUnresolvedOperation()
    );
  }

  return {
    confirmation,
    confirmAction,
  };
}
