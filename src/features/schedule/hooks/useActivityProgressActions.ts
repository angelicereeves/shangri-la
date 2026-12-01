"use client";

import { useMemo } from "react";

import { useSchedule } from "@/hooks/useSchedule";

import {
  updateActivityProgress,
  resetDailyActivity,
  updateDailyNotes,
} from "@/services/dailyRecordService";

import {
  getDayConflictKey,
} from "@/features/schedule/utils/mutations";

import {
  isScheduleDateSaving,
  isScheduleActivitySaving,
} from "@/features/schedule/utils/scheduleState";

import type {
  DateKey,
  EntityId,
  ActivityStatus,
} from "@/types/common";

import type {
  DailyScheduleRecord,
  ResolvedDailySchedule,
  UpdateScheduleActivityProgressInput,
} from "@/types/schedule";

import type {
  ScheduleProgressActions,
} from "@/types/scheduleState";

/* =========================================================
   Extended activity progress actions
========================================================= */

export interface ScheduleActivityProgressActions
  extends ScheduleProgressActions {
  updateProgress: (
    dateKey: DateKey,
    occurrenceId: EntityId,
    changes: UpdateScheduleActivityProgressInput,
    initialSchedule?: ResolvedDailySchedule
  ) => Promise<DailyScheduleRecord>;

  setStatus: (
    dateKey: DateKey,
    occurrenceId: EntityId,
    status: ActivityStatus,
    initialSchedule?: ResolvedDailySchedule
  ) => Promise<DailyScheduleRecord>;

  start: (
    dateKey: DateKey,
    occurrenceId: EntityId,
    initialSchedule?: ResolvedDailySchedule
  ) => Promise<DailyScheduleRecord>;

  complete: (
    dateKey: DateKey,
    occurrenceId: EntityId,
    initialSchedule?: ResolvedDailySchedule
  ) => Promise<DailyScheduleRecord>;

  partiallyComplete: (
    dateKey: DateKey,
    occurrenceId: EntityId,
    percentage: number,
    initialSchedule?: ResolvedDailySchedule
  ) => Promise<DailyScheduleRecord>;

  skip: (
    dateKey: DateKey,
    occurrenceId: EntityId,
    initialSchedule?: ResolvedDailySchedule
  ) => Promise<DailyScheduleRecord>;

  cancel: (
    dateKey: DateKey,
    occurrenceId: EntityId,
    initialSchedule?: ResolvedDailySchedule
  ) => Promise<DailyScheduleRecord>;

  reset: (
    dateKey: DateKey,
    occurrenceId: EntityId
  ) => Promise<DailyScheduleRecord>;

  updateNotes: (
    dateKey: DateKey,
    notes: string,
    initialSchedule?: ResolvedDailySchedule
  ) => Promise<DailyScheduleRecord>;

  updateActualDuration: (
    dateKey: DateKey,
    occurrenceId: EntityId,
    minutes: number,
    initialSchedule?: ResolvedDailySchedule
  ) => Promise<DailyScheduleRecord>;

  updateActivityNotes: (
    dateKey: DateKey,
    occurrenceId: EntityId,
    notes: string,
    initialSchedule?: ResolvedDailySchedule
  ) => Promise<DailyScheduleRecord>;

  updateCompletionPercentage: (
    dateKey: DateKey,
    occurrenceId: EntityId,
    percentage: number,
    initialSchedule?: ResolvedDailySchedule
  ) => Promise<DailyScheduleRecord>;
}

/* =========================================================
   Hook result
========================================================= */

export interface UseActivityProgressActionsResult
  extends ScheduleActivityProgressActions {
  isDateSaving: (
    dateKey: DateKey
  ) => boolean;

  isActivitySaving: (
    occurrenceId: EntityId
  ) => boolean;
}

/* =========================================================
   Initial schedule validation
========================================================= */

function validateInitialSchedule(
  dateKey: DateKey,
  initialSchedule?: ResolvedDailySchedule
): void {
  if (
    initialSchedule &&
    initialSchedule.dateKey !== dateKey
  ) {
    throw new Error(
      "The initial schedule does not match the selected date."
    );
  }
}

/* =========================================================
   Activity progress actions hook
========================================================= */

