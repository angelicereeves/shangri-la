import type {
  SharedScheduleTemplateContent,
} from "@/lib/validation/relationship/projections/schedule";

import {
  scheduleTemplatePayloadSchema,
  type ScheduleTemplatePayload,
} from "./scheduleTemplatePayload";

export type ScheduleTemplateFormDraft = Pick<
  SharedScheduleTemplateContent,
  "name" | "color" | "icon"
> & {
  description: string;
};

export type ScheduleTemplateFormSource = Pick<
  SharedScheduleTemplateContent,
  "name" | "description" | "color" | "icon" | "version"
>;

export type ScheduleTemplateFormValidation =
  | {
      success: true;
      dirty: false;
      payload: null;
    }
  | {
      success: true;
      dirty: true;
      payload: ScheduleTemplatePayload;
    }
  | {
      success: false;
      dirty: boolean;
      errors: string[];
    };

export function createTemplateFormDraft(
  template: ScheduleTemplateFormSource,
): ScheduleTemplateFormDraft {
  return {
    name: template.name,
    description: template.description ?? "",
    color: template.color,
    icon: template.icon,
  };
}

function normalizeColor(color: string): string {
  return /^#[0-9a-f]{6}$/i.test(color)
    ? color.toLowerCase()
    : color;
}

export function getTemplateFormChanges(
  original: ScheduleTemplateFormSource,
  draft: ScheduleTemplateFormDraft,
): ScheduleTemplatePayload["changes"] {
  const changes: ScheduleTemplatePayload["changes"] = {};

  const name = draft.name.trim();
  const description = draft.description.trim();

  if (name !== original.name.trim()) {
    changes.name = name;
  }

  if (description !== (original.description ?? "").trim()) {
    changes.description = description;
  }

  if (
    normalizeColor(draft.color) !==
    normalizeColor(original.color)
  ) {
    changes.color = draft.color;
  }

  if (draft.icon !== original.icon) {
    changes.icon = draft.icon;
  }

  return changes;
}

export function validateTemplateFormDraft(
  original: ScheduleTemplateFormSource,
  draft: ScheduleTemplateFormDraft,
  invalidColor = false,
): ScheduleTemplateFormValidation {
  const changes = getTemplateFormChanges(
    original,
    draft,
  );

  const dirty =
    invalidColor || Object.keys(changes).length > 0;

  if (invalidColor) {
    return {
      success: false,
      dirty,
      errors: ["Enter a valid template color."],
    };
  }

  if (!dirty) {
    return {
      success: true,
      dirty: false,
      payload: null,
    };
  }

  if (original.version >= Number.MAX_SAFE_INTEGER) {
    return {
      success: false,
      dirty,
      errors: ["The template version limit has been reached."],
    };
  }

  const result = scheduleTemplatePayloadSchema.safeParse({
    expectedVersion: original.version,
    changes,
  });

  if (!result.success) {
    return {
      success: false,
      dirty,
      errors: result.error.issues.map(
        (issue) => issue.message,
      ),
    };
  }

  return {
    success: true,
    dirty: true,
    payload: result.data,
  };
}
