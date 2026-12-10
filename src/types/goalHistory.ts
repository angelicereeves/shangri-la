import type {
  DateKey,
  EntityId,
  ISODateTime,
  UserId,
} from "./common";

import type {
  GoalStatus,
  MilestoneStatus,
  GoalActionStatus,
} from "./goals";

import type {
  GoalMeasurementState,
  GoalProgressResult,
} from "./goalMeasurement";

import type {
  GoalProgressOperationType,
  GoalProgressRevisionType,
} from "./goalProgress";

/* =========================================================
   Historical event classifications
   ========================================================= */

export type GoalHistoryEventCategory =
  | "creation"
  | "lifecycle"
  | "achievement"
  | "achievement_reversal"
  | "progress"
  | "correction"
  | "scope_expansion"
  | "scope_reduction"
  | "configuration"
  | "planning"
  | "structure"
  | "organization"
  | "reflection"
  | "check_in"
  | "review"
  | "archival"
  | "recurrence";

/* =========================================================
   Shared event contracts
   ========================================================= */

export interface GoalHistoryEventBase {
  id: EntityId;

  userId: UserId;
  goalId: EntityId;

  operationId: EntityId;

  sequence: number;

  effectiveDateKey: DateKey;
  recordedAt: ISODateTime;

  configurationRevision: number;
  measurementRevision: number;
  planningRevision: number;
  structuralVersion: number;
  historyVersion: number;

  reasonId?: EntityId;
}

/* =========================================================
   Historical measurement snapshots
   ========================================================= */

export interface GoalHistoricalMeasurementSnapshot {
  measurementRevision: number;
  historyVersion: number;

  state: GoalMeasurementState;
  progress: GoalProgressResult;
}

export interface GoalHistoricalMeasurementChange {
  before: GoalHistoricalMeasurementSnapshot | null;
  after: GoalHistoricalMeasurementSnapshot | null;
}

/* =========================================================
   Goal creation
   ========================================================= */

export interface GoalCreatedEvent
  extends GoalHistoryEventBase {
  type: "goal_created";
  category: "creation";

  initialStatus: "not_started" | "active";

  initialMeasurement: GoalHistoricalMeasurementSnapshot;
}

/* =========================================================
   Goal lifecycle events
   ========================================================= */

export interface GoalLifecycleEvent
  extends GoalHistoryEventBase {
  type: "goal_status_changed";
  category: "lifecycle";

  previousStatus: GoalStatus;
  resultingStatus: GoalStatus;
}

export interface GoalCompletedEvent
  extends GoalHistoryEventBase {
  type: "goal_completed";
  category: "achievement";

  previousStatus: Exclude<GoalStatus, "completed">;

  measurement: GoalHistoricalMeasurementSnapshot;

  targetDateKey: DateKey | null;

  completionOverrideUsed: boolean;
}

export interface GoalReopenedEvent
  extends GoalHistoryEventBase {
  type: "goal_reopened";
  category: "achievement_reversal" | "lifecycle";

  previousStatus: "completed" | "abandoned";

  measurementChange: GoalHistoricalMeasurementChange;
}

/* =========================================================
   Milestone completion requirements
   ========================================================= */

export interface MilestoneCompletionRequirements {
  prerequisiteIds: EntityId[];
  requiredActionIds: EntityId[];

  unsatisfiedPrerequisiteIds: EntityId[];
  unfinishedRequiredActionIds: EntityId[];

  successCriteriaConfirmed: boolean;
  overrideUsed: boolean;
}

/* =========================================================
   Milestone lifecycle events
   ========================================================= */

export interface MilestoneLifecycleEvent
  extends GoalHistoryEventBase {
  type: "milestone_status_changed";

  category:
    | "lifecycle"
    | "achievement_reversal"
    | "scope_expansion"
    | "scope_reduction";

  milestoneId: EntityId;

  previousStatus: MilestoneStatus;
  resultingStatus: MilestoneStatus;

  measurementChange?: GoalHistoricalMeasurementChange;
}

export interface MilestoneCompletedEvent
  extends GoalHistoryEventBase {
  type: "milestone_completed";
  category: "achievement";

  milestoneId: EntityId;

  previousStatus: "not_started" | "in_progress";

  requirements: MilestoneCompletionRequirements;

  targetDateKey: DateKey | null;

  measurementChange?: GoalHistoricalMeasurementChange;
}

/* =========================================================
   Action lifecycle events
   ========================================================= */

export interface ActionLifecycleEvent
  extends GoalHistoryEventBase {
  type: "action_status_changed";

  category:
    | "lifecycle"
    | "achievement"
    | "achievement_reversal";

  actionId: EntityId;
  milestoneId: EntityId | null;

  previousStatus: GoalActionStatus;
  resultingStatus: GoalActionStatus;

  wasRequired: boolean;
}

/* =========================================================
   Progress events
   ========================================================= */

