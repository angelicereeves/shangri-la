import type {
  RelationshipSharingGrant,
} from "@/types/relationship/sharing";

import {
  RelationshipDomainError,
} from "@/features/relationship/shared/relationshipError";

export type SharingNotificationEvent =
  | "relationship.resource.shared"
  | "relationship.resource.collaborationGranted"
  | "relationship.resource.permissionRevoked";

function hasExternalAccess(
  grant: RelationshipSharingGrant | null,
): boolean {
  return (
    grant !== null &&
    grant.status === "active" &&
    grant.mode !== "associated" &&
    grant.recipientUserId !== null &&
    grant.connectionId !== null
  );
}

function getCollaborativeCapabilities(
  grant: RelationshipSharingGrant | null,
): readonly string[] {
  if (
    grant === null ||
    !hasExternalAccess(grant) ||
    grant.mode !== "collaborative"
  ) {
    return [];
  }

  return grant.capabilities;
}

export function resolveSharingNotificationEvents(
  previous: RelationshipSharingGrant | null,
  current: RelationshipSharingGrant,
): readonly SharingNotificationEvent[] {
  if (previous !== null) {
    if (
      previous.id !== current.id ||
      previous.ownerUserId !== current.ownerUserId ||
      previous.relationshipId !== current.relationshipId ||
      previous.connectionId !== current.connectionId ||
      previous.recipientUserId !== current.recipientUserId ||
      previous.resource.ownerUserId !== current.resource.ownerUserId ||
      previous.resource.module !== current.resource.module ||
      previous.resource.resourceType !== current.resource.resourceType ||
      previous.resource.resourceId !== current.resource.resourceId
    ) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
        "Sharing notification context mismatch.",
      );
    }

    if (current.revision < previous.revision) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
        "Invalid sharing revision transition.",
      );
    }

    if (current.revision === previous.revision) {
      if (
        current.status !== previous.status ||
        current.mode !== previous.mode ||
        JSON.stringify(current.capabilities) !==
          JSON.stringify(previous.capabilities)
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
          "Sharing permissions changed without a revision.",
        );
      }

      return [];
    }

    if (current.revision !== previous.revision + 1) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
        "Unexpected sharing revision transition.",
      );
    }
  }

  const hadAccess =
    hasExternalAccess(previous);

  const hasAccess =
    hasExternalAccess(current);

  const previousCapabilities =
    getCollaborativeCapabilities(previous);

  const currentCapabilities =
    getCollaborativeCapabilities(current);

  const events: SharingNotificationEvent[] = [];

  if (!hadAccess && hasAccess) {
    events.push(
      "relationship.resource.shared",
    );
  }

  const addedCapabilities =
    currentCapabilities.some(
      (capability) =>
        !previousCapabilities.includes(capability),
    );

  const removedCapabilities =
    previousCapabilities.some(
      (capability) =>
        !currentCapabilities.includes(capability),
    );

  if (addedCapabilities) {
    events.push(
      "relationship.resource.collaborationGranted",
    );
  }

  if (
    (hadAccess && !hasAccess) ||
    removedCapabilities
  ) {
    events.push(
      "relationship.resource.permissionRevoked",
    );
  }

  return events;
}
