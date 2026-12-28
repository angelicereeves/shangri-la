import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  AppNotification,
} from "@/types/notifications/notifications";

import {
  createNotificationState,
  mergeNotificationItems,
  applyNotificationRefresh,
  appendNotificationPage,
  applyNotificationReadResults,
} from "./notificationState";

const now = "2026-12-28T12:00:00.000Z";
const earlier = "2026-12-28T11:00:00.000Z";

function notification(
  id: string,
  changes: Partial<
    Extract<
      AppNotification,
      { type: "relationship.invitation.received" }
    >
  > = {},
): AppNotification {
  return {
    id,
    type: "relationship.invitation.received",
    recipientUserId: "account-a",
    actorUserId: "account-b",
    invitationId: `invitation-${id}`,
    mandatory: false,
    createdAt: now,
    readAt: null,
    ...changes,
  };
}

describe("notification state", () => {
  it("creates an empty signed-out state", () => {
    const state = createNotificationState();

    expect(state.accountId).toBeNull();
    expect(state.items).toEqual([]);
    expect(state.unreadCount).toBe(0);
  });

  it("creates isolated account state", () => {
    expect(
      createNotificationState("account-b"),
    ).toMatchObject({
      accountId: "account-b",
      items: [],
      unreadCount: 0,
    });
  });

  it("deduplicates incoming notifications", () => {
    expect(
      mergeNotificationItems(
        [notification("a")],
        [notification("a")],
        "account-a",
      ),
    ).toHaveLength(1);
  });

  it("prefers updated notification state", () => {
    const items = mergeNotificationItems(
      [notification("a")],
      [
        notification("a", {
          readAt: now,
        }),
      ],
      "account-a",
    );

    expect(items[0].readAt).toBe(now);
  });

  it("orders notifications newest first", () => {
    const items = mergeNotificationItems(
      [
        notification("older", {
          createdAt: earlier,
        }),
      ],
      [notification("newer")],
      "account-a",
    );

    expect(
      items.map((item) => item.id),
    ).toEqual(["newer", "older"]);
  });

  it("uses descending identifiers for equal timestamps", () => {
    const items = mergeNotificationItems(
      [notification("a")],
      [notification("b")],
      "account-a",
    );

    expect(
      items.map((item) => item.id),
    ).toEqual(["b", "a"]);
  });

  it("rejects notifications belonging to another account", () => {
    expect(() =>
      mergeNotificationItems(
        [],
        [
          notification("a", {
            recipientUserId: "account-other",
          }),
        ],
        "account-a",
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INVALID_RESPONSE",
      }),
    );
  });

  it("applies an authoritative refresh", () => {
    const state = applyNotificationRefresh(
      createNotificationState("account-a"),
      {
        items: [notification("a")],
        nextCursor: "cursor-a",
      },
      5,
      now,
    );

    expect(state).toMatchObject({
      status: "ready",
      unreadCount: 5,
      nextCursor: "cursor-a",
      lastRefreshedAt: now,
    });

    expect(state.items).toHaveLength(1);
  });

  it("appends pages without duplicate notifications", () => {
    const state = applyNotificationRefresh(
      createNotificationState("account-a"),
      {
        items: [notification("a")],
        nextCursor: "cursor-a",
      },
      2,
      now,
    );

    const appended = appendNotificationPage(
      state,
      {
        items: [
          notification("a"),
          notification("b"),
        ],
        nextCursor: null,
      },
    );

    expect(appended.items).toHaveLength(2);
    expect(appended.nextCursor).toBeNull();
    expect(appended.unreadCount).toBe(2);
  });

  it("decrements unread counts for confirmed read changes", () => {
    const state = applyNotificationRefresh(
      createNotificationState("account-a"),
      {
        items: [notification("a")],
        nextCursor: null,
      },
      3,
      now,
    );

    const updated =
      applyNotificationReadResults(
        state,
        [{
          notificationId: "a",
          readAt: now,
          changed: true,
        }],
      );

    expect(updated.unreadCount).toBe(2);
    expect(updated.items[0].readAt).toBe(now);
  });

  it("increments unread counts for confirmed unread changes", () => {
    const state = applyNotificationRefresh(
      createNotificationState("account-a"),
      {
        items: [
          notification("a", {
            readAt: now,
          }),
        ],
        nextCursor: null,
      },
      2,
      now,
    );

    const updated =
      applyNotificationReadResults(
        state,
        [{
          notificationId: "a",
          readAt: null,
          changed: true,
        }],
      );

    expect(updated.unreadCount).toBe(3);
    expect(updated.items[0].readAt).toBeNull();
  });

  it("does not decrement unread counts for unchanged operations", () => {
    const state = applyNotificationRefresh(
      createNotificationState("account-a"),
      {
        items: [
          notification("a", {
            readAt: now,
          }),
        ],
        nextCursor: null,
      },
      2,
      now,
    );

    const updated =
      applyNotificationReadResults(
        state,
        [{
          notificationId: "a",
          readAt: now,
          changed: false,
        }],
      );

    expect(updated.unreadCount).toBe(2);
  });

  it("never produces a negative unread count", () => {
    const state = applyNotificationRefresh(
      createNotificationState("account-a"),
      {
        items: [notification("a")],
        nextCursor: null,
      },
      0,
      now,
    );

    const updated =
      applyNotificationReadResults(
        state,
        [{
          notificationId: "a",
          readAt: now,
          changed: true,
        }],
      );

    expect(updated.unreadCount).toBe(0);
  });
});
