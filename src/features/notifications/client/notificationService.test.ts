import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  createNotificationService,
} from "./notificationService";

import type {
  NotificationTransport,
} from "./notificationTransport";

function fixture() {
  const execute =
    vi.fn<NotificationTransport>();

  return {
    execute,
    service:
      createNotificationService(execute),
  };
}

describe("notification client service", () => {
  it("supports paginated notification retrieval", async () => {
    const { execute, service } = fixture();

    await service.list({
      limit: 25,
      cursor: "cursor-a",
      unreadOnly: true,
    });

    expect(execute).toHaveBeenCalledWith(
      "list",
      {
        limit: 25,
        cursor: "cursor-a",
        unreadOnly: true,
      },
      undefined,
    );
  });

  it("retrieves individual notifications", async () => {
    const { execute, service } = fixture();

    await service.get("notification-a");

    expect(execute).toHaveBeenCalledWith(
      "get",
      { notificationId: "notification-a" },
      undefined,
    );
  });

  it("retrieves unread counts", async () => {
    const { execute, service } = fixture();

    await service.getUnreadCount();

    expect(execute).toHaveBeenCalledWith(
      "unreadCount",
      {},
      undefined,
    );
  });

  it.each([
    "read",
    "unread",
  ] as const)(
    "supports notification state %s",
    async (state) => {
      const { execute, service } = fixture();

      await service.setReadState(
        "notification-a",
        state,
      );

      expect(execute).toHaveBeenCalledWith(
        "setReadState",
        {
          notificationId: "notification-a",
          state,
        },
        undefined,
      );
    },
  );

  it("supports bulk read-state changes", async () => {
    const { execute, service } = fixture();

    await service.setBulkReadState(
      ["notification-a", "notification-b"],
      "read",
    );

    expect(execute).toHaveBeenCalledWith(
      "setBulkReadState",
      {
        notificationIds: [
          "notification-a",
          "notification-b",
        ],
        state: "read",
      },
      undefined,
    );
  });

  it("preserves mark-all batch cutoffs", async () => {
    const { execute, service } = fixture();

    const cutoff =
      "2026-12-28T12:00:00.000Z";

    await service.markAllReadBatch(cutoff);

    expect(execute).toHaveBeenCalledWith(
      "markAllRead",
      { cutoff },
      undefined,
    );
  });

  it("forwards cancellation signals", async () => {
    const { execute, service } = fixture();

    const controller =
      new AbortController();

    await service.getUnreadCount({
      signal: controller.signal,
    });

    expect(execute).toHaveBeenCalledWith(
      "unreadCount",
      {},
      {
        signal: controller.signal,
      },
    );
  });
});
