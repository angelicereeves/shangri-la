import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import type {
  GrowthInterest,
  GrowthDevelopmentArea,
} from "@/types/growth/personal";

import type {
  GrowthCareerDirection,
  GrowthCareerRole,
} from "@/types/growth/career";

import {
  GROWTH_INITIAL_STATUSES,
} from "@/types/growth/lifecycle";

import {
  calculateGrowthSimpleConfigurationExpectation,
  assertGrowthSimpleConfigurationIntegrity,
} from "./growthSimpleConfigurationIntegrity";

import type {
  GrowthSimpleConfigurationEntity,
  GrowthSimpleConfigurationUpdates,
} from "./growthSimpleConfigurationIntegrity";

const CREATED_AT = "2026-12-29T08:00:00.000Z";
const UPDATED_AT = "2026-12-29T09:00:00.000Z";

function createBase() {
  return {
    id: "entity-1",
    userId: "owner-1",
    schemaVersion: 1 as const,
    version: 1,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,

    title: "Original title",
    normalizedTitle: "original title",
    description: "Original description",

    favorite: true,
    tagIds: ["tag-1"],
    notes: "Private owner notes",
  };
}

function createInterest(): GrowthInterest {
  return {
    ...createBase(),
    motivation: "Private motivation",
  };
}

function createDevelopmentArea(): GrowthDevelopmentArea {
  return {
    ...createBase(),
    motivation: "Private motivation",
    desiredOutcome: "Private desired outcome",
  };
}

function createCareerDirection(): GrowthCareerDirection {
  return {
    ...createBase(),
    status: GROWTH_INITIAL_STATUSES.careerDirection,
    motivation: "Private motivation",
    desiredOutcome: "Private desired outcome",
    skillIds: ["skill-1"],
    pathIds: ["path-1"],
  };
}

function createCareerRole(): GrowthCareerRole {
  return {
    ...createBase(),
    directionIds: ["direction-1"],
    responsibilities: "Private responsibilities",
    qualifications: "Private qualifications",
    skillRequirements: [
      {
        skillId: "skill-1",
        requiredProficiency: 3,
        notes: "Private requirement notes",
      },
    ],
  };
}

const fixtures = [
  {
    resourceType: "interest",
    create: createInterest,
    protectedFields: ["motivation"],
  },
  {
    resourceType: "development-area",
    create: createDevelopmentArea,
    protectedFields: [
      "motivation",
      "desiredOutcome",
    ],
  },
  {
    resourceType: "career-direction",
    create: createCareerDirection,
    protectedFields: [
      "status",
      "motivation",
      "desiredOutcome",
      "skillIds",
      "pathIds",
    ],
  },
  {
    resourceType: "career-role",
    create: createCareerRole,
    protectedFields: [
      "directionIds",
      "responsibilities",
      "qualifications",
      "skillRequirements",
    ],
  },
] as const;

