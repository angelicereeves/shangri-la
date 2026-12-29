import { describe, expect, it } from "vitest";

import {
  collaborativeGrowthSimpleConfigurationSchema as schema,
  GROWTH_SIMPLE_CONFIGURATION_RESOURCE_TYPES,
  GROWTH_SIMPLE_CONFIGURATION_OPERATION,
  GROWTH_SIMPLE_CONFIGURATION_CAPABILITY,
} from "./growthSimpleConfigurationPayload";

describe("Growth simple configuration payload", () => {
  it("defines exactly the four supported resource types", () => {
    expect(GROWTH_SIMPLE_CONFIGURATION_RESOURCE_TYPES).toEqual([
      "interest",
      "development-area",
      "career-direction",
      "career-role",
    ]);
  });

  it("uses the presentation configuration operation", () => {
    expect(GROWTH_SIMPLE_CONFIGURATION_OPERATION)
      .toBe("configuration.update");

    expect(GROWTH_SIMPLE_CONFIGURATION_CAPABILITY)
      .toBe("configuration.edit");
  });

  it.each([
    { title: "Updated title" },
    { description: "Updated description" },
    { description: null },
    { description: "" },
    {
      title: "Updated title",
      description: "Updated description",
    },
  ])("accepts presentation changes %j", (updates) => {
    expect(
      schema.safeParse({
        expectedVersion: 1,
        updates,
      }).success,
    ).toBe(true);
  });

  it("normalizes presentation text", () => {
    expect(
      schema.parse({
        expectedVersion: 1,
        updates: {
          title: "  Updated title  ",
          description: "  Updated description  ",
        },
      }),
    ).toEqual({
      expectedVersion: 1,
      updates: {
        title: "Updated title",
        description: "Updated description",
      },
    });
  });

  it.each([
    "id",
    "userId",
    "ownerUserId",
    "schemaVersion",
    "version",
    "createdAt",
    "updatedAt",
    "archivedAt",
    "normalizedTitle",
    "favorite",
    "organization",
    "tagIds",
    "notes",
    "privateNotes",
    "status",
    "priority",
    "targetDate",
    "startDate",
    "endDate",
    "skillIds",
    "interestIds",
    "developmentAreaIds",
    "careerDirectionIds",
    "careerRoleIds",
    "history",
    "historyIds",
    "dependencyIds",
    "progress",
    "currentProficiency",
    "targetProficiency",
  ])("rejects protected field %s", (field) => {
    expect(
      schema.safeParse({
        expectedVersion: 1,
        updates: {
          title: "Valid title",
          [field]: "Unauthorized change",
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    {},
    { title: "" },
    { title: "   " },
    { title: null },
    { title: 123 },
    { title: "x".repeat(201) },
    { description: "x".repeat(5001) },
    { description: false },
    { description: [] },
    { description: {} },
    { title: undefined },
    { description: undefined },
  ])("rejects invalid updates %j", (updates) => {
    expect(
      schema.safeParse({
        expectedVersion: 1,
        updates,
      }).success,
    ).toBe(false);
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    "1",
    null,
    undefined,
  ])("rejects invalid version %s", (expectedVersion) => {
    expect(
      schema.safeParse({
        expectedVersion,
        updates: { title: "Updated title" },
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected top-level fields", () => {
    expect(
      schema.safeParse({
        expectedVersion: 1,
        updates: { title: "Updated title" },
        ownerUserId: "another-owner",
      }).success,
    ).toBe(false);
  });
});
