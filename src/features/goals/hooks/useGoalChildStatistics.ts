"use client";

import { useCallback } from "react";

import { useAuth } from "@/hooks/useAuth";

import {
  listGoals,
  requireGoal,
  GoalConflictError,
} from "@/services/goalService";

import {
  loadGoalChildren,
} from "@/services/goalChildService";

import {
  throwIfRequestCancelled,
} from "@/lib/utils/requestCancellation";

import { useGoalQuery } from "./useGoalQuery";

async function loadChildStatistics(
  uid: string,
  signal: AbortSignal,
) {
  const goals = await listGoals(uid, {
    includeArchived: false,
    signal,
  });

  const results = [];

  for (let index = 0; index < goals.length; index += 5) {
    throwIfRequestCancelled(signal);

    const batch = await Promise.all(
      goals.slice(index, index + 5).map(async (goal) => {
        const children = await loadGoalChildren(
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

        const milestones = children.milestones.filter(
          (item) =>
            !item.archivedAt &&
            item.status !== "skipped" &&
            item.status !== "cancelled",
        );

        const actions = children.actions.filter(
          (item) =>
            !item.archivedAt &&
            item.status !== "skipped" &&
            item.status !== "cancelled" &&
            (
              !item.milestoneId ||
              milestones.some(
                (milestone) =>
                  milestone.id === item.milestoneId,
              )
            ),
        );

        return {
          goalId: goal.id,
          totalMilestones: milestones.length,
          completedMilestones: milestones.filter(
            (item) => item.status === "completed",
          ).length,
          totalActions: actions.length,
          completedActions: actions.filter(
            (item) => item.status === "completed",
          ).length,
        };
      }),
    );

    throwIfRequestCancelled(signal);

    results.push(...batch);
  }

  return results;
}

export function useGoalChildStatistics() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;

  const loader = useCallback(
    (signal: AbortSignal) => {
      if (!uid) {
        throw new Error("Authentication required.");
      }

      return loadChildStatistics(uid, signal);
    },
    [uid],
  );

  return useGoalQuery(uid, loader);
}
