import type {
  CollaborativeOwnerNotification,
} from "@/types/relationship/collaborationNotifications";

export const RELATIONSHIP_NOTIFICATION_TYPES = [
  "relationship.invitation.received",
  "relationship.invitation.accepted",
  "relationship.connection.disconnected",
  "relationship.resource.shared",
  "relationship.resource.collaborationGranted",
  "relationship.resource.permissionRevoked",
] as const;

export const NOTIFICATION_TYPES = [
  "collaboration.resource.changed",
  ...RELATIONSHIP_NOTIFICATION_TYPES,
] as const;

export type RelationshipNotificationType =
  typeof RELATIONSHIP_NOTIFICATION_TYPES[number];

export type NotificationType =
  typeof NOTIFICATION_TYPES[number];

export interface NotificationBase {
  readonly id: string;
  readonly recipientUserId: string;
  readonly createdAt: string;
  readonly readAt: string | null;
  readonly mandatory: boolean;
}

export interface RelationshipInvitationReceivedNotification
  extends NotificationBase {
  readonly type: "relationship.invitation.received";
  readonly actorUserId: string;
  readonly invitationId: string;
  readonly mandatory: false;
}

export interface RelationshipInvitationAcceptedNotification
  extends NotificationBase {
  readonly type: "relationship.invitation.accepted";
  readonly actorUserId: string;
  readonly invitationId: string;
  readonly connectionId: string;
  readonly mandatory: false;
}

export interface RelationshipDisconnectedNotification
  extends NotificationBase {
  readonly type: "relationship.connection.disconnected";
  readonly actorUserId: string;
  readonly connectionId: string;
  readonly mandatory: false;
}

export interface RelationshipResourceNotification
  extends NotificationBase {
  readonly type:
    | "relationship.resource.shared"
    | "relationship.resource.collaborationGranted"
    | "relationship.resource.permissionRevoked";

  readonly actorUserId: string;
  readonly connectionId: string;
  readonly grantId: string;
  readonly grantRevision: number;
  readonly mandatory: false;
}

export type RelationshipNotification =
  | RelationshipInvitationReceivedNotification
  | RelationshipInvitationAcceptedNotification
  | RelationshipDisconnectedNotification
  | RelationshipResourceNotification;

export type AppNotification =
  | CollaborativeOwnerNotification
  | RelationshipNotification;

export type NotificationCategory =
  | "collaboration"
  | "relationship";

export type NotificationTarget =
  | {
      readonly kind: "invitation";
      readonly invitationId: string;
    }
  | {
      readonly kind: "connection";
      readonly connectionId: string;
    }
  | {
      readonly kind: "sharedResource";
      readonly grantId: string;
      readonly connectionId: string;
    }
  | {
      readonly kind: "ownedResource";
      readonly resource:
        CollaborativeOwnerNotification["resource"];
    }
  | {
      readonly kind: "notificationHistory";
    };

export interface NotificationPage {
  readonly items: readonly AppNotification[];
  readonly nextCursor: string | null;
}

export interface NotificationUnreadCount {
  readonly unreadCount: number;
}

