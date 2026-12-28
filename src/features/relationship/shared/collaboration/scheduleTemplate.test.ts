import {
  describe,
  expect,
  it,
} from "vitest";

import {
  collaborativeTemplateUpdateSchema,
  collaborativeTemplateActivityAddSchema,
  collaborativeTemplateActivityUpdateSchema,
  collaborativeTemplateActivityRemoveSchema,
  collaborativeTemplateActivityReorderSchema,
  SCHEDULE_TEMPLATE_OPERATIONS,
} from "./scheduleTemplate";

import {
  createTestScheduleActivity,
} from "@/features/schedule/testing/fixtures";

const expectedVersion = 1;
const activityId = "activity-1";

describe("collaborative Schedule template contracts", () => {
  it("defines five independent operations", () => {
    expect(Object.keys(SCHEDULE_TEMPLATE_OPERATIONS))
      .toHaveLength(5);

    expect(new Set(
      Object.values(SCHEDULE_TEMPLATE_OPERATIONS)
        .map((operation) => operation.capability),
    ).size).toBe(5);
  });

  it("accepts template metadata changes", () => {
    expect(
      collaborativeTemplateUpdateSchema.safeParse({
        expectedVersion,
        changes: {
          name: "Updated template",
        },
      }).success,
    ).toBe(true);
  });

  it.each([
    "id",
    "userId",
    "version",
    "archived",
    "activities",
    "sourceTemplateId",
    "createdAt",
    "updatedAt",
    "type",
  ])("rejects protected template field %s", (field) => {
    expect(
      collaborativeTemplateUpdateSchema.safeParse({
        expectedVersion,
        changes: {
          name: "Updated template",
          [field]: "unauthorized",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects empty template changes", () => {
    expect(
      collaborativeTemplateUpdateSchema.safeParse({
        expectedVersion,
        changes: {},
      }).success,
    ).toBe(false);
  });

  it("accepts a new unlinked activity", () => {
    const activity = createTestScheduleActivity();

    expect(
      collaborativeTemplateActivityAddSchema.safeParse({
        expectedVersion,
        activity: {
          title: activity.title,
          category: activity.category,
          color: activity.color,
          icon: activity.icon,
          timing: activity.timing,
          priority: activity.priority,
          optional: activity.optional,
        },
      }).success,
    ).toBe(true);
  });

  it("rejects incomplete new activities", () => {
    expect(
      collaborativeTemplateActivityAddSchema.safeParse({
        expectedVersion,
        activity: {
          title: "Incomplete activity",
        },
      }).success,
    ).toBe(false);
  });

  it("accepts an activity title change", () => {
    expect(
      collaborativeTemplateActivityUpdateSchema.safeParse({
        expectedVersion,
        activityId,
        changes: {
          title: "Updated activity",
        },
      }).success,
    ).toBe(true);
  });

  it.each([
    "notes",
    "link",
    "reminder",
    "id",
    "createdAt",
    "updatedAt",
    "sortOrder",
  ])("rejects protected activity field %s", (field) => {
    expect(
      collaborativeTemplateActivityUpdateSchema.safeParse({
        expectedVersion,
        activityId,
        changes: {
          title: "Updated activity",
          [field]: "unauthorized",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects empty activity changes", () => {
    expect(
      collaborativeTemplateActivityUpdateSchema.safeParse({
        expectedVersion,
        activityId,
        changes: {},
      }).success,
    ).toBe(false);
  });

  it("accepts activity removal", () => {
    expect(
      collaborativeTemplateActivityRemoveSchema.safeParse({
        expectedVersion,
        activityId,
      }).success,
    ).toBe(true);
  });

  it("accepts unique activity ordering", () => {
    expect(
      collaborativeTemplateActivityReorderSchema.safeParse({
        expectedVersion,
        activityIds: ["activity-2", "activity-1"],
      }).success,
    ).toBe(true);
  });

  it("rejects duplicate activity identifiers", () => {
    expect(
      collaborativeTemplateActivityReorderSchema.safeParse({
        expectedVersion,
        activityIds: [activityId, activityId],
      }).success,
    ).toBe(false);
  });

  it.each([0, -1, 1.5, undefined])(
    "rejects invalid expected version %s",
    (version) => {
      expect(
        collaborativeTemplateUpdateSchema.safeParse({
          expectedVersion: version,
          changes: {
            name: "Updated template",
          },
        }).success,
      ).toBe(false);
    },
  );
});
