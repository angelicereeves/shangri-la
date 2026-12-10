import { z } from "zod";

import {
  goalDocumentSchema,
} from "@/lib/validation/goalDocument";

import {
  goalStructuralRevisionSchema,
} from "@/lib/validation/goalStructuralRevision";

import {
  goalMeasurementRevisionSchema,
} from "@/lib/validation/goalMeasurementRevision";

import {
  goalConfigurationRevisionSchema,
} from "@/lib/validation/goalConfigurationRevision";

import {
  goalUserIdSchema,
  goalEntityIdSchema,
  goalOperationIdSchema,
  goalVersionSchema,
  goalTimestampSchema,
  goalDateKeySchema,
} from "@/lib/validation/goalPrimitives";

import {
  buildGoalStructureSnapshot,
} from "./goalStructureSnapshot";

import {
  calculateGoalMeasurementProgress,
} from "../calculation/goalMeasurementCalculation";

const metadataSchema = z.strictObject({
  userId: goalUserIdSchema,
  goalId: goalEntityIdSchema,
  operationId: goalOperationIdSchema,

  expectedVersion: goalVersionSchema,

  structuralRevisionId: goalEntityIdSchema,
  measurementRevisionId: goalEntityIdSchema,
  configurationRevisionId: goalEntityIdSchema,

  timestamp: goalTimestampSchema,
  effectiveDateKey: goalDateKeySchema,
});

export interface GoalStructureUpdateInput {
  readonly weightingMode?: "equal" | "custom";
  readonly goal: unknown;

  readonly previousMilestones: unknown;
  readonly previousActions: unknown;

  readonly milestones: unknown;
  readonly actions: unknown;

  readonly metadata: unknown;
}

export type GoalStructureUpdateErrorCode =
  | "invalid_request"
  | "invalid_goal"
  | "invalid_metadata"
  | "ownership_mismatch"
  | "goal_identity_mismatch"
  | "version_conflict"
  | "timestamp_conflict"
  | "goal_archived"
  | "goal_reopen_required"
  | "projection_not_ready"
  | "invalid_previous_structure"
  | "invalid_updated_structure"
  | "invalid_weighting_mode"
  | "unsupported_milestone_weighting"
  | "incompatible_measurement_state"
  | "measurement_calculation_failure"
  | "invalid_structural_revision"
  | "invalid_measurement_revision"
  | "invalid_configuration_revision"
  | "invalid_updated_goal";

export interface SuccessfulGoalStructureUpdate {
  status: "success";

  goal: z.infer<typeof goalDocumentSchema>;

  structuralRevision:
    z.infer<typeof goalStructuralRevisionSchema> | null;

  measurementRevision:
    z.infer<typeof goalMeasurementRevisionSchema> | null;

  configurationRevision:
    z.infer<typeof goalConfigurationRevisionSchema> | null;

  structureChanged: boolean;
  allocationChanged: boolean;
  measurementStateChanged: boolean;
}

export interface FailedGoalStructureUpdate {
  status: "error";
  errorCode: GoalStructureUpdateErrorCode;
}

export type GoalStructureUpdateResult =
  | SuccessfulGoalStructureUpdate
  | FailedGoalStructureUpdate;

function failure(
  errorCode: GoalStructureUpdateErrorCode,
): FailedGoalStructureUpdate {
  return { status: "error", errorCode };
}

function equal(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }

  if (
    left === null ||
    right === null ||
    typeof left !== "object" ||
    typeof right !== "object"
  ) {
    return false;
  }

  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) =>
        equal(value, right[index]),
      )
    );
  }

  const a = left as Record<string, unknown>;
  const b = right as Record<string, unknown>;

  const keys = Object.keys(a);

  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(b, key) &&
        equal(a[key], b[key]),
    )
  );
}