export function useActivityProgressActions():
  UseActivityProgressActionsResult {
  const {
    state,
    executeMutation,
  } = useSchedule();

  const actions =
    useMemo<ScheduleActivityProgressActions>(
      () => {
        /* -------------------------------------------------
           Central activity progress update
        ------------------------------------------------- */

        const updateProgress:
          ScheduleActivityProgressActions["updateProgress"] =
          (
            dateKey,
            occurrenceId,
            changes,
            initialSchedule
          ) =>
            executeMutation({
              type: "update-activity-progress",

              entityId: dateKey,

              dateKey,

              occurrenceId,

              conflictKeys: [
                getDayConflictKey(dateKey),
              ],

              execute: async (uid) => {
                validateInitialSchedule(
                  dateKey,
                  initialSchedule
                );

                const record =
                  await updateActivityProgress(
                    uid,
                    dateKey,
                    occurrenceId,
                    changes,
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
            });

        /* -------------------------------------------------
           Set activity status
        ------------------------------------------------- */

        const setStatus:
          ScheduleActivityProgressActions["setStatus"] =
          (
            dateKey,
            occurrenceId,
            status,
            initialSchedule
          ) =>
            updateProgress(
              dateKey,
              occurrenceId,
              {
                status,
              },
              initialSchedule
            );

        /* -------------------------------------------------
           Return activity actions
        ------------------------------------------------- */

        return {
          updateProgress,

          setStatus,

          /* -----------------------------------------------
             Start activity
          ----------------------------------------------- */

          start: (
            dateKey,
            occurrenceId,
            initialSchedule
          ) =>
            setStatus(
              dateKey,
              occurrenceId,
              "in-progress",
              initialSchedule
            ),

          /* -----------------------------------------------
             Complete activity
          ----------------------------------------------- */

          complete: (
            dateKey,
            occurrenceId,
            initialSchedule
          ) =>
            setStatus(
              dateKey,
              occurrenceId,
              "completed",
              initialSchedule
            ),

          /* -----------------------------------------------
             Partially complete activity
          ----------------------------------------------- */

          partiallyComplete: async (
            dateKey,
            occurrenceId,
            percentage,
            initialSchedule
          ) => {
            if (
              !Number.isFinite(percentage) ||
              percentage <= 0 ||
              percentage >= 100
            ) {
              throw new Error(
                "Partial completion must be greater than 0% and less than 100%."
              );
            }

            return updateProgress(
              dateKey,
              occurrenceId,
              {
                status: "partially-completed",

                completionPercentage: percentage,
              },
              initialSchedule
            );
          },

          /* -----------------------------------------------
             Skip activity
          ----------------------------------------------- */

          skip: (
            dateKey,
            occurrenceId,
            initialSchedule
          ) =>
            setStatus(
              dateKey,
              occurrenceId,
              "skipped",
              initialSchedule
            ),

          /* -----------------------------------------------
             Cancel activity
          ----------------------------------------------- */

          cancel: (
            dateKey,
            occurrenceId,
            initialSchedule
          ) =>
            setStatus(
              dateKey,
              occurrenceId,
              "cancelled",
              initialSchedule
            ),

          /* -----------------------------------------------
             Reset activity
          ----------------------------------------------- */

          reset: (
            dateKey,
            occurrenceId
          ) =>
            executeMutation({
              type: "reset-activity-progress",

              entityId: dateKey,

              dateKey,

              occurrenceId,

              conflictKeys: [
                getDayConflictKey(dateKey),
              ],

              execute: async (uid) => {
                const record =
                  await resetDailyActivity(
                    uid,
                    dateKey,
                    occurrenceId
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

          /* -----------------------------------------------
             Update daily notes
          ----------------------------------------------- */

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
                validateInitialSchedule(
                  dateKey,
                  initialSchedule
                );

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

          /* -----------------------------------------------
             Record actual activity duration
          ----------------------------------------------- */

          updateActualDuration: async (
            dateKey,
            occurrenceId,
            minutes,
            initialSchedule
          ) => {
            if (
              !Number.isInteger(minutes) ||
              minutes < 0 ||
              minutes > 1440
            ) {
              throw new Error(
                "Actual duration must be a whole number between 0 and 1440 minutes."
              );
            }

            return updateProgress(
              dateKey,
              occurrenceId,
              {
                actualDurationMinutes: minutes,
              },
              initialSchedule
            );
          },

          /* -----------------------------------------------
             Update individual activity notes
          ----------------------------------------------- */

          updateActivityNotes: (
            dateKey,
            occurrenceId,
            notes,
            initialSchedule
          ) =>
            updateProgress(
              dateKey,
              occurrenceId,
              {
                notes,
              },
              initialSchedule
            ),

          /* -----------------------------------------------
             Update completion percentage
          ----------------------------------------------- */

          updateCompletionPercentage: async (
            dateKey,
            occurrenceId,
            percentage,
            initialSchedule
          ) => {
            if (
              !Number.isFinite(percentage) ||
              percentage < 0 ||
              percentage > 100
            ) {
              throw new Error(
                "Completion percentage must be between 0 and 100."
              );
            }

            if (percentage === 100) {
              return setStatus(
                dateKey,
                occurrenceId,
                "completed",
                initialSchedule
              );
            }

            if (percentage === 0) {
              return updateProgress(
                dateKey,
                occurrenceId,
                {
                  status: "in-progress",

                  completionPercentage: 0,
                },
                initialSchedule
              );
            }

            return updateProgress(
              dateKey,
              occurrenceId,
              {
                status: "in-progress",

                completionPercentage: percentage,
              },
              initialSchedule
            );
          },
        };
      },
      [executeMutation]
    );

  /* =======================================================
     Saving states
  ======================================================= */

  const isDateSaving = (
    dateKey: DateKey
  ): boolean =>
    isScheduleDateSaving(
      state.mutations,
      dateKey
    );

  const isActivitySaving = (
    occurrenceId: EntityId
  ): boolean =>
    isScheduleActivitySaving(
      state.mutations,
      occurrenceId
    );

  return {
    ...actions,

    isDateSaving,

    isActivitySaving,
  };
}