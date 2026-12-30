import type {
  SharedResourceViewResponse,
} from "@/lib/validation/relationship/sharedResourceResponses";

import {
  sharedHabitContentSchema,
} from "@/lib/validation/relationship/projections/habits";

export interface OverviewHabit {
  grantId: string;
  connectionId: string;
  ownerUserId: string;
  title: string;
  color: string;
  dateKey: string;
  timezone: string;
  eligible: boolean;
  status: string;
  percentage: number | null;
  weeklyPercentage: number | null;
  streak: number;
  streakUnit: "days" | "weeks";
  historyStart: string;
  historyEnd: string;
}

export function getOverviewHabits(
  details: readonly SharedResourceViewResponse[],
): OverviewHabit[] {
  return details.flatMap((detail) => {
    if (
      !detail.permissions.canView ||
      detail.summary.archived ||
      detail.resource.module !== "habits" ||
      detail.resource.resourceType !== "habit"
    ) {
      return [];
    }

    const result = sharedHabitContentSchema.safeParse(
      detail.content,
    );

    if (!result.success) return [];

    const {
      habit,
      currentDay,
      currentWeek,
      statistics,
    } = result.data;

    if (habit.status === "archived") return [];

    return [{
      grantId: detail.grantId,
      connectionId: detail.connectionId,
      ownerUserId: detail.resource.ownerUserId,
      title: habit.name,
      color: habit.color,
      dateKey: currentDay.dateKey,
      timezone: habit.timezone,
      eligible: currentDay.eligible,
      status: currentDay.status,
      percentage: currentDay.progressPercentage,
      weeklyPercentage:
        currentWeek?.progressPercentage ?? null,
      streak: statistics.streaks.current,
      streakUnit: statistics.streaks.unit,
      historyStart: statistics.historyStart,
      historyEnd: statistics.historyEnd,
    }];
  }).sort(
    (left, right) =>
      Number(right.eligible) - Number(left.eligible) ||
      left.title.localeCompare(right.title),
  );
}

export function summarizeOverviewHabits(
  habits: readonly OverviewHabit[],
  todayKey: string,
) {
  const eligible = habits.filter(
    (habit) =>
      habit.dateKey === todayKey &&
      habit.eligible,
  );

  return {
    total: eligible.length,
    completed: eligible.filter(
      (habit) => habit.status === "completed",
    ).length,
    inProgress: eligible.filter(
      (habit) => habit.status === "in-progress",
    ).length,
    pending: eligible.filter(
      (habit) => habit.status === "pending",
    ).length,
  };
}
