"use client";

import { useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";

import {
  readGrowthCareerHistoryDetail,
} from "../client/careerReadService";

import { useGrowthQuery } from "./useGrowthQuery";

interface Options {
  enabled?: boolean;
  refreshRevision?: number;
}

export function useGrowthCareerHistoryDetail(
  historyId: string | null,
  {
    enabled = true,
    refreshRevision = 0,
  }: Options = {},
) {
  const { user } = useAuth();
  const uid = user?.uid;

  const scopeKey =
    enabled && uid && historyId
      ? JSON.stringify([
          "growth-career-history",
          uid,
          historyId,
        ])
      : null;

  const loader = useCallback(
    (signal: AbortSignal) =>
      readGrowthCareerHistoryDetail(
        uid!,
        historyId!,
        { signal },
      ),
    [uid, historyId],
  );

  return useGrowthQuery(scopeKey, loader, {
    keepDataOnRefresh: true,
    refreshRevision,
  });
}
