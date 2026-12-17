import type {
  GrowthSkill,
  GrowthAssessedProficiency,
} from "@/types/growth/skills";

import type {
  GrowthOrganizationReference,
} from "@/types/growth/common";

export interface SkillEditorDraft {
  title: string;
  description: string;
  organization: GrowthOrganizationReference | null;
  tagIds: string[];
  favorite: boolean;
  targetProficiency: GrowthAssessedProficiency | null;
  dependencyIds: string[];
}

export function createSkillDraft(
  skill?: GrowthSkill,
): SkillEditorDraft {
  return {
    title: skill?.title ?? "",
    description: skill?.description ?? "",
    organization: skill?.organization
      ? { ...skill.organization }
      : null,
    tagIds: [...(skill?.tagIds ?? [])],
    favorite: skill?.favorite ?? false,
    targetProficiency:
      skill?.targetProficiency ?? null,
    dependencyIds: [...(skill?.dependencyIds ?? [])],
  };
}

export function sameSkillIdentifiers(
  first: readonly string[],
  second: readonly string[],
): boolean {
  if (first.length !== second.length) {
    return false;
  }

  const sortedFirst = [...first].sort();
  const sortedSecond = [...second].sort();

  return sortedFirst.every(
    (value, index) => value === sortedSecond[index],
  );
}

export function sameSkillOrganization(
  first: GrowthOrganizationReference | null,
  second: GrowthOrganizationReference | null,
): boolean {
  if (first === null || second === null) {
    return first === second;
  }

  return (
    first.kind === second.kind &&
    first.id === second.id
  );
}

export function isSkillDraftDirty(
  initial: SkillEditorDraft,
  draft: SkillEditorDraft,
): boolean {
  return (
    initial.title !== draft.title ||
    initial.description !== draft.description ||
    initial.favorite !== draft.favorite ||
    initial.targetProficiency !==
      draft.targetProficiency ||
    !sameSkillOrganization(
      initial.organization,
      draft.organization,
    ) ||
    !sameSkillIdentifiers(
      initial.tagIds,
      draft.tagIds,
    ) ||
    !sameSkillIdentifiers(
      initial.dependencyIds,
      draft.dependencyIds,
    )
  );
}
