"use client";

import { useEffect, useState } from "react";

import type { OverviewData } from "./overviewData";
import {
  filterOverviewParticipants,
} from "./overviewParticipants";

import {
  loadOverviewInsights,
  type OverviewInsights,
} from "./overviewInsights";

interface InsightState {
  userId: string;
  source: OverviewData;
  selectionKey: string;
  data: OverviewInsights | null;
  error: string | null;
}

export function useOverviewInsights(
  userId: string,
  source: OverviewData | null,
  connectionId = "",
  todayKey: string | null = null,
) {
  const [state, setState] =
    useState<InsightState | null>(null);

  const selectionKey = JSON.stringify([
    connectionId,
    todayKey,
  ]);

  useEffect(() => {
    if (!source) return;

    const controller = new AbortController();
    const snapshot = source;

    async function load() {
      try {
        const data = await loadOverviewInsights(
          userId,
          filterOverviewParticipants(
            snapshot.sharedResources,
            snapshot.connections,
            connectionId,
          ),
          controller.signal,
          todayKey,
        );

        if (controller.signal.aborted) return;

        setState({
          userId,
          source: snapshot,
          selectionKey,
          data,
          error: null,
        });
      } catch {
        if (controller.signal.aborted) return;

        setState({
          userId,
          source: snapshot,
          selectionKey,
          data: null,
          error: "Unable to load shared life insights.",
        });
      }
    }

    void load();

    return () => controller.abort();
  }, [userId, source, connectionId, todayKey, selectionKey]);

  const current =
    source &&
    state?.userId === userId &&
    state.source === source &&
    state.selectionKey === selectionKey
      ? state
      : null;

  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: source !== null && current === null,
  };
}
