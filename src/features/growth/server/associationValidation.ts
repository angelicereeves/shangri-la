import "server-only";

import { COLLECTIONS } from "@/config/database";

import {
  growthSkillSchema,
} from "@/lib/validation/growth/skills";

import type {
  GrowthOrganizationFields,
  GrowthOrganizationReference,
} from "@/types/growth/common";

import {
  growthTagSchema,
} from "@/lib/validation/growth/organizationDocuments";

import {
  resolveGrowthDomainHierarchy,
  resolveGrowthCategoryHierarchy,
  resolveGrowthSubcategoryHierarchy,
} from "./organization/hierarchyResolution";

import {
  evaluateGrowthHierarchyAvailability,
} from "./organization/hierarchyAvailability";

import {
  loadGrowthEntity,
} from "./entityPersistence";

import type {
  GrowthPersistenceContext,
} from "./entityPersistence";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

async function assertOrganizationAvailable(
  context: GrowthPersistenceContext,
  reference: GrowthOrganizationReference,
): Promise<void> {
  const input = {
    entityId: reference.id,
    policy: {
      purpose: "reference",
      archive: "any",
    },
  } as const;

  const hierarchy =
    reference.kind === "domain"
      ? await resolveGrowthDomainHierarchy(
          context,
          input,
        )
      : reference.kind === "category"
        ? await resolveGrowthCategoryHierarchy(
            context,
            input,
          )
        : await resolveGrowthSubcategoryHierarchy(
            context,
            input,
          );

  if (
    !evaluateGrowthHierarchyAvailability(
      hierarchy,
    ).available
  ) {
    throw new GrowthDomainError(
      "REFERENCE_ARCHIVED",
      "The selected organization hierarchy is archived.",
    );
  }
}

/**
 * Validates newly introduced associations while preserving
 * existing associations to archived organization records.
 */
export async function assertGrowthOrganizationAssociations(
  context: GrowthPersistenceContext,
  candidate: GrowthOrganizationFields,
  previous?: GrowthOrganizationFields,
): Promise<void> {
  const organization = candidate.organization;

  if (
    organization &&
    (
      organization.kind !== previous?.organization?.kind ||
      organization.id !== previous?.organization?.id
    )
  ) {
    await assertOrganizationAvailable(
      context,
      organization,
    );
  }

  const previousTags = new Set(
    previous?.tagIds ?? [],
  );

  for (const tagId of candidate.tagIds) {
    if (previousTags.has(tagId)) {
      continue;
    }

    await loadGrowthEntity(
      context,
      COLLECTIONS.GROWTH_TAGS,
      tagId,
      growthTagSchema,
      {
        purpose: "reference",
        archive: "active",
      },
    );
  }
}

/* =========================================================
   Associated skill validation
========================================================= */

export async function assertGrowthAssociatedSkills(
  context: GrowthPersistenceContext,
  skillIds: readonly string[],
  previousSkillIds: readonly string[] = [],
): Promise<void> {
  const previous = new Set(previousSkillIds);

  for (const skillId of skillIds) {
    if (previous.has(skillId)) {
      continue;
    }

    await loadGrowthEntity(
      context,
      COLLECTIONS.GROWTH_SKILLS,
      skillId,
      growthSkillSchema,
      {
        purpose: "reference",
        archive: "active",
      },
    );
  }
}
