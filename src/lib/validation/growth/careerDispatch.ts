import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  readGrowthOperationType,
} from "./skillDispatch";

import {
  GROWTH_CAREER_REQUEST_SCHEMAS,
  isGrowthCareerOperation,
} from "./careerMutations";

import type {
  GrowthCareerRequest,
} from "./careerMutations";

/* =========================================================
   Career Growth mutation request dispatch
========================================================= */

export function parseGrowthCareerRequest(
  value: unknown,
): GrowthCareerRequest {
  const operationType =
    readGrowthOperationType(value);

  if (!isGrowthCareerOperation(operationType)) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Unsupported career Growth operation.",
    );
  }

  const result =
    GROWTH_CAREER_REQUEST_SCHEMAS[
      operationType
    ].safeParse(value);

  if (!result.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid career Growth mutation request.",
    );
  }

  return result.data;
}
