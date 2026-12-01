"use client";

import { useMemo } from "react";

import { useSchedule } from "@/hooks/useSchedule";

import {
  addDayActivity,
  updateDayActivity,
  removeDayActivity,
  restoreDayActivity,
} from "@/services/scheduleOverrideService";

import {
  getDayConflictKey,
} from "@/features/schedule/utils/mutations";

import {
  isScheduleDateSaving,
} from "@/features/schedule/utils/scheduleState";

import type {
  DateKey,
  EntityId,
} from "@/types/common";

import type {
  ScheduleOverride,
  CreateScheduleActivityInput,
  UpdateScheduleActivityInput,
} from "@/types/schedule";

/* =========================================================
   Day activity actions
========================================================= */

export interface ScheduleDayActivityActions {
  addActivity: (
    dateKey: DateKey,
    input: CreateScheduleActivityInput
  ) => Promise<ScheduleOverride>;

  updateActivity: (
    dateKey: DateKey,
    activityId: EntityId,
    changes: UpdateScheduleActivityInput
  ) => Promise<ScheduleOverride>;

  removeActivity: (
    dateKey: DateKey,
    activityId: EntityId
  ) => Promise<ScheduleOverride>;

  restoreActivity: (
    dateKey: DateKey,
    activityId: EntityId
  ) => Promise<ScheduleOverride>;
}

/* =========================================================
   Hook result
========================================================= */

export interface UseDayActivityActionsResult
  extends ScheduleDayActivityActions {
  isDateSaving: (
    dateKey: DateKey
  ) => boolean;
}

/* =========================================================
   Day activity actions hook
========================================================= */

export function useDayActivityActions():
  UseDayActivityActionsResult {
  const {
    state,
    executeMutation,
  } = useSchedule();

  const actions =
    useMemo<ScheduleDayActivityActions>(
      () => ({
        /* -------------------------------------------------
           Add one-time activity
        ------------------------------------------------- */

        addActivity: (
          dateKey,
          input
        ) =>
          executeMutation({
            type: "add-day-activity",

            entityId: dateKey,

            dateKey,

            conflictKeys: [
              getDayConflictKey(dateKey),
            ],

            execute: async (uid) => {
              const override =
                await addDayActivity(
                  uid,
                  dateKey,
                  input
                );

              return {
                data: override,

                cacheUpdates: [
                  {
                    type: "set-override",

                    dateKey,

                    override,
                  },
                ],
              };
            },
          }),

        /* -------------------------------------------------
           Update activity for one day
        ------------------------------------------------- */

        updateActivity: (
          dateKey,
          activityId,
          changes
        ) =>
          executeMutation({
            type: "update-day-activity",

            entityId: activityId,

            dateKey,

            conflictKeys: [
              getDayConflictKey(dateKey),
            ],

            execute: async (uid) => {
              const override =
                await updateDayActivity(
                  uid,
                  dateKey,
                  activityId,
                  changes
                );

              return {
                data: override,

                cacheUpdates: [
                  {
                    type: "set-override",

                    dateKey,

                    override,
                  },
                ],
              };
            },
          }),

        /* -------------------------------------------------
           Remove activity for one day
        ------------------------------------------------- */

        removeActivity: (
          dateKey,
          activityId
        ) =>
          executeMutation({
            type: "remove-day-activity",

            entityId: activityId,

            dateKey,

            conflictKeys: [
              getDayConflictKey(dateKey),
            ],

            execute: async (uid) => {
              const override =
                await removeDayActivity(
                  uid,
                  dateKey,
                  activityId
                );

              return {
                data: override,

                cacheUpdates: [
                  {
                    type: "set-override",

                    dateKey,

                    override,
                  },
                ],
              };
            },
          }),

        /* -------------------------------------------------
           Restore original template activity
        ------------------------------------------------- */

        restoreActivity: (
          dateKey,
          activityId
        ) =>
          executeMutation({
            type: "restore-day-activity",

            entityId: activityId,

            dateKey,

            conflictKeys: [
              getDayConflictKey(dateKey),
            ],

            execute: async (uid) => {
              const override =
                await restoreDayActivity(
                  uid,
                  dateKey,
                  activityId
                );

              return {
                data: override,

                cacheUpdates: [
                  {
                    type: "set-override",

                    dateKey,

                    override,
                  },
                ],
              };
            },
          }),
      }),
      [executeMutation]
    );

  /* =======================================================
     Saving state
  ======================================================= */

  const isDateSaving = (
    dateKey: DateKey
  ): boolean =>
    isScheduleDateSaving(
      state.mutations,
      dateKey
    );

  return {
    ...actions,

    isDateSaving,
  };
}