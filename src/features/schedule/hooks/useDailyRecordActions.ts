"use client";

import { useMemo } from "react";

import { useSchedule } from "@/hooks/useSchedule";

import {
  initializeDailyRecord,
  updateDailyNotes,
  finalizeDailyRecord,
} from "@/services/dailyRecordService";

import {
  getDayConflictKey,
} from "@/features/schedule/utils/mutations";

import {
  isScheduleDateSaving,
} from "@/features/schedule/utils/scheduleState";

import type {
  DateKey,
} from "@/types/common";

import type {
  DailyScheduleRecord,
  ResolvedDailySchedule,
} from "@/types/schedule";

/* =========================================================
   Daily record actions
========================================================= */

export interface ScheduleDailyRecordActions {
  initializeRecord: (
    schedule: ResolvedDailySchedule
  ) => Promise<DailyScheduleRecord>;

  updateNotes: (
    dateKey: DateKey,
    notes: string,
    initialSchedule?: ResolvedDailySchedule
  ) => Promise<DailyScheduleRecord>;

  finalizeRecord: (
    dateKey: DateKey
  ) => Promise<DailyScheduleRecord>;
}

/* =========================================================
   Hook result
========================================================= */

export interface UseDailyRecordActionsResult
  extends ScheduleDailyRecordActions {
  isDateSaving: (
    dateKey: DateKey
  ) => boolean;
}

/* =========================================================
   Daily record actions hook
========================================================= */

export function useDailyRecordActions():
  UseDailyRecordActionsResult {
  const {
    state,
    executeMutation,
  } = useSchedule();

  const actions =
    useMemo<ScheduleDailyRecordActions>(
      () => ({
        /* -------------------------------------------------
           Initialize daily record
        ------------------------------------------------- */

        initializeRecord: (schedule) =>
          executeMutation({
            type: "initialize-daily-record",

            entityId: schedule.dateKey,

            dateKey: schedule.dateKey,

            conflictKeys: [
              getDayConflictKey(
                schedule.dateKey
              ),
            ],

            execute: async (uid) => {
              const record =
                await initializeDailyRecord(
                  uid,
                  schedule
                );

              return {
                data: record,

                cacheUpdates: [
                  {
                    type: "set-daily-record",

                    dateKey: schedule.dateKey,

                    record,
                  },
                ],
              };
            },
          }),

        /* -------------------------------------------------
           Update daily notes
        ------------------------------------------------- */

        updateNotes: (
          dateKey,
          notes,
          initialSchedule
        ) =>
          executeMutation({
            type: "update-daily-notes",

            entityId: dateKey,

            dateKey,

            conflictKeys: [
              getDayConflictKey(dateKey),
            ],

            execute: async (uid) => {
              if (
                initialSchedule &&
                initialSchedule.dateKey !== dateKey
              ) {
                throw new Error(
                  "The initial schedule does not match the selected date."
                );
              }

              const record =
                await updateDailyNotes(
                  uid,
                  dateKey,
                  notes,
                  initialSchedule
                );

              return {
                data: record,

                cacheUpdates: [
                  {
                    type: "set-daily-record",

                    dateKey,

                    record,
                  },
                ],
              };
            },
          }),

        /* -------------------------------------------------
           Finalize daily record
        ------------------------------------------------- */

        finalizeRecord: (dateKey) =>
          executeMutation({
            type: "finalize-daily-record",

            entityId: dateKey,

            dateKey,

            conflictKeys: [
              getDayConflictKey(dateKey),
            ],

            execute: async (uid) => {
              const record =
                await finalizeDailyRecord(
                  uid,
                  dateKey
                );

              return {
                data: record,

                cacheUpdates: [
                  {
                    type: "set-daily-record",

                    dateKey,

                    record,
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