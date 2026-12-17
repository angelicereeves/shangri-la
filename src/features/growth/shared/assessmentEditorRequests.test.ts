import {
  describe,
  expect,
  it,
} from "vitest";

import {
  buildRecordAssessmentRequest,
  createAssessmentDraft,
  isAssessmentDraftDirty,
  parseAssessmentDate,
  toAssessmentLocalDateTime,
} from "./assessmentEditorRequests";

const operationId =
  "00000000-0000-4000-8000-000000000001";

const now = new Date(
  2026, 11, 17, 12, 30, 45,
);

function validDraft() {
  return {
    ...createAssessmentDraft(now),
    proficiency: 3 as const,
  };
}

describe("Assessment editor drafts", () => {
  it("starts without an assessed proficiency", () => {
    expect(
      createAssessmentDraft(now).proficiency,
    ).toBeNull();
  });

  it("preserves local date and time", () => {
    expect(
      toAssessmentLocalDateTime(now),
    ).toBe("2026-12-17T12:30:45");
  });

  it("converts local time to UTC", () => {
    expect(
      parseAssessmentDate(
        toAssessmentLocalDateTime(now),
      ),
    ).toBe(now.toISOString());
  });

  it("accepts minute precision", () => {
    expect(
      parseAssessmentDate("2026-12-17T12:30"),
    ).toBe(
      new Date(
        2026, 11, 17, 12, 30,
      ).toISOString(),
    );
  });

  it.each([
    "",
    "invalid",
    "2026-02-30T12:00",
    "2026-13-01T12:00",
    "2026-12-17T25:00",
    "2026-12-17",
  ])("rejects invalid local dates: %s", (value) => {
    expect(parseAssessmentDate(value)).toBeNull();
  });

  it("recognizes an unchanged draft", () => {
    const draft = validDraft();

    expect(
      isAssessmentDraftDirty(draft, { ...draft }),
    ).toBe(false);
  });

  it("recognizes changed proficiency", () => {
    const draft = validDraft();

    expect(
      isAssessmentDraftDirty(draft, {
        ...draft,
        proficiency: 4,
      }),
    ).toBe(true);
  });

  it("recognizes changed notes", () => {
    const draft = validDraft();

    expect(
      isAssessmentDraftDirty(draft, {
        ...draft,
        notes: "Updated",
      }),
    ).toBe(true);
  });
});

describe("Record assessment requests", () => {
  it.each([1, 2, 3, 4, 5] as const)(
    "accepts assessed proficiency %s",
    (proficiency) => {
      const result =
        buildRecordAssessmentRequest(
          "skill-1",
          {
            ...validDraft(),
            proficiency,
          },
          operationId,
        );

      expect(result.success).toBe(true);
    },
  );

  it("rejects missing proficiency", () => {
    expect(
      buildRecordAssessmentRequest(
        "skill-1",
        createAssessmentDraft(now),
        operationId,
      ).success,
    ).toBe(false);
  });

  it("rejects an invalid assessment date", () => {
    expect(
      buildRecordAssessmentRequest(
        "skill-1",
        {
          ...validDraft(),
          assessedAt: "invalid",
        },
        operationId,
      ).success,
    ).toBe(false);
  });

  it("preserves the operation identifier", () => {
    const result =
      buildRecordAssessmentRequest(
        "skill-1",
        validDraft(),
        operationId,
      );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.operationId).toBe(operationId);
      expect(result.data.operationType).toBe(
        "skill.recordAssessment",
      );
    }
  });

  it("trims optional text", () => {
    const result =
      buildRecordAssessmentRequest(
        "skill-1",
        {
          ...validDraft(),
          notes: "  Improved technique  ",
          evidence: "  Completed project  ",
        },
        operationId,
      );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload.notes).toBe(
        "Improved technique",
      );

      expect(result.data.payload.evidence).toBe(
        "Completed project",
      );
    }
  });

  it("omits blank optional text", () => {
    const result =
      buildRecordAssessmentRequest(
        "skill-1",
        {
          ...validDraft(),
          notes: "   ",
          evidence: "",
        },
        operationId,
      );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.payload.notes).toBeUndefined();
      expect(result.data.payload.evidence).toBeUndefined();
    }
  });
});
