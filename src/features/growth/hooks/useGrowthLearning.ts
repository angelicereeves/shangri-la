"use client";

import { useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";

import {
  readGrowthLearningItems,
} from "../client/learningReadService";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import { useGrowthQuery } from "./useGrowthQuery";

interface GrowthLearningOptions {
  enabled?: boolean;
  archive?: GrowthArchiveFilter;
  refreshRevision?: number;
}

export function useGrowthLearning({
  enabled = true,
  archive = "all",
  refreshRevision = 0,
}: GrowthLearningOptions = {}) {
  const { user } = useAuth();
  const userId = user?.uid ?? null;

  const scopeKey =
    enabled && userId
      ? JSON.stringify([
          "growth-learning",
          userId,
          archive,
        ])
      : null;

  const loader = useCallback(
    (signal: AbortSignal) => {
      if (!userId) {
        throw new Error("Authentication required.");
      }

      return readGrowthLearningItems(userId, {
        archive,
        signal,
      });
    },
    [userId, archive],
  );

  return useGrowthQuery(scopeKey, loader, {
    keepDataOnRefresh: true,
    refreshRevision,
  });
}
