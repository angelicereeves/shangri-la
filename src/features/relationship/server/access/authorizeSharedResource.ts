import "server-only";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  RelationshipResourceReference,
} from "@/types/relationship/resources";

import type {
  SharedResourceAccess,
} from "@/types/relationship/sharedResources";

import {
  relationshipSharingGrantAdminRef,
  relationshipRecordAdminRef,
  relationshipConnectionAdminRef,
  relationshipConnectionPairAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  relationshipIdentifierSchema,
} from "@/lib/validation/relationship/connections";

import {
  parseStoredSharingGrant,
} from "../sharing/sharingGrantIntegrity";

import {
  parseStoredConnection,
  parseStoredConnectionPair,
} from "../connections/connectionIntegrity";

import {
  createConnectionPairId,
} from "../connections/connectionPair";

import {
  parseStoredRelationshipRecord,
} from "../records/recordIntegrity";

import type {
  ResourceAdapterRegistry,
} from "../resources/adapterRegistry";

import {
  resolveResourcePermissions,
  assertResourceCapability,
} from "../../shared/sharing/permissionResolution";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

interface AuthorizationRequest {
  readonly grantId: string;

  readonly expectedResource?:
    RelationshipResourceReference;

  readonly requiredCapability?: string;
}

function denyAccess(): never {
  throw new RelationshipDomainError(
    "NOT_FOUND",
  );
}

export async function authorizeSharedResource(
  transaction: Transaction,
  actorUserId: string,
  request: AuthorizationRequest,
  adapters: ResourceAdapterRegistry,
): Promise<SharedResourceAccess> {
  const actor =
    relationshipIdentifierSchema.parse(
      actorUserId,
    );

  const grantId =
    relationshipIdentifierSchema.parse(
      request.grantId,
    );

  const grantSnapshot =
    await transaction.get(
      relationshipSharingGrantAdminRef(
        grantId,
      ),
    );

  if (!grantSnapshot.exists) {
    denyAccess();
  }

  /*
   * Reject unrelated callers before parsing
   * or retrieving additional private data.
   */
  const rawGrant = grantSnapshot.data();

  if (
    rawGrant?.recipientUserId !== actor
  ) {
    denyAccess();
  }

  const grant =
    parseStoredSharingGrant(
      rawGrant,
      grantId,
    );

  if (
    grant.status !== "active" ||
    grant.mode === "associated" ||
    grant.connectionId === null ||
    grant.recipientUserId !== actor ||
    grant.ownerUserId === actor
  ) {
    denyAccess();
  }

  if (request.expectedResource) {
    const expected =
      request.expectedResource;

    if (
      expected.ownerUserId !==
        grant.resource.ownerUserId ||
      expected.module !==
        grant.resource.module ||
      expected.resourceType !==
        grant.resource.resourceType ||
      expected.resourceId !==
        grant.resource.resourceId
    ) {
      denyAccess();
    }
  }

  const connectionSnapshot =
    await transaction.get(
      relationshipConnectionAdminRef(
        grant.connectionId,
      ),
    );

  if (!connectionSnapshot.exists) {
    denyAccess();
  }

  const connection =
    parseStoredConnection(
      connectionSnapshot.data(),
      grant.connectionId,
    );

  if (
    connection.status !== "connected" ||
    !connection.participantUserIds.includes(
      actor,
    ) ||
    !connection.participantUserIds.includes(
      grant.ownerUserId,
    )
  ) {
    denyAccess();
  }

  /*
   * Confirm that this connection is still
   * the authoritative active connection
   * for these two accounts.
   */
  const pairId =
    createConnectionPairId(
      actor,
      grant.ownerUserId,
    );

  const pairSnapshot =
    await transaction.get(
      relationshipConnectionPairAdminRef(
        pairId,
      ),
    );

  if (!pairSnapshot.exists) {
    denyAccess();
  }

  const pair =
    parseStoredConnectionPair(
      pairSnapshot.data(),
      pairId,
      connection.participantUserIds,
    );

  if (
    pair.activeConnectionId !==
      connection.id
  ) {
    denyAccess();
  }

  const relationshipSnapshot =
    await transaction.get(
      relationshipRecordAdminRef(
        grant.ownerUserId,
        grant.relationshipId,
      ),
    );

  if (!relationshipSnapshot.exists) {
    denyAccess();
  }

  const relationship =
    parseStoredRelationshipRecord(
      relationshipSnapshot.data(),
      grant.ownerUserId,
      grant.relationshipId,
    );

  if (
    relationship.connectionId !== connection.id
  ) {
    denyAccess();
  }

  const permissions =
    resolveResourcePermissions({
      actorUserId: actor,
      resource: grant.resource,
      grant,
      connection,
      registry: adapters.registry,
    });

  if (!permissions.canView) {
    denyAccess();
  }

  if (
    request.requiredCapability !== undefined
  ) {
    assertResourceCapability(
      permissions,
      request.requiredCapability,
    );
  }

  return {
    grantId: grant.id,
    connectionId: connection.id,
    resource: grant.resource,
    grantRevision: grant.revision,
    permissions,
  };
}
