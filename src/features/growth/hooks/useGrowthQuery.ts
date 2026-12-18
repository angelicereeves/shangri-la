"use client";

import {
  useCallback,
  useEffect,
  useState,
} from "react";

import { GrowthDomainError } from "../shared/mutationError";

import type {
  GrowthErrorCode,
} from "@/types/growth/errors";

interface GrowthQuerySnapshot<T> {
  requestKey: string;
  scopeKey: string;
  generation: number;
  data: T;
}

export interface GrowthQueryFailure {
  message: string;
  code: GrowthErrorCode | null;
  retryable: boolean;
}

interface ScopedFailure {
  requestKey: string;
  failure: GrowthQueryFailure;
}

type GrowthQueryLoader<T> = (
  signal: AbortSignal,
) => Promise<T>;

interface GrowthQueryOptions {
  keepDataOnRefresh?: boolean;
  refreshRevision?: number;
}

export function getGrowthQueryFailure(
  error: unknown,
): GrowthQueryFailure {
  if (error instanceof GrowthDomainError) {
    return {
      message: error.message,
      code: error.code,
      retryable:
        error.code === "TEMPORARILY_UNAVAILABLE" ||
        error.code === "RATE_LIMITED",
    };
  }

  return {
    message: "Unable to load Growth data. Please try again.",
    code: null,
    retryable: true,
  };
}

export function useGrowthQuery<T>(
  scopeKey: string | null,
  loader: GrowthQueryLoader<T>,
  {
    keepDataOnRefresh = false,
    refreshRevision = 0,
  }: GrowthQueryOptions = {},
) {
  const [refreshVersion, setRefreshVersion] =
    useState(0);

  const [scopeIdentity, setScopeIdentity] = useState({
    scopeKey,
    loader,
    generation: 0,
  });

  if (
    scopeIdentity.scopeKey !== scopeKey ||
    scopeIdentity.loader !== loader
  ) {
    setScopeIdentity({
      scopeKey,
      loader,
      generation: scopeIdentity.generation + 1,
    });
  }

  const generation = scopeIdentity.generation;

  const [snapshot, setSnapshot] =
    useState<GrowthQuerySnapshot<T> | null>(null);

  const [failure, setFailure] =
    useState<ScopedFailure | null>(null);

  const requestKey =
    scopeKey === null
      ? null
      : JSON.stringify([
          scopeKey,
          generation,
          refreshVersion,
          refreshRevision,
        ]);

  const refresh = useCallback(() => {
    setRefreshVersion(
      (previous) => previous + 1,
    );
  }, []);

  useEffect(() => {
    if (
      requestKey === null ||
      scopeKey === null
    ) {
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
          generation,
          data,
        });

        setFailure(null);
      } catch (error) {
        if (signal.aborted) {
          return;
        }

        setFailure({
          requestKey: currentRequestKey,
          failure: getGrowthQueryFailure(error),
        });
      }
    }

    void load();

    return () => {
      controller.abort();
    };
  }, [
    requestKey,
    scopeKey,
    generation,
    loader,
  ]);

  const currentSnapshot =
    requestKey !== null &&
    snapshot?.requestKey === requestKey
      ? snapshot
      : null;

  const currentFailure =
    requestKey !== null &&
    failure?.requestKey === requestKey
      ? failure.failure
      : null;

  const isReady =
    currentSnapshot !== null &&
    currentFailure === null;

  const retainedSnapshot =
    keepDataOnRefresh &&
    scopeKey !== null &&
    snapshot?.scopeKey === scopeKey &&
    snapshot.generation === generation
      ? snapshot
      : null;

  const loading =
    requestKey !== null &&
    currentSnapshot === null &&
    currentFailure === null;

  return {
    data:
      isReady
        ? currentSnapshot.data
        : retainedSnapshot?.data ?? null,

    loading,

    isRefreshing:
      loading && retainedSnapshot !== null,

    error:
      currentFailure?.message ?? null,

    failure: currentFailure,

    isReady,

    refresh,
  };
}
