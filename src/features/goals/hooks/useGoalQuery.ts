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
    if (requestKey === null) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    const currentRequestKey = requestKey;

    async function load() {
      try {
        const data = await loader(signal);

        if (signal.aborted) {
          return;
        }

        setSnapshot({
          requestKey: currentRequestKey,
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
  }, [requestKey, loader]);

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

  const data =
    currentFailure === null
      ? currentSnapshot?.data ?? null
      : null;

  return {
    data,

    loading:
      requestKey !== null &&
      currentSnapshot === null &&
      currentFailure === null,

    error:
      currentFailure?.message ?? null,

    isReady: currentSnapshot !== null &&
      currentFailure === null,

    refresh,
  };
}
