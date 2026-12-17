import { z } from "zod";

import {
  GROWTH_INITIAL_ENTITY_VERSION,
} from "@/config/growth";

import {
  growthEntityMutationResultSchema,
} from "./operations";

/* =========================================================
   Personal entity mutation results
========================================================= */

export const growthPersonalMutationResultSchema =
  growthEntityMutationResultSchema;

/* =========================================================
   Personal entity update results
========================================================= */

export const growthPersonalUpdateResultSchema =
  growthPersonalMutationResultSchema.refine(
    (result) =>
      result.changed === false ||
      result.version > GROWTH_INITIAL_ENTITY_VERSION,
    "Changed personal entity updates must advance the entity version.",
  );

/* =========================================================
   Personal entity creation results
========================================================= */

export const growthPersonalCreationResultSchema =
  growthPersonalMutationResultSchema.refine(
    (result) =>
      result.version ===
        GROWTH_INITIAL_ENTITY_VERSION &&
      result.changed === true,
    "Personal entity creation must return a changed version-one entity.",
  );

/* =========================================================
   Personal entity lifecycle results
========================================================= */

export const growthPersonalLifecycleResultSchema =
  growthPersonalMutationResultSchema.refine(
    (result) =>
      result.version >
        GROWTH_INITIAL_ENTITY_VERSION &&
      result.changed === true,
    "Personal entity lifecycle transitions must return a changed existing entity.",
  );

/* =========================================================
   Personal mutation result types
========================================================= */

export type GrowthPersonalEntityMutationResult =
  z.output<
    typeof growthPersonalMutationResultSchema
  >;

export type GrowthPersonalCreationResult =
  z.output<
    typeof growthPersonalCreationResultSchema
  >;

export type GrowthPersonalLifecycleResult =
  z.output<
    typeof growthPersonalLifecycleResultSchema
  >;
