import "server-only";

import type {
  EmailInvitationReceipt,
  EmailInvitationReceiptView,
} from "@/types/relationship/emailInvitationReceipts";

import type {
  RelationshipInvitation,
} from "@/types/relationship/invitations";

import {
  INVITATION_TTL_MS,
} from "@/types/relationship/invitations";

import {
  emailInvitationReceiptSchema,
} from "@/lib/validation/relationship/emailInvitationReceipts";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

export function buildEmailInvitationReceipt(
  input: {
    id: string;
    ownerUserId: string;
    email: string;
    relationshipId: string | null;
    invitationId: string | null;
    now: string;
  },
): EmailInvitationReceipt {
  return emailInvitationReceiptSchema.parse({
    id: input.id,
    ownerUserId: input.ownerUserId,

    email: input.email.trim().toLowerCase(),

    relationshipId: input.relationshipId,
    invitationId: input.invitationId,

    createdAt: input.now,

    expiresAt: new Date(
      Date.parse(input.now) + INVITATION_TTL_MS,
    ).toISOString(),

    cancelledAt: null,
  });
}

export function parseStoredEmailInvitationReceipt(
  data: unknown,
  expectedOwnerUserId: string,
  expectedReceiptId: string,
): EmailInvitationReceipt {
  const parsed =
    emailInvitationReceiptSchema.safeParse(data);

  if (
    !parsed.success ||
    parsed.data.ownerUserId !== expectedOwnerUserId ||
    parsed.data.id !== expectedReceiptId
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  return parsed.data;
}

export function assertReceiptInvitationIntegrity(
  receipt: EmailInvitationReceipt,
  invitation: RelationshipInvitation | null,
): void {
  if (receipt.invitationId === null) {
    if (invitation !== null) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
      );
    }

    return;
  }

  if (
    invitation === null ||
    invitation.id !== receipt.invitationId ||
    invitation.senderUserId !== receipt.ownerUserId ||
    invitation.method !== "email" ||
    invitation.createdAt !== receipt.createdAt ||
    invitation.expiresAt !== receipt.expiresAt
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  if (
    invitation.status !== "accepted" &&
    invitation.senderRelationshipId !==
      receipt.relationshipId
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  if (
    receipt.cancelledAt !== null &&
    (
      invitation.status === "accepted" ||
      invitation.status === "pending"
    )
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  if (
    invitation.status === "cancelled" &&
    receipt.cancelledAt !== invitation.resolvedAt
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }
}

export function projectEmailInvitationReceipt(
  receipt: EmailInvitationReceipt,
  invitation: RelationshipInvitation | null,
  actorUserId: string,
  now: string,
): EmailInvitationReceiptView {
  if (receipt.ownerUserId !== actorUserId) {
    throw new RelationshipDomainError(
      "PERMISSION_DENIED",
    );
  }

  assertReceiptInvitationIntegrity(
    receipt,
    invitation,
  );

  const accepted =
    invitation?.status === "accepted";

  const status =
    accepted
      ? "accepted"
      : receipt.cancelledAt !== null
        ? "cancelled"
        : Date.parse(now) >=
            Date.parse(receipt.expiresAt)
          ? "expired"
          : "submitted";

  return {
    id: receipt.id,

    email: receipt.email,

    relationshipId: accepted
      ? invitation.senderRelationshipId
      : receipt.relationshipId,

    status,

    createdAt: receipt.createdAt,
    expiresAt: receipt.expiresAt,
    cancelledAt: receipt.cancelledAt,

    connectionId: accepted
      ? invitation.connectionId
      : null,
  };
}

export function cancelEmailInvitationReceiptCandidate(
  receipt: EmailInvitationReceipt,
  invitation: RelationshipInvitation | null,
  actorUserId: string,
  now: string,
): EmailInvitationReceipt {
  const view = projectEmailInvitationReceipt(
    receipt,
    invitation,
    actorUserId,
    now,
  );

  if (
    view.status === "cancelled" ||
    view.status === "expired"
  ) {
    return receipt;
  }

  if (view.status === "accepted") {
    throw new RelationshipDomainError(
      "CONFLICT",
    );
  }

  return emailInvitationReceiptSchema.parse({
    ...receipt,
    cancelledAt: now,
  });
}
