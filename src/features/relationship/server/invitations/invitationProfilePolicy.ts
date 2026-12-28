import "server-only";

import {
  relationshipConnectionAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import type {
  RelationshipInvitation,
} from "@/types/relationship/invitations";

import {
  effectiveInvitationStatus,
} from "../../shared/invitationPolicy";

import {
  parseStoredConnection,
} from "../connections/connectionIntegrity";

export async function canReadInvitationParticipantProfile(
  invitation: RelationshipInvitation,
  actorUserId: string,
  now: string,
): Promise<boolean> {
  if (
    invitation.senderUserId !== actorUserId &&
    invitation.recipientUserId !== actorUserId
  ) {
    return false;
  }

  const status = effectiveInvitationStatus(
    invitation,
    now,
  );

  if (status === "pending") {
    return invitation.recipientUserId === actorUserId;
  }

  if (
    status !== "accepted" ||
    invitation.connectionId === null
  ) {
    return false;
  }

  const snapshot = await relationshipConnectionAdminRef(
    invitation.connectionId,
  ).get();

  if (!snapshot.exists) {
    return false;
  }

  const connection = parseStoredConnection(
    snapshot.data(),
    invitation.connectionId,
  );

  return (
    connection.status === "connected" &&
    connection.invitationId === invitation.id &&
    connection.initiatedByUserId === invitation.senderUserId &&
    connection.acceptedByUserId === invitation.recipientUserId &&
    connection.participantUserIds.includes(actorUserId)
  );
}
