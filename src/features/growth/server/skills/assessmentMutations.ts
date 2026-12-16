import "server-only";

import { isDeepStrictEqual } from "node:util";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthSkill,
  GrowthSkillAssessment,
} from "@/types/growth/skills";

import type {
  GrowthSkillRequestFor,
} from "@/lib/validation/growth/skillMutations";

import {
  growthSkillSchema,
  growthSkillAssessmentSchema,
} from "@/lib/validation/growth/skills";

import {
  createGrowthEntityMetadata,
  resolveGrowthEntityUpdateMetadata,
} from "@/features/growth/persistence/entityMetadata";

import {
  createGrowthInitialRevisionMetadata,
  createGrowthSubsequentRevisionMetadata,
  createGrowthRevisionPointer,
} from "@/features/growth/persistence/revisionMetadata";

import {
  prepareValidatedGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  loadGrowthEntity,
  stageGrowthEntityCreation,
  stageGrowthEntityUpdate,
} from "../entityPersistence";

import type {
  GrowthPersistenceContext,
  GrowthLoadedEntity,
} from "../entityPersistence";

import type {
  GrowthSkillMutationResult,
} from "./skillMutations";

import {
  applyGrowthAssessmentChanges,
  projectGrowthSkillProficiency,
} from "./skillLogic";

import {
  loadGrowthSkillAssessments,
  loadGrowthAssessmentRevision,
  stageGrowthAssessmentRevision,
  assertGrowthAssessmentTime,
} from "./assessmentPersistence";

type AssessmentRequest =
  | GrowthSkillRequestFor<"skill.recordAssessment">
  | GrowthSkillRequestFor<"skill.correctAssessment">
  | GrowthSkillRequestFor<"skill.voidAssessment">
  | GrowthSkillRequestFor<"skill.restoreAssessment">;

export interface GrowthAssessmentIdentifiers {
  readonly assessmentId?: string;
  readonly revisionId: string;
}

/* =========================================================
   Parent skill projection persistence
========================================================= */

function stageSkillProjection(
  context: GrowthPersistenceContext,
  loaded: GrowthLoadedEntity<GrowthSkill>,
  assessments: readonly GrowthSkillAssessment[],
): void {
  const { candidate } = projectGrowthSkillProficiency(
    loaded.entity,
    assessments,
  );

  /*
   * Every meaningful assessment mutation advances the
   * parent skill version, even when proficiency remains
   * unchanged. This serializes assessment mutations
   * against the same authoritative parent skill.
   */

  const metadata =
    resolveGrowthEntityUpdateMetadata({
      stored: loaded.entity,
      documentId: loaded.reference.id,
      userId: context.userId,
      expectedVersion: loaded.entity.version,
      changed: true,
      timestamp: context.timestamp,
    });

  const document = prepareValidatedGrowthDocument(
    {
      ...candidate,
      ...metadata,
    },
    growthSkillSchema,
  );

  context.transaction.set(
    loaded.reference,
    document,
  );
}

/* =========================================================
   Existing projection integrity
========================================================= */

function assertCurrentProjection(
  skill: GrowthSkill,
  assessments: readonly GrowthSkillAssessment[],
): void {
  const { changed } = projectGrowthSkillProficiency(
    skill,
    assessments,
  );

  if (changed) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Stored skill proficiency projection is inconsistent.",
    );
  }
}

/* =========================================================
   Assessment recording
========================================================= */

async function recordAssessment(
  context: GrowthPersistenceContext,
  request: GrowthSkillRequestFor<"skill.recordAssessment">,
  identifiers: GrowthAssessmentIdentifiers,
): Promise<GrowthSkillMutationResult> {
  const payload = request.payload;

  if (identifiers.assessmentId === undefined) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Assessment creation requires a generated identifier.",
    );
  }

  assertGrowthAssessmentTime(
    payload.assessedAt,
    context.timestamp,
  );

  const skill = await loadGrowthEntity(
    context,
    COLLECTIONS.GROWTH_SKILLS,
    payload.skillId,
    growthSkillSchema,
    {
      purpose: "reference",
      archive: "active",
    },
  );

  const assessments =
    await loadGrowthSkillAssessments(
      context,
      skill.entity.id,
    );

  assertCurrentProjection(
    skill.entity,
    assessments,
  );

  const revision =
    createGrowthInitialRevisionMetadata({
      documentId: identifiers.revisionId,
      userId: context.userId,
      entityType: "skill-assessment",
      entityId: identifiers.assessmentId,
      operationId: request.operationId,
      recordedAt: context.timestamp,
      action: "created",
    });

  const candidate: GrowthSkillAssessment = {
    ...payload,

    ...createGrowthEntityMetadata({
      documentId: identifiers.assessmentId,
      userId: context.userId,
      timestamp: context.timestamp,
    }),

    ...createGrowthRevisionPointer(revision),

    status: "recorded",
  };

  const nextAssessments = [
    ...assessments,
    candidate,
  ];

  /*
   * All authoritative reads have completed.
   * Subsequent operations only stage writes.
   */

  const entity = stageGrowthEntityCreation(
    context,
    COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
    candidate,
    growthSkillAssessmentSchema,
  );

  stageGrowthAssessmentRevision(
    context,
    entity,
    revision,
  );

  stageSkillProjection(
    context,
    skill,
    nextAssessments,
  );

  return {
    entityId: entity.id,
    version: entity.version,
    changed: true,
  };
}

