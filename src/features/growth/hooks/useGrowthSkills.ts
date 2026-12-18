"use client";

import { useCallback } from "react";

import { useAuth } from "@/hooks/useAuth";

import { readGrowthSkills } from "../client/skillReadService";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import { useGrowthQuery } from "./useGrowthQuery";

interface GrowthSkillsOptions {
  enabled?: boolean;
  archive?: GrowthArchiveFilter;
  refreshRevision?: number;
}

export function useGrowthSkills({
  enabled = true,
  archive = "all",
  refreshRevision = 0,
}: GrowthSkillsOptions = {}) {
  const { user } = useAuth();

  const userId = user?.uid ?? null;

  const scopeKey =
    enabled && userId !== null
      ? JSON.stringify([
          "growth-skills",
          userId,
          archive,
        ])
      : null;

  const loader = useCallback(
    async (signal: AbortSignal) => {
      if (userId === null) {
        throw new Error(
          "Authentication is required.",
        );
      }

      return readGrowthSkills(userId, {
        archive,
        signal,
      });
    },
    [userId, archive],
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
