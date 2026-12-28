export const OPTIONAL_NOTIFICATION_PREFERENCE_KEYS = [
  "relationshipNotifications",
  "sharingNotifications",
] as const;

export type OptionalNotificationPreferenceKey =
  typeof OPTIONAL_NOTIFICATION_PREFERENCE_KEYS[number];

export interface NotificationDeliveryPreferences {
  readonly enabled: boolean;
  readonly relationshipNotifications: boolean;
  readonly sharingNotifications: boolean;
}

export type NotificationDeliveryReason =
  | "mandatory"
  | "enabled"
  | "notificationsDisabled"
  | "categoryDisabled";

export interface NotificationDeliveryDecision {
  readonly deliver: boolean;
  readonly reason: NotificationDeliveryReason;
}

export type NotificationDeliveryResult =
  | {
      readonly delivered: true;
      readonly notificationId: string;
      readonly created: boolean;
    }
  | {
      readonly delivered: false;
      readonly reason:
        | "notificationsDisabled"
        | "categoryDisabled";
    };
