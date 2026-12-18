import type { GrowthPath } from "@/types/growth/paths";
import type { GrowthOrganizationReference } from "@/types/growth/common";

import {
  GROWTH_PATH_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/pathMutations";

import { generateId } from "@/lib/utils/id";

export interface PathDraft {
  title: string;
  description: string;
  notes: string;
  organization: GrowthOrganizationReference | null;
  tagIds: string[];
  skillIds: string[];
  favorite: boolean;
  targetCompletionDate: string;
}

export function createPathDraft(path?: GrowthPath): PathDraft {
  return {
    title: path?.title ?? "",
    description: path?.description ?? "",
    notes: path?.notes ?? "",
    organization: path?.organization
      ? { ...path.organization }
      : null,
    tagIds: [...(path?.tagIds ?? [])],
    skillIds: [...(path?.skillIds ?? [])],
    favorite: path?.favorite ?? false,
    targetCompletionDate: path?.targetCompletionDate ?? "",
  };
}

function sameIds(
  first: readonly string[],
  second: readonly string[],
): boolean {
  const left = [...first].sort();
  const right = [...second].sort();

  return (
    left.length === right.length &&
    left.every((id, index) => id === right[index])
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

export function isPathDraftDirty(
  initial: PathDraft,
  draft: PathDraft,
): boolean {
  return (
    initial.title !== draft.title ||
    initial.description !== draft.description ||
    initial.notes !== draft.notes ||
    initial.favorite !== draft.favorite ||
    initial.targetCompletionDate !== draft.targetCompletionDate ||
    !sameOrganization(initial.organization, draft.organization) ||
    !sameIds(initial.tagIds, draft.tagIds) ||
    !sameIds(initial.skillIds, draft.skillIds)
  );
}

export function buildCreatePathRequest(
  draft: PathDraft,
  operationId = generateId(),
) {
  return GROWTH_PATH_REQUEST_SCHEMAS["path.createPath"].safeParse({
    operationId,
    operationType: "path.createPath",
    payload: {
      title: draft.title.trim(),
      description: draft.description.trim() || undefined,
      notes: draft.notes.trim() || undefined,
      organization: draft.organization ?? undefined,
      tagIds: [...draft.tagIds],
      skillIds: [...draft.skillIds],
      favorite: draft.favorite,
      targetCompletionDate:
        draft.targetCompletionDate || undefined,
    },
  });
}

export function getPathChanges(
  original: GrowthPath,
  draft: PathDraft,
) {
  const initial = createPathDraft(original);

  return {
    ...(draft.title.trim() !== initial.title
      ? { title: draft.title.trim() }
      : {}),

    ...(draft.description.trim() !== initial.description
      ? { description: draft.description.trim() || null }
      : {}),

    ...(draft.notes.trim() !== initial.notes
      ? { notes: draft.notes.trim() || null }
      : {}),

    ...(!sameOrganization(initial.organization, draft.organization)
      ? { organization: draft.organization }
      : {}),

    ...(!sameIds(initial.tagIds, draft.tagIds)
      ? { tagIds: [...draft.tagIds] }
      : {}),

    ...(!sameIds(initial.skillIds, draft.skillIds)
      ? { skillIds: [...draft.skillIds] }
      : {}),

    ...(draft.favorite !== initial.favorite
      ? { favorite: draft.favorite }
      : {}),

    ...(draft.targetCompletionDate !== initial.targetCompletionDate
      ? {
          targetCompletionDate:
            draft.targetCompletionDate || null,
        }
      : {}),
  };
}

export function buildUpdatePathRequest(
  original: GrowthPath,
  draft: PathDraft,
  operationId = generateId(),
) {
  return GROWTH_PATH_REQUEST_SCHEMAS["path.updatePath"].safeParse({
    operationId,
    operationType: "path.updatePath",
    payload: {
      entityId: original.id,
      expectedVersion: original.version,
      changes: getPathChanges(original, draft),
    },
  });
}
