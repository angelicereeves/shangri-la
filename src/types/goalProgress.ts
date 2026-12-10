import type {
  BaseEntity,
  DateKey,
  EntityId,
  ISODateTime,
  Rating,
  UserId,
} from "./common";

import type {
  BasisPoints,
  ScaledMeasurementValue,
} from "./goalMeasurement";

/* =========================================================
   Progress operation payloads
   ========================================================= */

export interface SetNumericalValueOperation {
  type: "set_value";
  value: ScaledMeasurementValue;
}

export interface AddContributionOperation {
  type: "add_contribution";
  amount: ScaledMeasurementValue;
}

export interface SubtractContributionOperation {
  type: "subtract_contribution";
  amount: ScaledMeasurementValue;
}

export interface SetPercentageOperation {
  type: "set_percentage";
  percentage: BasisPoints;
}

export interface RecordAssessmentOperation {
  type: "record_assessment";
  assessment: Rating;
}

export interface RecordObservationOperation {
  type: "record_observation";
  value: ScaledMeasurementValue;
  assessmentSlotKey: DateKey;
}

export type GoalProgressOperation =
  | SetNumericalValueOperation
  | AddContributionOperation
  | SubtractContributionOperation
  | SetPercentageOperation
  | RecordAssessmentOperation
  | RecordObservationOperation;

export type GoalProgressOperationType =
  GoalProgressOperation["type"];

/* =========================================================
   Progress record lifecycle
   ========================================================= */

export type GoalProgressRecordStatus =
  | "effective"
  | "voided";

export type GoalProgressRevisionType =
  | "original"
  | "correction"
  | "void"
  | "restore";

/* =========================================================
   Authoritative progress records
   ========================================================= */

export interface GoalProgressRecord extends BaseEntity {
  userId: UserId;
  goalId: EntityId;

  operationId: EntityId;

  sequence: number;
  version: number;

  measurementRevision: number;

  effectiveDateKey: DateKey;
  recordedAt: ISODateTime;

  operation: GoalProgressOperation;

  status: GoalProgressRecordStatus;

  currentRevision: number;

  notesId?: EntityId;

  voidedAt?: ISODateTime;
}

/* =========================================================
   Immutable progress record revisions
   ========================================================= */

export interface GoalProgressRecordRevision {
  id: EntityId;

  userId: UserId;
  goalId: EntityId;
  recordId: EntityId;

  operationId: EntityId;

  revision: number;
  revisionType: GoalProgressRevisionType;

  measurementRevision: number;

  effectiveDateKey: DateKey;
  operation: GoalProgressOperation;

  status: GoalProgressRecordStatus;

  createdAt: ISODateTime;

  notesId?: EntityId;
  reasonId?: EntityId;
}

/* =========================================================
   Mutation concurrency expectations
   ========================================================= */

export interface GoalProgressExpectation {
  measurementRevision: number;
  historyVersion: number;
}

export interface GoalProgressRecordExpectation
  extends GoalProgressExpectation {
  recordVersion: number;
}

/* =========================================================
   Progress mutation inputs
   ========================================================= */

export interface CreateGoalProgressInput {
  goalId: EntityId;
  operationId: EntityId;

  operation: GoalProgressOperation;

  effectiveDateKey: DateKey;

  expectation: GoalProgressExpectation;

  notes?: string;
}

export interface CorrectGoalProgressInput {
  goalId: EntityId;
  recordId: EntityId;
  operationId: EntityId;

  expectation: GoalProgressRecordExpectation;

  correctedOperation: GoalProgressOperation;

  correctedEffectiveDateKey?: DateKey;

  notes?: string;
  reason?: string;
}

export interface VoidGoalProgressInput {
  goalId: EntityId;
  recordId: EntityId;
  operationId: EntityId;

  expectation: GoalProgressRecordExpectation;

  reason?: string;
}

export interface RestoreGoalProgressInput {
  goalId: EntityId;
  recordId: EntityId;
  operationId: EntityId;

  expectation: GoalProgressRecordExpectation;

  reason?: string;
}

/* =========================================================
   Historical replay
   ========================================================= */

export interface GoalProgressReplayRecord {
  id: EntityId;

  sequence: number;

  measurementRevision: number;
  effectiveDateKey: DateKey;

  operation: GoalProgressOperation;

  status: GoalProgressRecordStatus;
}

export interface GoalNumericalReplayPoint {
  recordId: EntityId;

  sequence: number;
  effectiveDateKey: DateKey;

  previousValue: ScaledMeasurementValue;
  resultingValue: ScaledMeasurementValue;
}

export type GoalProgressReplayErrorCode =
  | "invalid_initial_value"
  | "invalid_record"
  | "duplicate_record"
  | "duplicate_sequence"
  | "incompatible_operation"
  | "incompatible_revision"
  | "negative_total"
  | "arithmetic_overflow";

export interface SuccessfulNumericalReplay {
  status: "success";

  initialValue: ScaledMeasurementValue;
  finalValue: ScaledMeasurementValue;

  appliedRecordCount: number;
  excludedRecordCount: number;

  points: GoalNumericalReplayPoint[];
}

export interface FailedNumericalReplay {
  status: "error";

  errorCode: GoalProgressReplayErrorCode;

  recordId?: EntityId;
}

export type GoalNumericalReplayResult =
  | SuccessfulNumericalReplay
  | FailedNumericalReplay;