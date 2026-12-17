import {
  describe,
  expect,
  it,
} from "vitest";

import {
  buildGrowthSkillsSnapshot,
  buildGrowthSkillAssessmentSnapshot,
  buildGrowthSkillRevisionSnapshot,
} from "./skillSnapshot";

const USER = "user-001";
const TIME = "2026-12-16T12:00:00.000Z";
const EARLIER = "2026-12-15T12:00:00.000Z";

function metadata(id: string) {
  return {
    id,
    userId: USER,
    schemaVersion: 1,
    version: 1,
    createdAt: TIME,
    updatedAt: TIME,
  };
}

function skill(
  id: string,
  changes: Record<string, unknown> = {},
) {
  return {
    id,
    data: {
      ...metadata(id),
      title: "TypeScript",
      normalizedTitle: "typescript",
      favorite: false,
      tagIds: [],
      dependencyIds: [],
      currentProficiency: 0,
      ...changes,
    },
  };
}

function assessment(
  id: string,
  changes: Record<string, unknown> = {},
) {
  return {
    id,
    data: {
      ...metadata(id),
      skillId: "skill-001",
      proficiency: 3,
      assessedAt: EARLIER,
      status: "recorded",
      currentRevisionId: `revision-${id}`,
      revisionNumber: 1,
      ...changes,
    },
  };
}

function revision(
  id: string,
  changes: Record<string, unknown> = {},
) {
  return {
    id,
    data: {
      id,
      userId: USER,
      schemaVersion: 1,
      entityType: "skill-assessment",
      entityId: "assessment-001",
      operationId: `operation-${id}`,
      recordedAt: TIME,
      revisionNumber: 1,
      action: "created",
      snapshot: {
        skillId: "skill-001",
        proficiency: 3,
        assessedAt: EARLIER,
        status: "recorded",
      },
      ...changes,
    },
  };
}

describe("Growth skills snapshot", () => {
  it("returns an empty collection", () => {
    expect(
      buildGrowthSkillsSnapshot(USER, []),
    ).toEqual([]);
  });

  it("sorts favorites first and then normalized titles", () => {
    const result = buildGrowthSkillsSnapshot(USER, [
      skill("typescript"),
      skill("javascript", {
        title: "JavaScript",
        normalizedTitle: "javascript",
      }),
      skill("python", {
        title: "Python",
        normalizedTitle: "python",
        favorite: true,
      }),
    ]);

    expect(result.map((item) => item.id))
      .toEqual(["python", "javascript", "typescript"]);
  });

  it("uses identifiers to break title ties", () => {
    const result = buildGrowthSkillsSnapshot(USER, [
      skill("skill-b"),
      skill("skill-a"),
    ]);

    expect(result.map((item) => item.id))
      .toEqual(["skill-a", "skill-b"]);
  });

  it("filters active and archived skills", () => {
    const documents = [
      skill("active"),
      skill("archived", {
        archivedAt: TIME,
      }),
    ];

    expect(
      buildGrowthSkillsSnapshot(
        USER,
        documents,
        "active",
      ).map((item) => item.id),
    ).toEqual(["active"]);

    expect(
      buildGrowthSkillsSnapshot(
        USER,
        documents,
        "archived",
      ).map((item) => item.id),
    ).toEqual(["archived"]);

    expect(
      buildGrowthSkillsSnapshot(USER, documents),
    ).toHaveLength(2);
  });

  it("preserves references to archived prerequisites", () => {
    const result = buildGrowthSkillsSnapshot(
      USER,
      [
        skill("prerequisite", {
          archivedAt: TIME,
        }),
        skill("dependent", {
          dependencyIds: ["prerequisite"],
        }),
      ],
      "active",
    );

    expect(result).toHaveLength(1);

    expect(result[0].dependencyIds)
      .toEqual(["prerequisite"]);
  });

  it("rejects missing prerequisites", () => {
    expect(() =>
      buildGrowthSkillsSnapshot(USER, [
        skill("dependent", {
          dependencyIds: ["missing"],
        }),
      ]),
    ).toThrow();
  });

  it("rejects duplicate identifiers", () => {
    expect(() =>
      buildGrowthSkillsSnapshot(USER, [
        skill("duplicate"),
        skill("duplicate"),
      ]),
    ).toThrow();
  });

  it("rejects mismatched document identity", () => {
    expect(() =>
      buildGrowthSkillsSnapshot(USER, [
        skill("actual-id", {
          id: "different-id",
        }),
      ]),
    ).toThrow();
  });

  it("rejects foreign ownership", () => {
    expect(() =>
      buildGrowthSkillsSnapshot(USER, [
        skill("foreign", {
          userId: "another-user",
        }),
      ]),
    ).toThrow();
  });

  it("rejects inconsistent proficiency projections", () => {
    expect(() =>
      buildGrowthSkillsSnapshot(USER, [
        skill("invalid", {
          currentProficiency: 4,
        }),
      ]),
    ).toThrow();
  });
});

