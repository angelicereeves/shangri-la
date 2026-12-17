import type {
  GrowthLearningItem,
} from "@/types/growth/learning";

import type { GrowthSkill } from "@/types/growth/skills";

import type {
  OrganizationHierarchy,
} from "./organizationHierarchy";

import {
  getGrowthOrganizationOptions,
  getGrowthTagOptions,
  getOrganizationReferenceKey,
} from "./organizationSelection";

import {
  createLearningDraft,
  type LearningEditorDraft,
} from "./learningEditorRequests";

export function getLearningEditAvailability(
  items: readonly GrowthLearningItem[],
  original?: GrowthLearningItem,
): "current" | "changed" | "unavailable" {
  if (!original) {
    return "current";
  }

  const current = items.find(
    (item) => item.id === original.id,
  );

  if (!current || current.archivedAt !== undefined) {
    return "unavailable";
  }

  return current.version === original.version
    ? "current"
    : "changed";
}

export function validateLearningEditorAssociations(
  draft: LearningEditorDraft,
  hierarchy: OrganizationHierarchy,
  skills: readonly GrowthSkill[],
  original?: GrowthLearningItem,
): string | null {
  const initial = createLearningDraft(original);

  if (draft.organization) {
    const selectedKey = getOrganizationReferenceKey(
      draft.organization,
    );

    const initialKey = initial.organization
      ? getOrganizationReferenceKey(initial.organization)
      : null;

    if (
      selectedKey !== initialKey &&
      !getGrowthOrganizationOptions(hierarchy).some(
        (option) =>
          option.available &&
          getOrganizationReferenceKey(option.reference) ===
            selectedKey,
      )
    ) {
      return "The selected organization is no longer available.";
    }
  }

  const availableTags = new Set(
    getGrowthTagOptions(hierarchy)
      .filter((tag) => tag.available)
      .map((tag) => tag.id),
  );

  for (const tagId of draft.tagIds) {
    if (
      !initial.tagIds.includes(tagId) &&
      !availableTags.has(tagId)
    ) {
      return "A selected tag is no longer available.";
    }
  }

  const availableSkills = new Set(
    skills
      .filter((skill) => skill.archivedAt === undefined)
      .map((skill) => skill.id),
  );

  for (const skillId of draft.skillIds) {
    if (
      !initial.skillIds.includes(skillId) &&
      !availableSkills.has(skillId)
    ) {
      return "A selected skill is no longer available.";
    }
  }

  return null;
}
