import {
  parseGrowthOrganizationRequest,
  parseGrowthOrganizationRequestFor,
} from "@/lib/validation/growth/organizationDispatch";

import type {
  GrowthOrganizationOperation,
} from "@/types/growth/organizationOperations";

import type {
  GrowthOrganizationRequestFor,
} from "@/lib/validation/growth/organizationRegistry";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthRequestFingerprint,
} from "./requestFingerprint";

/* =========================================================
   Prepared organization request
========================================================= */

export type GrowthPreparedOrganizationRequest<
  Operation extends GrowthOrganizationOperation =
    GrowthOrganizationOperation,
> = Readonly<{
  request: GrowthOrganizationRequestFor<Operation>;
  requestFingerprint: string;
}>;

/* =========================================================
   Shared validated request preparation
========================================================= */

/**
 * Accepts an already validated organization request.
 *
 * This internal helper must only receive requests returned
 * by the authoritative organization validation layer.
 */
function prepareValidatedOrganizationRequest<
  Operation extends GrowthOrganizationOperation,
>(
  request: GrowthOrganizationRequestFor<Operation>,
): GrowthPreparedOrganizationRequest<Operation> {
  const requestFingerprint = createGrowthRequestFingerprint(
    request.operationType,
    request.payload,
  );

  return {
    request,
    requestFingerprint,
  };
}

/* =========================================================
   Dynamic request preparation
========================================================= */

/**
 * Validates and normalizes an organization mutation request
 * before generating its deterministic request fingerprint.
 *
 * The fingerprint includes the operation type and validated
 * payload, but excludes the operation ID and user identity.
 *
 * This function performs no persistence operations.
 */
export function prepareGrowthOrganizationRequest(
  value: unknown,
): GrowthPreparedOrganizationRequest {
  const request = parseGrowthOrganizationRequest(value);

  return prepareValidatedOrganizationRequest<
    GrowthOrganizationOperation
  >(request);
}

/* =========================================================
   Operation-specific request preparation
========================================================= */

/**
 * Validates a request against an explicitly selected
 * organization operation.
 *
 * The request envelope must identify the same operation.
 *
 * Preserves the operation-specific request and payload
 * contracts throughout the preparation pipeline.
 */
export function prepareGrowthOrganizationRequestFor<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
  value: unknown,
): GrowthPreparedOrganizationRequest<Operation> {
  const request = parseGrowthOrganizationRequestFor(
    operationType,
    value,
  );

  return prepareValidatedOrganizationRequest<
    Operation
  >(request);
}

/* =========================================================
   Shared fingerprint integrity
========================================================= */

function assertPreparedFingerprint(
  supplied: string,
  verified: string,
): void {
  if (supplied !== verified) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Prepared Growth organization request fingerprint is inconsistent.",
    );
  }
}

/* =========================================================
   Dynamic prepared request integrity
========================================================= */

/**
 * Revalidates a previously prepared organization request
 * and verifies its fingerprint against the current payload.
 *
 * Returns independently validated request data rather than
 * retaining references to the supplied prepared request.
 *
 * A malformed prepared request or fingerprint mismatch
 * indicates an internal integrity violation.
 *
 * Operation identifiers and ownership must be verified
 * independently because they are excluded from fingerprints.
 *
 * This function performs no persistence operations.
 */
export function verifyGrowthPreparedOrganizationRequest(
  prepared: GrowthPreparedOrganizationRequest,
): GrowthPreparedOrganizationRequest {
  let verified: GrowthPreparedOrganizationRequest;

  try {
    verified = prepareGrowthOrganizationRequest(
      prepared.request,
    );
  } catch {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Prepared Growth organization request is invalid.",
    );
  }

  assertPreparedFingerprint(
    prepared.requestFingerprint,
    verified.requestFingerprint,
  );

  return verified;
}

/* =========================================================
   Operation-specific prepared request integrity
========================================================= */

/**
 * Revalidates a prepared request against an explicitly
 * selected organization operation.
 *
 * Rejects requests belonging to a different operation,
 * including operations with structurally identical payloads.
 *
 * Returns independently validated, operation-specific
 * prepared request data.
 */
export function verifyGrowthPreparedOrganizationRequestFor<
  Operation extends GrowthOrganizationOperation,
>(
  operationType: Operation,
  prepared: GrowthPreparedOrganizationRequest,
): GrowthPreparedOrganizationRequest<Operation> {
  let verified: GrowthPreparedOrganizationRequest<Operation>;

  try {
    verified = prepareGrowthOrganizationRequestFor(
      operationType,
      prepared.request,
    );
  } catch {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Prepared Growth organization request is invalid for the expected operation.",
    );
  }

  assertPreparedFingerprint(
    prepared.requestFingerprint,
    verified.requestFingerprint,
  );

  return verified;
}
