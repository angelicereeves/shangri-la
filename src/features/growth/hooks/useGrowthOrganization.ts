"use client";

import { useCallback } from "react";

import { useAuth } from "@/hooks/useAuth";

import {
  readGrowthOrganization,
} from "../client/organizationReadService";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import {
  useGrowthQuery,
} from "./useGrowthQuery";

interface GrowthOrganizationOptions {
  enabled?: boolean;
  archive?: GrowthArchiveFilter;
  refreshRevision?: number;
}

export function useGrowthOrganization({
  enabled = true,
  archive = "all",
  refreshRevision = 0,
}: GrowthOrganizationOptions = {}) {
  const { user } = useAuth();

  const userId = user?.uid ?? null;

  const scopeKey =
    enabled && userId !== null
      ? JSON.stringify([
          "growth-organization",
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

      return readGrowthOrganization(
        userId,
        {
          archive,
          signal,
        },
      );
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
