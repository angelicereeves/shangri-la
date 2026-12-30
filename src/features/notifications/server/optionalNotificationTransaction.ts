import "server-only";

import type {
  Transaction,
} from "firebase-admin/firestore";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import type {
  RelationshipNotificationCreationInput,
} from "@/types/notifications/creation";

import {
  deliverRelationshipNotification,
} from "./notificationDelivery";

export type QueueOptionalNotification = (
  input: RelationshipNotificationCreationInput,
) => void;

export interface OptionalNotificationDeliverySummary {
  readonly attemptedCount: number;
  readonly failedCount: number;
}

export async function deliverOptionalNotifications(
  events: readonly RelationshipNotificationCreationInput[],
  deliver: typeof deliverRelationshipNotification =
    deliverRelationshipNotification,
): Promise<OptionalNotificationDeliverySummary> {
  let failedCount = 0;

  for (const event of events) {
    try {
      await deliver(event);
    } catch {
      failedCount++;

      // Never expose account identifiers, resource
      // identifiers, or private event content in logs.
      console.warn(
        "[notifications] Optional notification delivery failed.",
        { type: event.type },
      );
    }
  }

  return {
    attemptedCount: events.length,
    failedCount,
  };
}

export async function runTransactionWithOptionalNotifications<T>(
  operation: (
    transaction: Transaction,
    queueNotification: QueueOptionalNotification,
  ) => Promise<T>,
): Promise<T> {
  const database = getFirebaseAdminFirestore();

  const committed = await database.runTransaction(
    async (transaction) => {
      // Each transaction attempt receives an independent
      // event collection. Failed attempts are discarded.
      const events: RelationshipNotificationCreationInput[] = [];

      const result = await operation(
        transaction,
        (event) => {
          events.push(event);
        },
      );

      return {
        result,
        events,
      };
    },
  );

  // Delivery begins only after the primary transaction
  // has committed successfully.
  await deliverOptionalNotifications(
    committed.events,
  );

  return committed.result;
}
