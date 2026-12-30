import "server-only";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  CollaborativeMutationContext,
} from "@/types/relationship/collaboration";

import {
  collaborativeMutationContextSchema,
  collaborativeMutationOutcomeSchema,
} from "@/lib/validation/relationship/collaboration";

import {
  validateSharedResourceContent,
} from "../resources/sharedContentIntegrity";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import type {
  CollaborativeOperationRegistry,
} from "./collaborativeOperationRegistry";

import type {
  PreparedCollaborativeMutation,
} from "./collaborativeMutationAdapter";

export async function prepareCollaborativeMutation(
  transaction: Transaction,
  input: CollaborativeMutationContext,
  rawPayload: unknown,
  registry: CollaborativeOperationRegistry,
): Promise<PreparedCollaborativeMutation> {
  const context =
    collaborativeMutationContextSchema.parse(
      input,
    );

  const adapter =
    registry.resolveOperation(
      context.resource,
      context.operation,
    );

  if (
    context.capability !==
      adapter.definition.requiredCapability
  ) {
    throw new RelationshipDomainError(
      "PERMISSION_DENIED",
      "Collaborative operation capability mismatch.",
    );
  }

  let payload:
    ReturnType<typeof validateSharedResourceContent>;

  try {
    payload =
      validateSharedResourceContent(
        rawPayload,
      );
  } catch (error) {
    if (
      error instanceof RelationshipDomainError &&
      error.code === "INTEGRITY_ERROR"
    ) {
      throw new RelationshipDomainError(
        "VALIDATION_FAILED",
        "Invalid collaborative mutation payload.",
      );
    }

    throw error;
  }

  const validatedPayload =
    adapter.validatePayload(payload);

  const prepared =
    await adapter.prepareMutation(
      transaction,
      context,
      validatedPayload,
    );

  const outcome =
    collaborativeMutationOutcomeSchema.safeParse(
      prepared?.outcome,
    );

  if (
    !outcome.success ||
    typeof prepared?.apply !== "function"
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Invalid prepared collaborative mutation.",
    );
  }

  const receiptPersistence =
    prepared.persistReceipt;

  if (
    context.resource.module === "growth"
      ? typeof receiptPersistence !== "function"
      : receiptPersistence !== undefined
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Invalid collaborative receipt persistence.",
    );
  }

  let receiptPersisted = false;

  return Object.freeze({
    outcome: outcome.data,

    apply:
      prepared.apply.bind(prepared),

    ...(receiptPersistence === undefined
      ? {}
      : {
          persistReceipt(
            targetTransaction: Transaction,
          ): void {
            if (
              receiptPersisted ||
              targetTransaction !== transaction
            ) {
              throw new RelationshipDomainError(
                "INTEGRITY_ERROR",
                "Invalid collaborative receipt persistence.",
              );
            }

            receiptPersisted = true;

            receiptPersistence.call(
              prepared,
              targetTransaction,
            );
          },
        }),
  });
}
