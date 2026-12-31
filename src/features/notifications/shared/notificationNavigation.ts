import { ROUTES } from "@/config/routes";

import type { AppNotification } from "@/types/notifications/notifications";

const relationshipSection = (section: string) =>
  `${ROUTES.RELATIONSHIP}?section=${encodeURIComponent(section)}`;

export function getNotificationDestination(
  notification: AppNotification,
): string | null {
  switch (notification.type) {
    case "relationship.invitation.received":
    case "relationship.invitation.accepted":
    case "relationship.connection.disconnected":
      return relationshipSection("connections");

    case "relationship.resource.shared":
    case "relationship.resource.collaborationGranted":
    case "relationship.resource.permissionRevoked":
      return `${relationshipSection("shared-with-me")}&grantId=${encodeURIComponent(notification.grantId)}`;

    case "collaboration.resource.changed":
      switch (notification.resource.module) {
        case "schedule":
          return ROUTES.SCHEDULE;
        case "habits":
          return ROUTES.HABITS;
        case "goals":
          return ROUTES.GOALS;
        case "growth":
          return ROUTES.GROWTH.ROOT;
        default:
          return null;
      }

    default: {
      const exhaustive: never = notification;
      return exhaustive;
    }
  }
}
