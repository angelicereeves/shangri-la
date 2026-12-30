import type {
  AppNotification,
} from "@/types/notifications/notifications";

import type {
  NotificationReadState,
  NotificationReadStateResult,
} from "@/types/notifications/mutations";

import {
  notificationReadStateSchema,
} from "@/lib/validation/notifications/mutations";

import {
  appNotificationSchema,
} from "@/lib/validation/notifications/notifications";

import {
  RelationshipDomainError,
} from "@/features/relationship/shared/relationshipError";

import { z } from "zod";

export interface NotificationReadStateTransition {
  readonly notification: AppNotification;

  readonly result:
    NotificationReadStateResult;
}

export function transitionNotificationReadState(
  current: AppNotification,
  actorUserId: string,
  requestedState: NotificationReadState,
  now: string,
): NotificationReadStateTransition {
  if (
    current.recipientUserId !== actorUserId
  ) {
    throw new RelationshipDomainError(
      "PERMISSION_DENIED",
    );
  }

  const state =
    notificationReadStateSchema.parse(
      requestedState,
    );

  const timestamp =
    z.string().datetime().parse(now);

  const currentlyRead =
    current.readAt !== null;

  const shouldBeRead =
    state === "read";

  if (currentlyRead === shouldBeRead) {
    return {
      notification: current,

      result: {
        notificationId: current.id,
        readAt: current.readAt,
        changed: false,
      },
    };
  }

  const readAt =
    shouldBeRead
      ? new Date(
          Math.max(
            Date.parse(timestamp),
            Date.parse(current.createdAt),
          ),
        ).toISOString()
      : null;

  const notification =
    appNotificationSchema.parse({
      ...current,
      readAt,
    });

  return {
    notification,

    result: {
      notificationId: notification.id,
      readAt: notification.readAt,
      changed: true,
    },
  };
}
