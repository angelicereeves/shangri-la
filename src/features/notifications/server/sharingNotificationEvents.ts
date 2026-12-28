import "server-only";

import type {
  RelationshipNotificationCreationInput,
} from "@/types/notifications/creation";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  RelationshipSharingGrant,
} from "@/types/relationship/sharing";

import {
  RelationshipDomainError,
} from "@/features/relationship/shared/relationshipError";

import {
  resolveSharingNotificationEvents,
} from "../shared/sharingNotificationPolicy";

import {
  prepareNotificationDelivery,
  type PreparedNotificationDelivery,
} from "./notificationDelivery";

export function buildSharingGrantNotificationEvents(
  previous: RelationshipSharingGrant | null,
  current: RelationshipSharingGrant,
): readonly RelationshipNotificationCreationInput[] {
  const events = resolveSharingNotificationEvents(
    previous,
    current,
  );

  if (events.length === 0) {
    return [];
  }

  const recipientUserId = current.recipientUserId;
  const connectionId = current.connectionId;

  if (
    recipientUserId === null ||
    connectionId === null ||
    recipientUserId === current.ownerUserId
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Invalid sharing notification recipient.",
    );
  }

  return events.map((type) => ({
    type,
    recipientUserId,
    actorUserId: current.ownerUserId,
    connectionId,
    grantId: current.id,
    grantRevision: current.revision,
    createdAt: current.updatedAt,
  }));
}

export async function prepareSharingGrantNotifications(
  transaction: Transaction,
  previous: RelationshipSharingGrant | null,
  current: RelationshipSharingGrant,
): Promise<readonly PreparedNotificationDelivery[]> {
  const notifications: PreparedNotificationDelivery[] = [];

  for (const event of buildSharingGrantNotificationEvents(
    previous,
    current,
  )) {
    notifications.push(
      await prepareNotificationDelivery(
        transaction,
        event,
      ),
    );
  }

  return notifications;
}

export function applySharingGrantNotifications(
  transaction: Transaction,
  notifications: readonly PreparedNotificationDelivery[],
): void {
  for (const notification of notifications) {
    notification.apply(transaction);
  }
}
