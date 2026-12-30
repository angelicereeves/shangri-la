import type {
  NotificationType,
} from "./notifications";

export interface NotificationListOptions {
  readonly limit?: number;
  readonly cursor?: string;
  readonly unreadOnly?: boolean;
  readonly type?: NotificationType;
}

export interface NotificationCursor {
  readonly version: 1;
  readonly recipientUserId: string;
  readonly createdAt: string;
  readonly notificationId: string;
  readonly unreadOnly: boolean;
  readonly type: NotificationType | null;
}

export interface GetNotificationInput {
  readonly notificationId: string;
}
