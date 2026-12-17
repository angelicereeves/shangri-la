"use client";

import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import type {
  ConfirmationDialogProps,
} from "@/components/shared/ConfirmationDialog";

export type ConfirmationRequest = Pick<
  ConfirmationDialogProps,
  | "title"
  | "description"
  | "confirmLabel"
  | "cancelLabel"
  | "tone"
  | "children"
>;

interface PendingConfirmation {
  resolve: (confirmed: boolean) => void;
}

export function useConfirmationDialog() {
  const [configuration, setConfiguration] =
    useState<ConfirmationRequest | null>(null);

  const pendingRef =
    useRef<PendingConfirmation | null>(null);

  const mountedRef = useRef(false);

  useLayoutEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;

      const pending = pendingRef.current;

      pendingRef.current = null;

      pending?.resolve(false);
    };
  }, []);

  const settle = useCallback(
    (confirmed: boolean) => {
      const pending = pendingRef.current;

      if (!pending) {
        return;
      }

      pendingRef.current = null;

      if (mountedRef.current) {
        setConfiguration(null);
      }

      pending.resolve(confirmed);
    },
    [],
  );

  const request = useCallback(
    (
      options: ConfirmationRequest,
    ): Promise<boolean> => {
      if (
        !mountedRef.current ||
        pendingRef.current !== null
      ) {
        return Promise.resolve(false);
      }

      return new Promise<boolean>((resolve) => {
        pendingRef.current = { resolve };

        setConfiguration({ ...options });
      });
    },
    [],
  );

  const confirm = useCallback(
    () => settle(true),
    [settle],
  );

  const cancel = useCallback(
    () => settle(false),
    [settle],
  );

  const hasPendingConfirmation = useCallback(
    () => pendingRef.current !== null,
    [],
  );

  return {
    request,
    confirm,
    cancel,
    configuration,
    isOpen: configuration !== null,
    hasPendingConfirmation,
  };
}
