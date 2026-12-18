"use client";

import { useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";

import {
  readGrowthPathDetail,
} from "../client/pathReadService";

import { useGrowthQuery } from "./useGrowthQuery";

interface Options {
  enabled?: boolean;
  refreshRevision?: number;
}

export function useGrowthPathDetail(
  pathId: string | null,
  {
    enabled = true,
    refreshRevision = 0,
  }: Options = {},
) {
  const { user } = useAuth();
  const uid = user?.uid;

  const scopeKey =
    enabled && uid && pathId
      ? JSON.stringify(["growth-path-detail", uid, pathId])
      : null;

  const loader = useCallback(
    (signal: AbortSignal) =>
      readGrowthPathDetail(uid!, pathId!, {
        stepArchive: "all",
        signal,
      }),
    [uid, pathId],
  );

  return useGrowthQuery(scopeKey, loader, {
    keepDataOnRefresh: true,
    refreshRevision,
  });
}
