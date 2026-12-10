"use client";

import {
  useCallback,
  useEffect,
  useState,
} from "react";

/* =========================================================
   Types
========================================================= */

interface GoalQuerySnapshot<T> {
  requestKey: string;
  scopeKey: string;
  data: T;
}

interface GoalQueryFailure {
  requestKey: string;
  message: string;
}

type GoalQueryLoader<T> = (
  signal: AbortSignal,
) => Promise<T>;

/* =========================================================
   Shared goal request management
========================================================= */

export function useGoalQuery<T>(
  scopeKey: string | null,
  loader: GoalQueryLoader<T>,
  { keepDataOnRefresh = false } = {},
) {
  const [refreshVersion, setRefreshVersion] =
    useState(0);

  const [snapshot, setSnapshot] =
    useState<GoalQuerySnapshot<T> | null>(null);

  const [failure, setFailure] =
    useState<GoalQueryFailure | null>(null);

  const requestKey =
    scopeKey === null
      ? null
      : JSON.stringify([
          scopeKey,
          refreshVersion,
        ]);

  const refresh = useCallback(() => {
    setRefreshVersion(
      (previous) => previous + 1,
    );
  }, []);

  useEffect(() => {
    if (requestKey === null || scopeKey === null) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    const currentRequestKey = requestKey;
    const currentScopeKey = scopeKey;

    async function load() {
      try {
        const data = await loader(signal);

        if (signal.aborted) {
          return;
        }

        setSnapshot({
          requestKey: currentRequestKey,
          scopeKey: currentScopeKey,
          data,
        });

        setFailure(null);
      } catch (error) {
        if (signal.aborted) {
          return;
        }

        setFailure({
          requestKey: currentRequestKey,
          message:
            error instanceof Error
              ? error.message
              : "Unable to load goal data.",
        });
      }
    }

    void load();

    return () => {
      controller.abort();
    };
  }, [requestKey, scopeKey, loader]);

  const currentSnapshot =
    requestKey !== null &&
    snapshot?.requestKey === requestKey
      ? snapshot
      : null;

  const currentFailure =
    requestKey !== null &&
    failure?.requestKey === requestKey
      ? failure
      : null;

  const isReady = currentSnapshot !== null && currentFailure === null;
  const retainedSnapshot =
    keepDataOnRefresh && scopeKey !== null && snapshot?.scopeKey === scopeKey
      ? snapshot
      : null;

  return {
    data: isReady ? currentSnapshot.data : retainedSnapshot?.data ?? null,

    loading:
      requestKey !== null &&
      currentSnapshot === null &&
      currentFailure === null,

    error:
      currentFailure?.message ?? null,

    isReady,

    refresh,
  };
}
