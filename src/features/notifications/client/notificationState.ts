import type {
  AppNotification,
  NotificationPage,
} from "@/types/notifications/notifications";

import type {
  NotificationState,
} from "@/types/notifications/state";

import type {
  NotificationReadStateResult,
} from "@/types/notifications/mutations";

import {
  NotificationClientError,
} from "./notificationClientError";

export function createNotificationState(
  accountId: string | null = null,
): NotificationState {
  return {
    accountId,
    items: [],
    unreadCount: 0,
    nextCursor: null,
    status: "idle",
    refreshing: false,
    loadingMore: false,
    mutating: false,
    error: null,
    lastRefreshedAt: null,
  };
}

export function assertNotificationOwnership(
  items: readonly AppNotification[],
  accountId: string,
): void {
  if (
    items.some(
      (item) =>
        item.recipientUserId !== accountId,
    )
  ) {
    throw new NotificationClientError(
      "INVALID_RESPONSE",
      "Notification account mismatch.",
    );
  }
}

export function mergeNotificationItems(
  existing: readonly AppNotification[],
  incoming: readonly AppNotification[],
  accountId: string,
): readonly AppNotification[] {
  assertNotificationOwnership(
    existing,
    accountId,
  );

  assertNotificationOwnership(
    incoming,
    accountId,
  );

  const items =
    new Map<string, AppNotification>();

  for (const item of existing) {
    items.set(item.id, item);
  }

  for (const item of incoming) {
    items.set(item.id, item);
  }

  return [...items.values()].sort(
    (first, second) => {
      if (first.createdAt !== second.createdAt) {
        return first.createdAt > second.createdAt
          ? -1
          : 1;
      }

      if (first.id === second.id) {
        return 0;
      }

      return first.id > second.id
        ? -1
        : 1;
    },
  );
}

export function applyNotificationRefresh(
  state: NotificationState,
  page: NotificationPage,
  unreadCount: number,
  refreshedAt: string,
): NotificationState {
  if (state.accountId === null) {
    return state;
  }

  return {
    ...state,

    items: mergeNotificationItems(
      [],
      page.items,
      state.accountId,
    ),

    unreadCount,
    nextCursor: page.nextCursor,
    status: "ready",
    refreshing: false,
    loadingMore: false,
    error: null,
    lastRefreshedAt: refreshedAt,
  };
}

export function appendNotificationPage(
  state: NotificationState,
  page: NotificationPage,
): NotificationState {
  if (state.accountId === null) {
    return state;
  }

  return {
    ...state,

    items: mergeNotificationItems(
      state.items,
      page.items,
      state.accountId,
    ),

    nextCursor: page.nextCursor,
    loadingMore: false,
    error: null,
  };
}

export function applyNotificationReadResults(
  state: NotificationState,
  results: readonly NotificationReadStateResult[],
): NotificationState {
  const byId = new Map(
    results.map(
      (result) => [
        result.notificationId,
        result,
      ],
    ),
  );

  let unreadCount = state.unreadCount;

  const items = state.items.map(
    (item): AppNotification => {
      const result = byId.get(item.id);

      if (result === undefined) {
        return item;
      }

      if (result.changed) {
        if (
          item.readAt === null &&
          result.readAt !== null
        ) {
          unreadCount--;
        }

        if (
          item.readAt !== null &&
          result.readAt === null
        ) {
          unreadCount++;
        }
      }

      return {
        ...item,
        readAt: result.readAt,
      };
    },
  );

  return {
    ...state,
    items,
    unreadCount: Math.max(0, unreadCount),
  };
}
