import "server-only";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  userNotificationAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  assertRelationshipRevocationAccount,
} from "@/features/relationship/server/identity/revocationIdentity";

import {
  RelationshipDomainError,
} from "@/features/relationship/shared/relationshipError";

import type {
  NotificationReadStateResult,
  BulkNotificationReadStateResult,
} from "@/types/notifications/mutations";

import {
  setNotificationReadStateSchema,
  setBulkNotificationReadStateSchema,
  bulkNotificationReadStateResultSchema,
} from "@/lib/validation/notifications/mutations";

import {
  parseStoredAppNotification,
} from "./notificationIntegrity";

import {
  transitionNotificationReadState,
} from "../shared/notificationReadState";

export async function setOwnedNotificationReadState(
  actorUserId: string,
  input: unknown,
): Promise<NotificationReadStateResult> {
  const request =
    setNotificationReadStateSchema.parse(input);

  const result =
    await setBulkOwnedNotificationReadState(
      actorUserId,
      {
        notificationIds: [
          request.notificationId,
        ],

        state: request.state,
      },
    );

  const notificationResult =
    result.results[0];

  if (notificationResult === undefined) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
      "Missing notification mutation result.",
    );
  }

  return notificationResult;
}

export async function setBulkOwnedNotificationReadState(
  actorUserId: string,
  input: unknown,
): Promise<BulkNotificationReadStateResult> {
  const request =
    setBulkNotificationReadStateSchema.parse(
      input,
    );

  await assertRelationshipRevocationAccount(
    actorUserId,
  );

  const references =
    request.notificationIds.map(
      (notificationId) =>
        userNotificationAdminRef(
          actorUserId,
          notificationId,
        ),
    );

  return getFirebaseAdminFirestore()
    .runTransaction(async (transaction) => {
      const snapshots =
        await transaction.getAll(
          ...references,
        );

      const now =
        new Date().toISOString();

      const transitions =
        snapshots.map((snapshot, index) => {
          const reference =
            references[index];

          if (
            reference === undefined ||
            snapshot.ref.path !== reference.path
          ) {
            throw new RelationshipDomainError(
              "INTEGRITY_ERROR",
              "Unexpected notification snapshot.",
            );
          }

          if (!snapshot.exists) {
            throw new RelationshipDomainError(
              "NOT_FOUND",
            );
          }

          const notification =
            parseStoredAppNotification(
              snapshot.data(),
              actorUserId,
              snapshot.id,
            );

          const transition =
            transitionNotificationReadState(
              notification,
              actorUserId,
              request.state,
              now,
            );

          return {
            reference,
            transition,
          };
        });

      const results =
        transitions.map(
          ({ transition }) =>
            transition.result,
        );

      const result =
        bulkNotificationReadStateResultSchema.parse({
          results,

          changedCount:
            results.filter(
              (item) => item.changed,
            ).length,
        });

      /*
       * All reads and validation are complete.
       *
       * Only readAt may be modified.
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
