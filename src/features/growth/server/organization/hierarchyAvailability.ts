import "server-only";

import type {
  GrowthDomain,
  GrowthCategory,
  GrowthOrganizationEntity,
  GrowthTag,
} from "@/types/growth/organization";

import type {
  GrowthArchiveState,
} from "@/types/growth/lifecycle";

import {
  getGrowthArchiveState,
  isGrowthArchived,
} from "@/features/growth/shared/archiveState";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import type {
  GrowthResolvedOrganizationHierarchy,
} from "./hierarchyResolution";

/* =========================================================
   Effective availability contracts
========================================================= */

export interface GrowthArchivedAncestor {
  readonly kind: "domain" | "category";

  readonly entityId: string;
}

export interface GrowthOrganizationAvailability {
  readonly available: boolean;

  readonly ownState: GrowthArchiveState;

  readonly effectiveState: GrowthArchiveState;

  readonly ancestorsAvailable: boolean;

  readonly archivedAncestors:
    readonly GrowthArchivedAncestor[];
}

/* =========================================================
   Shared availability evaluation
========================================================= */

function evaluateAvailability(
  entity: Readonly<
    GrowthOrganizationEntity | GrowthTag
  >,
  ancestors: readonly Readonly<
    GrowthDomain | GrowthCategory
  >[],
): GrowthOrganizationAvailability {
  const ownState = getGrowthArchiveState(entity);

  const archivedAncestors = ancestors
    .filter(isGrowthArchived)
    .map((ancestor) => ({
      kind: ancestor.kind,
      entityId: ancestor.id,
    }));

  const ancestorsAvailable =
    archivedAncestors.length === 0;

  const available =
    ownState === "active" &&
    ancestorsAvailable;

  return {
    available,

    ownState,

    effectiveState:
      available ? "active" : "archived",

    ancestorsAvailable,

    archivedAncestors,
  };
}

/* =========================================================
   Organization hierarchy availability
========================================================= */

export function evaluateGrowthHierarchyAvailability(
  hierarchy: GrowthResolvedOrganizationHierarchy,
): GrowthOrganizationAvailability {
  switch (hierarchy.kind) {
    case "domain":
      return evaluateAvailability(
        hierarchy.domain.entity,
        [],
      );

    case "category":
      return evaluateAvailability(
        hierarchy.category.entity,
        [
          hierarchy.domain.entity,
        ],
      );

    case "subcategory":
      return evaluateAvailability(
        hierarchy.subcategory.entity,
        [
          hierarchy.domain.entity,
          hierarchy.category.entity,
        ],
      );

    default:
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Invalid resolved Growth organization hierarchy.",
      );
  }
}

/* =========================================================
   Independent tag availability
========================================================= */

export function evaluateGrowthTagAvailability(
  tag: Readonly<GrowthTag>,
): GrowthOrganizationAvailability {
  return evaluateAvailability(
    tag,
    [],
  );
}
