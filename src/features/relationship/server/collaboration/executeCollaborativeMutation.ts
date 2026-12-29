import "server-only";

import {
  buildCollaborativeActivity,
} from "./collaborativeActivityPolicy";

import {
  persistCollaborativeActivity,
} from "./collaborativeActivityPersistence";


import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import type {
  CollaborativeMutationContext,
  CollaborativeMutationResult,
} from "@/types/relationship/collaboration";

import {
  collaborativeMutationRequestSchema,
  collaborativeMutationContextSchema,
  collaborativeMutationResultSchema,
} from "@/lib/validation/relationship/collaboration";

import {
  resolveRelationshipAccount,
} from "../identity/accountResolution";

import {
  authorizeSharedResource,
} from "../access/authorizeSharedResource";

import type {
  ResourceAdapterRegistry,
} from "../resources/adapterRegistry";

import type {
  CollaborativeOperationRegistry,
} from "./collaborativeOperationRegistry";

import {
  createCollaborativeRequestFingerprint,
} from "./mutationIdentity";

import {
  readCollaborativeMutationReceipt,
  persistCollaborativeMutationReceipt,
} from "./mutationReceiptPersistence";

import {
  buildCollaborativeMutationReceipt,
  resolveCollaborativeMutationReplay,
} from "./mutationReceiptPolicy";

import {
  prepareCollaborativeMutation,
} from "./prepareCollaborativeMutation";

import {
  buildCollaborativeOwnerNotification,
  persistCollaborativeOwnerNotification,
} from "../notifications/collaborativeOwnerNotification";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

export interface CollaborativeMutationDependencies {
  readonly resources: ResourceAdapterRegistry;
  readonly operations: CollaborativeOperationRegistry;
}

export async function executeCollaborativeMutation(
  actorUserId: string,
  input: unknown,
  dependencies: CollaborativeMutationDependencies,
): Promise<CollaborativeMutationResult> {
  const request =
    collaborativeMutationRequestSchema.parse(
      input,
    );

  await resolveRelationshipAccount(
    actorUserId,
  );

  const fingerprint =
    createCollaborativeRequestFingerprint(
      request,
    );

  const database =
    getFirebaseAdminFirestore();

  return database.runTransaction(
    async (transaction) => {
      /*
       * Receipts are actor-scoped and contain
       * only the result of an already completed
       * request, never current resource content.
       */
      const existingReceipt =
        await readCollaborativeMutationReceipt(
          transaction,
          actorUserId,
          request.mutationId,
        );

      if (existingReceipt !== null) {
        return resolveCollaborativeMutationReplay(
          existingReceipt,
          actorUserId,
          request.mutationId,
          fingerprint,
        );
      }

      /*
       * The operation registry determines the
       * required capability. The caller cannot
       * override this mapping.
       */
      const operation =
        dependencies.operations.resolveOperation(
          request.resource,
          request.operation,
        );

      const access =
        await authorizeSharedResource(
          transaction,
          actorUserId,
          {
            grantId: request.grantId,

            expectedResource:
              request.resource,

            requiredCapability:
              operation.definition.requiredCapability,
          },
          dependencies.resources,
        );

      if (
        access.grantRevision !==
          request.expectedGrantRevision
      ) {
        throw new RelationshipDomainError(
          "CONFLICT",
          "Sharing permissions have changed.",
        );
      }

      if (
        !access.permissions.canCollaborate ||
        access.resource.ownerUserId ===
          actorUserId
      ) {
        throw new RelationshipDomainError(
          "PERMISSION_DENIED",
        );
      }

      /*
       * Resource existence and lifecycle state
       * must be verified before preparation.
       */
      const summary =
        await dependencies.resources.readOwnedSummary(
          transaction,
          access.resource,
        );

      if (
        summary === null ||
        summary.archived
      ) {
        throw new RelationshipDomainError(
          "NOT_FOUND",
        );
      }

      const context: CollaborativeMutationContext =
        collaborativeMutationContextSchema.parse({
          mutationId: request.mutationId,
          actorUserId,

          ownerUserId:
            access.resource.ownerUserId,

          connectionId:
            access.connectionId,

          grantId:
            access.grantId,

          grantRevision:
            access.grantRevision,

          resource:
            access.resource,

          operation:
            request.operation,

          capability:
            operation.definition.requiredCapability,

          occurredAt:
            new Date().toISOString(),
        });

      /*
       * Preparation must perform all required
       * reads before any transaction writes.
       */
      const prepared =
        await prepareCollaborativeMutation(
          transaction,
          context,
          request.payload,
          dependencies.operations,
        );

      const outcome = prepared.outcome;

      const notification =
        outcome.changed &&
        outcome.change !== null
          ? buildCollaborativeOwnerNotification(
              context,
              outcome.change,
            )
          : null;

      const activity =
        outcome.changed &&
        outcome.change !== null
          ? buildCollaborativeActivity(
              context,
              outcome.change,
            )
          : null;

      const result: CollaborativeMutationResult =
        collaborativeMutationResultSchema.parse({
          mutationId: context.mutationId,
          resource: context.resource,
          operation: context.operation,

          changed:
            outcome.changed,

          completedAt:
            context.occurredAt,

          notificationId:
            notification?.id ?? null,
        });

      const receipt =
        buildCollaborativeMutationReceipt(
          context,
          fingerprint,
          result,
        );

      /*
       * All reads are complete.
       *
       * Resource changes, notifications and
       * receipts now enter the same transaction.
       */
      if (outcome.changed) {
        if (
          notification === null ||
          activity === null
        ) {
          throw new RelationshipDomainError(
            "INTEGRITY_ERROR",
            "Collaborative change requires activity and owner notification.",
          );
        }

        prepared.apply(transaction);

        persistCollaborativeActivity(
          transaction,
          activity,
        );


        persistCollaborativeOwnerNotification(
          transaction,
          notification,
        );
      }

      /*
       * Module-specific operation receipts are required
       * for successful no-op outcomes as well as changes.
       *
       * Receipt persistence must perform writes only.
       * Any failure aborts the enclosing transaction.
       */
      prepared.persistReceipt?.(transaction);

      persistCollaborativeMutationReceipt(
        transaction,
        receipt,
      );

      return result;
    },
  );
}
