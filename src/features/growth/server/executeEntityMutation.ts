import "server-only";

import type { z } from "zod";

import type {
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

import { assertGrowthMutationTarget } from "@/features/growth/shared/mutationTarget";
import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  growthAdminOperationReceiptDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  currentGrowthTimestamp,
  assertCanonicalGrowthTimestamp,
} from "@/lib/firebase/growthTimestamps";

import {
  growthUserIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  growthEntityMutationResultSchema,
} from "@/lib/validation/growth/operations";

import type {
  GrowthOperationType,
} from "@/types/growth/operations";

import {
  findGrowthMutationResultSchema,
} from "@/lib/validation/growth/mutationResultRegistry";

import {
  createGrowthRequestFingerprint,
} from "@/features/growth/persistence/requestFingerprint";

import {
  resolveGrowthStoredOperationReceipt,
  assertNoGrowthOperationReceiptConflict,
  createGrowthOperationReceipt,
} from "@/features/growth/persistence/operationReceipts";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import type {
  GrowthPersistenceContext,
} from "./entityPersistence";

import {
  validateGrowthEntityMutationResult,
} from "./entityMutationResultValidation";

/* =========================================================
   Shared transaction contracts
========================================================= */

export interface GrowthEntityTransactionDependencies {
  readonly database: Firestore;
  readonly createTimestamp: () => string;
}

export interface GrowthEntityMutationRequest {
  readonly operationId: string;
  readonly operationType: GrowthOperationType;
  readonly payload: object;
}

export interface GrowthEntityMutationResult {
  readonly entityId: string;
  readonly version: number;
  readonly changed: boolean;
}

export interface GrowthEntityMutationExecution<
  Request extends GrowthEntityMutationRequest,
  Identifiers,
  Result extends GrowthEntityMutationResult =
    GrowthEntityMutationResult,
> {
  readonly parseRequest: (
    value: unknown,
  ) => Request;

  readonly allocateIdentifiers: (
    database: Firestore,
    userId: string,
    request: Request,
  ) => Identifiers;

  readonly execute: (
    context: GrowthPersistenceContext<Transaction>,
    request: Request,
    identifiers: Identifiers,
  ) => Promise<Result>;
}

/* =========================================================
   Explicit typed result validation
========================================================= */

export interface GrowthEntityMutationExecutionWithResult<
  Request extends GrowthEntityMutationRequest,
  Identifiers,
  Result extends GrowthEntityMutationResult,
> extends GrowthEntityMutationExecution<
  Request,
  Identifiers,
  Result
> {
  readonly resultSchemaFor: (
    request: Request,
  ) => z.ZodType<Result>;
}

/* =========================================================
   Production dependencies
========================================================= */

export function createGrowthEntityTransactionDependencies():
  GrowthEntityTransactionDependencies {
  return {
    database: getFirebaseAdminFirestore(),
    createTimestamp: currentGrowthTimestamp,
  };
}

/* =========================================================
   Shared entity mutation transaction
========================================================= */

export function executeGrowthEntityMutation<
  Request extends GrowthEntityMutationRequest,
  Identifiers,
  Result extends GrowthEntityMutationResult,
>(
  input: {
    readonly userId: string;
    readonly request: unknown;
  },
  dependencies: GrowthEntityTransactionDependencies,
  execution: GrowthEntityMutationExecutionWithResult<
    Request,
    Identifiers,
    Result
  >,
): Promise<Result>;

export function executeGrowthEntityMutation<
  Request extends GrowthEntityMutationRequest,
  Identifiers,
>(
  input: {
    readonly userId: string;
    readonly request: unknown;
  },
  dependencies: GrowthEntityTransactionDependencies,
  execution: GrowthEntityMutationExecution<
    Request,
    Identifiers
  >,
): Promise<GrowthEntityMutationResult>;

export async function executeGrowthEntityMutation<
  Request extends GrowthEntityMutationRequest,
  Identifiers,
>(
  input: {
    readonly userId: string;
    readonly request: unknown;
  },
  dependencies: GrowthEntityTransactionDependencies,
  execution:
    | GrowthEntityMutationExecution<
        Request,
        Identifiers
      >
    | GrowthEntityMutationExecutionWithResult<
        Request,
        Identifiers,
        GrowthEntityMutationResult
      >,
): Promise<GrowthEntityMutationResult> {
  const owner =
    growthUserIdSchema.safeParse(input.userId);

  if (!owner.success) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth user identifier.",
    );
  }

  const userId = owner.data;

  const request =
    execution.parseRequest(input.request);

  const requestFingerprint =
    createGrowthRequestFingerprint(
      request.operationType,
      request.payload,
    );

  const resultSchema =
    findGrowthMutationResultSchema(
      request.operationType,
    );

  if (!resultSchema) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Growth mutation result contract is missing.",
    );
  }

  const executionSchema =
    "resultSchemaFor" in execution
      ? execution.resultSchemaFor(
          structuredClone(request),
        )
      : growthEntityMutationResultSchema;

  const database = dependencies.database;

  const receiptReference =
    growthAdminOperationReceiptDocument(
      database,
      userId,
      request.operationId,
    );

  /*
   * Identifiers are allocated once and reused across
   * transaction attempts.
   */

  const identifiers =
    execution.allocateIdentifiers(
      database,
      userId,
      structuredClone(request),
    );

  return database.runTransaction(
    async (transaction) => {
      const receiptSnapshot =
        await transaction.get(receiptReference);

      const resolution =
        resolveGrowthStoredOperationReceipt(
          receiptSnapshot.exists
            ? receiptSnapshot.data()
            : undefined,
          {
            userId,
            operationId: request.operationId,
            operationType: request.operationType,
            requestFingerprint,
          },
          findGrowthMutationResultSchema,
        );

      assertNoGrowthOperationReceiptConflict(
        resolution,
      );

      if (resolution.state === "replay") {
        const replay = validateGrowthEntityMutationResult(
          resolution.result,
          resultSchema,
          executionSchema,
        );
        assertGrowthMutationTarget(request.operationType, request.payload, replay);
        return replay;
      }

      const timestamp =
        dependencies.createTimestamp();

      assertCanonicalGrowthTimestamp(timestamp);

      const context: GrowthPersistenceContext<Transaction> = {
        database,
        transaction,
        userId,
        timestamp,
      };

      /*
       * Each retry receives independent request data
       * and identifiers.
       */

      const result = await execution.execute(
        context,
        structuredClone(request),
        structuredClone(identifiers),
      );

      const validated =
        validateGrowthEntityMutationResult(
          result,
          resultSchema,
          executionSchema,
        );

      assertGrowthMutationTarget(request.operationType, request.payload, validated);

      const receipt =
        createGrowthOperationReceipt(
          {
            userId,
            operationId: request.operationId,
            operationType: request.operationType,
            requestFingerprint,
            result: validated,
            completedAt: timestamp,
          },
          resultSchema,
        );

      transaction.create(
        receiptReference,
        receipt,
      );

      return validated;
    },
  );
}
