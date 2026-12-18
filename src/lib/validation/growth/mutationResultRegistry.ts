import {
  isGrowthPracticeOperation,
} from "./practiceMutations";

import type { z } from "zod";

import type {
  GrowthOperationType,
} from "@/types/growth/operations";

import {
  findGrowthOrganizationResultSchema,
} from "./organizationDispatch";

import {
  findGrowthPathResultSchema,
} from "./pathResultRegistry";

import {
  findGrowthPersonalResultSchema,
} from "./personalResultRegistry";

import {
  findGrowthCareerResultSchema,
} from "./careerResultRegistry";

import {
  isGrowthSkillOperation,
} from "./skillMutations";

import {
  isGrowthLearningOperation,
} from "./learningMutations";

import {
  growthEntityMutationResultSchema,
} from "./operations";

const growthEntityCreationResultSchema =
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
      return growthEntityCreationResultSchema;
    }

    return growthEntityMutationResultSchema;
  }

  if (isGrowthPracticeOperation(operationType)) {
    return (
      operationType === "practice.recordSession" ||
      operationType === "practice.startTimer" ||
      operationType === "practice.finishTimer"
    )
      ? growthEntityCreationResultSchema
      : growthEntityMutationResultSchema;
  }

  if (isGrowthLearningOperation(operationType)) {
    if (
      operationType === "learning.createItem" ||
      operationType === "learning.createUnit"
    ) {
      return growthEntityCreationResultSchema;
    }

    return growthEntityMutationResultSchema;
  }

  const pathResultSchema =
    findGrowthPathResultSchema(operationType);

  if (pathResultSchema) {
    return pathResultSchema;
  }

  const personalResultSchema =
    findGrowthPersonalResultSchema(operationType);

  if (personalResultSchema) {
    return personalResultSchema;
  }

  const careerResultSchema =
    findGrowthCareerResultSchema(operationType);

  if (careerResultSchema) {
    return careerResultSchema;
  }

  return findGrowthOrganizationResultSchema(
    operationType,
  );
}
