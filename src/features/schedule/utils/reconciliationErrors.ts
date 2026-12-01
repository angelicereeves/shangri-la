import type {
  ScheduleReconciliationErrorCode,
} from "@/types/scheduleReconciliation";

/* =========================================================
   Reconciliation error
========================================================= */

export class ScheduleReconciliationError extends Error {
  readonly code: ScheduleReconciliationErrorCode;

  constructor(
    code: ScheduleReconciliationErrorCode,
    message: string
  ) {
    super(message);

    this.name = "ScheduleReconciliationError";

    this.code = code;
  }
}

/* =========================================================
   Error identification
========================================================= */

export function isScheduleReconciliationError(
  error: unknown
): error is ScheduleReconciliationError {
  return error instanceof ScheduleReconciliationError;
}