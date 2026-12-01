import type {
  DateKey,
  EntityId,
  ISODateTime,
} from "./common";

import type {
  DailyActivityRecord,
  DailyScheduleRecord,
  ResolvedDailySchedule,
  ResolvedScheduleActivity,
  ScheduleEditScope,
} from "./schedule";

/* =========================================================
   Reconciliation change types
========================================================= */

export const SCHEDULE_RECONCILIATION_CHANGE_TYPES = [
  "unchanged",
  "updated",
  "added",
  "removed",
  "preserved",
  "restored",
] as const;

export type ScheduleReconciliationChangeType =
  (typeof SCHEDULE_RECONCILIATION_CHANGE_TYPES)[number];

/* =========================================================
   Daily record lifecycle
========================================================= */

export type DailyRecordLifecycle =
  | "unrecorded"
  | "recorded"
  | "with-progress"
  | "finalized";

/* =========================================================
   Removed activity history
========================================================= */

export interface RemovedDailyActivityRecord {
  record: DailyActivityRecord;

  removedAt: ISODateTime;

  reason?: string;
}

/* =========================================================
   Reconciliation metadata
========================================================= */

export interface ScheduleReconciliationMetadata {
  revision: number;

  lastReconciledAt: ISODateTime;

  lastEditScope: ScheduleEditScope;

  reason?: string;
}

/* =========================================================
   Individual reconciliation change
========================================================= */

export interface ScheduleReconciliationChange {
  type: ScheduleReconciliationChangeType;

  occurrenceId: EntityId;

  previous?: DailyActivityRecord;

  next?: ResolvedScheduleActivity;

  preservesProgress: boolean;

  requiresConfirmation: boolean;
}

/* =========================================================
   Reconciliation statistics
========================================================= */

export interface ScheduleReconciliationStatistics {
  unchanged: number;

  updated: number;

  added: number;

  removed: number;

  preserved: number;

  restored: number;

  preservedProgress: number;

  confirmationRequired: number;
}

/* =========================================================
   Reconciliation warnings
========================================================= */

export const SCHEDULE_RECONCILIATION_WARNING_CODES = [
  "in-progress-removal",
  "recorded-progress-removal",
  "template-replacement",
  "schedule-cleared",
  "activity-limit",
  "history-limit",
  "document-size-limit",
] as const;

export type ScheduleReconciliationWarningCode =
  (typeof SCHEDULE_RECONCILIATION_WARNING_CODES)[number];

export interface ScheduleReconciliationWarning {
  code: ScheduleReconciliationWarningCode;

  message: string;

  occurrenceId?: EntityId;

  requiresConfirmation: boolean;
}

/* =========================================================
   Reconciliation errors
========================================================= */

export const SCHEDULE_RECONCILIATION_ERROR_CODES = [
  "date-mismatch",
  "timezone-mismatch",
  "finalized-record",
  "historical-record",
  "duplicate-occurrence",
  "activity-limit-exceeded",
  "history-limit-exceeded",
  "document-size-exceeded",
  "confirmation-required",
  "record-conflict",
  "invalid-schedule",
] as const;

export type ScheduleReconciliationErrorCode =
  (typeof SCHEDULE_RECONCILIATION_ERROR_CODES)[number];

/* =========================================================
   Reconciliation options
========================================================= */

export interface ScheduleReconciliationOptions {
  scope: ScheduleEditScope;

  reason?: string;

  confirmedRemovalIds?: readonly EntityId[];

  now?: ISODateTime;
}

/* =========================================================
   Reconciliation input
========================================================= */

export interface ScheduleReconciliationInput {
  record: DailyScheduleRecord;

  schedule: ResolvedDailySchedule;

  options: ScheduleReconciliationOptions;
}

/* =========================================================
   Reconciliation preview
========================================================= */

export interface ScheduleReconciliationPreview {
  dateKey: DateKey;

  lifecycle: DailyRecordLifecycle;

  expectedRecordUpdatedAt: ISODateTime;

  expectedRevision: number;

  changes: ScheduleReconciliationChange[];

  statistics: ScheduleReconciliationStatistics;

  warnings: ScheduleReconciliationWarning[];

  requiredConfirmationIds: EntityId[];

  canApply: boolean;

  hasChanges: boolean;
}

/* =========================================================
   Reconciliation result
========================================================= */

export interface ScheduleReconciliationResult {
  record: DailyScheduleRecord;

  preview: ScheduleReconciliationPreview;

  changed: boolean;
}

/* =========================================================
   Reconciliation service input
========================================================= */

export interface ReconcileDailyRecordInput {
  schedule: ResolvedDailySchedule;

  expectedRecordUpdatedAt: ISODateTime;

  expectedRevision: number;

  options: ScheduleReconciliationOptions;
}