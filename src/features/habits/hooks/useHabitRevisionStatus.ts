"use client";

import { useEffect, useState } from "react";

import { getDateKey } from "@/lib/utils/datetime";

import {
  getValidatedHabitRevisionHistory,
  assertCompleteHabitRevisionHistory,
} from "@/services/habitRevisionService";

import {
  getHabitRevisionForDate,
  getLatestHabitRevision,
} from "../utils/revisions";

import type {
  Habit,
  HabitRevision,
} from "@/types/habits";

interface HabitRevisionStatus {
  currentRevision: HabitRevision | null;
  latestRevision: HabitRevision;
  pendingRevision: HabitRevision | null;
  hasStarted: boolean;
}

interface RevisionSnapshot {
  key: string;
  status: HabitRevisionStatus;
}

interface RevisionFailure {
  key: string;
  message: string;
}

export function useHabitRevisionStatus(
  habit: Habit,
  today: string
) {
  const [snapshot, setSnapshot] =
    useState<RevisionSnapshot | null>(null);

  const [failure, setFailure] =
    useState<RevisionFailure | null>(null);

  const [refreshVersion, setRefreshVersion] =
    useState(0);

  const requestKey = JSON.stringify([
    habit.userId,
    habit.id,
    habit.version,
    habit.currentRevisionId,
    today,
    refreshVersion,
  ]);

  useEffect(() => {
    let cancelled = false;

    async function loadRevisionStatus() {
      try {
        const revisions =
          await getValidatedHabitRevisionHistory(
            habit.userId,
            habit.id
          );

        assertCompleteHabitRevisionHistory(
          habit,
          revisions
        );

        const latestRevision =
          getLatestHabitRevision(revisions);

        if (!latestRevision) {
          throw new Error(
            "The habit revision history is missing."
          );
        }

        const localToday = getDateKey(
          new Date(),
          habit.timezone
        );

        const hasStarted =
          localToday >= habit.startDate;

        const currentRevision =
          getHabitRevisionForDate(
            revisions,
            localToday
          );

        const pendingRevision =
          hasStarted &&
          latestRevision.effectiveFrom > localToday
            ? latestRevision
            : null;

        if (!cancelled) {
          setSnapshot({
            key: requestKey,
            status: {
              currentRevision,
              latestRevision,
              pendingRevision,
              hasStarted,
            },
          });

          setFailure(null);
        }
      } catch (error) {
        if (!cancelled) {
          setFailure({
            key: requestKey,
            message:
              error instanceof Error
                ? error.message
                : "Unable to verify habit revision status.",
          });
        }
      }
    }

    void loadRevisionStatus();

    return () => {
      cancelled = true;
    };
  }, [habit, requestKey]);

  const status =
    snapshot?.key === requestKey
      ? snapshot.status
      : null;

  const error =
    failure?.key === requestKey
      ? failure.message
      : null;

  const loading =
    status === null && error === null;

  function refresh() {
    setRefreshVersion(
      (previous) => previous + 1
    );
  }

  return {
    status,
    loading,
    error,
    refresh,
  };
}