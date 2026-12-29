import "server-only";

import {
  createGrowthOperationReceipt,
} from "@/features/growth/persistence/operationReceipts";

import {
  findGrowthMutationResultSchema,
} from "@/lib/validation/growth/mutationResultRegistry";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthCollaborativeMutationIdentity,
} from "./growthMutationIdentity";

import {
  createGrowthCollaborativeReceiptFingerprint,
  type GrowthCollaborativeReceiptFingerprintInput,
} from "./growthReceiptFingerprint";

export interface GrowthCollaborativeReceiptConstructionInput
  extends GrowthCollaborativeReceiptFingerprintInput {
  readonly result: unknown;
  readonly completedAt: string;
}

/**
 * Constructs a canonical Growth operation receipt for
 * an authorized collaborative operation.
 *
 * This function performs no reads or writes.
 * Receipt availability, target validation and atomic
 * persistence are enforced by the enclosing preparation
 * and transaction infrastructure.
 */
export function buildGrowthCollaborativeOperationReceipt(
  input: GrowthCollaborativeReceiptConstructionInput,
) {
  const identity =
    createGrowthCollaborativeMutationIdentity({
      actorUserId: input.actorUserId,
      ownerUserId: input.ownerUserId,
      mutationId: input.mutationId,
    });

  const requestFingerprint =
    createGrowthCollaborativeReceiptFingerprint(input);

  const resultSchema =
    findGrowthMutationResultSchema(
      input.operationType,
    );

  if (!resultSchema) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Collaborative Growth result schema is unavailable.",
    );
  }

  const validatedResult =
    resultSchema.safeParse(input.result);

  if (!validatedResult.success) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Collaborative Growth mutation result is invalid.",
    );
  }

  return createGrowthOperationReceipt(
    {
      userId: input.ownerUserId,
      operationId: identity.operationId,
      operationType: input.operationType,
      requestFingerprint,
      result: validatedResult.data,
      completedAt: input.completedAt,
    },
    resultSchema,
  );
}
