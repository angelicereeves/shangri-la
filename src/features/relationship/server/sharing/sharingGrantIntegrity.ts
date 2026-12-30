import "server-only";

import type {
  RelationshipSharingGrant,
} from "@/types/relationship/sharing";

import {
  relationshipSharingGrantSchema,
} from "@/lib/validation/relationship/sharing";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  createSharingGrantId,
} from "./sharingGrantIdentity";

export function parseStoredSharingGrant(
  data: unknown,
  expectedGrantId: string,
): RelationshipSharingGrant {
  const parsed =
    relationshipSharingGrantSchema.safeParse(
      data,
    );

  if (
    !parsed.success ||
    parsed.data.id !== expectedGrantId
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  const grant = parsed.data;

  const canonicalId =
    createSharingGrantId(
      grant.resource,
      grant.relationshipId,
      grant.connectionId,
    );

  if (canonicalId !== expectedGrantId) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  return grant;
}
