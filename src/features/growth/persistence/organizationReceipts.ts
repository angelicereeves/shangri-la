import type {
  GrowthOperationReceipt,
} from "@/types/growth/operations";

import type {
  GrowthOrganizationOperation,
} from "@/types/growth/organizationOperations";

import type {
  GrowthOrganizationResultFor,
} from "@/lib/validation/growth/organizationRegistry";

import {
  hasGrowthOrganizationOperation,
  getGrowthOrganizationResultSchema,
  parseGrowthOrganizationResult,
} from "@/lib/validation/growth/organizationDispatch";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  verifyGrowthPreparedOrganizationRequest,
} from "./organizationRequests";

import type {
  GrowthPreparedOrganizationRequest,
} from "./organizationRequests";

import {
  createGrowthOperationReceipt,
} from "./operationReceipts";

/* =========================================================
   Organization receipt contracts
========================================================= */

export type GrowthOrganizationReceipt<
  Operation extends GrowthOrganizationOperation =
    GrowthOrganizationOperation,
> = Operation extends GrowthOrganizationOperation
  ? GrowthOperationReceipt<
      Operation,
      GrowthOrganizationResultFor<Operation>
    >
  : never;

export interface GrowthOrganizationReceiptConstructionInput {
  readonly userId: string;

  readonly prepared: GrowthPreparedOrganizationRequest;

  readonly result: unknown;

  readonly completedAt?: string;
}

export interface GrowthOrganizationReceiptConstructionInputFor<
  Operation extends GrowthOrganizationOperation,
> {
  readonly userId: string;

  readonly prepared: GrowthPreparedOrganizationRequest<Operation>;

  readonly result: GrowthOrganizationResultFor<Operation>;

  readonly completedAt?: string;
}

/* =========================================================
   Constructed receipt correlation
========================================================= */

type GrowthUncorrelatedOrganizationReceipt =
  GrowthOperationReceipt<
    GrowthOrganizationOperation,
    GrowthOrganizationResultFor<GrowthOrganizationOperation>
  >;

/**
 * Establishes the relationship between a constructed
 * receipt's operation type and its result schema.
 *
 * This guard is internal and must only receive receipts
 * that have already passed generic receipt construction.
 *
 * It is not a standalone stored receipt validator.
 */
function hasValidOrganizationReceiptResult(
  receipt: GrowthUncorrelatedOrganizationReceipt,
): receipt is GrowthOrganizationReceipt {
  if (
    !hasGrowthOrganizationOperation(
      receipt.operationType,
    )
  ) {
    return false;
  }

  const schema = getGrowthOrganizationResultSchema(
    receipt.operationType,
  );

  return schema.safeParse(receipt.result).success;
}

/* =========================================================
   Organization receipt construction
========================================================= */

/**
 * Constructs a validated receipt for a successful
 * organization mutation.
 *
 * The operation identifier, operation type and fingerprint
 * are derived from the verified prepared request.
 *
 * The successful result must satisfy the authoritative
 * operation-specific result schema.
 *
 * Ownership must be established by the authenticated
 * server-side caller.
 *
 * This function does not execute mutations, resolve existing
 * receipts or perform Firestore writes.
 *
 * The caller must persist the receipt atomically with the
 * associated successful mutation.
 */
export function createGrowthOrganizationReceipt(
  input: GrowthOrganizationReceiptConstructionInput,
): GrowthOrganizationReceipt {
  const verified =
    verifyGrowthPreparedOrganizationRequest(
      input.prepared,
    );

  const {
    operationId,
    operationType,
  } = verified.request;

  const result = parseGrowthOrganizationResult(
    operationType,
    input.result,
  );

  const resultSchema =
    getGrowthOrganizationResultSchema(operationType);

  const receipt = createGrowthOperationReceipt(
    {
      userId: input.userId,
      operationId,
      operationType,
      requestFingerprint:
        verified.requestFingerprint,
      result,
      ...(input.completedAt !== undefined
        ? {
            completedAt: input.completedAt,
          }
        : {}),
    },
    resultSchema,
  );

  if (
    !hasValidOrganizationReceiptResult(receipt)
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Constructed Growth organization receipt has an inconsistent operation result.",
    );
  }

  return receipt;
}

/* =========================================================
   Operation-specific receipt correlation
========================================================= */

/**
 * Narrows an already validated organization receipt to
 * an explicitly selected organization operation.
 *
 * The receipt must have passed the dynamic constructor
 * before reaching this internal helper.
 */
function isOrganizationReceiptFor<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
  receipt: GrowthOrganizationReceipt,
): receipt is GrowthOrganizationReceipt<Operation> {
  return receipt.operationType === operationType;
}

/* =========================================================
   Operation-specific receipt construction
========================================================= */

/**
 * Constructs a validated receipt for an explicitly selected
 * organization operation.
 *
 * Preserves the relationship between the expected operation,
 * prepared request, successful result and returned receipt.
 *
 * The expected operation must match the prepared request
 * at runtime, regardless of its declared TypeScript type.
 *
 * This function delegates receipt construction and validation
 * to the authoritative dynamic constructor.
 *
 * This function performs no persistence operations.
 */
export function createGrowthOrganizationReceiptFor<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
  input: GrowthOrganizationReceiptConstructionInputFor<
    NoInfer<Operation>
  >,
): GrowthOrganizationReceipt<Operation> {
  if (
    input.prepared.request.operationType !== operationType
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Prepared Growth organization request does not match the expected receipt operation.",
    );
  }

  const receipt = createGrowthOrganizationReceipt(input);

  if (!isOrganizationReceiptFor(operationType, receipt)) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Constructed Growth organization receipt does not match the expected operation.",
    );
  }

  return receipt;
}
