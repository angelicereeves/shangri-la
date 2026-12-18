import type {
  UserId,
} from "@/types/common";

import type {
  GrowthOperationId,
} from "@/types/growth/common";

import type {
  GrowthOperationType,
  GrowthOperationReceipt,
  GrowthReceiptResolution,
} from "@/types/growth/operations";

import {
  GrowthDomainError,
} from "./mutationError";

export interface GrowthReceiptLookup {
  readonly userId: UserId;

  readonly operationId: GrowthOperationId;

  readonly operationType: GrowthOperationType;

  readonly requestFingerprint: string;
}

/**
 * Resolves a previously validated, server-owned receipt.
 *
 * This function does not authenticate the caller, generate
 * fingerprints, validate stored schemas or perform writes.
 */
export function resolveGrowthOperationReceipt<Result>(
  receipt:
    | GrowthOperationReceipt<GrowthOperationType, Result>
    | undefined,
  lookup: GrowthReceiptLookup,
): GrowthReceiptResolution<Result> {
  if (receipt === undefined) {
    return {
      state: "not-found",
    };
  }

  if (
    receipt.id !== lookup.operationId ||
    receipt.userId !== lookup.userId
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "The operation receipt identity is inconsistent.",
    );
  }

  if (
    receipt.operationType !== lookup.operationType ||
    receipt.requestFingerprint !==
      lookup.requestFingerprint
  ) {
    return {
      state: "conflict",
    };
  }

  return {
    state: "replay",
    result: receipt.result,
  };
}
