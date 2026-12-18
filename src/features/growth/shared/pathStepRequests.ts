import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import {
  GROWTH_PATH_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/pathMutations";

import { generateId } from "@/lib/utils/id";

export interface PathStepDraft {
  title: string;
  description: string;
  notes: string;
  targetCompletionDate: string;
  dependencyIds: string[];
  skillIds: string[];
  learningItemIds: string[];
  practiceSessionIds: string[];
}

export function createPathStepDraft(
  step?: GrowthPathStep,
): PathStepDraft {
  return {
    title: step?.title ?? "",
    description: step?.description ?? "",
    notes: step?.notes ?? "",
    targetCompletionDate: step?.targetCompletionDate ?? "",
    dependencyIds: [...(step?.dependencyIds ?? [])],
    skillIds: [...(step?.skillIds ?? [])],
    learningItemIds: [...(step?.learningItemIds ?? [])],
    practiceSessionIds: [...(step?.practiceSessionIds ?? [])],
  };
}

export function samePathStepIds(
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

export function getPathStepChanges(
  original: GrowthPathStep,
  draft: PathStepDraft,
) {
  const initial = createPathStepDraft(original);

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

    ...(draft.targetCompletionDate !== initial.targetCompletionDate
      ? {
          targetCompletionDate:
            draft.targetCompletionDate || null,
        }
      : {}),

    ...(!samePathStepIds(initial.skillIds, draft.skillIds)
      ? { skillIds: [...draft.skillIds] }
      : {}),

    ...(!samePathStepIds(initial.learningItemIds, draft.learningItemIds)
      ? { learningItemIds: [...draft.learningItemIds] }
      : {}),

    ...(!samePathStepIds(initial.practiceSessionIds, draft.practiceSessionIds)
      ? { practiceSessionIds: [...draft.practiceSessionIds] }
      : {}),
  };
}

export function isPathStepDraftDirty(
  initial: PathStepDraft,
  draft: PathStepDraft,
): boolean {
  return (
    initial.title !== draft.title ||
    initial.description !== draft.description ||
    initial.notes !== draft.notes ||
    initial.targetCompletionDate !== draft.targetCompletionDate ||
    !samePathStepIds(initial.dependencyIds, draft.dependencyIds) ||
    !samePathStepIds(initial.skillIds, draft.skillIds) ||
    !samePathStepIds(initial.learningItemIds, draft.learningItemIds) ||
    !samePathStepIds(initial.practiceSessionIds, draft.practiceSessionIds)
  );
}

export function getPathParentExpectation(path: GrowthPath) {
  return {
    pathId: path.id,
    expectedPathVersion: path.version,
  };
}

export function getPathStepExpectation(
  path: GrowthPath,
  step: GrowthPathStep,
) {
  return {
    ...getPathParentExpectation(path),
    entityId: step.id,
    expectedVersion: step.version,
  };
}

export function buildCreatePathStepRequest(
  path: GrowthPath,
  draft: PathStepDraft,
  operationId = generateId(),
) {
  return GROWTH_PATH_REQUEST_SCHEMAS["path.createStep"].safeParse({
    operationId,
    operationType: "path.createStep",
    payload: {
      ...getPathParentExpectation(path),
      title: draft.title.trim(),
      description: draft.description.trim() || undefined,
      notes: draft.notes.trim() || undefined,
      targetCompletionDate: draft.targetCompletionDate || undefined,
      dependencyIds: [...draft.dependencyIds],
      skillIds: [...draft.skillIds],
      learningItemIds: [...draft.learningItemIds],
      practiceSessionIds: [...draft.practiceSessionIds],
    },
  });
}

export function buildUpdatePathStepRequest(
  path: GrowthPath,
  original: GrowthPathStep,
  draft: PathStepDraft,
  operationId = generateId(),
) {
  return GROWTH_PATH_REQUEST_SCHEMAS["path.updateStep"].safeParse({
    operationId,
    operationType: "path.updateStep",
    payload: {
      ...getPathStepExpectation(path, original),
      changes: getPathStepChanges(original, draft),
    },
  });
}

export function buildPathStepDependenciesRequest(
  path: GrowthPath,
  step: GrowthPathStep,
  dependencyIds: string[],
  operationId = generateId(),
) {
  return GROWTH_PATH_REQUEST_SCHEMAS["path.setStepDependencies"].safeParse({
    operationId,
    operationType: "path.setStepDependencies",
    payload: {
      ...getPathStepExpectation(path, step),
      dependencyIds,
    },
  });
}

export function buildPathStatusRequest(
  path: GrowthPath,
  status: GrowthPath["status"],
  operationId = generateId(),
) {
  return GROWTH_PATH_REQUEST_SCHEMAS["path.setStatus"].safeParse({
    operationId,
    operationType: "path.setStatus",
    payload: {
      entityId: path.id,
      expectedVersion: path.version,
      status,
    },
  });
}

export function buildPathStepStatusRequest(
  path: GrowthPath,
  step: GrowthPathStep,
  status: GrowthPathStep["status"],
  operationId = generateId(),
) {
  return GROWTH_PATH_REQUEST_SCHEMAS["path.setStepStatus"].safeParse({
    operationId,
    operationType: "path.setStepStatus",
    payload: {
      ...getPathStepExpectation(path, step),
      status,
    },
  });
}

export function buildPathStepArchiveRequest(
  path: GrowthPath,
  step: GrowthPathStep,
  operationId = generateId(),
) {
  return GROWTH_PATH_REQUEST_SCHEMAS["path.archiveStep"].safeParse({
    operationId,
    operationType: "path.archiveStep",
    payload: getPathStepExpectation(path, step),
  });
}

export function buildPathStepRestoreRequest(
  path: GrowthPath,
  step: GrowthPathStep,
  operationId = generateId(),
) {
  return GROWTH_PATH_REQUEST_SCHEMAS["path.restoreStep"].safeParse({
    operationId,
    operationType: "path.restoreStep",
    payload: getPathStepExpectation(path, step),
  });
}

export function buildPathStepReorderRequest(
  path: GrowthPath,
  step: GrowthPathStep,
  order: number,
  operationId = generateId(),
) {
  return GROWTH_PATH_REQUEST_SCHEMAS["path.reorderStep"].safeParse({
    operationId,
    operationType: "path.reorderStep",
    payload: {
      ...getPathStepExpectation(path, step),
      order,
    },
  });
}
