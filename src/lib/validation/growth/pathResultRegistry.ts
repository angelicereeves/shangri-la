import type { z } from "zod";

import type {
  GrowthPathOperationType,
} from "@/types/growth/pathOperations";

import {
  isGrowthPathOperation,
} from "./pathMutations";

import {
  growthPathMutationResultSchema,
  growthPathCreationResultSchema,
  growthPathStepMutationResultSchema,
  growthPathStepCreationResultSchema,
} from "./pathResults";

/* =========================================================
   Development path operation result registry
========================================================= */

export const GROWTH_PATH_RESULT_SCHEMAS =
  Object.freeze({
    "path.createPath":
      growthPathCreationResultSchema,

    "path.updatePath":
      growthPathMutationResultSchema,

    "path.setStatus":
      growthPathMutationResultSchema,

    "path.archivePath":
      growthPathMutationResultSchema,

    "path.restorePath":
      growthPathMutationResultSchema,

    "path.createStep":
      growthPathStepCreationResultSchema,

    "path.updateStep":
      growthPathStepMutationResultSchema,

    "path.setStepStatus":
      growthPathStepMutationResultSchema,

    "path.archiveStep":
      growthPathStepMutationResultSchema,

    "path.restoreStep":
      growthPathStepMutationResultSchema,

    "path.reorderStep":
      growthPathStepMutationResultSchema,

    "path.setStepDependencies":
      growthPathStepMutationResultSchema,
  } satisfies Record<
    GrowthPathOperationType,
    z.ZodType<object>
  >);

/* =========================================================
   Operation-specific result contracts
========================================================= */

export type GrowthPathResultFor<
  Operation extends GrowthPathOperationType,
> = z.output<
  (typeof GROWTH_PATH_RESULT_SCHEMAS)[Operation]
>;

export type GrowthPathResult = {
  [Operation in GrowthPathOperationType]:
    GrowthPathResultFor<Operation>;
}[GrowthPathOperationType];

/* =========================================================
   Operation-specific schema retrieval
========================================================= */

export function getGrowthPathResultSchema<
  Operation extends GrowthPathOperationType,
>(
  operationType: Operation,
): (typeof GROWTH_PATH_RESULT_SCHEMAS)[Operation] {
  return GROWTH_PATH_RESULT_SCHEMAS[operationType];
}

/* =========================================================
   Dynamic result schema lookup
========================================================= */

export function findGrowthPathResultSchema(
  operationType: unknown,
): z.ZodType<object> | undefined {
  if (!isGrowthPathOperation(operationType)) {
    return undefined;
  }

  return GROWTH_PATH_RESULT_SCHEMAS[operationType];
}
