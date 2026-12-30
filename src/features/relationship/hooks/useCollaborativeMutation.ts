"use client";

import {
  useRelationshipAction,
} from "./useRelationshipAction";

import {
  useRegisterNavigationGuard,
} from "@/hooks/useNavigationGuard";

import {
  useConfirmation,
} from "@/components/shared/ConfirmationProvider";

import type {
  CollaborativeRequest,
} from "../client/collaboration/collaborativeRequest";

export function useCollaborativeMutation(
  userId: string,
  onRefresh: () => void,
) {
  const action = useRelationshipAction(
    userId,
    onRefresh,
  );

  const confirm = useConfirmation();

  useRegisterNavigationGuard(
    action.uncertain,
    async () => {
      if (action.isLocked()) return false;

      return confirm({
        title: "Leave with an unresolved action?",
        description:
          "Your previous action may have been completed. Leaving does not cancel it. Review the affected resource before attempting the same change again.",
        confirmLabel: "Leave anyway",
        cancelLabel: "Stay and review",
        tone: "danger",
      });
    },
    () => !action.isLocked(),
  );

  async function execute(
    request: CollaborativeRequest,
    successTitle: string,
    confirmation?: () => Promise<boolean>,
    validateBeforeDispatch?: () => boolean,
  ) {
    return action.execute(
      request,
      successTitle,
      confirmation,
      validateBeforeDispatch,
    );
  }

  const uncertainRequest =
    action.uncertainRequest?.operation ===
    "collaboration.execute"
      ? action.uncertainRequest
      : null;

  return {
    execute,
    uncertainRequest,
    busy: action.busy,
    error: action.error,
    uncertain: action.uncertain,
    isLocked: action.isLocked,
    clearError: action.clearError,
    acknowledgeUncertainOutcome:
      action.acknowledgeUncertainOutcome,
  };
}

export type CollaborativeMutationController =
  ReturnType<typeof useCollaborativeMutation>;
