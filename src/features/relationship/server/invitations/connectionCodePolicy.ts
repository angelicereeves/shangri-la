import "server-only";

import {
  createHash,
  randomBytes,
} from "node:crypto";

import type {
  RelationshipConnectionCode,
  ConnectionCodeStatus,
} from "@/types/relationship/invitations";

import {
  CONNECTION_CODE_TTL_MS,
} from "@/types/relationship/invitations";

import {
  connectionCodeInputSchema,
  relationshipConnectionCodeSchema,
} from "@/lib/validation/relationship/invitations";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

export function digestConnectionCode(
  plaintext: string,
): string {
  const normalized =
    connectionCodeInputSchema.parse(plaintext);

  return createHash("sha256")
    .update(`shangri-la-connection-code-v1:${normalized}`)
    .digest("hex");
}

export function generateConnectionCodeCandidate(
  input: {
    creatorUserId: string;
    creatorRelationshipId: string | null;
    now: string;
  },
): {
  plaintext: string;
  record: RelationshipConnectionCode;
} {
  const plaintext =
    randomBytes(16).toString("hex").toUpperCase();

  const digest = digestConnectionCode(plaintext);

  const record =
    relationshipConnectionCodeSchema.parse({
      id: digest,

      creatorUserId: input.creatorUserId,
      creatorRelationshipId:
        input.creatorRelationshipId,

      codeDigest: digest,

      status: "available",

      createdAt: input.now,
      updatedAt: input.now,

      expiresAt: new Date(
        Date.parse(input.now) +
          CONNECTION_CODE_TTL_MS,
      ).toISOString(),

      redeemedAt: null,
      redeemedByUserId: null,
      invitationId: null,

      revokedAt: null,
    });

  return {
    plaintext,
    record,
  };
}

export function effectiveConnectionCodeStatus(
  record: RelationshipConnectionCode,
  now: string,
): ConnectionCodeStatus {
  if (
    record.status === "available" &&
    Date.parse(now) >= Date.parse(record.expiresAt)
  ) {
    return "expired";
  }

  return record.status;
}

function assertAvailableCode(
  record: RelationshipConnectionCode,
  now: string,
): void {
  if (
    !Number.isFinite(Date.parse(now)) ||
    Date.parse(now) < Date.parse(record.updatedAt)
  ) {
    throw new RelationshipDomainError("CONFLICT");
  }

  if (
    effectiveConnectionCodeStatus(record, now) !==
    "available"
  ) {
    throw new RelationshipDomainError(
      "CONNECTION_UNAVAILABLE",
    );
  }
}

export function redeemConnectionCodeCandidate(
  record: RelationshipConnectionCode,
  actorUserId: string,
  invitationId: string,
  now: string,
): RelationshipConnectionCode {
  if (record.creatorUserId === actorUserId) {
    throw new RelationshipDomainError(
      "SELF_CONNECTION",
    );
  }

  assertAvailableCode(record, now);

  return relationshipConnectionCodeSchema.parse({
    ...record,

    status: "redeemed",

    redeemedAt: now,
    redeemedByUserId: actorUserId,
    invitationId,

    updatedAt: now,
  });
}

export function revokeConnectionCode(
  record: RelationshipConnectionCode,
  actorUserId: string,
  now: string,
): RelationshipConnectionCode {
  if (record.creatorUserId !== actorUserId) {
    throw new RelationshipDomainError(
      "PERMISSION_DENIED",
    );
  }

  if (record.status === "revoked") {
    return record;
  }

  assertAvailableCode(record, now);

  return relationshipConnectionCodeSchema.parse({
    ...record,

    status: "revoked",
    revokedAt: now,
    updatedAt: now,
  });
}

export function expireConnectionCode(
  record: RelationshipConnectionCode,
  now: string,
): RelationshipConnectionCode {
  if (
    record.status !== "available" ||
    effectiveConnectionCodeStatus(record, now) !==
      "expired"
  ) {
    return record;
  }

  return relationshipConnectionCodeSchema.parse({
    ...record,

    status: "expired",
    updatedAt: now,
  });
}
