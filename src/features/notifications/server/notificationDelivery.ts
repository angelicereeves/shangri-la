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

import type {
  NotificationDeliveryResult,
} from "@/types/notifications/delivery";

import {
  buildRelationshipNotification,
} from "./notificationIntegrity";

import {
  prepareRelationshipNotification,
} from "./notificationPersistence";

import {
  readNotificationDeliveryPreferences,
} from "./notificationDeliveryPreferences";

import {
  resolveNotificationDelivery,
} from "../shared/notificationDeliveryPolicy";

export interface PreparedNotificationDelivery {
  readonly result: NotificationDeliveryResult;

  apply(transaction: Transaction): void;
}

export async function prepareNotificationDelivery(
  transaction: Transaction,
  input: RelationshipNotificationCreationInput,
): Promise<PreparedNotificationDelivery> {
  /*
   * Validate the event even when delivery
   * preferences would suppress it.
   */
  const candidate =
    buildRelationshipNotification(input);

  const preferences =
    await readNotificationDeliveryPreferences(
      transaction,
      candidate.recipientUserId,
    );

  const decision =
    resolveNotificationDelivery(
      candidate.type,
      preferences,
    );

  if (
    decision.reason === "notificationsDisabled" ||
    decision.reason === "categoryDisabled"
  ) {
    return {
      result: {
        delivered: false,
        reason: decision.reason,
      },

      apply() {
        // Suppressed optional notification.
      },
    };
  }

  const prepared =
    await prepareRelationshipNotification(
      transaction,
      input,
    );

  return {
    result: {
      delivered: true,

      notificationId:
        prepared.result.notificationId,

      created:
        prepared.result.created,
    },

    apply(writeTransaction) {
      prepared.apply(writeTransaction);
    },
  };
}

export async function deliverRelationshipNotification(
  input: RelationshipNotificationCreationInput,
): Promise<NotificationDeliveryResult> {
  return getFirebaseAdminFirestore()
    .runTransaction(async (transaction) => {
      const prepared =
        await prepareNotificationDelivery(
          transaction,
          input,
        );

      prepared.apply(transaction);

      return prepared.result;
    });
}
