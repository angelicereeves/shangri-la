import type {
  GrowthAssessedProficiency,
  GrowthSkillAssessment,
} from "@/types/growth/skills";

import {
  GROWTH_SKILL_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/skillMutations";

import { generateId } from "@/lib/utils/id";

export interface AssessmentDraft {
  proficiency: GrowthAssessedProficiency | null;
  assessedAt: string;
  notes: string;
  evidence: string;
}

export function toAssessmentLocalDateTime(
  date: Date,
): string {
  const pad = (value: number) =>
    String(value).padStart(2, "0");

  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join("-") + "T" + [
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join(":");
}

export function createAssessmentDraft(
  now = new Date(),
): AssessmentDraft {
  return {
    proficiency: null,
    assessedAt: toAssessmentLocalDateTime(now),
    notes: "",
    evidence: "",
  };
}

export function isAssessmentDraftDirty(
  initial: AssessmentDraft,
  current: AssessmentDraft,
): boolean {
  return (
    initial.proficiency !== current.proficiency ||
    initial.assessedAt !== current.assessedAt ||
    initial.notes !== current.notes ||
    initial.evidence !== current.evidence
  );
}

export function parseAssessmentDate(
  value: string,
): string | null {
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)
  ) {
    return null;
  }

  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return null;
  }

  const normalized = value.length === 16
    ? `${value}:00`
    : value;

  if (toAssessmentLocalDateTime(date) !== normalized) {
    return null;
  }

  return date.toISOString();
}

export function buildRecordAssessmentRequest(
  skillId: string,
  draft: AssessmentDraft,
  operationId = generateId(),
) {
  return GROWTH_SKILL_REQUEST_SCHEMAS[
    "skill.recordAssessment"
  ].safeParse({
    operationId,
    operationType: "skill.recordAssessment",
    payload: {
      skillId,
      proficiency: draft.proficiency,
      assessedAt: parseAssessmentDate(
        draft.assessedAt,
      ),
      notes: draft.notes.trim() || undefined,
      evidence: draft.evidence.trim() || undefined,
    },
  });
}


export function createAssessmentCorrectionDraft(
  assessment: GrowthSkillAssessment,
): AssessmentDraft {
  return {
    proficiency: assessment.proficiency,
    assessedAt: toAssessmentLocalDateTime(
      new Date(assessment.assessedAt),
    ),
    notes: assessment.notes ?? "",
    evidence: assessment.evidence ?? "",
  };
}

export function getAssessmentChanges(
  original: GrowthSkillAssessment,
  draft: AssessmentDraft,
) {
  const initial =
    createAssessmentCorrectionDraft(original);

  return {
    ...(draft.proficiency !== original.proficiency
      ? { proficiency: draft.proficiency }
      : {}),

    ...(draft.assessedAt !== initial.assessedAt
      ? {
          assessedAt: parseAssessmentDate(
            draft.assessedAt,
          ),
        }
      : {}),

    ...(draft.notes.trim() !== initial.notes
      ? { notes: draft.notes.trim() || null }
      : {}),

    ...(draft.evidence.trim() !== initial.evidence
      ? { evidence: draft.evidence.trim() || null }
      : {}),
  };
}

export function buildCorrectAssessmentRequest(
  original: GrowthSkillAssessment,
  draft: AssessmentDraft,
  reason = "",
  operationId = generateId(),
) {
  return GROWTH_SKILL_REQUEST_SCHEMAS[
    "skill.correctAssessment"
  ].safeParse({
    operationId,
    operationType: "skill.correctAssessment",
    payload: {
      entityId: original.id,
      expectedVersion: original.version,
      changes: getAssessmentChanges(
        original,
        draft,
      ),
      reason: reason.trim() || undefined,
    },
  });
}

export function buildVoidAssessmentRequest(
  assessment: GrowthSkillAssessment,
  reason = "",
  operationId = generateId(),
) {
  return GROWTH_SKILL_REQUEST_SCHEMAS[
    "skill.voidAssessment"
  ].safeParse({
    operationId,
    operationType: "skill.voidAssessment",
    payload: {
      entityId: assessment.id,
      expectedVersion: assessment.version,
      reason: reason.trim() || undefined,
    },
  });
}

export function buildRestoreAssessmentRequest(
  assessment: GrowthSkillAssessment,
  reason = "",
  operationId = generateId(),
) {
  return GROWTH_SKILL_REQUEST_SCHEMAS[
    "skill.restoreAssessment"
  ].safeParse({
    operationId,
    operationType: "skill.restoreAssessment",
    payload: {
      entityId: assessment.id,
      expectedVersion: assessment.version,
      reason: reason.trim() || undefined,
    },
  });
}
