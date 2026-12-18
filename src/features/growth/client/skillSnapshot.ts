import type {
  GrowthSkill,
  GrowthSkillAssessment,
  GrowthSkillAssessmentRevision,
} from "@/types/growth/skills";

import type {
  GrowthArchiveFilter,
} from "@/types/growth/queries";

import {
  growthSkillSchema,
  growthSkillAssessmentSchema,
  growthSkillAssessmentRevisionSchema,
} from "@/lib/validation/growth/skills";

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

function integrityError(message: string): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

export function assertGrowthSkillArchiveFilter(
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

export function buildGrowthSkillsSnapshot(
  userId: string,
  documents: readonly GrowthReadDocument[],
  archive: GrowthArchiveFilter = "all",
): GrowthSkill[] {
  assertGrowthSkillArchiveFilter(archive);

  const skills = parseGrowthReadDocuments(
    userId,
    documents,
    growthSkillSchema,
  );

  const identifiers = new Set(
    skills.map((skill) => skill.id),
  );

  for (const skill of skills) {
    for (const dependencyId of skill.dependencyIds) {
      if (!identifiers.has(dependencyId)) {
        return integrityError(
          "Growth skill dependency is missing.",
        );
      }
    }
  }

  return skills
    .filter((skill) =>
      archive === "all" ||
      (
        archive === "active"
          ? skill.archivedAt === undefined
          : skill.archivedAt !== undefined
      ),
    )
    .sort((first, second) =>
      Number(second.favorite) -
        Number(first.favorite) ||
      compareGrowthReadText(
        first.normalizedTitle,
        second.normalizedTitle,
      ) ||
      compareGrowthReadText(
        first.id,
        second.id,
      ),
    );
}

export function buildGrowthSkillAssessmentSnapshot(
  userId: string,
  skillId: string,
  documents: readonly GrowthReadDocument[],
): GrowthSkillAssessment[] {
  const assessments = parseGrowthReadDocuments(
    userId,
    documents,
    growthSkillAssessmentSchema,
  );

  for (const assessment of assessments) {
    if (assessment.skillId !== skillId) {
      return integrityError(
        "Assessment belongs to a different skill.",
      );
    }
  }

  return assessments.sort((first, second) =>
    compareGrowthReadText(
      second.assessedAt,
      first.assessedAt,
    ) ||
    compareGrowthReadText(
      second.createdAt,
      first.createdAt,
    ) ||
    compareGrowthReadText(
      second.id,
      first.id,
    ),
  );
}

function sameAssessmentContent(
  first: GrowthSkillAssessmentRevision["snapshot"],
  second: GrowthSkillAssessmentRevision["snapshot"],
): boolean {
  return first.skillId === second.skillId &&
    first.proficiency === second.proficiency &&
    first.assessedAt === second.assessedAt &&
    first.notes === second.notes &&
    first.evidence === second.evidence;
}

export function buildGrowthSkillRevisionSnapshot(
  userId: string,
  assessmentId: string,
  documents: readonly GrowthReadDocument[],
): GrowthSkillAssessmentRevision[] {
  const identifiers = new Set<string>();

  const revisions = documents.map((document) => {
    const parsed =
      growthSkillAssessmentRevisionSchema.safeParse(
        document.data,
      );

    if (!parsed.success) {
      return integrityError(
        "Invalid stored assessment revision.",
      );
    }

    const revision = parsed.data;

    if (
      revision.id !== document.id ||
      revision.userId !== userId ||
      revision.entityId !== assessmentId ||
      identifiers.has(revision.id)
    ) {
      return integrityError(
        "Invalid assessment revision identity.",
      );
    }

    identifiers.add(revision.id);

    return revision;
  });

  revisions.sort(
    (first, second) =>
      first.revisionNumber - second.revisionNumber,
  );

  for (let index = 0; index < revisions.length; index++) {
    const current = revisions[index];

    if (current.revisionNumber !== index + 1) {
      return integrityError(
        "Assessment revision sequence is incomplete.",
      );
    }

    if (index === 0) {
      if (current.action !== "created") {
        return integrityError(
          "Invalid initial assessment revision.",
        );
      }

      continue;
    }

    const previous = revisions[index - 1];

    if (
      current.action === "created" ||
      current.previousRevisionId !== previous.id ||
      current.recordedAt < previous.recordedAt ||
      current.snapshot.skillId !== previous.snapshot.skillId
    ) {
      return integrityError(
        "Invalid assessment revision chain.",
      );
    }

    if ((current.action === "corrected") ===
        sameAssessmentContent(previous.snapshot, current.snapshot)) {
      return integrityError("Assessment changes do not match the revision action.");
    }

    if (
      previous.snapshot.status === "voided"
        ? current.action !== "restored"
        : current.action === "restored"
    ) {
      return integrityError(
        "Invalid assessment revision transition.",
      );
    }
  }

  return revisions.reverse();
}

export function assertGrowthAssessmentRevisionConsistency(
  assessment: GrowthSkillAssessment,
  revisions: readonly GrowthSkillAssessmentRevision[],
): void {
  // Revision snapshots are returned newest first.
  const latest = revisions[0];

  if (
    !latest ||
    latest.id !== assessment.currentRevisionId ||
    latest.revisionNumber !== assessment.revisionNumber ||
    latest.entityId !== assessment.id ||
    latest.userId !== assessment.userId ||
    latest.recordedAt !== assessment.updatedAt ||
    revisions[revisions.length - 1].recordedAt !== assessment.createdAt ||
    revisions.length !== assessment.revisionNumber
  ) {
    return integrityError(
      "Assessment revision pointer is inconsistent.",
    );
  }

  const snapshot = latest.snapshot;

  if (
    snapshot.status !== assessment.status ||
    !sameAssessmentContent(snapshot, assessment)
  ) {
    return integrityError(
      "Assessment does not match its current revision.",
    );
  }
}
