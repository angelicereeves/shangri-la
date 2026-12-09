import {
  listGoals,
  requireGoal,
  GoalConflictError,
} from "@/services/goalService";

import {
  listGoalHistoryEvents,
  type GoalActivityEvent,
} from "@/services/goalHistoryService";

import {
  throwIfRequestCancelled,
} from "@/lib/utils/requestCancellation";

import type { Goal } from "@/types/goals";

export interface GoalActivityItem {
  goal: Goal;
  event: GoalActivityEvent;
}

export async function loadGoalActivity(
  uid: string,
  signal: AbortSignal,
): Promise<GoalActivityItem[]> {
  throwIfRequestCancelled(signal);

  const goals = await listGoals(uid, {
    includeArchived: true,
    signal,
  });

  const items: GoalActivityItem[] = [];

  for (let index = 0; index < goals.length; index += 5) {
    throwIfRequestCancelled(signal);

    const batch = goals.slice(index, index + 5);

    const results = await Promise.all(
      batch.map(async (goal) => {
        const events = await listGoalHistoryEvents(
          uid,
          goal.id,
          { signal },
        );

        const current = await requireGoal(
          uid,
          goal.id,
          { signal },
        );

        if (current.version !== goal.version) {
          throw new GoalConflictError();
        }

        return events.map((event) => ({
          goal: current,
          event,
        }));
      }),
    );

    throwIfRequestCancelled(signal);

    items.push(...results.flat());
  }

  return items.sort(
    (left, right) =>
      right.event.effectiveDateKey.localeCompare(
        left.event.effectiveDateKey,
      ) ||
      right.event.recordedAt.localeCompare(
        left.event.recordedAt,
      ) ||
      left.goal.id.localeCompare(right.goal.id) ||
      right.event.sequence - left.event.sequence,
  );
}
