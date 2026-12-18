"use client";

import { useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import type {
  GrowthCareerHistoryFilter,
} from "../client/careerSnapshot";

import {
  readGrowthCareer,
} from "../client/careerReadService";

import { useGrowthQuery } from "./useGrowthQuery";

interface Options {
  enabled?: boolean;
  archive?: GrowthArchiveFilter;
  status?: GrowthCareerHistoryFilter;
  refreshRevision?: number;
}

export function useGrowthCareer({
  enabled = true,
  archive = "all",
  status = "all",
  refreshRevision = 0,
}: Options = {}) {
  const { user } = useAuth();
  const uid = user?.uid;

  const scopeKey =
    enabled && uid
      ? JSON.stringify([
          "growth-career",
          uid,
          archive,
          status,
        ])
      : null;

  const loader = useCallback(
    (signal: AbortSignal) =>
      readGrowthCareer(uid!, {
        archive,
        status,
        signal,
      }),
    [uid, archive, status],
  );

  return useGrowthQuery(scopeKey, loader, {
    keepDataOnRefresh: true,
    refreshRevision,
  });
}
