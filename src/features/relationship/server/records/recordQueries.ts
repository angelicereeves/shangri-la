import "server-only";

import type {
  RelationshipRecord,
  RelationshipRecordStatus,
} from "@/types/relationship/connections";

import {
  relationshipIdentifierSchema,
  relationshipRecordStatusSchema,
} from "@/lib/validation/relationship/connections";

import {
  relationshipRecordAdminRef,
  relationshipRecordsAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  parseStoredRelationshipRecord,
} from "./recordIntegrity";

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

export interface RelationshipListOptions {
  readonly status?: RelationshipRecordStatus;
  readonly limit?: number;
  readonly afterId?: string;
}

export interface RelationshipListResult {
  readonly records: readonly RelationshipRecord[];
  readonly nextCursor: string | null;
}

export async function getOwnedRelationship(
  actorUserId: string,
  relationshipId: string,
): Promise<RelationshipRecord> {
  const ownerUserId =
    relationshipIdentifierSchema.parse(actorUserId);

  const recordId =
    relationshipIdentifierSchema.parse(
      relationshipId,
    );

  const snapshot =
    await relationshipRecordAdminRef(
      ownerUserId,
      recordId,
    ).get();

  if (!snapshot.exists) {
    throw new RelationshipDomainError(
      "NOT_FOUND",
    );
  }

  return parseStoredRelationshipRecord(
    snapshot.data(),
    ownerUserId,
    recordId,
  );
}

export async function listOwnedRelationships(
  actorUserId: string,
  options: RelationshipListOptions = {},
): Promise<RelationshipListResult> {
  const ownerUserId =
    relationshipIdentifierSchema.parse(actorUserId);

  const pageSize =
    options.limit ?? DEFAULT_PAGE_SIZE;

  if (
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > MAX_PAGE_SIZE
  ) {
    throw new RelationshipDomainError(
      "VALIDATION_FAILED",
    );
  }

  const collection =
    relationshipRecordsAdminRef(ownerUserId);

  let query = collection.orderBy("__name__");

  if (options.status !== undefined) {
    const status =
      relationshipRecordStatusSchema.parse(
        options.status,
      );

    query = query.where(
      "status",
      "==",
      status,
    );
  }

  if (options.afterId !== undefined) {
    const cursor =
      relationshipIdentifierSchema.parse(
        options.afterId,
      );

    query = query.startAfter(cursor);
  }

  const snapshot = await query
    .limit(pageSize + 1)
    .get();

  const hasMore =
    snapshot.docs.length > pageSize;

  const records = snapshot.docs
    .slice(0, pageSize)
    .map((document) =>
      parseStoredRelationshipRecord(
        document.data(),
        ownerUserId,
        document.id,
      ),
    );

  return {
    records,
    nextCursor:
      hasMore && records.length > 0
        ? records[records.length - 1].id
        : null,
  };
}
