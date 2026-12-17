import type { z } from "zod";

import type {
  GrowthCareerOperationType,
} from "@/types/growth/careerOperations";

import {
  isGrowthCareerOperation,
} from "./careerMutations";

import {
  GROWTH_CAREER_RESULT_SCHEMAS,
} from "./careerResults";

/* =========================================================
   Career result registry exports
========================================================= */

export {
  GROWTH_CAREER_RESULT_SCHEMAS,
} from "./careerResults";

export type {
  GrowthCareerResultFor,
} from "./careerResults";

/* =========================================================
   Complete career result union
========================================================= */

export type GrowthCareerResult = {
  [Operation in GrowthCareerOperationType]:
    z.output<
      (typeof GROWTH_CAREER_RESULT_SCHEMAS)[Operation]
    >;
}[GrowthCareerOperationType];

/* =========================================================
   Typed result schema retrieval
========================================================= */

export function getGrowthCareerResultSchema<
  Operation extends GrowthCareerOperationType,
>(
  operationType: Operation,
): (typeof GROWTH_CAREER_RESULT_SCHEMAS)[Operation] {
  return GROWTH_CAREER_RESULT_SCHEMAS[
    operationType
  ];
}

/* =========================================================
   Dynamic result schema lookup
========================================================= */

export function findGrowthCareerResultSchema(
  operationType: unknown,
): z.ZodType<object> | undefined {
  if (!isGrowthCareerOperation(operationType)) {
    return undefined;
  }

  return GROWTH_CAREER_RESULT_SCHEMAS[
    operationType
  ];
}
