import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  GrowthSkill,
  GrowthSkillAssessment,
  GrowthAssessedProficiency,
} from "@/types/growth/skills";

import {
  growthSkillSchema,
  growthSkillAssessmentSchema,
} from "@/lib/validation/growth/skills";

import {
  applyGrowthSkillChanges,
  applyGrowthAssessmentChanges,
  projectGrowthSkillProficiency,
  assertGrowthSkillDependencies,
} from "./skillLogic";

const USER_ID = "user-001";

const TIMESTAMP =
  "2026-12-16T10:00:00.000Z";

function metadata(id: string) {
  return {
    id,
    userId: USER_ID,
    schemaVersion: 1 as const,
    version: 1,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  };
}

function skill(
  id = "skill-001",
  overrides: Partial<GrowthSkill> = {},
): GrowthSkill {
  return growthSkillSchema.parse({
    ...metadata(id),
    title: "TypeScript",
    normalizedTitle: "typescript",
    favorite: false,
    tagIds: [],
    dependencyIds: [],
    currentProficiency: 0,
    ...overrides,
  });
}

function assessment(
  id: string,
  proficiency: GrowthAssessedProficiency,
  assessedAt = TIMESTAMP,
  overrides: Partial<GrowthSkillAssessment> = {},
): GrowthSkillAssessment {
  return growthSkillAssessmentSchema.parse({
    ...metadata(id),
    skillId: "skill-001",
    proficiency,
    assessedAt,
    status: "recorded",
    currentRevisionId: `revision-${id}`,
    revisionNumber: 1,
    ...overrides,
  });
}

describe("Growth skill definition changes", () => {
  it("updates editable fields and normalizes titles", () => {
    const stored = skill();

    const result = applyGrowthSkillChanges(
      stored,
      {
        title: "JavaScript",
        description: "Programming language",
        favorite: true,
        targetProficiency: 5,
        tagIds: ["tag-001"],
        dependencyIds: ["skill-002"],
      },
    );

    expect(result.changed).toBe(true);

    expect(result.candidate).toMatchObject({
      title: "JavaScript",
      normalizedTitle: "javascript",
      description: "Programming language",
      favorite: true,
      targetProficiency: 5,
      tagIds: ["tag-001"],
      dependencyIds: ["skill-002"],
    });

    expect(result.candidate.version).toBe(1);
    expect(result.candidate.currentProficiency).toBe(0);
    expect(stored.title).toBe("TypeScript");
  });

  it("removes optional fields and clears arrays", () => {
    const stored = skill("skill-001", {
      description: "Description",
      targetProficiency: 4,
      tagIds: ["tag-001"],
      dependencyIds: ["skill-002"],
    });

    const result = applyGrowthSkillChanges(
      stored,
      {
        description: null,
        organization: null,
        targetProficiency: null,
        tagIds: [],
        dependencyIds: [],
      },
    );

    expect(result.changed).toBe(true);

    expect(result.candidate)
      .not.toHaveProperty("description");

    expect(result.candidate)
      .not.toHaveProperty("targetProficiency");

    expect(result.candidate.tagIds).toEqual([]);
    expect(result.candidate.dependencyIds).toEqual([]);
  });

  it("recognizes unchanged skill definitions", () => {
    const stored = skill();

    expect(
      applyGrowthSkillChanges(stored, {
        title: stored.title,
        favorite: false,
        tagIds: [],
      }),
    ).toStrictEqual({
      candidate: stored,
      changed: false,
    });
  });

  it("preserves authoritative assessment projections", () => {
    const stored = skill("skill-001", {
      currentProficiency: 3,
      currentAssessmentId: "assessment-001",
    });

    const result = applyGrowthSkillChanges(
      stored,
      { targetProficiency: 5 },
    );

    expect(result.candidate).toMatchObject({
      currentProficiency: 3,
      currentAssessmentId: "assessment-001",
      targetProficiency: 5,
    });
  });
});

