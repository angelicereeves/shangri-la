import "server-only";

import type {
  GrowthCareerDirection,
  GrowthCareerPlanningEntity,
} from "@/types/growth/career";

import type {
  GrowthCareerDirectionStatus,
} from "@/types/growth/lifecycle";

import {
  isGrowthArchived,
} from "@/features/growth/shared/archiveState";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Career planning lifecycle contracts
========================================================= */

export type GrowthCareerPlanningTransition =
  | "archive"
  | "restore";

export interface GrowthCareerPlanningChange<
  Entity extends GrowthCareerPlanningEntity,
> {
  readonly candidate: Entity;
  readonly changed: boolean;
}

/* =========================================================
   Active planning entity restrictions
========================================================= */

export function assertGrowthCareerPlanningActive(
  entity: GrowthCareerPlanningEntity,
): void {
  if (isGrowthArchived(entity)) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "An archived career entity must be restored before modification.",
    );
  }
}

/* =========================================================
   Archived planning entity restrictions
========================================================= */

export function assertGrowthCareerPlanningArchived(
  entity: GrowthCareerPlanningEntity,
): void {
  if (!isGrowthArchived(entity)) {
    throw new GrowthDomainError(
      "INVALID_TRANSITION",
      "The career entity is already active.",
    );
  }
}

/* =========================================================
   Career direction status changes
========================================================= */

/**
 * Career direction statuses are freely reversible.
 *
 * Archive visibility remains independent of operational
 * status. Archived directions must be restored before
 * their status can be modified.
 *
 * Version advancement and persistence are handled by
 * the authoritative mutation execution layer.
 */
export function applyGrowthCareerDirectionStatus(
  stored: GrowthCareerDirection,
  status: GrowthCareerDirectionStatus,
): GrowthCareerPlanningChange<GrowthCareerDirection> {
  assertGrowthCareerPlanningActive(stored);

  const candidate = structuredClone(stored);

  candidate.status = status;

  return {
    candidate,
    changed: stored.status !== status,
  };
}

/* =========================================================
   Career planning lifecycle candidates
========================================================= */

/**
 * Constructs an archive or restoration candidate without
 * modifying controlled entity metadata.
 *
 * The supplied timestamp must originate from the trusted
 * mutation execution context.
 *
 * Final document validation, timestamp enforcement,
 * concurrency and persistence remain the responsibility
 * of the authoritative execution layer.
 */
export function createGrowthCareerPlanningLifecycleCandidate<
  Entity extends GrowthCareerPlanningEntity,
>(
  stored: Entity,
  transition: GrowthCareerPlanningTransition,
  timestamp: string,
): Entity {
  switch (transition) {
    case "archive": {
      assertGrowthCareerPlanningActive(stored);

      const candidate = structuredClone(stored);

      candidate.archivedAt = timestamp;

      return candidate;
    }

    case "restore": {
      assertGrowthCareerPlanningArchived(stored);

      const candidate = structuredClone(stored);

      delete candidate.archivedAt;

      return candidate;
    }

    default:
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Unsupported career planning lifecycle transition.",
      );
  }
}
