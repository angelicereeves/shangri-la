import "server-only";

import { isDeepStrictEqual } from "node:util";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthSkillAssessment,
  GrowthSkillAssessmentSnapshot,
} from "@/types/growth/skills";

import {
  growthSkillAssessmentSchema,
  growthSkillAssessmentRevisionSchema,
} from "@/lib/validation/growth/skills";

import {
  growthAdminCollection,
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  assertGrowthStoredEntityIntegrity,
} from "@/features/growth/persistence/entityIntegrity";

import {
  prepareGrowthHistoricalRevisionDocument,
} from "@/features/growth/persistence/historicalDocumentPreparation";

import type {
  GrowthPreparedRevisionMetadata,
} from "@/features/growth/persistence/revisionMetadata";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import type {
  GrowthPersistenceContext,
} from "../entityPersistence";

/* =========================================================
   Assessment snapshot construction
========================================================= */

export function getGrowthAssessmentSnapshot(
  assessment: GrowthSkillAssessment,
): GrowthSkillAssessmentSnapshot {
  return {
    skillId: assessment.skillId,
    proficiency: assessment.proficiency,
    assessedAt: assessment.assessedAt,
    status: assessment.status,

    ...(assessment.notes !== undefined
      ? { notes: assessment.notes }
      : {}),

    ...(assessment.evidence !== undefined
      ? { evidence: assessment.evidence }
      : {}),
  };
}

/* =========================================================
   Authoritative assessment retrieval
========================================================= */

export async function loadGrowthSkillAssessments(
  context: GrowthPersistenceContext,
  skillId: string,
): Promise<GrowthSkillAssessment[]> {
  const query = growthAdminCollection(
    context.database,
    context.userId,
    COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
  ).where("skillId", "==", skillId);

  const snapshot =
    await context.transaction.get(query);

  return snapshot.docs.map((document) => {
    const assessment = parseCanonicalGrowthDocument(
      document.data(),
      growthSkillAssessmentSchema,
    );

    assertGrowthStoredEntityIntegrity(
      assessment,
      {
        documentId: document.id,
        userId: context.userId,
      },
    );

    if (assessment.skillId !== skillId) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Assessment belongs to another skill.",
      );
    }

    return assessment;
  });
}

/* =========================================================
   Authoritative current revision retrieval
========================================================= */

export async function loadGrowthAssessmentRevision(
  context: GrowthPersistenceContext,
  assessment: GrowthSkillAssessment,
) {
  const reference = growthAdminDocument(
    context.database,
    context.userId,
    COLLECTIONS.GROWTH_RECORD_REVISIONS,
    assessment.currentRevisionId,
  );

  const snapshot =
    await context.transaction.get(reference);

  if (!snapshot.exists) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Current assessment revision is missing.",
    );
  }

  const revision = parseCanonicalGrowthDocument(
    snapshot.data(),
    growthSkillAssessmentRevisionSchema,
  );

  if (
    revision.id !== reference.id ||
    revision.userId !== context.userId ||
    revision.entityId !== assessment.id ||
    revision.revisionNumber !== assessment.revisionNumber ||
    revision.recordedAt !== assessment.updatedAt ||
    !isDeepStrictEqual(
      revision.snapshot,
      getGrowthAssessmentSnapshot(assessment),
    )
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Current assessment revision is inconsistent.",
    );
  }

  return revision;
}

/* =========================================================
   Immutable revision persistence
========================================================= */

export function stageGrowthAssessmentRevision(
  context: GrowthPersistenceContext,
  assessment: GrowthSkillAssessment,
  metadata: GrowthPreparedRevisionMetadata,
): void {
  if (
    metadata.userId !== context.userId ||
    metadata.entityType !== "skill-assessment" ||
    metadata.entityId !== assessment.id ||
    metadata.id !== assessment.currentRevisionId ||
    metadata.revisionNumber !== assessment.revisionNumber ||
    metadata.recordedAt !== context.timestamp
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Assessment revision metadata is inconsistent.",
    );
  }

  const candidate = {
    ...metadata,
    snapshot: getGrowthAssessmentSnapshot(assessment),
  };

  const document =
    prepareGrowthHistoricalRevisionDocument(
      candidate,
      growthSkillAssessmentRevisionSchema,
      metadata,
    );

  const reference = growthAdminDocument(
    context.database,
    context.userId,
    COLLECTIONS.GROWTH_RECORD_REVISIONS,
    metadata.id,
  );

  context.transaction.create(
    reference,
    document,
  );
}

/* =========================================================
   Assessment timestamp validation
========================================================= */

export function assertGrowthAssessmentTime(
  assessedAt: string,
  timestamp: string,
): void {
  if (assessedAt > timestamp) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Assessment cannot occur in the future.",
    );
  }
}
