"use client";

import { useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";

import {
  readGrowthPracticeSessions,
} from "../client/practiceReadService";

import type {
  GrowthPracticeSessionFilter,
} from "../client/practiceSnapshot";

import { useGrowthQuery } from "./useGrowthQuery";

interface GrowthPracticeOptions {
  enabled?: boolean;
  status?: GrowthPracticeSessionFilter;
  refreshRevision?: number;
}

export function useGrowthPractice({
  enabled = true,
  status = "all",
  refreshRevision = 0,
}: GrowthPracticeOptions = {}) {
  const { user } = useAuth();
  const userId = user?.uid ?? null;

  const scopeKey =
    enabled && userId
      ? JSON.stringify([
          "growth-practice",
          userId,
          status,
        ])
      : null;

  const loader = useCallback(
    (signal: AbortSignal) => {
      if (!userId) {
        throw new Error("Authentication required.");
      }

      return readGrowthPracticeSessions(userId, {
        status,
        signal,
      });
    },
    [userId, status],
  );

  return useGrowthQuery(scopeKey, loader, {
    keepDataOnRefresh: true,
    refreshRevision,
  });
}
