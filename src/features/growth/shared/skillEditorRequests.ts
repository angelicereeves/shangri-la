import type { z } from "zod";

import type {
  GrowthSkill,
} from "@/types/growth/skills";

import {
  GROWTH_SKILL_REQUEST_SCHEMAS,
  growthSkillChangesSchema,
} from "@/lib/validation/growth/skillMutations";

import { generateId } from "@/lib/utils/id";

import {
  createSkillDraft,
  sameSkillIdentifiers,
  sameSkillOrganization,
  type SkillEditorDraft,
} from "../components/skills/skillEditorTypes";

type SkillChanges = z.input<
  typeof growthSkillChangesSchema
>;

export function getSkillEditableChanges(
  original: GrowthSkill,
  draft: SkillEditorDraft,
): SkillChanges {
  const initial = createSkillDraft(original);

  const changes: SkillChanges = {};

  const title = draft.title.trim();
  const description = draft.description.trim();

  if (title !== initial.title) {
    changes.title = title;
  }

  if (description !== initial.description) {
    changes.description = description || null;
  }

  if (
    !sameSkillOrganization(
      initial.organization,
      draft.organization,
    )
  ) {
    changes.organization = draft.organization;
  }

  if (
    !sameSkillIdentifiers(
      initial.tagIds,
      draft.tagIds,
    )
  ) {
    changes.tagIds = [...draft.tagIds];
  }

  if (draft.favorite !== initial.favorite) {
    changes.favorite = draft.favorite;
  }

  if (
    draft.targetProficiency !==
    initial.targetProficiency
  ) {
    changes.targetProficiency =
      draft.targetProficiency;
  }

  if (
    !sameSkillIdentifiers(
      initial.dependencyIds,
      draft.dependencyIds,
    )
  ) {
    changes.dependencyIds = [
      ...draft.dependencyIds,
    ];
  }

  return changes;
}

export function hasSkillEditableChanges(
  original: GrowthSkill,
  draft: SkillEditorDraft,
): boolean {
  return Object.keys(
    getSkillEditableChanges(original, draft),
  ).length > 0;
}

export function buildSkillCreationRequest(
  draft: SkillEditorDraft,
  operationId = generateId(),
) {
  const description = draft.description.trim();

  return GROWTH_SKILL_REQUEST_SCHEMAS[
    "skill.createSkill"
  ].safeParse({
    operationId,
    operationType: "skill.createSkill",

    payload: {
      title: draft.title.trim(),

      ...(description
        ? { description }
        : {}),

      ...(draft.organization
        ? { organization: draft.organization }
        : {}),

      tagIds: [...draft.tagIds],

      favorite: draft.favorite,

      ...(draft.targetProficiency !== null
        ? {
            targetProficiency:
              draft.targetProficiency,
          }
        : {}),

      dependencyIds: [...draft.dependencyIds],
    },
  });
}

export function buildSkillUpdateRequest(
  original: GrowthSkill,
  draft: SkillEditorDraft,
  operationId = generateId(),
) {
  return GROWTH_SKILL_REQUEST_SCHEMAS[
    "skill.updateSkill"
  ].safeParse({
    operationId,
    operationType: "skill.updateSkill",

    payload: {
      entityId: original.id,
      expectedVersion: original.version,
      changes: getSkillEditableChanges(
        original,
        draft,
      ),
    },
  });
}
