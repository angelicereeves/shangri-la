"use client";

import { useCallback } from "react";

import { useGoalDetails } from "./useGoalDetails";
import { useGoalHistory } from "./useGoalHistory";
import { useGoalMutations } from "./useGoalMutations";

/* =========================================================
   Individual goal workspace controller
========================================================= */

interface GoalWorkspaceOptions {
  includeHistory?: boolean;
}

export function useGoalWorkspace(
  goalId: string | null,
  {
    includeHistory = false,
  }: GoalWorkspaceOptions = {},
) {
  const details = useGoalDetails(goalId);

  const history = useGoalHistory(
    goalId,
    includeHistory,
  );

  const refreshDetails = details.refresh;
  const refreshHistory = history.refresh;

  const refresh = useCallback(() => {
    refreshDetails();
    refreshHistory();
  }, [refreshDetails, refreshHistory]);

  const mutations = useGoalMutations({
    goalId,
    onRefresh: refresh,
  });

  const goal = details.goal;

  const historyIsCurrent =
    goal !== null &&
    history.goal !== null &&
    history.goal.id === goal.id &&
    history.goal.userId === goal.userId &&
    history.goal.version === goal.version;

  const isArchived =
    goal !== null &&
    goal.archivedAt !== undefined;

  const isTerminal =
    goal?.status === "completed" ||
    goal?.status === "abandoned";

  const canEdit =
    details.isReady &&
    goal !== null &&
    !isArchived &&
    !mutations.isSaving;

  return {
    ...details,
    ...mutations,

    history,

    historyIsCurrent,

    isArchived,
    isTerminal,

    isBusy:
      details.loading ||
      mutations.isSaving,

    canEdit,

    canManageStructure:
      canEdit &&
      !isTerminal,

    canRecordProgress:
      canEdit &&
      goal?.status === "active" &&
      goal.measurement.type !== "completion" &&
      goal.measurement.type !== "milestone" &&
      goal.measurementProjection.status === "ready",

    canCorrectProgress:
      canEdit &&
      historyIsCurrent &&
      goal.measurementProjection.status === "ready",

    refresh,
  };
}
