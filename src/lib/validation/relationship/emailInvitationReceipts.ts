import { z } from "zod";

import {
  relationshipIdentifierSchema,
} from "./connections";

import {
  EMAIL_INVITATION_RECEIPT_STATUSES,
} from "@/types/relationship/emailInvitationReceipts";

import {
  INVITATION_TTL_MS,
} from "@/types/relationship/invitations";

const identifier = relationshipIdentifierSchema;
const timestamp = z.string().datetime();

export const emailInvitationReceiptStatusSchema =
  z.enum(EMAIL_INVITATION_RECEIPT_STATUSES);

export const emailInvitationReceiptSchema = z
  .object({
    id: identifier,
    ownerUserId: identifier,

    email: z
      .string()
      .max(320)
      .email()
      .refine(
        (value) =>
          value === value.trim().toLowerCase(),
      ),

    relationshipId: identifier.nullable(),
    invitationId: identifier.nullable(),

    createdAt: timestamp,
    expiresAt: timestamp,

    cancelledAt: timestamp.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    const created = Date.parse(value.createdAt);
    const expires = Date.parse(value.expiresAt);

    if (
      expires - created !== INVITATION_TTL_MS
    ) {
      context.addIssue({
        code: "custom",
        message: "Invalid receipt expiration.",
      });
    }

    if (value.cancelledAt !== null) {
      const cancelled =
        Date.parse(value.cancelledAt);

      if (
        cancelled < created ||
        cancelled >= expires
      ) {
        context.addIssue({
          code: "custom",
          message: "Invalid receipt cancellation.",
        });
      }
    }
  });

export const getEmailInvitationReceiptSchema = z
  .object({
    receiptId: identifier,
  })
  .strict();

export const cancelEmailInvitationReceiptSchema =
  getEmailInvitationReceiptSchema;

export const listEmailInvitationReceiptsSchema = z
  .object({
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .default(25),

    afterId: identifier.optional(),
  })
  .strict();
