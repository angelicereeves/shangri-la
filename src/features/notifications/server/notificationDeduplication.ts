import "server-only";

import type {
  AppNotification,
  RelationshipNotification,
} from "@/types/notifications/notifications";

import {
  RelationshipDomainError,
} from "@/features/relationship/shared/relationshipError";

function canonicalEventContent(
  notification: RelationshipNotification,
): string {
  const base = [
    notification.id,
    notification.type,
    notification.recipientUserId,
    notification.actorUserId,
    notification.mandatory,
  ];

  switch (notification.type) {
    case "relationship.invitation.received":
      return JSON.stringify([
        ...base,
        notification.invitationId,
      ]);

    case "relationship.invitation.accepted":
      return JSON.stringify([
        ...base,
        notification.invitationId,
        notification.connectionId,
      ]);

    case "relationship.connection.disconnected":
      return JSON.stringify([
        ...base,
        notification.connectionId,
      ]);

    case "relationship.resource.shared":
    case "relationship.resource.collaborationGranted":
    case "relationship.resource.permissionRevoked":
      return JSON.stringify([
        ...base,
        notification.connectionId,
        notification.grantId,
        notification.grantRevision,
      ]);

    default: {
      const exhaustive: never = notification;
      return exhaustive;
    }
  }
}

export function assertMatchingNotificationEvent(
  existing: AppNotification,
  candidate: RelationshipNotification,
): void {
  if (
    existing.type ===
      "collaboration.resource.changed"
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Notification event identity collision.",
    );
  }

  if (
    canonicalEventContent(existing) !==
      canonicalEventContent(candidate)
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Notification event identity collision.",
    );
  }
}

