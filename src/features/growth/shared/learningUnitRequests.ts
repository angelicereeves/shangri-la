import type {
  GrowthLearningUnit,
} from "@/types/growth/learning";

import type {
  GrowthLearningUnitStatus,
} from "@/types/growth/lifecycle";

import {
  GROWTH_LEARNING_REQUEST_SCHEMAS,
  growthLearningUnitChangesSchema,
} from "@/lib/validation/growth/learningMutations";

import type { z } from "zod";

import { generateId } from "@/lib/utils/id";

export const LEARNING_UNIT_STATUS_LABELS = {
  "not-started": "Not started",
  "in-progress": "In progress",
  completed: "Completed",
} satisfies Record<GrowthLearningUnitStatus, string>;

export interface LearningUnitDraft {
  title: string;
  description: string;
  notes: string;
  order: string;
  estimatedMinutes: string;
  status: GrowthLearningUnitStatus;
}

export function createLearningUnitDraft(
  unit?: GrowthLearningUnit,
  nextOrder = 0,
): LearningUnitDraft {
  return {
    title: unit?.title ?? "",
    description: unit?.description ?? "",
    notes: unit?.notes ?? "",
    order: String(unit?.order ?? nextOrder),
    estimatedMinutes:
      unit?.estimatedDurationMs === undefined
        ? ""
        : String(unit.estimatedDurationMs / 60000),
    status: unit?.status ?? "not-started",
  };
}

export function getNextLearningUnitOrder(
  units: readonly GrowthLearningUnit[],
): number {
  return units.reduce(
    (next, unit) => Math.max(next, unit.order + 1),
    0,
  );
}

export function parseLearningUnitOrder(
  input: string,
): number | null {
  const value = input.trim();

  if (!/^\d+$/.test(value)) {
    return null;
  }

  const order = Number(value);

  return Number.isSafeInteger(order)
    ? order
    : null;
}

export function parseLearningUnitDuration(
  input: string,
): number | null {
  const value = input.trim();

  if (!/^\d+(?:\.\d+)?$/.test(value)) {
    return null;
  }

  const duration = Math.round(Number(value) * 60000);

  return Number.isSafeInteger(duration) && duration > 0
    ? duration
    : null;
}

export function isLearningUnitDraftDirty(
  initial: LearningUnitDraft,
  draft: LearningUnitDraft,
): boolean {
  return (
    initial.title !== draft.title ||
    initial.description !== draft.description ||
    initial.notes !== draft.notes ||
    initial.order !== draft.order ||
    initial.estimatedMinutes !== draft.estimatedMinutes ||
    initial.status !== draft.status
  );
}

type UnitChanges = z.input<
  typeof growthLearningUnitChangesSchema
>;

export function getLearningUnitChanges(
  original: GrowthLearningUnit,
  draft: LearningUnitDraft,
): UnitChanges {
  const initial = createLearningUnitDraft(original);
  const changes: UnitChanges = {};

  if (draft.title.trim() !== initial.title) {
    changes.title = draft.title.trim();
  }

  if (draft.description.trim() !== initial.description) {
    changes.description =
      draft.description.trim() || null;
  }

  if (draft.notes.trim() !== initial.notes) {
    changes.notes = draft.notes.trim() || null;
  }

  if (draft.order !== initial.order) {
    const order = parseLearningUnitOrder(draft.order);

    changes.order = order ?? -1;
  }

  if (draft.status !== initial.status) {
    changes.status = draft.status;
  }

  if (
    draft.estimatedMinutes !== initial.estimatedMinutes
  ) {
    changes.estimatedDurationMs =
      draft.estimatedMinutes.trim() === ""
        ? null
        : parseLearningUnitDuration(
            draft.estimatedMinutes,
          ) ?? -1;
  }

  return changes;
}

export function buildLearningUnitCreationRequest(
  learningItemId: string,
  draft: LearningUnitDraft,
  operationId = generateId(),
) {
  return GROWTH_LEARNING_REQUEST_SCHEMAS[
    "learning.createUnit"
  ].safeParse({
    operationId,
    operationType: "learning.createUnit",
    payload: {
      learningItemId,
      title: draft.title.trim(),
      description: draft.description.trim() || undefined,
      notes: draft.notes.trim() || undefined,
      order: parseLearningUnitOrder(draft.order),
      estimatedDurationMs:
        draft.estimatedMinutes.trim() === ""
          ? undefined
          : parseLearningUnitDuration(
              draft.estimatedMinutes,
            ),
    },
  });
}

export function buildLearningUnitUpdateRequest(
  original: GrowthLearningUnit,
  draft: LearningUnitDraft,
  operationId = generateId(),
) {
  return GROWTH_LEARNING_REQUEST_SCHEMAS[
    "learning.updateUnit"
  ].safeParse({
    operationId,
    operationType: "learning.updateUnit",
    payload: {
      entityId: original.id,
      expectedVersion: original.version,
      changes: getLearningUnitChanges(original, draft),
    },
  });
}

export function buildLearningUnitStatusRequest(
  original: GrowthLearningUnit,
  status: GrowthLearningUnitStatus,
  operationId = generateId(),
) {
  return GROWTH_LEARNING_REQUEST_SCHEMAS[
    "learning.updateUnit"
  ].safeParse({
    operationId,
    operationType: "learning.updateUnit",
    payload: {
      entityId: original.id,
      expectedVersion: original.version,
      changes: { status },
    },
  });
}

export function buildLearningUnitArchiveRequest(
  original: GrowthLearningUnit,
  operationId = generateId(),
) {
  return GROWTH_LEARNING_REQUEST_SCHEMAS[
    "learning.archiveUnit"
  ].safeParse({
    operationId,
    operationType: "learning.archiveUnit",
    payload: {
      entityId: original.id,
      expectedVersion: original.version,
    },
  });
}

export function buildLearningUnitRestoreRequest(
  original: GrowthLearningUnit,
  operationId = generateId(),
) {
  return GROWTH_LEARNING_REQUEST_SCHEMAS[
    "learning.restoreUnit"
  ].safeParse({
    operationId,
    operationType: "learning.restoreUnit",
    payload: {
      entityId: original.id,
      expectedVersion: original.version,
    },
  });
}
