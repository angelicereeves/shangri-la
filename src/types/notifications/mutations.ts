export const NOTIFICATION_READ_STATES = [
  "read",
  "unread",
] as const;

export type NotificationReadState =
  typeof NOTIFICATION_READ_STATES[number];

export interface SetNotificationReadStateInput {
  readonly notificationId: string;
  readonly state: NotificationReadState;
}

export interface SetBulkNotificationReadStateInput {
  readonly notificationIds: readonly string[];
  readonly state: NotificationReadState;
}

export interface NotificationReadStateResult {
  readonly notificationId: string;
  readonly readAt: string | null;
  readonly changed: boolean;
}

export interface BulkNotificationReadStateResult {
  readonly results:
    readonly NotificationReadStateResult[];

  readonly changedCount: number;
}

export interface MarkAllNotificationsReadResult {
  readonly changedCount: number;
  readonly hasMore: boolean;
  readonly cutoff: string;
}
