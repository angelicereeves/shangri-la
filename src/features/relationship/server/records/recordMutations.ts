import "server-only";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  relationshipRecordsAdminRef,
  relationshipRecordAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import type {
  RelationshipRecord,
} from "@/types/relationship/connections";

import {
  relationshipIdentifierSchema,
  createRelationshipSchema,
  updateRelationshipSchema,
} from "@/lib/validation/relationship/connections";

import {
  buildRelationshipRecord,
  updateRelationshipPresentation,
  archiveRelationshipRecord,
  restoreRelationshipRecord,
} from "../../shared/connectionPolicy";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  parseStoredRelationshipRecord,
} from "./recordIntegrity";

type RelationshipRecordTransition = (
  record: RelationshipRecord,
  now: string,
) => RelationshipRecord;

function transitionTimestamp(
  record: RelationshipRecord,
): string {
  return new Date(
    Math.max(
      Date.now(),
      Date.parse(record.updatedAt),
    ),
  ).toISOString();
}

/**
 * Internal trusted server operation.
 *
 * actorUserId must originate from authenticated
 * server-side identity, never request body data.
 */
export async function createRelationshipRecord(
  actorUserId: string,
  input: unknown,
): Promise<RelationshipRecord> {
  const ownerUserId =
    relationshipIdentifierSchema.parse(actorUserId);

  const presentation =
    createRelationshipSchema.parse(input);

  const database =
    getFirebaseAdminFirestore();

  const reference =
    relationshipRecordsAdminRef(ownerUserId).doc();

  const candidate = buildRelationshipRecord({
    id: reference.id,
    ownerUserId,
    presentation,
    now: new Date().toISOString(),
  });

  return database.runTransaction(
    async (transaction) => {
      transaction.create(reference, candidate);

      return candidate;
    },
  );
}

async function mutateRelationshipRecord(
  actorUserId: string,
  relationshipId: string,
  transition: RelationshipRecordTransition,
): Promise<RelationshipRecord> {
  const ownerUserId =
    relationshipIdentifierSchema.parse(actorUserId);

  const recordId =
    relationshipIdentifierSchema.parse(
      relationshipId,
    );

  const database =
    getFirebaseAdminFirestore();

  const reference =
    relationshipRecordAdminRef(
      ownerUserId,
      recordId,
    );

  return database.runTransaction(
    async (transaction) => {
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
          ownerUserId,
          recordId,
        );

      const candidate = transition(
        current,
        transitionTimestamp(current),
      );

      if (candidate === current) {
        return current;
      }

      const validated =
        parseStoredRelationshipRecord(
          candidate,
          ownerUserId,
          recordId,
        );

      if (
        validated.connectionId !==
        current.connectionId
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
        );
      }

      transaction.set(reference, validated);

      return validated;
    },
  );
}

export async function updateOwnedRelationship(
  actorUserId: string,
  relationshipId: string,
  input: unknown,
): Promise<RelationshipRecord> {
  const updates =
    updateRelationshipSchema.parse(input);

  return mutateRelationshipRecord(
    actorUserId,
    relationshipId,
    (record, now) =>
      updateRelationshipPresentation(
        record,
        actorUserId,
        updates,
        now,
      ),
  );
}

export async function archiveOwnedRelationship(
  actorUserId: string,
  relationshipId: string,
): Promise<RelationshipRecord> {
  return mutateRelationshipRecord(
    actorUserId,
    relationshipId,
    (record, now) =>
      archiveRelationshipRecord(
        record,
        actorUserId,
        now,
      ),
  );
}

export async function restoreOwnedRelationship(
  actorUserId: string,
  relationshipId: string,
): Promise<RelationshipRecord> {
  return mutateRelationshipRecord(
    actorUserId,
    relationshipId,
    (record, now) =>
      restoreRelationshipRecord(
        record,
        actorUserId,
        now,
      ),
  );
}
