import type {
  SharedScheduleTemplateActivity,
} from "@/lib/validation/relationship/projections/schedule";

import {
  createTimingFormDraft,
  validateTimingFormDraft,
  type ScheduleTimingFormDraft,
} from "./scheduleTimingForm";

import {
  getSharedTimingFingerprint,
} from "./scheduleTimingPayload";

import {
  getTimingStateFingerprint,
} from "../../shared/collaboration/scheduleTiming";

import {
  scheduleTemplateActivityAddPayloadSchema,
  scheduleTemplateActivityUpdatePayloadSchema,
  type ScheduleTemplateActivityAddPayload,
  type ScheduleTemplateActivityUpdatePayload,
} from "./scheduleTemplateActivityPayload";

export type ScheduleTemplateActivityFormSource = Pick<
  SharedScheduleTemplateActivity,
  | "id"
  | "title"
  | "description"
  | "category"
  | "color"
  | "icon"
  | "priority"
  | "optional"
  | "timing"
>;

export type ScheduleTemplateActivityFormDraft = Pick<
  ScheduleTemplateActivityFormSource,
  | "title"
  | "category"
  | "color"
  | "icon"
  | "priority"
  | "optional"
> & {
  description: string;
  timing: ScheduleTimingFormDraft;
};

export type ScheduleTemplateActivityAddValidation =
  | {
      success: true;
      dirty: boolean;
      payload: ScheduleTemplateActivityAddPayload;
    }
  | {
      success: false;
      dirty: boolean;
      errors: string[];
    };

export type ScheduleTemplateActivityUpdateValidation =
  | {
      success: true;
      dirty: false;
      payload: null;
    }
  | {
      success: true;
      dirty: true;
      payload: ScheduleTemplateActivityUpdatePayload;
    }
  | {
      success: false;
      dirty: boolean;
      errors: string[];
    };

export function createTemplateActivityFormDraft(
  activity?: ScheduleTemplateActivityFormSource,
): ScheduleTemplateActivityFormDraft {
  return {
    title: activity?.title ?? "",
    description: activity?.description ?? "",
    category: activity?.category ?? "routine",
    color: activity?.color ?? "emerald",
    icon: activity?.icon ?? "calendar",
    priority: activity?.priority ?? "medium",
    optional: activity?.optional ?? false,
    timing: createTimingFormDraft(activity?.timing),
  };
}

function normalizeColor(color: string): string {
  return /^#[0-9a-f]{6}$/i.test(color)
    ? color.toLowerCase()
    : color;
}

function normalizeDraft(
  draft: ScheduleTemplateActivityFormDraft,
) {
  return {
    title: draft.title.trim(),
    description: draft.description.trim(),
    category: draft.category,
    color: normalizeColor(draft.color),
    icon: draft.icon,
    priority: draft.priority,
    optional: draft.optional,
  };
}

function getTimingDraftIdentity(
  draft: ScheduleTimingFormDraft,
): string {
  const validation = validateTimingFormDraft(draft);

  if (validation.success) {
    return getTimingStateFingerprint(
      validation.timing,
    );
  }

  const activeFields =
    draft.mode === "fixed"
      ? {
          mode: draft.mode,
          startTime: draft.startTime,
          endTime: draft.endTime,
          endsNextDay: draft.endsNextDay,
        }
      : draft.mode === "flexible"
        ? {
            mode: draft.mode,
            durationMinutes: draft.durationMinutes.trim(),
          }
        : {
            mode: draft.mode,
          };

  return JSON.stringify({
    invalid: true,
    activeFields,
  });
}

export function isTemplateActivityFormDirty(
  draft: ScheduleTemplateActivityFormDraft,
  original?: ScheduleTemplateActivityFormSource,
  invalidColor = false,
): boolean {
  if (invalidColor) {
    return true;
  }

  const initial = createTemplateActivityFormDraft(
    original,
  );

  return (
    JSON.stringify(normalizeDraft(draft)) !==
      JSON.stringify(normalizeDraft(initial)) ||
    getTimingDraftIdentity(draft.timing) !==
      getTimingDraftIdentity(initial.timing)
  );
}

function isEditableVersion(version: number): boolean {
  return (
    Number.isSafeInteger(version) &&
    version > 0 &&
    version < Number.MAX_SAFE_INTEGER
  );
}

export function validateTemplateActivityAddForm(
  expectedVersion: number,
  draft: ScheduleTemplateActivityFormDraft,
  invalidColor = false,
): ScheduleTemplateActivityAddValidation {
  const dirty = isTemplateActivityFormDirty(
    draft,
    undefined,
    invalidColor,
  );

  if (invalidColor) {
    return {
      success: false,
      dirty,
      errors: ["Enter a valid activity color."],
    };
  }

  if (!isEditableVersion(expectedVersion)) {
    return {
      success: false,
      dirty,
      errors: ["The template version cannot be edited."],
    };
  }

  const timing = validateTimingFormDraft(draft.timing);

  if (!timing.success) {
    return {
      success: false,
      dirty,
      errors: timing.errors,
    };
  }

  const fields = normalizeDraft(draft);

  const result =
    scheduleTemplateActivityAddPayloadSchema.safeParse({
      expectedVersion,
      activity: {
        ...fields,
        description: fields.description || undefined,
        timing: timing.timing,
      },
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
    dirty,
    payload: result.data,
  };
}

export function validateTemplateActivityUpdateForm(
  expectedVersion: number,
  original: ScheduleTemplateActivityFormSource,
  draft: ScheduleTemplateActivityFormDraft,
  invalidColor = false,
): ScheduleTemplateActivityUpdateValidation {
  const dirty = isTemplateActivityFormDirty(
    draft,
    original,
    invalidColor,
  );

  if (invalidColor) {
    return {
      success: false,
      dirty,
      errors: ["Enter a valid activity color."],
    };
  }

  if (!dirty) {
    return {
      success: true,
      dirty: false,
      payload: null,
    };
  }

  if (!isEditableVersion(expectedVersion)) {
    return {
      success: false,
      dirty,
      errors: ["The template version cannot be edited."],
    };
  }

  const timing = validateTimingFormDraft(draft.timing);

  if (!timing.success) {
    return {
      success: false,
      dirty,
      errors: timing.errors,
    };
  }

  const fields = normalizeDraft(draft);

  const changes: ScheduleTemplateActivityUpdatePayload["changes"] =
    {};

  if (fields.title !== original.title.trim()) {
    changes.title = fields.title;
  }

  if (
    fields.description !==
    (original.description ?? "").trim()
  ) {
    changes.description = fields.description;
  }

  if (fields.category !== original.category) {
    changes.category = fields.category;
  }

  if (
    fields.color !== normalizeColor(original.color)
  ) {
    const colorResult =
      scheduleTemplateActivityAddPayloadSchema
        .shape.activity.shape.color.safeParse(fields.color);

    if (!colorResult.success) {
      return {
        success: false,
        dirty,
        errors: colorResult.error.issues.map(
          (issue) => issue.message,
        ),
      };
    }

    changes.color = colorResult.data;
  }

  if (fields.icon !== original.icon) {
    changes.icon = fields.icon;
  }

  if (fields.priority !== original.priority) {
    changes.priority = fields.priority;
  }

  if (fields.optional !== original.optional) {
    changes.optional = fields.optional;
  }

  if (
    getTimingStateFingerprint(timing.timing) !==
    getSharedTimingFingerprint(original.timing)
  ) {
    changes.timing = timing.timing;
  }

  const result =
    scheduleTemplateActivityUpdatePayloadSchema.safeParse({
      expectedVersion,
      activityId: original.id,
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
