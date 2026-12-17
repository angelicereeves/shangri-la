"use client";

import { useCallback } from "react";

import { useAuth } from "@/hooks/useAuth";

import type {
  GrowthSkillAssessment,
} from "@/types/growth/skills";

import {
  readGrowthSkillAssessmentRevisions,
} from "../client/skillReadService";

import { useGrowthQuery } from "./useGrowthQuery";

export function useGrowthAssessmentRevisions(
  assessment: GrowthSkillAssessment | null,
  refreshRevision = 0,
) {
  const { user } = useAuth();

  const userId = user?.uid ?? null;

  const scopeKey =
    userId !== null && assessment !== null
      ? JSON.stringify([
          "growth-assessment-revisions",
          userId,
          assessment.id,
          assessment.version,
          assessment.currentRevisionId,
        ])
      : null;

  const loader = useCallback(
    async (signal: AbortSignal) => {
      if (!userId || !assessment) {
        throw new Error(
          "An authenticated assessment is required.",
        );
      }

      return readGrowthSkillAssessmentRevisions(
        userId,
        assessment.id,
        {
          assessment,
          signal,
        },
      );
    },
    [userId, assessment],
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
