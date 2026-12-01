"use client";

import { useMemo } from "react";

import { useSchedule } from "@/hooks/useSchedule";

import {
  saveScheduleOverride,
  updateScheduleOverride,
  deleteScheduleOverride,
  replaceDayTemplate,
  createCustomDay,
  clearDaySchedule,
  restoreDaySchedule,
} from "@/services/scheduleOverrideService";

import {
  getDayConflictKey,
  getTemplateConflictKey,
} from "@/features/schedule/utils/mutations";

import {
  isScheduleDateSaving,
} from "@/features/schedule/utils/scheduleState";

import type {
  DateKey,
  EntityId,
} from "@/types/common";

import type {
  ScheduleActivity,
  ScheduleOverride,
  CreateScheduleOverrideInput,
  UpdateScheduleOverrideInput,
} from "@/types/schedule";

/* =========================================================
   Override actions
========================================================= */

export interface ScheduleOverrideActions {
  saveOverride: (
    input: CreateScheduleOverrideInput
  ) => Promise<ScheduleOverride>;

  updateOverride: (
    dateKey: DateKey,
    changes: UpdateScheduleOverrideInput
  ) => Promise<ScheduleOverride>;

  deleteOverride: (
    dateKey: DateKey
  ) => Promise<void>;

  replaceTemplate: (
    dateKey: DateKey,
    templateId: EntityId,
    reason?: string
  ) => Promise<ScheduleOverride>;

  createCustomSchedule: (
    dateKey: DateKey,
    activities: ScheduleActivity[],
    reason?: string
  ) => Promise<ScheduleOverride>;

  clearSchedule: (
    dateKey: DateKey,
    reason?: string
  ) => Promise<ScheduleOverride>;

  restoreSchedule: (
    dateKey: DateKey
  ) => Promise<void>;
}

/* =========================================================
   Hook result
========================================================= */

export interface UseOverrideActionsResult
  extends ScheduleOverrideActions {
  isDateSaving: (
    dateKey: DateKey
  ) => boolean;
}

/* =========================================================
   Override actions hook
========================================================= */

export function useOverrideActions():
  UseOverrideActionsResult {
  const {
    state,
    executeMutation,
  } = useSchedule();

  const actions =
    useMemo<ScheduleOverrideActions>(
      () => ({
        /* -------------------------------------------------
           Save complete override
        ------------------------------------------------- */

        saveOverride: (input) =>
          executeMutation({
            type: "save-override",

            entityId: input.dateKey,

            dateKey: input.dateKey,

            conflictKeys: [
              getDayConflictKey(
                input.dateKey
              ),

              ...(input.replacementTemplateId
                ? [
                    getTemplateConflictKey(
                      input.replacementTemplateId
                    ),
                  ]
                : []),
            ],

            execute: async (uid) => {
              const override =
                await saveScheduleOverride(
                  uid,
                  input
                );

              return {
                data: override,

                cacheUpdates: [
                  {
                    type: "set-override",

                    dateKey: input.dateKey,

                    override,
                  },
                ],
              };
            },
          }),

        /* -------------------------------------------------
           Update existing override
        ------------------------------------------------- */

        updateOverride: (
          dateKey,
          changes
        ) =>
          executeMutation({
            type: "save-override",

            entityId: dateKey,

            dateKey,

            conflictKeys: [
              getDayConflictKey(dateKey),

              ...(changes.replacementTemplateId
                ? [
                    getTemplateConflictKey(
                      changes.replacementTemplateId
                    ),
                  ]
                : []),
            ],

            execute: async (uid) => {
              const override =
                await updateScheduleOverride(
                  uid,
                  dateKey,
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
           Delete override
        ------------------------------------------------- */

        deleteOverride: (dateKey) =>
          executeMutation({
            type: "delete-override",

            entityId: dateKey,

            dateKey,

            conflictKeys: [
              getDayConflictKey(dateKey),
            ],

            execute: async (uid) => {
              await deleteScheduleOverride(
                uid,
                dateKey
              );

              return {
                data: undefined,

                cacheUpdates: [
                  {
                    type: "set-override",

                    dateKey,

                    override: null,
                  },
                ],
              };
            },
          }),

        /* -------------------------------------------------
           Replace day's template
        ------------------------------------------------- */

        replaceTemplate: (
          dateKey,
          templateId,
          reason
        ) =>
          executeMutation({
            type: "save-override",

            entityId: dateKey,

            dateKey,

            conflictKeys: [
              getDayConflictKey(dateKey),

              getTemplateConflictKey(
                templateId
              ),
            ],

            execute: async (uid) => {
              const override =
                await replaceDayTemplate(
                  uid,
                  dateKey,
                  templateId,
                  reason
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
           Create independent custom day
        ------------------------------------------------- */

        createCustomSchedule: (
          dateKey,
          activities,
          reason
        ) =>
          executeMutation({
            type: "save-override",

            entityId: dateKey,

            dateKey,

            conflictKeys: [
              getDayConflictKey(dateKey),
            ],

            execute: async (uid) => {
              const override =
                await createCustomDay(
                  uid,
                  dateKey,
                  activities,
                  reason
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
           Clear day's schedule
        ------------------------------------------------- */

        clearSchedule: (
          dateKey,
          reason
        ) =>
          executeMutation({
            type: "save-override",

            entityId: dateKey,

            dateKey,

            conflictKeys: [
              getDayConflictKey(dateKey),
            ],

            execute: async (uid) => {
              const override =
                await clearDaySchedule(
                  uid,
                  dateKey,
                  reason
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
           Restore recurring schedule
        ------------------------------------------------- */

        restoreSchedule: (dateKey) =>
          executeMutation({
            type: "delete-override",

            entityId: dateKey,

            dateKey,

            conflictKeys: [
              getDayConflictKey(dateKey),
            ],

            execute: async (uid) => {
              await restoreDaySchedule(
                uid,
                dateKey
              );

              return {
                data: undefined,

                cacheUpdates: [
                  {
                    type: "set-override",

                    dateKey,

                    override: null,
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