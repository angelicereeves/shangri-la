import "server-only";

import {
  FieldPath,
  type Query,
} from "firebase-admin/firestore";

import type {
  AppNotification,
  NotificationPage,
  NotificationUnreadCount,
} from "@/types/notifications/notifications";

import {
  notificationListOptionsSchema,
  getNotificationSchema,
} from "@/lib/validation/notifications/retrieval";

import {
  notificationUnreadCountSchema,
} from "@/lib/validation/notifications/notifications";

import {
  userNotificationAdminRef,
  userNotificationsAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  assertRelationshipRevocationAccount,
} from "@/features/relationship/server/identity/revocationIdentity";

import {
  RelationshipDomainError,
} from "@/features/relationship/shared/relationshipError";

import {
  parseStoredAppNotification,
} from "./notificationIntegrity";

import {
  encodeNotificationCursor,
  decodeNotificationCursor,
} from "./notificationCursor";

export async function getOwnedNotification(
  actorUserId: string,
  input: unknown,
): Promise<AppNotification> {
  const request =
    getNotificationSchema.parse(input);

  await assertRelationshipRevocationAccount(
    actorUserId,
  );

  const snapshot =
    await userNotificationAdminRef(
      actorUserId,
      request.notificationId,
    ).get();

  if (!snapshot.exists) {
    throw new RelationshipDomainError(
      "NOT_FOUND",
    );
  }

  return parseStoredAppNotification(
    snapshot.data(),
    actorUserId,
    snapshot.id,
  );
}

export async function listOwnedNotifications(
  actorUserId: string,
  input: unknown = {},
): Promise<NotificationPage> {
  const options =
    notificationListOptionsSchema.parse(input);

  await assertRelationshipRevocationAccount(
    actorUserId,
  );

  let query: Query =
    userNotificationsAdminRef(actorUserId);

  if (options.unreadOnly) {
    query = query.where(
      "readAt",
      "==",
      null,
    );
  }

  if (options.type !== undefined) {
    query = query.where(
      "type",
      "==",
      options.type,
    );
  }

  query = query
    .orderBy("createdAt", "desc")
    .orderBy(FieldPath.documentId(), "desc");

  if (options.cursor !== undefined) {
    const cursor =
      decodeNotificationCursor(
        options.cursor,
        actorUserId,
        options,
      );

    query = query.startAfter(
      cursor.createdAt,
      cursor.notificationId,
    );
  }

  const snapshot =
    await query
      .limit(options.limit + 1)
      .get();

  const hasMore =
    snapshot.docs.length > options.limit;

  const documents =
    snapshot.docs.slice(0, options.limit);

  const items = documents.map((document) => {
    const notification =
      parseStoredAppNotification(
        document.data(),
        actorUserId,
        document.id,
      );

    if (
      options.unreadOnly &&
      notification.readAt !== null
    ) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
        "Unexpected read notification.",
      );
    }

    if (
      options.type !== undefined &&
      notification.type !== options.type
    ) {
      throw new RelationshipDomainError(
        "INTEGRITY_ERROR",
        "Unexpected notification type.",
      );
    }

    return notification;
  });

  const last =
    items[items.length - 1];

  const nextCursor =
    hasMore && last !== undefined
      ? encodeNotificationCursor({
          version: 1,

          recipientUserId:
            actorUserId,

          createdAt:
            last.createdAt,

          notificationId:
            last.id,

          unreadOnly:
            options.unreadOnly,

          type:
            options.type ?? null,
        })
      : null;

  return {
    items,
    nextCursor,
  };
}

export async function getOwnedNotificationUnreadCount(
  actorUserId: string,
): Promise<NotificationUnreadCount> {
  await assertRelationshipRevocationAccount(
    actorUserId,
  );

  const snapshot =
    await userNotificationsAdminRef(
      actorUserId,
    )
      .where("readAt", "==", null)
      .count()
      .get();

  return notificationUnreadCountSchema.parse({
    unreadCount:
      snapshot.data().count,
  });
}
