import "server-only";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthCareerDirection,
  GrowthCareerRole,
  GrowthCareerHistorySnapshot,
} from "@/types/growth/career";

import {
  growthCareerDirectionSchema,
  growthCareerRoleSchema,
} from "@/lib/validation/growth/career";

import {
  growthPathSchema,
} from "@/lib/validation/growth/paths";

import {
  loadGrowthEntity,
} from "../entityPersistence";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

import {
  assertGrowthOrganizationAssociations,
  assertGrowthAssociatedSkills,
} from "../associationValidation";

/* =========================================================
   Association contracts
========================================================= */

export type GrowthCareerDirectionAssociationFields = Pick<
  GrowthCareerDirection,
  "organization" | "tagIds" | "skillIds" | "pathIds"
>;

export type GrowthCareerRoleAssociationFields = Pick<
  GrowthCareerRole,
  "organization" | "tagIds" | "directionIds" | "skillRequirements"
>;

export type GrowthCareerHistoryAssociationFields = Pick<
  GrowthCareerHistorySnapshot,
  "organization" | "tagIds" | "directionIds" | "roleIds" | "skillIds"
>;

/* =========================================================
   Associated development paths
========================================================= */

async function assertAssociatedPaths(
  context: GrowthPersistenceContext,
  pathIds: readonly string[],
  previousPathIds: readonly string[] = [],
): Promise<void> {
  const previous = new Set(previousPathIds);

  for (const pathId of pathIds) {
    if (previous.has(pathId)) {
      continue;
    }

    await loadGrowthEntity(
      context,
      COLLECTIONS.GROWTH_PATHS,
      pathId,
      growthPathSchema,
      {
        purpose: "reference",
        archive: "active",
      },
    );
  }
}

/* =========================================================
   Associated career directions
========================================================= */

async function assertAssociatedDirections(
  context: GrowthPersistenceContext,
  directionIds: readonly string[],
  previousDirectionIds: readonly string[] = [],
): Promise<void> {
  const previous = new Set(previousDirectionIds);

  for (const directionId of directionIds) {
    if (previous.has(directionId)) {
      continue;
    }

    await loadGrowthEntity(
      context,
      COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
      directionId,
      growthCareerDirectionSchema,
      {
        purpose: "reference",
        archive: "active",
      },
    );
  }
}

/* =========================================================
   Associated career roles
========================================================= */

async function assertAssociatedRoles(
  context: GrowthPersistenceContext,
  roleIds: readonly string[],
  previousRoleIds: readonly string[] = [],
): Promise<void> {
  const previous = new Set(previousRoleIds);

  for (const roleId of roleIds) {
    if (previous.has(roleId)) {
      continue;
    }

    await loadGrowthEntity(
      context,
      COLLECTIONS.GROWTH_CAREER_ROLES,
      roleId,
      growthCareerRoleSchema,
      {
        purpose: "reference",
        archive: "active",
      },
    );
  }
}

/* =========================================================
   Career direction associations
========================================================= */

/**
 * Validates newly introduced associations.
 *
 * Previous associations must originate from the
 * authoritative stored entity.
 *
 * Performs transaction reads only.
 */
export async function assertGrowthCareerDirectionAssociations(
  context: GrowthPersistenceContext,
  candidate: GrowthCareerDirectionAssociationFields,
  previous?: GrowthCareerDirectionAssociationFields,
): Promise<void> {
  await assertGrowthOrganizationAssociations(
    context,
    candidate,
    previous,
  );

  await assertGrowthAssociatedSkills(
    context,
    candidate.skillIds,
    previous?.skillIds,
  );

  await assertAssociatedPaths(
    context,
    candidate.pathIds,
    previous?.pathIds,
  );
}

/* =========================================================
   Career role associations
========================================================= */

export async function assertGrowthCareerRoleAssociations(
  context: GrowthPersistenceContext,
  candidate: GrowthCareerRoleAssociationFields,
  previous?: GrowthCareerRoleAssociationFields,
): Promise<void> {
  await assertGrowthOrganizationAssociations(
    context,
    candidate,
    previous,
  );

  await assertAssociatedDirections(
    context,
    candidate.directionIds,
    previous?.directionIds,
  );

  await assertGrowthAssociatedSkills(
    context,
    candidate.skillRequirements.map(
      (requirement) => requirement.skillId,
    ),
    previous?.skillRequirements.map(
      (requirement) => requirement.skillId,
    ),
  );
}

/* =========================================================
   Career history associations
========================================================= */

export async function assertGrowthCareerHistoryAssociations(
  context: GrowthPersistenceContext,
  candidate: GrowthCareerHistoryAssociationFields,
  previous?: GrowthCareerHistoryAssociationFields,
): Promise<void> {
  await assertGrowthOrganizationAssociations(
    context,
    candidate,
    previous,
  );

  await assertAssociatedDirections(
    context,
    candidate.directionIds,
    previous?.directionIds,
  );

  await assertAssociatedRoles(
    context,
    candidate.roleIds,
    previous?.roleIds,
  );

  await assertGrowthAssociatedSkills(
    context,
    candidate.skillIds,
    previous?.skillIds,
  );
}
