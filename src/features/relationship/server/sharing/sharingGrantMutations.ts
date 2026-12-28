import "server-only";

import {
  buildSharingGrantNotificationEvents,
} from "@/features/notifications/server/sharingNotificationEvents";

import {
  runTransactionWithOptionalNotifications,
} from "@/features/notifications/server/optionalNotificationTransaction";

import {
  relationshipSharingGrantAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import type {
  RelationshipSharingGrant,
} from "@/types/relationship/sharing";

import {
  sharingGrantSelectionSchema,
  relationshipSharingGrantSchema,
  updateSharingGrantSchema,
  revokeSharingGrantSchema,
  reshareGrantSchema,
} from "@/lib/validation/relationship/sharing";

import {
  resolveRelationshipAccount,
} from "../identity/accountResolution";

import {
  assertRelationshipRevocationAccount,
} from "../identity/revocationIdentity";

import type {
  ResourceAdapterRegistry,
} from "../resources/adapterRegistry";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  buildSharingGrant,
  updateSharingGrant,
  revokeSharingGrant,
} from "../../shared/sharing/sharingPolicy";

import {
  createSharingGrantId,
} from "./sharingGrantIdentity";

import {
  parseStoredSharingGrant,
} from "./sharingGrantIntegrity";

import {
  loadSharingGrantContext,
} from "./sharingGrantContext";

function assertOwner(
  grant: RelationshipSharingGrant,
  actorUserId: string,
): void {
  if (grant.ownerUserId !== actorUserId) {
    throw new RelationshipDomainError(
      "NOT_FOUND",
    );
  }
}

function transitionTimestamp(
  current: RelationshipSharingGrant,
): string {
  return new Date(
    Math.max(
      Date.now(),
      Date.parse(current.updatedAt),
    ),
  ).toISOString();
}

export async function createOwnedSharingGrant(
  actorUserId: string,
  input: unknown,
  adapters: ResourceAdapterRegistry,
): Promise<RelationshipSharingGrant> {
  const request =
    sharingGrantSelectionSchema.parse(input);

  await resolveRelationshipAccount(
    actorUserId,
  );

  return runTransactionWithOptionalNotifications(
    async (transaction, queueNotification) => {
      const context =
        await loadSharingGrantContext(
          transaction,
          actorUserId,
          request.relationshipId,
          request.resource,
          request.mode,
          adapters,
          new Date().toISOString(),
        );

      const id = createSharingGrantId(
        request.resource,
        request.relationshipId,
        context.connection?.id ?? null,
      );

      const reference =
        relationshipSharingGrantAdminRef(id);

      const snapshot =
        await transaction.get(reference);

      const candidate =
        buildSharingGrant(
          id,
          request,
          context,
        );

      if (!snapshot.exists) {
        const notifications =
          buildSharingGrantNotificationEvents(
          null,
            candidate,
          );

        transaction.create(
          reference,
          candidate,
        );

        notifications.forEach(queueNotification);

        return candidate;
      }

      const current =
        parseStoredSharingGrant(
          snapshot.data(),
          id,
        );

      assertOwner(current, actorUserId);

      if (current.status === "revoked") {
        throw new RelationshipDomainError(
          "CONFLICT",
        );
      }

      if (
        current.mode === candidate.mode &&
        current.connectionId === candidate.connectionId &&
        current.recipientUserId === candidate.recipientUserId &&
        JSON.stringify(current.capabilities) ===
          JSON.stringify(candidate.capabilities)
      ) {
        return current;
      }

      throw new RelationshipDomainError(
        "CONFLICT",
      );
    },
  );
}

