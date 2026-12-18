import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  readGrowthOperationType,
} from "./skillDispatch";

import {
  GROWTH_PERSONAL_REQUEST_SCHEMAS,
  isGrowthPersonalOperation,
} from "./personalMutations";

import type {
  GrowthPersonalRequest,
} from "./personalMutations";

/* =========================================================
   Personal Growth mutation request dispatch
========================================================= */

export function parseGrowthPersonalRequest(
  value: unknown,
): GrowthPersonalRequest {
  const operationType =
    readGrowthOperationType(value);

  if (!isGrowthPersonalOperation(operationType)) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Unsupported personal Growth operation.",
    );
  }

  const result =
    GROWTH_PERSONAL_REQUEST_SCHEMAS[
      operationType
    ].safeParse(value);

  if (!result.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid personal Growth mutation request.",
    );
  }

  return result.data;
}
