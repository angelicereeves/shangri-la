import "server-only";

import { z } from "zod";

import type {
  RelationshipInvitation,
  RelationshipConnectionCode,
} from "@/types/relationship/invitations";

import {
  relationshipInvitationSchema,
  relationshipConnectionCodeSchema,
} from "@/lib/validation/relationship/invitations";

import {
  relationshipIdentifierSchema,
} from "@/lib/validation/relationship/connections";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

export const invitationPairSchema = z
  .object({
    id: relationshipIdentifierSchema,

    participantUserIds: z.tuple([
      relationshipIdentifierSchema,
      relationshipIdentifierSchema,
    ]),

    pendingInvitationId:
      relationshipIdentifierSchema.nullable(),

    updatedAt: z.string().datetime(),
  })
  .strict()
  .refine(
    (value) =>
      value.participantUserIds[0] <
      value.participantUserIds[1],
    "Invalid participant ordering.",
  );

export type InvitationPair =
  z.infer<typeof invitationPairSchema>;

export function parseStoredInvitation(
  data: unknown,
  expectedId: string,
): RelationshipInvitation {
  const result =
    relationshipInvitationSchema.safeParse(data);

  if (
    !result.success ||
    result.data.id !== expectedId
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  return result.data;
}

export function parseStoredConnectionCode(
  data: unknown,
  expectedId: string,
): RelationshipConnectionCode {
  const result =
    relationshipConnectionCodeSchema.safeParse(data);

  if (
    !result.success ||
    result.data.id !== expectedId ||
    result.data.codeDigest !== expectedId
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  return result.data;
}

export function parseStoredInvitationPair(
  data: unknown,
  expectedId: string,
  expectedParticipants: readonly [string, string],
): InvitationPair {
  const result =
    invitationPairSchema.safeParse(data);

  if (
    !result.success ||
    result.data.id !== expectedId ||
    result.data.participantUserIds[0] !==
      expectedParticipants[0] ||
    result.data.participantUserIds[1] !==
      expectedParticipants[1]
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  return result.data;
}
