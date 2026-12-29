import "server-only";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  RelationshipResourceReference,
  ResourceSharingMode,
} from "@/types/relationship/resources";

import {
  relationshipRecordAdminRef,
  relationshipConnectionAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  parseStoredRelationshipRecord,
} from "../records/recordIntegrity";

import {
  parseStoredConnection,
} from "../connections/connectionIntegrity";

import type {
  ResourceAdapterRegistry,
} from "../resources/adapterRegistry";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

export async function assertShareableGrantContent(
  transaction: Transaction,
  resource: RelationshipResourceReference,
  mode: ResourceSharingMode,
  adapters: ResourceAdapterRegistry,
): Promise<void> {
  if (mode === "associated") {
    return;
  }

  await adapters.readSharedContent(
    transaction,
    resource,
  );
}

export async function loadSharingGrantContext(
  transaction: Transaction,
  actorUserId: string,
  relationshipId: string,
  resource: RelationshipResourceReference,
  mode: ResourceSharingMode,
  adapters: ResourceAdapterRegistry,
  now: string,
) {
  if (resource.ownerUserId !== actorUserId) {
    throw new RelationshipDomainError(
      "PERMISSION_DENIED",
    );
  }

  const relationshipSnapshot =
    await transaction.get(
      relationshipRecordAdminRef(
        actorUserId,
        relationshipId,
      ),
    );

  if (!relationshipSnapshot.exists) {
    throw new RelationshipDomainError(
      "NOT_FOUND",
    );
  }

  const relationship =
    parseStoredRelationshipRecord(
      relationshipSnapshot.data(),
      actorUserId,
      relationshipId,
    );

  if (relationship.status !== "active") {
    throw new RelationshipDomainError(
      "CONFLICT",
    );
  }

  adapters.registry.assertSupportedMode(
    resource,
    mode,
  );

  const connectionId =
    mode === "associated"
      ? null
      : relationship.connectionId;

  if (
    mode !== "associated" &&
    connectionId === null
  ) {
    throw new RelationshipDomainError(
      "CONNECTION_UNAVAILABLE",
    );
  }

  let connection = null;

  if (connectionId !== null) {
    const snapshot =
      await transaction.get(
        relationshipConnectionAdminRef(
          connectionId,
        ),
      );

    if (!snapshot.exists) {
      throw new RelationshipDomainError(
        "CONNECTION_UNAVAILABLE",
      );
    }

    connection = parseStoredConnection(
      snapshot.data(),
      connectionId,
    );

    if (
      connection.status !== "connected" ||
      !connection.participantUserIds.includes(
        actorUserId,
      )
    ) {
      throw new RelationshipDomainError(
        "CONNECTION_UNAVAILABLE",
      );
    }
  }

  const summary =
    await adapters.readOwnedSummary(
      transaction,
      resource,
    );

  if (summary === null) {
    throw new RelationshipDomainError(
      "NOT_FOUND",
    );
  }

  if (summary.archived) {
    throw new RelationshipDomainError(
      "CONFLICT",
    );
  }

  /*
   * Associated grants expose only the canonical summary. Shared and
   * collaborative grants expose projected content, so creation, update and
   * reshare must validate the complete shareable resource before changing
   * permissions. readSharedContent is deliberately read-only and performs
   * the module-specific nested integrity checks.
   */
  if (mode !== "associated") {
    await assertShareableGrantContent(
      transaction,
      resource,
      mode,
      adapters,
    );
  }

  return {
    actorUserId,
    relationship,
    connection,
    registry: adapters.registry,
    now,
  };
}
