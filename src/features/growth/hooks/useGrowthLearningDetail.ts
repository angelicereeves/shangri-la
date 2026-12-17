"use client";

import { useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";

import {
  readGrowthLearningDetail,
} from "../client/learningReadService";

import { useGrowthQuery } from "./useGrowthQuery";

interface GrowthLearningDetailOptions {
  enabled?: boolean;
  refreshRevision?: number;
}

export function useGrowthLearningDetail(
  learningItemId: string | null,
  {
    enabled = true,
    refreshRevision = 0,
  }: GrowthLearningDetailOptions = {},
) {
  const { user } = useAuth();
  const userId = user?.uid ?? null;

  const scopeKey =
    enabled && userId && learningItemId
      ? JSON.stringify([
          "growth-learning-detail",
          userId,
          learningItemId,
        ])
      : null;

  const loader = useCallback(
    (signal: AbortSignal) => {
      if (!userId || !learningItemId) {
        throw new Error(
          "Learning item selection required.",
        );
      }

      return readGrowthLearningDetail(
        userId,
        learningItemId,
        {
          unitArchive: "all",
          signal,
        },
      );
    },
    [userId, learningItemId],
  );

  return useGrowthQuery(scopeKey, loader, {
    keepDataOnRefresh: true,
    refreshRevision,
  });
}
