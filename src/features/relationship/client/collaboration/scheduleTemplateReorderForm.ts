import {
  collaborativeTemplateActivityReorderSchema,
} from "../../shared/collaboration/scheduleTemplate";

import type {
  SharedScheduleTemplateActivity,
} from "@/lib/validation/relationship/projections/schedule";

type OrderableActivity = Pick<
  SharedScheduleTemplateActivity,
  "id" | "sortOrder"
>;

export type ActivityMoveDirection = "up" | "down";

export function createTemplateActivityOrder(
  activities: readonly OrderableActivity[],
): string[] {
  return [...activities]
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((activity) => activity.id);
}

export function isTemplateActivityOrderDirty(
  original: readonly string[],
  draft: readonly string[],
): boolean {
  return (
    original.length !== draft.length ||
    original.some((id, index) => id !== draft[index])
  );
}

export function moveTemplateActivity(
  order: readonly string[],
  activityId: string,
  direction: ActivityMoveDirection,
): string[] {
  const next = [...order];

  const index = next.indexOf(activityId);

  if (index === -1) {
    return next;
  }

  const targetIndex =
    direction === "up" ? index - 1 : index + 1;

  if (
    targetIndex < 0 ||
    targetIndex >= next.length
  ) {
    return next;
  }

  [next[index], next[targetIndex]] = [
    next[targetIndex],
    next[index],
  ];

  return next;
}

type ReorderPayload = {
  expectedVersion: number;
  activityIds: string[];
};

type ReorderValidation =
  | {
      success: true;
      dirty: boolean;
      payload: ReorderPayload | null;
    }
  | {
      success: false;
      dirty: boolean;
      errors: string[];
    };

export function validateTemplateActivityOrder(
  expectedVersion: number,
  original: readonly string[],
  draft: readonly string[],
): ReorderValidation {
  const dirty = isTemplateActivityOrderDirty(
    original,
    draft,
  );

  const errors: string[] = [];

  if (
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1 ||
    expectedVersion >= Number.MAX_SAFE_INTEGER
  ) {
    errors.push("The template version is unavailable.");
  }

  if (original.length < 2) {
    errors.push(
      "At least two activities are required for reordering.",
    );
  }

  const originalIds = new Set(original);
  const draftIds = new Set(draft);

  if (originalIds.size !== original.length) {
    errors.push(
      "The original activity order contains duplicate identifiers.",
    );
  }

  if (draftIds.size !== draft.length) {
    errors.push(
      "The activity order contains duplicate identifiers.",
    );
  }

  if (
    original.length !== draft.length ||
    draft.some((id) => !originalIds.has(id))
  ) {
    errors.push(
      "The activity order must contain every original activity exactly once.",
    );
  }

  const parsed =
    collaborativeTemplateActivityReorderSchema.safeParse({
      expectedVersion,
      activityIds: [...draft],
    });

  if (!parsed.success) {
    errors.push(
      ...parsed.error.issues.map((issue) => issue.message),
    );
  }

  if (errors.length > 0 || !parsed.success) {
    return {
      success: false,
      dirty,
      errors: [...new Set(errors)],
    };
  }

  return {
    success: true,
    dirty,
    payload: dirty ? parsed.data : null,
  };
}
