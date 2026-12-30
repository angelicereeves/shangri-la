import type {
  SharedGoalMeasurement,
} from "@/lib/validation/relationship/projections/goalMeasurement";

import type {
  SharedGoalProgressRecord,
} from "@/lib/validation/relationship/projections/goalChildren";

export interface GoalCollaborationPermissions {
  canCollaborate: boolean;
  capabilities: readonly string[];
}

export interface GoalProgressContext {
  status: string;
  measurement: SharedGoalMeasurement;
  concurrency: {
    version: number;
    measurementRevision: number;
    historyVersion: number;
  };
}

function canAdvanceVersion(value: number): boolean {
  return (
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value < Number.MAX_SAFE_INTEGER
  );
}

function isWritableGoal(
  context: GoalProgressContext,
): boolean {
  return (
    !["archived", "completed", "abandoned"].includes(
      context.status,
    ) &&
    canAdvanceVersion(context.concurrency.version) &&
    context.concurrency.version >= 1 &&
    canAdvanceVersion(context.concurrency.historyVersion) &&
    Number.isSafeInteger(
      context.concurrency.measurementRevision,
    ) &&
    context.concurrency.measurementRevision >= 1
  );
}

export function getGoalProgressEligibility(
  permissions: GoalCollaborationPermissions,
  context: GoalProgressContext,
) {
  const writable =
    permissions.canCollaborate &&
    isWritableGoal(context);

  const supportsManualProgress =
    context.measurement.type === "numerical" ||
    context.measurement.type === "percentage" ||
    context.measurement.type === "qualitative" ||
    context.measurement.type === "hybrid";

  return {
    canRecordProgress:
      writable &&
      supportsManualProgress &&
      permissions.capabilities.includes("progress.add"),

    canEditHistory:
      writable &&
      permissions.capabilities.includes("history.edit"),
  };
}

export function getGoalProgressRecordEligibility(
  permissions: GoalCollaborationPermissions,
  context: GoalProgressContext,
  record: SharedGoalProgressRecord | null,
) {
  const eligibility = getGoalProgressEligibility(
    permissions,
    context,
  );

  const writable =
    eligibility.canEditHistory &&
    record !== null &&
    canAdvanceVersion(record.version) &&
    record.version >= 1 &&
    canAdvanceVersion(record.currentRevision) &&
    record.currentRevision >= 1 &&
    Number.isSafeInteger(record.measurementRevision) &&
    record.measurementRevision >= 1 &&
    record.measurementRevision <=
      context.concurrency.measurementRevision;

  const effective =
    writable && record?.status === "effective";

  const voided =
    writable && record?.status === "voided";

  const currentMeasurement =
    record !== null &&
    record.measurementRevision ===
      context.concurrency.measurementRevision;

  return {
    canCorrect: effective && currentMeasurement,
    canVoid: effective,
    canRestore: voided,
    requiresHistoricalMeasurement:
      effective && !currentMeasurement,
  };
}