export function updateGoalStructure(
  request: Readonly<GoalStructureUpdateInput>,
): GoalStructureUpdateResult {
  if (
    request === null ||
    typeof request !== "object" ||
    Array.isArray(request)
  ) {
    return failure("invalid_request");
  }

  const goalResult =
    goalDocumentSchema.safeParse(request.goal);

  const metadataResult =
    metadataSchema.safeParse(request.metadata);

  if (!goalResult.success) {
    return failure("invalid_goal");
  }

  if (!metadataResult.success) {
    return failure("invalid_metadata");
  }

  const original = goalResult.data;
  const metadata = metadataResult.data;

  if (original.userId !== metadata.userId) {
    return failure("ownership_mismatch");
  }

  if (original.id !== metadata.goalId) {
    return failure("goal_identity_mismatch");
  }

  if (original.version !== metadata.expectedVersion) {
    return failure("version_conflict");
  }

  if (
    !Number.isFinite(Date.parse(metadata.timestamp)) ||
    Date.parse(metadata.timestamp) <
      Date.parse(original.updatedAt)
  ) {
    return failure("timestamp_conflict");
  }

  if (original.archivedAt !== undefined) {
    return failure("goal_archived");
  }

  if (
    original.status === "completed" ||
    original.status === "abandoned"
  ) {
    return failure("goal_reopen_required");
  }

  if (original.measurementProjection.status !== "ready") {
    return failure("projection_not_ready");
  }

  const previous = buildGoalStructureSnapshot({
    goal: original,
    milestones: request.previousMilestones,
    actions: request.previousActions,
  });

  if (previous.status === "error") {
    return failure("invalid_previous_structure");
  }

  const updatedGoal = structuredClone(original);

  if (request.weightingMode !== undefined) {
    if (
      request.weightingMode !== "equal" &&
      request.weightingMode !== "custom"
    ) {
      return failure("invalid_weighting_mode");
    }

    if (updatedGoal.measurement.type === "milestone") {
      updatedGoal.measurement.weightingMode =
        request.weightingMode;
    } else if (updatedGoal.measurement.type === "hybrid") {
      updatedGoal.measurement.milestoneComponent.weightingMode =
        request.weightingMode;
    } else {
      return failure("unsupported_milestone_weighting");
    }
  }

  const updated = buildGoalStructureSnapshot({
    goal: original,
    weightingMode: request.weightingMode,
    milestones: request.milestones,
    actions: request.actions,
  });

  if (updated.status === "error") {
    return failure("invalid_updated_structure");
  }

  const allocationChanged =
    !equal(
      previous.milestoneAllocation,
      updated.milestoneAllocation,
    ) ||
    !equal(
      original.measurement,
      updatedGoal.measurement,
    );

  const structureChanged =
    allocationChanged ||
    !equal(previous.milestones, updated.milestones) ||
    !equal(previous.actions, updated.actions);

  const previousState =
    original.measurementProjection.state;

  let state = structuredClone(previousState);

  if (updated.milestoneState !== null) {
    if (state.type === "milestone") {
      state = structuredClone(updated.milestoneState);
    } else if (state.type === "hybrid") {
      state.milestoneComponent =
        structuredClone(updated.milestoneState);
    } else {
      return failure("incompatible_measurement_state");
    }
  }

  const measurementStateChanged =
    !equal(previousState, state);

  const calculation =
    calculateGoalMeasurementProgress({
      configuration: updatedGoal.measurement,
      state,
    });

  if (calculation.progress.status === "invalid") {
    return failure("measurement_calculation_failure");
  }

  const candidate = structuredClone(updatedGoal);

  candidate.version += 1;
  candidate.updatedAt = metadata.timestamp;

  if (structureChanged) {
    candidate.structuralVersion += 1;
    candidate.configurationRevision += 1;
  }

  if (allocationChanged) {
    candidate.measurementRevision += 1;
  }

  if (structureChanged || measurementStateChanged) {
    candidate.historyVersion += 1;
  }

  candidate.measurementProjection = {
    ...original.measurementProjection,

    measurementRevision:
      candidate.measurementRevision,

    historyVersion:
      candidate.historyVersion,

    state,

    calculatedAt: metadata.timestamp,
  };

  const revisionBase = {
    userId: metadata.userId,
    goalId: metadata.goalId,
    operationId: metadata.operationId,
    effectiveDateKey: metadata.effectiveDateKey,
    createdAt: metadata.timestamp,
  };

  const allocationFields =
    updated.milestoneAllocation === null
      ? {}
      : {
          milestoneAllocation:
            updated.milestoneAllocation,
        };

  let structuralRevision:
    SuccessfulGoalStructureUpdate["structuralRevision"] =
      null;

  let measurementRevision:
    SuccessfulGoalStructureUpdate["measurementRevision"] =
      null;

  let configurationRevision:
    SuccessfulGoalStructureUpdate["configurationRevision"] =
      null;

  if (structureChanged) {
    const result =
      goalStructuralRevisionSchema.safeParse({
        ...revisionBase,

        id: metadata.structuralRevisionId,
        type: "structure",

        revision: candidate.structuralVersion,
        previousRevision: original.structuralVersion,
        structuralVersion: candidate.structuralVersion,

        milestones: updated.milestones,
        actions: updated.actions,

        ...allocationFields,
      });

    if (!result.success) {
      return failure("invalid_structural_revision");
    }

    structuralRevision = result.data;
  }

  if (allocationChanged) {
    const result =
      goalMeasurementRevisionSchema.safeParse({
        ...revisionBase,

        id: metadata.measurementRevisionId,
        type: "measurement",

        revision: candidate.measurementRevision,
        previousRevision: original.measurementRevision,

        configuration: candidate.measurement,

        transition: {
          type: "derived",
          structuralVersion: candidate.structuralVersion,
        },

        structuralVersion: candidate.structuralVersion,
        historyVersion: candidate.historyVersion,

        ...allocationFields,
      });

    if (!result.success) {
      return failure("invalid_measurement_revision");
    }

    measurementRevision = result.data;
  }

  if (structureChanged) {
    const result =
      goalConfigurationRevisionSchema.safeParse({
        ...revisionBase,

        id: metadata.configurationRevisionId,
        type: "configuration",

        revision: candidate.configurationRevision,
        previousRevision: original.configurationRevision,

        title: candidate.title,
        associations: candidate.associations,

        measurementRevision:
          candidate.measurementRevision,

        planningRevision:
          candidate.planningRevision,

        structuralVersion:
          candidate.structuralVersion,
      });

    if (!result.success) {
      return failure("invalid_configuration_revision");
    }

    configurationRevision = result.data;
  }

  const validation =
    goalDocumentSchema.safeParse(candidate);

  if (!validation.success) {
    return failure("invalid_updated_goal");
  }

  return {
    status: "success",

    goal: validation.data,

    structuralRevision,
    measurementRevision,
    configurationRevision,

    structureChanged,
    allocationChanged,
    measurementStateChanged,
  };
}
