import { z } from "zod";

import type {
  GrowthCareerOperationType,
} from "@/types/growth/careerOperations";

import {
  GROWTH_INITIAL_ENTITY_VERSION,
} from "@/config/growth";

import {
  growthEntityMutationResultSchema,
} from "./operations";

/* =========================================================
   Shared career entity mutation results
========================================================= */

export const growthCareerMutationResultSchema =
  growthEntityMutationResultSchema;

/* =========================================================
   Career entity creation results
========================================================= */

/**
 * Creation always returns a newly created entity at its
 * initial version.
 *
 * Receipt replay preserves the original creation result.
 */
export const growthCareerCreationResultSchema =
  growthCareerMutationResultSchema.refine(
    (result) =>
      result.version ===
        GROWTH_INITIAL_ENTITY_VERSION &&
      result.changed === true,
    "Career entity creation must return a changed version-one entity.",
  );

/* =========================================================
   Career entity update results
========================================================= */

/**
 * Meaningful updates advance the entity version.
 *
 * Unchanged updates preserve the existing version.
 *
 * The exact relationship between expectedVersion and
 * the resulting version is enforced during execution.
 */
export const growthCareerUpdateResultSchema =
  growthCareerMutationResultSchema.refine(
    (result) =>
      result.changed === false ||
      result.version >
        GROWTH_INITIAL_ENTITY_VERSION,
    "Changed career entity updates must advance the entity version.",
  );

/* =========================================================
   Career entity lifecycle results
========================================================= */

/**
 * Successful archive, restore, void, and historical
 * restoration operations represent meaningful changes
 * to existing entities.
 *
 * Invalid lifecycle transitions are rejected rather
 * than returned as successful no-op mutations.
 */
export const growthCareerLifecycleResultSchema =
  growthCareerMutationResultSchema.refine(
    (result) =>
      result.version >
        GROWTH_INITIAL_ENTITY_VERSION &&
      result.changed === true,
    "Career lifecycle transitions must return a changed existing entity.",
  );

/* =========================================================
   Career history result contracts
========================================================= */

/**
 * Historical mutations expose the standard entity
 * result contract.
 *
 * Revision identity, sequence, snapshot integrity,
 * and pointer consistency are enforced by the
 * transactional persistence layer.
 */
export const growthCareerHistoryCreationResultSchema =
  growthCareerCreationResultSchema;

export const growthCareerHistoryCorrectionResultSchema =
  growthCareerUpdateResultSchema;

export const growthCareerHistoryLifecycleResultSchema =
  growthCareerLifecycleResultSchema;

/* =========================================================
   Parsed career mutation result types
========================================================= */

export type GrowthCareerMutationResult =
  z.output<
    typeof growthCareerMutationResultSchema
  >;

export type GrowthCareerCreationResult =
  z.output<
    typeof growthCareerCreationResultSchema
  >;

export type GrowthCareerUpdateResult =
  z.output<
    typeof growthCareerUpdateResultSchema
  >;

export type GrowthCareerLifecycleResult =
  z.output<
    typeof growthCareerLifecycleResultSchema
  >;

/* =========================================================
   Parsed career history result types
========================================================= */

export type GrowthCareerHistoryCreationResult =
  z.output<
    typeof growthCareerHistoryCreationResultSchema
  >;

export type GrowthCareerHistoryCorrectionResult =
  z.output<
    typeof growthCareerHistoryCorrectionResultSchema
  >;

export type GrowthCareerHistoryLifecycleResult =
  z.output<
    typeof growthCareerHistoryLifecycleResultSchema
  >;


/* =========================================================
   Explicit career result registry
========================================================= */

export const GROWTH_CAREER_RESULT_SCHEMAS =
  Object.freeze({
    /* -----------------------------------------------------
       Career directions
    ----------------------------------------------------- */

    "career.createDirection":
      growthCareerCreationResultSchema,

    "career.updateDirection":
      growthCareerUpdateResultSchema,

    "career.changeDirectionStatus":
      growthCareerUpdateResultSchema,

    "career.archiveDirection":
      growthCareerLifecycleResultSchema,

    "career.restoreDirection":
      growthCareerLifecycleResultSchema,

    /* -----------------------------------------------------
       Career roles
    ----------------------------------------------------- */

    "career.createRole":
      growthCareerCreationResultSchema,

    "career.updateRole":
      growthCareerUpdateResultSchema,

    "career.archiveRole":
      growthCareerLifecycleResultSchema,

    "career.restoreRole":
      growthCareerLifecycleResultSchema,

    /* -----------------------------------------------------
       Career history
    ----------------------------------------------------- */

    "career.createHistory":
      growthCareerHistoryCreationResultSchema,

    "career.correctHistory":
      growthCareerHistoryCorrectionResultSchema,

    "career.voidHistory":
      growthCareerHistoryLifecycleResultSchema,

    "career.restoreHistory":
      growthCareerHistoryLifecycleResultSchema,
  } satisfies Record<
    GrowthCareerOperationType,
    typeof growthCareerMutationResultSchema
  >);

/* =========================================================
   Operation-specific career result contracts
========================================================= */

export type GrowthCareerResultFor<
  Operation extends GrowthCareerOperationType,
> = z.output<
  (typeof GROWTH_CAREER_RESULT_SCHEMAS)[Operation]
>;
