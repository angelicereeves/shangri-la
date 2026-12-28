import "server-only";

import type {
  AppNotification,
  RelationshipNotification,
} from "@/types/notifications/notifications";

import type {
  RelationshipNotificationCreationInput,
} from "@/types/notifications/creation";

import {
  appNotificationSchema,
  relationshipNotificationSchema,
} from "@/lib/validation/notifications/notifications";

import {
  RelationshipDomainError,
} from "@/features/relationship/shared/relationshipError";

import {
  parseStoredCollaborativeNotification,
} from "@/features/relationship/server/notifications/collaborativeOwnerNotification";

import {
  createRelationshipNotificationId,
} from "./notificationIdentity";

import {
  isMandatoryNotificationType,
} from "../shared/notificationPolicy";

export function parseStoredAppNotification(
  input: unknown,
  expectedRecipientUserId: string,
  expectedNotificationId: string,
): AppNotification {
  const parsed =
    appNotificationSchema.safeParse(input);

  if (!parsed.success) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Invalid stored notification.",
    );
  }

  const notification = parsed.data;

  if (
    notification.recipientUserId !==
      expectedRecipientUserId ||
    notification.id !==
      expectedNotificationId
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Notification ownership or identity mismatch.",
    );
  }

  if (
    notification.mandatory !==
      isMandatoryNotificationType(
        notification.type,
      )
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Invalid notification classification.",
    );
  }

  if (
    notification.type ===
      "collaboration.resource.changed"
  ) {
    return parseStoredCollaborativeNotification(
      notification,
      expectedRecipientUserId,
      expectedNotificationId,
    );
  }

  const canonicalId =
    createRelationshipNotificationId(
      notification,
    );

  if (notification.id !== canonicalId) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Noncanonical notification identity.",
    );
  }

  return notification;
}

export function buildRelationshipNotification(
  input: RelationshipNotificationCreationInput,
): RelationshipNotification {
  const candidate =
    relationshipNotificationSchema.parse({
      ...input,

      id: createRelationshipNotificationId(
        input,
      ),

      mandatory:
        isMandatoryNotificationType(
          input.type,
        ),

      readAt: null,
    });

  return candidate;
}

