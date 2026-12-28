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

import {
  bulkSharingSelectionSchema,
} from "@/lib/validation/relationship/sharing";

import type {
  BulkSharingResult,
  RelationshipSharingGrant,
} from "@/types/relationship/sharing";

import type {
  ResourceAdapterRegistry,
} from "../resources/adapterRegistry";

import {
  resolveRelationshipAccount,
} from "../identity/accountResolution";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  buildSharingGrant,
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

export async function createBulkSharingGrants(
  actorUserId: string,
  input: unknown,
  adapters: ResourceAdapterRegistry,
): Promise<BulkSharingResult> {
  const request =
    bulkSharingSelectionSchema.parse(input);

  await resolveRelationshipAccount(
    actorUserId,
  );

  return runTransactionWithOptionalNotifications(
    async (transaction, queueNotification) => {
      const now = new Date().toISOString();

      const grants:
        RelationshipSharingGrant[] = [];

      const pendingWrites: {
        reference: ReturnType<
          typeof relationshipSharingGrantAdminRef
        >;
        grant: RelationshipSharingGrant;
      }[] = [];

      const identifiers = new Set<string>();

      let unchangedCount = 0;

      /*
       * Complete every read and validation
       * before scheduling Firestore writes.
       */
      for (const selection of request.selections) {
        const context =
          await loadSharingGrantContext(
            transaction,
            actorUserId,
            selection.relationshipId,
            selection.resource,
            selection.mode,
            adapters,
            now,
          );

        const id = createSharingGrantId(
          selection.resource,
          selection.relationshipId,
          context.connection?.id ?? null,
        );

        if (identifiers.has(id)) {
          throw new RelationshipDomainError(
            "VALIDATION_FAILED",
          );
        }

        identifiers.add(id);

        const reference =
          relationshipSharingGrantAdminRef(id);

        const snapshot =
          await transaction.get(reference);

        const candidate =
          buildSharingGrant(
            id,
            selection,
            context,
          );

        if (!snapshot.exists) {
          pendingWrites.push({
            reference,
            grant: candidate,
          });

          grants.push(candidate);

          continue;
        }

        const current =
          parseStoredSharingGrant(
            snapshot.data(),
            id,
          );

        if (
          current.ownerUserId !== actorUserId
        ) {
          throw new RelationshipDomainError(
            "INTEGRITY_ERROR",
          );
        }

        if (
          current.status !== "active" ||
          current.mode !== candidate.mode ||
          current.recipientUserId !==
            candidate.recipientUserId ||
          JSON.stringify(current.capabilities) !==
            JSON.stringify(candidate.capabilities)
        ) {
          throw new RelationshipDomainError(
            "CONFLICT",
          );
        }

        grants.push(current);
        unchangedCount++;
      }

      for (const pending of pendingWrites) {
        buildSharingGrantNotificationEvents(
          null,
          pending.grant,
        ).forEach(queueNotification);
      }

      /*
       * All reads and validation are complete.
       */
      for (const pending of pendingWrites) {
        transaction.create(
          pending.reference,
          pending.grant,
        );
      }

      return {
        grants,
        createdCount: pendingWrites.length,
        unchangedCount,
      };
    },
  );
}