export async function updateOwnedSharingGrant(
  actorUserId: string,
  input: unknown,
  adapters: ResourceAdapterRegistry,
): Promise<RelationshipSharingGrant> {
  const request =
    updateSharingGrantSchema.parse(input);

  await resolveRelationshipAccount(
    actorUserId,
  );

  const reference =
    relationshipSharingGrantAdminRef(
      request.grantId,
    );

  return runTransactionWithOptionalNotifications(
    async (transaction, queueNotification) => {
      const snapshot =
        await transaction.get(reference);

      if (!snapshot.exists) {
        throw new RelationshipDomainError(
          "NOT_FOUND",
        );
      }

      const current =
        parseStoredSharingGrant(
          snapshot.data(),
          request.grantId,
        );

      assertOwner(current, actorUserId);

      if (
        current.status !== "active" ||
        current.revision !==
          request.expectedRevision
      ) {
        throw new RelationshipDomainError(
          "CONFLICT",
        );
      }

      if (
        (current.mode === "associated") !==
        (request.mode === "associated")
      ) {
        throw new RelationshipDomainError(
          "CONFLICT",
        );
      }

      const context =
        await loadSharingGrantContext(
          transaction,
          actorUserId,
          current.relationshipId,
          current.resource,
          request.mode,
          adapters,
          transitionTimestamp(current),
        );

      const candidate =
        updateSharingGrant(
          current,
          request,
          context,
        );

      if (candidate === current) {
        return current;
      }

      const validated =
        parseStoredSharingGrant(
          candidate,
          current.id,
        );

      const notifications =
        buildSharingGrantNotificationEvents(
          current,
          validated,
        );

      transaction.set(
        reference,
        validated,
      );

      notifications.forEach(queueNotification);

      return validated;
    },
  );
}

export async function revokeOwnedSharingGrant(
  actorUserId: string,
  input: unknown,
): Promise<RelationshipSharingGrant> {
  const request =
    revokeSharingGrantSchema.parse(input);

  await assertRelationshipRevocationAccount(
    actorUserId,
  );

  const reference =
    relationshipSharingGrantAdminRef(
      request.grantId,
    );

  return runTransactionWithOptionalNotifications(
    async (transaction, queueNotification) => {
      const snapshot =
        await transaction.get(reference);

      if (!snapshot.exists) {
        throw new RelationshipDomainError(
          "NOT_FOUND",
        );
      }

      const current =
        parseStoredSharingGrant(
          snapshot.data(),
          request.grantId,
        );

      assertOwner(current, actorUserId);

      const candidate =
        revokeSharingGrant(
          current,
          actorUserId,
          request.expectedRevision,
          transitionTimestamp(current),
        );

      if (candidate === current) {
        return current;
      }

      const validated =
        relationshipSharingGrantSchema.parse(
          candidate,
        );

      const notifications =
        buildSharingGrantNotificationEvents(
          current,
          validated,
        );

      transaction.set(
        reference,
        validated,
      );

      notifications.forEach(queueNotification);

      return validated;
    },
  );
}

export async function reshareOwnedGrant(
  actorUserId: string,
  input: unknown,
  adapters: ResourceAdapterRegistry,
): Promise<RelationshipSharingGrant> {
  const request =
    reshareGrantSchema.parse(input);

  await resolveRelationshipAccount(
    actorUserId,
  );

  const reference =
    relationshipSharingGrantAdminRef(
      request.grantId,
    );

  return runTransactionWithOptionalNotifications(
    async (transaction, queueNotification) => {
      const snapshot =
        await transaction.get(reference);

      if (!snapshot.exists) {
        throw new RelationshipDomainError(
          "NOT_FOUND",
        );
      }

      const current =
        parseStoredSharingGrant(
          snapshot.data(),
          request.grantId,
        );

      assertOwner(current, actorUserId);

      if (
        current.status !== "revoked" ||
        current.revision !==
          request.expectedRevision
      ) {
        throw new RelationshipDomainError(
          "CONFLICT",
        );
      }

      if (
        (current.mode === "associated") !==
        (request.mode === "associated")
      ) {
        throw new RelationshipDomainError(
          "CONFLICT",
        );
      }

      const context =
        await loadSharingGrantContext(
          transaction,
          actorUserId,
          current.relationshipId,
          current.resource,
          request.mode,
          adapters,
          transitionTimestamp(current),
        );

      const candidate =
        buildSharingGrant(
          current.id,
          {
            relationshipId:
              current.relationshipId,

            resource: current.resource,

            mode: request.mode,

            capabilities:
              request.capabilities,
          },
          context,
        );

      if (
        candidate.connectionId !==
          current.connectionId ||
        candidate.recipientUserId !==
          current.recipientUserId
      ) {
        throw new RelationshipDomainError(
          "CONFLICT",
        );
      }

      const validated =
        parseStoredSharingGrant(
          {
            ...candidate,
            revision: current.revision + 1,
            createdAt: current.createdAt,
          },
          current.id,
        );

      const notifications =
        buildSharingGrantNotificationEvents(
          current,
          validated,
        );

      transaction.set(
        reference,
        validated,
      );

      notifications.forEach(queueNotification);

      return validated;
    },
  );
}
