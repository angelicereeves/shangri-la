import "server-only";

import type {
  GrowthUpdatableOrganizationEntity,
} from "./updatePreparation";

import {
  isGrowthArchived,
} from "@/features/growth/shared/archiveState";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertCanonicalGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

/* =========================================================
   Archive candidate

   Preserve entity identity, hierarchy, presentation fields,
   ordering, and existing metadata.

   Update preparation owns version and updatedAt advancement.
========================================================= */

export function createGrowthArchiveCandidate<
  Entity extends GrowthUpdatableOrganizationEntity,
>(
  stored: Readonly<Entity>,
  timestamp: string,
): Entity {
  if (isGrowthArchived(stored)) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "The Growth entity is already archived.",
    );
  }

  assertCanonicalGrowthTimestamp(timestamp);

  return {
    ...stored,
    archivedAt: timestamp,
  };
}

/* =========================================================
   Restore candidate

   Remove only the entity's own archive timestamp.
   Ancestor availability is enforced by the mutation handler.
========================================================= */

export function createGrowthRestoreCandidate<
  Entity extends GrowthUpdatableOrganizationEntity,
>(
  stored: Readonly<Entity>,
): Entity {
  if (!isGrowthArchived(stored)) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "The Growth entity is not archived.",
    );
  }

  const candidate: Entity = {
    ...stored,
  };

  delete candidate.archivedAt;

  return candidate;
}
