import { z } from "zod";

import {
  growthEntityIdSchema,
  growthEntityVersionSchema,
} from "./primitives";

import {
  growthEntityMutationResultSchema,
} from "./operations";

/* =========================================================
   Development path mutation results
========================================================= */

export const growthPathMutationResultSchema =
  growthEntityMutationResultSchema;

export const growthPathCreationResultSchema =
  growthPathMutationResultSchema.refine(
    (result) =>
      result.version === 1 &&
      result.changed === true,
    "Development path creation must return a changed version-one entity.",
  );

/* =========================================================
   Development path step mutation results
========================================================= */

export const growthPathStepMutationResultSchema =
  z.strictObject({
    ...growthEntityMutationResultSchema.shape,

    pathId:
      growthEntityIdSchema,

    pathVersion:
      growthEntityVersionSchema,
  });

export const growthPathStepCreationResultSchema =
  growthPathStepMutationResultSchema.refine(
    (result) =>
      result.version === 1 &&
      result.changed === true,
    "Development path step creation must return a changed version-one entity.",
  );

/* =========================================================
   Parsed mutation result contracts
========================================================= */

export type GrowthPathMutationResult =
  z.output<typeof growthPathMutationResultSchema>;

export type GrowthPathCreationResult =
  z.output<typeof growthPathCreationResultSchema>;

export type GrowthPathStepMutationResult =
  z.output<typeof growthPathStepMutationResultSchema>;

export type GrowthPathStepCreationResult =
  z.output<typeof growthPathStepCreationResultSchema>;
