import "server-only";

import {
  FieldPath,
} from "firebase-admin/firestore";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  userNotificationsAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  assertRelationshipRevocationAccount,
} from "@/features/relationship/server/identity/revocationIdentity";

import {
  RelationshipDomainError,
} from "@/features/relationship/shared/relationshipError";

import type {
  MarkAllNotificationsReadResult,
} from "@/types/notifications/mutations";

import {
  markAllNotificationsReadSchema,
  markAllNotificationsReadResultSchema,
} from "@/lib/validation/notifications/mutations";

import {
  parseStoredAppNotification,
} from "./notificationIntegrity";

import {
  transitionNotificationReadState,
} from "../shared/notificationReadState";

export const MARK_ALL_NOTIFICATION_BATCH_SIZE = 100;

export async function markAllOwnedNotificationsRead(
  actorUserId: string,
  input: unknown = {},
): Promise<MarkAllNotificationsReadResult> {
  const request =
    markAllNotificationsReadSchema.parse(input);

  await assertRelationshipRevocationAccount(
    actorUserId,
  );

  const now =
    new Date().toISOString();

  const cutoff =
    request.cutoff ?? now;

  if (
    Date.parse(cutoff) > Date.parse(now)
  ) {
    throw new RelationshipDomainError(
      "VALIDATION_FAILED",
      "Notification cutoff cannot be in the future.",
    );
  }

  const canonicalCutoff =
    new Date(cutoff).toISOString();

  const query =
    userNotificationsAdminRef(actorUserId)
      .where("readAt", "==", null)
      .where("createdAt", "<=", canonicalCutoff)
      .orderBy("createdAt", "desc")
      .orderBy(FieldPath.documentId(), "desc")
      .limit(
        MARK_ALL_NOTIFICATION_BATCH_SIZE + 1,
      );

  return getFirebaseAdminFirestore()
    .runTransaction(async (transaction) => {
      const snapshot =
        await transaction.get(query);

      const hasMore =
        snapshot.docs.length >
          MARK_ALL_NOTIFICATION_BATCH_SIZE;

      const documents =
        snapshot.docs.slice(
          0,
          MARK_ALL_NOTIFICATION_BATCH_SIZE,
        );

      const transitions =
        documents.map((document) => {
          const notification =
            parseStoredAppNotification(
              document.data(),
              actorUserId,
              document.id,
            );

          if (
            notification.readAt !== null ||
            Date.parse(notification.createdAt) >
              Date.parse(canonicalCutoff)
          ) {
            throw new RelationshipDomainError(
              "INTEGRITY_ERROR",
              "Unexpected notification in mark-all query.",
            );
          }

          return {
            reference: document.ref,

            transition:
              transitionNotificationReadState(
                notification,
                actorUserId,
                "read",
                now,
              ),
          };
        });

      const changedCount =
        transitions.filter(
          ({ transition }) =>
            transition.result.changed,
        ).length;

      const result =
        markAllNotificationsReadResultSchema.parse({
          changedCount,
          hasMore,
          cutoff: canonicalCutoff,
        });

      /*
       * All reads are complete.
       */
      for (
        const { reference, transition }
        of transitions
      ) {
        if (transition.result.changed) {
          transaction.update(
            reference,
            {
              readAt:
                transition.result.readAt,
            },
          );
        }
      }

      return result;
    });
}
