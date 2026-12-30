import "server-only";

import { createHash } from "node:crypto";

import type {
  GrowthOperationType,
} from "@/types/growth/operations";

import {
  createGrowthRequestFingerprint,
} from "@/features/growth/persistence/requestFingerprint";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthRequestFingerprintSchema,
} from "@/lib/validation/growth/receipts";

import {
  createGrowthCollaborativeMutationIdentity,
  type GrowthCollaborativeMutationIdentityInput,
} from "./growthMutationIdentity";

const RECEIPT_FINGERPRINT_NAMESPACE =
  "growth-collaborative-receipt-fingerprint-v1";

export interface GrowthCollaborativeReceiptFingerprintInput
  extends GrowthCollaborativeMutationIdentityInput {
  readonly operationType: GrowthOperationType;
  readonly payload: unknown;
}

/**
 * Produces a canonical Growth receipt fingerprint that
 * belongs to the collaborative execution domain.
 *
 * The canonical Growth request fingerprint is retained
 * as an input, preserving existing payload normalization.
 *
 * This function does not authorize requests, reserve
 * operation identifiers or perform persistence.
 */
export function createGrowthCollaborativeReceiptFingerprint(
  input: GrowthCollaborativeReceiptFingerprintInput,
): string {
  const {
    actorUserId,
    ownerUserId,
    mutationId,
    operationType,
    payload,
  } = input;

  const identity =
    createGrowthCollaborativeMutationIdentity({
      actorUserId,
      ownerUserId,
      mutationId,
    });

  const canonicalFingerprint =
    createGrowthRequestFingerprint(
      operationType,
      payload,
    );

  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify([
        RECEIPT_FINGERPRINT_NAMESPACE,
        actorUserId,
        ownerUserId,
        identity.relationshipReceiptId,
        identity.operationId,
        canonicalFingerprint,
      ]),
      "utf8",
    )
    .digest("hex");

  if (
    !growthRequestFingerprintSchema.safeParse(
      fingerprint,
    ).success
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid collaborative Growth receipt fingerprint.",
    );
  }

  return fingerprint;
}
