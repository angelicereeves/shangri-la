import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import type { GrowthSkill } from "@/types/growth/skills";

import {
  calculateGrowthSkillConfigurationExpectation,
  assertGrowthSkillConfigurationIntegrity,
} from "./growthSkillConfigurationIntegrity";

import type {
  CollaborativeGrowthSkillConfigurationUpdates,
} from "./growthSkillConfigurationPayload";

const CREATED_AT =
  "2026-12-29T08:00:00.000Z";

const UPDATED_AT =
  "2026-12-29T09:00:00.000Z";

function createSkill(): GrowthSkill {
  return {
    id: "skill-1",
    userId: "owner-1",
    schemaVersion: 1,
    version: 1,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,

    title: "TypeScript",
    normalizedTitle: "typescript",
    description: "Original description",

    favorite: true,
    tagIds: [],
    dependencyIds: [],

    currentProficiency: 0,
    targetProficiency: 3,
  };
}

function createInput(
  updates: CollaborativeGrowthSkillConfigurationUpdates = {
    title: "Advanced TypeScript",
  },
) {
  const stored = createSkill();

  const expected =
    calculateGrowthSkillConfigurationExpectation(
      stored,
      updates,
      UPDATED_AT,
    );

  return {
    stored,
    proposed: expected.candidate,
    updates,
    timestamp: UPDATED_AT,

    result: {
      entityId: stored.id,
      version: expected.candidate.version,
      changed: expected.changed,
    },

    writeCount: Number(expected.changed),
  };
}

