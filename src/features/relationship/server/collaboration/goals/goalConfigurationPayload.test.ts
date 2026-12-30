import { describe, expect, it } from "vitest";

import {
  collaborativeGoalConfigurationSchema as schema,
} from "./goalConfigurationPayload";

describe("Collaborative Goal configuration payload", () => {
  it.each([
    { title: "Updated Goal" },
    { description: "Updated description" },
    { description: null },
    { priority: null },
    { description: null, priority: null },
    { priority: "low" },
    { priority: "medium" },
    { priority: "high" },
    {
      title: "Updated Goal",
      description: "Updated description",
      priority: "high",
    },
  ])("accepts permitted updates %j", (updates) => {
    expect(schema.safeParse({
      expectedVersion: 1,
      updates,
    }).success).toBe(true);
  });

  it("normalizes surrounding text whitespace", () => {
    expect(schema.parse({
      expectedVersion: 1,
      updates: {
        title: "  Updated Goal  ",
        description: "  Description  ",
      },
    })).toEqual({
      expectedVersion: 1,
      updates: {
        title: "Updated Goal",
        description: "Description",
      },
    });
  });

  it.each([
    {},
    { title: "" },
    { title: "   " },
    { title: "x".repeat(201) },
    { description: "" },
    { description: "x".repeat(5001) },
    { priority: "urgent" },
    { title: null },
  ])("rejects invalid updates %j", (updates) => {
    expect(schema.safeParse({
      expectedVersion: 1,
      updates,
    }).success).toBe(false);
  });

  it.each([
    "userId",
    "ownerUserId",
    "goalId",
    "id",
    "version",
    "measurement",
    "measurementProjection",
    "measurementRevision",
    "planning",
    "planningRevision",
    "configurationRevision",
    "structuralVersion",
    "historyVersion",
    "associations",
    "categoryId",
    "motivation",
    "successCriteria",
    "status",
    "lifecycleDates",
    "archivedAt",
    "isFavorite",
    "isPinned",
    "order",
    "color",
    "icon",
    "recurrence",
    "notes",
    "reason",
    "createdAt",
    "updatedAt",
    "effectiveDateKey",
  ])("rejects unauthorized field %s", (field) => {
    expect(schema.safeParse({
      expectedVersion: 1,
      updates: {
        title: "Valid title",
        [field]: "unauthorized",
      },
    }).success).toBe(false);
  });

  it.each([
    0,
    -1,
    1.5,
    "1",
    null,
    undefined,
    Number.MAX_SAFE_INTEGER + 1,
  ])("rejects invalid expected version %s", (expectedVersion) => {
    expect(schema.safeParse({
      expectedVersion,
      updates: {
        title: "Updated Goal",
      },
    }).success).toBe(false);
  });

  it("rejects unexpected top-level fields", () => {
    expect(schema.safeParse({
      expectedVersion: 1,
      updates: {
        title: "Updated Goal",
      },
      ownerUserId: "another-user",
    }).success).toBe(false);
  });
});
