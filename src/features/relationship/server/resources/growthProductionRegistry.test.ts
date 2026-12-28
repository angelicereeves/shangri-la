import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  RelationshipResourceReference,
} from "@/types/relationship/resources";

vi.mock("server-only", () => ({}));

import {
  createProductionRelationshipRegistries,
} from "./productionRegistry";

import {
  createResourceAdapterRegistry,
} from "./adapterRegistry";

import {
  growthResourceAdapters,
} from "./adapters/growthProductionAdapters";

import {
  GROWTH_RESOURCE_DEFINITIONS,
} from "../../shared/resources/growthResourceDefinitions";

const resourceTypes = [
  "skill",
  "interest",
  "development-area",
  "career-direction",
  "career-role",
  "learning-item",
  "path",
] as const;

function reference(
  resourceType: string,
): RelationshipResourceReference {
  return {
    module: "growth",
    resourceType,
    resourceId: "test-resource",
    ownerUserId: "test-owner",
  };
}

const transaction = {} as Transaction;

describe("production Growth resource registration", () => {
  it("initializes successfully", () => {
    expect(() =>
      createProductionRelationshipRegistries(),
    ).not.toThrow();
  });

  it("registers exactly seven Growth resource types", () => {
    const { resources } =
      createProductionRelationshipRegistries();

    const definitions =
      resources.registry.listDefinitions("growth");

    expect(definitions).toHaveLength(7);

    expect(
      definitions.map(
        (definition) => definition.resourceType,
      ).sort(),
    ).toEqual([...resourceTypes].sort());
  });

  it("contains no duplicate Growth resource types", () => {
    expect(
      new Set(
        growthResourceAdapters.map(
          (adapter) => adapter.definition.resourceType,
        ),
      ).size,
    ).toBe(7);
  });

  it.each(resourceTypes)(
    "registers the canonical presentation for %s",
    (resourceType) => {
      const { resources } =
        createProductionRelationshipRegistries();

      const canonical = Object.values(
        GROWTH_RESOURCE_DEFINITIONS,
      ).find(
        (definition) =>
          definition.resourceType === resourceType,
      );

      expect(canonical).toBeDefined();

      expect(
        resources.registry.getDefinition(
          "growth",
          resourceType,
        ),
      ).toMatchObject({
        module: "growth",
        resourceType,
        singularLabel: canonical?.singularLabel,
        pluralLabel: canonical?.pluralLabel,
      });
    },
  );

  it.each(resourceTypes)(
    "enables associated access for %s",
    (resourceType) => {
      const { resources } =
        createProductionRelationshipRegistries();

      expect(() =>
        resources.registry.assertSupportedMode(
          reference(resourceType),
          "associated",
        ),
      ).not.toThrow();
    },
  );

  it.each(resourceTypes)(
    "enables shared access for %s",
    (resourceType) => {
      const { resources } =
        createProductionRelationshipRegistries();

      expect(() =>
        resources.registry.assertSupportedMode(
          reference(resourceType),
          "shared",
        ),
      ).not.toThrow();
    },
  );

  it.each(resourceTypes)(
    "temporarily disables collaborative access for %s",
    (resourceType) => {
      const { resources } =
        createProductionRelationshipRegistries();

      expect(() =>
        resources.registry.assertSupportedMode(
          reference(resourceType),
          "collaborative",
        ),
      ).toThrow("PERMISSION_DENIED");

      expect(
        resources.registry.getDefinition(
          "growth",
          resourceType,
        ).collaborativeCapabilities,
      ).toEqual([]);
    },
  );

  it.each(resourceTypes)(
    "rejects premature configuration capabilities for %s",
    (resourceType) => {
      const { resources } =
        createProductionRelationshipRegistries();

      expect(() =>
        resources.registry.assertSupportedCapabilities(
          reference(resourceType),
          ["configuration.edit"],
        ),
      ).toThrow("PERMISSION_DENIED");
    },
  );

  it("preserves canonical collaboration definitions", () => {
    createProductionRelationshipRegistries();

    for (const definition of Object.values(
      GROWTH_RESOURCE_DEFINITIONS,
    )) {
      expect(definition.supportedModes).toContain(
        "collaborative",
      );

      expect(
        definition.collaborativeCapabilities.map(
          (capability) => capability.id,
        ),
      ).toContain("configuration.edit");
    }
  });

  it("does not register Growth mutation operations", () => {
    const { operations } =
      createProductionRelationshipRegistries();

    expect(
      operations.listOperations().filter(
        (definition) => definition.module === "growth",
      ),
    ).toEqual([]);
  });

  it.each(resourceTypes)(
    "rejects unimplemented mutations for %s",
    (resourceType) => {
      const { operations } =
        createProductionRelationshipRegistries();

      expect(() =>
        operations.resolveOperation(
          reference(resourceType),
          "configuration.update",
        ),
      ).toThrow("Unsupported collaborative operation");
    },
  );

  it.each([
    "learning-unit",
    "path-step",
    "assessment",
    "practice-session",
    "practice-activity",
    "domain",
    "category",
    "subcategory",
    "tag",
    "event",
    "history",
    "unknown",
  ])(
    "rejects unsupported standalone resource %s",
    (resourceType) => {
      const { resources } =
        createProductionRelationshipRegistries();

      expect(() =>
        resources.registry.getDefinition(
          "growth",
          resourceType,
        ),
      ).toThrow("Unsupported resource type");
    },
  );

  it("rejects unsupported resource discovery", async () => {
    const { resources } =
      createProductionRelationshipRegistries();

    await expect(
      resources.discoverOwnedResources(
        "growth",
        "practice-session",
        {
          ownerUserId: "test-owner",
          limit: 10,
        },
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("rejects unsupported summary retrieval", async () => {
    const { resources } =
      createProductionRelationshipRegistries();

    await expect(
      resources.readOwnedSummary(
        transaction,
        reference("path-step"),
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("rejects unsupported shared-content retrieval", async () => {
    const { resources } =
      createProductionRelationshipRegistries();

    await expect(
      resources.readSharedContent(
        transaction,
        reference("learning-unit"),
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("rejects duplicate adapter registration", () => {
    expect(() =>
      createResourceAdapterRegistry([
        ...growthResourceAdapters,
        growthResourceAdapters[0],
      ]),
    ).toThrow("Duplicate resource definition");
  });

  it("protects production adapters from modification", () => {
    expect(
      Object.isFrozen(growthResourceAdapters),
    ).toBe(true);

    for (const adapter of growthResourceAdapters) {
      expect(Object.isFrozen(adapter)).toBe(true);
      expect(Object.isFrozen(adapter.definition)).toBe(true);

      expect(
        Object.isFrozen(
          adapter.definition.supportedModes,
        ),
      ).toBe(true);

      expect(
        Object.isFrozen(
          adapter.definition.collaborativeCapabilities,
        ),
      ).toBe(true);
    }
  });

  it("preserves previously registered modules", () => {
    const { resources } =
      createProductionRelationshipRegistries();

    expect(
      resources.registry.listDefinitions("schedule"),
    ).toHaveLength(3);

    expect(
      resources.registry.getDefinition("habits", "habit"),
    ).toBeDefined();

    expect(
      resources.registry.getDefinition("goals", "goal"),
    ).toBeDefined();
  });

  it("preserves existing collaborative operations", () => {
    const { operations } =
      createProductionRelationshipRegistries();

    for (const moduleName of [
      "schedule",
      "habits",
      "goals",
    ]) {
      expect(
        operations.listOperations().some(
          (definition) => definition.module === moduleName,
        ),
      ).toBe(true);
    }
  });

  it("does not prematurely register Wellness resources", () => {
    const { resources } =
      createProductionRelationshipRegistries();

    expect(
      resources.registry.listDefinitions("wellness"),
    ).toEqual([]);
  });
});
