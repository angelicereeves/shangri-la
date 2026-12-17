import type {
  GrowthSkill,
} from "@/types/growth/skills";

import {
  GROWTH_SKILL_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/skillMutations";

import { generateId } from "@/lib/utils/id";

export function buildArchiveSkillRequest(
  skill: GrowthSkill,
  operationId = generateId(),
) {
  return GROWTH_SKILL_REQUEST_SCHEMAS[
    "skill.archiveSkill"
  ].safeParse({
    operationId,
    operationType: "skill.archiveSkill",
    payload: {
      entityId: skill.id,
      expectedVersion: skill.version,
    },
  });
}

export function buildRestoreSkillRequest(
  skill: GrowthSkill,
  operationId = generateId(),
) {
  return GROWTH_SKILL_REQUEST_SCHEMAS[
    "skill.restoreSkill"
  ].safeParse({
    operationId,
    operationType: "skill.restoreSkill",
    payload: {
      entityId: skill.id,
      expectedVersion: skill.version,
    },
  });
}
