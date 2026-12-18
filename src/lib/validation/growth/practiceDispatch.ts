import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  readGrowthOperationType,
} from "./skillDispatch";

import {
  GROWTH_PRACTICE_REQUEST_SCHEMAS,
  isGrowthPracticeOperation,
} from "./practiceMutations";

import type {
  GrowthPracticeRequest,
} from "./practiceMutations";

export function parseGrowthPracticeRequest(
  value: unknown,
): GrowthPracticeRequest {
  const operationType =
    readGrowthOperationType(value);

  if (!isGrowthPracticeOperation(operationType)) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid practice operation.",
    );
  }

  const result =
    GROWTH_PRACTICE_REQUEST_SCHEMAS[
      operationType
    ].safeParse(value);

  if (!result.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid practice mutation request.",
    );
  }

  return result.data;
}
