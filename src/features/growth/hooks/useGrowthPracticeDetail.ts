"use client";

import { useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";

import {
  readGrowthPracticeSessionDetail,
} from "../client/practiceReadService";

import { useGrowthQuery } from "./useGrowthQuery";

interface GrowthPracticeDetailOptions {
  enabled?: boolean;
  refreshRevision?: number;
}

export function useGrowthPracticeDetail(
  sessionId: string | null,
  {
    enabled = true,
    refreshRevision = 0,
  }: GrowthPracticeDetailOptions = {},
) {
  const { user } = useAuth();
  const userId = user?.uid ?? null;

  const scopeKey =
    enabled && userId && sessionId
      ? JSON.stringify([
          "growth-practice-detail",
          userId,
          sessionId,
        ])
      : null;

  const loader = useCallback(
    (signal: AbortSignal) => {
      if (!userId || !sessionId) {
        throw new Error(
          "Authentication and session selection required.",
        );
      }

      return readGrowthPracticeSessionDetail(
        userId,
        sessionId,
        { signal },
      );
    },
    [userId, sessionId],
  );

  return useGrowthQuery(scopeKey, loader, {
    keepDataOnRefresh: true,
    refreshRevision,
  });
}
