import "server-only";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  RelationshipResourceModule,
} from "@/types/relationship/resources";

import type {
  SharedResourceValue,
} from "@/types/relationship/sharedResources";

import type {
  CollaborativeMutationContext,
  CollaborativeMutationOutcome,
} from "@/types/relationship/collaboration";

export interface CollaborativeOperationDefinition {
  readonly module:
    RelationshipResourceModule;

  readonly resourceType: string;
  readonly operation: string;
  readonly requiredCapability: string;
}

export interface PreparedCollaborativeMutation {
  readonly outcome:
    CollaborativeMutationOutcome;

  /*
   * Preparation performs all required reads.
   * Applying a prepared mutation performs
   * writes only.
   */
  apply(transaction: Transaction): void;

  /**
   * Optional module-specific operation receipt.
   *
   * Preparation must complete all required reads.
   * Receipt persistence performs writes only and runs
   * for both changed and unchanged successful outcomes.
   */
  persistReceipt?(transaction: Transaction): void;
}

export interface CollaborativeMutationAdapter {
  readonly definition:
    CollaborativeOperationDefinition;

  validatePayload(
    payload: {
      readonly [key: string]: SharedResourceValue;
    },
  ): unknown;

  prepareMutation(
    transaction: Transaction,
    context: CollaborativeMutationContext,
    payload: unknown,
  ): Promise<PreparedCollaborativeMutation>;
}
