import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GrowthSkillAssessment,
} from "@/types/growth/skills";

import {
  buildCorrectAssessmentRequest,
  buildVoidAssessmentRequest,
  buildRestoreAssessmentRequest,
  createAssessmentCorrectionDraft,
  getAssessmentChanges,
} from "./assessmentEditorRequests";

import {
  getAssessmentProgress,
} from "./assessmentProgress";

const operationId =
  "00000000-0000-4000-8000-000000000001";

const timestamp =
  "2026-12-17T12:00:00.123Z";

function assessment(
  changes: Partial<GrowthSkillAssessment> = {},
): GrowthSkillAssessment {
  return {
    id: "assessment-1",
    userId: "user-1",
    skillId: "skill-1",
    schemaVersion: 1,
    version: 3,
    revisionNumber: 3,
    currentRevisionId: "revision-3",
    createdAt: timestamp,
    updatedAt: timestamp,
    assessedAt: timestamp,
    proficiency: 3,
    status: "recorded",
    ...changes,
  };
}

describe("Assessment correction requests", () => {
  it("initializes the existing assessment", () => {
    const original = assessment({
      notes: "Original notes",
      evidence: "Original evidence",
    });

    expect(
      createAssessmentCorrectionDraft(original),
    ).toMatchObject({
      proficiency: 3,
      notes: "Original notes",
      evidence: "Original evidence",
    });
  });

  it("omits unchanged fields", () => {
    const original = assessment();

    expect(
      getAssessmentChanges(
        original,
        createAssessmentCorrectionDraft(original),
      ),
    ).toEqual({});
  });

  it("preserves timestamp precision when correcting notes", () => {
    const original = assessment();

    expect(
      getAssessmentChanges(original, {
        ...createAssessmentCorrectionDraft(original),
        notes: "Updated notes",
      }),
    ).toEqual({
      notes: "Updated notes",
    });
  });

  it("explicitly clears optional text", () => {
    const original = assessment({
      notes: "Old notes",
      evidence: "Old evidence",
    });

    expect(
      getAssessmentChanges(original, {
        ...createAssessmentCorrectionDraft(original),
        notes: "",
        evidence: "",
      }),
    ).toEqual({
      notes: null,
      evidence: null,
    });
  });

  it("rejects unchanged corrections", () => {
    const original = assessment();

    expect(
      buildCorrectAssessmentRequest(
        original,
        createAssessmentCorrectionDraft(original),
        "",
        operationId,
      ).success,
    ).toBe(false);
  });

  it("preserves the original identity and version", () => {
    const original = assessment();

    const result =
      buildCorrectAssessmentRequest(
        original,
        {
          ...createAssessmentCorrectionDraft(original),
          proficiency: 4,
        },
        "Updated assessment",
        operationId,
      );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload).toEqual({
        entityId: original.id,
        expectedVersion: 3,
        changes: {
          proficiency: 4,
        },
        reason: "Updated assessment",
      });
    }
  });
});

describe("Assessment lifecycle requests", () => {
  it("builds a versioned void request", () => {
    const original = assessment();

    const result =
      buildVoidAssessmentRequest(
        original,
        "Incorrect assessment",
        operationId,
      );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data).toMatchObject({
        operationId,
        operationType: "skill.voidAssessment",
        payload: {
          entityId: original.id,
          expectedVersion: original.version,
          reason: "Incorrect assessment",
        },
      });
    }
  });

  it("builds a versioned restore request", () => {
    const original = assessment({
      status: "voided",
    });

    const result =
      buildRestoreAssessmentRequest(
        original,
        "",
        operationId,
      );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.operationType).toBe(
        "skill.restoreAssessment",
      );

      expect(result.data.payload.expectedVersion)
        .toBe(original.version);
    }
  });
});

describe("Assessment progress", () => {
  const records = [
    assessment({
      id: "latest",
      proficiency: 3,
      assessedAt: "2026-12-17T12:00:00.000Z",
    }),
    assessment({
      id: "baseline",
      proficiency: 1,
      assessedAt: "2026-12-01T12:00:00.000Z",
    }),
    assessment({
      id: "peak",
      proficiency: 4,
      assessedAt: "2026-12-10T12:00:00.000Z",
    }),
    assessment({
      id: "voided",
      proficiency: 5,
      status: "voided",
    }),
  ];

  it("handles empty history", () => {
    expect(getAssessmentProgress([])).toEqual({
      recorded: [],
      count: 0,
      baseline: null,
      latest: null,
      change: null,
      highest: null,
    });
  });

  it("excludes voided assessments", () => {
    expect(
      getAssessmentProgress(records).count,
    ).toBe(3);
  });

  it("sorts assessments chronologically", () => {
    expect(
      getAssessmentProgress(records)
        .recorded.map((record) => record.id),
    ).toEqual([
      "baseline",
      "peak",
      "latest",
    ]);
  });

  it("distinguishes highest and latest proficiency", () => {
    expect(
      getAssessmentProgress(records),
    ).toMatchObject({
      baseline: 1,
      latest: 3,
      highest: 4,
      change: 2,
    });
  });

  it("supports declining proficiency", () => {
    const progress = getAssessmentProgress([
      assessment({
        proficiency: 4,
        assessedAt: "2026-12-01T12:00:00.000Z",
      }),
      assessment({
        proficiency: 2,
        assessedAt: "2026-12-17T12:00:00.000Z",
      }),
    ]);

    expect(progress.change).toBe(-2);
  });

  it("does not mutate the supplied history", () => {
    const before = [...records];

    getAssessmentProgress(records);

    expect(records).toEqual(before);
  });
});
