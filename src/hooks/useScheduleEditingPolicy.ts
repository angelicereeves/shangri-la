"use client";

import { useMemo } from "react";

import { useAuth } from "@/hooks/useAuth";
import { useSchedule } from "@/hooks/useSchedule";

import {
  getScheduleEditingPolicy,
} from "@/features/schedule/utils/scheduleEditingPolicy";

import type {
  DateKey,
} from "@/types/common";

import type {
  ScheduleEditScope,
} from "@/types/schedule";

export function useScheduleEditingPolicy(
  dateKey: DateKey
) {
  const {
    state,
    enabled,
  } = useSchedule();

  const { preferences } = useAuth();

  const timezone =
    preferences?.regional.timezone ?? "UTC";

  const resource =
    state.cache.dailyRecords[dateKey];

  const record =
    resource?.data ?? null;

  const ready =
    enabled &&
    resource?.status === "success" &&
    !resource.invalidated;

  const policy = useMemo(() => {
    if (!ready) {
      return null;
    }

    return getScheduleEditingPolicy({
      dateKey,
      timezone,
      record,
    });
  }, [
    ready,
    dateKey,
    timezone,
    record,
  ]);

  const canEditScope = (
    scope: ScheduleEditScope
  ): boolean =>
    enabled &&
    Boolean(
      policy?.scopes[scope].allowed
    );

  return {
    enabled,

    ready,

    policy,

    record,

    canEditStructure:
      enabled &&
      Boolean(policy?.canEditStructure),

    canEditProgress:
      enabled &&
      Boolean(policy?.canEditProgress),

    requiresReconciliation:
      Boolean(
        policy?.requiresReconciliation
      ),

    canEditScope,
  };
}