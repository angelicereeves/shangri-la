import type {
  DateKey,
  EntityId,
  ISODateTime,
  UserId,
} from "@/types/common";

import type {
  ScheduleActivity,
  ScheduleAssignment,
  ScheduleTemplate,
  ResolvedDailySchedule,
  CreateScheduleActivityInput,
  UpdateScheduleActivityInput,
  DailyScheduleRecord,
} from "@/types/schedule";

import type {
  ScheduleEditPreviewVersion,
} from "@/types/scheduleEditing";

import type {
  ScheduleReconciliationPreview,
  ScheduleReconciliationWarning,
} from "@/types/scheduleReconciliation";

import type {
  ScheduleRevisionSnapshot,
} from "@/types/scheduleRevision";

/* =========================================================
   Recurring editing scope
========================================================= */

export type RecurringScheduleEditScope =
  "this-and-future";

/* =========================================================
   Supported operations
========================================================= */

export const RECURRING_EDIT_OPERATION_IDS = [
  "add-activity",
  "update-activity",
  "remove-activity",
] as const;

export type RecurringEditOperationId =
  (typeof RECURRING_EDIT_OPERATION_IDS)[number];

export type RecurringScheduleEditOperation =
  | {
      type: "add-activity";
      activity: CreateScheduleActivityInput;
    }
  | {
      type: "update-activity";
      occurrenceId: EntityId;
      changes: UpdateScheduleActivityInput;
    }
  | {
      type: "remove-activity";
      occurrenceId: EntityId;
    };

/* =========================================================
   Recurring editing request
========================================================= */

export interface RecurringScheduleEditRequest {
  dateKey: DateKey;

  timezone: string;

  scope: RecurringScheduleEditScope;

  operation: RecurringScheduleEditOperation;

  reason?: string;
}

/* =========================================================
   Assignment transition
========================================================= */

export type RecurringAssignmentTransition =
  | "split"
  | "replace";

/* =========================================================
   Activity identity mapping
========================================================= */

export interface RecurringActivityIdentity {
  activityId: EntityId;

  previousOccurrenceId: EntityId;

  nextOccurrenceId: EntityId;
}

/* =========================================================
   Recurring editing proposal
========================================================= */

export interface RecurringScheduleEditProposal {
  request: RecurringScheduleEditRequest;

  transition: RecurringAssignmentTransition;

  originalTemplate: ScheduleTemplate;

  originalAssignment: ScheduleAssignment;

  revisedTemplate: ScheduleTemplate;

  previousAssignment: ScheduleAssignment;

  futureAssignment: ScheduleAssignment;

  schedule: ResolvedDailySchedule;

  activityIdentities: RecurringActivityIdentity[];

  generatedActivity?: ScheduleActivity;

  hasChanges: boolean;
}

/* =========================================================
   Recurring editing preview
========================================================= */

export interface RecurringScheduleEditPreview {
  previewId: EntityId;

  userId: UserId;

  request: RecurringScheduleEditRequest;

  version: ScheduleEditPreviewVersion;

  currentSchedule: ResolvedDailySchedule;

  proposal: RecurringScheduleEditProposal;

  reconciliation: ScheduleReconciliationPreview | null;

  warnings: ScheduleReconciliationWarning[];

  requiredConfirmationIds: EntityId[];

  canApply: boolean;

  hasChanges: boolean;

  generatedAt: ISODateTime;

  expiresAt: ISODateTime;

  proposalFingerprint: string;
}

/* =========================================================
   Apply recurring editing input
========================================================= */

export interface ApplyRecurringScheduleEditInput {
  preview: RecurringScheduleEditPreview;

  confirmedRemovalIds: EntityId[];
}

/* =========================================================
   Recurring editing result
========================================================= */

export interface RecurringScheduleEditResult {
  previewId: EntityId;

  dateKey: DateKey;

  revision: ScheduleRevisionSnapshot;

  revisedTemplate: ScheduleTemplate;

  previousAssignment: ScheduleAssignment;

  futureAssignment: ScheduleAssignment;

  record: DailyScheduleRecord | null;

  schedule: ResolvedDailySchedule;

  changed: boolean;
}

/* =========================================================
   Template dependency protection
========================================================= */

export type ScheduleTemplateDependencyType =
  | "assignment"
  | "replacement-override";

export interface ScheduleTemplateDependency {
  type: ScheduleTemplateDependencyType;

  entityId: EntityId;

  templateId: EntityId;

  label?: string;

  dateKey?: DateKey;
}

export interface ScheduleTemplateArchiveAssessment {
  templateId: EntityId;

  revision: ScheduleRevisionSnapshot;

  dependencies: ScheduleTemplateDependency[];

  canArchive: boolean;
}