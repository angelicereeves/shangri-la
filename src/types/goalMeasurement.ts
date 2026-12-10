import type {
  DateKey,
  EntityId,
  ISODateTime,
  Rating,
} from "./common";

/* =========================================================
   Numerical storage contracts
   ========================================================= */

/**
 * Integer representation of a decimal measurement.
 *
 * Example:
 * 12.50 with decimalPlaces = 2 is stored as 1250.
 *
 * Runtime validation must enforce integer and range limits.
 */
export type ScaledMeasurementValue = number;

/**
 * Integer basis points.
 *
 * 100 basis points = 1%
 * 10000 basis points = 100%
 */
export type BasisPoints = number;

/* =========================================================
   Measurement state
   ========================================================= */

export interface CompletionMeasurementState {
  type: "completion";
  isComplete: boolean;
}

export interface DirectionalNumericalMeasurementState {
  type: "numerical";
  mode: "increase" | "decrease" | "accumulate";
  currentValue: ScaledMeasurementValue;
}

export interface MaintainRangeMeasurementState {
  type: "numerical";
  mode: "maintain_range";

  latestObservation: ScaledMeasurementValue | null;
  latestObservationDateKey: DateKey | null;
}

export type NumericalMeasurementState =
  | DirectionalNumericalMeasurementState
  | MaintainRangeMeasurementState;

export interface PercentageMeasurementState {
  type: "percentage";
  currentPercentage: BasisPoints;
}

export interface MilestoneMeasurementState {
  type: "milestone";

  applicableMilestoneCount: number;
  completedMilestoneCount: number;

  completedWeight: BasisPoints | null;
}

export interface QualitativeMeasurementState {
  type: "qualitative";

  currentAssessment: Rating | null;
  latestAssessmentDateKey: DateKey | null;
}

export interface HybridMeasurementState {
  type: "hybrid";

  milestoneComponent: MilestoneMeasurementState;

  secondaryComponent:
    | DirectionalNumericalMeasurementState
    | PercentageMeasurementState;
}

export type GoalMeasurementState =
  | CompletionMeasurementState
  | NumericalMeasurementState
  | PercentageMeasurementState
  | MilestoneMeasurementState
  | QualitativeMeasurementState
  | HybridMeasurementState;

/* =========================================================
   Maintain-range assessment results
   ========================================================= */

export interface MaintainRangeAssessmentResult {
  periodStartDateKey: DateKey;
  periodEndDateKey: DateKey;

  expectedObservationCount: number;
  validObservationCount: number;
  missingObservationCount: number;

  withinRangeCount: number;
  belowRangeCount: number;
  aboveRangeCount: number;

  consistencyPercentage: number | null;
  coveragePercentage: number | null;

  hasSufficientObservations: boolean;
  hasSufficientCoverage: boolean;

  targetReached: boolean | null;
}

/* =========================================================
   Progress calculation results
   ========================================================= */

export type GoalProgressUnavailableReason =
  | "no_applicable_milestones"
  | "no_assessment"
  | "no_observations"
  | "insufficient_observations"
  | "insufficient_coverage"
  | "missing_component"
  | "recalculation_pending"
  | "data_unavailable";

export interface AvailableGoalProgress {
  status: "available";

  rawPercentage: number | null;
  displayPercentage: number | null;

  targetReached: boolean | null;
  targetExceeded: boolean | null;
}

export interface UnavailableGoalProgress {
  status: "unavailable";

  reason: GoalProgressUnavailableReason;

  rawPercentage: null;
  displayPercentage: null;

  targetReached: null;
  targetExceeded: null;
}

export interface InvalidGoalProgress {
  status: "invalid";

  errorCode:
    | "invalid_configuration"
    | "invalid_measurement_state"
    | "incompatible_measurement"
    | "arithmetic_overflow"
    | "integrity_error";

  rawPercentage: null;
  displayPercentage: null;

  targetReached: null;
  targetExceeded: null;
}

export type GoalProgressResult =
  | AvailableGoalProgress
  | UnavailableGoalProgress
  | InvalidGoalProgress;

/* =========================================================
   Measurement projection
   ========================================================= */

export interface GoalMeasurementProjectionBase {
  goalId: EntityId;

  measurementRevision: number;
  historyVersion: number;
}

export interface ReadyGoalMeasurementProjection
  extends GoalMeasurementProjectionBase {
  status: "ready";

  state: GoalMeasurementState;

  latestEffectiveRecordId: EntityId | null;
  calculatedAt: ISODateTime;
}

export interface PendingGoalMeasurementProjection
  extends GoalMeasurementProjectionBase {
  status: "pending" | "recalculating" | "interrupted";

  operationId: EntityId;

  lastVerifiedProjection:
    | ReadyGoalMeasurementProjection
    | null;
}

export interface InvalidGoalMeasurementProjection
  extends GoalMeasurementProjectionBase {
  status: "integrity_error";

  errorCode: string;
  detectedAt: ISODateTime;
}

export type GoalMeasurementProjection =
  | ReadyGoalMeasurementProjection
  | PendingGoalMeasurementProjection
  | InvalidGoalMeasurementProjection;