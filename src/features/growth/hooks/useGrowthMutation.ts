"use client";

import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import type {
  GrowthMutationRequest,
  GrowthOperationType,
} from "@/types/growth/operations";

import {
  executeGrowthMutation,
  type GrowthClientMutationResult,
} from "../client/mutationService";

import {
  getGrowthMutationFeedback,
  type GrowthMutationFeedback,
} from "../shared/mutationFeedback";

export type GrowthMutationOutcome<T> =
  | {
      status: "success";
      data: T;
    }
  | {
      status: "error";
      feedback: GrowthMutationFeedback;
    }
  | {
      status: "ignored";
    };

interface MutationSession {
  userId: string | null;
  generation: number;
  controller: AbortController;
  busy: boolean;
  pendingRequest: string | null;
}

interface MutationState {
  userId: string;
  generation: number;
  completedOperationId?: string;
  completedOperationType?: GrowthOperationType;
  operation: GrowthOperationType | null;
  feedback: GrowthMutationFeedback | null;
  hasPendingRetry: boolean;
}

type AnyGrowthRequest =
  GrowthMutationRequest<GrowthOperationType, unknown>;

export function useGrowthMutation(
  userId: string | null,
  onRefresh: () => void,
) {
  const sessionRef =
    useRef<MutationSession | null>(null);

  const [state, setState] =
    useState<MutationState | null>(null);

  const [accountIdentity, setAccountIdentity] = useState({
    userId,
    generation: 0,
  });

  if (accountIdentity.userId !== userId) {
    setAccountIdentity({
      userId,
      generation: accountIdentity.generation + 1,
    });
  }

  const generation = accountIdentity.generation;

  useLayoutEffect(() => {
    const session: MutationSession = {
      userId,
      generation,
      controller: new AbortController(),
      busy: false,
      pendingRequest: null,
    };

    sessionRef.current = session;

    return () => {
      session.controller.abort();

      if (sessionRef.current === session) {
        sessionRef.current = null;
      }
    };
  }, [userId, generation]);

  const submit = useCallback(
    async <
      Operation extends GrowthOperationType,
      Payload,
    >(
      request: GrowthMutationRequest<Operation, Payload>,
      retry = false,
    ): Promise<
      GrowthMutationOutcome<
        GrowthClientMutationResult<Operation>
      >
    > => {
      const session = sessionRef.current;

      if (
        !userId ||
        !session ||
        session.userId !== userId ||
        session.generation !== generation ||
        session.busy ||
        session.controller.signal.aborted
      ) {
        return { status: "ignored" };
      }

      const serialized = JSON.stringify(request);

      if (
        retry
          ? session.pendingRequest !== serialized
          : session.pendingRequest !== null
      ) {
        return { status: "ignored" };
      }

      const capturedRequest = JSON.parse(
        serialized,
      ) as GrowthMutationRequest<Operation, Payload>;

      session.busy = true;

      setState({
        userId,
        generation,
        operation: capturedRequest.operationType,
        feedback: null,
        hasPendingRetry: retry,
      });

      let data: GrowthClientMutationResult<Operation>;

      try {
        data = await executeGrowthMutation(
          userId,
          capturedRequest,
          {
            signal: session.controller.signal,
          },
        );
      } catch (error) {
        if (
          sessionRef.current !== session ||
          session.controller.signal.aborted
        ) {
          return { status: "ignored" };
        }

        const feedback =
          getGrowthMutationFeedback(error);

        session.pendingRequest =
          feedback.canRetryOriginal
            ? serialized
            : null;

        setState({
          userId,
          generation,
          operation: null,
          feedback,
          hasPendingRetry:
            session.pendingRequest !== null,
        });

        if (feedback.requiresRefresh) {
          onRefresh();
        }

        return {
          status: "error",
          feedback,
        };
      } finally {
        session.busy = false;
      }

      if (
        sessionRef.current !== session ||
        session.controller.signal.aborted
      ) {
        return { status: "ignored" };
      }

      session.pendingRequest = null;

      setState({
        userId,
        generation,
        completedOperationId:
          capturedRequest.operationId,
        completedOperationType:
          capturedRequest.operationType,
        operation: null,
        feedback: null,
        hasPendingRetry: false,
      });

      onRefresh();

      return {
        status: "success",
        data,
      };
    },
    [userId, generation, onRefresh],
  );

  const execute = useCallback(
    <
      Operation extends GrowthOperationType,
      Payload,
    >(
      request: GrowthMutationRequest<Operation, Payload>,
    ) => submit(request),
    [submit],
  );

  const retryOriginal = useCallback(async () => {
    const session = sessionRef.current;

    if (
      !session ||
      session.userId !== userId ||
      session.generation !== generation ||
      session.pendingRequest === null
    ) {
      return { status: "ignored" } as const;
    }

    const request = JSON.parse(
      session.pendingRequest,
    ) as AnyGrowthRequest;

    return submit(request, true);
  }, [userId, generation, submit]);

  const clearError = useCallback(() => {
    setState((previous) => {
      if (
        !previous ||
        previous.userId !== userId ||
        previous.generation !== generation ||
        previous.hasPendingRetry
      ) {
        return previous;
      }

      return {
        ...previous,
        feedback: null,
      };
    });
  }, [userId, generation]);

  const currentState =
    userId !== null &&
    state?.userId === userId &&
    state.generation === generation
      ? state
      : null;

  const hasUnresolvedOperation = useCallback(() => {
    const session = sessionRef.current;

    return (
      session !== null &&
      session.userId === userId &&
      session.generation === generation &&
      (session.busy || session.pendingRequest !== null)
    );
  }, [userId, generation]);

  return {
    execute,
    retryOriginal,
    hasUnresolvedOperation,
    clearError,

    isSaving:
      currentState?.operation != null,

    savingOperation:
      currentState?.operation ?? null,

    feedback:
      currentState?.feedback ?? null,

    mutationError:
      currentState?.feedback?.message ?? null,

    fieldErrors:
      currentState?.feedback?.fieldErrors ?? [],

    hasPendingRetry:
      currentState?.hasPendingRetry ?? false,

    completedOperationId:
      currentState?.completedOperationId ?? null,

    completedOperationType:
      currentState?.completedOperationType ?? null,
  };
}
