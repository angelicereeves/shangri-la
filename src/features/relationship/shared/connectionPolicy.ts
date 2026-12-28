import type {
  RelationshipConnection,
  RelationshipRecord,
} from "@/types/relationship/connections";

import {
  createRelationshipSchema,
  updateRelationshipSchema,
  relationshipRecordSchema,
  relationshipConnectionSchema,
  relationshipIdentifierSchema,
} from "@/lib/validation/relationship/connections";

import {
  RelationshipDomainError,
} from "./relationshipError";

export function canonicalConnectionParticipants(
  firstUserId: string,
  secondUserId: string,
): [string, string] {
  const first =
    relationshipIdentifierSchema.parse(firstUserId);

  const second =
    relationshipIdentifierSchema.parse(secondUserId);

  if (first === second) {
    throw new RelationshipDomainError(
      "SELF_CONNECTION",
    );
  }

  return first < second
    ? [first, second]
    : [second, first];
}

export function assertRelationshipOwner(
  record: RelationshipRecord,
  actorUserId: string,
): void {
  if (record.ownerUserId !== actorUserId) {
    throw new RelationshipDomainError(
      "PERMISSION_DENIED",
    );
  }
}

export function assertConnectionParticipant(
  connection: RelationshipConnection,
  actorUserId: string,
): void {
  if (
    !connection.participantUserIds.includes(
      actorUserId,
    )
  ) {
    throw new RelationshipDomainError(
      "PERMISSION_DENIED",
    );
  }
}

export function assertActiveConnection(
  connection: RelationshipConnection,
  actorUserId: string,
): void {
  assertConnectionParticipant(
    connection,
    actorUserId,
  );

  if (connection.status !== "connected") {
    throw new RelationshipDomainError(
      "CONNECTION_UNAVAILABLE",
    );
  }
}

export function getOtherConnectionParticipant(
  connection: RelationshipConnection,
  actorUserId: string,
): string {
  assertConnectionParticipant(
    connection,
    actorUserId,
  );

  const [first, second] =
    connection.participantUserIds;

  return first === actorUserId ? second : first;
}

export function buildRelationshipRecord(
  input: {
    id: string;
    ownerUserId: string;
    presentation: unknown;
    now: string;
  },
): RelationshipRecord {
  const presentation =
    createRelationshipSchema.parse(
      input.presentation,
    );

  return relationshipRecordSchema.parse({
    ...presentation,

    id: input.id,
    ownerUserId: input.ownerUserId,

    connectionId: null,
    status: "active",

    createdAt: input.now,
    updatedAt: input.now,
    archivedAt: null,
  });
}

export function updateRelationshipPresentation(
  record: RelationshipRecord,
  actorUserId: string,
  input: unknown,
  now: string,
): RelationshipRecord {
  assertRelationshipOwner(record, actorUserId);

  if (record.status !== "active") {
    throw new RelationshipDomainError("CONFLICT");
  }

  const updates =
    updateRelationshipSchema.parse(input);

  const candidate = relationshipRecordSchema.parse({
    ...record,
    ...updates,
    updatedAt: now,
  });

  if (
    Date.parse(now) <
    Date.parse(record.updatedAt)
  ) {
    throw new RelationshipDomainError("CONFLICT");
  }

  const unchanged = Object.keys(updates).every(
    (key) =>
      JSON.stringify(
        record[key as keyof RelationshipRecord],
      ) ===
      JSON.stringify(
        candidate[key as keyof RelationshipRecord],
      ),
  );

  return unchanged ? record : candidate;
}

export function archiveRelationshipRecord(
  record: RelationshipRecord,
  actorUserId: string,
  now: string,
): RelationshipRecord {
  assertRelationshipOwner(record, actorUserId);

  if (record.status === "archived") {
    return record;
  }

  if (
    Date.parse(now) <
    Date.parse(record.updatedAt)
  ) {
    throw new RelationshipDomainError("CONFLICT");
  }

  return relationshipRecordSchema.parse({
    ...record,
    status: "archived",
    archivedAt: now,
    updatedAt: now,
  });
}

export function restoreRelationshipRecord(
  record: RelationshipRecord,
  actorUserId: string,
  now: string,
): RelationshipRecord {
  assertRelationshipOwner(record, actorUserId);

  if (record.status === "active") {
    return record;
  }

  if (
    Date.parse(now) <
    Date.parse(record.updatedAt)
  ) {
    throw new RelationshipDomainError("CONFLICT");
  }

  return relationshipRecordSchema.parse({
    ...record,
    status: "active",
    archivedAt: null,
    updatedAt: now,
  });
}

/**
 * Construct a connection candidate after invitation
 * authorization has been established.
 *
 * This function alone does not prove mutual consent.
 * Persistence must occur inside an authorized
 * invitation acceptance transaction.
 */
export function buildAcceptedConnectionCandidate(
  input: {
    id: string;
    invitationId: string;
    initiatedByUserId: string;
    acceptedByUserId: string;
    now: string;
  },
): RelationshipConnection {
  return relationshipConnectionSchema.parse({
    id: input.id,

    participantUserIds:
      canonicalConnectionParticipants(
        input.initiatedByUserId,
        input.acceptedByUserId,
      ),

    initiatedByUserId: input.initiatedByUserId,
    acceptedByUserId: input.acceptedByUserId,

    invitationId: input.invitationId,

    status: "connected",

    connectedAt: input.now,
    updatedAt: input.now,

    disconnectedAt: null,
    disconnectedByUserId: null,
  });
}

export function disconnectConnection(
  connection: RelationshipConnection,
  actorUserId: string,
  now: string,
): RelationshipConnection {
  assertConnectionParticipant(
    connection,
    actorUserId,
  );

  if (connection.status === "disconnected") {
    return connection;
  }

  if (
    Date.parse(now) <
    Date.parse(connection.updatedAt)
  ) {
    throw new RelationshipDomainError("CONFLICT");
  }

  return relationshipConnectionSchema.parse({
    ...connection,

    status: "disconnected",

    disconnectedAt: now,
    disconnectedByUserId: actorUserId,
    updatedAt: now,
  });
}
