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

const collaborativeResourceTypes = [
  "skill",
  "interest",
  "development-area",
  "career-direction",
  "career-role",
  "learning-item",
  "path",
] as const;

const readOnlyResourceTypes = [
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

  it.each(readOnlyResourceTypes)(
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

  it.each(readOnlyResourceTypes)(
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

  it("registers exactly the verified Growth mutation operations", () => {
    const { operations } =
      createProductionRelationshipRegistries();

    expect(
      operations.listOperations().filter(
        (definition) => definition.module === "growth",
      ),
    ).toEqual(
      [
        ...collaborativeResourceTypes.slice(0, 5).map((resourceType) => ({
          module: "growth",
          resourceType,
          operation: "configuration.update",
          requiredCapability: "configuration.edit",
        })),
        {
          module: "growth",
          resourceType: "learning-item",
          operation: "configuration.update",
          requiredCapability: "configuration.edit",
        },
        {
          module: "growth",
          resourceType: "learning-item",
          operation: "progress.update",
          requiredCapability: "progress.edit",
        },
        {
          module: "growth",
          resourceType: "learning-item",
          operation: "children.create",
          requiredCapability: "children.manage",
        },
        {
          module: "growth",
          resourceType: "learning-item",
          operation: "children.update",
          requiredCapability: "children.manage",
        },
        {
          module: "growth",
          resourceType: "learning-item",
          operation: "children.progress",
          requiredCapability: "children.progress",
        },
        {
          module: "growth",
          resourceType: "path",
          operation: "configuration.update",
          requiredCapability: "configuration.edit",
        },
        {
          module: "growth",
          resourceType: "path",
          operation: "children.create",
          requiredCapability: "children.manage",
        },
        {
          module: "growth",
          resourceType: "path",
          operation: "children.update",
          requiredCapability: "children.manage",
        },
        {
          module: "growth",
          resourceType: "path",
          operation: "children.reorder",
          requiredCapability: "children.manage",
        },
        {
          module: "growth",
          resourceType: "path",
          operation: "children.progress",
          requiredCapability: "children.progress",
        },
      ],
    );
  });


  it.each(readOnlyResourceTypes)(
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

describe("production Growth Skill collaboration", () => {
  it("enables exactly the supported Skill sharing modes", () => {
    const { resources } =
      createProductionRelationshipRegistries();

    const definition =
      resources.registry.getDefinition(
        "growth",
        "skill",
      );

    expect(definition.supportedModes).toEqual([
      "associated",
      "shared",
      "collaborative",
    ]);
  });

  it("enables only the verified Skill configuration capability", () => {
    const { resources } =
      createProductionRelationshipRegistries();

    const definition =
      resources.registry.getDefinition(
        "growth",
        "skill",
      );

    expect(
      definition.collaborativeCapabilities.map(
        (capability) => capability.id,
      ),
    ).toEqual(["configuration.edit"]);

    expect(() =>
      resources.registry.assertSupportedCapabilities(
        reference("skill"),
        ["configuration.edit"],
      ),
    ).not.toThrow();
  });

  it("allows collaborative Skill sharing", () => {
    const { resources } =
      createProductionRelationshipRegistries();

    expect(() =>
      resources.registry.assertSupportedMode(
        reference("skill"),
        "collaborative",
      ),
    ).not.toThrow();
  });

  it("resolves the canonical Skill configuration operation", () => {
    const { operations } =
      createProductionRelationshipRegistries();

    const adapter = operations.resolveOperation(
      reference("skill"),
      "configuration.update",
    );

    expect(adapter.definition).toEqual({
      module: "growth",
      resourceType: "skill",
      operation: "configuration.update",
      requiredCapability: "configuration.edit",
    });

    expect(typeof adapter.validatePayload)
      .toBe("function");

    expect(typeof adapter.prepareMutation)
      .toBe("function");
  });

  it.each([
    "progress.edit",
    "children.manage",
    "children.progress",
    "lifecycle.edit",
    "assessment.edit",
    "ownership.edit",
  ])(
    "rejects unsupported Skill capability %s",
    (capability) => {
      const { resources } =
        createProductionRelationshipRegistries();

      expect(() =>
        resources.registry.assertSupportedCapabilities(
          reference("skill"),
          [capability],
        ),
      ).toThrow("PERMISSION_DENIED");
    },
  );

  it.each([
    "progress.update",
    "children.create",
    "children.update",
    "children.delete",




    "assessment.create",
    "configuration.delete",
    "skill.archive",
    "skill.restore",
    "skill.create",
    "skill.update",
  ])(
    "rejects unsupported Skill operation %s",
    (operation) => {
      const { operations } =
        createProductionRelationshipRegistries();

      expect(() =>
        operations.resolveOperation(
          reference("skill"),
          operation,
        ),
      ).toThrow("Unsupported collaborative operation");
    },
  );

  it("validates Skill configuration through the production operation adapter", () => {
    const { operations } =
      createProductionRelationshipRegistries();

    const adapter = operations.resolveOperation(
      reference("skill"),
      "configuration.update",
    );

    expect(
      adapter.validatePayload({
        expectedVersion: 1,
        updates: {
          title: "Updated Skill",
          description: null,
        },
      }),
    ).toEqual({
      expectedVersion: 1,
      updates: {
        title: "Updated Skill",
        description: null,
      },
    });
  });

  it.each([
    "favorite",
    "currentProficiency",
    "targetProficiency",
    "dependencyIds",
    "tagIds",
    "organization",
    "archivedAt",
    "userId",
    "id",
    "version",
    "normalizedTitle",
    "notes",
  ])(
    "rejects protected Skill field %s through the production adapter",
    (field) => {
      const { operations } =
        createProductionRelationshipRegistries();

      const adapter = operations.resolveOperation(
        reference("skill"),
        "configuration.update",
      );

      expect(() =>
        adapter.validatePayload({
          expectedVersion: 1,
          updates: {
            title: "Valid title",
            [field]: null,
          },
        }),
      ).toThrow();
    },
  );

  it("protects enabled capability metadata from modification", () => {
    const adapter = growthResourceAdapters.find(
      (candidate) =>
        candidate.definition.resourceType === "skill",
    );

    expect(adapter).toBeDefined();

    expect(
      Object.isFrozen(
        adapter?.definition.collaborativeCapabilities[0],
      ),
    ).toBe(true);
  });

  it("preserves the canonical policy for disabled Growth resources", () => {
    const { resources } =
      createProductionRelationshipRegistries();

    for (const resourceType of readOnlyResourceTypes) {
      const production =
        resources.registry.getDefinition(
          "growth",
          resourceType,
        );

      const canonical = Object.values(
        GROWTH_RESOURCE_DEFINITIONS,
      ).find(
        (definition) =>
          definition.resourceType === resourceType,
      );

      expect(production.supportedModes).toEqual([
        "associated",
        "shared",
      ]);

      expect(production.collaborativeCapabilities)
        .toEqual([]);

      expect(canonical?.supportedModes)
        .toContain("collaborative");

      expect(
        canonical?.collaborativeCapabilities.length,
      ).toBeGreaterThan(0);
    }
  });
});
describe("production Growth simple configuration collaboration", () => {
  it.each(collaborativeResourceTypes.filter(
    (resourceType) => resourceType !== "skill",
  ).filter(
    (resourceType) =>
      resourceType !== "learning-item" && resourceType !== "path",
  ))(
    "enables only presentation configuration for %s",
    (resourceType) => {
      const { resources, operations } =
        createProductionRelationshipRegistries();

      const definition = resources.registry.getDefinition(
        "growth",
        resourceType,
      );

      expect(definition.supportedModes).toEqual([
        "associated",
        "shared",
        "collaborative",
      ]);
      expect(
        definition.collaborativeCapabilities.map(
          (capability) => capability.id,
        ),
      ).toEqual(["configuration.edit"]);
      expect(
        operations.resolveOperation(
          reference(resourceType),
          "configuration.update",
        ).definition,
      ).toEqual({
        module: "growth",
        resourceType,
        operation: "configuration.update",
        requiredCapability: "configuration.edit",
      });
    },
  );
});

describe("production Learning and Development Path collaboration contracts", () => {
  it("registers the explicit Learning capability boundary", () => {
    const { resources } = createProductionRelationshipRegistries();
    expect(resources.registry.getDefinition("growth", "learning-item").collaborativeCapabilities.map((capability) => capability.id)).toEqual([
      "configuration.edit",
      "progress.edit",
      "children.manage",
      "children.progress",
    ]);
  });

  it("registers the explicit Development Path capability boundary", () => {
    const { resources } = createProductionRelationshipRegistries();
    expect(resources.registry.getDefinition("growth", "path").collaborativeCapabilities.map((capability) => capability.id)).toEqual([
      "configuration.edit",
      "children.manage",
      "children.progress",
    ]);
  });

  it("strictly validates Learning and Path collaborative payloads", () => {
    const { operations } = createProductionRelationshipRegistries();
    const learning = reference("learning-item");
    const path = reference("path");

    expect(operations.resolveOperation(learning, "progress.update").validatePayload({
      expectedVersion: 1,
      progressBasisPoints: 5000,
    })).toEqual({ expectedVersion: 1, progressBasisPoints: 5000 });

    expect(() => operations.resolveOperation(learning, "progress.update").validatePayload({
      expectedVersion: 1,
      progressBasisPoints: 5000,
      progressMode: "manual",
    })).toThrow();

    expect(operations.resolveOperation(path, "children.create").validatePayload({
      pathId: "path-id",
      expectedPathVersion: 1,
      title: "Step",
    })).toEqual({ pathId: "path-id", expectedPathVersion: 1, title: "Step" });

    expect(() => operations.resolveOperation(path, "children.create").validatePayload({
      pathId: "path-id",
      expectedPathVersion: 1,
      title: "Step",
      order: 0,
    })).toThrow();

    expect(() => operations.resolveOperation(path, "children.create").validatePayload({
      pathId: "path-id",
      expectedPathVersion: 1,
      title: "Step",
      dependencyIds: [],
    })).toThrow();
  });
});

describe("production Growth operation identifier validation", () => {
  it.each([
    "skill.archiveSkill",
    "skill.restoreSkill",
    "skill.createSkill",
    "skill.updateSkill",
  ])(
    "rejects malformed canonical operation identifier %s",
    (operation) => {
      const { operations } =
        createProductionRelationshipRegistries();

      expect(() =>
        operations.resolveOperation(
          reference("skill"),
          operation,
        ),
      ).toThrow("invalid_format");
    },
  );
});
