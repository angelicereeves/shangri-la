import type {
  GrowthReceiptResolution,
} from "@/types/growth/operations";

import type {
  GrowthOrganizationOperation,
} from "@/types/growth/organizationOperations";

import type {
  GrowthOrganizationResultFor,
} from "@/lib/validation/growth/organizationRegistry";

import {
  parseGrowthOrganizationResult,
} from "@/lib/validation/growth/organizationDispatch";

import {
  findGrowthMutationResultSchema,
} from "@/lib/validation/growth/mutationResultRegistry";

import type {
  GrowthPreparedOrganizationRequest,
} from "./organizationRequests";

import {
  verifyGrowthPreparedOrganizationRequest,
  verifyGrowthPreparedOrganizationRequestFor,
} from "./organizationRequests";

import {
  resolveGrowthStoredOperationReceipt,
} from "./operationReceipts";

/* =========================================================
   Organization receipt resolution contracts
========================================================= */

export interface GrowthOrganizationReceiptResolutionInput {
  readonly userId: string;

  readonly prepared: GrowthPreparedOrganizationRequest;

  readonly stored: unknown;
}

export interface GrowthOrganizationReceiptResolutionInputFor<
  Operation extends GrowthOrganizationOperation,
> {
  readonly userId: string;

  readonly prepared: GrowthPreparedOrganizationRequest<Operation>;

  readonly stored: unknown;
}

export type GrowthOrganizationReceiptResolution<
  Operation extends GrowthOrganizationOperation =
    GrowthOrganizationOperation,
> = GrowthReceiptResolution<
  GrowthOrganizationResultFor<Operation>
>;

/* =========================================================
   Shared verified receipt resolution
========================================================= */

/**
 * Resolves a stored receipt using an already verified
 * prepared organization request.
 *
 * This internal helper must only receive prepared requests
 * returned by the authoritative request verification layer.
 *
 * Existing receipts are validated against their own
 * operation-specific result schemas before classification.
 */
function resolveVerifiedOrganizationReceipt(
  userId: string,
  verified: GrowthPreparedOrganizationRequest,
  stored: unknown,
): GrowthReceiptResolution<object> {
  const {
    operationId,
    operationType,
  } = verified.request;

  return resolveGrowthStoredOperationReceipt(
    stored,
    {
      userId,
      operationId,
      operationType,
      requestFingerprint:
        verified.requestFingerprint,
    },
    findGrowthMutationResultSchema,
  );
}

/* =========================================================
   Dynamic organization receipt resolution
========================================================= */

/**
 * Resolves an existing organization operation receipt
 * against a verified prepared organization request.
 *
 * Undefined represents a confirmed missing receipt document.
 *
 * Request identity and fingerprint are derived exclusively
 * from the verified prepared request.
 *
 * Ownership must be established by the authenticated
 * server-side caller.
 *
 * Existing receipts are validated against their own
 * operation-specific result schemas before classification.
 *
 * Requests remain organization-specific, while stored
 * receipts are validated through the shared Growth registry.
 *
 * This function performs no Firestore reads or writes,
 * executes no mutations and does not authenticate callers.
 */
export function resolveGrowthOrganizationReceipt(
  input: GrowthOrganizationReceiptResolutionInput,
): GrowthReceiptResolution<object> {
  const verified =
    verifyGrowthPreparedOrganizationRequest(
      input.prepared,
    );

  return resolveVerifiedOrganizationReceipt(
    input.userId,
    verified,
    input.stored,
  );
}

/* =========================================================
   Operation-specific receipt resolution
========================================================= */

/**
 * Resolves a stored receipt for an explicitly selected
 * organization operation.
 *
 * The prepared request must match the expected operation
 * at runtime, regardless of its declared TypeScript type.
 *
 * Missing receipts and conflicts retain the shared
 * resolution contract.
 *
 * Successful replay results are validated against the
 * expected operation's authoritative result schema.
 *
 * Stored receipts belonging to different operations are
 * validated against their own schemas before conflict
 * classification.
 *
 * This function performs no persistence operations.
 */
export function resolveGrowthOrganizationReceiptFor<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
  input: GrowthOrganizationReceiptResolutionInputFor<
    NoInfer<Operation>
  >,
): GrowthOrganizationReceiptResolution<Operation> {
  const verified =
    verifyGrowthPreparedOrganizationRequestFor(
      operationType,
      input.prepared,
    );

  const resolution =
    resolveVerifiedOrganizationReceipt(
      input.userId,
      verified,
      input.stored,
    );

  if (resolution.state !== "replay") {
    return resolution;
  }

  return {
    state: "replay",
    result: parseGrowthOrganizationResult(
      operationType,
      resolution.result,
    ),
  };
}
