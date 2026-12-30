import type { z } from "zod";

import {
  collaborativeTemplateUpdateSchema,
} from "../../shared/collaboration/scheduleTemplate";

import type {
  CollaborativeMutationDraft,
} from "./collaborativeRequest";

export const scheduleTemplatePayloadSchema =
  collaborativeTemplateUpdateSchema;

export type ScheduleTemplatePayload = z.input<
  typeof scheduleTemplatePayloadSchema
>;

export function createScheduleTemplateDraft(
  payload: ScheduleTemplatePayload,
): CollaborativeMutationDraft {
  return {
    operation: "template.update",
    payload: scheduleTemplatePayloadSchema.parse(payload),
  };
}
