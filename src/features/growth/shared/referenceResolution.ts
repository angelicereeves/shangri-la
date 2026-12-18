import type {
  GrowthEntityReference,
} from "@/types/growth/associations";

import type {
  GrowthReferenceResolution,
  GrowthResolvedReference,
} from "@/types/growth/referenceResolution";

/**
 * Historical references may resolve to archived records.
 */
export function hasGrowthResolvedReference<
  Entity,
  Reference extends GrowthEntityReference,
>(
  resolution: GrowthReferenceResolution<Entity, Reference>,
): resolution is GrowthResolvedReference<Entity, Reference> {
  return (
    resolution.state === "available" ||
    resolution.state === "archived"
  );
}

/**
 * Only active, available records are eligible for new
 * associations at the reference-resolution level.
 *
 * Mutation handlers must independently verify ownership,
 * entity compatibility and current archive state.
 */
export function canSelectGrowthReference<
  Entity,
  Reference extends GrowthEntityReference,
>(
  resolution: GrowthReferenceResolution<Entity, Reference>,
): boolean {
  return resolution.state === "available";
}
