import "server-only";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  relationshipSharingGrantAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  RELATIONSHIP_COLLECTIONS,
} from "@/lib/firebase/relationshipPaths";

import {
  getSharingGrantSchema,
  listOwnedSharingGrantsSchema,
} from "@/lib/validation/relationship/sharing";

import type {
  RelationshipSharingGrant,
  SharingGrantPage,
} from "@/types/relationship/sharing";

import {
  assertRelationshipRevocationAccount,
} from "../identity/revocationIdentity";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  parseStoredSharingGrant,
} from "./sharingGrantIntegrity";

export async function getOwnedSharingGrant(
  actorUserId: string,
  input: unknown,
): Promise<RelationshipSharingGrant> {
  const request =
    getSharingGrantSchema.parse(input);

  await assertRelationshipRevocationAccount(
    actorUserId,
  );

  const snapshot =
    await relationshipSharingGrantAdminRef(
      request.grantId,
    ).get();

  if (!snapshot.exists) {
    throw new RelationshipDomainError(
      "NOT_FOUND",
    );
  }

  const grant =
    parseStoredSharingGrant(
      snapshot.data(),
      snapshot.id,
    );

  if (grant.ownerUserId !== actorUserId) {
    throw new RelationshipDomainError(
      "NOT_FOUND",
    );
  }

  return grant;
}

export async function listOwnedSharingGrants(
  actorUserId: string,
  input: unknown = {},
): Promise<SharingGrantPage> {
  const request =
    listOwnedSharingGrantsSchema.parse(input);

  await assertRelationshipRevocationAccount(
    actorUserId,
  );

  const database =
    getFirebaseAdminFirestore();

  let query = database
    .collection(
      RELATIONSHIP_COLLECTIONS.SHARING_GRANTS,
    )
    .where(
      "ownerUserId",
      "==",
      actorUserId,
    );

  if (request.relationshipId !== undefined) {
    query = query.where(
      "relationshipId",
      "==",
      request.relationshipId,
    );
  }

  if (request.status !== undefined) {
    query = query.where(
      "status",
      "==",
      request.status,
    );
  }

  query = query.orderBy("__name__");

  if (request.afterId !== undefined) {
    query = query.startAfter(
      request.afterId,
    );
  }

  const snapshot =
    await query.limit(
      request.limit + 1,
    ).get();

  const hasMore =
    snapshot.docs.length > request.limit;

  const documents =
    snapshot.docs.slice(0, request.limit);

  const items = documents.map(
    (document) => {
      const grant =
        parseStoredSharingGrant(
          document.data(),
          document.id,
        );

      if (
        grant.ownerUserId !== actorUserId ||
        (
          request.relationshipId !== undefined &&
          grant.relationshipId !==
            request.relationshipId
        ) ||
        (
          request.status !== undefined &&
          grant.status !== request.status
        )
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
        );
      }

      return grant;
    },
  );

  return {
    items,

    nextCursor:
      hasMore && documents.length > 0
        ? documents[documents.length - 1].id
        : null,
  };
}
