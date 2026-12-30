import type { SharedResourceValue } from "@/types/relationship/sharedResources";

import { goalMilestoneDocumentSchema } from "@/lib/validation/goalMilestone";
import { goalActionDocumentSchema } from "@/lib/validation/goalAction";
import { goalProgressRecordSchema } from "@/lib/validation/goalProgressRecord";

import type { goalMeasurementConfigSchema } from "@/lib/validation/goalMeasurement";
import { formatProgressOperation } from "@/features/goals/utils/goalProgressPresentation";

type HistoricalMeasurement = ReturnType<
  typeof goalMeasurementConfigSchema.parse
>;

type Milestone = ReturnType<typeof goalMilestoneDocumentSchema.parse>;
type Action = ReturnType<typeof goalActionDocumentSchema.parse>;
type ProgressRecord = ReturnType<typeof goalProgressRecordSchema.parse>;

export const GOAL_SHARED_HISTORY_LIMIT = 50;
export const GOAL_SHARED_CHILD_LIMIT = 100;

export function projectGoalMilestone(
  milestone: Milestone,
): SharedResourceValue {
  return {
    id: milestone.id,
    title: milestone.title,
    status: milestone.status,
    order: milestone.order,
    priority: milestone.priority ?? null,
    weight: milestone.weight ?? null,
    plannedStartDate: milestone.plannedStartDate ?? null,
    targetDate: milestone.targetDate ?? null,
    completedAt: milestone.completedAt ?? null,
    version: milestone.version,
  };
}

export function projectGoalAction(
  action: Action,
): SharedResourceValue {
  return {
    id: action.id,
    milestoneId: action.milestoneId ?? null,
    title: action.title,
    status: action.status,
    order: action.order,
    priority: action.priority ?? null,
    isRequired: action.isRequired,
    targetDate: action.targetDate ?? null,
    estimatedDurationMinutes:
      action.estimatedDurationMinutes ?? null,
    completedAt: action.completedAt ?? null,
    version: action.version,
  };
}

export function projectGoalProgressRecord(
  record: ProgressRecord,
  measurement?: HistoricalMeasurement,
): SharedResourceValue {
  const operation = record.operation;

  let projectedOperation: SharedResourceValue;

  switch (operation.type) {
    case "set_value":
      projectedOperation = {
        type: operation.type,
        value: operation.value,
      };
      break;

    case "record_observation":
      projectedOperation = {
        type: operation.type,
        value: operation.value,
        assessmentSlotKey: operation.assessmentSlotKey,
      };
      break;

    case "add_contribution":
    case "subtract_contribution":
      projectedOperation = {
        type: operation.type,
        amount: operation.amount,
      };
      break;

    case "set_percentage":
      projectedOperation = {
        type: operation.type,
        percentage: operation.percentage,
      };
      break;

    case "record_assessment":
      projectedOperation = {
        type: operation.type,
        assessment: operation.assessment,
      };
      break;
  }

  return {
    id: record.id,
    sequence: record.sequence,
    version: record.version,
    currentRevision: record.currentRevision,
    measurementRevision: record.measurementRevision,
    effectiveDateKey: record.effectiveDateKey,
    recordedAt: record.recordedAt,
    status: record.status,
    operation: projectedOperation,
    formattedValue: measurement
      ? formatProgressOperation(record.operation, measurement)
      : null,
  };
}

export function projectGoalChildren(
  milestones: readonly Milestone[],
  actions: readonly Action[],
  records: readonly ProgressRecord[],
  measurements: ReadonlyMap<number, HistoricalMeasurement> =
    new Map(),
): Record<string, SharedResourceValue> {
  const visibleMilestones = milestones
    .filter((item) => !item.archivedAt)
    .sort((a, b) =>
      a.order - b.order || a.id.localeCompare(b.id),
    );

  const visibleActions = actions
    .filter((item) => !item.archivedAt)
    .sort((a, b) =>
      a.order - b.order || a.id.localeCompare(b.id),
    );

  const visibleRecords = [...records]
    .sort((a, b) => b.sequence - a.sequence);

  return {
    milestones: {
      items: visibleMilestones
        .slice(0, GOAL_SHARED_CHILD_LIMIT)
        .map(projectGoalMilestone),
      hasMore: visibleMilestones.length > GOAL_SHARED_CHILD_LIMIT,
    },

    actions: {
      items: visibleActions
        .slice(0, GOAL_SHARED_CHILD_LIMIT)
        .map(projectGoalAction),
      hasMore: visibleActions.length > GOAL_SHARED_CHILD_LIMIT,
    },

    progressHistory: {
      items: visibleRecords
        .slice(0, GOAL_SHARED_HISTORY_LIMIT)
        .map((record) =>
          projectGoalProgressRecord(
            record,
            measurements.get(record.measurementRevision),
          ),
        ),
      hasMore: visibleRecords.length > GOAL_SHARED_HISTORY_LIMIT,
      limit: GOAL_SHARED_HISTORY_LIMIT,
    },
  };
}
