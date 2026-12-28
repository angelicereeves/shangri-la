import type {
  RelationshipNotification,
} from "./notifications";

type CreationFields =
  | "id"
  | "mandatory"
  | "readAt";

type NotificationCreationInput<T> =
  T extends RelationshipNotification
    ? Omit<T, CreationFields>
    : never;

export type RelationshipNotificationCreationInput =
  NotificationCreationInput<RelationshipNotification>;

export interface NotificationCreationResult {
  readonly notificationId: string;
  readonly created: boolean;
}

