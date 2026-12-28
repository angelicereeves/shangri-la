import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  createProductionRelationshipRegistries,
} from "./productionRegistry";

const resource = {
  module: "schedule" as const,
  resourceType: "daily-record",
  resourceId: "2026-12-28",
  ownerUserId: "test-owner",
};

describe("production Relationship registries", () => {
  it("initializes successfully", () => {
    expect(() =>
      createProductionRelationshipRegistries(),
    ).not.toThrow();
  });

  it("registers all three Schedule resource types", () => {
    const { resources } =
      createProductionRelationshipRegistries();

    expect(
      resources.registry
        .listDefinitions("schedule")
        .map((definition) => definition.resourceType)
        .sort(),
    ).toEqual([
      "assignment",
      "daily-record",
      "template",
    ]);
  });

  it("registers the production progress operation", () => {
    const { operations } =
      createProductionRelationshipRegistries();

    const adapter = operations.resolveOperation(
      resource,
      "progress.update",
    );

    expect(adapter.definition).toEqual({
      module: "schedule",
      resourceType: "daily-record",
      operation: "progress.update",
      requiredCapability: "progress.edit",
    });
  });

  it("supports the registered progress capability", () => {
    const { resources } =
      createProductionRelationshipRegistries();

    expect(() =>
      resources.registry.assertSupportedCapabilities(
        resource,
        ["progress.edit"],
      ),
    ).not.toThrow();
  });

  it("rejects unimplemented capabilities", () => {
    const { resources } =
      createProductionRelationshipRegistries();

    expect(() =>
      resources.registry.assertSupportedCapabilities(
        resource,
        ["timing.edit"],
      ),
    ).toThrow();
  });

  it.each(["template", "assignment"])(
    "does not enable collaboration for %s",
    (resourceType) => {
      const { resources } =
        createProductionRelationshipRegistries();

      expect(() =>
        resources.registry.assertSupportedMode(
          {
            ...resource,
            resourceType,
          },
          "collaborative",
        ),
      ).toThrow();
    },
  );

  it("rejects unimplemented operations", () => {
    const { operations } =
      createProductionRelationshipRegistries();

    expect(() =>
      operations.resolveOperation(
        resource,
        "activity.timing.update",
      ),
    ).toThrow();
  });
});
