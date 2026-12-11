import "server-only";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  prepareGrowthOrganizationRequestFor,
  verifyGrowthPreparedOrganizationRequestFor,
} from "@/features/growth/persistence/organizationRequests";

import {
  resolveGrowthOrganizationReceiptFor,
} from "@/features/growth/persistence/organizationReceiptResolution";

import {
  createGrowthOrganizationReceiptFor,
} from "@/features/growth/persistence/organizationReceipts";

import {
  assertNoGrowthOperationReceiptConflict,
} from "@/features/growth/persistence/operationReceipts";

import {
  growthUserIdSchema,
  growthEntityIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  isGrowthOrganizationCreateOperation,
} from "@/lib/validation/growth/organizationOperations";

import {
  assertCanonicalGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

import {
  growthAdminOperationReceiptDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  prepareGrowthFirestoreData,
} from "@/lib/firebase/growthSerialization";

import type {
  GrowthOrganizationOperation,
} from "@/types/growth/organizationOperations";

import type {
  GrowthOrganizationResultFor,
} from "@/lib/validation/growth/organizationRegistry";

import type {
  GrowthOrganizationExecutionContext,
  GrowthOrganizationTransactionInput,
  GrowthOrganizationTransactionDependencies,
} from "./transactionContracts";

import {
  verifyGrowthOrganizationResult,
} from "./resultIntegrity";

/* =========================================================
   Authenticated execution identity
========================================================= */

function validateExecutionUserId(
  value: unknown,
): string {
  const parsed = growthUserIdSchema.safeParse(value);

  if (!parsed.success) {
    throw new GrowthDomainError(
      "UNAUTHENTICATED",
      "A valid authenticated user is required.",
    );
  }

  return parsed.data;
}

/* =========================================================
   Stable creation identifier
========================================================= */

function allocateCreationIdentifier(
  operationType: GrowthOrganizationOperation,
  userId: string,
  dependencies: GrowthOrganizationTransactionDependencies,
): string | undefined {
  if (
    !isGrowthOrganizationCreateOperation(operationType)
  ) {
    return undefined;
  }

  const generatedId =
    dependencies.generateEntityId(
      userId,
      operationType,
    );

  const parsed =
    growthEntityIdSchema.safeParse(generatedId);

  if (!parsed.success) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The server generated an invalid organization entity identifier.",
    );
  }

  return parsed.data;
}

/* =========================================================
   Production organization transaction runner
========================================================= */

/**
 * Executes an organization mutation and its successful
 * operation receipt within one native Firestore transaction.
 *
 * The authenticated identity, prepared request, timestamp
 * and creation identifier are established before entering
 * the transaction callback.
 *
 * Automatic Firestore retries reuse these stable inputs.
 *
 * Existing receipts are resolved before invoking the
 * mutation handler.
 *
 * Mutation handlers must be trusted server-side code.
 * They must complete all reads before staging writes,
 * must not initiate nested transactions, and must not
 * perform external side effects.
 */
export async function runGrowthOrganizationTransaction<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,

  input: GrowthOrganizationTransactionInput<
    NoInfer<Operation>
  >,

  dependencies: GrowthOrganizationTransactionDependencies,
): Promise<
  Readonly<GrowthOrganizationResultFor<Operation>>
> {
  /* -------------------------------------------------------
     Establish authoritative execution inputs
  ------------------------------------------------------- */

  const userId =
    validateExecutionUserId(input.userId);

  const prepared =
    prepareGrowthOrganizationRequestFor(
      operationType,
      input.request,
    );

  const timestamp =
    dependencies.createTimestamp();

  assertCanonicalGrowthTimestamp(timestamp);

  const generatedEntityId =
    allocateCreationIdentifier(
      operationType,
      userId,
      dependencies,
    );

  const database = dependencies.database;

  const handler = input.handler;

  const receiptReference =
    growthAdminOperationReceiptDocument(
      database,
      userId,
      prepared.request.operationId,
    );

  /* -------------------------------------------------------
     Execute the atomic mutation
  ------------------------------------------------------- */

  return database.runTransaction(
    async (transaction) => {
      /*
       * Revalidate the server-owned prepared request
       * and obtain an independent validated request
       * for this transaction attempt.
       */
      const attemptPrepared =
        verifyGrowthPreparedOrganizationRequestFor(
          operationType,
          prepared,
        );

      /* ---------------------------------------------------
         Receipt-first resolution
      --------------------------------------------------- */

      const receiptSnapshot =
        await transaction.get(receiptReference);

      const storedReceipt =
        receiptSnapshot.exists
          ? receiptSnapshot.data()
          : undefined;

      if (
        receiptSnapshot.exists &&
        storedReceipt === undefined
      ) {
        throw new GrowthDomainError(
          "INTEGRITY_ERROR",
          "The existing organization receipt has no document data.",
        );
      }

      const resolution =
        resolveGrowthOrganizationReceiptFor(
          operationType,
          {
            userId,
            prepared: attemptPrepared,
            stored: storedReceipt,
          },
        );

      assertNoGrowthOperationReceiptConflict(
        resolution,
      );

      if (resolution.state === "replay") {
        return verifyGrowthOrganizationResult({
          operationType,
          request: attemptPrepared.request,
          result: resolution.result,
          mode: {
            kind: "replay",
          },
        });
      }

      /* ---------------------------------------------------
         Prepare isolated handler context
      --------------------------------------------------- */

      /*
       * The handler receives its own validated request
       * instance. It cannot modify the authoritative
       * request used for receipt construction.
       */
      const handlerPrepared =
        verifyGrowthPreparedOrganizationRequestFor(
          operationType,
          attemptPrepared,
        );

      const contextBase = {
        userId,
        operationType,
        request: handlerPrepared.request,
        timestamp,
        database,
        transaction,
      };

      /*
       * Runtime creation classification establishes
       * the conditional execution context.
       *
       * TypeScript cannot narrow a generic operation
       * parameter into the corresponding conditional
       * context type automatically.
       */
      const context = (
        generatedEntityId !== undefined
          ? {
              ...contextBase,
              generatedEntityId,
            }
          : contextBase
      ) as unknown as GrowthOrganizationExecutionContext<Operation>;

      /* ---------------------------------------------------
         Execute trusted domain logic
      --------------------------------------------------- */

      const handlerResult =
        await handler(context);

      /* ---------------------------------------------------
         Verify request-to-result integrity
      --------------------------------------------------- */

      const result =
        verifyGrowthOrganizationResult({
          operationType,
          request: attemptPrepared.request,
          result: handlerResult,
          mode: {
            kind: "execution",
            ...(generatedEntityId !== undefined
              ? { generatedEntityId }
              : {}),
          },
        });

      /* ---------------------------------------------------
         Construct and stage the successful receipt
      --------------------------------------------------- */

      const receipt =
        createGrowthOrganizationReceiptFor(
          operationType,
          {
            userId,
            prepared: attemptPrepared,
            result,
            completedAt: timestamp,
          },
        );

      transaction.create(
        receiptReference,
        prepareGrowthFirestoreData(receipt),
      );

      /*
       * Firestore commits all staged writes together.
       * Any failure aborts the entire transaction.
       */
      return result;
    },
  );
}
