"use client";

import { useCallback } from "react";

import { useAuth } from "@/hooks/useAuth";

import {
  readGrowthSkillAssessments,
} from "../client/skillReadService";

import { useGrowthQuery } from "./useGrowthQuery";

export function useGrowthSkillAssessments(
  skillId: string | null,
  refreshRevision = 0,
) {
  const { user } = useAuth();

  const userId = user?.uid ?? null;

  const scopeKey =
    userId !== null && skillId !== null
      ? JSON.stringify([
          "growth-skill-assessments",
          userId,
          skillId,
        ])
      : null;

  const loader = useCallback(
    async (signal: AbortSignal) => {
      if (userId === null || skillId === null) {
        throw new Error(
          "An authenticated skill selection is required.",
        );
      }

      return readGrowthSkillAssessments(
        userId,
        skillId,
        { signal },
      );
    },
    [userId, skillId],
  );

  return useGrowthQuery(
    scopeKey,
    loader,
    {
      keepDataOnRefresh: true,
      refreshRevision,
    },
  );
}
