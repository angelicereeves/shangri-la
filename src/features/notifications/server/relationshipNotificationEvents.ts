import "server-only";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  RelationshipInvitation,
} from "@/types/relationship/invitations";

import type {
  RelationshipConnection,
} from "@/types/relationship/connections";

import {
  RelationshipDomainError,
} from "@/features/relationship/shared/relationshipError";

import type {
  RelationshipNotificationCreationInput,
} from "@/types/notifications/creation";

import {
  prepareNotificationDelivery,
  type PreparedNotificationDelivery,
} from "./notificationDelivery";

export function buildInvitationReceivedNotificationEvent(
  invitation: RelationshipInvitation,
): RelationshipNotificationCreationInput {
  if (invitation.status !== "pending") {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Received invitation notification requires a pending invitation.",
    );
  }

  return {
      type: "relationship.invitation.received",

      recipientUserId:
        invitation.recipientUserId,

      actorUserId:
        invitation.senderUserId,

      invitationId:
        invitation.id,

      createdAt:
        invitation.createdAt,
  };
}

export function buildInvitationAcceptedNotificationEvent(
  invitation: RelationshipInvitation,
  connection: RelationshipConnection,
): RelationshipNotificationCreationInput {
  if (
    invitation.status !== "accepted" ||
    invitation.connectionId !== connection.id ||
    connection.invitationId !== invitation.id ||
    connection.status !== "connected" ||
    connection.initiatedByUserId !==
      invitation.senderUserId ||
    connection.acceptedByUserId !==
      invitation.recipientUserId ||
    invitation.resolvedAt === null
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Invalid accepted invitation notification context.",
    );
  }

  return {
      type: "relationship.invitation.accepted",

      recipientUserId:
        invitation.senderUserId,

      actorUserId:
        invitation.recipientUserId,

      invitationId:
        invitation.id,

      connectionId:
        connection.id,

      createdAt:
        invitation.resolvedAt,
  };
}

export function buildConnectionDisconnectedNotificationEvent(
  connection: RelationshipConnection,
): RelationshipNotificationCreationInput {
  if (
    connection.status !== "disconnected" ||
    connection.disconnectedAt === null ||
    connection.disconnectedByUserId === null
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Invalid disconnected connection notification context.",
    );
  }

  const actorUserId =
    connection.disconnectedByUserId;

  if (
    !connection.participantUserIds.includes(
      actorUserId,
    )
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Invalid disconnecting participant.",
    );
  }

  const recipientUserId =
    connection.participantUserIds.find(
      (participant) =>
        participant !== actorUserId,
    );

  if (recipientUserId === undefined) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Missing notification recipient.",
    );
  }

  return {
      type: "relationship.connection.disconnected",

      recipientUserId,
      actorUserId,

      connectionId:
        connection.id,

      createdAt:
        connection.disconnectedAt,
  };
}


export async function prepareInvitationReceivedNotification(
  transaction: Transaction,
  invitation: RelationshipInvitation,
): Promise<PreparedNotificationDelivery> {
  return prepareNotificationDelivery(
    transaction,
    buildInvitationReceivedNotificationEvent(invitation),
  );
}


export async function prepareInvitationAcceptedNotification(
  transaction: Transaction,
  invitation: RelationshipInvitation,
  connection: RelationshipConnection,
): Promise<PreparedNotificationDelivery> {
  return prepareNotificationDelivery(
    transaction,
    buildInvitationAcceptedNotificationEvent(invitation, connection),
  );
}


export async function prepareConnectionDisconnectedNotification(
  transaction: Transaction,
  connection: RelationshipConnection,
): Promise<PreparedNotificationDelivery> {
  return prepareNotificationDelivery(
    transaction,
    buildConnectionDisconnectedNotificationEvent(connection),
  );
}
