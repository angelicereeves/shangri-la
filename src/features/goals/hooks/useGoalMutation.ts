"use client";

import { useToast } from "@/components/shared/ToastProvider";

import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  GoalConflictError,
  GoalNotFoundError,
  GoalOperationError,
} from "@/services/goalService";

import {
  GoalOrganizationNotFoundError,
} from "@/services/goalOrganizationService";

import {
  GoalPersonalWritingNotFoundError,
} from "@/services/goalPersonalWritingService";

/* =========================================================
   Types
========================================================= */

interface MutationState {
  scopeKey: string;
  operation: string | null;
  error: string | null;
}

interface MutationSession {
  scopeKey: string | null;
  busy: boolean;
}

export type GoalMutationResult<T> =
  | {
      status: "success";
      data: T;
    }
  | {
      status: "error";
      message: string;
    }
  | {
      status: "ignored";
    };

/* =========================================================
   Error messages
========================================================= */

export function getGoalMutationErrorMessage(
  error: unknown,
): string {
  if (error instanceof GoalConflictError) {
    return "This item has changed. Review the refreshed data before trying again.";
  }

  if (error instanceof GoalOrganizationNotFoundError) {
    return "This organization item is no longer available.";
  }

  if (error instanceof GoalPersonalWritingNotFoundError) {
    return "This personal writing entry is no longer available.";
  }

  if (error instanceof GoalNotFoundError) {
    return "This goal is no longer available.";
  }

  if (error instanceof GoalOperationError) {
    return `Unable to complete this operation: ${
      error.errorCode.replace(/_/g, " ")
    }.`;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong. Please try again.";
}

/* =========================================================
   Shared mutation controller
========================================================= */

export function useGoalMutation(
  scopeKey: string | null,
  onRefresh: () => void,
) {
  const { notify } = useToast();
  const [state, setState] =
    useState<MutationState | null>(null);

  const sessionRef =
    useRef<MutationSession | null>(null);

  useLayoutEffect(() => {
    const session: MutationSession = {
      scopeKey,
      busy: false,
    };

    sessionRef.current = session;

    return () => {
      if (sessionRef.current === session) {
        sessionRef.current = null;
      }
    };
  }, [scopeKey]);

  const execute = useCallback(
    async <T,>(
      operation: string,
      mutation: () => Promise<T>,
    ): Promise<GoalMutationResult<T>> => {
      const session = sessionRef.current;

      if (
        !scopeKey ||
        !session ||
        session.scopeKey !== scopeKey ||
        session.busy
      ) {
        return { status: "ignored" };
      }

      session.busy = true;

      setState({
        scopeKey,
        operation,
        error: null,
      });

      try {
        const data = await mutation();

        if (sessionRef.current !== session) {
          return { status: "ignored" };
        }

        onRefresh();

        setState({
          scopeKey,
          operation: null,
          error: null,
        });

        const successTitles: Record<string, string> = {
          "create-goal": "Goal created",
          "edit-goal": "Goal updated",
          "edit-goal-measurement": "Measurement updated",
          "goal-lifecycle": "Goal status updated",
          "goal-archive": "Goal archived",
          "goal-restore": "Goal restored",
          "create-milestone": "Milestone created",
          "mutate-milestone": "Milestone updated",
          "change-milestone-weighting": "Milestone weighting updated",
          "create-action": "Action created",
          "mutate-action": "Action updated",
          "record-progress": "Progress recorded",
          "progress-correct": "Progress corrected",
          "progress-void": "Progress voided",
          "progress-restore": "Progress restored",
        };

        if (!operation.startsWith("reorder-")) {
          notify({
            title: successTitles[operation] ?? "Changes saved",
            tone: "success",
          });
        }

        return {
          status: "success",
          data,
        };
      } catch (error) {
        if (sessionRef.current !== session) {
          return { status: "ignored" };
        }

        const message =
          getGoalMutationErrorMessage(error);

        setState({
          scopeKey,
          operation: null,
          error: message,
        });

        if (
          error instanceof GoalConflictError ||
          error instanceof GoalNotFoundError ||
          error instanceof GoalOrganizationNotFoundError ||
          error instanceof GoalPersonalWritingNotFoundError
        ) {
          onRefresh();
        }

        return {
          status: "error",
          message,
        };
      } finally {
        session.busy = false;
      }
    },
    [scopeKey, onRefresh, notify],
  );

  const currentState =
    scopeKey !== null &&
    state?.scopeKey === scopeKey
      ? state
      : null;

  const clearError = useCallback(() => {
    setState((previous) => {
      if (
        !previous ||
        previous.scopeKey !== scopeKey
      ) {
        return previous;
      }

      return {
        ...previous,
        error: null,
      };
    });
  }, [scopeKey]);

  return {
    execute,

    isSaving:
      currentState?.operation != null,

    savingOperation:
      currentState?.operation ?? null,

    mutationError:
      currentState?.error ?? null,

    clearError,
  };
}
