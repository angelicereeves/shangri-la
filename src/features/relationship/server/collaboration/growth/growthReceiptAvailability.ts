import "server-only";

import type {
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthAdminOperationReceiptDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  createGrowthCollaborativeMutationIdentity,
  type GrowthCollaborativeMutationIdentityInput,
} from "./growthMutationIdentity";

export interface GrowthCollaborativeReceiptAvailabilityOptions {
  readonly database: Firestore;
  readonly transaction: Pick<Transaction, "get">;
  readonly identity: GrowthCollaborativeMutationIdentityInput;
}

/**
 * Checks whether a collaborative Growth operation identifier
 * is available inside the enclosing Relationship transaction.
 *
 * Relationship receipts are the authoritative replay mechanism.
 * An existing Growth receipt must never authorize replay here.
 *
 * This function performs no writes and starts no transactions.
 */
export async function assertGrowthCollaborativeReceiptAvailable(
  options: GrowthCollaborativeReceiptAvailabilityOptions,
): Promise<void> {
  const {
    database,
    transaction,
    identity: identityInput,
  } = options;

  const identity =
    createGrowthCollaborativeMutationIdentity(
      identityInput,
    );

  const reference =
    growthAdminOperationReceiptDocument(
      database,
      identityInput.ownerUserId,
      identity.operationId,
    );

  const snapshot = await transaction.get(reference);

  if (snapshot.exists) {
    throw new GrowthDomainError(
      "OPERATION_ID_CONFLICT",
      "Collaborative Growth operation identity is unavailable.",
    );
  }
}
