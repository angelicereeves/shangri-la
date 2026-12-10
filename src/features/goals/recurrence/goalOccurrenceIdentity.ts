import {
  goalDateKeySchema,
  goalVersionSchema,
} from "@/lib/validation/goalPrimitives";

import {
  goalOccurrencePeriodSchema,
  type GoalOccurrencePeriod,
} from "@/lib/validation/goalRecurrence";

export function createGoalOccurrenceId(
  input: GoalOccurrencePeriod,
): string {
  const period = goalOccurrencePeriodSchema.parse(input);

  return `occurrence-${period.periodStartDateKey}`;
}

export function createGoalRecurringRevisionId(
  revision: number,
): string {
  return `revision-${goalVersionSchema.parse(revision)}`;
}

export function createGoalOccurrenceIdForDate(
  dateKey: string,
): string {
  return `occurrence-${goalDateKeySchema.parse(dateKey)}`;
}
