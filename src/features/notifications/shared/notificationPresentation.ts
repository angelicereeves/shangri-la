import type {
  AppNotification,
} from "@/types/notifications/notifications";

export type NotificationPresentationIcon =
  | "invitation"
  | "connection"
  | "disconnection"
  | "sharing"
  | "collaboration"
  | "permission"
  | "activity";

export type NotificationPresentationTone =
  | "neutral"
  | "positive"
  | "warning";

export interface NotificationPresentation {
  readonly title: string;
  readonly description: string;
  readonly category: string;
  readonly icon: NotificationPresentationIcon;
  readonly tone: NotificationPresentationTone;
}

export function getNotificationPresentation(
  notification: AppNotification,
): NotificationPresentation {
  switch (notification.type) {
    case "collaboration.resource.changed":
      return {
        title: `${notification.change.resourceTitle} was updated`,
        description:
          notification.change.actionLabel,
        category: "Collaborative activity",
        icon: "activity",
        tone: "neutral",
      };

    case "relationship.invitation.received":
      return {
        title: "New connection invitation",
        description:
          "Someone has invited you to connect on Shangri-La.",
        category: "Relationships",
        icon: "invitation",
        tone: "positive",
      };

    case "relationship.invitation.accepted":
      return {
        title: "Connection accepted",
        description:
          "Your relationship connection invitation was accepted.",
        category: "Relationships",
        icon: "connection",
        tone: "positive",
      };

    case "relationship.connection.disconnected":
      return {
        title: "Relationship disconnected",
        description:
          "A relationship connection has ended. Shared access is no longer available through that connection.",
        category: "Relationships",
        icon: "disconnection",
        tone: "warning",
      };

    case "relationship.resource.shared":
      return {
        title: "Something was shared with you",
        description:
          "A connection has shared a resource with you.",
        category: "Sharing",
        icon: "sharing",
        tone: "positive",
      };

    case "relationship.resource.collaborationGranted":
      return {
        title: "Collaboration permissions granted",
        description:
          "You have received additional permissions to contribute to a shared resource.",
        category: "Sharing",
        icon: "collaboration",
        tone: "positive",
      };

    case "relationship.resource.permissionRevoked":
      return {
        title: "Sharing permissions changed",
        description:
          "Some or all of your permissions for a shared resource have been removed.",
        category: "Sharing",
        icon: "permission",
        tone: "warning",
      };

    default: {
      const exhaustive: never = notification;
      return exhaustive;
    }
  }
}
