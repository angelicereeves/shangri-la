import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  readGrowthOperationType,
} from "./skillDispatch";

import {
  GROWTH_PATH_REQUEST_SCHEMAS,
  isGrowthPathOperation,
} from "./pathMutations";

import type {
  GrowthPathRequest,
} from "./pathMutations";

/* =========================================================
   Development path mutation request dispatch
========================================================= */

export function parseGrowthPathRequest(
  value: unknown,
): GrowthPathRequest {
  const operationType =
    readGrowthOperationType(value);

  if (!isGrowthPathOperation(operationType)) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Unsupported development path operation.",
    );
  }

  const result =
    GROWTH_PATH_REQUEST_SCHEMAS[
      operationType
    ].safeParse(value);

  if (!result.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid development path mutation request.",
    );
  }

  return result.data;
}
