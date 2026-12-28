import type {
  RelationshipInvitation,
  InvitationMethod,
  InvitationStatus,
} from "@/types/relationship/invitations";

import {
  INVITATION_TTL_MS,
} from "@/types/relationship/invitations";

import {
  relationshipInvitationSchema,
} from "@/lib/validation/relationship/invitations";

import {
  assertDistinctRelationshipAccounts,
} from "./identityPolicy";

import {
  RelationshipDomainError,
} from "./relationshipError";

export function buildInvitationCandidate(
  input: {
    id: string;
    senderUserId: string;
    recipientUserId: string;
    senderRelationshipId: string | null;
    recipientRelationshipId?: string | null;
    method: InvitationMethod;
    connectionCodeId?: string | null;
    now: string;
  },
): RelationshipInvitation {
  assertDistinctRelationshipAccounts(
    input.senderUserId,
    input.recipientUserId,
  );

  return relationshipInvitationSchema.parse({
    id: input.id,

    senderUserId: input.senderUserId,
    recipientUserId: input.recipientUserId,

    senderRelationshipId:
      input.senderRelationshipId,

    recipientRelationshipId:
      input.recipientRelationshipId ?? null,

    method: input.method,
    status: "pending",

    connectionCodeId:
      input.connectionCodeId ?? null,

    connectionId: null,

    createdAt: input.now,
    updatedAt: input.now,

    expiresAt: new Date(
      Date.parse(input.now) + INVITATION_TTL_MS,
    ).toISOString(),

    resolvedAt: null,
    resolvedByUserId: null,
  });
}

export function assertInvitationParticipant(
  invitation: RelationshipInvitation,
  actorUserId: string,
): void {
  if (
    actorUserId !== invitation.senderUserId &&
    actorUserId !== invitation.recipientUserId
  ) {
    throw new RelationshipDomainError(
      "PERMISSION_DENIED",
    );
  }
}

export function effectiveInvitationStatus(
  invitation: RelationshipInvitation,
  now: string,
): InvitationStatus {
  if (
    invitation.status === "pending" &&
    Date.parse(now) >=
      Date.parse(invitation.expiresAt)
  ) {
    return "expired";
  }

  return invitation.status;
}

function assertPendingInvitation(
  invitation: RelationshipInvitation,
  now: string,
): void {
  if (
    !Number.isFinite(Date.parse(now)) ||
    Date.parse(now) <
      Date.parse(invitation.updatedAt)
  ) {
    throw new RelationshipDomainError("CONFLICT");
  }

  if (
    effectiveInvitationStatus(invitation, now) !==
    "pending"
  ) {
    throw new RelationshipDomainError(
      "CONNECTION_UNAVAILABLE",
    );
  }
}

export function acceptInvitationCandidate(
  invitation: RelationshipInvitation,
  actorUserId: string,
  connectionId: string,
  recipientRelationshipId: string | null,
  now: string,
): RelationshipInvitation {
  if (
    actorUserId !== invitation.recipientUserId
  ) {
    throw new RelationshipDomainError(
      "PERMISSION_DENIED",
    );
  }

  assertPendingInvitation(invitation, now);

  return relationshipInvitationSchema.parse({
    ...invitation,

    status: "accepted",

    connectionId,
    recipientRelationshipId,

    resolvedAt: now,
    resolvedByUserId: actorUserId,
    updatedAt: now,
  });
}

export function declineInvitation(
  invitation: RelationshipInvitation,
  actorUserId: string,
  now: string,
): RelationshipInvitation {
  if (
    actorUserId !== invitation.recipientUserId
  ) {
    throw new RelationshipDomainError(
      "PERMISSION_DENIED",
    );
  }

  if (invitation.status === "declined") {
    return invitation;
  }

  assertPendingInvitation(invitation, now);

  return relationshipInvitationSchema.parse({
    ...invitation,

    status: "declined",

    resolvedAt: now,
    resolvedByUserId: actorUserId,
    updatedAt: now,
  });
}

export function cancelInvitation(
  invitation: RelationshipInvitation,
  actorUserId: string,
  now: string,
): RelationshipInvitation {
  if (
    actorUserId !== invitation.senderUserId
  ) {
    throw new RelationshipDomainError(
      "PERMISSION_DENIED",
    );
  }

  if (invitation.status === "cancelled") {
    return invitation;
  }

  assertPendingInvitation(invitation, now);

  return relationshipInvitationSchema.parse({
    ...invitation,

    status: "cancelled",

    resolvedAt: now,
    resolvedByUserId: actorUserId,
    updatedAt: now,
  });
}

export function expireInvitation(
  invitation: RelationshipInvitation,
  now: string,
): RelationshipInvitation {
  if (invitation.status !== "pending") {
    return invitation;
  }

  if (
    effectiveInvitationStatus(invitation, now) !==
    "expired"
  ) {
    return invitation;
  }

  return relationshipInvitationSchema.parse({
    ...invitation,

    status: "expired",

    resolvedAt: now,
    resolvedByUserId: null,
    updatedAt: now,
  });
}
