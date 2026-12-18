import {
  getDocsFromServer,
  query,
  where,
} from "firebase/firestore";

import { COLLECTIONS } from "@/config/database";

import {
  growthCollection,
} from "@/lib/firebase/growthReferences";

import {
  growthUserIdSchema,
  growthEntityIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  throwIfRequestCancelled,
} from "@/lib/utils/requestCancellation";

import type {
  RequestCancellationOptions,
} from "@/lib/utils/requestCancellation";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import type {
  GrowthSkill,
  GrowthSkillAssessment,
  GrowthSkillAssessmentRevision,
} from "@/types/growth/skills";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthSkillArchiveFilter,
  assertGrowthAssessmentRevisionConsistency,
  buildGrowthSkillsSnapshot,
  buildGrowthSkillAssessmentSnapshot,
  buildGrowthSkillRevisionSnapshot,
} from "./skillSnapshot";

export interface GrowthSkillsReadOptions
  extends RequestCancellationOptions {
  readonly archive?: GrowthArchiveFilter;
}

function validateUserId(userId: string): void {
  if (!growthUserIdSchema.safeParse(userId).success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth user identifier.",
    );
  }
}

function validateEntityId(entityId: string): void {
  if (!growthEntityIdSchema.safeParse(entityId).success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth entity identifier.",
    );
  }
}

export async function readGrowthSkills(
  userId: string,
  options: GrowthSkillsReadOptions = {},
): Promise<GrowthSkill[]> {
  const {
    archive = "all",
    signal,
  } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  assertGrowthSkillArchiveFilter(archive);

  const snapshot = await getDocsFromServer(
    growthCollection(
      userId,
      COLLECTIONS.GROWTH_SKILLS,
    ),
  );

  throwIfRequestCancelled(signal);

  const result = buildGrowthSkillsSnapshot(
    userId,
    snapshot.docs.map((document) => ({
      id: document.id,
      data: document.data(),
    })),
    archive,
  );

  throwIfRequestCancelled(signal);

  return result;
}

export async function readGrowthSkillAssessments(
  userId: string,
  skillId: string,
  options: RequestCancellationOptions = {},
): Promise<GrowthSkillAssessment[]> {
  const { signal } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  validateEntityId(skillId);

  const reference = query(
    growthCollection(
      userId,
      COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
    ),
    where("skillId", "==", skillId),
  );

  const snapshot =
    await getDocsFromServer(reference);

  throwIfRequestCancelled(signal);

  const result =
    buildGrowthSkillAssessmentSnapshot(
      userId,
      skillId,
      snapshot.docs.map((document) => ({
        id: document.id,
        data: document.data(),
      })),
    );

  throwIfRequestCancelled(signal);

  return result;
}

export interface GrowthSkillRevisionReadOptions
  extends RequestCancellationOptions {
  readonly assessment?: GrowthSkillAssessment;
}

export async function readGrowthSkillAssessmentRevisions(
  userId: string,
  assessmentId: string,
  options: GrowthSkillRevisionReadOptions = {},
): Promise<GrowthSkillAssessmentRevision[]> {
  const { signal } = options;

  throwIfRequestCancelled(signal);

  validateUserId(userId);
  validateEntityId(assessmentId);

  if (
    options.assessment &&
    (
      options.assessment.id !== assessmentId ||
      options.assessment.userId !== userId
    )
  ) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Assessment does not match the requested history.",
    );
  }

  const reference = query(
    growthCollection(
      userId,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    ),
    where("entityType", "==", "skill-assessment"),
    where("entityId", "==", assessmentId),
  );

  const snapshot =
    await getDocsFromServer(reference);

  throwIfRequestCancelled(signal);

  const result = buildGrowthSkillRevisionSnapshot(
    userId,
    assessmentId,
    snapshot.docs.map((document) => ({
      id: document.id,
      data: document.data(),
    })),
  );

  if (options.assessment) {
    assertGrowthAssessmentRevisionConsistency(
      options.assessment,
      result,
    );
  }

  throwIfRequestCancelled(signal);

  return result;
}
