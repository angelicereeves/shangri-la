import "server-only";

import { isDeepStrictEqual } from "node:util";

import type {
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

import type {
  GrowthOperationType,
} from "@/types/growth/operations";

import type {
  CollaborativeMutationContext,
} from "@/types/relationship/collaboration";

import {
  collaborativeMutationContextSchema,
} from "@/lib/validation/relationship/collaboration";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthMutationTarget,
} from "@/features/growth/shared/mutationTarget";

import {
  assertCanonicalGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

import {
  growthAdminOperationReceiptDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  findGrowthMutationResultSchema,
} from "@/lib/validation/growth/mutationResultRegistry";

import {
  createGrowthCollaborativeMutationIdentity,
} from "./growthMutationIdentity";

import {
  assertGrowthCollaborativeReceiptAvailable,
} from "./growthReceiptAvailability";

import {
  buildGrowthCollaborativeOperationReceipt,
} from "./growthReceiptConstruction";

import {
  copyCollaborativeGrowthDocument,
} from "./growthCanonicalCopy";

/* =========================================================
   Prepared receipt contracts
========================================================= */

export interface GrowthReceiptPreparationOptions {
  readonly database: Firestore;
  readonly transaction: Transaction;
  readonly context: CollaborativeMutationContext;
  readonly operationType: GrowthOperationType;
  readonly payload: unknown;
  readonly result: unknown;
}

export interface PreparedGrowthOperationReceipt {
  persist(transaction: Transaction): void;
}

/* =========================================================
   Integrity validation
========================================================= */

function receiptIntegrityFailure(): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    "Invalid prepared collaborative Growth receipt.",
  );
}

/* =========================================================
   Receipt preparation
========================================================= */

/**
 * Prepares a create-only Growth operation receipt.
 *
 * All reads and validation occur during preparation.
 * Persistence is bound to the original transaction.
 *
 * The enclosing adapter remains responsible for validating
 * the authorized resource and operation-specific target.
 */
export async function prepareGrowthOperationReceipt(
  options: GrowthReceiptPreparationOptions,
): Promise<PreparedGrowthOperationReceipt> {
  const {
    database,
    transaction,
    operationType,
  } = options;

  const parsedContext =
    collaborativeMutationContextSchema.safeParse(
      options.context,
    );

  if (!parsedContext.success) {
    receiptIntegrityFailure();
  }

  const context = parsedContext.data;

  if (context.resource.module !== "growth") {
    receiptIntegrityFailure();
  }

  assertCanonicalGrowthTimestamp(
    context.occurredAt,
  );

  const identityInput = {
    actorUserId: context.actorUserId,
    ownerUserId: context.ownerUserId,
    mutationId: context.mutationId,
  };

  const identity =
    createGrowthCollaborativeMutationIdentity(
      identityInput,
    );

  const payload =
    copyCollaborativeGrowthDocument(
      options.payload,
    );

  const result =
    copyCollaborativeGrowthDocument(
      options.result,
    );

  const resultSchema =
    findGrowthMutationResultSchema(
      operationType,
    );

  if (!resultSchema) {
    receiptIntegrityFailure();
  }

  const validatedResult =
    resultSchema.safeParse(result);

  if (
    !validatedResult.success ||
    !isDeepStrictEqual(
      result,
      validatedResult.data,
    )
  ) {
    receiptIntegrityFailure();
  }

  assertGrowthMutationTarget(
    operationType,
    payload,
    validatedResult.data,
  );

  const receipt =
    buildGrowthCollaborativeOperationReceipt({
      ...identityInput,
      operationType,
      payload,
      result: validatedResult.data,
      completedAt: context.occurredAt,
    });

  if (
    receipt.id !== identity.operationId ||
    receipt.userId !== context.ownerUserId ||
    receipt.operationType !== operationType ||
    receipt.completedAt !== context.occurredAt
  ) {
    receiptIntegrityFailure();
  }

  const receiptData =
    copyCollaborativeGrowthDocument(receipt);

  const reference =
    growthAdminOperationReceiptDocument(
      database,
      context.ownerUserId,
      identity.operationId,
    );

  await assertGrowthCollaborativeReceiptAvailable({
    database,
    transaction,
    identity: identityInput,
  });

  let persisted = false;

  return Object.freeze({
    persist(targetTransaction: Transaction): void {
      if (
        persisted ||
        targetTransaction !== transaction
      ) {
        receiptIntegrityFailure();
      }

      persisted = true;

      targetTransaction.create(
        reference,
        copyCollaborativeGrowthDocument(
          receiptData,
        ),
      );
    },
  });
}
