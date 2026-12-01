"use client";

import { useMemo } from "react";

import { useSchedule } from "@/hooks/useSchedule";

import {
  addTemplateActivity,
  updateTemplateActivity,
  removeTemplateActivity,
  duplicateTemplateActivity,
  reorderTemplateActivities,
} from "@/services/scheduleTemplateService";

import {
  getTemplateConflictKey,
} from "@/features/schedule/utils/mutations";

import {
  isScheduleEntitySaving,
} from "@/features/schedule/utils/scheduleState";

import type {
  EntityId,
} from "@/types/common";

import type {
  ScheduleTemplate,
  CreateScheduleActivityInput,
  UpdateScheduleActivityInput,
} from "@/types/schedule";

/* =========================================================
   Template activity actions
========================================================= */

export interface ScheduleTemplateActivityActions {
  addActivity: (
    templateId: EntityId,
    input: CreateScheduleActivityInput
  ) => Promise<ScheduleTemplate>;

  updateActivity: (
    templateId: EntityId,
    activityId: EntityId,
    changes: UpdateScheduleActivityInput
  ) => Promise<ScheduleTemplate>;

  removeActivity: (
    templateId: EntityId,
    activityId: EntityId
  ) => Promise<ScheduleTemplate>;

  duplicateActivity: (
    templateId: EntityId,
    activityId: EntityId
  ) => Promise<ScheduleTemplate>;

  reorderActivities: (
    templateId: EntityId,
    activityIds: EntityId[]
  ) => Promise<ScheduleTemplate>;
}

/* =========================================================
   Hook result
========================================================= */

export interface UseTemplateActivityActionsResult
  extends ScheduleTemplateActivityActions {
  isTemplateSaving: (
    templateId: EntityId
  ) => boolean;
}

/* =========================================================
   Template activity actions hook
========================================================= */

export function useTemplateActivityActions():
  UseTemplateActivityActionsResult {
  const {
    state,
    executeMutation,
  } = useSchedule();

  const actions =
    useMemo<ScheduleTemplateActivityActions>(
      () => ({
        /* -------------------------------------------------
           Add activity
        ------------------------------------------------- */

        addActivity: (
          templateId,
          input
        ) =>
          executeMutation({
            type: "add-template-activity",

            entityId: templateId,

            conflictKeys: [
              getTemplateConflictKey(
                templateId
              ),
            ],

            execute: async (uid) => {
              const template =
                await addTemplateActivity(
                  uid,
                  templateId,
                  input
                );

              return {
                data: template,

                cacheUpdates: [
                  {
                    type: "upsert-template",
                    template,
                  },
                ],
              };
            },
          }),

        /* -------------------------------------------------
           Update activity
        ------------------------------------------------- */

        updateActivity: (
          templateId,
          activityId,
          changes
        ) =>
          executeMutation({
            type: "update-template-activity",

            entityId: templateId,

            conflictKeys: [
              getTemplateConflictKey(
                templateId
              ),
            ],

            execute: async (uid) => {
              const template =
                await updateTemplateActivity(
                  uid,
                  templateId,
                  activityId,
                  changes
                );

              return {
                data: template,

                cacheUpdates: [
                  {
                    type: "upsert-template",
                    template,
                  },
                ],
              };
            },
          }),

        /* -------------------------------------------------
           Remove activity
        ------------------------------------------------- */

        removeActivity: (
          templateId,
          activityId
        ) =>
          executeMutation({
            type: "remove-template-activity",

            entityId: templateId,

            conflictKeys: [
              getTemplateConflictKey(
                templateId
              ),
            ],

            execute: async (uid) => {
              const template =
                await removeTemplateActivity(
                  uid,
                  templateId,
                  activityId
                );

              return {
                data: template,

                cacheUpdates: [
                  {
                    type: "upsert-template",
                    template,
                  },
                ],
              };
            },
          }),

        /* -------------------------------------------------
           Duplicate activity
        ------------------------------------------------- */

        duplicateActivity: (
          templateId,
          activityId
        ) =>
          executeMutation({
            type: "duplicate-template-activity",

            entityId: templateId,

            conflictKeys: [
              getTemplateConflictKey(
                templateId
              ),
            ],

            execute: async (uid) => {
              const template =
                await duplicateTemplateActivity(
                  uid,
                  templateId,
                  activityId
                );

              return {
                data: template,

                cacheUpdates: [
                  {
                    type: "upsert-template",
                    template,
                  },
                ],
              };
            },
          }),

        /* -------------------------------------------------
           Reorder activities
        ------------------------------------------------- */

        reorderActivities: (
          templateId,
          activityIds
        ) =>
          executeMutation({
            type: "reorder-template-activities",

            entityId: templateId,

            conflictKeys: [
              getTemplateConflictKey(
                templateId
              ),
            ],

            execute: async (uid) => {
              const template =
                await reorderTemplateActivities(
                  uid,
                  templateId,
                  activityIds
                );

              return {
                data: template,

                cacheUpdates: [
                  {
                    type: "upsert-template",
                    template,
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

  const isTemplateSaving = (
    templateId: EntityId
  ): boolean =>
    isScheduleEntitySaving(
      state.mutations,
      templateId
    );

  return {
    ...actions,

    isTemplateSaving,
  };
}