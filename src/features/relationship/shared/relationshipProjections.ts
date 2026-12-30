import type {
  RelationshipInvitation,
} from "@/types/relationship/invitations";

import type {
  RelationshipConnection,
} from "@/types/relationship/connections";

import type {
  RelationshipConnectionProfile,
} from "@/types/relationship/identity";

import type {
  RelationshipInvitationView,
  RelationshipConnectionView,
} from "@/types/relationship/views";

import {
  assertInvitationParticipant,
  effectiveInvitationStatus,
} from "./invitationPolicy";

import {
  assertConnectionParticipant,
  getOtherConnectionParticipant,
} from "./connectionPolicy";

import {
  RelationshipDomainError,
} from "./relationshipError";

export function getOtherInvitationParticipant(
  invitation: RelationshipInvitation,
  actorUserId: string,
): string {
  assertInvitationParticipant(
    invitation,
    actorUserId,
  );

  return invitation.senderUserId === actorUserId
    ? invitation.recipientUserId
    : invitation.senderUserId;
}

function projectParticipant(
  profile: RelationshipConnectionProfile | null,
  expectedUserId: string,
): RelationshipConnectionProfile | null {
  if (profile === null) {
    return null;
  }

  if (profile.userId !== expectedUserId) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  return {
    userId: profile.userId,
    displayName: profile.displayName,
  };
}

export function projectInvitation(
  invitation: RelationshipInvitation,
  actorUserId: string,
  profile: RelationshipConnectionProfile | null,
  now: string,
): RelationshipInvitationView {
  const otherUserId =
    getOtherInvitationParticipant(
      invitation,
      actorUserId,
    );

  const outgoing =
    invitation.senderUserId === actorUserId;

  /*
   * Pending outgoing email invitations deliberately
   * conceal the target account's profile.
   */
  const participant =
    outgoing &&
    invitation.method === "email" &&
    invitation.status !== "accepted"
      ? null
      : projectParticipant(
          profile,
          otherUserId,
        );

  return {
    id: invitation.id,

    direction:
      outgoing ? "outgoing" : "incoming",

    participant,

    relationshipId:
      outgoing
        ? invitation.senderRelationshipId
        : invitation.recipientRelationshipId,

    method: invitation.method,

    status: effectiveInvitationStatus(
      invitation,
      now,
    ),

    connectionId: invitation.connectionId,

    createdAt: invitation.createdAt,
    expiresAt: invitation.expiresAt,
    resolvedAt: invitation.resolvedAt,
  };
}

export function projectConnection(
  connection: RelationshipConnection,
  actorUserId: string,
  profile: RelationshipConnectionProfile | null,
): RelationshipConnectionView {
  assertConnectionParticipant(
    connection,
    actorUserId,
  );

  const otherUserId =
    getOtherConnectionParticipant(
      connection,
      actorUserId,
    );

  return {
    id: connection.id,

    participant: projectParticipant(
      profile,
      otherUserId,
    ),

    status: connection.status,

    connectedAt: connection.connectedAt,

    disconnectedAt:
      connection.disconnectedAt,

    disconnectedBy:
      connection.disconnectedByUserId === null
        ? null
        : connection.disconnectedByUserId ===
            actorUserId
          ? "self"
          : "other",
  };
}
