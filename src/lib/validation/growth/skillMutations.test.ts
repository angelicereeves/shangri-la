import {
  describe,
  expect,
  it,
} from "vitest";

import {
  GROWTH_SKILL_REQUEST_SCHEMAS,
  isGrowthSkillOperation,
  growthCreateSkillPayloadSchema,
  growthUpdateSkillPayloadSchema,
  growthRecordAssessmentPayloadSchema,
  growthCorrectAssessmentPayloadSchema,
} from "./skillMutations";

const TIMESTAMP =
  "2026-12-16T10:00:00.000Z";

const VERSIONED = {
  entityId: "entity-001",
  expectedVersion: 1,
};

const CREATE = {
  title: "TypeScript",
};

const ASSESSMENT = {
  skillId: "skill-001",
  proficiency: 3,
  assessedAt: TIMESTAMP,
};

describe("Growth skill mutation contracts", () => {
  it("defines exactly eight supported operations", () => {
    expect(
      Object.keys(GROWTH_SKILL_REQUEST_SCHEMAS),
    ).toStrictEqual([
      "skill.createSkill",
      "skill.updateSkill",
      "skill.archiveSkill",
      "skill.restoreSkill",
      "skill.recordAssessment",
      "skill.correctAssessment",
      "skill.voidAssessment",
      "skill.restoreAssessment",
    ]);

    expect(
      Object.isFrozen(GROWTH_SKILL_REQUEST_SCHEMAS),
    ).toBe(true);
  });

  it.each([
    null,
    undefined,
    "constructor",
    "__proto__",
    "skill.deleteSkill",
    "organization.createDomain",
  ])("rejects unsupported operation %s", (value) => {
    expect(isGrowthSkillOperation(value)).toBe(false);
  });

  it("creates a skill with sensible defaults", () => {
    expect(
      growthCreateSkillPayloadSchema.parse(CREATE),
    ).toMatchObject({
      title: "TypeScript",
      favorite: false,
      tagIds: [],
      dependencyIds: [],
    });
  });

  it("accepts optional skill configuration", () => {
    expect(
      growthCreateSkillPayloadSchema.safeParse({
        ...CREATE,
        description: "Typed JavaScript",
        favorite: true,
        targetProficiency: 5,
        tagIds: ["tag-001"],
        dependencyIds: ["skill-002"],
      }).success,
    ).toBe(true);
  });

  it.each([
    { userId: "another-user" },
    { currentProficiency: 5 },
    { currentAssessmentId: "assessment-001" },
    { version: 1 },
    { archivedAt: TIMESTAMP },
    { normalizedTitle: "typescript" },
  ])("rejects controlled creation fields %j", (extra) => {
    expect(
      growthCreateSkillPayloadSchema.safeParse({
        ...CREATE,
        ...extra,
      }).success,
    ).toBe(false);
  });

  it("rejects duplicate dependencies", () => {
    expect(
      growthCreateSkillPayloadSchema.safeParse({
        ...CREATE,
        dependencyIds: [
          "skill-002",
          "skill-002",
        ],
      }).success,
    ).toBe(false);
  });

  it("supports clearing optional skill fields", () => {
    expect(
      growthUpdateSkillPayloadSchema.safeParse({
        ...VERSIONED,
        changes: {
          description: null,
          organization: null,
          targetProficiency: null,
        },
      }).success,
    ).toBe(true);
  });

  it("supports clearing association arrays", () => {
    expect(
      growthUpdateSkillPayloadSchema.safeParse({
        ...VERSIONED,
        changes: {
          tagIds: [],
          dependencyIds: [],
        },
      }).success,
    ).toBe(true);
  });

  it("rejects empty skill changes", () => {
    expect(
      growthUpdateSkillPayloadSchema.safeParse({
        ...VERSIONED,
        changes: {},
      }).success,
    ).toBe(false);
  });

  it("rejects direct proficiency updates", () => {
    expect(
      growthUpdateSkillPayloadSchema.safeParse({
        ...VERSIONED,
        changes: {
          currentProficiency: 5,
        },
      }).success,
    ).toBe(false);
  });

  it.each([0, 6, -1, 2.5])(
    "rejects invalid assessment proficiency %s",
    (proficiency) => {
      expect(
        growthRecordAssessmentPayloadSchema.safeParse({
          ...ASSESSMENT,
          proficiency,
        }).success,
      ).toBe(false);
    },
  );

  it.each([1, 2, 3, 4, 5])(
    "accepts assessment proficiency %s",
    (proficiency) => {
      expect(
        growthRecordAssessmentPayloadSchema.safeParse({
          ...ASSESSMENT,
          proficiency,
        }).success,
      ).toBe(true);
    },
  );

  it.each([
    { status: "voided" },
    { revisionNumber: 1 },
    { currentRevisionId: "revision-001" },
    { userId: "another-user" },
  ])("rejects controlled assessment fields %j", (extra) => {
    expect(
      growthRecordAssessmentPayloadSchema.safeParse({
        ...ASSESSMENT,
        ...extra,
      }).success,
    ).toBe(false);
  });

  it("supports assessment corrections", () => {
    expect(
      growthCorrectAssessmentPayloadSchema.safeParse({
        ...VERSIONED,
        changes: {
          proficiency: 4,
          notes: null,
          evidence: null,
        },
        reason: "Corrected assessment",
      }).success,
    ).toBe(true);
  });

  it("rejects changing assessment ownership", () => {
    expect(
      growthCorrectAssessmentPayloadSchema.safeParse({
        ...VERSIONED,
        changes: {
          skillId: "another-skill",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects empty assessment corrections", () => {
    expect(
      growthCorrectAssessmentPayloadSchema.safeParse({
        ...VERSIONED,
        changes: {},
      }).success,
    ).toBe(false);
  });

  const requests = [
    ["skill.createSkill", CREATE],
    ["skill.updateSkill", {
      ...VERSIONED,
      changes: { favorite: true },
    }],
    ["skill.archiveSkill", VERSIONED],
    ["skill.restoreSkill", VERSIONED],
    ["skill.recordAssessment", ASSESSMENT],
    ["skill.correctAssessment", {
      ...VERSIONED,
      changes: { proficiency: 4 },
    }],
    ["skill.voidAssessment", VERSIONED],
    ["skill.restoreAssessment", VERSIONED],
  ] as const;

  it.each(requests)(
    "validates the %s request envelope",
    (operationType, payload) => {
      const schema =
        GROWTH_SKILL_REQUEST_SCHEMAS[operationType];

      const request = {
        operationId: "operation-001",
        operationType,
        payload,
      };

      expect(schema.safeParse(request).success)
        .toBe(true);

      expect(schema.safeParse({
        ...request,
        userId: "another-user",
      }).success).toBe(false);

      expect(schema.safeParse({
        ...request,
        operationType: "skill.unsupported",
      }).success).toBe(false);
    },
  );
});
