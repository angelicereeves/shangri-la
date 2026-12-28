import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import type {
  NotificationCursor,
} from "@/types/notifications/retrieval";

import {
  notificationListOptionsSchema,
  getNotificationSchema,
} from "@/lib/validation/notifications/retrieval";

import {
  encodeNotificationCursor,
  decodeNotificationCursor,
} from "./notificationCursor";

const recipient = "recipient-a";

const options =
  notificationListOptionsSchema.parse({});

const cursor: NotificationCursor = {
  version: 1,
  recipientUserId: recipient,
  createdAt: "2026-12-28T10:00:00.000Z",
  notificationId: "notification-a",
  unreadOnly: false,
  type: null,
};

describe("notification retrieval contracts", () => {
  it("provides bounded default pagination", () => {
    expect(options).toEqual({
      limit: 25,
      unreadOnly: false,
    });
  });

  it.each([
    0,
    -1,
    101,
    1.5,
  ])("rejects invalid page sizes: %s", (limit) => {
    expect(
      notificationListOptionsSchema.safeParse({
        limit,
      }).success,
    ).toBe(false);
  });

  it("accepts the maximum supported page size", () => {
    expect(
      notificationListOptionsSchema.parse({
        limit: 100,
      }).limit,
    ).toBe(100);
  });

  it("rejects arbitrary account overrides", () => {
    expect(
      notificationListOptionsSchema.safeParse({
        recipientUserId: "another-account",
      }).success,
    ).toBe(false);
  });

  it("rejects unknown notification types", () => {
    expect(
      notificationListOptionsSchema.safeParse({
        type: "unknown.notification",
      }).success,
    ).toBe(false);
  });

  it("rejects oversized cursors", () => {
    expect(
      notificationListOptionsSchema.safeParse({
        cursor: "a".repeat(2049),
      }).success,
    ).toBe(false);
  });

  it("rejects document path injection", () => {
    expect(
      getNotificationSchema.safeParse({
        notificationId: "another/document",
      }).success,
    ).toBe(false);
  });
});

describe("notification pagination cursors", () => {
  it("round-trips valid cursors", () => {
    expect(
      decodeNotificationCursor(
        encodeNotificationCursor(cursor),
        recipient,
        options,
      ),
    ).toEqual(cursor);
  });

  it("preserves timestamp and document ordering", () => {
    const decoded =
      decodeNotificationCursor(
        encodeNotificationCursor(cursor),
        recipient,
        options,
      );

    expect(decoded.createdAt)
      .toBe(cursor.createdAt);

    expect(decoded.notificationId)
      .toBe(cursor.notificationId);
  });

  it("rejects cross-account cursor reuse", () => {
    expect(() =>
      decodeNotificationCursor(
        encodeNotificationCursor(cursor),
        "different-account",
        options,
      ),
    ).toThrow(
      "Notification cursor does not match the query.",
    );
  });

  it("rejects changed unread filters", () => {
    expect(() =>
      decodeNotificationCursor(
        encodeNotificationCursor(cursor),
        recipient,
        notificationListOptionsSchema.parse({
          unreadOnly: true,
        }),
      ),
    ).toThrow(
      "Notification cursor does not match the query.",
    );
  });

  it("rejects changed type filters", () => {
    expect(() =>
      decodeNotificationCursor(
        encodeNotificationCursor(cursor),
        recipient,
        notificationListOptionsSchema.parse({
          type: "collaboration.resource.changed",
        }),
      ),
    ).toThrow(
      "Notification cursor does not match the query.",
    );
  });

  it("allows page size changes between requests", () => {
    expect(
      decodeNotificationCursor(
        encodeNotificationCursor(cursor),
        recipient,
        notificationListOptionsSchema.parse({
          limit: 50,
        }),
      ),
    ).toEqual(cursor);
  });

  it("supports matching filtered cursors", () => {
    const filtered: NotificationCursor = {
      ...cursor,
      unreadOnly: true,
      type: "collaboration.resource.changed",
    };

    expect(
      decodeNotificationCursor(
        encodeNotificationCursor(filtered),
        recipient,
        notificationListOptionsSchema.parse({
          unreadOnly: true,
          type: "collaboration.resource.changed",
        }),
      ),
    ).toEqual(filtered);
  });

  it.each([
    "",
    "invalid!",
    "a".repeat(2049),
    Buffer.from("not-json").toString("base64url"),
    Buffer.from("{}").toString("base64url"),
  ])("rejects malformed cursors", (input) => {
    expect(() =>
      decodeNotificationCursor(
        input,
        recipient,
        options,
      ),
    ).toThrow("Invalid notification cursor.");
  });

  it("rejects unsupported cursor versions", () => {
    const encoded =
      Buffer.from(
        JSON.stringify({
          ...cursor,
          version: 2,
        }),
      ).toString("base64url");

    expect(() =>
      decodeNotificationCursor(
        encoded,
        recipient,
        options,
      ),
    ).toThrow("Invalid notification cursor.");
  });
});
