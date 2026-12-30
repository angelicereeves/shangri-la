"use client";

import {
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  useToast,
} from "@/components/shared/ToastProvider";

import {
  useRegisterNavigationGuard,
} from "@/hooks/useNavigationGuard";

import type {
  RelationshipApiRequestInput,
} from "@/lib/validation/relationship/api";

import {
  executeRelationshipRequest,
} from "../client/relationshipService";

import {
  RelationshipClientError,
} from "../client/relationshipClientError";

export function useRelationshipAction(
  userId: string,
  onRefresh: () => void,
) {
  const { notify } = useToast();

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);

  const lock = useRef(false);
  const sessionRef = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    const session = new AbortController();
    sessionRef.current = session;

    return () => {
      session.abort();

      if (sessionRef.current === session) {
        sessionRef.current = null;
      }
    };
  }, [userId]);

  useRegisterNavigationGuard(
    busy,
    async () => !lock.current,
    () => !lock.current,
  );

  async function execute<
    Request extends RelationshipApiRequestInput,
  >(
    request: Request,
    successTitle: string,
    confirmation?: () => Promise<boolean>,
  ) {
    const session = sessionRef.current;

    if (
      lock.current ||
      uncertain ||
      !session ||
      session.signal.aborted
    ) {
      return null;
    }

    lock.current = true;
    setBusy(true);
    setError(null);

    try {
      if (confirmation && !(await confirmation())) {
        return null;
      }

      if (session.signal.aborted) return null;

      const result = await executeRelationshipRequest(
        request,
        {
          expectedUserId: userId,
          signal: session.signal,
        },
      );

      if (session.signal.aborted) return null;

      onRefresh();

      notify({
        title: successTitle,
        tone: "success",
      });

      return result;
    } catch (failure) {
      if (session.signal.aborted) return null;

      const message =
        failure instanceof RelationshipClientError
          ? failure.message
          : "Unable to complete the requested action.";

      const outcomeUncertain =
        !(failure instanceof RelationshipClientError) ||
        [
          "NETWORK_ERROR",
          "INVALID_RESPONSE",
          "REQUEST_ABORTED",
          "INTERNAL_ERROR",
          "TEMPORARILY_UNAVAILABLE",
        ].includes(failure.code);

      setError(message);

      if (outcomeUncertain) {
        setUncertain(true);
      }

      onRefresh();

      notify({
        title: outcomeUncertain
          ? "Action outcome uncertain"
          : "Unable to complete action",
        description: message,
        tone: "error",
      });

      return null;
    } finally {
      if (!session.signal.aborted) {
        lock.current = false;
        setBusy(false);
      }
    }
  }

  function acknowledgeUncertainOutcome() {
    if (lock.current) return;

    setUncertain(false);
    setError(null);
  }

  return {
    execute,
    busy,
    error,
    uncertain,
    acknowledgeUncertainOutcome,
    isLocked: () => lock.current,
    clearError: () => setError(null),
  };
}
