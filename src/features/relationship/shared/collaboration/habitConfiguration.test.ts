import { describe, expect, it } from "vitest";

import {
  collaborativeHabitConfigurationSchema,
} from "./habitConfiguration";

describe("collaborative Habit configuration validation", () => {
  it("accepts presentation-only updates", () => {
    expect(
      collaborativeHabitConfigurationSchema.parse({
        expectedVersion: 1,
        updates: {
          name: "Morning reading",
          description: "Read every morning",
        },
      }),
    ).toMatchObject({
      expectedVersion: 1,
      updates: {
        name: "Morning reading",
        description: "Read every morning",
      },
    });
  });

  it("accepts individual presentation updates", () => {
    expect(
      collaborativeHabitConfigurationSchema.safeParse({
        expectedVersion: 1,
        updates: {
          name: "Evening reading",
        },
      }).success,
    ).toBe(true);
  });

  it.each([
    ["tracking", { type: "boolean" }],
    ["recurrence", { type: "daily" }],
    ["target", 10],
    ["unit", "minutes"],
    ["startDate", "2026-12-01"],
    ["endDate", "2026-12-31"],
    ["timezone", "UTC"],
    ["status", "archived"],
    ["userId", "another-user"],
    ["id", "another-habit"],
    ["currentRevisionId", "another-revision"],
    ["version", 10],
    ["createdAt", "2026-12-01T00:00:00.000Z"],
    ["updatedAt", "2026-12-01T00:00:00.000Z"],
    ["notes", "private notes"],
    ["source", "schedule"],
    ["scheduleActivityId", "another-activity"],
    ["deletionLock", true],
  ])("rejects protected field %s", (field, value) => {
    expect(
      collaborativeHabitConfigurationSchema.safeParse({
        expectedVersion: 1,
        updates: {
          name: "Valid name",
          [field]: value,
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    {},
    { name: "" },
    { name: 123 },
    { name: null },
    { description: {} },
    { category: "invalid-category" },
  ])("rejects invalid presentation updates: %j", (updates) => {
    expect(
      collaborativeHabitConfigurationSchema.safeParse({
        expectedVersion: 1,
        updates,
      }).success,
    ).toBe(false);
  });

  it.each([-1, 0, 1.5, "1", null, undefined])(
    "rejects invalid expected version %s",
    (expectedVersion) => {
      expect(
        collaborativeHabitConfigurationSchema.safeParse({
          expectedVersion,
          updates: { name: "Reading" },
        }).success,
      ).toBe(false);
    },
  );

  it("rejects unexpected top-level properties", () => {
    expect(
      collaborativeHabitConfigurationSchema.safeParse({
        expectedVersion: 1,
        updates: { name: "Reading" },
        ownerUserId: "another-user",
      }).success,
    ).toBe(false);
  });
});
