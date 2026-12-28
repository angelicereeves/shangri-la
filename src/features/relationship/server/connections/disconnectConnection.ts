import "server-only";

import {
  runTransactionWithOptionalNotifications,
} from "@/features/notifications/server/optionalNotificationTransaction";

import {
  buildConnectionDisconnectedNotificationEvent,
} from "@/features/notifications/server/relationshipNotificationEvents";

import { z } from "zod";

import {
  relationshipConnectionAdminRef,
  relationshipConnectionPairAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  relationshipIdentifierSchema,
} from "@/lib/validation/relationship/connections";

import {
  assertRelationshipRevocationAccount,
} from "../identity/revocationIdentity";

import {
  assertConnectionParticipant,
  disconnectConnection,
} from "../../shared/connectionPolicy";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  createConnectionPairId,
} from "./connectionPair";

import {
  parseStoredConnection,
  parseStoredConnectionPair,
} from "./connectionIntegrity";

import {
  connectionPairSchema,
} from "../invitations/invitationGuards";

export const disconnectConnectionSchema = z
  .object({
    connectionId:
      relationshipIdentifierSchema,
  })
  .strict();

export interface DisconnectConnectionResult {
  readonly connectionId: string;
  readonly disconnected: true;
  readonly disconnectedAt: string;
}

export async function disconnectOwnedConnection(
  actorUserId: string,
  input: unknown,
): Promise<DisconnectConnectionResult> {
  const request =
    disconnectConnectionSchema.parse(input);

  await assertRelationshipRevocationAccount(actorUserId);

  const reference =
    relationshipConnectionAdminRef(
      request.connectionId,
    );

  return runTransactionWithOptionalNotifications(
    async (transaction, queueNotification) => {
      const snapshot =
        await transaction.get(reference);

      if (!snapshot.exists) {
        throw new RelationshipDomainError(
          "NOT_FOUND",
        );
      }

      const current =
        parseStoredConnection(
          snapshot.data(),
          request.connectionId,
        );

      assertConnectionParticipant(
        current,
        actorUserId,
      );

      /*
       * Repeated disconnection is safe.
       *
       * Do not modify the pair index because a new
       * connection may have since been established.
       */
      if (
        current.status === "disconnected"
      ) {
        if (current.disconnectedAt === null) {
          throw new RelationshipDomainError(
            "INTEGRITY_ERROR",
          );
        }

        return {
          connectionId: current.id,
          disconnected: true,
          disconnectedAt:
            current.disconnectedAt,
        };
      }

      const pairId =
        createConnectionPairId(
          ...current.participantUserIds,
        );

      const pairReference =
        relationshipConnectionPairAdminRef(
          pairId,
        );

      const pairSnapshot =
        await transaction.get(pairReference);

      const pair =
        parseStoredConnectionPair(
          pairSnapshot.data(),
          pairId,
          current.participantUserIds,
        );

      if (
        pair.activeConnectionId !== current.id
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
        );
      }

      const now = new Date(
        Math.max(
          Date.now(),
          Date.parse(current.updatedAt),
          Date.parse(pair.updatedAt),
        ),
      ).toISOString();

      const candidate =
        disconnectConnection(
          current,
          actorUserId,
          now,
        );

      if (
        candidate.disconnectedAt === null
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
        );
      }

      const notification =
          buildConnectionDisconnectedNotificationEvent(
            candidate,
        );

      transaction.set(reference, candidate);

      transaction.set(
        pairReference,
        connectionPairSchema.parse({
          ...pair,
          activeConnectionId: null,
          updatedAt: now,
        }),
      );

      queueNotification(notification);

      return {
        connectionId: candidate.id,
        disconnected: true,
        disconnectedAt:
          candidate.disconnectedAt,
      };
    },
  );
}
