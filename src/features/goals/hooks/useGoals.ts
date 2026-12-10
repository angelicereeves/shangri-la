"use client";

import {
  useCallback,
  useMemo,
} from "react";

import { useAuth } from "@/hooks/useAuth";

import { listGoals } from "@/services/goalService";

import type { Goal } from "@/types/goals";

import { useGoalQuery } from "./useGoalQuery";

/* =========================================================
   Dashboard summary
========================================================= */

export interface GoalCollectionSummary {
  totalGoals: number;
  activeGoals: number;
  notStartedGoals: number;
  pausedGoals: number;
  completedGoals: number;
  abandonedGoals: number;
  archivedGoals: number;
}

const EMPTY_GOALS: Goal[] = [];

/* =========================================================
   Goals collection hook
========================================================= */

export function useGoals() {
  const { user } = useAuth();

  const uid = user?.uid ?? null;

  const loader = useCallback(
    async (signal: AbortSignal) => {
      if (!uid) {
        throw new Error(
          "You must be signed in to view goals.",
        );
      }

      return listGoals(uid, {
        includeArchived: true,
        signal,
      });
    },
    [uid],
  );

  const query = useGoalQuery(
    uid,
    loader,
  );

  const allGoals =
    query.data ?? EMPTY_GOALS;

  const collection = useMemo(() => {
    const goals = allGoals.filter(
      (goal) => goal.archivedAt === undefined,
    );

    const archivedGoals = allGoals.filter(
      (goal) => goal.archivedAt !== undefined,
    );

    const activeGoals = goals.filter(
      (goal) => goal.status === "active",
    );

    const notStartedGoals = goals.filter(
      (goal) => goal.status === "not_started",
    );

    const pausedGoals = goals.filter(
      (goal) => goal.status === "paused",
    );

    const completedGoals = goals.filter(
      (goal) => goal.status === "completed",
    );

    const abandonedGoals = goals.filter(
      (goal) => goal.status === "abandoned",
    );

    const favoriteGoals = goals.filter(
      (goal) => goal.isFavorite,
    );

    const pinnedGoals = goals.filter(
      (goal) => goal.isPinned,
    );

    const summary: GoalCollectionSummary = {
      totalGoals: goals.length,
      activeGoals: activeGoals.length,
      notStartedGoals: notStartedGoals.length,
      pausedGoals: pausedGoals.length,
      completedGoals: completedGoals.length,
      abandonedGoals: abandonedGoals.length,
      archivedGoals: archivedGoals.length,
    };

    return {
      goals,
      archivedGoals,
      activeGoals,
      notStartedGoals,
      pausedGoals,
      completedGoals,
      abandonedGoals,
      favoriteGoals,
      pinnedGoals,
      summary,
    };
  }, [allGoals]);

  return {
    allGoals,

    ...collection,

    loading: query.loading,
    error: query.error,
    isReady: query.isReady,

    isEmpty:
      query.isReady &&
      allGoals.length === 0,

    refresh: query.refresh,
  };
}
