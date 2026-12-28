import { z } from "zod";

import {
  relationshipIdentifierSchema,
} from "@/lib/validation/relationship/connections";

import {
  collaborativeOwnerNotificationSchema,
} from "@/lib/validation/relationship/collaborationNotifications";

import {
  NOTIFICATION_TYPES,
  RELATIONSHIP_NOTIFICATION_TYPES,
} from "@/types/notifications/notifications";

const identifier = relationshipIdentifierSchema;
const timestamp = z.string().datetime();

export const notificationTypeSchema =
  z.enum(NOTIFICATION_TYPES);

export const relationshipNotificationTypeSchema =
  z.enum(RELATIONSHIP_NOTIFICATION_TYPES);

const relationshipNotificationBase = z.object({
  id: identifier,
  recipientUserId: identifier,
  actorUserId: identifier,
  createdAt: timestamp,
  readAt: timestamp.nullable(),
  mandatory: z.literal(false),
});

export const relationshipInvitationReceivedNotificationSchema =
  relationshipNotificationBase.extend({
    type: z.literal("relationship.invitation.received"),
    invitationId: identifier,
  }).strict();

export const relationshipInvitationAcceptedNotificationSchema =
  relationshipNotificationBase.extend({
    type: z.literal("relationship.invitation.accepted"),
    invitationId: identifier,
    connectionId: identifier,
  }).strict();

export const relationshipDisconnectedNotificationSchema =
  relationshipNotificationBase.extend({
    type: z.literal("relationship.connection.disconnected"),
    connectionId: identifier,
  }).strict();

const resourceNotificationBase =
  relationshipNotificationBase.extend({
    connectionId: identifier,
    grantId: identifier,
    grantRevision: z.number().int().positive().safe(),
  });

export const relationshipResourceSharedNotificationSchema =
  resourceNotificationBase.extend({
    type: z.literal("relationship.resource.shared"),
  }).strict();

export const relationshipCollaborationGrantedNotificationSchema =
  resourceNotificationBase.extend({
    type: z.literal(
      "relationship.resource.collaborationGranted",
    ),
  }).strict();

export const relationshipPermissionRevokedNotificationSchema =
  resourceNotificationBase.extend({
    type: z.literal(
      "relationship.resource.permissionRevoked",
    ),
  }).strict();

export const relationshipNotificationSchema =
  z.discriminatedUnion("type", [
    relationshipInvitationReceivedNotificationSchema,
    relationshipInvitationAcceptedNotificationSchema,
    relationshipDisconnectedNotificationSchema,
    relationshipResourceSharedNotificationSchema,
    relationshipCollaborationGrantedNotificationSchema,
    relationshipPermissionRevokedNotificationSchema,
  ]).superRefine((value, context) => {
    if (value.actorUserId === value.recipientUserId) {
      context.addIssue({
        code: "custom",
        path: ["actorUserId"],
        message: "Relationship notifications require distinct accounts.",
      });
    }

    if (
      value.readAt !== null &&
      Date.parse(value.readAt) < Date.parse(value.createdAt)
    ) {
      context.addIssue({
        code: "custom",
        path: ["readAt"],
        message: "Invalid notification chronology.",
      });
    }
  });

export const appNotificationSchema = z.union([
  collaborativeOwnerNotificationSchema,
  relationshipNotificationSchema,
]);

export const notificationCategorySchema =
  z.enum(["collaboration", "relationship"]);

export const notificationUnreadCountSchema =
  z.object({
    unreadCount: z.number().int().nonnegative().safe(),
  }).strict();

export const notificationPageSchema =
  z.object({
    items: z.array(appNotificationSchema).max(100),
    nextCursor: z.string().min(1).max(2048).nullable(),
  }).strict();

