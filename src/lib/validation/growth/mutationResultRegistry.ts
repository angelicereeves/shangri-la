import type { z } from "zod";

import type {
  GrowthOperationType,
} from "@/types/growth/operations";

import {
  findGrowthOrganizationResultSchema,
} from "./organizationDispatch";

import {
  isGrowthSkillOperation,
} from "./skillMutations";

import {
  growthEntityMutationResultSchema,
} from "./operations";

const growthSkillCreationResultSchema =
  growthEntityMutationResultSchema.refine(
    (result) =>
      result.version === 1 &&
      result.changed === true,
    "Creation must return a changed version-one entity.",
  );

export function findGrowthMutationResultSchema(
  operationType: GrowthOperationType,
): z.ZodType<object> | undefined {
  if (isGrowthSkillOperation(operationType)) {
    if (
      operationType === "skill.createSkill" ||
      operationType === "skill.recordAssessment"
    ) {
      return growthSkillCreationResultSchema;
    }

    return growthEntityMutationResultSchema;
  }

  return findGrowthOrganizationResultSchema(
    operationType,
  );
}
