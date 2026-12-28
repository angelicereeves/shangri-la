import type {
  NotificationListOptions,
} from "@/types/notifications/retrieval";

import type {
  NotificationReadState,
} from "@/types/notifications/mutations";

import type {
  NotificationTransport,
  NotificationRequestOptions,
} from "./notificationTransport";

export function createNotificationService(
  execute: NotificationTransport,
) {
  return Object.freeze({
    list(
      input: NotificationListOptions = {},
      options?: NotificationRequestOptions,
    ) {
      return execute(
        "list",
        input,
        options,
      );
    },

    get(
      notificationId: string,
      options?: NotificationRequestOptions,
    ) {
      return execute(
        "get",
        { notificationId },
        options,
      );
    },

    getUnreadCount(
      options?: NotificationRequestOptions,
    ) {
      return execute(
        "unreadCount",
        {},
        options,
      );
    },

    setReadState(
      notificationId: string,
      state: NotificationReadState,
      options?: NotificationRequestOptions,
    ) {
      return execute(
        "setReadState",
        {
          notificationId,
          state,
        },
        options,
      );
    },

    markRead(
      notificationId: string,
      options?: NotificationRequestOptions,
    ) {
      return execute(
        "setReadState",
        {
          notificationId,
          state: "read",
        },
        options,
      );
    },

    markUnread(
      notificationId: string,
      options?: NotificationRequestOptions,
    ) {
      return execute(
        "setReadState",
        {
          notificationId,
          state: "unread",
        },
        options,
      );
    },

    setBulkReadState(
      notificationIds: readonly string[],
      state: NotificationReadState,
      options?: NotificationRequestOptions,
    ) {
      return execute(
        "setBulkReadState",
        {
          notificationIds,
          state,
        },
        options,
      );
    },

    markAllReadBatch(
      cutoff?: string,
      options?: NotificationRequestOptions,
    ) {
      return execute(
        "markAllRead",
        cutoff === undefined
          ? {}
          : { cutoff },
        options,
      );
    },
  });
}

export type NotificationService =
  ReturnType<typeof createNotificationService>;
