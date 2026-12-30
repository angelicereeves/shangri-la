import { describe, expect, it } from "vitest";

import {
  GOAL_RESOURCE_DEFINITIONS,
} from "./goalResourceDefinitions";

import {
  HABIT_RESOURCE_DEFINITIONS,
} from "./habitResourceDefinitions";

import {
  createResourceRegistry,
} from "./resourceRegistry";

const registry = createResourceRegistry([
  ...Object.values(GOAL_RESOURCE_DEFINITIONS),
  ...Object.values(HABIT_RESOURCE_DEFINITIONS),
]);

const resource = {
  module: "goals" as const,
  resourceType: "goal",
  resourceId: "goal-1",
  ownerUserId: "owner-1",
};

describe("Goal resource definitions", () => {
  it("registers the Goal resource", () => {
    expect(
      registry.getDefinition("goals", "goal"),
    ).toMatchObject({
      module: "goals",
      resourceType: "goal",
      singularLabel: "Goal",
      pluralLabel: "Goals",
    });
  });

  it.each([
    "associated",
    "shared",
    "collaborative",
  ] as const)("supports %s mode", (mode) => {
    expect(() =>
      registry.assertSupportedMode(resource, mode),
    ).not.toThrow();
  });

  it("registers exactly the implemented capabilities", () => {
    expect(
      registry
        .getDefinition("goals", "goal")
        .collaborativeCapabilities
        .map((capability) => capability.id),
    ).toEqual([
      "progress.add",
      "history.edit",
      "configuration.edit",
      "children.manage",
      "children.progress",
    ]);
  });

  it.each([
    ["progress.add"],
    ["history.edit"],
    ["progress.add", "history.edit"],
    ["configuration.edit"],
    ["children.manage"],
    ["children.progress"],
    ["children.manage", "children.progress"],
    ["configuration.edit", "children.manage"],
    ["progress.add", "children.progress"],
    ["progress.add", "configuration.edit"],
    ["history.edit", "configuration.edit"],
    ["progress.add", "history.edit", "configuration.edit"],
  ])("accepts supported capabilities %j", (...args) => {
    expect(() =>
      registry.assertSupportedCapabilities(resource, args),
    ).not.toThrow();
  });

  it.each([
    [],
    ["progress.add", "progress.add"],
    ["history.edit", "history.edit"],
    ["progress.edit"],
    ["configuration.edit", "configuration.edit"],
    ["measurement.edit"],
    ["children.manage", "children.manage"],
    ["children.progress", "children.progress"],
    ["children.archive"],
    ["children.weighting"],
    ["milestones.edit"],
    ["checklist.edit"],
    ["lifecycle.edit"],
    ["recurrence.edit"],
    ["goal.delete"],
    ["goal.archive"],
    ["private-writing.edit"],
    ["configuration.edit", "measurement.edit"],
  ].map((capabilities) => ({ capabilities })))(
    "rejects unsupported capabilities $capabilities",
    ({ capabilities }) => {
      expect(() =>
        registry.assertSupportedCapabilities(
          resource,
          capabilities,
        ),
      ).toThrow();
    },
  );

  it("does not extend Goal progress permissions to Habits", () => {
    expect(() =>
      registry.assertSupportedCapabilities(
        {
          ...resource,
          module: "habits",
          resourceType: "habit",
        },
        ["progress.add"],
      ),
    ).toThrow();
  });

  it.each([
    "reflection",
    "progress-note",
    "history-event",
    "recurring-definition",
    "configuration-revision",
    "measurement-revision",
    "planning-revision",
    "structural-revision",
    "progress-revision",
  ])("rejects independent sharing of %s", (resourceType) => {
    expect(() =>
      registry.getDefinition("goals", resourceType),
    ).toThrow();
  });
});
