import type {
  ArchivableEntity,
  DateKey,
  DayOfWeek,
  EntityId,
  ISODateTime,
  Priority,
  Rating,
  UserId,
} from "./common";

import type {
  BasisPoints,
  GoalMeasurementProjection,
  ScaledMeasurementValue,
} from "./goalMeasurement";

/* =========================================================
   Shared goal entity contracts
   ========================================================= */

export interface GoalOwnedEntity extends ArchivableEntity {
  userId: UserId;
  version: number;
}

/* =========================================================
   Lifecycle
   ========================================================= */

export type GoalStatus =
  | "not_started"
  | "active"
  | "paused"
  | "completed"
  | "abandoned";

export type MilestoneStatus =
  | "not_started"
  | "in_progress"
  | "completed"
  | "skipped"
  | "cancelled";

export type GoalActionStatus =
  | "pending"
  | "in_progress"
  | "completed"
  | "skipped"
  | "cancelled";

/* =========================================================
   Measurement types
   ========================================================= */

export type GoalMeasurementType =
  | "completion"
  | "numerical"
  | "percentage"
  | "milestone"
  | "qualitative"
  | "hybrid";

export type NumericalMeasurementMode =
  | "increase"
  | "decrease"
  | "accumulate"
  | "maintain_range";

export type MilestoneWeightingMode =
  | "equal"
  | "custom";

export type GoalAssessmentFrequency =
  | "daily"
  | "weekly"
  | "monthly";

/* =========================================================
   Measurement configuration
   ========================================================= */

export interface CompletionMeasurementConfig {
  type: "completion";
}

export interface NumericalMeasurementBase {
  type: "numerical";
  unit: string;
  decimalPlaces: number;
}

export interface IncreaseMeasurementConfig
  extends NumericalMeasurementBase {
  mode: "increase";
  baseline: ScaledMeasurementValue;
  target: ScaledMeasurementValue;
}

export interface DecreaseMeasurementConfig
  extends NumericalMeasurementBase {
  mode: "decrease";
  baseline: ScaledMeasurementValue;
  target: ScaledMeasurementValue;
}

export interface AccumulateMeasurementConfig
  extends NumericalMeasurementBase {
  mode: "accumulate";
  startingValue: ScaledMeasurementValue;
  target: ScaledMeasurementValue;
}

export interface MaintainRangeMeasurementConfig
  extends NumericalMeasurementBase {
  mode: "maintain_range";
  minimum: ScaledMeasurementValue;
  maximum: ScaledMeasurementValue;
  assessmentFrequency: GoalAssessmentFrequency;
}

export type NumericalMeasurementConfig =
  | IncreaseMeasurementConfig
  | DecreaseMeasurementConfig
  | AccumulateMeasurementConfig
  | MaintainRangeMeasurementConfig;

export type DirectionalNumericalMeasurementConfig =
  | IncreaseMeasurementConfig
  | DecreaseMeasurementConfig
  | AccumulateMeasurementConfig;

export interface PercentageMeasurementConfig {
  type: "percentage";
  startingPercentage: BasisPoints;
}

export interface MilestoneMeasurementConfig {
  type: "milestone";
  weightingMode: MilestoneWeightingMode;
}

export interface QualitativeMeasurementConfig {
  type: "qualitative";
  assessmentPrompt?: string;
  initialAssessment?: Rating;
  targetAssessment?: Rating;
}

export interface HybridMeasurementConfig {
  type: "hybrid";
  milestoneComponent: MilestoneMeasurementConfig;
  secondaryComponent:
    | DirectionalNumericalMeasurementConfig
    | PercentageMeasurementConfig;
  milestoneWeight: BasisPoints;
  secondaryWeight: BasisPoints;
}

export type GoalMeasurementConfig =
  | CompletionMeasurementConfig
  | NumericalMeasurementConfig
  | PercentageMeasurementConfig
  | MilestoneMeasurementConfig
  | QualitativeMeasurementConfig
  | HybridMeasurementConfig;

/* =========================================================
   Planning
   ========================================================= */

export type GoalPlanningType =
  | "daily"
  | "weekly"
  | "monthly"
  | "quarterly"
  | "annual"
  | "multi_year"
  | "custom"
  | "open_ended";

export interface GoalPlanningBase {
  plannedStartDate?: DateKey;
  targetDate?: DateKey;
  linearPacingEnabled: boolean;
}

export interface OpenEndedGoalPlanning
  extends GoalPlanningBase {
  type: "open_ended";
}

export interface WeeklyGoalPlanning
  extends GoalPlanningBase {
  type: "weekly";
  periodStartDate: DateKey;
  periodEndDate: DateKey;
  weekStartsOn: DayOfWeek;
}

export interface BoundedGoalPlanning
  extends GoalPlanningBase {
  type: Exclude<
    GoalPlanningType,
    "open_ended" | "weekly"
  >;
  periodStartDate: DateKey;
  periodEndDate: DateKey;
}

