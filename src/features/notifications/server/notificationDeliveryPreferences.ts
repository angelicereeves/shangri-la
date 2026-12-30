import "server-only";

import type {
  Transaction,
} from "firebase-admin/firestore";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  COLLECTIONS,
  DOCUMENTS,
} from "@/config/database";

import {
  relationshipIdentifierSchema,
} from "@/lib/validation/relationship/connections";

import type {
  NotificationDeliveryPreferences,
} from "@/types/notifications/delivery";

import {
  RelationshipDomainError,
} from "@/features/relationship/shared/relationshipError";

import { z } from "zod";

const deliveryPreferencesSchema =
  z.object({
    enabled: z.boolean(),

    relationshipNotifications:
      z.boolean().default(true),

    sharingNotifications:
      z.boolean().default(true),
  });

export function parseNotificationDeliveryPreferences(
  input: unknown,
): NotificationDeliveryPreferences {
  const parsed =
    deliveryPreferencesSchema.safeParse(input);

  if (!parsed.success) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Invalid notification delivery preferences.",
    );
  }

  return parsed.data;
}

export async function readNotificationDeliveryPreferences(
  transaction: Transaction,
  recipientUserId: string,
): Promise<NotificationDeliveryPreferences> {
  const userId =
    relationshipIdentifierSchema.parse(
      recipientUserId,
    );

  const reference =
    getFirebaseAdminFirestore()
      .collection(COLLECTIONS.USERS)
      .doc(userId)
      .collection(COLLECTIONS.PREFERENCES)
      .doc(DOCUMENTS.GENERAL_PREFERENCES);

  const snapshot =
    await transaction.get(reference);

  if (!snapshot.exists) {
    /*
     * An unavailable preference document must
     * not cause unsolicited optional delivery.
     */
    return {
      enabled: false,
      relationshipNotifications: false,
      sharingNotifications: false,
    };
  }

  const parsed =
    deliveryPreferencesSchema.safeParse(
      snapshot.data()?.notifications,
    );

  if (!parsed.success) {
    /*
     * Malformed optional preferences must not
     * prevent relationship or access-management
     * operations from completing.
     *
     * Fail closed for optional delivery.
     */
    return {
      enabled: false,
      relationshipNotifications: false,
      sharingNotifications: false,
    };
  }

  return parsed.data;
}
