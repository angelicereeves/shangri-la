"use client";

import {
  useCallback,
  useMemo,
} from "react";

import { useAuth } from "@/hooks/useAuth";

import {
  requireGoal,
  GoalConflictError,
} from "@/services/goalService";

import {
  loadGoalChildren,
} from "@/services/goalChildService";

import type {
  GoalMilestone,
  GoalAction,
} from "@/types/goals";

import { useGoalQuery } from "./useGoalQuery";

/* =========================================================
   Empty collections
========================================================= */

const EMPTY_MILESTONES: GoalMilestone[] = [];
const EMPTY_ACTIONS: GoalAction[] = [];

/* =========================================================
   Individual goal workspace
========================================================= */

export function useGoalDetails(
  goalId: string | null,
) {
  const { user } = useAuth();

  const uid = user?.uid ?? null;

  const requestKey =
    uid && goalId
      ? JSON.stringify([uid, goalId])
      : null;

  const loader = useCallback(
    async (signal: AbortSignal) => {
      if (!uid || !goalId) {
        throw new Error(
          "No goal is selected.",
        );
      }

      const initialGoal = await requireGoal(
        uid,
        goalId,
        { signal },
      );

      const children = await loadGoalChildren(
        uid,
        goalId,
        { signal },
      );

      const currentGoal = await requireGoal(
        uid,
        goalId,
        { signal },
      );

      if (
        initialGoal.version !==
        currentGoal.version
      ) {
        throw new GoalConflictError();
      }

      return {
        goal: currentGoal,
        ...children,
      };
    },
    [uid, goalId],
  );

  const query = useGoalQuery(
    requestKey,
    loader,
    { keepDataOnRefresh: true },
  );

  const allMilestones =
    query.data?.milestones ??
    EMPTY_MILESTONES;

  const allActions =
    query.data?.actions ??
    EMPTY_ACTIONS;

  const children = useMemo(() => {
    const milestones = allMilestones.filter(
      (milestone) =>
        milestone.archivedAt === undefined,
    );

    const actions = allActions.filter(
      (action) =>
        action.archivedAt === undefined,
    );

    const archivedMilestones =
      allMilestones.filter(
        (milestone) =>
          milestone.archivedAt !== undefined,
      );

    const archivedActions =
      allActions.filter(
        (action) =>
          action.archivedAt !== undefined,
      );

    const goalActions = actions.filter(
      (action) => !action.milestoneId,
    );

    const actionsByMilestone = new Map<
      string,
      GoalAction[]
    >();

    for (const action of actions) {
      if (!action.milestoneId) {
        continue;
      }

      const existing =
        actionsByMilestone.get(
          action.milestoneId,
        ) ?? [];

      existing.push(action);

      actionsByMilestone.set(
        action.milestoneId,
        existing,
      );
    }

    return {
      milestones,
      actions,
      archivedMilestones,
      archivedActions,
      goalActions,
      actionsByMilestone,

      completedMilestones:
        milestones.filter(
          (milestone) =>
            milestone.status === "completed",
        ),

      completedActions:
        actions.filter(
          (action) =>
            action.status === "completed",
        ),
    };
  }, [allMilestones, allActions]);

  return {
    goal: query.data?.goal ?? null,

    allMilestones,
    allActions,

    ...children,

    loading: query.loading,
    error: query.error,
    isReady: query.isReady,

    refresh: query.refresh,
  };
}
