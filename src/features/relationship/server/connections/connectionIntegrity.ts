import "server-only";

import { z } from "zod";

import type {
  RelationshipConnection,
} from "@/types/relationship/connections";

import {
  relationshipConnectionSchema,
} from "@/lib/validation/relationship/connections";

import {
  connectionPairSchema,
} from "../invitations/invitationGuards";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

export type ConnectionPair =
  z.infer<typeof connectionPairSchema>;

export function parseStoredConnection(
  data: unknown,
  expectedId: string,
): RelationshipConnection {
  const parsed =
    relationshipConnectionSchema.safeParse(data);

  if (
    !parsed.success ||
    parsed.data.id !== expectedId
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  return parsed.data;
}

export function parseStoredConnectionPair(
  data: unknown,
  expectedId: string,
  expectedParticipants: readonly [string, string],
): ConnectionPair {
  const parsed =
    connectionPairSchema.safeParse(data);

  if (
    !parsed.success ||
    parsed.data.id !== expectedId ||
    parsed.data.participantUserIds[0] !==
      expectedParticipants[0] ||
    parsed.data.participantUserIds[1] !==
      expectedParticipants[1]
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  return parsed.data;
}
