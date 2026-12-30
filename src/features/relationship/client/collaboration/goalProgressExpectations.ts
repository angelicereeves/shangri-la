import type {
  GoalProgressContext,
} from "./goalProgressEligibility";

import type {
  SharedGoalProgressRecord,
} from "@/lib/validation/relationship/projections/goalChildren";

export function createGoalProgressExpectation(
  context: GoalProgressContext,
) {
  return {
    measurementRevision:
      context.concurrency.measurementRevision,
    historyVersion:
      context.concurrency.historyVersion,
  };
}

export function createGoalProgressRecordExpectation(
  context: GoalProgressContext,
  record: SharedGoalProgressRecord,
) {
  return {
    ...createGoalProgressExpectation(context),
    recordVersion: record.version,
  };
}

export function getGoalProgressResourceFingerprint(
  context: GoalProgressContext,
  record?: SharedGoalProgressRecord | null,
): string {
  return JSON.stringify({
    status: context.status,
    measurement: context.measurement,
    concurrency: context.concurrency,
    record: record ?? null,
  });
}
