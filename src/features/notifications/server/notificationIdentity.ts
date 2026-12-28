import "server-only";

import { createHash } from "node:crypto";

import type {
  RelationshipNotificationCreationInput,
} from "@/types/notifications/creation";

export function createRelationshipNotificationId(
  input: RelationshipNotificationCreationInput,
): string {
  let eventIdentity: readonly (string | number)[];

  switch (input.type) {
    case "relationship.invitation.received":
    case "relationship.invitation.accepted":
      eventIdentity = [
        input.invitationId,
      ];
      break;

    case "relationship.connection.disconnected":
      eventIdentity = [
        input.connectionId,
      ];
      break;

    case "relationship.resource.shared":
    case "relationship.resource.collaborationGranted":
    case "relationship.resource.permissionRevoked":
      eventIdentity = [
        input.grantId,
        input.grantRevision,
      ];
      break;

    default: {
      const exhaustive: never = input;
      return exhaustive;
    }
  }

  return createHash("sha256")
    .update(
      JSON.stringify([
        "shangri-la-notification-v1",
        input.type,
        input.recipientUserId,
        ...eventIdentity,
      ]),
      "utf8",
    )
    .digest("hex");
}

