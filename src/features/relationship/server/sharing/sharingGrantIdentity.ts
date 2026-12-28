import "server-only";

import { createHash } from "node:crypto";

import type {
  RelationshipResourceReference,
} from "@/types/relationship/resources";

import {
  relationshipIdentifierSchema,
} from "@/lib/validation/relationship/connections";

import {
  relationshipResourceReferenceSchema,
} from "@/lib/validation/relationship/resources";

export function createSharingGrantId(
  resource: RelationshipResourceReference,
  relationshipId: string,
  connectionId: string | null,
): string {
  const reference =
    relationshipResourceReferenceSchema.parse(
      resource,
    );

  const relationship =
    relationshipIdentifierSchema.parse(
      relationshipId,
    );

  const connection =
    connectionId === null
      ? null
      : relationshipIdentifierSchema.parse(
          connectionId,
        );

  return createHash("sha256")
    .update(
      JSON.stringify([
        "relationship-sharing-grant-v1",
        reference.ownerUserId,
        relationship,
        connection,
        reference.module,
        reference.resourceType,
        reference.resourceId,
      ]),
    )
    .digest("hex");
}