function createInput(
  stored: GrowthSimpleConfigurationEntity,
  updates: GrowthSimpleConfigurationUpdates = {
    title: "Updated title",
  },
) {
  const expected =
    calculateGrowthSimpleConfigurationExpectation(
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

describe.each(fixtures)(
  "collaborative Growth $resourceType configuration integrity",
  ({ create, protectedFields }) => {
    it("accepts an authorized title update", () => {
      const result =
        assertGrowthSimpleConfigurationIntegrity(
          createInput(create()),
        );

      expect(result.changed).toBe(true);
      expect(result.changedFields).toEqual(["title"]);

      expect(result.candidate).toEqual({
        ...create(),
        title: "Updated title",
        normalizedTitle: "updated title",
        version: 2,
        updatedAt: UPDATED_AT,
      });
    });

    it("accepts a description update", () => {
      const result =
        assertGrowthSimpleConfigurationIntegrity(
          createInput(create(), {
            description: "Updated description",
          }),
        );

      expect(result.changedFields).toEqual([
        "description",
      ]);

      expect(result.candidate).toEqual({
        ...create(),
        description: "Updated description",
        version: 2,
        updatedAt: UPDATED_AT,
      });
    });

    it("accepts both presentation updates", () => {
      const result =
        assertGrowthSimpleConfigurationIntegrity(
          createInput(create(), {
            title: "New title",
            description: "New description",
          }),
        );

      expect(result.changedFields).toEqual([
        "title",
        "description",
      ]);

      expect(result.candidate).toEqual({
        ...create(),
        title: "New title",
        normalizedTitle: "new title",
        description: "New description",
        version: 2,
        updatedAt: UPDATED_AT,
      });
    });

    it("removes an explicitly cleared description", () => {
      const result =
        assertGrowthSimpleConfigurationIntegrity(
          createInput(create(), {
            description: null,
          }),
        );

      expect(result.changed).toBe(true);

      expect(
        Object.hasOwn(result.candidate, "description"),
      ).toBe(false);
    });

    it("preserves an explicitly empty description", () => {
      const result =
        assertGrowthSimpleConfigurationIntegrity(
          createInput(create(), {
            description: "",
          }),
        );

      expect(result.candidate.description).toBe("");
      expect(result.changed).toBe(true);
    });

    it("does not mutate the original canonical entity", () => {
      const stored = create();

      assertGrowthSimpleConfigurationIntegrity(
        createInput(stored),
      );

      expect(stored).toEqual(create());
    });

    it.each([
      { title: "Original title" },
      { description: "Original description" },
      {
        title: "Original title",
        description: "Original description",
      },
    ])("preserves canonical state for no-op %j", (updates) => {
      const result =
        assertGrowthSimpleConfigurationIntegrity(
          createInput(create(), updates),
        );

      expect(result.changed).toBe(false);
      expect(result.changedFields).toEqual([]);
      expect(result.candidate).toEqual(create());
    });

    it("does not rewrite an absent description", () => {
      const stored = create();
      delete stored.description;

      const result =
        assertGrowthSimpleConfigurationIntegrity(
          createInput(stored, {
            description: null,
          }),
        );

      expect(result.changed).toBe(false);
      expect(result.candidate).toEqual(stored);
    });

    it("rejects a canonical write for a no-op", () => {
      const input = createInput(create(), {
        title: "Original title",
      });

      expect(() =>
        assertGrowthSimpleConfigurationIntegrity({
          ...input,
          writeCount: 1,
        }),
      ).toThrow();
    });

    it.each([
      ["id", "different-entity"],
      ["userId", "different-owner"],
      ["schemaVersion", 2],
      ["createdAt", UPDATED_AT],
      ["archivedAt", UPDATED_AT],
      ["favorite", false],
      ["tagIds", ["different-tag"]],
      ["notes", "Unauthorized private writing"],
      ["organization", { domainId: "domain-1" }],
      ["unknownField", true],
    ] as const)(
      "rejects protected field changes to %s",
      (field, value) => {
        const input = createInput(create());

        expect(() =>
          assertGrowthSimpleConfigurationIntegrity({
            ...input,
            proposed: {
              ...input.proposed,
              [field]: value,
            },
          }),
        ).toThrow();
      },
    );

    it.each([...protectedFields])(
      "rejects resource-specific changes to %s",
      (field) => {
        const input = createInput(create());

        expect(() =>
          assertGrowthSimpleConfigurationIntegrity({
            ...input,
            proposed: {
              ...input.proposed,
              [field]: "Unauthorized change",
            },
          }),
        ).toThrow();
      },
    );

    it.each([...protectedFields])(
      "rejects removal of resource-specific field %s",
      (field) => {
        const input = createInput(create());

        const proposed = structuredClone(input.proposed);

        Reflect.deleteProperty(proposed, field);

        expect(() =>
          assertGrowthSimpleConfigurationIntegrity({
            ...input,
            proposed,
          }),
        ).toThrow();
      },
    );

    it("rejects removal of private notes", () => {
      const input = createInput(create());
      delete input.proposed.notes;

      expect(() =>
        assertGrowthSimpleConfigurationIntegrity(input),
      ).toThrow();
    });

    it.each([
      ["normalizedTitle", "incorrect"],
      ["title", "Unexpected title"],
      ["description", "Unexpected description"],
      ["version", 3],
      ["updatedAt", CREATED_AT],
    ] as const)(
      "rejects incorrect prepared field %s",
      (field, value) => {
        const input = createInput(create());

        expect(() =>
          assertGrowthSimpleConfigurationIntegrity({
            ...input,
            proposed: {
              ...input.proposed,
              [field]: value,
            },
          }),
        ).toThrow();
      },
    );

    it("rejects version changes during a no-op", () => {
      const input = createInput(create(), {
        title: "Original title",
      });

      input.proposed.version = 2;

      expect(() =>
        assertGrowthSimpleConfigurationIntegrity(input),
      ).toThrow();
    });

    it("rejects timestamp changes during a no-op", () => {
      const input = createInput(create(), {
        title: "Original title",
      });

      input.proposed.updatedAt = UPDATED_AT;

      expect(() =>
        assertGrowthSimpleConfigurationIntegrity(input),
      ).toThrow();
    });

    it("rejects version overflow", () => {
      const stored = create();
      stored.version = Number.MAX_SAFE_INTEGER;

      expect(() =>
        calculateGrowthSimpleConfigurationExpectation(
          stored,
          { title: "Updated title" },
          UPDATED_AT,
        ),
      ).toThrow();
    });

    it("rejects an incorrect result entity identifier", () => {
      const input = createInput(create());
      input.result.entityId = "other-entity";

      expect(() =>
        assertGrowthSimpleConfigurationIntegrity(input),
      ).toThrow();
    });

    it("rejects an incorrect result version", () => {
      const input = createInput(create());
      input.result.version = 99;

      expect(() =>
        assertGrowthSimpleConfigurationIntegrity(input),
      ).toThrow();
    });

    it("rejects an incorrect changed flag", () => {
      const input = createInput(create());
      input.result.changed = false;

      expect(() =>
        assertGrowthSimpleConfigurationIntegrity(input),
      ).toThrow();
    });

    it.each([0, 2, 3, -1, 1.5])(
      "rejects an incorrect canonical write count %s",
      (writeCount) => {
        expect(() =>
          assertGrowthSimpleConfigurationIntegrity({
            ...createInput(create()),
            writeCount,
          }),
        ).toThrow();
      },
    );
  },
);
