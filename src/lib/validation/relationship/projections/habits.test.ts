import { describe, expect, it } from "vitest";

import { HABIT_LIMITS } from "@/config/habits";

import {
  sharedHabitTrackingSchema,
  sharedHabitRecurrenceSchema,
} from "./habits";

describe("shared Habit tracking configuration", () => {
  it.each([
    { type: "boolean" },
    { type: "quantity", target: 5, unit: "glasses" },
    { type: "quantity", target: 0.5, unit: "litres" },
    { type: "duration", target: 30 },
    { type: "duration", target: 0.5 },
    { type: "limit", target: 0, unit: "cigarettes" },
    { type: "limit", target: 5, unit: "cups" },
    {
      type: "quantity",
      target: HABIT_LIMITS.MAX_TARGET,
      unit: "steps",
    },
  ])("accepts valid tracking: %j", (input) => {
    expect(sharedHabitTrackingSchema.parse(input))
      .toEqual(input);
  });

  it.each([
    null,
    [],
    {},
    { type: "unknown" },
    { type: "boolean", target: 1 },
    { type: "boolean", unit: "times" },
    { type: "quantity" },
    { type: "quantity", target: 0, unit: "cups" },
    { type: "quantity", target: -1, unit: "cups" },
    { type: "quantity", target: "5", unit: "cups" },
    { type: "quantity", target: 5, unit: "" },
    { type: "quantity", target: 5, unit: " " },
    { type: "quantity", target: 5, unit: " cups" },
    { type: "quantity", target: 5, unit: "cups " },
    { type: "quantity", target: 5, unit: null },
    {
      type: "quantity",
      target: 5,
      unit: "x".repeat(HABIT_LIMITS.UNIT_LENGTH + 1),
    },
    {
      type: "quantity",
      target: HABIT_LIMITS.MAX_TARGET + 1,
      unit: "cups",
    },
    { type: "duration", target: 0 },
    { type: "duration", target: -1 },
    { type: "duration", target: Infinity },
    { type: "duration", target: NaN },
    { type: "duration", target: 30, unit: "minutes" },
    { type: "limit", target: -1, unit: "cups" },
    { type: "limit", target: 5, unit: " cups " },
    { type: "limit", target: 5 },
    { type: "boolean", notes: "private" },
    {
      type: "quantity",
      target: 5,
      unit: "cups",
      userId: "private-owner",
    },
  ])("rejects invalid tracking: %j", (input) => {
    expect(
      sharedHabitTrackingSchema.safeParse(input).success,
    ).toBe(false);
  });
});

describe("shared Habit recurrence configuration", () => {
  it.each([
    { type: "daily" },
    { type: "selected-days", days: ["monday"] },
    {
      type: "selected-days",
      days: ["friday", "monday", "wednesday"],
    },
    {
      type: "selected-days",
      days: [
        "monday",
        "tuesday",
        "wednesday",
        "thursday",
        "friday",
        "saturday",
        "sunday",
      ],
    },
    {
      type: "weekly-frequency",
      targetDays: HABIT_LIMITS.MIN_WEEKLY_FREQUENCY,
      weekStartsOn: "monday",
    },
    {
      type: "weekly-frequency",
      targetDays: HABIT_LIMITS.MAX_WEEKLY_FREQUENCY,
      weekStartsOn: "sunday",
    },
    {
      type: "weekly-total",
      weekStartsOn: "monday",
    },
  ])("accepts valid recurrence: %j", (input) => {
    expect(sharedHabitRecurrenceSchema.parse(input))
      .toEqual(input);
  });

  it.each([
    null,
    [],
    {},
    { type: "monthly" },
    { type: "daily", days: [] },
    { type: "daily", targetDays: 1 },
    { type: "selected-days" },
    { type: "selected-days", days: [] },
    {
      type: "selected-days",
      days: ["monday", "monday"],
    },
    {
      type: "selected-days",
      days: ["invalid-day"],
    },
    {
      type: "selected-days",
      days: ["Monday"],
    },
    {
      type: "weekly-frequency",
      targetDays: HABIT_LIMITS.MIN_WEEKLY_FREQUENCY - 1,
      weekStartsOn: "monday",
    },
    {
      type: "weekly-frequency",
      targetDays: HABIT_LIMITS.MAX_WEEKLY_FREQUENCY + 1,
      weekStartsOn: "monday",
    },
    {
      type: "weekly-frequency",
      targetDays: 2.5,
      weekStartsOn: "monday",
    },
    {
      type: "weekly-frequency",
      targetDays: "3",
      weekStartsOn: "monday",
    },
    {
      type: "weekly-frequency",
      targetDays: 3,
    },
    {
      type: "weekly-total",
    },
    {
      type: "weekly-total",
      weekStartsOn: "invalid-day",
    },
    {
      type: "weekly-total",
      weekStartsOn: "monday",
      targetDays: 3,
    },
    {
      type: "daily",
      reminder: "private",
    },
  ])("rejects invalid recurrence: %j", (input) => {
    expect(
      sharedHabitRecurrenceSchema.safeParse(input).success,
    ).toBe(false);
  });
});
