import type {
  GrowthCareerDirection,
  GrowthCareerRole,
  GrowthCareerPlanningEntity,
  GrowthCareerSkillRequirement,
} from "@/types/growth/career";

import type {
  GrowthOrganizationReference,
} from "@/types/growth/common";

import {
  GROWTH_CAREER_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/careerMutations";

import { generateId } from "@/lib/utils/id";

export interface CareerPlanningDraft {
  title: string;
  description: string;
  notes: string;
  organization: GrowthOrganizationReference | null;
  tagIds: string[];
  favorite: boolean;
}

export interface CareerDirectionDraft
  extends CareerPlanningDraft {
  motivation: string;
  desiredOutcome: string;
  skillIds: string[];
  pathIds: string[];
  targetDate: string;
}

export interface CareerRoleDraft
  extends CareerPlanningDraft {
  responsibilities: string;
  qualifications: string;
  directionIds: string[];
  skillRequirements: GrowthCareerSkillRequirement[];
}

export function createCareerPlanningDraft(
  original?: GrowthCareerPlanningEntity,
): CareerPlanningDraft {
  return {
    title: original?.title ?? "",
    description: original?.description ?? "",
    notes: original?.notes ?? "",
    organization: original?.organization ?? null,
    tagIds: [...(original?.tagIds ?? [])],
    favorite: original?.favorite ?? false,
  };
}

export function createCareerDirectionDraft(
  original?: GrowthCareerDirection,
): CareerDirectionDraft {
  return {
    ...createCareerPlanningDraft(original),
    motivation: original?.motivation ?? "",
    desiredOutcome: original?.desiredOutcome ?? "",
    skillIds: [...(original?.skillIds ?? [])],
    pathIds: [...(original?.pathIds ?? [])],
    targetDate: original?.targetDate ?? "",
  };
}

export function createCareerRoleDraft(
  original?: GrowthCareerRole,
): CareerRoleDraft {
  return {
    ...createCareerPlanningDraft(original),
    responsibilities: original?.responsibilities ?? "",
    qualifications: original?.qualifications ?? "",
    directionIds: [...(original?.directionIds ?? [])],
    skillRequirements:
      original?.skillRequirements.map(
        requirement => ({ ...requirement }),
      ) ?? [],
  };
}

export function sameCareerIds(
  first: readonly string[],
  second: readonly string[],
): boolean {
  return JSON.stringify([...first].sort()) ===
    JSON.stringify([...second].sort());
}

function sameOrganization(
  first: GrowthOrganizationReference | null,
  second: GrowthOrganizationReference | null,
): boolean {
  return first?.kind === second?.kind &&
    first?.id === second?.id;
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

function normalizeRequirements(
  requirements: readonly GrowthCareerSkillRequirement[],
) {
  return requirements.map(requirement => ({
    skillId: requirement.skillId,
    requiredProficiency: requirement.requiredProficiency,
    notes: optionalText(requirement.notes ?? ""),
  }));
}

function planningCreation(draft: CareerPlanningDraft) {
  return {
    title: draft.title.trim(),
    description: optionalText(draft.description),
    notes: optionalText(draft.notes),
    organization: draft.organization ?? undefined,
    tagIds: draft.tagIds,
    favorite: draft.favorite,
  };
}

function planningChanges(
  original: GrowthCareerPlanningEntity,
  draft: CareerPlanningDraft,
) {
  return {
    title: original.title === draft.title.trim()
      ? undefined
      : draft.title.trim(),

    description: changedText(
      original.description,
      draft.description,
    ),

    notes: changedText(original.notes, draft.notes),

    organization: sameOrganization(
      original.organization ?? null,
      draft.organization,
    )
      ? undefined
      : draft.organization,

    tagIds: changedIds(original.tagIds, draft.tagIds),

    favorite: original.favorite === draft.favorite
      ? undefined
      : draft.favorite,
  };
}

export function getCareerDirectionChanges(
  original: GrowthCareerDirection,
  draft: CareerDirectionDraft,
) {
  return {
    ...planningChanges(original, draft),

    motivation: changedText(
      original.motivation,
      draft.motivation,
    ),

    desiredOutcome: changedText(
      original.desiredOutcome,
      draft.desiredOutcome,
    ),

    skillIds: changedIds(
      original.skillIds,
      draft.skillIds,
    ),

    pathIds: changedIds(
      original.pathIds,
      draft.pathIds,
    ),

    targetDate: changedText(
      original.targetDate,
      draft.targetDate,
    ),
  };
}

export function getCareerRoleChanges(
  original: GrowthCareerRole,
  draft: CareerRoleDraft,
) {
  const requirements = normalizeRequirements(
    draft.skillRequirements,
  );

  return {
    ...planningChanges(original, draft),

    responsibilities: changedText(
      original.responsibilities,
      draft.responsibilities,
    ),

    qualifications: changedText(
      original.qualifications,
      draft.qualifications,
    ),

    directionIds: changedIds(
      original.directionIds,
      draft.directionIds,
    ),

    skillRequirements:
      JSON.stringify(
        normalizeRequirements(original.skillRequirements),
      ) === JSON.stringify(requirements)
        ? undefined
        : requirements,
  };
}

export function hasCareerChanges(
  changes: object,
): boolean {
  return Object.values(changes).some(
    value => value !== undefined,
  );
}

export function buildCreateCareerDirectionRequest(
  draft: CareerDirectionDraft,
  operationId = generateId(),
) {
  return GROWTH_CAREER_REQUEST_SCHEMAS[
    "career.createDirection"
  ].safeParse({
    operationId,
    operationType: "career.createDirection",
    payload: {
      ...planningCreation(draft),
      motivation: optionalText(draft.motivation),
      desiredOutcome: optionalText(draft.desiredOutcome),
      skillIds: draft.skillIds,
      pathIds: draft.pathIds,
      targetDate: optionalText(draft.targetDate),
    },
  });
}

export function buildUpdateCareerDirectionRequest(
  original: GrowthCareerDirection,
  draft: CareerDirectionDraft,
  operationId = generateId(),
) {
  return GROWTH_CAREER_REQUEST_SCHEMAS[
    "career.updateDirection"
  ].safeParse({
    operationId,
    operationType: "career.updateDirection",
    payload: {
      entityId: original.id,
      expectedVersion: original.version,
      changes: getCareerDirectionChanges(original, draft),
    },
  });
}

export function buildCreateCareerRoleRequest(
  draft: CareerRoleDraft,
  operationId = generateId(),
) {
  return GROWTH_CAREER_REQUEST_SCHEMAS[
    "career.createRole"
  ].safeParse({
    operationId,
    operationType: "career.createRole",
    payload: {
      ...planningCreation(draft),
      responsibilities: optionalText(draft.responsibilities),
      qualifications: optionalText(draft.qualifications),
      directionIds: draft.directionIds,
      skillRequirements: normalizeRequirements(
        draft.skillRequirements,
      ),
    },
  });
}

export function buildUpdateCareerRoleRequest(
  original: GrowthCareerRole,
  draft: CareerRoleDraft,
  operationId = generateId(),
) {
  return GROWTH_CAREER_REQUEST_SCHEMAS[
    "career.updateRole"
  ].safeParse({
    operationId,
    operationType: "career.updateRole",
    payload: {
      entityId: original.id,
      expectedVersion: original.version,
      changes: getCareerRoleChanges(original, draft),
    },
  });
}

export function buildCareerDirectionStatusRequest(
  original: GrowthCareerDirection,
  status: GrowthCareerDirection["status"],
  operationId = generateId(),
) {
  return GROWTH_CAREER_REQUEST_SCHEMAS[
    "career.changeDirectionStatus"
  ].safeParse({
    operationId,
    operationType: "career.changeDirectionStatus",
    payload: {
      entityId: original.id,
      expectedVersion: original.version,
      status,
    },
  });
}

export function buildCareerDirectionLifecycleRequest(
  original: GrowthCareerDirection,
  operationId = generateId(),
) {
  const payload = {
    entityId: original.id,
    expectedVersion: original.version,
  };

  if (original.archivedAt !== undefined) {
    return GROWTH_CAREER_REQUEST_SCHEMAS[
      "career.restoreDirection"
    ].safeParse({
      operationId,
      operationType: "career.restoreDirection",
      payload,
    });
  }

  return GROWTH_CAREER_REQUEST_SCHEMAS[
    "career.archiveDirection"
  ].safeParse({
    operationId,
    operationType: "career.archiveDirection",
    payload,
  });
}

export function buildCareerRoleLifecycleRequest(
  original: GrowthCareerRole,
  operationId = generateId(),
) {
  const payload = {
    entityId: original.id,
    expectedVersion: original.version,
  };

  if (original.archivedAt !== undefined) {
    return GROWTH_CAREER_REQUEST_SCHEMAS[
      "career.restoreRole"
    ].safeParse({
      operationId,
      operationType: "career.restoreRole",
      payload,
    });
  }

  return GROWTH_CAREER_REQUEST_SCHEMAS[
    "career.archiveRole"
  ].safeParse({
    operationId,
    operationType: "career.archiveRole",
    payload,
  });
}
