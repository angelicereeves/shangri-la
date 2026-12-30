import { describe, expect, it } from "vitest";

import {
  sharedGoalContentSchema,
  sharedGoalCalculatedProgressSchema,
  sharedGoalConcurrencySchema,
} from "./goals";

const unavailableProgress = {
  status: "unavailable",
  reason: "projection_unavailable",
  rawPercentage: null,
  displayPercentage: null,
  targetReached: null,
  targetExceeded: null,
};

const goal = {
  goal: {
    title: "Learn a new skill",
    description: null,
    status: "active",
    priority: null,
    measurementType: "completion",
    planningType: "open_ended",
  },
  measurement: {
    type: "completion",
  },
  progress: {
    status: "pending",
    available: false,
    state: null,
    calculatedAt: null,
  },
  calculatedProgress: unavailableProgress,
  planning: {
    type: "open_ended",
    plannedStartDate: null,
    targetDate: null,
    linearPacingEnabled: false,
  },
  concurrency: {
    version: 1,
    configurationRevision: 1,
    measurementRevision: 1,
    planningRevision: 1,
    structuralVersion: 1,
    historyVersion: 0,
  },
  milestones: {
    items: [],
    hasMore: false,
  },
  actions: {
    items: [],
    hasMore: false,
  },
  progressHistory: {
    items: [],
    hasMore: false,
    limit: 50,
  },
};

describe("complete shared Goal content", () => {
  it("accepts and preserves complete Goal content", () => {
    expect(
      sharedGoalContentSchema.parse(goal),
    ).toEqual(goal);
  });

  it("rejects mismatched measurement types", () => {
    expect(
      sharedGoalContentSchema.safeParse({
        ...goal,
        goal: {
          ...goal.goal,
          measurementType: "percentage",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects mismatched planning types", () => {
    expect(
      sharedGoalContentSchema.safeParse({
        ...goal,
        goal: {
          ...goal.goal,
          planningType: "weekly",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects mismatched measurement state", () => {
    expect(
      sharedGoalContentSchema.safeParse({
        ...goal,
        progress: {
          status: "ready",
          available: true,
          state: {
            type: "percentage",
            currentPercentage: 50,
          },
          calculatedAt: "2026-12-04T08:00:00.000Z",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects calculated values for unavailable state", () => {
    expect(
      sharedGoalContentSchema.safeParse({
        ...goal,
        calculatedProgress: {
          ...unavailableProgress,
          rawPercentage: 50,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects an incorrect unavailable reason", () => {
    expect(
      sharedGoalContentSchema.safeParse({
        ...goal,
        calculatedProgress: {
          ...unavailableProgress,
          reason: "assessment_history_required",
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    "ownerUserId",
    "privateNotes",
    "createdBy",
    "internalMetadata",
  ])("rejects private root field %s", (field) => {
    expect(
      sharedGoalContentSchema.safeParse({
        ...goal,
        [field]: "private",
      }).success,
    ).toBe(false);
  });

  it("rejects private presentation fields", () => {
    expect(
      sharedGoalContentSchema.safeParse({
        ...goal,
        goal: {
          ...goal.goal,
          notes: "private notes",
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    "goal",
    "measurement",
    "progress",
    "calculatedProgress",
    "planning",
    "concurrency",
    "milestones",
    "actions",
    "progressHistory",
  ])("requires the %s section", (field) => {
    const incomplete: Record<string, unknown> = {
      ...goal,
    };

    delete incomplete[field];

    expect(
      sharedGoalContentSchema.safeParse(incomplete).success,
    ).toBe(false);
  });
});

describe("shared Goal calculated progress", () => {
  it("preserves unavailable progress", () => {
    expect(
      sharedGoalCalculatedProgressSchema.parse(
        unavailableProgress,
      ),
    ).toEqual(unavailableProgress);
  });

  it("requires an unavailable reason", () => {
    expect(
      sharedGoalCalculatedProgressSchema.safeParse({
        ...unavailableProgress,
        reason: null,
      }).success,
    ).toBe(false);
  });

  it.each([
    "rawPercentage",
    "displayPercentage",
    "targetReached",
    "targetExceeded",
  ])("rejects unavailable progress containing %s", (field) => {
    expect(
      sharedGoalCalculatedProgressSchema.safeParse({
        ...unavailableProgress,
        [field]: field.startsWith("target") ? false : 0,
      }).success,
    ).toBe(false);
  });
});

describe("shared Goal concurrency", () => {
  it("accepts initial concurrency metadata", () => {
    expect(
      sharedGoalConcurrencySchema.parse(goal.concurrency),
    ).toEqual(goal.concurrency);
  });

  it.each([
    "version",
    "configurationRevision",
    "measurementRevision",
    "planningRevision",
    "structuralVersion",
    "historyVersion",
  ])("rejects negative %s", (field) => {
    expect(
      sharedGoalConcurrencySchema.safeParse({
        ...goal.concurrency,
        [field]: -1,
      }).success,
    ).toBe(false);
  });
});
