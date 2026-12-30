import type { z } from "zod";

import {
  collaborativeTemplateActivityAddSchema,
  collaborativeTemplateActivityUpdateSchema,
  collaborativeTemplateActivityRemoveSchema,
  collaborativeTemplateActivityReorderSchema,
} from "../../shared/collaboration/scheduleTemplate";

import type {
  CollaborativeMutationDraft,
} from "./collaborativeRequest";

export const scheduleTemplateActivityAddPayloadSchema =
  collaborativeTemplateActivityAddSchema;

export const scheduleTemplateActivityUpdatePayloadSchema =
  collaborativeTemplateActivityUpdateSchema;

export const scheduleTemplateActivityRemovePayloadSchema =
  collaborativeTemplateActivityRemoveSchema;

export const scheduleTemplateActivityReorderPayloadSchema =
  collaborativeTemplateActivityReorderSchema;

export type ScheduleTemplateActivityAddPayload = z.input<
  typeof scheduleTemplateActivityAddPayloadSchema
>;

export type ScheduleTemplateActivityUpdatePayload = z.input<
  typeof scheduleTemplateActivityUpdatePayloadSchema
>;

export type ScheduleTemplateActivityRemovePayload = z.input<
  typeof scheduleTemplateActivityRemovePayloadSchema
>;

export type ScheduleTemplateActivityReorderPayload = z.input<
  typeof scheduleTemplateActivityReorderPayloadSchema
>;

export function createScheduleTemplateActivityAddDraft(
  payload: ScheduleTemplateActivityAddPayload,
): CollaborativeMutationDraft {
  return {
    operation: "activity.add",
    payload:
      scheduleTemplateActivityAddPayloadSchema.parse(payload),
  };
}

export function createScheduleTemplateActivityUpdateDraft(
  payload: ScheduleTemplateActivityUpdatePayload,
): CollaborativeMutationDraft {
  return {
    operation: "activity.update",
    payload:
      scheduleTemplateActivityUpdatePayloadSchema.parse(payload),
  };
}

export function createScheduleTemplateActivityRemoveDraft(
  payload: ScheduleTemplateActivityRemovePayload,
): CollaborativeMutationDraft {
  return {
    operation: "activity.remove",
    payload:
      scheduleTemplateActivityRemovePayloadSchema.parse(payload),
  };
}

export function createScheduleTemplateActivityReorderDraft(
  payload: ScheduleTemplateActivityReorderPayload,
): CollaborativeMutationDraft {
  return {
    operation: "activity.reorder",
    payload:
      scheduleTemplateActivityReorderPayloadSchema.parse(payload),
  };
}
