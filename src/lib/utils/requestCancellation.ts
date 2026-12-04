/* =========================================================
   Cooperative request cancellation

   Shared utilities for asynchronous operations that
   cannot directly cancel an in-flight database request.

   Callers can check for cancellation before starting
   additional requests and after asynchronous operations
   complete.
========================================================= */

/* =========================================================
   Cancellation error
========================================================= */

export class RequestCancelledError extends Error {
  constructor(
    message = "The request was cancelled."
  ) {
    super(message);

    this.name = "RequestCancelledError";
  }
}

/* =========================================================
   Cancellation options
========================================================= */

export interface RequestCancellationOptions {
  signal?: AbortSignal;
}

/* =========================================================
   Check cancellation state
========================================================= */

export function isRequestCancelled(
  signal?: AbortSignal
): boolean {
  return signal?.aborted === true;
}

/* =========================================================
   Enforce cancellation
========================================================= */

export function throwIfRequestCancelled(
  signal?: AbortSignal
): void {
  if (isRequestCancelled(signal)) {
    throw new RequestCancelledError();
  }
}

/* =========================================================
   Identify cancellation errors
========================================================= */

export function isRequestCancellationError(
  error: unknown
): boolean {
  return (
    error instanceof RequestCancelledError ||
    (
      error instanceof Error &&
      error.name === "AbortError"
    )
  );
}