import type {
  GrowthSkill,
} from "@/types/growth/skills";

import type {
  SkillEditorDraft,
} from "../components/skills/skillEditorTypes";

import {
  createSkillDraft,
  sameSkillOrganization,
} from "../components/skills/skillEditorTypes";

import type {
  OrganizationHierarchy,
} from "./organizationHierarchy";

import {
  getGrowthOrganizationOptions,
  getGrowthTagOptions,
  getOrganizationReferenceKey,
} from "./organizationSelection";

import {
  getSkillDependencyCandidates,
} from "./skillDependencies";

export function getSkillEditAvailability(
  skills: readonly GrowthSkill[],
  original?: GrowthSkill,
): "current" | "changed" | "unavailable" {
  if (!original) {
    return "current";
  }

  const current = skills.find(
    (skill) => skill.id === original.id,
  );

  if (!current || current.archivedAt !== undefined) {
    return "unavailable";
  }

  return current.version === original.version
    ? "current"
    : "changed";
}

export function validateSkillEditorAssociations(
  draft: SkillEditorDraft,
  hierarchy: OrganizationHierarchy,
  skills: readonly GrowthSkill[],
  original?: GrowthSkill,
): string | null {
  const initial = createSkillDraft(original);

  if (
    draft.organization &&
    !sameSkillOrganization(
      initial.organization,
      draft.organization,
    )
  ) {
    const key = getOrganizationReferenceKey(
      draft.organization,
    );

    const available =
      getGrowthOrganizationOptions(hierarchy).some(
        (option) =>
          option.available &&
          getOrganizationReferenceKey(
            option.reference,
          ) === key,
      );

    if (!available) {
      return "Select an active organization.";
    }
  }

  const availableTags = new Set(
    getGrowthTagOptions(hierarchy)
      .filter((tag) => tag.available)
      .map((tag) => tag.id),
  );

  const initialTags = new Set(initial.tagIds);

  for (const id of draft.tagIds) {
    if (
      !initialTags.has(id) &&
      !availableTags.has(id)
    ) {
      return "A selected tag is no longer available.";
    }
  }

  const availableDependencies = new Set(
    getSkillDependencyCandidates(
      skills,
      original?.id,
    ).map((skill) => skill.id),
  );

  const initialDependencies = new Set(
    initial.dependencyIds,
  );

  for (const id of draft.dependencyIds) {
    if (
      !initialDependencies.has(id) &&
      !availableDependencies.has(id)
    ) {
      return "A selected dependency is no longer eligible.";
    }
  }

  return null;
}
