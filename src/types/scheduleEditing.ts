import type {
  UserId,
  DateKey,
  EntityId,
  ISODateTime,
} from "./common";

import type {
  ScheduleActivity,
  ScheduleTemplate,
  ScheduleAssignment,
  ScheduleOverride,
  DailyScheduleRecord,
  ResolvedDailySchedule,
  ResolvedScheduleActivity,
  CreateScheduleActivityInput,
  UpdateScheduleActivityInput,
} from "./schedule";

import type {
  DailyRecordLifecycle,
  ScheduleReconciliationPreview,
  ScheduleReconciliationWarning,
} from "./scheduleReconciliation";

import type {
  ScheduleRevisionSnapshot,
} from "./scheduleRevision";

/* =========================================================
   Date-specific editing scope

   Recurring and direct template editing will receive
   separate request models in later phases.
========================================================= */

export type DateSpecificScheduleEditScope =
  "this-day";

/* =========================================================
   Schedule editing operation identifiers
========================================================= */

export const SCHEDULE_EDIT_OPERATION_IDS = [
  "add-activity",
  "update-activity",
  "remove-activity",
  "restore-activity",
  "replace-template",
  "custom-schedule",
  "clear-schedule",
  "restore-schedule",
] as const;

export type ScheduleEditOperationId =
  (typeof SCHEDULE_EDIT_OPERATION_IDS)[number];

/* =========================================================
   Add an activity
========================================================= */

export interface AddScheduleActivityOperation {
  type: "add-activity";

  activity: CreateScheduleActivityInput;
}

/* =========================================================
   Update an activity

   Occurrence identifiers distinguish resolved activities
   from their underlying template activity identifiers.
========================================================= */

export interface UpdateScheduleActivityOperation {
  type: "update-activity";

  occurrenceId: EntityId;

  changes: UpdateScheduleActivityInput;
}

/* =========================================================
   Remove an activity
========================================================= */

export interface RemoveScheduleActivityOperation {
  type: "remove-activity";

  occurrenceId: EntityId;
}

/* =========================================================
   Restore an overridden activity
========================================================= */

export interface RestoreScheduleActivityOperation {
  type: "restore-activity";

  activityId: EntityId;
}

/* =========================================================
   Replace the selected day's template
========================================================= */

export interface ReplaceScheduleTemplateOperation {
  type: "replace-template";

  templateId: EntityId;
}

/* =========================================================
   Replace the selected day's schedule
========================================================= */

export interface CustomScheduleOperation {
  type: "custom-schedule";

  activities: ScheduleActivity[];
}

/* =========================================================
   Clear the selected day's schedule
========================================================= */

export interface ClearScheduleOperation {
  type: "clear-schedule";
}

/* =========================================================
   Restore the underlying recurring schedule
========================================================= */

export interface RestoreScheduleOperation {
  type: "restore-schedule";
}

/* =========================================================
   Schedule editing operation union
========================================================= */

export type ScheduleEditOperation =
  | AddScheduleActivityOperation
  | UpdateScheduleActivityOperation
  | RemoveScheduleActivityOperation
  | RestoreScheduleActivityOperation
  | ReplaceScheduleTemplateOperation
  | CustomScheduleOperation
  | ClearScheduleOperation
  | RestoreScheduleOperation;

/* =========================================================
   Date-specific editing request
========================================================= */

export interface DateSpecificScheduleEditRequest {
  dateKey: DateKey;

  timezone: string;

  scope: DateSpecificScheduleEditScope;

  operation: ScheduleEditOperation;

  reason?: string;
}

/* =========================================================
   Daily record version snapshot

   Firestore timestamps retain their original precision
   for conflict detection.

   Reconciliation revision is separate from the global
   structural schedule revision.
========================================================= */

export type DailyRecordVersionSnapshot =
  | {
      exists: false;
    }
  | {
      exists: true;

      updatedAt: ISODateTime;

      updatedAtSeconds: number;

      updatedAtNanoseconds: number;

      reconciliationRevision: number;
    };

/* =========================================================
   Consistent schedule editing context

   This context will be retrieved directly from Firestore,
   rather than from the application's schedule cache.
========================================================= */

export interface ScheduleEditingContext {
  userId: UserId;

  dateKey: DateKey;

  timezone: string;

  revision: ScheduleRevisionSnapshot;

  recordVersion: DailyRecordVersionSnapshot;

