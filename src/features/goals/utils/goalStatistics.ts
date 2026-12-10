import type { Goal } from "@/types/goals";

import {
  getGoalDisplayProgress,
} from "./goalPresentation";

import type {
  GoalActivityItem,
} from "../services/goalActivityLoader";

export function calculateGoalStatistics(
  goals: Goal[],
  today: string,
) {
  const current = goals.filter((goal) => !goal.archivedAt);

  const completed = current.filter(
    (goal) => goal.status === "completed",
  );

  const active = current.filter(
    (goal) => goal.status === "active",
  );

  const progressValues = current
    .map(getGoalDisplayProgress)
    .filter((value): value is number => value !== null);

  const averageProgress = progressValues.length
    ? progressValues.reduce((sum, value) => sum + value, 0) /
      progressValues.length
    : null;

  const unfinished = current.filter(
    (goal) =>
      goal.status !== "completed" &&
      goal.status !== "abandoned",
  );

  const datedGoals = unfinished
    .filter((goal) => Boolean(goal.planning.targetDate))
    .sort((left, right) =>
      (left.planning.targetDate ?? "").localeCompare(
        right.planning.targetDate ?? "",
      ),
    );

  const overdue = datedGoals.filter(
    (goal) => (goal.planning.targetDate ?? "") < today,
  );

  const upcoming = datedGoals.filter(
    (goal) => (goal.planning.targetDate ?? "") >= today,
  );

  return {
    total: current.length,
    active: active.length,
    completed: completed.length,
    archived: goals.length - current.length,
    completionRate: current.length
      ? (completed.length / current.length) * 100
      : null,
    averageProgress,
    measurableGoals: progressValues.length,
    overdue,
    upcoming,
    statusDistribution: countBy(
      current,
      (goal) => goal.status,
    ),
    measurementDistribution: countBy(
      current,
      (goal) => goal.measurement.type,
    ),
    priorityDistribution: countBy(
      current,
      (goal) => goal.priority ?? "unspecified",
    ),
  };
}

export function countBy<T>(
  items: T[],
  getKey: (item: T) => string,
): Record<string, number> {
  const counts: Record<string, number> = {};

  for (const item of items) {
    const key = getKey(item);
    counts[key] = (counts[key] ?? 0) + 1;
  }

  return counts;
}

export function getActivityTrend(
  items: GoalActivityItem[],
  today: string,
  days: number,
) {
  const counts = new Map<string, number>();

  for (const { event } of items) {
    counts.set(
      event.effectiveDateKey,
      (counts.get(event.effectiveDateKey) ?? 0) + 1,
    );
  }

  return Array.from({ length: days }, (_, index) => {
    const date = new Date(`${today}T12:00:00Z`);

    date.setUTCDate(
      date.getUTCDate() - (days - index - 1),
    );

    const dateKey = date.toISOString().slice(0, 10);

    return {
      dateKey,
      count: counts.get(dateKey) ?? 0,
    };
  });
}
