import {
  describe,
  expect,
  it,
} from "vitest";

import {
  notificationApiRequestSchema,
} from "@/lib/validation/notifications/api";

describe("notification API contracts", () => {
  it.each([
    {
      operation: "list",
      input: {},
    },
    {
      operation: "get",
      input: {
        notificationId: "notification-a",
      },
    },
    {
      operation: "unreadCount",
      input: {},
    },
    {
      operation: "setReadState",
      input: {
        notificationId: "notification-a",
        state: "read",
      },
    },
    {
      operation: "setBulkReadState",
      input: {
        notificationIds: [
          "notification-a",
          "notification-b",
        ],
        state: "unread",
      },
    },
    {
      operation: "markAllRead",
      input: {},
    },
  ])(
    "accepts valid $operation requests",
    (request) => {
      expect(
        notificationApiRequestSchema
          .safeParse(request)
          .success,
      ).toBe(true);
    },
  );

  it.each([
    "create",
    "delete",
    "update",
    "send",
    "setRecipient",
    "setMandatory",
  ])(
    "rejects unsupported operation %s",
    (operation) => {
      expect(
        notificationApiRequestSchema.safeParse({
          operation,
          input: {},
        }).success,
      ).toBe(false);
    },
  );

  it("rejects client-supplied actor identities", () => {
    expect(
      notificationApiRequestSchema.safeParse({
        operation: "list",
        actorUserId: "other-account",
        input: {},
      }).success,
    ).toBe(false);
  });

  it("rejects client-supplied recipient identities", () => {
    expect(
      notificationApiRequestSchema.safeParse({
        operation: "list",
        input: {
          recipientUserId: "other-account",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects account selection in unread counts", () => {
    expect(
      notificationApiRequestSchema.safeParse({
        operation: "unreadCount",
        input: {
          userId: "other-account",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects notification content modification", () => {
    expect(
      notificationApiRequestSchema.safeParse({
        operation: "setReadState",
        input: {
          notificationId: "notification-a",
          state: "read",
          mandatory: false,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects invalid read states", () => {
    expect(
      notificationApiRequestSchema.safeParse({
        operation: "setReadState",
        input: {
          notificationId: "notification-a",
          state: "deleted",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects excessive page sizes", () => {
    expect(
      notificationApiRequestSchema.safeParse({
        operation: "list",
        input: {
          limit: 1000,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects duplicate bulk identifiers", () => {
    expect(
      notificationApiRequestSchema.safeParse({
        operation: "setBulkReadState",
        input: {
          notificationIds: [
            "notification-a",
            "notification-a",
          ],
          state: "read",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects oversized bulk operations", () => {
    expect(
      notificationApiRequestSchema.safeParse({
        operation: "setBulkReadState",
        input: {
          notificationIds:
            Array.from(
              { length: 101 },
              (_, index) => `notification-${index}`,
            ),

          state: "read",
        },
      }).success,
    ).toBe(false);
  });
});
