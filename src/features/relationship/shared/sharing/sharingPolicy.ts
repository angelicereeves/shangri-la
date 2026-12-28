import type {
  RelationshipSharingGrant,
} from "@/types/relationship/sharing";

import type {
  RelationshipRecord,
  RelationshipConnection,
} from "@/types/relationship/connections";

import {
  sharingGrantSelectionSchema,
  relationshipSharingGrantSchema,
  updateSharingGrantSchema,
} from "@/lib/validation/relationship/sharing";

import type {
  ResourceRegistry,
} from "../resources/resourceRegistry";

import {
  RelationshipDomainError,
} from "../relationshipError";

import {
  assertRelationshipOwner,
  assertActiveConnection,
  getOtherConnectionParticipant,
} from "../connectionPolicy";

interface GrantContext {
  readonly actorUserId: string;

  readonly relationship:
    RelationshipRecord;

  readonly connection:
    RelationshipConnection | null;

  readonly registry:
    ResourceRegistry;

  readonly now: string;
}

export function assertSharingRelationship(
  context: GrantContext,
): void {
  assertRelationshipOwner(
    context.relationship,
    context.actorUserId,
  );

  if (
    context.relationship.status !== "active"
  ) {
    throw new RelationshipDomainError(
      "CONFLICT",
    );
  }
}

export function buildSharingGrant(
  id: string,
  input: unknown,
  context: GrantContext,
): RelationshipSharingGrant {
  const selection =
    sharingGrantSelectionSchema.parse(input);

  assertSharingRelationship(context);

  if (
    selection.relationshipId !==
      context.relationship.id ||
    selection.resource.ownerUserId !==
      context.actorUserId
  ) {
    throw new RelationshipDomainError(
      "PERMISSION_DENIED",
    );
  }

  context.registry.assertSupportedMode(
    selection.resource,
    selection.mode,
  );

  if (selection.mode === "collaborative") {
    context.registry.assertSupportedCapabilities(
      selection.resource,
      selection.capabilities,
    );
  }

  let connectionId: string | null = null;
  let recipientUserId: string | null = null;

  if (selection.mode !== "associated") {
    const connection = context.connection;

    if (
      connection === null ||
      context.relationship.connectionId !==
        connection.id
    ) {
      throw new RelationshipDomainError(
        "CONNECTION_UNAVAILABLE",
      );
    }

    assertActiveConnection(
      connection,
      context.actorUserId,
    );

    connectionId = connection.id;

    recipientUserId =
      getOtherConnectionParticipant(
        connection,
        context.actorUserId,
      );
  }

  return relationshipSharingGrantSchema.parse({
    id,

    ownerUserId: context.actorUserId,

    relationshipId:
      context.relationship.id,

    connectionId,
    recipientUserId,

    resource: selection.resource,

    mode: selection.mode,

    capabilities:
      [...selection.capabilities].sort(),

    status: "active",

    revision: 1,

    createdAt: context.now,
    updatedAt: context.now,

    revokedAt: null,
    revokedByUserId: null,
  });
}

function assertGrantOwner(
  grant: RelationshipSharingGrant,
  actorUserId: string,
): void {
  if (grant.ownerUserId !== actorUserId) {
    throw new RelationshipDomainError(
      "PERMISSION_DENIED",
    );
  }
}

function assertExpectedRevision(
  grant: RelationshipSharingGrant,
  expectedRevision: number,
): void {
  if (grant.revision !== expectedRevision) {
    throw new RelationshipDomainError(
      "CONFLICT",
    );
  }
}

function assertChronology(
  grant: RelationshipSharingGrant,
  now: string,
): void {
  if (
    !Number.isFinite(Date.parse(now)) ||
    Date.parse(now) <
      Date.parse(grant.updatedAt)
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }
}

export function updateSharingGrant(
  current: RelationshipSharingGrant,
  input: unknown,
  context: GrantContext,
): RelationshipSharingGrant {
  const request =
    updateSharingGrantSchema.parse(input);

  assertGrantOwner(
    current,
    context.actorUserId,
  );

  assertExpectedRevision(
    current,
    request.expectedRevision,
  );

  assertChronology(current, context.now);

  if (
    request.grantId !== current.id ||
    current.status !== "active"
  ) {
    throw new RelationshipDomainError(
      "CONFLICT",
    );
  }

  const candidate = buildSharingGrant(
    current.id,
    {
      relationshipId:
        current.relationshipId,

      resource: current.resource,

      mode: request.mode,

      capabilities: request.capabilities,
    },
    context,
  );

  /*
   * A grant tied to a previous connection
   * cannot be transferred to a new connection.
   */
  if (
    current.connectionId !== null &&
    candidate.connectionId !== null &&
    current.connectionId !==
      candidate.connectionId
  ) {
    throw new RelationshipDomainError(
      "CONFLICT",
    );
  }

  if (
    current.mode === candidate.mode &&
    current.connectionId ===
      candidate.connectionId &&
    current.recipientUserId ===
      candidate.recipientUserId &&
    JSON.stringify(current.capabilities) ===
      JSON.stringify(candidate.capabilities)
  ) {
    return current;
  }

  return relationshipSharingGrantSchema.parse({
    ...candidate,

    revision: current.revision + 1,

    createdAt: current.createdAt,
    updatedAt: context.now,
  });
}

export function revokeSharingGrant(
  current: RelationshipSharingGrant,
  actorUserId: string,
  expectedRevision: number,
  now: string,
): RelationshipSharingGrant {
  assertGrantOwner(current, actorUserId);

  if (current.status === "revoked") {
    return current;
  }

  assertExpectedRevision(
    current,
    expectedRevision,
  );

  assertChronology(current, now);

  return relationshipSharingGrantSchema.parse({
    ...current,

    status: "revoked",

    revision: current.revision + 1,

    updatedAt: now,

    revokedAt: now,
    revokedByUserId: actorUserId,
  });
}
