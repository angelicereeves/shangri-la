import {
  GROWTH_SKILL_REQUEST_SCHEMAS,
  isGrowthSkillOperation,
} from "./skillMutations";

import type {
  GrowthSkillRequest,
} from "./skillMutations";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

export function readGrowthOperationType(
  value: unknown,
): unknown {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return undefined;
  }

  const descriptor =
    Object.getOwnPropertyDescriptor(
      value,
      "operationType",
    );

  if (
    descriptor === undefined ||
    !Object.hasOwn(descriptor, "value")
  ) {
    return undefined;
  }

  return descriptor.value;
}

export function parseGrowthSkillRequest(
  value: unknown,
): GrowthSkillRequest {
  const operationType =
    readGrowthOperationType(value);

  if (!isGrowthSkillOperation(operationType)) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Unsupported skill operation.",
    );
  }

  const result =
    GROWTH_SKILL_REQUEST_SCHEMAS[
      operationType
    ].safeParse(value);

  if (!result.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid skill mutation request.",
    );
  }

  return result.data;
}
