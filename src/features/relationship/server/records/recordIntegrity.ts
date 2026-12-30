import "server-only";

import type {
  RelationshipRecord,
} from "@/types/relationship/connections";

import {
  relationshipRecordSchema,
} from "@/lib/validation/relationship/connections";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

export function parseStoredRelationshipRecord(
  data: unknown,
  expectedOwnerUserId: string,
  expectedRelationshipId: string,
): RelationshipRecord {
  const result =
    relationshipRecordSchema.safeParse(data);

  if (!result.success) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  const record = result.data;

  if (
    record.ownerUserId !== expectedOwnerUserId ||
    record.id !== expectedRelationshipId
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  return record;
}
