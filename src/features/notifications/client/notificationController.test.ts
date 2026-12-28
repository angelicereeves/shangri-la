import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  AppNotification,
  NotificationPage,
} from "@/types/notifications/notifications";

import type {
  NotificationService,
} from "./notificationService";

import {
  createNotificationController,
} from "./notificationController";

const now = "2026-12-28T12:00:00.000Z";

function notification(
  id = "notification-a",
  readAt: string | null = null,
): AppNotification {
  return {
    id,
    type: "relationship.invitation.received",
    recipientUserId: "account-a",
    actorUserId: "account-b",
    invitationId: `invitation-${id}`,
    mandatory: false,
    createdAt: now,
    readAt,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;

  const promise = new Promise<T>(
    (complete) => {
      resolve = complete;
    },
  );

  return { promise, resolve };
}

function fixture() {
  let currentAccount = true;

  const service = {
    list: vi.fn<NotificationService["list"]>(),

    get: vi.fn<NotificationService["get"]>(),

    getUnreadCount:
      vi.fn<NotificationService["getUnreadCount"]>(),

    setReadState:
      vi.fn<NotificationService["setReadState"]>(),

    markRead:
      vi.fn<NotificationService["markRead"]>(),

    markUnread:
      vi.fn<NotificationService["markUnread"]>(),

    setBulkReadState:
      vi.fn<NotificationService["setBulkReadState"]>(),

    markAllReadBatch:
      vi.fn<NotificationService["markAllReadBatch"]>(),
  };

  service.list.mockResolvedValue({
    items: [notification()],
    nextCursor: null,
  });

  service.getUnreadCount.mockResolvedValue({
    unreadCount: 1,
  });

  const notify = vi.fn();

  const controller =
    createNotificationController({
      accountId: "account-a",
      service,
      notify,
      now: () => now,
      isCurrentAccount: () => currentAccount,
    });

  return {
    controller,
    service,
    notify,

    switchAccount() {
      currentAccount = false;
    },
  };
}

async function start(
  controller: ReturnType<
    typeof createNotificationController
  >,
) {
  controller.start();

  await vi.waitFor(() => {
    expect(
      controller.getSnapshot().status,
    ).toBe("ready");
  });
}

describe("notification controller", () => {
  it("loads notifications and unread counts", async () => {
    const test = fixture();

    await start(test.controller);

    expect(
      test.controller.getSnapshot(),
    ).toMatchObject({
      accountId: "account-a",
      unreadCount: 1,
      status: "ready",
      refreshing: false,
    });

    expect(
      test.controller.getSnapshot().items,
    ).toHaveLength(1);
  });

  it("publishes state changes to subscribers", async () => {
    const test = fixture();
    const listener = vi.fn();

    const unsubscribe =
      test.controller.subscribe(listener);

    await start(test.controller);

    expect(listener).toHaveBeenCalled();

    unsubscribe();

    listener.mockClear();

    await test.controller.refresh();

    expect(listener).not.toHaveBeenCalled();
  });

  it("prevents overlapping refresh requests", async () => {
    const test = fixture();

    const pending =
      deferred<NotificationPage>();

    test.service.list.mockReturnValueOnce(
      pending.promise,
    );

    test.controller.start();

    await expect(
      test.controller.refresh(),
    ).resolves.toBe(false);

    expect(test.service.list)
      .toHaveBeenCalledTimes(1);

    pending.resolve({
      items: [notification()],
      nextCursor: null,
    });

    await vi.waitFor(() => {
      expect(
        test.controller.getSnapshot().status,
      ).toBe("ready");
    });
  });

  it("clears data when the session stops", async () => {
    const test = fixture();

    await start(test.controller);

    test.controller.stop();

    expect(
      test.controller.getSnapshot(),
    ).toMatchObject({
      items: [],
      unreadCount: 0,
      status: "idle",
    });
  });

  it("discards responses from stopped sessions", async () => {
    const test = fixture();

    const pending =
      deferred<NotificationPage>();

    test.service.list.mockReturnValueOnce(
      pending.promise,
    );

    test.controller.start();
    test.controller.stop();

    pending.resolve({
      items: [notification()],
      nextCursor: null,
    });

    await pending.promise;
    await Promise.resolve();

    expect(
      test.controller.getSnapshot().items,
    ).toEqual([]);
  });

  it("discards responses after account changes", async () => {
    const test = fixture();

    const pending =
      deferred<NotificationPage>();

    test.service.list.mockReturnValueOnce(
      pending.promise,
    );

    test.controller.start();
    test.switchAccount();

    pending.resolve({
      items: [notification()],
      nextCursor: null,
    });

    await pending.promise;
    await Promise.resolve();

    expect(
      test.controller.getSnapshot().items,
    ).toEqual([]);
  });

  it("preserves existing data when refresh fails", async () => {
    const test = fixture();

    await start(test.controller);

    test.service.list.mockRejectedValueOnce(
      new Error("Network unavailable"),
    );

    await expect(
      test.controller.refresh(),
    ).resolves.toBe(false);

    expect(
      test.controller.getSnapshot(),
    ).toMatchObject({
      items: [notification()],
      unreadCount: 1,
      status: "ready",
      refreshing: false,
      error: expect.any(String),
    });
  });

  it("supports pagination", async () => {
    const test = fixture();

    const firstPage = Array.from(
      { length: 25 },
      (_, index) => notification(`first-${index}`),
    );

    test.service.list.mockResolvedValueOnce({
      items: firstPage,
      nextCursor: "cursor-a",
    });

    await start(test.controller);

    expect(
      test.controller.getSnapshot().items,
    ).toHaveLength(25);

    expect(
      test.controller.getSnapshot().nextCursor,
    ).toBe("cursor-a");

    expect(test.service.list)
      .toHaveBeenCalledTimes(1);

    test.service.list.mockResolvedValueOnce({
      items: [notification("second-page")],
      nextCursor: null,
    });

    await expect(
      test.controller.loadMore(),
    ).resolves.toBe(true);

    expect(
      test.controller.getSnapshot().items,
    ).toHaveLength(26);

    expect(
      test.controller.getSnapshot().nextCursor,
    ).toBeNull();

    expect(test.service.list)
      .toHaveBeenCalledTimes(2);

    expect(test.service.list)
      .toHaveBeenNthCalledWith(
        2,
        {
          limit: 25,
          cursor: "cursor-a",
        },
        expect.any(Object),
      );
  });

  it("reconciles successful read-state changes", async () => {
    const test = fixture();

    await start(test.controller);

    test.service.setReadState.mockResolvedValue({
      notificationId: "notification-a",
      readAt: now,
      changed: true,
    });

    test.service.list.mockResolvedValue({
      items: [notification("notification-a", now)],
      nextCursor: null,
    });

    test.service.getUnreadCount.mockResolvedValue({
      unreadCount: 0,
    });

    await expect(
      test.controller.setReadState(
        "notification-a",
        "read",
      ),
    ).resolves.toBe(true);

    expect(
      test.controller.getSnapshot(),
    ).toMatchObject({
      unreadCount: 0,
      mutating: false,
    });

    expect(
      test.controller.getSnapshot().items[0].readAt,
    ).toBe(now);
  });

  it("prevents overlapping read-state mutations", async () => {
    const test = fixture();

    await start(test.controller);

    const pending = deferred<{
      notificationId: string;
      readAt: string | null;
      changed: boolean;
    }>();

    test.service.setReadState.mockReturnValueOnce(
      pending.promise,
    );

    const first =
      test.controller.setReadState(
        "notification-a",
        "read",
      );

    await expect(
      test.controller.setReadState(
        "notification-a",
        "unread",
      ),
    ).resolves.toBe(false);

    expect(test.service.setReadState)
      .toHaveBeenCalledTimes(1);

    pending.resolve({
      notificationId: "notification-a",
      readAt: now,
      changed: true,
    });

    await first;
  });

  it("reconciles mark-all operations", async () => {
    const test = fixture();

    await start(test.controller);

    test.service.markAllReadBatch.mockResolvedValue({
      changedCount: 1,
      hasMore: false,
      cutoff: now,
    });

    test.service.list.mockResolvedValue({
      items: [notification("notification-a", now)],
      nextCursor: null,
    });

    test.service.getUnreadCount.mockResolvedValue({
      unreadCount: 0,
    });

    await expect(
      test.controller.markAllRead(),
    ).resolves.toEqual({
      changedCount: 1,
      complete: true,
      cutoff: now,
    });

    expect(
      test.controller.getSnapshot().unreadCount,
    ).toBe(0);

    expect(test.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "success",
      }),
    );
  });

  it("supports restarting a stopped controller", async () => {
    const test = fixture();

    await start(test.controller);

    test.controller.stop();

    await start(test.controller);

    expect(
      test.controller.getSnapshot().items,
    ).toHaveLength(1);
  });
});