export interface GoalProgressRecordedEvent
  extends GoalHistoryEventBase {
  type: "progress_recorded";
  category: "progress";

  recordId: EntityId;
  progressOperationType: GoalProgressOperationType;

  measurementChange: GoalHistoricalMeasurementChange;
}

export interface GoalProgressCorrectedEvent
  extends GoalHistoryEventBase {
  type: "progress_corrected";
  category: "correction";

  recordId: EntityId;

  previousRecordRevision: number;
  resultingRecordRevision: number;

  correctionType: Exclude<
    GoalProgressRevisionType,
    "original"
  >;

  measurementChange: GoalHistoricalMeasurementChange;
}

/* =========================================================
   Configuration revision events
   ========================================================= */

export interface GoalConfigurationChangedEvent
  extends GoalHistoryEventBase {
  type: "configuration_changed";
  category: "configuration";

  previousConfigurationRevision: number;
  resultingConfigurationRevision: number;
}

export interface GoalMeasurementChangedEvent
  extends GoalHistoryEventBase {
  type: "measurement_changed";
  category: "configuration";

  previousMeasurementRevision: number;
  resultingMeasurementRevision: number;

  measurementChange: GoalHistoricalMeasurementChange;
}

export interface GoalPlanningChangedEvent
  extends GoalHistoryEventBase {
  type: "planning_changed";
  category: "planning";

  previousPlanningRevision: number;
  resultingPlanningRevision: number;

  previousTargetDateKey: DateKey | null;
  resultingTargetDateKey: DateKey | null;
}

/* =========================================================
   Structural events
   ========================================================= */

export type GoalStructuralOperation =
  | "milestone_added"
  | "milestone_archived"
  | "milestone_restored"
  | "milestone_cancelled"
  | "milestone_reinstated"
  | "milestone_weights_changed"
  | "milestone_weighting_mode_changed"
  | "dependency_added"
  | "dependency_removed"
  | "dependency_replaced"
  | "action_added"
  | "action_archived"
  | "action_restored"
  | "action_moved"
  | "action_requirement_changed";

export interface GoalStructureChangedEvent
  extends GoalHistoryEventBase {
  type: "structure_changed";

  category:
    | "structure"
    | "scope_expansion"
    | "scope_reduction"
    | "configuration";

  structuralOperation: GoalStructuralOperation;

  previousStructuralVersion: number;
  resultingStructuralVersion: number;

  affectedMilestoneIds: EntityId[];
  affectedActionIds: EntityId[];

  measurementChange?: GoalHistoricalMeasurementChange;
}

/* =========================================================
   Action movement
   ========================================================= */

export interface GoalActionMovedEvent
  extends GoalHistoryEventBase {
  type: "action_moved";
  category: "structure";

  actionId: EntityId;

  previousMilestoneId: EntityId | null;
  resultingMilestoneId: EntityId | null;
}

/* =========================================================
   Archival events
   ========================================================= */

export interface GoalArchivedEvent
  extends GoalHistoryEventBase {
  type: "goal_archived";
  category: "archival";

  preservedStatus: GoalStatus;
}

export interface GoalRestoredEvent
  extends GoalHistoryEventBase {
  type: "goal_restored";
  category: "archival";

  restoredStatus: GoalStatus;
}

/* =========================================================
   Personal writing references
   ========================================================= */

export interface GoalReflectionEvent
  extends GoalHistoryEventBase {
  type: "reflection_recorded";
  category: "reflection";

  reflectionId: EntityId;
}

export interface GoalCheckInEvent
  extends GoalHistoryEventBase {
  type: "check_in_recorded";
  category: "check_in";

  checkInId: EntityId;

  progressRecordId?: EntityId;
}

export interface GoalReviewEvent
  extends GoalHistoryEventBase {
  type: "review_recorded";
  category: "review";

  reviewId: EntityId;
}

/* =========================================================
   Recurring occurrence provenance
   ========================================================= */

export interface GoalOccurrenceGeneratedEvent
  extends GoalHistoryEventBase {
  type: "occurrence_generated";
  category: "recurrence";

  definitionId: EntityId;
  definitionRevision: number;

  periodStartDateKey: DateKey;
  periodEndDateKey: DateKey;
}

/* =========================================================
   Combined historical event contract
   ========================================================= */

export type GoalHistoryEvent =
  | GoalCreatedEvent
  | GoalLifecycleEvent
  | GoalCompletedEvent
  | GoalReopenedEvent
  | MilestoneLifecycleEvent
  | MilestoneCompletedEvent
  | ActionLifecycleEvent
  | GoalProgressRecordedEvent
  | GoalProgressCorrectedEvent
  | GoalConfigurationChangedEvent
  | GoalMeasurementChangedEvent
  | GoalPlanningChangedEvent
  | GoalStructureChangedEvent
  | GoalActionMovedEvent
  | GoalArchivedEvent
  | GoalRestoredEvent
  | GoalReflectionEvent
  | GoalCheckInEvent
  | GoalReviewEvent
  | GoalOccurrenceGeneratedEvent;

export type GoalHistoryEventType =
  GoalHistoryEvent["type"];