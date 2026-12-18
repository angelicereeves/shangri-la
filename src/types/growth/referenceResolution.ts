import type {
  GrowthEntityReference,
} from "./associations";

/* =========================================================
   Reference resolution states
========================================================= */

export const GROWTH_REFERENCE_RESOLUTION_STATES = [
  "available",
  "archived",
  "missing",
  "unavailable",
  "error",
] as const;

export type GrowthReferenceResolutionState =
  (typeof GROWTH_REFERENCE_RESOLUTION_STATES)[number];

/* =========================================================
   Reference unavailability reasons
========================================================= */

export const GROWTH_REFERENCE_UNAVAILABLE_REASONS = [
  "module-disabled",
  "integration-unavailable",
] as const;

export type GrowthReferenceUnavailableReason =
  (typeof GROWTH_REFERENCE_UNAVAILABLE_REASONS)[number];

/* =========================================================
   Reference resolution results
========================================================= */

export type GrowthReferenceResolution<
  Entity,
  Reference extends GrowthEntityReference =
    GrowthEntityReference,
> =
  | {
      state: "available";

      reference: Reference;

      entity: Entity;
    }
  | {
      state: "archived";

      reference: Reference;

      entity: Entity;
    }
  | {
      state: "missing";

      reference: Reference;
    }
  | {
      state: "unavailable";

      reference: Reference;

      reason: GrowthReferenceUnavailableReason;
    }
  | {
      state: "error";

      reference: Reference;

      retryable: boolean;
    };

/* =========================================================
   Successfully resolved references
========================================================= */

export type GrowthResolvedReference<
  Entity,
  Reference extends GrowthEntityReference =
    GrowthEntityReference,
> = Extract<
  GrowthReferenceResolution<Entity, Reference>,
  { state: "available" | "archived" }
>;
