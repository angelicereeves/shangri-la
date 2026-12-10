import type {
  Goal,
  GoalStatus,
  GoalMeasurementType,
} from "@/types/goals";

import {
  calculateGoalMeasurementProgress,
} from "../calculation/goalMeasurementCalculation";

/* =========================================================
   Display labels
========================================================= */

export const goalStatusLabels: Record<GoalStatus, string> = {
  not_started: "Not started",
  active: "Active",
  paused: "Paused",
  completed: "Completed",
  abandoned: "Abandoned",
};

export const goalMeasurementLabels: Record<
  GoalMeasurementType,
  string
> = {
  completion: "Completion",
  numerical: "Numerical",
  percentage: "Percentage",
  milestone: "Milestones",
  qualitative: "Qualitative",
  hybrid: "Hybrid",
};

/* =========================================================
   Progress presentation
========================================================= */

export function getGoalDisplayProgress(
  goal: Goal,
): number | null {
  if (goal.measurementProjection.status !== "ready") {
    return null;
  }

  const result = calculateGoalMeasurementProgress({
    configuration: goal.measurement,
    state: goal.measurementProjection.state,
  }).progress;

  if (
    result.status !== "available" ||
    result.displayPercentage === null
  ) {
    return null;
  }

  return Math.min(
    100,
    Math.max(0, result.displayPercentage),
  );
}

export function formatGoalProgress(
  progress: number,
): string {
  return `${new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 1,
  }).format(progress)}%`;
}

export function getAverageGoalProgress(
  goals: readonly Goal[],
): number | null {
  const values = goals
    .map(getGoalDisplayProgress)
    .filter((value): value is number => value !== null);

  if (values.length === 0) {
    return null;
  }

  return values.reduce(
    (total, value) => total + value,
    0,
  ) / values.length;
}

/* =========================================================
   Date presentation
========================================================= */

export function formatGoalDate(
  dateKey: string,
  locale?: string,
): string {
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(
    new Date(`${dateKey}T12:00:00Z`),
  );
}
