"use client";

import { useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import {
  readGrowthPersonal,
} from "../client/personalReadService";

import { useGrowthQuery } from "./useGrowthQuery";

interface Options {
  enabled?: boolean;
  archive?: GrowthArchiveFilter;
  refreshRevision?: number;
}

export function useGrowthPersonal({
  enabled = true,
  archive = "all",
  refreshRevision = 0,
}: Options = {}) {
  const { user } = useAuth();
  const uid = user?.uid;

  const scopeKey = enabled && uid
    ? JSON.stringify(["growth-personal", uid, archive])
    : null;

  const loader = useCallback(
    (signal: AbortSignal) =>
      readGrowthPersonal(uid!, { archive, signal }),
    [uid, archive],
  );

  return useGrowthQuery(scopeKey, loader, {
    keepDataOnRefresh: true,
    refreshRevision,
  });
}
