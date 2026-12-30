import type {
  NotificationType,
} from "@/types/notifications/notifications";

import type {
  NotificationDeliveryPreferences,
  NotificationDeliveryDecision,
  OptionalNotificationPreferenceKey,
} from "@/types/notifications/delivery";

import {
  isMandatoryNotificationType,
} from "./notificationPolicy";

export function getNotificationPreferenceKey(
  type: NotificationType,
): OptionalNotificationPreferenceKey | null {
  switch (type) {
    case "collaboration.resource.changed":
      return null;

    case "relationship.invitation.received":
    case "relationship.invitation.accepted":
    case "relationship.connection.disconnected":
      return "relationshipNotifications";

    case "relationship.resource.shared":
    case "relationship.resource.collaborationGranted":
    case "relationship.resource.permissionRevoked":
      return "sharingNotifications";

    default: {
      const exhaustive: never = type;
      return exhaustive;
    }
  }
}

export function resolveNotificationDelivery(
  type: NotificationType,
  preferences: NotificationDeliveryPreferences,
): NotificationDeliveryDecision {
  /*
   * Mandatory events always bypass optional
   * notification preferences.
   */
  if (isMandatoryNotificationType(type)) {
    return {
      deliver: true,
      reason: "mandatory",
    };
  }

  if (!preferences.enabled) {
    return {
      deliver: false,
      reason: "notificationsDisabled",
    };
  }

  const preferenceKey =
    getNotificationPreferenceKey(type);

  if (
    preferenceKey !== null &&
    !preferences[preferenceKey]
  ) {
    return {
      deliver: false,
      reason: "categoryDisabled",
    };
  }

  return {
    deliver: true,
    reason: "enabled",
  };
}
