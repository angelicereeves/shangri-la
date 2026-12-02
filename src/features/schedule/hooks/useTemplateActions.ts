"use client";

import { useMemo } from "react";

import { useSchedule } from "@/hooks/useSchedule";

import {
  createScheduleTemplate,
  saveScheduleTemplateDraft,
  updateScheduleTemplate,
  duplicateScheduleTemplate,
  archiveScheduleTemplate,
  restoreScheduleTemplate,
} from "@/services/scheduleTemplateService";

import {
  getTemplateConflictKey,
} from "@/features/schedule/utils/mutations";

import {
  isScheduleEntitySaving,
  isScheduleMutationPending,
} from "@/features/schedule/utils/scheduleState";

import type {
  EntityId,
} from "@/types/common";

import type {
  ScheduleTemplate,
  CreateScheduleTemplateInput,
  UpdateScheduleTemplateInput,
} from "@/types/schedule";

/* =========================================================
   Template actions
========================================================= */

export interface ScheduleTemplateActions {
  createTemplate: (
    input: CreateScheduleTemplateInput
  ) => Promise<ScheduleTemplate>;

  saveTemplateDraft: (
    templateId: EntityId,
    input: CreateScheduleTemplateInput,
    expectedVersion: number
  ) => Promise<ScheduleTemplate>;

  updateTemplate: (
    templateId: EntityId,
    changes: UpdateScheduleTemplateInput
  ) => Promise<ScheduleTemplate>;

  duplicateTemplate: (
    templateId: EntityId,
    name?: string
  ) => Promise<ScheduleTemplate>;

  archiveTemplate: (
    templateId: EntityId
  ) => Promise<ScheduleTemplate>;

  restoreTemplate: (
    templateId: EntityId
  ) => Promise<ScheduleTemplate>;
}

/* =========================================================
   Hook result
========================================================= */

export interface UseTemplateActionsResult
  extends ScheduleTemplateActions {
  creating: boolean;

  isTemplateSaving: (
    templateId: EntityId
  ) => boolean;
}

/* =========================================================
   Template actions hook
========================================================= */

export function useTemplateActions():
  UseTemplateActionsResult {
  const {
    state,
    executeMutation,
  } = useSchedule();

  const actions = useMemo<ScheduleTemplateActions>(
    () => ({
      /* ---------------------------------------------------
         Create template
      --------------------------------------------------- */

      createTemplate: (input) =>
        executeMutation({
          type: "create-template",

          conflictKeys: [
            "templates:create",
          ],

          execute: async (uid) => {
            const template =
              await createScheduleTemplate(
                uid,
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

      /* ---------------------------------------------------
         Update template
      --------------------------------------------------- */

      saveTemplateDraft: (templateId, input, expectedVersion) =>
        executeMutation({
          type: "update-template",
          entityId: templateId,
          conflictKeys: [getTemplateConflictKey(templateId)],
          execute: async (uid) => {
            const template = await saveScheduleTemplateDraft(
              uid, templateId, input, expectedVersion
            );
            return {
              data: template,
              cacheUpdates: [{ type: "upsert-template", template }],
            };
          },
        }),

      updateTemplate: (
        templateId,
        changes
      ) =>
        executeMutation({
          type: "update-template",

          entityId: templateId,

          conflictKeys: [
            getTemplateConflictKey(
              templateId
            ),
          ],

          execute: async (uid) => {
            const template =
              await updateScheduleTemplate(
                uid,
                templateId,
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

      /* ---------------------------------------------------
         Duplicate template
      --------------------------------------------------- */

      duplicateTemplate: (
        templateId,
        name
      ) =>
        executeMutation({
          type: "duplicate-template",

          entityId: templateId,

          conflictKeys: [
            getTemplateConflictKey(
              templateId
            ),
          ],

          execute: async (uid) => {
            const template =
              await duplicateScheduleTemplate(
                uid,
                templateId,
                name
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

      /* ---------------------------------------------------
         Archive template
      --------------------------------------------------- */

      archiveTemplate: (templateId) =>
        executeMutation({
          type: "archive-template",

          entityId: templateId,

          conflictKeys: [
            getTemplateConflictKey(
              templateId
            ),
          ],

          execute: async (uid) => {
            const template =
              await archiveScheduleTemplate(
                uid,
                templateId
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

      /* ---------------------------------------------------
         Restore template
      --------------------------------------------------- */

      restoreTemplate: (templateId) =>
        executeMutation({
          type: "restore-template",

          entityId: templateId,

          conflictKeys: [
            getTemplateConflictKey(
              templateId
            ),
          ],

          execute: async (uid) => {
            const template =
              await restoreScheduleTemplate(
                uid,
                templateId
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
     Saving states
  ======================================================= */

  const creating =
    isScheduleMutationPending(
      state.mutations,
      "create-template"
    );

  const isTemplateSaving = (
    templateId: EntityId
  ): boolean =>
    isScheduleEntitySaving(
      state.mutations,
      templateId
    );

  return {
    ...actions,

    creating,

    isTemplateSaving,
  };
}