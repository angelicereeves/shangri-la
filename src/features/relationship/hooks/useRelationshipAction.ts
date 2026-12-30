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

  const [uncertainRequest, setUncertainRequest] =
    useState<RelationshipApiRequestInput | null>(null);

  const [identity, setIdentity] = useState(() => ({
    userId,
  }));

  if (identity.userId !== userId) {
    setIdentity({ userId });
    setBusy(false);
    setError(null);
    setUncertain(false);
    setUncertainRequest(null);
  }

  const lock = useRef(false);
  const uncertainRef = useRef(false);

  const activeIdentity = useRef<
    typeof identity | null
  >(null);
  const sessionRef = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    const session = new AbortController();
    sessionRef.current = session;
    activeIdentity.current = identity;
    lock.current = false;
    uncertainRef.current = false;

    return () => {
      session.abort();

      if (sessionRef.current === session) {
        sessionRef.current = null;
        activeIdentity.current = null;
        lock.current = false;
        uncertainRef.current = false;
      }
    };
  }, [identity]);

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
    validateBeforeDispatch?: () => boolean,
  ) {
    const session = sessionRef.current;

    if (
      activeIdentity.current !== identity ||
      lock.current ||
      uncertainRef.current ||
      !session ||
      session.signal.aborted
    ) {
      return null;
    }

    lock.current = true;
    setBusy(true);
    setError(null);

    let dispatched = false;

    try {
      if (confirmation && !(await confirmation())) {
        return null;
      }

      if (session.signal.aborted) return null;

      if (
        validateBeforeDispatch &&
        !validateBeforeDispatch()
      ) {
        const message =
          "The resource or its permissions have changed. Review the latest information before trying again.";

        setError(message);

        notify({
          title: "Action no longer available",
          description: message,
          tone: "error",
        });

        return null;
      }

      dispatched = true;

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
        dispatched &&
        (
          !(failure instanceof RelationshipClientError) ||
          [
          "NETWORK_ERROR",
          "INVALID_RESPONSE",
          "REQUEST_ABORTED",
          "INTERNAL_ERROR",
          "TEMPORARILY_UNAVAILABLE",
          ].includes(failure.code)
        );

      setError(message);

      if (outcomeUncertain) {
        uncertainRef.current = true;
        setUncertainRequest(request);
        setUncertain(true);
      }

      if (dispatched) {
        onRefresh();
      }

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
    if (
      activeIdentity.current !== identity ||
      lock.current
    ) return;

    uncertainRef.current = false;
    setUncertain(false);
    setUncertainRequest(null);
    setError(null);
  }

  return {
    execute,
    busy,
    error,
    uncertain,
    uncertainRequest,
    acknowledgeUncertainOutcome,
    isLocked: () => lock.current,
    clearError: () => {
      if (activeIdentity.current === identity) {
        setError(null);
      }
    },
  };
}
