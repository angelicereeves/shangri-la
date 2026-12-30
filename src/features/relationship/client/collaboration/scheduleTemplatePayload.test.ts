import {
  describe,
  expect,
  it,
} from "vitest";

import {
  collaborativeTemplateUpdateSchema,
} from "../../shared/collaboration/scheduleTemplate";

import {
  createScheduleTemplateDraft,
  scheduleTemplatePayloadSchema,
} from "./scheduleTemplatePayload";

describe("Collaborative Schedule template payload", () => {
  const validPayload = {
    expectedVersion: 3,
    changes: {
      name: "Updated morning routine",
    },
  };

  it("reuses the canonical backend schema", () => {
    expect(scheduleTemplatePayloadSchema).toBe(
      collaborativeTemplateUpdateSchema,
    );
  });

  it("creates the canonical template update operation", () => {
    expect(
      createScheduleTemplateDraft(validPayload),
    ).toEqual({
      operation: "template.update",
      payload: validPayload,
    });
  });

  it.each([
    { name: "Evening routine" },
    { description: "An updated routine description." },
    { color: "emerald" },
    { color: "#336699" },
    { icon: "calendar" },
  ])("accepts individual metadata changes %j", (changes) => {
    expect(
      scheduleTemplatePayloadSchema.safeParse({
        expectedVersion: 1,
        changes,
      }).success,
    ).toBe(true);
  });

  it("accepts multiple metadata changes", () => {
    expect(
      scheduleTemplatePayloadSchema.safeParse({
        expectedVersion: 5,
        changes: {
          name: "Updated routine",
          description: "A new description",
          color: "emerald",
          icon: "calendar",
        },
      }).success,
    ).toBe(true);
  });

  it("preserves the expected template version", () => {
    expect(
      createScheduleTemplateDraft({
        ...validPayload,
        expectedVersion: 42,
      }).payload,
    ).toMatchObject({
      expectedVersion: 42,
    });
  });

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    "3",
    null,
    undefined,
  ])("rejects invalid template version %j", (expectedVersion) => {
    expect(
      scheduleTemplatePayloadSchema.safeParse({
        ...validPayload,
        expectedVersion,
      }).success,
    ).toBe(false);
  });

  it("rejects empty changes", () => {
    expect(
      scheduleTemplatePayloadSchema.safeParse({
        expectedVersion: 1,
        changes: {},
      }).success,
    ).toBe(false);
  });

  it.each([
    "",
    " ",
    "   ",
    null,
    123,
  ])("rejects invalid template name %j", (name) => {
    expect(
      scheduleTemplatePayloadSchema.safeParse({
        expectedVersion: 1,
        changes: { name },
      }).success,
    ).toBe(false);
  });

  it("rejects invalid colors", () => {
    expect(
      scheduleTemplatePayloadSchema.safeParse({
        expectedVersion: 1,
        changes: {
          color: "not-a-valid-color",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects invalid icons", () => {
    expect(
      scheduleTemplatePayloadSchema.safeParse({
        expectedVersion: 1,
        changes: {
          icon: "not-a-valid-icon",
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    "id",
    "templateId",
    "ownerUserId",
    "userId",
    "type",
    "activities",
    "archived",
    "archivedAt",
    "createdAt",
    "updatedAt",
    "version",
    "sortOrder",
    "assignments",
    "notes",
  ])("rejects protected metadata field %s", (field) => {
    expect(
      scheduleTemplatePayloadSchema.safeParse({
        expectedVersion: 1,
        changes: {
          name: "Updated routine",
          [field]: "unauthorized",
        },
      }).success,
    ).toBe(false);
  });

  it.each([
    "ownerUserId",
    "resourceId",
    "grantId",
    "operation",
    "activityId",
    "activities",
  ])("rejects unexpected payload field %s", (field) => {
    expect(
      scheduleTemplatePayloadSchema.safeParse({
        ...validPayload,
        [field]: "unexpected",
      }).success,
    ).toBe(false);
  });

  it("throws rather than creating an invalid mutation draft", () => {
    expect(() =>
      createScheduleTemplateDraft({
        expectedVersion: 0,
        changes: {
          name: "Updated routine",
        },
      }),
    ).toThrow();
  });
});
