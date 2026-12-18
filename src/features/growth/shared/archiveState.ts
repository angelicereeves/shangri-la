import type {
  GrowthArchivableFields,
} from "@/types/growth/common";

import type {
  GrowthArchiveState,
} from "@/types/growth/lifecycle";

/**
 * Archive visibility is derived from the archive timestamp.
 * It is independent of an entity's operational lifecycle.
 *
 * Persisted timestamps must be validated before reaching
 * this presentation and domain utility.
 */
export function getGrowthArchiveState(
  entity: GrowthArchivableFields,
): GrowthArchiveState {
  return entity.archivedAt === undefined
    ? "active"
    : "archived";
}

export function isGrowthArchived(
  entity: GrowthArchivableFields,
): boolean {
  return getGrowthArchiveState(entity) === "archived";
}

export function isGrowthActive(
  entity: GrowthArchivableFields,
): boolean {
  return getGrowthArchiveState(entity) === "active";
}
