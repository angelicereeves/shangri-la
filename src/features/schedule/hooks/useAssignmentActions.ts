"use client";

import { useMemo } from "react";

import { useSchedule } from "@/hooks/useSchedule";

import {
  createScheduleAssignment,
  updateScheduleAssignment,
  disableScheduleAssignment,
  enableScheduleAssignment,
  endScheduleAssignment,
  splitScheduleAssignment,
} from "@/services/scheduleAssignmentService";

import {
  getAssignmentConflictKey,
  getTemplateConflictKey,
} from "@/features/schedule/utils/mutations";

import {
  isScheduleEntitySaving,
  isScheduleMutationPending,
} from "@/features/schedule/utils/scheduleState";

import type {
  DateKey,
  EntityId,
} from "@/types/common";

import type {
  ScheduleAssignment,
  CreateScheduleAssignmentInput,
  UpdateScheduleAssignmentInput,
} from "@/types/schedule";

/* =========================================================
   Split assignment result
========================================================= */

export interface SplitAssignmentResult {
  previousAssignment: ScheduleAssignment;

  futureAssignment: ScheduleAssignment;
}

/* =========================================================
   Assignment actions
========================================================= */

export interface ScheduleAssignmentActions {
  createAssignment: (
    input: CreateScheduleAssignmentInput
  ) => Promise<ScheduleAssignment>;

  updateAssignment: (
    assignmentId: EntityId,
    changes: UpdateScheduleAssignmentInput
  ) => Promise<ScheduleAssignment>;

  disableAssignment: (
    assignmentId: EntityId
  ) => Promise<ScheduleAssignment>;

  enableAssignment: (
    assignmentId: EntityId
  ) => Promise<ScheduleAssignment>;

  endAssignment: (
    assignmentId: EntityId,
    endDate: DateKey
  ) => Promise<ScheduleAssignment>;

  splitAssignment: (
    assignmentId: EntityId,
    effectiveDate: DateKey,
    replacementTemplateId: EntityId
  ) => Promise<SplitAssignmentResult>;
}

/* =========================================================
   Hook result
========================================================= */

export interface UseAssignmentActionsResult
  extends ScheduleAssignmentActions {
  creating: boolean;

  isAssignmentSaving: (
    assignmentId: EntityId
  ) => boolean;
}

/* =========================================================
   Assignment actions hook
========================================================= */

export function useAssignmentActions():
  UseAssignmentActionsResult {
  const {
    state,
    executeMutation,
  } = useSchedule();

  const actions =
    useMemo<ScheduleAssignmentActions>(
      () => ({
        /* -------------------------------------------------
           Create assignment
        ------------------------------------------------- */

        createAssignment: (input) =>
          executeMutation({
            type: "create-assignment",

            conflictKeys: [
              "assignments:create",

              getTemplateConflictKey(
                input.templateId
              ),
            ],

            execute: async (uid) => {
              const assignment =
                await createScheduleAssignment(
                  uid,
                  input
                );

              return {
                data: assignment,

                cacheUpdates: [
                  {
                    type: "upsert-assignment",
                    assignment,
                  },
                ],
              };
            },
          }),

        /* -------------------------------------------------
           Update assignment
        ------------------------------------------------- */

        updateAssignment: (
          assignmentId,
          changes
        ) =>
          executeMutation({
            type: "update-assignment",

            entityId: assignmentId,

            conflictKeys: [
              getAssignmentConflictKey(
                assignmentId
              ),

              ...(changes.templateId
                ? [
                    getTemplateConflictKey(
                      changes.templateId
                    ),
                  ]
                : []),
            ],

            execute: async (uid) => {
              const assignment =
                await updateScheduleAssignment(
                  uid,
                  assignmentId,
                  changes
                );

              return {
                data: assignment,

                cacheUpdates: [
                  {
                    type: "upsert-assignment",
                    assignment,
                  },
                ],
              };
            },
          }),

        /* -------------------------------------------------
           Disable assignment
        ------------------------------------------------- */

        disableAssignment: (
          assignmentId
        ) =>
          executeMutation({
            type: "disable-assignment",

            entityId: assignmentId,

            conflictKeys: [
              getAssignmentConflictKey(
                assignmentId
              ),
            ],

            execute: async (uid) => {
              const assignment =
                await disableScheduleAssignment(
                  uid,
                  assignmentId
                );

              return {
                data: assignment,

                cacheUpdates: [
                  {
                    type: "upsert-assignment",
                    assignment,
                  },
                ],
              };
            },
          }),

        /* -------------------------------------------------
           Enable assignment
        ------------------------------------------------- */

        enableAssignment: (
          assignmentId
        ) =>
          executeMutation({
            type: "enable-assignment",

            entityId: assignmentId,

            conflictKeys: [
              getAssignmentConflictKey(
                assignmentId
              ),
            ],

            execute: async (uid) => {
              const assignment =
                await enableScheduleAssignment(
                  uid,
                  assignmentId
                );

              return {
                data: assignment,

                cacheUpdates: [
                  {
                    type: "upsert-assignment",
                    assignment,
                  },
                ],
              };
            },
          }),

        /* -------------------------------------------------
           End assignment
        ------------------------------------------------- */

        endAssignment: (
          assignmentId,
          endDate
        ) =>
          executeMutation({
            type: "end-assignment",

            entityId: assignmentId,

            conflictKeys: [
              getAssignmentConflictKey(
                assignmentId
              ),
            ],

            execute: async (uid) => {
              const assignment =
                await endScheduleAssignment(
                  uid,
                  assignmentId,
                  endDate
                );

              return {
                data: assignment,

                cacheUpdates: [
                  {
                    type: "upsert-assignment",
                    assignment,
                  },
                ],
              };
            },
          }),

        /* -------------------------------------------------
           Split assignment
        ------------------------------------------------- */

        splitAssignment: (
          assignmentId,
          effectiveDate,
          replacementTemplateId
        ) =>
          executeMutation({
            type: "split-assignment",

            entityId: assignmentId,

            dateKey: effectiveDate,

            conflictKeys: [
              getAssignmentConflictKey(
                assignmentId
              ),

              getTemplateConflictKey(
                replacementTemplateId
              ),
            ],

            execute: async (uid) => {
              const result =
                await splitScheduleAssignment(
                  uid,
                  assignmentId,
                  effectiveDate,
                  replacementTemplateId
                );

              return {
                data: result,

                cacheUpdates: [
                  {
                    type: "upsert-assignment",

                    assignment:
                      result.previousAssignment,
                  },

                  {
                    type: "upsert-assignment",

                    assignment:
                      result.futureAssignment,
                  },
                ],
              };
            },
          }),
      }),
      [executeMutation]
    );

  /* =======================================================
     Saving states
  ======================================================= */

  const creating =
    isScheduleMutationPending(
      state.mutations,
      "create-assignment"
    );

  const isAssignmentSaving = (
    assignmentId: EntityId
  ): boolean =>
    isScheduleEntitySaving(
      state.mutations,
      assignmentId
    );

  return {
    ...actions,

    creating,

    isAssignmentSaving,
  };
}