  templates: ScheduleTemplate[];

  assignments: ScheduleAssignment[];

  override: ScheduleOverride | null;

  record: DailyScheduleRecord | null;

  currentSchedule: ResolvedDailySchedule;

  retrievedAt: ISODateTime;
}

/* =========================================================
   Proposed override action
========================================================= */

export type ProposedScheduleOverrideAction =
  | {
      type: "save";

      override: ScheduleOverride;
    }
  | {
      type: "delete";
    }
  | {
      type: "none";
    };

/* =========================================================
   Proposed schedule change

   Constructing a proposal must not write anything
   to Firestore.
========================================================= */

export interface ProposedScheduleEdit {
  request: DateSpecificScheduleEditRequest;

  overrideAction: ProposedScheduleOverrideAction;

  schedule: ResolvedDailySchedule;

  hasStructuralChanges: boolean;
}

/* =========================================================
   Schedule editing change types
========================================================= */

export const SCHEDULE_EDIT_CHANGE_TYPES = [
  "unchanged",
  "updated",
  "added",
  "removed",
  "restored",
] as const;

export type ScheduleEditChangeType =
  (typeof SCHEDULE_EDIT_CHANGE_TYPES)[number];

/* =========================================================
   Individual structural activity change
========================================================= */

export interface ScheduleEditChange {
  type: ScheduleEditChangeType;

  occurrenceId: EntityId;

  previous?: ResolvedScheduleActivity;

  next?: ResolvedScheduleActivity;
}

/* =========================================================
   Structural editing statistics
========================================================= */

export interface ScheduleEditStatistics {
  unchanged: number;

  updated: number;

  added: number;

  removed: number;

  restored: number;

  previousActivityCount: number;

  proposedActivityCount: number;

  previousPlannedMinutes: number;

  proposedPlannedMinutes: number;
}

/* =========================================================
   Editing preview version

   Both structural schedule changes and daily record
   changes must be checked before applying an edit.
========================================================= */

export interface ScheduleEditPreviewVersion {
  schedule: ScheduleRevisionSnapshot;

  record: DailyRecordVersionSnapshot;
}

/* =========================================================
   Date-specific editing preview

   The proposal contains the exact activities generated
   during preview construction, including newly assigned
   activity identities.
========================================================= */

export interface DateSpecificScheduleEditPreview {
  previewId: EntityId;

  userId: UserId;

  request: DateSpecificScheduleEditRequest;

  version: ScheduleEditPreviewVersion;

  lifecycle: DailyRecordLifecycle;

  currentSchedule: ResolvedDailySchedule;

  proposal: ProposedScheduleEdit;

  changes: ScheduleEditChange[];

  statistics: ScheduleEditStatistics;

  reconciliation:
    ScheduleReconciliationPreview | null;

  warnings: ScheduleReconciliationWarning[];

  requiredConfirmationIds: EntityId[];

  canApply: boolean;

  hasChanges: boolean;

  generatedAt: ISODateTime;

  expiresAt: ISODateTime;

  proposalFingerprint: string;
}

/* =========================================================
   Confirm and apply a preview

   Confirmation is separate from preview generation.
========================================================= */

export interface ApplyDateSpecificScheduleEditInput {
  preview: DateSpecificScheduleEditPreview;

  confirmedRemovalIds: EntityId[];
}

/* =========================================================
   Applied schedule editing result
========================================================= */

export interface DateSpecificScheduleEditResult {
  previewId: EntityId;

  dateKey: DateKey;

  revision: ScheduleRevisionSnapshot;

  override: ScheduleOverride | null;

  record: DailyScheduleRecord | null;

  schedule: ResolvedDailySchedule;

  changed: boolean;
}

/* =========================================================
   Schedule editing conflict codes
========================================================= */

export const SCHEDULE_EDIT_CONFLICT_CODES = [
  "schedule-revision-changed",
  "daily-record-created",
  "daily-record-missing",
  "daily-record-changed",
  "daily-record-finalized",
  "preview-expired",
  "preview-mismatch",
  "editing-policy-changed",
  "confirmation-required",
] as const;

export type ScheduleEditConflictCode =
  (typeof SCHEDULE_EDIT_CONFLICT_CODES)[number];

/* =========================================================
   Schedule editing conflict
========================================================= */

export interface ScheduleEditConflict {
  code: ScheduleEditConflictCode;

  message: string;

  requiresNewPreview: boolean;
}