describe("Growth assessment corrections", () => {
  it("corrects assessment fields without changing identity", () => {
    const stored = assessment("assessment-001", 2);

    const result = applyGrowthAssessmentChanges(
      stored,
      {
        proficiency: 4,
        assessedAt: "2026-12-15T10:00:00.000Z",
        notes: "Updated assessment",
        evidence: "Completed project",
      },
    );

    expect(result.changed).toBe(true);

    expect(result.candidate).toMatchObject({
      id: stored.id,
      skillId: stored.skillId,
      createdAt: stored.createdAt,
      currentRevisionId: stored.currentRevisionId,
      revisionNumber: stored.revisionNumber,
      proficiency: 4,
      assessedAt: "2026-12-15T10:00:00.000Z",
      notes: "Updated assessment",
      evidence: "Completed project",
    });

    expect(stored.proficiency).toBe(2);
  });

  it("clears optional assessment fields", () => {
    const stored = assessment(
      "assessment-001",
      3,
      TIMESTAMP,
      {
        notes: "Notes",
        evidence: "Evidence",
      },
    );

    const result = applyGrowthAssessmentChanges(
      stored,
      {
        notes: null,
        evidence: null,
      },
    );

    expect(result.changed).toBe(true);
    expect(result.candidate).not.toHaveProperty("notes");
    expect(result.candidate).not.toHaveProperty("evidence");
  });

  it("recognizes unchanged corrections", () => {
    const stored = assessment("assessment-001", 3);

    expect(
      applyGrowthAssessmentChanges(
        stored,
        { proficiency: 3 },
      ),
    ).toStrictEqual({
      candidate: stored,
      changed: false,
    });
  });

  it("rejects correction of a voided assessment", () => {
    const stored = assessment(
      "assessment-001",
      3,
      TIMESTAMP,
      { status: "voided" },
    );

    expect(() =>
      applyGrowthAssessmentChanges(
        stored,
        { proficiency: 4 },
      ),
    ).toThrow(
      "A voided assessment must be restored before correction.",
    );
  });
});

describe("Growth skill proficiency projection", () => {
  it("preserves an unassessed skill with no assessments", () => {
    const stored = skill();

    expect(
      projectGrowthSkillProficiency(stored, []),
    ).toStrictEqual({
      candidate: stored,
      changed: false,
    });
  });

  it("selects the latest assessment by occurrence date", () => {
    const result = projectGrowthSkillProficiency(
      skill(),
      [
        assessment(
          "assessment-003",
          2,
          "2026-12-15T10:00:00.000Z",
        ),
        assessment(
          "assessment-001",
          5,
          "2026-12-01T10:00:00.000Z",
        ),
        assessment(
          "assessment-002",
          4,
          "2026-12-10T10:00:00.000Z",
        ),
      ],
    );

    expect(result.candidate).toMatchObject({
      currentProficiency: 2,
      currentAssessmentId: "assessment-003",
    });
  });

  it("excludes voided assessments", () => {
    const result = projectGrowthSkillProficiency(
      skill(),
      [
        assessment(
          "assessment-001",
          3,
          "2026-12-10T10:00:00.000Z",
        ),
        assessment(
          "assessment-002",
          5,
          TIMESTAMP,
          { status: "voided" },
        ),
      ],
    );

    expect(result.candidate).toMatchObject({
      currentProficiency: 3,
      currentAssessmentId: "assessment-001",
    });
  });

  it("returns to unassessed when all assessments are voided", () => {
    const stored = skill("skill-001", {
      currentProficiency: 4,
      currentAssessmentId: "assessment-001",
    });

    const result = projectGrowthSkillProficiency(
      stored,
      [
        assessment(
          "assessment-001",
          4,
          TIMESTAMP,
          { status: "voided" },
        ),
      ],
    );

    expect(result.changed).toBe(true);
    expect(result.candidate.currentProficiency).toBe(0);

    expect(result.candidate)
      .not.toHaveProperty("currentAssessmentId");
  });

  it("uses creation time to resolve identical assessment dates", () => {
    const assessedAt =
      "2026-12-01T10:00:00.000Z";

    const result = projectGrowthSkillProficiency(
      skill(),
      [
        assessment(
          "assessment-002",
          2,
          assessedAt,
          {
            createdAt: "2026-12-10T10:00:00.000Z",
          },
        ),
        assessment(
          "assessment-001",
          4,
          assessedAt,
        ),
      ],
    );

    expect(result.candidate.currentAssessmentId)
      .toBe("assessment-001");
  });

  it("uses identifier as the final deterministic tie-breaker", () => {
    const records = [
      assessment("assessment-001", 2),
      assessment("assessment-002", 4),
    ];

    const forward = projectGrowthSkillProficiency(
      skill(),
      records,
    );

    const reversed = projectGrowthSkillProficiency(
      skill(),
      [...records].reverse(),
    );

    expect(forward).toStrictEqual(reversed);

    expect(forward.candidate.currentAssessmentId)
      .toBe("assessment-002");
  });

  it("does not advance an unchanged projection", () => {
    const stored = skill("skill-001", {
      currentProficiency: 3,
      currentAssessmentId: "assessment-001",
    });

    expect(
      projectGrowthSkillProficiency(
        stored,
        [assessment("assessment-001", 3)],
      ),
    ).toStrictEqual({
      candidate: stored,
      changed: false,
    });
  });

  it("rejects assessments belonging to another skill", () => {
    expect(() =>
      projectGrowthSkillProficiency(
        skill(),
        [
          assessment(
            "assessment-001",
            3,
            TIMESTAMP,
            { skillId: "skill-002" },
          ),
        ],
      ),
    ).toThrow(
      "Assessment does not belong to the skill.",
    );
  });

  it("rejects assessments belonging to another user", () => {
    expect(() =>
      projectGrowthSkillProficiency(
        skill(),
        [
          assessment(
            "assessment-001",
            3,
            TIMESTAMP,
            { userId: "another-user" },
          ),
        ],
      ),
    ).toThrow(
      "Assessment does not belong to the skill.",
    );
  });

  it("rejects duplicate assessment identifiers", () => {
    const record = assessment("assessment-001", 3);

    expect(() =>
      projectGrowthSkillProficiency(
        skill(),
        [record, record],
      ),
    ).toThrow(
      "Duplicate skill assessment identifier.",
    );
  });
});

