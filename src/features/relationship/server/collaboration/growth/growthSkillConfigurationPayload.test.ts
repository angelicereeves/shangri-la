import { describe, expect, it } from "vitest";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  GROWTH_SKILL_CONFIGURATION_OPERATION,
  GROWTH_SKILL_CONFIGURATION_CAPABILITY,
  collaborativeGrowthSkillConfigurationSchema,
} from "./growthSkillConfigurationPayload";

const schema =
  collaborativeGrowthSkillConfigurationSchema;

function payload(updates: unknown) {
  return {
    expectedVersion: 1,
    updates,
  };
}

describe("collaborative Growth Skill configuration payload", () => {
  describe("operation contract", () => {
    it("uses the configuration update operation", () => {
      expect(
        GROWTH_SKILL_CONFIGURATION_OPERATION,
      ).toBe("configuration.update");
    });

    it("requires the configuration edit capability", () => {
      expect(
        GROWTH_SKILL_CONFIGURATION_CAPABILITY,
      ).toBe("configuration.edit");
    });
  });

  describe("allowed presentation changes", () => {
    it("accepts a title-only update", () => {
      expect(
        schema.parse(
          payload({ title: "TypeScript" }),
        ),
      ).toEqual({
        expectedVersion: 1,
        updates: { title: "TypeScript" },
      });
    });

    it("accepts a description-only update", () => {
      expect(
        schema.parse(
          payload({
            description: "Advanced type systems",
          }),
        ),
      ).toEqual({
        expectedVersion: 1,
        updates: {
          description: "Advanced type systems",
        },
      });
    });

    it("accepts both presentation fields", () => {
      expect(
        schema.safeParse(
          payload({
            title: "TypeScript",
            description: "Advanced type systems",
          }),
        ).success,
      ).toBe(true);
    });

    it("normalizes surrounding whitespace", () => {
      expect(
        schema.parse(
          payload({
            title: "  TypeScript  ",
            description: "  Advanced types  ",
          }),
        ).updates,
      ).toEqual({
        title: "TypeScript",
        description: "Advanced types",
      });
    });

    it("accepts explicit description removal", () => {
      expect(
        schema.parse(
          payload({ description: null }),
        ).updates,
      ).toEqual({
        description: null,
      });
    });

    it("accepts an empty description", () => {
      expect(
        schema.parse(
          payload({ description: "" }),
        ).updates,
      ).toEqual({
        description: "",
      });
    });

    it("normalizes whitespace-only descriptions", () => {
      expect(
        schema.parse(
          payload({ description: "   " }),
        ).updates,
      ).toEqual({
        description: "",
      });
    });

    it("accepts the maximum title length", () => {
      expect(
        schema.safeParse(
          payload({
            title: "a".repeat(
              GROWTH_VALIDATION_LIMITS.titleLength,
            ),
          }),
        ).success,
      ).toBe(true);
    });

    it("accepts the maximum description length", () => {
      expect(
        schema.safeParse(
          payload({
            description: "a".repeat(
              GROWTH_VALIDATION_LIMITS.descriptionLength,
            ),
          }),
        ).success,
      ).toBe(true);
    });
  });

  describe("invalid presentation changes", () => {
    it.each([
      {},
      { title: undefined },
      { description: undefined },
      { title: undefined, description: undefined },
      { title: "" },
      { title: "   " },
      { title: null },
      { title: 123 },
      { title: true },
      { title: [] },
      { title: {} },
      { description: 123 },
      { description: true },
      { description: [] },
      { description: {} },
      {
        title: "a".repeat(
          GROWTH_VALIDATION_LIMITS.titleLength + 1,
        ),
      },
      {
        description: "a".repeat(
          GROWTH_VALIDATION_LIMITS.descriptionLength + 1,
        ),
      },
    ])("rejects invalid updates %#", (updates) => {
      expect(
        schema.safeParse(payload(updates)).success,
      ).toBe(false);
    });

    it.each([
      null,
      undefined,
      [],
      "TypeScript",
      123,
      true,
    ])("rejects invalid update containers %#", (updates) => {
      expect(
        schema.safeParse(payload(updates)).success,
      ).toBe(false);
    });
  });

  describe("optimistic concurrency", () => {
    it.each([
      1,
      2,
      100,
      Number.MAX_SAFE_INTEGER,
    ])("accepts valid version %s", (expectedVersion) => {
      expect(
        schema.safeParse({
          expectedVersion,
          updates: { title: "TypeScript" },
        }).success,
      ).toBe(true);
    });

    it.each([
      0,
      -1,
      1.5,
      Number.MAX_SAFE_INTEGER + 1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      "1",
      null,
      undefined,
      true,
    ])("rejects invalid version %#", (expectedVersion) => {
      expect(
        schema.safeParse({
          expectedVersion,
          updates: { title: "TypeScript" },
        }).success,
      ).toBe(false);
    });
  });

  describe("protected Skill fields", () => {
    const protectedFields: Record<string, unknown> = {
      id: "other-skill",
      entityId: "other-skill",
      userId: "other-user",
      ownerId: "other-user",
      ownerUserId: "other-user",
      actorUserId: "other-user",
      currentProficiency: 5,
      targetProficiency: 5,
      currentAssessmentId: "assessment-1",
      organization: null,
      domainId: "domain-1",
      categoryId: "category-1",
      subcategoryId: "subcategory-1",
      tagIds: ["tag-1"],
      dependencyIds: ["skill-2"],
      favorite: true,
      notes: "Private writing",
      evidence: "Private evidence",
      archivedAt: "2026-12-29T10:00:00.000Z",
      deletedAt: "2026-12-29T10:00:00.000Z",
      createdAt: "2026-12-29T10:00:00.000Z",
      updatedAt: "2026-12-29T10:00:00.000Z",
      normalizedTitle: "injected",
      version: 99,
      schemaVersion: 99,
      expectedVersion: 99,
      status: "archived",
      unknownField: true,
    };

    it.each(
      Object.entries(protectedFields),
    )("rejects protected field %s", (field, value) => {
      expect(
        schema.safeParse(
          payload({
            [field]: value,
          }),
        ).success,
      ).toBe(false);
    });

    it.each(
      Object.entries(protectedFields),
    )(
      "rejects protected field %s alongside a valid title",
      (field, value) => {
        expect(
          schema.safeParse(
            payload({
              title: "TypeScript",
              [field]: value,
            }),
          ).success,
        ).toBe(false);
      },
    );
  });

  describe("strict request envelope", () => {
    it.each([
      "entityId",
      "resourceId",
      "userId",
      "ownerUserId",
      "actorUserId",
      "operation",
      "operationId",
      "operationType",
      "capability",
      "version",
      "title",
      "description",
      "changes",
      "unknownField",
    ])("rejects unexpected envelope field %s", (field) => {
      expect(
        schema.safeParse({
          ...payload({ title: "TypeScript" }),
          [field]: "injected",
        }).success,
      ).toBe(false);
    });

    it("rejects a missing version", () => {
      expect(
        schema.safeParse({
          updates: { title: "TypeScript" },
        }).success,
      ).toBe(false);
    });

    it("rejects missing updates", () => {
      expect(
        schema.safeParse({
          expectedVersion: 1,
        }).success,
      ).toBe(false);
    });

    it("rejects an empty envelope", () => {
      expect(schema.safeParse({}).success).toBe(false);
    });
  });
});
