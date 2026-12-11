import { createHash } from "node:crypto";

import {
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import {
  serializeGrowthDocument,
} from "@/lib/firebase/growthSerialization";

import type {
  GrowthFirestoreValue,
} from "@/lib/firebase/growthSerialization";

import {
  growthOperationTypeSchema,
} from "@/lib/validation/growth/operations";

import type {
  GrowthOperationType,
} from "@/types/growth/operations";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

/* =========================================================
   Fingerprint format version
========================================================= */

const FINGERPRINT_FORMAT_VERSION = 1;

/* =========================================================
   Canonical JSON encoding
========================================================= */

function canonicalize(
  value: GrowthFirestoreValue,
): string {
  if (
    value === null ||
    typeof value !== "object"
  ) {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return (
      "[" +
      value.map(canonicalize).join(",") +
      "]"
    );
  }

  const keys = Object.keys(value).sort();

  return (
    "{" +
    keys
      .map(
        (key) =>
          JSON.stringify(key) +
          ":" +
          canonicalize(value[key]),
      )
      .join(",") +
    "}"
  );
}

/* =========================================================
   Canonical mutation request
========================================================= */

/**
 * Server-side utility.
 *
 * The supplied payload must already have passed the
 * operation-specific validation and normalization boundary.
 *
 * Operation identifiers and ownership are intentionally
 * excluded because they are verified independently.
 */
export function canonicalizeGrowthMutationRequest(
  operationType: GrowthOperationType,
  payload: unknown,
): string {
  if (
    !growthOperationTypeSchema.safeParse(
      operationType,
    ).success
  ) {
    throw new GrowthDomainError(
      "VALIDATION_FAILED",
      "Invalid Growth operation type.",
    );
  }

  const serializedPayload =
    serializeGrowthDocument(payload);

  const canonical = canonicalize({
    fingerprintVersion:
      FINGERPRINT_FORMAT_VERSION,

    operationType,

    payload: serializedPayload,
  });

  const byteLength =
    new TextEncoder().encode(canonical).byteLength;

  if (
    byteLength >
    GROWTH_VALIDATION_LIMITS.maximumMutationRequestBytes
  ) {
    throw new GrowthDomainError(
      "LIMIT_EXCEEDED",
      "Growth mutation request exceeds the maximum supported size.",
    );
  }

  return canonical;
}

/* =========================================================
   Deterministic request fingerprint
========================================================= */

export function createGrowthRequestFingerprint(
  operationType: GrowthOperationType,
  payload: unknown,
): string {
  const canonical =
    canonicalizeGrowthMutationRequest(
      operationType,
      payload,
    );

  return createHash("sha256")
    .update(canonical, "utf8")
    .digest("hex");
}
