import "server-only";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import {
  growthLearningItemSchema,
} from "@/lib/validation/growth/learning";

import {
  growthPracticeSessionSchema,
} from "@/lib/validation/growth/practice";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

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

export type GrowthPathAssociationFields = Pick<
  GrowthPath,
  "organization" | "tagIds" | "skillIds"
>;

export type GrowthPathStepAssociationFields = Pick<
  GrowthPathStep,
  "skillIds" | "learningItemIds" | "practiceSessionIds"
>;

/* =========================================================
   Associated learning item validation
========================================================= */

async function assertAssociatedLearningItems(
  context: GrowthPersistenceContext,
  learningItemIds: readonly string[],
  previousLearningItemIds: readonly string[] = [],
): Promise<void> {
  const previous = new Set(previousLearningItemIds);

  for (const learningItemId of learningItemIds) {
    if (previous.has(learningItemId)) {
      continue;
    }

    await loadGrowthEntity(
      context,
      COLLECTIONS.GROWTH_LEARNING_ITEMS,
      learningItemId,
      growthLearningItemSchema,
      {
        purpose: "reference",
        archive: "active",
      },
    );
  }
}

/* =========================================================
   Associated practice session validation
========================================================= */

async function assertAssociatedPracticeSessions(
  context: GrowthPersistenceContext,
  practiceSessionIds: readonly string[],
  previousPracticeSessionIds: readonly string[] = [],
): Promise<void> {
  const previous = new Set(previousPracticeSessionIds);

  for (const practiceSessionId of practiceSessionIds) {
    if (previous.has(practiceSessionId)) {
      continue;
    }

    const { entity } = await loadGrowthEntity(
      context,
      COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
      practiceSessionId,
      growthPracticeSessionSchema,
      {
        purpose: "reference",
        archive: "any",
      },
    );

    if (entity.status === "voided") {
      throw new GrowthDomainError(
        "INVALID_TRANSITION",
        "A voided practice session cannot be newly associated with a development path step.",
      );
    }
  }
}

/* =========================================================
   Development path association validation
========================================================= */

/**
 * Validates newly introduced path associations.
 *
 * Previous associations must originate from the
 * authoritative stored path, never from request data.
 *
 * Retained historical associations are preserved without
 * requiring their referenced entities to remain available.
 *
 * Performs transaction reads only.
 */
export async function assertGrowthPathAssociations(
  context: GrowthPersistenceContext,
  candidate: GrowthPathAssociationFields,
  previous?: GrowthPathAssociationFields,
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
}

/* =========================================================
   Development path step association validation
========================================================= */

/**
 * Validates newly introduced path step associations.
 *
 * Previous associations must originate from the
 * authoritative stored step, never from request data.
 *
 * Retained historical associations are preserved without
 * requiring their referenced entities to remain available.
 *
 * Step dependencies are intentionally excluded because
 * they are governed by path aggregate invariants.
 *
 * Performs transaction reads only.
 */
export async function assertGrowthPathStepAssociations(
  context: GrowthPersistenceContext,
  candidate: GrowthPathStepAssociationFields,
  previous?: GrowthPathStepAssociationFields,
): Promise<void> {
  await assertGrowthAssociatedSkills(
    context,
    candidate.skillIds,
    previous?.skillIds,
  );

  await assertAssociatedLearningItems(
    context,
    candidate.learningItemIds,
    previous?.learningItemIds,
  );

  await assertAssociatedPracticeSessions(
    context,
    candidate.practiceSessionIds,
    previous?.practiceSessionIds,
  );
}
