"use client";

import { useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";

import {
  readGrowthPracticeTimer,
} from "../client/practiceReadService";

import { useGrowthQuery } from "./useGrowthQuery";

interface GrowthPracticeTimerOptions {
  enabled?: boolean;
  refreshRevision?: number;
}

export function useGrowthPracticeTimer({
  enabled = true,
  refreshRevision = 0,
}: GrowthPracticeTimerOptions = {}) {
  const { user } = useAuth();
  const userId = user?.uid ?? null;

  const scopeKey =
    enabled && userId
      ? JSON.stringify([
          "growth-practice-timer",
          userId,
        ])
      : null;

  const loader = useCallback(
    async (signal: AbortSignal) => {
      if (!userId) {
        throw new Error("Authentication required.");
      }

      return (
        await readGrowthPracticeTimer(userId, {
          signal,
        })
      ) ?? null;
    },
    [userId],
  );

  return useGrowthQuery(scopeKey, loader, {
    keepDataOnRefresh: true,
    refreshRevision,
  });
}
