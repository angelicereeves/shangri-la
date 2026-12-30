"use client";

import {
  useCallback,
  useEffect,
  useState,
} from "react";

import {
  loadRelationshipOverview,
  type OverviewData,
} from "./overviewData";

import {
  RelationshipClientError,
} from "../../client/relationshipClientError";

interface OverviewState {
  key: string;
  data: OverviewData | null;
  error: string | null;
}

export function useRelationshipOverview(
  userId: string,
  dateKey: string | null = null,
) {
  const [revision, setRevision] = useState(0);

  const [state, setState] =
    useState<OverviewState | null>(null);

  const key = JSON.stringify([userId, revision, dateKey]);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const data = await loadRelationshipOverview(
          userId,
          controller.signal,
        );

        if (!controller.signal.aborted) {
          setState({
            key,
            data,
            error: null,
          });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            key,
            data: null,
            error:
              error instanceof RelationshipClientError
                ? error.message
                : "Unable to load your relationship overview.",
          });
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [userId, key]);

  const current = state?.key === key
    ? state
    : null;

  const refresh = useCallback(() => {
    setRevision((value) => value + 1);
  }, []);

  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: current === null,
    refresh,
  };
}
