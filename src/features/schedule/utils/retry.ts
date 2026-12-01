import {
  SCHEDULE_SYNC_CONFIG,
} from "@/config/scheduleState";

import {
  normalizeScheduleError,
  isRetryableScheduleError,
} from "@/features/schedule/utils/scheduleState";

/* =========================================================
   Retry options
========================================================= */

export interface ScheduleRetryOptions {
  maximumRetries?: number;

  initialDelayMs?: number;

  maximumDelayMs?: number;

  shouldContinue?: () => boolean;

  onRetry?: (
    error: unknown,
    retryNumber: number,
    delayMs: number
  ) => void;
}

/* =========================================================
   Cancelled request error
========================================================= */

export class ScheduleRequestCancelledError
  extends Error {
  readonly code = "request-cancelled";

  constructor() {
    super(
      "The schedule request is no longer active."
    );

    this.name =
      "ScheduleRequestCancelledError";
  }
}

/* =========================================================
   Delay utility
========================================================= */

export function waitForRetry(
  delayMs: number
): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, delayMs);
  });
}

/* =========================================================
   Calculate exponential retry delay
========================================================= */

export function getScheduleRetryDelay(
  retryNumber: number,
  initialDelayMs: number,
  maximumDelayMs: number
): number {
  const exponentialDelay =
    initialDelayMs *
    Math.pow(
      2,
      Math.max(0, retryNumber - 1)
    );

  const jitter =
    0.8 + Math.random() * 0.4;

  return Math.min(
    maximumDelayMs,
    Math.round(
      exponentialDelay * jitter
    )
  );
}

/* =========================================================
   Request lifecycle validation
========================================================= */

function assertRequestActive(
  shouldContinue?: () => boolean
): void {
  if (
    shouldContinue &&
    !shouldContinue()
  ) {
    throw new ScheduleRequestCancelledError();
  }
}

/* =========================================================
   Retry schedule reads
========================================================= */

export async function retryScheduleRead<T>(
  operation: () => Promise<T>,
  options: ScheduleRetryOptions = {}
): Promise<T> {
  const {
    maximumRetries =
      SCHEDULE_SYNC_CONFIG.maximumReadRetries,

    initialDelayMs =
      SCHEDULE_SYNC_CONFIG.initialRetryDelayMs,

    maximumDelayMs =
      SCHEDULE_SYNC_CONFIG.maximumRetryDelayMs,

    shouldContinue,

    onRetry,
  } = options;

  let retryNumber = 0;

  while (true) {
    assertRequestActive(shouldContinue);

    try {
      const result = await operation();

      assertRequestActive(shouldContinue);

      return result;
    } catch (error) {
      assertRequestActive(shouldContinue);

      const normalizedError =
        normalizeScheduleError(error);

      const canRetry =
        retryNumber < maximumRetries &&
        isRetryableScheduleError(
          normalizedError
        );

      if (!canRetry) {
        throw error;
      }

      if (
        typeof navigator !== "undefined" &&
        !navigator.onLine
      ) {
        throw error;
      }

      retryNumber += 1;

      const delayMs =
        getScheduleRetryDelay(
          retryNumber,
          initialDelayMs,
          maximumDelayMs
        );

      onRetry?.(
        error,
        retryNumber,
        delayMs
      );

      await waitForRetry(delayMs);

      assertRequestActive(shouldContinue);
    }
  }
}