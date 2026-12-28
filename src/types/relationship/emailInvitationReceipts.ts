export const EMAIL_INVITATION_RECEIPT_STATUSES = [
  "submitted",
  "accepted",
  "cancelled",
  "expired",
] as const;

export type EmailInvitationReceiptStatus =
  (typeof EMAIL_INVITATION_RECEIPT_STATUSES)[number];

/**
 * Private, server-controlled submission record.
 *
 * An invitationId of null must never be exposed
 * to the submitting account.
 */
export interface EmailInvitationReceipt {
  readonly id: string;
  readonly ownerUserId: string;

  readonly email: string;
  readonly relationshipId: string | null;

  readonly invitationId: string | null;

  readonly createdAt: string;
  readonly expiresAt: string;

  readonly cancelledAt: string | null;
}

/**
 * Safe owner-visible representation.
 *
 * Recipient eligibility and internal invitation
 * linkage are intentionally excluded.
 */
export interface EmailInvitationReceiptView {
  readonly id: string;

  readonly email: string;
  readonly relationshipId: string | null;

  readonly status: EmailInvitationReceiptStatus;

  readonly createdAt: string;
  readonly expiresAt: string;
  readonly cancelledAt: string | null;

  readonly connectionId: string | null;
}

export interface EmailInvitationSubmissionResult {
  readonly submitted: true;
  readonly receiptId: string;
  readonly expiresAt: string;
}
