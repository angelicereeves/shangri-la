import type {
  DateKey,
  EntityId,
  ISODateTime,
  UserId,
} from "./common";

import type {
  GoalAssociations,
  GoalMeasurementConfig,
  GoalPlanningConfig,
} from "./goals";

import type {
  BasisPoints,
  GoalMeasurementState,
} from "./goalMeasurement";

/* =========================================================
   Shared revision contracts
   ========================================================= */

export interface GoalRevisionBase {
  id: EntityId;
  userId: UserId;
  goalId: EntityId;

  revision: number;
  previousRevision: number | null;

  operationId: EntityId;

  effectiveDateKey: DateKey;
  createdAt: ISODateTime;

  reasonId?: EntityId;
}

/* =========================================================
   Measurement revision transitions
   ========================================================= */

export interface InitialMeasurementTransition {
  type: "initial";
  initialState: GoalMeasurementState;
}

export interface InheritedMeasurementTransition {
  type: "inherited";
  sourceRevision: number;
}

export interface ConvertedMeasurementTransition {
  type: "converted";
  sourceRevision: number;

  numerator: number;
  denominator: number;

  roundingMode:
    | "reject"
    | "half_up"
    | "toward_zero";
}

export interface ResetMeasurementTransition {
  type: "explicit_reset";
  initialState: GoalMeasurementState;
}

export interface DerivedMeasurementTransition {
  type: "derived";
  structuralVersion: number;
}

export type GoalMeasurementTransition =
  | InitialMeasurementTransition
  | InheritedMeasurementTransition
  | ConvertedMeasurementTransition
  | ResetMeasurementTransition
  | DerivedMeasurementTransition;

/* =========================================================
   Historical milestone weight allocations
   ========================================================= */

export interface EqualMilestoneAllocation {
  type: "equal";
  applicableMilestoneIds: EntityId[];
}

export interface CustomMilestoneWeight {
  milestoneId: EntityId;
  weight: BasisPoints;
}

export interface CustomMilestoneAllocation {
  type: "custom";
  weights: CustomMilestoneWeight[];
}

export type MilestoneAllocationSnapshot =
  | EqualMilestoneAllocation
  | CustomMilestoneAllocation;

/* =========================================================
   Measurement revisions
   ========================================================= */

export interface GoalMeasurementRevision
  extends GoalRevisionBase {
  type: "measurement";

  configuration: GoalMeasurementConfig;
  transition: GoalMeasurementTransition;

  milestoneAllocation?: MilestoneAllocationSnapshot;

  structuralVersion: number;
  historyVersion: number;
}

/* =========================================================
   Planning revisions
   ========================================================= */

export interface GoalPlanningRevision
  extends GoalRevisionBase {
  type: "planning";

  configuration: GoalPlanningConfig;
}

/* =========================================================
   General configuration revisions
   ========================================================= */

export interface GoalConfigurationRevision
  extends GoalRevisionBase {
  type: "configuration";

  title: string;

  measurementRevision: number;
  planningRevision: number;
  structuralVersion: number;

  associations: GoalAssociations;
}

/* =========================================================
   Historical structural snapshots
   ========================================================= */

export interface MilestoneStructureSnapshot {
  milestoneId: EntityId;

  dependencyIds: EntityId[];

  isApplicable: boolean;
  isArchived: boolean;
}

export interface ActionStructureSnapshot {
  actionId: EntityId;

  milestoneId: EntityId | null;

  isRequired: boolean;
  isApplicable: boolean;
  isArchived: boolean;
}

export interface GoalStructuralRevision
  extends GoalRevisionBase {
  type: "structure";

  structuralVersion: number;

  milestones: MilestoneStructureSnapshot[];
  actions: ActionStructureSnapshot[];

  milestoneAllocation?: MilestoneAllocationSnapshot;
}

/* =========================================================
   Combined revision contract
   ========================================================= */

export type GoalRevision =
  | GoalMeasurementRevision
  | GoalPlanningRevision
  | GoalConfigurationRevision
  | GoalStructuralRevision;