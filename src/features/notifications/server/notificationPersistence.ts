import "server-only";

import type {
  Transaction,
} from "firebase-admin/firestore";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  userNotificationAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import type {
  RelationshipNotificationCreationInput,
  NotificationCreationResult,
} from "@/types/notifications/creation";

import {
  buildRelationshipNotification,
  parseStoredAppNotification,
} from "./notificationIntegrity";

import {
  assertMatchingNotificationEvent,
} from "./notificationDeduplication";

export interface PreparedNotificationCreation {
  readonly result: NotificationCreationResult;

  apply(transaction: Transaction): void;
}

export async function prepareRelationshipNotification(
  transaction: Transaction,
  input: RelationshipNotificationCreationInput,
): Promise<PreparedNotificationCreation> {
  const candidate =
    buildRelationshipNotification(input);

  const reference =
    userNotificationAdminRef(
      candidate.recipientUserId,
      candidate.id,
    );

  const snapshot =
    await transaction.get(reference);

  if (snapshot.exists) {
    const existing =
      parseStoredAppNotification(
        snapshot.data(),
        candidate.recipientUserId,
        candidate.id,
      );

    assertMatchingNotificationEvent(
      existing,
      candidate,
    );

    return {
      result: {
        notificationId: existing.id,
        created: false,
      },

      apply() {
        // Existing notification remains unchanged.
      },
    };
  }

  return {
    result: {
      notificationId: candidate.id,
      created: true,
    },

    apply(writeTransaction) {
      if (writeTransaction !== transaction) {
        throw new Error(
          "Notification must use its original transaction.",
        );
      }

      writeTransaction.create(
        reference,
        candidate,
      );
    },
  };
}

/**
 * Standalone server-side persistence.
 *
 * Events that already have a transaction should
 * use prepareRelationshipNotification instead.
 *
 * Optional delivery preferences must be evaluated
 * by the originating service before persistence.
 */
export async function persistRelationshipNotification(
  input: RelationshipNotificationCreationInput,
): Promise<NotificationCreationResult> {
  return getFirebaseAdminFirestore()
    .runTransaction(async (transaction) => {
      const prepared =
        await prepareRelationshipNotification(
          transaction,
          input,
        );

      prepared.apply(transaction);

      return prepared.result;
    });
}

