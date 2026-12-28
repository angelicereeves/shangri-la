import type {
  RelationshipSharingGrant,
  ResolvedResourcePermissions,
} from "@/types/relationship/sharing";

import type {
  RelationshipResourceReference,
} from "@/types/relationship/resources";

import type {
  RelationshipConnection,
} from "@/types/relationship/connections";

import {
  relationshipSharingGrantSchema,
} from "@/lib/validation/relationship/sharing";

import {
  relationshipConnectionSchema,
} from "@/lib/validation/relationship/connections";

import type {
  ResourceRegistry,
} from "../resources/resourceRegistry";

import {
  RelationshipDomainError,
} from "../relationshipError";

const denied: ResolvedResourcePermissions =
  Object.freeze({
    canView: false,
    canCollaborate: false,
    canManageSharing: false,
    capabilities: Object.freeze([]),
  });

interface PermissionContext {
  readonly actorUserId: string;

  readonly resource:
    RelationshipResourceReference;

  readonly grant:
    RelationshipSharingGrant | null;

  readonly connection:
    RelationshipConnection | null;

  readonly registry:
    ResourceRegistry;
}

export function resolveResourcePermissions(
  context: PermissionContext,
): ResolvedResourcePermissions {
  const {
    actorUserId,
    resource,
    registry,
  } = context;

  if (actorUserId === resource.ownerUserId) {
    return {
      canView: true,
      canCollaborate: false,
      canManageSharing: true,
      capabilities: [],
    };
  }

  if (
    context.grant === null ||
    context.connection === null
  ) {
    return denied;
  }

  const parsedGrant =
    relationshipSharingGrantSchema.safeParse(
      context.grant,
    );

  const parsedConnection =
    relationshipConnectionSchema.safeParse(
      context.connection,
    );

  if (
    !parsedGrant.success ||
    !parsedConnection.success
  ) {
    return denied;
  }

  const grant = parsedGrant.data;
  const connection = parsedConnection.data;

  if (
    grant.status !== "active" ||
    grant.mode === "associated" ||
    grant.recipientUserId !== actorUserId ||
    grant.ownerUserId !== resource.ownerUserId ||
    grant.resource.module !== resource.module ||
    grant.resource.resourceType !==
      resource.resourceType ||
    grant.resource.resourceId !==
      resource.resourceId ||
    grant.connectionId !== connection.id ||
    connection.status !== "connected" ||
    !connection.participantUserIds.includes(
      actorUserId,
    ) ||
    !connection.participantUserIds.includes(
      resource.ownerUserId,
    )
  ) {
    return denied;
  }

  try {
    registry.assertSupportedMode(
      resource,
      grant.mode,
    );

    if (grant.mode === "collaborative") {
      registry.assertSupportedCapabilities(
        resource,
        grant.capabilities,
      );
    }
  } catch {
    return denied;
  }

  return {
    canView: true,

    canCollaborate:
      grant.mode === "collaborative",

    canManageSharing: false,

    capabilities:
      grant.mode === "collaborative"
        ? [...grant.capabilities]
        : [],
  };
}

export function assertResourceViewPermission(
  permissions: ResolvedResourcePermissions,
): void {
  if (!permissions.canView) {
    throw new RelationshipDomainError(
      "PERMISSION_DENIED",
    );
  }
}

export function assertResourceCapability(
  permissions: ResolvedResourcePermissions,
  capability: string,
): void {
  if (
    !permissions.canView ||
    !permissions.canCollaborate ||
    !permissions.capabilities.includes(
      capability,
    )
  ) {
    throw new RelationshipDomainError(
      "PERMISSION_DENIED",
    );
  }
}
