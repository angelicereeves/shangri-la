"use client";

import { useGoals } from "./useGoals";
import { useGoalMutations } from "./useGoalMutations";

/* =========================================================
   Goals dashboard controller
========================================================= */

export function useGoalsWorkspace() {
  const collection = useGoals();

  const mutations = useGoalMutations({
    onRefresh: collection.refresh,
  });

  return {
    ...collection,
    ...mutations,

    isBusy:
      collection.loading ||
      mutations.isSaving,

    canCreate:
      collection.isReady &&
      !mutations.isSaving,
  };
}
