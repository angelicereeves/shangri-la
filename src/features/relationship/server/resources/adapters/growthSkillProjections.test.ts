import { describe, expect, it } from "vitest";

import type {
  GrowthSkill,
} from "@/types/growth/skills";

import {
  GROWTH_SCHEMA_VERSION,
  GROWTH_PROFICIENCY_LEVELS,
  GROWTH_ASSESSED_PROFICIENCY_LEVELS,
} from "@/config/growth";

import {
  growthSkillSchema,
} from "@/lib/validation/growth/skills";

import {
  normalizeGrowthText,
} from "@/features/growth/shared/normalization";

import {
  projectGrowthSkill,
} from "./growthSkillProjections";

const timestamp = "2026-12-28T12:00:00.000Z";

const assessedLevel =
  GROWTH_ASSESSED_PROFICIENCY_LEVELS[0];

function makeSkill(
  overrides: Partial<GrowthSkill> = {},
): GrowthSkill {
  return growthSkillSchema.parse({
    id: "skill-typescript",
    userId: "private-owner",
    schemaVersion: GROWTH_SCHEMA_VERSION,
    version: 4,
    createdAt: timestamp,
    updatedAt: timestamp,
    title: "TypeScript",
    normalizedTitle: normalizeGrowthText("TypeScript"),
    description: "Develop TypeScript proficiency",
    favorite: true,
    organization: {
      kind: "domain",
      id: "private-domain",
    },
    tagIds: ["private-tag"],
    dependencyIds: ["private-dependency"],
    currentProficiency: assessedLevel,
    targetProficiency: assessedLevel,
    currentAssessmentId: "private-assessment",
    ...overrides,
  });
}

describe("shared Growth Skill projections", () => {
  it("returns exactly the permitted Skill fields", () => {
    expect(projectGrowthSkill(makeSkill())).toEqual({
      title: "TypeScript",
      description: "Develop TypeScript proficiency",
      version: 4,
      currentProficiency: assessedLevel,
      targetProficiency: assessedLevel,
    });
  });

  it.each(GROWTH_PROFICIENCY_LEVELS)(
    "preserves current proficiency level %i",
    (currentProficiency) => {
      const skill = makeSkill({
        currentProficiency,
        currentAssessmentId:
          currentProficiency === 0
            ? undefined
            : "private-assessment",
      });

      expect(
        projectGrowthSkill(skill).currentProficiency,
      ).toBe(currentProficiency);
    },
  );

  it.each(GROWTH_ASSESSED_PROFICIENCY_LEVELS)(
    "preserves target proficiency level %i",
    (targetProficiency) => {
      const skill = makeSkill({
        targetProficiency,
      });

      expect(
        projectGrowthSkill(skill).targetProficiency,
      ).toBe(targetProficiency);
    },
  );

  it("preserves unassessed proficiency as zero", () => {
    const result = projectGrowthSkill(
      makeSkill({
        currentProficiency: 0,
        currentAssessmentId: undefined,
      }),
    );

    expect(result.currentProficiency).toBe(0);
  });

  it("normalizes an absent target proficiency", () => {
    const result = projectGrowthSkill(
      makeSkill({
        targetProficiency: undefined,
      }),
    );

    expect(result.targetProficiency).toBeNull();
  });

  it("normalizes an absent description", () => {
    const result = projectGrowthSkill(
      makeSkill({
        description: undefined,
      }),
    );

    expect(result.description).toBeNull();
  });

  it("preserves an explicitly empty description", () => {
    const result = projectGrowthSkill(
      makeSkill({
        description: "",
      }),
    );

    expect(result.description).toBe("");
  });

  it.each([1, 2, 10, 100])(
    "preserves concurrency version %i",
    (version) => {
      expect(
        projectGrowthSkill(
          makeSkill({ version }),
        ).version,
      ).toBe(version);
    },
  );

  it("rejects archived Skills", () => {
    expect(() =>
      projectGrowthSkill(
        makeSkill({
          archivedAt: timestamp,
        }),
      ),
    ).toThrow("Archived skills cannot be shared.");
  });

  it("does not expose private canonical metadata", () => {
    const result = projectGrowthSkill(makeSkill());

    for (const key of [
      "id",
      "userId",
      "schemaVersion",
      "createdAt",
      "updatedAt",
      "archivedAt",
      "normalizedTitle",
      "favorite",
      "organization",
      "tagIds",
      "dependencyIds",
      "currentAssessmentId",
    ]) {
      expect(result).not.toHaveProperty(key);
    }

    expect(JSON.stringify(result)).not.toContain("private-");
  });

  it("does not expose assessment records or evidence", () => {
    const skill = {
      ...makeSkill(),
      assessments: [
        {
          id: "private-assessment",
          notes: "private-assessment-notes",
          evidence: "private-assessment-evidence",
          assessedAt: timestamp,
          status: "recorded",
        },
      ],
      revisions: [
        {
          id: "private-revision",
        },
      ],
      practiceSessions: [
        {
          id: "private-practice-session",
        },
      ],
      associations: [
        {
          id: "private-association",
        },
      ],
    };

    const result = projectGrowthSkill(skill);

    expect(result).not.toHaveProperty("assessments");
    expect(result).not.toHaveProperty("revisions");
    expect(result).not.toHaveProperty("practiceSessions");
    expect(result).not.toHaveProperty("associations");

    expect(JSON.stringify(result)).not.toContain("private-");
  });

  it("does not expose dependency identifiers", () => {
    const result = projectGrowthSkill(
      makeSkill({
        dependencyIds: [
          "private-dependency-one",
          "private-dependency-two",
        ],
      }),
    );

    expect(result).not.toHaveProperty("dependencyIds");

    expect(JSON.stringify(result)).not.toContain(
      "private-dependency",
    );
  });

  it("does not expose the current assessment identifier", () => {
    const result = projectGrowthSkill(
      makeSkill({
        currentAssessmentId: "private-current-assessment",
      }),
    );

    expect(result).not.toHaveProperty("currentAssessmentId");

    expect(JSON.stringify(result)).not.toContain(
      "private-current-assessment",
    );
  });

  it("does not mutate canonical input documents", () => {
    const skill = Object.freeze(makeSkill());
    const before = JSON.stringify(skill);

    projectGrowthSkill(skill);

    expect(JSON.stringify(skill)).toBe(before);
  });

  it("produces deterministic shared content", () => {
    const skill = makeSkill();

    expect(projectGrowthSkill(skill)).toEqual(
      projectGrowthSkill(skill),
    );
  });
});

describe("canonical Skill fixture integrity", () => {
  it("rejects nonzero proficiency without an assessment", () => {
    expect(() =>
      makeSkill({
        currentProficiency: assessedLevel,
        currentAssessmentId: undefined,
      }),
    ).toThrow();
  });

  it("rejects zero proficiency with an assessment", () => {
    expect(() =>
      makeSkill({
        currentProficiency: 0,
        currentAssessmentId: "private-assessment",
      }),
    ).toThrow();
  });

  it("rejects self-referencing dependencies", () => {
    expect(() =>
      makeSkill({
        dependencyIds: ["skill-typescript"],
      }),
    ).toThrow();
  });

  it("rejects duplicate dependency identifiers", () => {
    expect(() =>
      makeSkill({
        dependencyIds: [
          "private-dependency",
          "private-dependency",
        ],
      }),
    ).toThrow();
  });
});