/* =========================================================
   Assessment correction and lifecycle
========================================================= */

async function changeAssessment(
  context: GrowthPersistenceContext,
  request: Exclude<
    AssessmentRequest,
    GrowthSkillRequestFor<"skill.recordAssessment">
  >,
  identifiers: GrowthAssessmentIdentifiers,
): Promise<GrowthSkillMutationResult> {
  const {
    entityId,
    expectedVersion,
  } = request.payload;

  const loaded = await loadGrowthEntity(
    context,
    COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
    entityId,
    growthSkillAssessmentSchema,
    {
      expectedVersion,
    },
  );

  const stored = loaded.entity;

  const previousRevision =
    await loadGrowthAssessmentRevision(
      context,
      stored,
    );

  const skill = await loadGrowthEntity(
    context,
    COLLECTIONS.GROWTH_SKILLS,
    stored.skillId,
    growthSkillSchema,
    {
      purpose: "reference",
      archive: "any",
    },
  );

  const assessments =
    await loadGrowthSkillAssessments(
      context,
      stored.skillId,
    );

  const authoritativeAssessment =
    assessments.find(
      (assessment) => assessment.id === stored.id,
    );

  if (
    authoritativeAssessment === undefined ||
    !isDeepStrictEqual(
      authoritativeAssessment,
      stored,
    )
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Assessment is missing from its parent skill history.",
    );
  }

  assertCurrentProjection(
    skill.entity,
    assessments,
  );

  let candidate: GrowthSkillAssessment;
  let action: "corrected" | "voided" | "restored";

  switch (request.operationType) {
    case "skill.correctAssessment": {
      const result = applyGrowthAssessmentChanges(
        stored,
        request.payload.changes,
      );

      candidate = result.candidate;
      action = "corrected";

      if (!result.changed) {
        return {
          entityId: stored.id,
          version: stored.version,
          changed: false,
        };
      }

      break;
    }

    case "skill.voidAssessment": {
      if (stored.status !== "recorded") {
        throw new GrowthDomainError(
          "INVALID_TRANSITION",
          "Assessment is already voided.",
        );
      }

      candidate = {
        ...stored,
        status: "voided",
      };

      action = "voided";
      break;
    }

    case "skill.restoreAssessment": {
      if (stored.status !== "voided") {
        throw new GrowthDomainError(
          "INVALID_TRANSITION",
          "Assessment is already recorded.",
        );
      }

      candidate = {
        ...stored,
        status: "recorded",
      };

      action = "restored";
      break;
    }
  }

  assertGrowthAssessmentTime(
    candidate.assessedAt,
    context.timestamp,
  );

  const revision =
    createGrowthSubsequentRevisionMetadata({
      documentId: identifiers.revisionId,
      userId: context.userId,
      entityType: "skill-assessment",
      entityId: stored.id,
      operationId: request.operationId,
      recordedAt: context.timestamp,
      reason: request.payload.reason,
      action,

      previous: previousRevision,

      currentPointer: {
        currentRevisionId: stored.currentRevisionId,
        revisionNumber: stored.revisionNumber,
      },
    });

  candidate = {
    ...candidate,
    ...createGrowthRevisionPointer(revision),
  };

  const nextAssessments = assessments.map(
    (assessment) =>
      assessment.id === stored.id
        ? candidate
        : assessment,
  );

  /*
   * All authoritative reads have completed.
   */

  const result = stageGrowthEntityUpdate(
    context,
    loaded,
    candidate,
    expectedVersion,
    growthSkillAssessmentSchema,
  );

  stageGrowthAssessmentRevision(
    context,
    result.entity,
    revision,
  );

  stageSkillProjection(
    context,
    skill,
    nextAssessments,
  );

  return {
    entityId: result.entity.id,
    version: result.entity.version,
    changed: result.changed,
  };
}

/* =========================================================
   Assessment mutation dispatch
========================================================= */

export async function executeGrowthAssessmentMutation(
  context: GrowthPersistenceContext,
  request: AssessmentRequest,
  identifiers: GrowthAssessmentIdentifiers,
): Promise<GrowthSkillMutationResult> {
  switch (request.operationType) {
    case "skill.recordAssessment":
      return recordAssessment(
        context,
        request,
        identifiers,
      );

    case "skill.correctAssessment":
    case "skill.voidAssessment":
    case "skill.restoreAssessment":
      return changeAssessment(
        context,
        request,
        identifiers,
      );
  }
}
