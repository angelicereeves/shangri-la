import type {
  AppNotification,
  NotificationCategory,
  NotificationTarget,
  NotificationType,
} from "@/types/notifications/notifications";

export function isMandatoryNotificationType(
  type: NotificationType,
): boolean {
  return type === "collaboration.resource.changed";
}

export function getNotificationCategory(
  type: NotificationType,
): NotificationCategory {
  return type === "collaboration.resource.changed"
    ? "collaboration"
    : "relationship";
}

export function isNotificationUnread(
  notification: AppNotification,
): boolean {
  return notification.readAt === null;
}

export function getNotificationTarget(
  notification: AppNotification,
): NotificationTarget {
  switch (notification.type) {
    case "collaboration.resource.changed":
      return {
        kind: "ownedResource",
        resource: notification.resource,
      };

    case "relationship.invitation.received":
      return {
        kind: "invitation",
        invitationId: notification.invitationId,
      };

    case "relationship.invitation.accepted":
      return {
        kind: "connection",
        connectionId: notification.connectionId,
      };

    case "relationship.resource.shared":
    case "relationship.resource.collaborationGranted":
      return {
        kind: "sharedResource",
        grantId: notification.grantId,
        connectionId: notification.connectionId,
      };

    case "relationship.connection.disconnected":
    case "relationship.resource.permissionRevoked":
      return {
        kind: "notificationHistory",
      };

    default: {
      const exhaustive: never = notification;
      return exhaustive;
    }
  }
}

