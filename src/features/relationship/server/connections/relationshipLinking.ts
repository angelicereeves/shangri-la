import "server-only";

import type {
  Transaction,
  DocumentReference,
} from "firebase-admin/firestore";

import type {
  RelationshipRecord,
} from "@/types/relationship/connections";

import {
  relationshipRecordAdminRef,
  relationshipRecordsAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  relationshipRecordSchema,
} from "@/lib/validation/relationship/connections";

import {
  buildRelationshipRecord,
} from "../../shared/connectionPolicy";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  parseStoredRelationshipRecord,
} from "../records/recordIntegrity";

import {
  assertLinkableRelationship,
} from "../invitations/invitationGuards";

export interface PreparedRelationshipLink {
  readonly reference: DocumentReference;
  readonly record: RelationshipRecord;
  readonly isNew: boolean;
}

export function buildLinkedRelationshipCandidate(
  record: RelationshipRecord,
  connectionId: string,
  now: string,
): RelationshipRecord {
  if (record.status !== "active") {
    throw new RelationshipDomainError("CONFLICT");
  }

  const updatedAt = new Date(
    Math.max(
      Date.parse(now),
      Date.parse(record.updatedAt),
    ),
  ).toISOString();

  return relationshipRecordSchema.parse({
    ...record,
    connectionId,
    updatedAt,
  });
}

/**
 * Prepare a private relationship link without writing.
 *
 * All reads must complete before transaction writes.
 */
export async function prepareRelationshipLink(
  transaction: Transaction,
  input: {
    ownerUserId: string;
    relationshipId: string | null;
    connectionId: string;
    now: string;
  },
): Promise<PreparedRelationshipLink> {
  if (input.relationshipId === null) {
    const reference =
      relationshipRecordsAdminRef(
        input.ownerUserId,
      ).doc();

    const record = buildRelationshipRecord({
      id: reference.id,
      ownerUserId: input.ownerUserId,
      presentation: {
        name: "New connection",
        category: "custom",
        customCategory: "Uncategorized",
      },
      now: input.now,
    });

    return {
      reference,
      record: buildLinkedRelationshipCandidate(
        record,
        input.connectionId,
        input.now,
      ),
      isNew: true,
    };
  }

  await assertLinkableRelationship(
    transaction,
    input.ownerUserId,
    input.relationshipId,
  );

  const reference =
    relationshipRecordAdminRef(
      input.ownerUserId,
      input.relationshipId,
    );

  const snapshot =
    await transaction.get(reference);

  if (!snapshot.exists) {
    throw new RelationshipDomainError(
      "NOT_FOUND",
    );
  }

  const current =
    parseStoredRelationshipRecord(
      snapshot.data(),
      input.ownerUserId,
      input.relationshipId,
    );

  return {
    reference,
    record: buildLinkedRelationshipCandidate(
      current,
      input.connectionId,
      input.now,
    ),
    isNew: false,
  };
}

export function writePreparedRelationshipLink(
  transaction: Transaction,
  link: PreparedRelationshipLink,
): void {
  if (link.isNew) {
    transaction.create(
      link.reference,
      link.record,
    );
  } else {
    transaction.set(
      link.reference,
      link.record,
    );
  }
}