export type GoalPlanningConfig =
  | OpenEndedGoalPlanning
  | WeeklyGoalPlanning
  | BoundedGoalPlanning;

/* =========================================================
   Organization and associations
   ========================================================= */

export interface GoalAssociations {
  categoryId?: EntityId;
  visionIds: EntityId[];
  valueIds: EntityId[];
  aspirationIds: EntityId[];
  tags: string[];
}

export interface GoalCategory extends GoalOwnedEntity {
  name: string;
  description?: string;
  icon?: string;
  color?: string;
  predefinedKey?: string;
  order: number;
}

export interface GoalVision extends GoalOwnedEntity {
  title: string;
  statement: string;
  motivation?: string;
  futureDescription?: string;
  reviewDate?: DateKey;
  order: number;
}

export interface GoalValue extends GoalOwnedEntity {
  name: string;
  meaning: string;
  importance?: Rating;
  icon?: string;
  color?: string;
  predefinedKey?: string;
  order: number;
}

export interface GoalAspiration extends GoalOwnedEntity {
  title: string;
  description?: string;
  motivation?: string;
  reviewDate?: DateKey;
  order: number;
}

/* =========================================================
   Goal lifecycle timestamps
   ========================================================= */

export interface GoalLifecycleDates {
  firstActivatedAt?: ISODateTime;
  firstActivationDateKey?: DateKey;

  statusChangedAt: ISODateTime;
  statusChangedDateKey: DateKey;

  activeSince?: ISODateTime;
  pausedSince?: ISODateTime;

  completedAt?: ISODateTime;
  completionDateKey?: DateKey;

  abandonedAt?: ISODateTime;
  abandonmentDateKey?: DateKey;

  intendedResumeDate?: DateKey;
}

/* =========================================================
   Goal entity
   ========================================================= */

export interface Goal extends GoalOwnedEntity {
  title: string;
  description?: string;
  motivation?: string;
  successCriteria?: string;

  status: GoalStatus;
  lifecycleDates: GoalLifecycleDates;

  measurement: GoalMeasurementConfig;
  measurementProjection: GoalMeasurementProjection;
  planning: GoalPlanningConfig;
  associations: GoalAssociations;

  priority?: Priority;

  isFavorite: boolean;
  isPinned: boolean;

  order: number;

  configurationRevision: number;
  measurementRevision: number;
  planningRevision: number;
  structuralVersion: number;
  historyVersion: number;
}

/* =========================================================
   Milestones
   ========================================================= */

export interface GoalMilestone extends GoalOwnedEntity {
  goalId: EntityId;

  title: string;
  description?: string;
  successCriteria?: string;
  notes?: string;

  status: MilestoneStatus;
  priority?: Priority;

  plannedStartDate?: DateKey;
  targetDate?: DateKey;

  weight?: BasisPoints;

  dependencyIds: EntityId[];

  order: number;

  firstActivatedAt?: ISODateTime;
  statusChangedAt: ISODateTime;

  completedAt?: ISODateTime;
  completionDateKey?: DateKey;

  skippedAt?: ISODateTime;
  cancelledAt?: ISODateTime;
}

/* =========================================================
   Action steps
   ========================================================= */

export interface GoalAction extends GoalOwnedEntity {
  goalId: EntityId;
  milestoneId?: EntityId;

  title: string;
  description?: string;
  notes?: string;

  status: GoalActionStatus;
  priority?: Priority;

  isRequired: boolean;

  targetDate?: DateKey;
  estimatedDurationMinutes?: number;

  order: number;

  firstActivatedAt?: ISODateTime;
  statusChangedAt: ISODateTime;

  completedAt?: ISODateTime;
  completionDateKey?: DateKey;

  skippedAt?: ISODateTime;
  cancelledAt?: ISODateTime;
}

/* =========================================================
   Creation inputs
   ========================================================= */

export interface CreateGoalInput {
  title: string;
  description?: string;
  motivation?: string;
  successCriteria?: string;

  measurement?: GoalMeasurementConfig;
  planning?: GoalPlanningConfig;
  associations?: Partial<GoalAssociations>;

  priority?: Priority;

  isFavorite?: boolean;
  isPinned?: boolean;

  startImmediately?: boolean;
}

export interface CreateGoalMilestoneInput {
  goalId: EntityId;

  title: string;
  description?: string;
  successCriteria?: string;
  notes?: string;

  priority?: Priority;

  plannedStartDate?: DateKey;
  targetDate?: DateKey;

  weight?: BasisPoints;
  dependencyIds?: EntityId[];
}

export interface CreateGoalActionInput {
  goalId: EntityId;
  milestoneId?: EntityId;

  title: string;
  description?: string;
  notes?: string;

  priority?: Priority;
  isRequired?: boolean;

  targetDate?: DateKey;
  estimatedDurationMinutes?: number;
}