import {
  GROWTH_CAREER_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/careerMutations";

import { generateId } from "@/lib/utils/id";

import type {
  GrowthCareerDate,
  GrowthCareerExperienceType,
  GrowthCareerHistory,
} from "@/types/growth/career";

import type {
  GrowthOrganizationReference,
} from "@/types/growth/common";

import { sameCareerIds } from "./careerEditorRequests";

export interface CareerHistoryDraft {
  title: string;
  organizationName: string;
  experienceType: GrowthCareerExperienceType;
  location: string;
  startDate: GrowthCareerDate | null;
  endDate: GrowthCareerDate | null;
  isCurrent: boolean;
  description: string;
  responsibilities: string;
  accomplishments: string;
  notes: string;
  organization: GrowthOrganizationReference | null;
  tagIds: string[];
  directionIds: string[];
  roleIds: string[];
  skillIds: string[];
}

export function createCareerHistoryDraft(
  original?: GrowthCareerHistory,
): CareerHistoryDraft {
  return {
    title: original?.title ?? "",
    organizationName: original?.organizationName ?? "",
    experienceType: original?.experienceType ?? "employment",
    location: original?.location ?? "",
    startDate: original?.startDate ?? null,
    endDate: original?.endDate ?? null,
    isCurrent: original?.isCurrent ?? false,
    description: original?.description ?? "",
    responsibilities: original?.responsibilities ?? "",
    accomplishments: original?.accomplishments ?? "",
    notes: original?.notes ?? "",
    organization: original?.organization ?? null,
    tagIds: [...(original?.tagIds ?? [])],
    directionIds: [...(original?.directionIds ?? [])],
    roleIds: [...(original?.roleIds ?? [])],
    skillIds: [...(original?.skillIds ?? [])],
  };
}

function optionalText(value: string) {
  return value.trim() || undefined;
}

function changedText(
  original: string | undefined,
  next: string,
) {
  const value = optionalText(next);

  return original === value
    ? undefined
    : value ?? null;
}

function changedIds(
  original: readonly string[],
  next: string[],
) {
  return sameCareerIds(original, next)
    ? undefined
    : next;
}

function sameDate(
  first: GrowthCareerDate | null,
  second: GrowthCareerDate | null,
) {
  return first?.precision === second?.precision &&
    first?.value === second?.value;
}

export function getCareerHistoryCreation(
  draft: CareerHistoryDraft,
) {
  return {
    title: draft.title.trim(),
    organizationName: optionalText(draft.organizationName),
    experienceType: draft.experienceType,
    location: optionalText(draft.location),
    startDate: draft.startDate ?? undefined,
    endDate: draft.isCurrent
      ? undefined
      : draft.endDate ?? undefined,
    isCurrent: draft.isCurrent,
    description: optionalText(draft.description),
    responsibilities: optionalText(draft.responsibilities),
    accomplishments: optionalText(draft.accomplishments),
    notes: optionalText(draft.notes),
    organization: draft.organization ?? undefined,
    tagIds: draft.tagIds,
    directionIds: draft.directionIds,
    roleIds: draft.roleIds,
    skillIds: draft.skillIds,
  };
}

export function getCareerHistoryChanges(
  original: GrowthCareerHistory,
  draft: CareerHistoryDraft,
) {
  const endDate = draft.isCurrent
    ? null
    : draft.endDate;

  return {
    title: original.title === draft.title.trim()
      ? undefined
      : draft.title.trim(),

    organizationName: changedText(
      original.organizationName,
      draft.organizationName,
    ),

    experienceType:
      original.experienceType === draft.experienceType
        ? undefined
        : draft.experienceType,

    location: changedText(
      original.location,
      draft.location,
    ),

    startDate: sameDate(
      original.startDate ?? null,
      draft.startDate,
    )
      ? undefined
      : draft.startDate,

    endDate: sameDate(
      original.endDate ?? null,
      endDate,
    )
      ? undefined
      : endDate,

    isCurrent: original.isCurrent === draft.isCurrent
      ? undefined
      : draft.isCurrent,

    description: changedText(
      original.description,
      draft.description,
    ),

    responsibilities: changedText(
      original.responsibilities,
      draft.responsibilities,
    ),

    accomplishments: changedText(
      original.accomplishments,
      draft.accomplishments,
    ),

    notes: changedText(
      original.notes,
      draft.notes,
    ),

    organization:
      original.organization?.kind === draft.organization?.kind &&
      original.organization?.id === draft.organization?.id
        ? undefined
        : draft.organization,

    tagIds: changedIds(
      original.tagIds,
      draft.tagIds,
    ),

    directionIds: changedIds(
      original.directionIds,
      draft.directionIds,
    ),

    roleIds: changedIds(
      original.roleIds,
      draft.roleIds,
    ),

    skillIds: changedIds(
      original.skillIds,
      draft.skillIds,
    ),
  };
}

export function isCareerHistoryDraftDirty(
  initial: CareerHistoryDraft,
  draft: CareerHistoryDraft,
): boolean {
  function normalize(value: CareerHistoryDraft) {
    return {
      ...getCareerHistoryCreation(value),
      tagIds: [...value.tagIds].sort(),
      directionIds: [...value.directionIds].sort(),
      roleIds: [...value.roleIds].sort(),
      skillIds: [...value.skillIds].sort(),
    };
  }

  return JSON.stringify(normalize(initial)) !==
    JSON.stringify(normalize(draft));
}

export function buildCreateCareerHistoryRequest(
  draft: CareerHistoryDraft,
  reason = "",
  operationId = generateId(),
) {
  return GROWTH_CAREER_REQUEST_SCHEMAS[
    "career.createHistory"
  ].safeParse({
    operationId,
    operationType: "career.createHistory",
    payload: {
      ...getCareerHistoryCreation(draft),
      reason: optionalText(reason),
    },
  });
}

export function buildCorrectCareerHistoryRequest(
  original: GrowthCareerHistory,
  draft: CareerHistoryDraft,
  reason = "",
  operationId = generateId(),
) {
  return GROWTH_CAREER_REQUEST_SCHEMAS[
    "career.correctHistory"
  ].safeParse({
    operationId,
    operationType: "career.correctHistory",
    payload: {
      entityId: original.id,
      expectedVersion: original.version,
      changes: getCareerHistoryChanges(original, draft),
      reason: optionalText(reason),
    },
  });
}

export function buildCareerHistoryLifecycleRequest(
  original: GrowthCareerHistory,
  reason = "",
  operationId = generateId(),
) {
  const payload = {
    entityId: original.id,
    expectedVersion: original.version,
    reason: optionalText(reason),
  };

  if (original.status === "voided") {
    return GROWTH_CAREER_REQUEST_SCHEMAS[
      "career.restoreHistory"
    ].safeParse({
      operationId,
      operationType: "career.restoreHistory",
      payload,
    });
  }

  return GROWTH_CAREER_REQUEST_SCHEMAS[
    "career.voidHistory"
  ].safeParse({
    operationId,
    operationType: "career.voidHistory",
    payload,
  });
}
