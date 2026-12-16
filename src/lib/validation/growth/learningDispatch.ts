import {
  GROWTH_LEARNING_REQUEST_SCHEMAS,
  isGrowthLearningOperation,
} from "./learningMutations";

import type {
  GrowthLearningRequest,
} from "./learningMutations";

import {
  readGrowthOperationType,
} from "./skillDispatch";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

export function parseGrowthLearningRequest(
  value: unknown,
): GrowthLearningRequest {
  const operationType =
    readGrowthOperationType(value);

  if (!isGrowthLearningOperation(operationType)) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Unsupported learning operation.",
    );
  }

  const result =
    GROWTH_LEARNING_REQUEST_SCHEMAS[
      operationType
    ].safeParse(value);

  if (!result.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid learning mutation request.",
    );
  }

  return result.data;
}
