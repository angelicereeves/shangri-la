"use client";

import {
  useEffect,
  useRef,
} from "react";

export interface OperationCompletionOptions {
  operationId: string | null;
  completedOperationId: string | null;
  onComplete: () => void;
}

/**
 * Acknowledge only the exact operation submitted by
 * the current editor.
 *
 * Successful retries use the same operation ID.
 * Failed, unrelated, and unresolved operations do
 * not trigger completion.
 */
export function useOperationCompletion({
  operationId,
  completedOperationId,
  onComplete,
}: OperationCompletionOptions): boolean {
  const acknowledgedOperationId =
    useRef<string | null>(null);

  const completed =
    operationId !== null &&
    operationId === completedOperationId;

  useEffect(() => {
    if (
      !completed ||
      operationId === null ||
      acknowledgedOperationId.current === operationId
    ) {
      return;
    }

    acknowledgedOperationId.current = operationId;

    onComplete();
  }, [
    completed,
    operationId,
    onComplete,
  ]);

  return completed;
}
