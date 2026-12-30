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

const habitResource = {
  module: "habits" as const,
  resourceType: "habit" as const,
  resourceId: "test-habit",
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

  it("supports the registered timing capability", () => {
    const { resources } =
      createProductionRelationshipRegistries();

    expect(() =>
      resources.registry.assertSupportedCapabilities(
        resource,
        ["timing.edit"],
      ),
    ).not.toThrow();
  });

  it("registers the production timing operation", () => {
    const { operations } =
      createProductionRelationshipRegistries();

    expect(
      operations.resolveOperation(
        resource,
        "timing.update",
      ).definition,
    ).toEqual({
      module: "schedule",
      resourceType: "daily-record",
      operation: "timing.update",
      requiredCapability: "timing.edit",
    });
  });

  it("registers the collaborative Habit progress operation", () => {
    const { resources, operations } =
      createProductionRelationshipRegistries();

    expect(
      operations.resolveOperation(habitResource, "progress.update").definition,
    ).toEqual({
      module: "habits",
      resourceType: "habit",
      operation: "progress.update",
      requiredCapability: "progress.edit",
    });

    expect(() =>
      resources.registry.assertSupportedMode(habitResource, "collaborative"),
    ).not.toThrow();
    expect(() =>
      resources.registry.assertSupportedCapabilities(habitResource, ["progress.edit"]),
    ).not.toThrow();
  });
});

describe("production Schedule template registration", () => {
  const template = {
    ...resource,
    resourceType: "template",
    resourceId: "test-template",
  };

  const contracts = [
    ["template.update", "template.edit"],
    ["activity.add", "activities.add"],
    ["activity.update", "activities.edit"],
    ["activity.remove", "activities.remove"],
    ["activity.reorder", "activities.reorder"],
  ] as const;

  it("enables template collaboration", () => {
    const { resources } =
      createProductionRelationshipRegistries();

    expect(() =>
      resources.registry.assertSupportedMode(
        template,
        "collaborative",
      ),
    ).not.toThrow();
  });

  it.each(contracts)(
    "registers %s with capability %s",
    (operation, capability) => {
      const { resources, operations } =
        createProductionRelationshipRegistries();

      expect(
        operations.resolveOperation(
          template,
          operation,
        ).definition,
      ).toEqual({
        module: "schedule",
        resourceType: "template",
        operation,
        requiredCapability: capability,
      });

      expect(() =>
        resources.registry.assertSupportedCapabilities(
          template,
          [capability],
        ),
      ).not.toThrow();
    },
  );

  it("does not enable progress editing on templates", () => {
    const { resources } =
      createProductionRelationshipRegistries();

    expect(() =>
      resources.registry.assertSupportedCapabilities(
        template,
        ["progress.edit"],
      ),
    ).toThrow();
  });

  it("does not enable template archiving", () => {
    const { operations } =
      createProductionRelationshipRegistries();

    expect(() =>
      operations.resolveOperation(
        template,
        "template.archive",
      ),
    ).toThrow();
  });
});

describe("production Schedule assignment registration", () => {
  const assignment = {
    ...resource,
    resourceType: "assignment",
    resourceId: "test-assignment",
  };

  it("supports collaborative assignments", () => {
    const { resources } =
      createProductionRelationshipRegistries();

    expect(() =>
      resources.registry.assertSupportedMode(
        assignment,
        "collaborative",
      ),
    ).not.toThrow();
  });

  it.each([
    ["assignment.update", "assignment.edit"],
    ["recurrence.update", "recurrence.edit"],
  ])("registers %s with %s", (operation, capability) => {
    const { resources, operations } =
      createProductionRelationshipRegistries();

    expect(
      operations.resolveOperation(
        assignment,
        operation,
      ).definition,
    ).toEqual({
      module: "schedule",
      resourceType: "assignment",
      operation,
      requiredCapability: capability,
    });

    expect(() =>
      resources.registry.assertSupportedCapabilities(
        assignment,
        [capability],
      ),
    ).not.toThrow();
  });

  it.each([
    "assignment.delete",
    "assignment.disable",
    "assignment.enable",
    "assignment.split",
    "assignment.replaceTemplate",
  ])("rejects owner-only operation %s", (operation) => {
    const { operations } =
      createProductionRelationshipRegistries();

    expect(() =>
      operations.resolveOperation(
        assignment,
        operation,
      ),
    ).toThrow();
  });
});


describe("production Habit configuration registration", () => {
  const habit = {
    ...resource,
    module: "habits" as const,
    resourceType: "habit",
    resourceId: "test-habit",
  };

  it.each([
    ["progress.update", "progress.edit"],
    ["progress.correct", "history.edit"],
    ["configuration.update", "configuration.edit"],
  ])("registers %s with %s", (operation, capability) => {
    const { resources, operations } =
      createProductionRelationshipRegistries();

    expect(
      operations.resolveOperation(habit, operation).definition,
    ).toEqual({
      module: "habits",
      resourceType: "habit",
      operation,
      requiredCapability: capability,
    });

    expect(() =>
      resources.registry.assertSupportedCapabilities(
        habit,
        [capability],
      ),
    ).not.toThrow();
  });

  it.each([
    "configuration.structuralUpdate",
    "tracking.update",
    "recurrence.update",
    "lifecycle.update",
    "habit.archive",
    "habit.restore",
    "habit.delete",
    "progress.delete",
    "revision.update",
    "revision.delete",
    "notes.update",
  ])("rejects unsupported operation %s", (operation) => {
    const { operations } =
      createProductionRelationshipRegistries();

    expect(() =>
      operations.resolveOperation(habit, operation),
    ).toThrow();
  });
});
