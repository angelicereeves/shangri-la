import type {
  AppNotification,
} from "@/types/notifications/notifications";

export type NotificationStatusFilter =
  | "all"
  | "unread"
  | "read";

export type NotificationCategoryFilter =
  | "all"
  | "relationship"
  | "sharing"
  | "collaboration";

export interface NotificationFilters {
  readonly status: NotificationStatusFilter;
  readonly category: NotificationCategoryFilter;
}

export const DEFAULT_NOTIFICATION_FILTERS:
  NotificationFilters = {
    status: "all",
    category: "all",
  };

export function getNotificationFilterCategory(
  notification: AppNotification,
): Exclude<NotificationCategoryFilter, "all"> {
  if (
    notification.type ===
    "collaboration.resource.changed"
  ) {
    return "collaboration";
  }

  if (
    notification.type.startsWith(
      "relationship.resource.",
    )
  ) {
    return "sharing";
  }

  return "relationship";
}

export function matchesNotificationFilters(
  notification: AppNotification,
  filters: NotificationFilters,
): boolean {
  if (
    filters.status === "unread" &&
    notification.readAt !== null
  ) {
    return false;
  }

  if (
    filters.status === "read" &&
    notification.readAt === null
  ) {
    return false;
  }

  if (
    filters.category !== "all" &&
    getNotificationFilterCategory(notification) !==
      filters.category
  ) {
    return false;
  }

  return true;
}

export function filterNotifications(
  notifications: readonly AppNotification[],
  filters: NotificationFilters,
): readonly AppNotification[] {
  return notifications.filter(
    (notification) =>
      matchesNotificationFilters(
        notification,
        filters,
      ),
  );
}

export function hasActiveNotificationFilters(
  filters: NotificationFilters,
): boolean {
  return (
    filters.status !== "all" ||
    filters.category !== "all"
  );
}