describe("Growth assessment snapshot", () => {
  it("returns empty assessment history", () => {
    expect(
      buildGrowthSkillAssessmentSnapshot(
        USER,
        "skill-001",
        [],
      ),
    ).toEqual([]);
  });

  it("sorts assessment history newest first", () => {
    const result =
      buildGrowthSkillAssessmentSnapshot(
        USER,
        "skill-001",
        [
          assessment("older"),
          assessment("newer", {
            assessedAt: TIME,
          }),
        ],
      );

    expect(result.map((item) => item.id))
      .toEqual(["newer", "older"]);
  });

  it("retains voided assessments", () => {
    const result =
      buildGrowthSkillAssessmentSnapshot(
        USER,
        "skill-001",
        [
          assessment("voided", {
            status: "voided",
          }),
        ],
      );

    expect(result[0].status).toBe("voided");
  });

  it("rejects assessments belonging to another skill", () => {
    expect(() =>
      buildGrowthSkillAssessmentSnapshot(
        USER,
        "skill-001",
        [
          assessment("foreign", {
            skillId: "skill-002",
          }),
        ],
      ),
    ).toThrow();
  });

  it("rejects foreign assessment ownership", () => {
    expect(() =>
      buildGrowthSkillAssessmentSnapshot(
        USER,
        "skill-001",
        [
          assessment("foreign", {
            userId: "another-user",
          }),
        ],
      ),
    ).toThrow();
  });

  it("rejects duplicate assessments", () => {
    expect(() =>
      buildGrowthSkillAssessmentSnapshot(
        USER,
        "skill-001",
        [
          assessment("duplicate"),
          assessment("duplicate"),
        ],
      ),
    ).toThrow();
  });
});

describe("Growth assessment revision snapshot", () => {
  it("accepts an initial revision", () => {
    const result =
      buildGrowthSkillRevisionSnapshot(
        USER,
        "assessment-001",
        [revision("revision-001")],
      );

    expect(result).toHaveLength(1);
    expect(result[0].action).toBe("created");
  });

  it("validates the chain and returns newest revisions first", () => {
    const initial = revision("revision-001");

    const corrected = revision("revision-002", {
      snapshot: { ...initial.data.snapshot, proficiency: 4 },
      revisionNumber: 2,
      previousRevisionId: "revision-001",
      action: "corrected",
    });

    const result =
      buildGrowthSkillRevisionSnapshot(
        USER,
        "assessment-001",
        [corrected, initial],
      );

    expect(result.map((item) => item.id))
      .toEqual(["revision-002", "revision-001"]);
  });

  it("rejects empty corrections and content edits hidden inside a void", () => {
    const initial = revision("revision-001");
    for (const changes of [
      { action: "corrected" },
      { action: "voided", snapshot: {
        ...initial.data.snapshot, status: "voided", proficiency: 4,
      } },
    ]) {
      const next = revision("revision-002", {
        revisionNumber: 2, previousRevisionId: initial.id, ...changes,
      });
      expect(() => buildGrowthSkillRevisionSnapshot(
        USER, "assessment-001", [initial, next],
      )).toThrow(expect.objectContaining({ code: "INTEGRITY_ERROR" }));
    }
  });

  it("rejects incomplete revision sequences", () => {
    expect(() =>
      buildGrowthSkillRevisionSnapshot(
        USER,
        "assessment-001",
        [
          revision("revision-003", {
            revisionNumber: 3,
            previousRevisionId: "revision-002",
            action: "corrected",
          }),
        ],
      ),
    ).toThrow();
  });

  it("rejects incorrect predecessor references", () => {
    expect(() =>
      buildGrowthSkillRevisionSnapshot(
        USER,
        "assessment-001",
        [
          revision("revision-001"),
          revision("revision-002", {
            revisionNumber: 2,
            previousRevisionId: "wrong-revision",
            action: "corrected",
          }),
        ],
      ),
    ).toThrow();
  });

  it("rejects revisions for another assessment", () => {
    expect(() =>
      buildGrowthSkillRevisionSnapshot(
        USER,
        "assessment-001",
        [
          revision("revision-001", {
            entityId: "assessment-002",
          }),
        ],
      ),
    ).toThrow();
  });

  it("rejects foreign revision ownership", () => {
    expect(() =>
      buildGrowthSkillRevisionSnapshot(
        USER,
        "assessment-001",
        [
          revision("revision-001", {
            userId: "another-user",
          }),
        ],
      ),
    ).toThrow();
  });

  it("rejects duplicate revision identifiers", () => {
    expect(() =>
      buildGrowthSkillRevisionSnapshot(
        USER,
        "assessment-001",
        [
          revision("revision-001"),
          revision("revision-001"),
        ],
      ),
    ).toThrow();
  });

  it("rejects restoration without a preceding void", () => {
    expect(() =>
      buildGrowthSkillRevisionSnapshot(
        USER,
        "assessment-001",
        [
          revision("revision-001"),
          revision("revision-002", {
            revisionNumber: 2,
            previousRevisionId: "revision-001",
            action: "restored",
          }),
        ],
      ),
    ).toThrow();
  });
});
