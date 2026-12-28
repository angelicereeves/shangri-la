import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  ResourceDefinition,
  RelationshipResourceReference,
} from "@/types/relationship/resources";

import {
  createResourceRegistry,
} from "./resourceRegistry";

const goal: ResourceDefinition = {
  module: "goals",
  resourceType: "goal",

  singularLabel: "Goal",
  pluralLabel: "Goals",

  supportedModes: [
    "associated",
    "shared",
    "collaborative",
  ],

  collaborativeCapabilities: [
    {
      id: "progress.add",
      label: "Add progress",
      description: "Record goal progress.",
    },
    {
      id: "details.edit",
      label: "Edit details",
      description: "Edit goal details.",
    },
  ],
};

const wellness: ResourceDefinition = {
  module: "wellness",
  resourceType: "check-in",

  singularLabel: "Wellness check-in",
  pluralLabel: "Wellness check-ins",

  supportedModes: [
    "associated",
    "shared",
  ],

  collaborativeCapabilities: [],
};

const reference: RelationshipResourceReference = {
  module: "goals",
  resourceType: "goal",
  resourceId: "goal-a",
  ownerUserId: "user-a",
};

describe("relationship resource registry", () => {
  it("registers supported resources", () => {
    const registry =
      createResourceRegistry([goal, wellness]);

    expect(
      registry.listDefinitions(),
    ).toHaveLength(2);

    expect(
      registry.getDefinition("goals", "goal"),
    ).toEqual(goal);
  });

  it("filters resources by module", () => {
    const registry =
      createResourceRegistry([goal, wellness]);

    expect(
      registry.listDefinitions("wellness"),
    ).toEqual([wellness]);
  });

  it("rejects duplicate definitions", () => {
    expect(() =>
      createResourceRegistry([goal, goal]),
    ).toThrow("Duplicate resource definition");
  });

  it("rejects unknown resource types", () => {
    const registry =
      createResourceRegistry([goal]);

    expect(() =>
      registry.getDefinition("goals", "unknown"),
    ).toThrow("Unsupported resource type");
  });

  it.each([
    "associated",
    "shared",
    "collaborative",
  ] as const)(
    "supports declared mode %s",
    (mode) => {
      const registry =
        createResourceRegistry([goal]);

      expect(() =>
        registry.assertSupportedMode(
          reference,
          mode,
        ),
      ).not.toThrow();
    },
  );

  it("rejects unsupported collaborative mode", () => {
    const registry =
      createResourceRegistry([wellness]);

    expect(() =>
      registry.assertSupportedMode(
        {
          ...reference,
          module: "wellness",
          resourceType: "check-in",
        },
        "collaborative",
      ),
    ).toThrow("PERMISSION_DENIED");
  });

  it("accepts explicitly declared capabilities", () => {
    const registry =
      createResourceRegistry([goal]);

    expect(() =>
      registry.assertSupportedCapabilities(
        reference,
        ["progress.add", "details.edit"],
      ),
    ).not.toThrow();
  });

  it.each([
    [[]],
    [["unknown"]],
    [["progress.add", "progress.add"]],
    [["progress.add", "ownership.transfer"]],
    [["resource.delete"]],
    [["sharing.manage"]],
  ])(
    "rejects invalid capabilities: %j",
    (capabilities) => {
      const registry =
        createResourceRegistry([goal]);

      expect(() =>
        registry.assertSupportedCapabilities(
          reference,
          capabilities,
        ),
      ).toThrow("PERMISSION_DENIED");
    },
  );

  it("rejects collaboration without capabilities", () => {
    expect(() =>
      createResourceRegistry([
        {
          ...goal,
          collaborativeCapabilities: [],
        },
      ]),
    ).toThrow();
  });

  it("rejects duplicate capability definitions", () => {
    expect(() =>
      createResourceRegistry([
        {
          ...goal,
          collaborativeCapabilities: [
            goal.collaborativeCapabilities[0],
            goal.collaborativeCapabilities[0],
          ],
        },
      ]),
    ).toThrow();
  });

  it("rejects duplicate sharing modes", () => {
    expect(() =>
      createResourceRegistry([
        {
          ...goal,
          supportedModes: ["shared", "shared"],
          collaborativeCapabilities: [],
        },
      ]),
    ).toThrow();
  });

  it("protects registered definitions from mutation", () => {
    const registry =
      createResourceRegistry([goal]);

    const definition =
      registry.getDefinition("goals", "goal");

    expect(Object.isFrozen(definition)).toBe(true);

    expect(
      Object.isFrozen(definition.supportedModes),
    ).toBe(true);

    expect(
      Object.isFrozen(
        definition.collaborativeCapabilities,
      ),
    ).toBe(true);

    expect(
      Object.isFrozen(
        definition.collaborativeCapabilities[0],
      ),
    ).toBe(true);
  });

  it("supports an empty registry safely", () => {
    const registry =
      createResourceRegistry([]);

    expect(
      registry.listDefinitions(),
    ).toHaveLength(0);

    expect(() =>
      registry.assertSupportedMode(
        reference,
        "shared",
      ),
    ).toThrow();
  });
});