describe("Growth skill dependency graph", () => {
  it("accepts a valid dependency chain", () => {
    const candidate = skill("skill-001", {
      dependencyIds: ["skill-002"],
    });

    expect(() =>
      assertGrowthSkillDependencies(candidate, [
        skill("skill-002", {
          dependencyIds: ["skill-003"],
        }),
        skill("skill-003"),
      ]),
    ).not.toThrow();
  });

  it("rejects direct self-dependencies", () => {
    const candidate = {
      ...skill(),
      dependencyIds: ["skill-001"],
    };

    expect(() =>
      assertGrowthSkillDependencies(candidate, []),
    ).toThrow(
      "A skill cannot depend on itself.",
    );
  });

  it("rejects indirect dependency cycles", () => {
    const candidate = skill("skill-001", {
      dependencyIds: ["skill-002"],
    });

    expect(() =>
      assertGrowthSkillDependencies(candidate, [
        skill("skill-002", {
          dependencyIds: ["skill-003"],
        }),
        skill("skill-003", {
          dependencyIds: ["skill-001"],
        }),
      ]),
    ).toThrow(
      "Skill dependencies would create a cycle.",
    );
  });

  it("rejects missing prerequisites", () => {
    const candidate = skill("skill-001", {
      dependencyIds: ["missing-skill"],
    });

    expect(() =>
      assertGrowthSkillDependencies(candidate, []),
    ).toThrow(
      "A prerequisite skill does not exist.",
    );
  });

  it("rejects new archived prerequisites", () => {
    const candidate = skill("skill-001", {
      dependencyIds: ["skill-002"],
    });

    expect(() =>
      assertGrowthSkillDependencies(candidate, [
        skill("skill-002", {
          archivedAt: TIMESTAMP,
        }),
      ]),
    ).toThrow(
      "An archived skill cannot be selected as a new prerequisite.",
    );
  });

  it("preserves existing archived prerequisites", () => {
    const candidate = skill("skill-001", {
      dependencyIds: ["skill-002"],
    });

    expect(() =>
      assertGrowthSkillDependencies(
        candidate,
        [
          skill("skill-002", {
            archivedAt: TIMESTAMP,
          }),
        ],
        ["skill-002"],
      ),
    ).not.toThrow();
  });

  it("rejects cross-user graph records", () => {
    expect(() =>
      assertGrowthSkillDependencies(skill(), [
        skill("skill-002", {
          userId: "another-user",
        }),
      ]),
    ).toThrow(
      "Skill graph contains another user's record.",
    );
  });

  it("rejects duplicate graph identifiers", () => {
    const record = skill("skill-002");

    expect(() =>
      assertGrowthSkillDependencies(
        skill(),
        [record, record],
      ),
    ).toThrow(
      "Skill graph contains duplicate identifiers.",
    );
  });

  it("rejects missing transitive prerequisites", () => {
    const candidate = skill("skill-001", {
      dependencyIds: ["skill-002"],
    });

    expect(() =>
      assertGrowthSkillDependencies(candidate, [
        skill("skill-002", {
          dependencyIds: ["missing-skill"],
        }),
      ]),
    ).toThrow(
      "Skill graph contains a missing prerequisite.",
    );
  });
});
