export const INVITATION_METHODS = [
  "email",
  "code",
] as const;

export type InvitationMethod =
  (typeof INVITATION_METHODS)[number];

export const INVITATION_STATUSES = [
  "pending",
  "accepted",
  "declined",
  "cancelled",
  "expired",
] as const;

export type InvitationStatus =
  (typeof INVITATION_STATUSES)[number];

export const CONNECTION_CODE_STATUSES = [
  "available",
  "redeemed",
  "revoked",
  "expired",
] as const;

export type ConnectionCodeStatus =
  (typeof CONNECTION_CODE_STATUSES)[number];

export const INVITATION_TTL_MS =
  7 * 24 * 60 * 60 * 1000;

export const CONNECTION_CODE_TTL_MS =
  15 * 60 * 1000;

/**
 * Authoritative invitation record.
 *
 * The sender has initiated the connection request.
 * The recipient must independently approve it.
 */
export interface RelationshipInvitation {
  readonly id: string;

  readonly senderUserId: string;
  readonly recipientUserId: string;

  readonly senderRelationshipId: string | null;
  readonly recipientRelationshipId: string | null;

  readonly method: InvitationMethod;
  readonly status: InvitationStatus;

  readonly connectionCodeId: string | null;
  readonly connectionId: string | null;

  readonly createdAt: string;
  readonly updatedAt: string;
  readonly expiresAt: string;

  readonly resolvedAt: string | null;
  readonly resolvedByUserId: string | null;
}

/**
 * Server-only connection code record.
 *
 * The plaintext code must never be persisted.
 */
export interface RelationshipConnectionCode {
  readonly id: string;

  readonly creatorUserId: string;
  readonly creatorRelationshipId: string | null;

  readonly codeDigest: string;

  readonly status: ConnectionCodeStatus;

  readonly createdAt: string;
  readonly updatedAt: string;
  readonly expiresAt: string;

  readonly redeemedAt: string | null;
  readonly redeemedByUserId: string | null;
  readonly invitationId: string | null;

  readonly revokedAt: string | null;
}
