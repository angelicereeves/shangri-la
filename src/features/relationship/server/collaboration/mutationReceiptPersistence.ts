import "server-only";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  CollaborativeMutationReceipt,
} from "@/types/relationship/collaborativeMutationReceipts";

import {
  collaborativeMutationReceiptAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  createCollaborativeReceiptId,
} from "./mutationIdentity";

import {
  parseStoredCollaborativeReceipt,
} from "./mutationReceiptPolicy";

export async function readCollaborativeMutationReceipt(
  transaction: Transaction,
  actorUserId: string,
  mutationId: string,
): Promise<CollaborativeMutationReceipt | null> {
  const id =
    createCollaborativeReceiptId(
      actorUserId,
      mutationId,
    );

  const snapshot =
    await transaction.get(
      collaborativeMutationReceiptAdminRef(id),
    );

  if (!snapshot.exists) {
    return null;
  }

  return parseStoredCollaborativeReceipt(
    snapshot.data(),
    id,
  );
}

export function persistCollaborativeMutationReceipt(
  transaction: Transaction,
  receipt: CollaborativeMutationReceipt,
): void {
  const validated =
    parseStoredCollaborativeReceipt(
      receipt,
      receipt.id,
    );

  transaction.create(
    collaborativeMutationReceiptAdminRef(
      validated.id,
    ),
    validated,
  );
}