describe("collaborative Growth Skill configuration integrity", () => {
  describe("authorized changes", () => {
    it("accepts a title update", () => {
      const result =
        assertGrowthSkillConfigurationIntegrity(
          createInput(),
        );

      expect(result.changed).toBe(true);

      expect(result.changedFields).toEqual([
        "title",
      ]);

      expect(result.candidate).toMatchObject({
        title: "Advanced TypeScript",
        normalizedTitle: "advanced typescript",
        version: 2,
        updatedAt: UPDATED_AT,
      });
    });

    it("accepts a description update", () => {
      const result =
        assertGrowthSkillConfigurationIntegrity(
          createInput({
            description: "Updated description",
          }),
        );

      expect(result.changedFields).toEqual([
        "description",
      ]);

      expect(result.candidate.description)
        .toBe("Updated description");
    });

    it("accepts both presentation changes", () => {
      const result =
        assertGrowthSkillConfigurationIntegrity(
          createInput({
            title: "JavaScript",
            description: "Language fundamentals",
          }),
        );

      expect(result.changedFields).toEqual([
        "title",
        "description",
      ]);

      expect(result.candidate.version).toBe(2);
    });

    it("accepts explicit description removal", () => {
      const result =
        assertGrowthSkillConfigurationIntegrity(
          createInput({
            description: null,
          }),
        );

      expect(result.changed).toBe(true);

      expect(
        Object.hasOwn(
          result.candidate,
          "description",
        ),
      ).toBe(false);
    });

    it("preserves an explicit empty description", () => {
      const result =
        assertGrowthSkillConfigurationIntegrity(
          createInput({
            description: "",
          }),
        );

      expect(result.candidate.description).toBe("");
    });

    it("does not mutate the stored entity", () => {
      const input = createInput();

      assertGrowthSkillConfigurationIntegrity(
        input,
      );

      expect(input.stored).toEqual(createSkill());
    });
  });

  describe("unchanged outcomes", () => {
    it("preserves all canonical state for an unchanged title", () => {
      const result =
        assertGrowthSkillConfigurationIntegrity(
          createInput({
            title: "TypeScript",
          }),
        );

      expect(result.changed).toBe(false);
      expect(result.changedFields).toEqual([]);
      expect(result.candidate).toEqual(createSkill());
    });

    it("preserves all canonical state for an unchanged description", () => {
      const result =
        assertGrowthSkillConfigurationIntegrity(
          createInput({
            description: "Original description",
          }),
        );

      expect(result.changed).toBe(false);
      expect(result.candidate).toEqual(createSkill());
    });

    it("does not rewrite an already absent description", () => {
      const stored = createSkill();

      delete stored.description;

      const result =
        calculateGrowthSkillConfigurationExpectation(
          stored,
          { description: null },
          UPDATED_AT,
        );

      expect(result.changed).toBe(false);
      expect(result.candidate).toEqual(stored);
    });

    it("rejects canonical writes for an unchanged outcome", () => {
      const input = createInput({
        title: "TypeScript",
      });

      expect(() =>
        assertGrowthSkillConfigurationIntegrity({
          ...input,
          writeCount: 1,
        }),
      ).toThrow();
    });
  });

  describe("protected canonical fields", () => {
    const protectedFields = [
      ["id", "other-skill"],
      ["userId", "other-owner"],
      ["schemaVersion", 2],
      ["createdAt", UPDATED_AT],
      ["archivedAt", UPDATED_AT],
      ["favorite", false],
      ["currentProficiency", 5],
      ["targetProficiency", 5],
      ["currentAssessmentId", "assessment-1"],
      ["tagIds", ["tag-1"]],
      ["dependencyIds", ["skill-2"]],
      ["organization", { domainId: "domain-1" }],
      ["notes", "Injected private writing"],
      ["unknownField", true],
    ] as const;

    it.each(protectedFields)(
      "rejects changes to %s",
      (field, value) => {
        const input = createInput();

        const proposed = {
          ...input.proposed,
          [field]: value,
        };

        expect(() =>
          assertGrowthSkillConfigurationIntegrity({
            ...input,
            proposed,
          }),
        ).toThrow();
      },
    );

    it("rejects removal of a protected property", () => {
      const input = createInput();

      delete input.proposed.targetProficiency;

      expect(() =>
        assertGrowthSkillConfigurationIntegrity(input),
      ).toThrow();
    });
  });

  describe("derived fields and metadata", () => {
    it("rejects an incorrect normalized title", () => {
      const input = createInput();

      input.proposed.normalizedTitle = "incorrect";

      expect(() =>
        assertGrowthSkillConfigurationIntegrity(input),
      ).toThrow();
    });

    it("rejects an unexpected title", () => {
      const input = createInput();

      input.proposed.title = "Unexpected title";

      expect(() =>
        assertGrowthSkillConfigurationIntegrity(input),
      ).toThrow();
    });

    it("rejects an unrequested description change", () => {
      const input = createInput();

      input.proposed.description = "Unexpected";

      expect(() =>
        assertGrowthSkillConfigurationIntegrity(input),
      ).toThrow();
    });

    it("rejects an incorrect version increment", () => {
      const input = createInput();

      input.proposed.version = 3;

      expect(() =>
        assertGrowthSkillConfigurationIntegrity(input),
      ).toThrow();
    });

    it("rejects an incorrect update timestamp", () => {
      const input = createInput();

      input.proposed.updatedAt = CREATED_AT;

      expect(() =>
        assertGrowthSkillConfigurationIntegrity(input),
      ).toThrow();
    });

    it("rejects version changes during a no-op", () => {
      const input = createInput({
        title: "TypeScript",
      });

      input.proposed.version = 2;

      expect(() =>
        assertGrowthSkillConfigurationIntegrity(input),
      ).toThrow();
    });

    it("rejects version overflow", () => {
      const stored = createSkill();

      stored.version = Number.MAX_SAFE_INTEGER;

      expect(() =>
        calculateGrowthSkillConfigurationExpectation(
          stored,
          { title: "New title" },
          UPDATED_AT,
        ),
      ).toThrow();
    });
  });

  describe("canonical mutation result integrity", () => {
    it("rejects an incorrect result entity identifier", () => {
      const input = createInput();

      input.result.entityId = "other-skill";

      expect(() =>
        assertGrowthSkillConfigurationIntegrity(input),
      ).toThrow();
    });

    it("rejects an incorrect result version", () => {
      const input = createInput();

      input.result.version = 99;

      expect(() =>
        assertGrowthSkillConfigurationIntegrity(input),
      ).toThrow();
    });

    it("rejects an incorrect changed flag", () => {
      const input = createInput();

      input.result.changed = false;

      expect(() =>
        assertGrowthSkillConfigurationIntegrity(input),
      ).toThrow();
    });

    it.each([0, 2, 3, -1, 1.5])(
      "rejects an incorrect changed write count: %s",
      (writeCount) => {
        expect(() =>
          assertGrowthSkillConfigurationIntegrity({
            ...createInput(),
            writeCount,
          }),
        ).toThrow();
      },
    );
  });
});
