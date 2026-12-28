import "server-only";

import {
  notificationApiRequestSchema,
} from "@/lib/validation/notifications/api";

import {
  getOwnedNotification,
  listOwnedNotifications,
  getOwnedNotificationUnreadCount,
} from "./notificationQueries";

import {
  setOwnedNotificationReadState,
  setBulkOwnedNotificationReadState,
} from "./notificationReadMutations";

import {
  markAllOwnedNotificationsRead,
} from "./markAllNotificationsRead";

export async function executeNotificationOperation(
  actorUserId: string,
  input: unknown,
) {
  const request =
    notificationApiRequestSchema.parse(input);

  switch (request.operation) {
    case "list":
      return listOwnedNotifications(
        actorUserId,
        request.input,
      );

    case "get":
      return getOwnedNotification(
        actorUserId,
        request.input,
      );

    case "unreadCount":
      return getOwnedNotificationUnreadCount(
        actorUserId,
      );

    case "setReadState":
      return setOwnedNotificationReadState(
        actorUserId,
        request.input,
      );

    case "setBulkReadState":
      return setBulkOwnedNotificationReadState(
        actorUserId,
        request.input,
      );

    case "markAllRead":
      return markAllOwnedNotificationsRead(
        actorUserId,
        request.input,
      );

    default: {
      const exhaustive: never = request;
      return exhaustive;
    }
  }
}
