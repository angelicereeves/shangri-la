import { z } from "zod";

import {
  INVITATION_METHODS,
  INVITATION_STATUSES,
  CONNECTION_CODE_STATUSES,
} from "@/types/relationship/invitations";

import {
  relationshipIdentifierSchema,
} from "./connections";

const identifier = relationshipIdentifierSchema;
const timestamp = z.string().datetime();

export const connectionCodeInputSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-F0-9]{32}$/);

export const sendEmailInvitationSchema = z
  .object({
    email: z
      .string()
      .trim()
      .max(320)
      .email()
      .transform((value) => value.toLowerCase()),

    relationshipId: identifier.nullable().default(null),
  })
  .strict();

export const generateConnectionCodeSchema = z
  .object({
    relationshipId: identifier.nullable().default(null),
  })
  .strict();

export const redeemConnectionCodeSchema = z
  .object({
    code: connectionCodeInputSchema,

    relationshipId: identifier.nullable().default(null),
  })
  .strict();

export const acceptInvitationSchema = z
  .object({
    invitationId: identifier,

    relationshipId: identifier.nullable().default(null),
  })
  .strict();

export const resolveInvitationSchema = z
  .object({
    invitationId: identifier,
  })
  .strict();

export const relationshipInvitationSchema = z
  .object({
    id: identifier,

    senderUserId: identifier,
    recipientUserId: identifier,

    senderRelationshipId: identifier.nullable(),
    recipientRelationshipId: identifier.nullable(),

    method: z.enum(INVITATION_METHODS),
    status: z.enum(INVITATION_STATUSES),

    connectionCodeId: identifier.nullable(),
    connectionId: identifier.nullable(),

    createdAt: timestamp,
    updatedAt: timestamp,
    expiresAt: timestamp,

    resolvedAt: timestamp.nullable(),
    resolvedByUserId: identifier.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    function invalid(message: string) {
      context.addIssue({
        code: "custom",
        message,
      });
    }

    const created = Date.parse(value.createdAt);
    const updated = Date.parse(value.updatedAt);
    const expires = Date.parse(value.expiresAt);

    if (
      value.senderUserId === value.recipientUserId
    ) {
      invalid("Invitation participants must be distinct.");
    }

    if (
      updated < created ||
      expires <= created
    ) {
      invalid("Invalid invitation chronology.");
    }

    if (
      (value.method === "code") !==
      (value.connectionCodeId !== null)
    ) {
      invalid("Invalid invitation method metadata.");
    }

    if (value.status === "pending") {
      if (
        value.resolvedAt !== null ||
        value.resolvedByUserId !== null ||
        value.connectionId !== null
      ) {
        invalid("Invalid pending invitation state.");
      }

      return;
    }

    if (value.resolvedAt === null) {
      invalid("Resolved invitations require a timestamp.");
      return;
    }

    const resolved = Date.parse(value.resolvedAt);

    if (
      resolved < created ||
      resolved > updated
    ) {
      invalid("Invalid resolution chronology.");
    }

    if (value.status === "expired") {
      if (
        resolved < expires ||
        value.resolvedByUserId !== null ||
        value.connectionId !== null
      ) {
        invalid("Invalid expired invitation state.");
      }

      return;
    }

    if (resolved >= expires) {
      invalid("Invitation resolved after expiration.");
    }

    const expectedActor =
      value.status === "cancelled"
        ? value.senderUserId
        : value.recipientUserId;

    if (
      value.resolvedByUserId !== expectedActor
    ) {
      invalid("Invalid invitation resolution actor.");
    }

    if (
      (value.status === "accepted") !==
      (value.connectionId !== null)
    ) {
      invalid("Invalid invitation connection metadata.");
    }
  });

export const relationshipConnectionCodeSchema = z
  .object({
    id: identifier,

    creatorUserId: identifier,
    creatorRelationshipId: identifier.nullable(),

    codeDigest: z.string().regex(/^[a-f0-9]{64}$/),

    status: z.enum(CONNECTION_CODE_STATUSES),

    createdAt: timestamp,
    updatedAt: timestamp,
    expiresAt: timestamp,

    redeemedAt: timestamp.nullable(),
    redeemedByUserId: identifier.nullable(),
    invitationId: identifier.nullable(),

    revokedAt: timestamp.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    function invalid(message: string) {
      context.addIssue({
        code: "custom",
        message,
      });
    }

    const created = Date.parse(value.createdAt);
    const updated = Date.parse(value.updatedAt);
    const expires = Date.parse(value.expiresAt);

    if (
      updated < created ||
      expires <= created
    ) {
      invalid("Invalid connection code chronology.");
    }

    if (value.id !== value.codeDigest) {
      invalid("Invalid connection code identifier.");
    }

    if (value.status === "redeemed") {
      if (
        value.redeemedAt === null ||
        value.redeemedByUserId === null ||
        value.invitationId === null ||
        value.revokedAt !== null ||
        value.redeemedByUserId === value.creatorUserId
      ) {
        invalid("Invalid redeemed code state.");
        return;
      }

      const redeemed = Date.parse(value.redeemedAt);

      if (
        redeemed < created ||
        redeemed >= expires ||
        redeemed > updated
      ) {
        invalid("Invalid code redemption chronology.");
      }

      return;
    }

    if (
      value.redeemedAt !== null ||
      value.redeemedByUserId !== null ||
      value.invitationId !== null
    ) {
      invalid("Unexpected code redemption metadata.");
    }

    if (value.status === "revoked") {
      if (value.revokedAt === null) {
        invalid("Missing revocation timestamp.");
        return;
      }

      const revoked = Date.parse(value.revokedAt);

      if (
        revoked < created ||
        revoked >= expires ||
        revoked > updated
      ) {
        invalid("Invalid code revocation chronology.");
      }
    } else if (value.revokedAt !== null) {
      invalid("Unexpected revocation timestamp.");
    }

    if (
      value.status === "expired" &&
      updated < expires
    ) {
      invalid("Code expired prematurely.");
    }
  });
