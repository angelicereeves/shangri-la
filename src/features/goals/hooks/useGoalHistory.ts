"use client";

import {
  useCallback,
  useMemo,
} from "react";

import { useAuth } from "@/hooks/useAuth";

import {
  loadGoalProgressHistory,
} from "@/services/goalHistoryService";

import { useGoalQuery } from "./useGoalQuery";

/* =========================================================
   Historical progress hook
========================================================= */

export function useGoalHistory(
  goalId: string | null,
  enabled = true,
) {
  const { user } = useAuth();

  const uid = user?.uid ?? null;

  const requestKey =
    uid && goalId && enabled
      ? JSON.stringify([uid, goalId])
      : null;

  const loader = useCallback(
    async (signal: AbortSignal) => {
      if (!uid || !goalId) {
        throw new Error(
          "No goal is selected.",
        );
      }

      return loadGoalProgressHistory(
        uid,
        goalId,
        { signal },
      );
    },
    [uid, goalId],
  );

  const query = useGoalQuery(
    requestKey,
    loader,
  );

  const history = query.data;

  const records = useMemo(() => {
    const allRecords =
      history?.records ?? [];

    return {
      allRecords,

      effectiveRecords:
        allRecords.filter(
          (record) =>
            record.status === "effective",
        ),

      voidedRecords:
        allRecords.filter(
          (record) =>
            record.status === "voided",
        ),

      recentRecords:
        [...allRecords].sort(
          (first, second) =>
            second.effectiveDateKey.localeCompare(
              first.effectiveDateKey,
            ) ||
            second.sequence - first.sequence,
        ),
    };
  }, [history]);

  return {
    history,

    goal: history?.goal ?? null,

    ...records,

    revisions:
      history?.revisions ?? [],

    measurementRevisions:
      history?.measurementRevisions ?? [],

    structuralRevisions:
      history?.structuralRevisions ?? [],

    derivationEvidence:
      history?.derivationEvidence ?? [],

    loading: query.loading,
    error: query.error,
    isReady: query.isReady,

    isEmpty:
      query.isReady &&
      records.allRecords.length === 0,

    refresh: query.refresh,
  };
}
