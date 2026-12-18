import type { z } from "zod";

import type {
  GrowthPersonalOperationType,
} from "@/types/growth/personalOperations";

import {
  isGrowthPersonalOperation,
} from "./personalMutations";

import {
  growthPersonalUpdateResultSchema,
  growthPersonalCreationResultSchema,
  growthPersonalLifecycleResultSchema,
} from "./personalResults";

/* =========================================================
   Personal operation result registry
========================================================= */

export const GROWTH_PERSONAL_RESULT_SCHEMAS =
  Object.freeze({
    "personal.createInterest":
      growthPersonalCreationResultSchema,

    "personal.updateInterest":
      growthPersonalUpdateResultSchema,

    "personal.archiveInterest":
      growthPersonalLifecycleResultSchema,

    "personal.restoreInterest":
      growthPersonalLifecycleResultSchema,

    "personal.createDevelopmentArea":
      growthPersonalCreationResultSchema,

    "personal.updateDevelopmentArea":
      growthPersonalUpdateResultSchema,

    "personal.archiveDevelopmentArea":
      growthPersonalLifecycleResultSchema,

    "personal.restoreDevelopmentArea":
      growthPersonalLifecycleResultSchema,
  } satisfies Record<
    GrowthPersonalOperationType,
    z.ZodType<object>
  >);

/* =========================================================
   Operation-specific result contracts
========================================================= */

export type GrowthPersonalResultFor<
  Operation extends GrowthPersonalOperationType,
> = z.output<
  (typeof GROWTH_PERSONAL_RESULT_SCHEMAS)[Operation]
>;

export type GrowthPersonalResult = {
  [Operation in GrowthPersonalOperationType]:
    GrowthPersonalResultFor<Operation>;
}[GrowthPersonalOperationType];

/* =========================================================
   Typed result schema retrieval
========================================================= */

export function getGrowthPersonalResultSchema<
  Operation extends GrowthPersonalOperationType,
>(
  operationType: Operation,
): (typeof GROWTH_PERSONAL_RESULT_SCHEMAS)[Operation] {
  return GROWTH_PERSONAL_RESULT_SCHEMAS[
    operationType
  ];
}

/* =========================================================
   Dynamic result schema lookup
========================================================= */

export function findGrowthPersonalResultSchema(
  operationType: unknown,
): z.ZodType<object> | undefined {
  if (!isGrowthPersonalOperation(operationType)) {
    return undefined;
  }

  return GROWTH_PERSONAL_RESULT_SCHEMAS[
    operationType
  ];
}
