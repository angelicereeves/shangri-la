import type { z } from "zod";

import type {
  GrowthLearningItem,
  GrowthLearningItemType,
  GrowthLearningProgressMode,
} from "@/types/growth/learning";

import type {
  GrowthOrganizationReference,
} from "@/types/growth/common";

import {
  GROWTH_LEARNING_REQUEST_SCHEMAS,
  growthLearningItemChangesSchema,
} from "@/lib/validation/growth/learningMutations";

import { generateId } from "@/lib/utils/id";

export interface LearningEditorDraft {
  title: string;
  description: string;
  type: GrowthLearningItemType;
  provider: string;
  url: string;
  notes: string;
  organization: GrowthOrganizationReference | null;
  tagIds: string[];
  skillIds: string[];
  favorite: boolean;
  targetCompletionDate: string;
  progressMode: GrowthLearningProgressMode;
}

export function createLearningDraft(
  item?: GrowthLearningItem,
): LearningEditorDraft {
  return {
    title: item?.title ?? "",
    description: item?.description ?? "",
    type: item?.type ?? "course",
    provider: item?.provider ?? "",
    url: item?.url ?? "",
    notes: item?.notes ?? "",
    organization: item?.organization
      ? { ...item.organization }
      : null,
    tagIds: [...(item?.tagIds ?? [])],
    skillIds: [...(item?.skillIds ?? [])],
    favorite: item?.favorite ?? false,
    targetCompletionDate:
      item?.targetCompletionDate ?? "",
    progressMode: item?.progressMode ?? "manual",
  };
}

function sameIdentifiers(
  first: readonly string[],
  second: readonly string[],
): boolean {
  if (first.length !== second.length) {
    return false;
  }

  const sortedFirst = [...first].sort();
  const sortedSecond = [...second].sort();

  return sortedFirst.every(
    (id, index) => id === sortedSecond[index],
  );
}

function sameOrganization(
  first: GrowthOrganizationReference | null,
  second: GrowthOrganizationReference | null,
): boolean {
  return (
    first?.kind === second?.kind &&
    first?.id === second?.id
  );
}

export function isLearningDraftDirty(
  initial: LearningEditorDraft,
  draft: LearningEditorDraft,
): boolean {
  return (
    initial.title !== draft.title ||
    initial.description !== draft.description ||
    initial.type !== draft.type ||
    initial.provider !== draft.provider ||
    initial.url !== draft.url ||
    initial.notes !== draft.notes ||
    initial.favorite !== draft.favorite ||
    initial.targetCompletionDate !==
      draft.targetCompletionDate ||
    initial.progressMode !== draft.progressMode ||
    !sameOrganization(
      initial.organization,
      draft.organization,
    ) ||
    !sameIdentifiers(initial.tagIds, draft.tagIds) ||
    !sameIdentifiers(initial.skillIds, draft.skillIds)
  );
}

type LearningChanges = z.input<
  typeof growthLearningItemChangesSchema
>;

export function getLearningEditableChanges(
  original: GrowthLearningItem,
  draft: LearningEditorDraft,
): LearningChanges {
  const initial = createLearningDraft(original);
  const changes: LearningChanges = {};

  if (draft.title.trim() !== initial.title) {
    changes.title = draft.title.trim();
  }

  if (draft.type !== initial.type) {
    changes.type = draft.type;
  }

  if (draft.favorite !== initial.favorite) {
    changes.favorite = draft.favorite;
  }

  const optionalFields = [
    "description",
    "provider",
    "url",
    "notes",
    "targetCompletionDate",
  ] as const;

  for (const field of optionalFields) {
    const value = draft[field].trim();

    if (value !== initial[field]) {
      changes[field] = value || null;
    }
  }

  if (
    !sameOrganization(
      initial.organization,
      draft.organization,
    )
  ) {
    changes.organization = draft.organization
      ? { ...draft.organization }
      : null;
  }

  if (!sameIdentifiers(initial.tagIds, draft.tagIds)) {
    changes.tagIds = [...draft.tagIds];
  }

  if (
    !sameIdentifiers(initial.skillIds, draft.skillIds)
  ) {
    changes.skillIds = [...draft.skillIds];
  }

  return changes;
}

export function hasLearningEditableChanges(
  original: GrowthLearningItem,
  draft: LearningEditorDraft,
): boolean {
  return Object.keys(
    getLearningEditableChanges(original, draft),
  ).length > 0;
}

export function buildLearningCreationRequest(
  draft: LearningEditorDraft,
  operationId = generateId(),
) {
  return GROWTH_LEARNING_REQUEST_SCHEMAS[
    "learning.createItem"
  ].safeParse({
    operationId,
    operationType: "learning.createItem",
    payload: {
      title: draft.title.trim(),
      description: draft.description.trim() || undefined,
      type: draft.type,
      provider: draft.provider.trim() || undefined,
      url: draft.url.trim() || undefined,
      notes: draft.notes.trim() || undefined,
      organization: draft.organization ?? undefined,
      tagIds: [...draft.tagIds],
      skillIds: [...draft.skillIds],
      favorite: draft.favorite,
      targetCompletionDate:
        draft.targetCompletionDate || undefined,
      progressMode: draft.progressMode,
    },
  });
}

export function buildLearningUpdateRequest(
  original: GrowthLearningItem,
  draft: LearningEditorDraft,
  operationId = generateId(),
) {
  return GROWTH_LEARNING_REQUEST_SCHEMAS[
    "learning.updateItem"
  ].safeParse({
    operationId,
    operationType: "learning.updateItem",
    payload: {
      entityId: original.id,
      expectedVersion: original.version,
      changes: getLearningEditableChanges(
        original,
        draft,
      ),
    },
  });
}
