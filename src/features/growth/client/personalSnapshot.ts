import type {
  GrowthPersonalEntity,
  GrowthInterest,
  GrowthDevelopmentArea,
} from "@/types/growth/personal";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import {
  growthInterestSchema,
  growthDevelopmentAreaSchema,
} from "@/lib/validation/growth/personal";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  parseGrowthReadDocuments,
  compareGrowthReadText,
} from "./readDocuments";

import type {
  GrowthReadDocument,
} from "./readDocuments";

/* =========================================================
   Personal workspace snapshot contracts
========================================================= */

export interface GrowthPersonalReadDocuments {
  readonly interests:
    readonly GrowthReadDocument[];

  readonly developmentAreas:
    readonly GrowthReadDocument[];
}

export interface GrowthPersonalSnapshot {
  readonly interests:
    readonly GrowthInterest[];

  readonly developmentAreas:
    readonly GrowthDevelopmentArea[];
}

/* =========================================================
   Archive filter validation
========================================================= */

export function assertGrowthPersonalArchiveFilter(
  archive: GrowthArchiveFilter,
): void {
  if (
    archive !== "all" &&
    archive !== "active" &&
    archive !== "archived"
  ) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth archive filter.",
    );
  }
}

function matchesArchiveFilter(
  entity: GrowthPersonalEntity,
  archive: GrowthArchiveFilter,
): boolean {
  return (
    archive === "all" ||
    (
      archive === "active"
        ? entity.archivedAt === undefined
        : entity.archivedAt !== undefined
    )
  );
}

/* =========================================================
   Deterministic personal entity ordering
========================================================= */

function comparePersonalEntities(
  first: GrowthPersonalEntity,
  second: GrowthPersonalEntity,
): number {
  return (
    Number(second.favorite) -
      Number(first.favorite) ||
    compareGrowthReadText(
      first.normalizedTitle,
      second.normalizedTitle,
    ) ||
    compareGrowthReadText(
      first.id,
      second.id,
    )
  );
}

function preparePersonalEntities<
  Entity extends GrowthPersonalEntity,
>(
  entities: readonly Entity[],
  archive: GrowthArchiveFilter,
): Entity[] {
  return entities
    .filter((entity) =>
      matchesArchiveFilter(entity, archive),
    )
    .sort(comparePersonalEntities);
}

/* =========================================================
   Personal interest snapshots
========================================================= */

export function buildGrowthInterestsSnapshot(
  userId: string,
  documents: readonly GrowthReadDocument[],
  archive: GrowthArchiveFilter = "all",
): GrowthInterest[] {
  assertGrowthPersonalArchiveFilter(archive);

  const interests = parseGrowthReadDocuments(
    userId,
    documents,
    growthInterestSchema,
  );

  return preparePersonalEntities(
    interests,
    archive,
  );
}

/* =========================================================
   Personal development area snapshots
========================================================= */

export function buildGrowthDevelopmentAreasSnapshot(
  userId: string,
  documents: readonly GrowthReadDocument[],
  archive: GrowthArchiveFilter = "all",
): GrowthDevelopmentArea[] {
  assertGrowthPersonalArchiveFilter(archive);

  const developmentAreas =
    parseGrowthReadDocuments(
      userId,
      documents,
      growthDevelopmentAreaSchema,
    );

  return preparePersonalEntities(
    developmentAreas,
    archive,
  );
}

/* =========================================================
   Complete personal workspace snapshot
========================================================= */

/**
 * Validates both personal collections before returning
 * the combined workspace snapshot.
 *
 * Entity identifiers are collection-scoped.
 *
 * Organization and tag associations are preserved.
 * Association availability does not determine the
 * personal entity's own archive state.
 *
 * This projection does not guarantee transactional
 * isolation between independently retrieved collections.
 */
export function buildGrowthPersonalSnapshot(
  userId: string,
  documents: GrowthPersonalReadDocuments,
  archive: GrowthArchiveFilter = "all",
): GrowthPersonalSnapshot {
  assertGrowthPersonalArchiveFilter(archive);

  const interests = buildGrowthInterestsSnapshot(
    userId,
    documents.interests,
    archive,
  );

  const developmentAreas =
    buildGrowthDevelopmentAreasSnapshot(
      userId,
      documents.developmentAreas,
      archive,
    );

  return {
    interests,
    developmentAreas,
  };
}
