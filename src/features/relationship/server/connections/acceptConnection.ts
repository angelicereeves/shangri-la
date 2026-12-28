import "server-only";

import {
  runTransactionWithOptionalNotifications,
} from "@/features/notifications/server/optionalNotificationTransaction";

import {
  buildInvitationAcceptedNotificationEvent,
} from "@/features/notifications/server/relationshipNotificationEvents";

import {
  relationshipRecordAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  parseStoredRelationshipRecord,
} from "../records/recordIntegrity";


import { randomUUID } from "node:crypto";

import {
  relationshipInvitationAdminRef,
  relationshipInvitationPairAdminRef,
  relationshipConnectionAdminRef,
  relationshipConnectionPairAdminRef,
  relationshipConnectionCodeAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  acceptInvitationSchema,
} from "@/lib/validation/relationship/invitations";

import {
  resolveRelationshipAccount,
} from "../identity/accountResolution";

import {
  canonicalConnectionParticipants,
  buildAcceptedConnectionCandidate,
  assertActiveConnection,
} from "../../shared/connectionPolicy";

import {
  acceptInvitationCandidate,
  effectiveInvitationStatus,
} from "../../shared/invitationPolicy";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  createConnectionPairId,
} from "./connectionPair";

import {
  parseStoredInvitation,
  parseStoredInvitationPair,
  parseStoredConnectionCode,
  invitationPairSchema,
} from "../invitations/invitationIntegrity";

import {
  assertNoActiveConnection,
  assertRecipientAllowsRequests,
  connectionPairSchema,
} from "../invitations/invitationGuards";

import {
  parseStoredConnection,
  parseStoredConnectionPair,
} from "./connectionIntegrity";

import {
  prepareRelationshipLink,
  writePreparedRelationshipLink,
} from "./relationshipLinking";

export interface AcceptedConnectionResult {
  readonly connectionId: string;
  readonly relationshipId: string;
}

export async function acceptReceivedInvitation(
  actorUserId: string,
  input: unknown,
): Promise<AcceptedConnectionResult> {
  const request =
    acceptInvitationSchema.parse(input);

  await resolveRelationshipAccount(actorUserId);

  const invitationReference =
    relationshipInvitationAdminRef(
      request.invitationId,
    );

  const initialSnapshot =
    await invitationReference.get();

  if (!initialSnapshot.exists) {
    throw new RelationshipDomainError(
      "NOT_FOUND",
    );
  }

  const initialInvitation =
    parseStoredInvitation(
      initialSnapshot.data(),
      request.invitationId,
    );

  if (
    initialInvitation.recipientUserId !==
    actorUserId
  ) {
    throw new RelationshipDomainError(
      "PERMISSION_DENIED",
    );
  }

  await resolveRelationshipAccount(
    initialInvitation.senderUserId,
  );

  const newConnectionId = randomUUID();

  return runTransactionWithOptionalNotifications(
    async (transaction, queueNotification) => {
      const snapshot =
        await transaction.get(
          invitationReference,
        );

      if (!snapshot.exists) {
        throw new RelationshipDomainError(
          "NOT_FOUND",
        );
      }

      const current =
        parseStoredInvitation(
          snapshot.data(),
          request.invitationId,
        );

      if (
        current.recipientUserId !== actorUserId
      ) {
        throw new RelationshipDomainError(
          "PERMISSION_DENIED",
        );
      }

      if (
        current.senderUserId !==
          initialInvitation.senderUserId ||
        current.method !==
          initialInvitation.method
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
        );
      }

      const participants =
        canonicalConnectionParticipants(
          current.senderUserId,
          current.recipientUserId,
        );

      const pairId =
        createConnectionPairId(
          ...participants,
        );

      const connectionPairReference =
        relationshipConnectionPairAdminRef(
          pairId,
        );

      /*
       * Safe replay of an already accepted invitation.
       *
       * Never create a second connection or reactivate
       * a disconnected connection during a retry.
       */
      if (current.status === "accepted") {

        // Verify both linked relationship records before replay.
        if (
          current.connectionId === null ||
          current.senderRelationshipId === null ||
          current.recipientRelationshipId === null
        ) {
          throw new RelationshipDomainError("INTEGRITY_ERROR");
        }

        const senderRecordSnapshot = await transaction.get(
          relationshipRecordAdminRef(
            current.senderUserId,
            current.senderRelationshipId,
          ),
        );

        const recipientRecordSnapshot = await transaction.get(
          relationshipRecordAdminRef(
            current.recipientUserId,
            current.recipientRelationshipId,
          ),
        );

        const senderRecord = parseStoredRelationshipRecord(
          senderRecordSnapshot.data(),
          current.senderUserId,
          current.senderRelationshipId,
        );

        const recipientRecord = parseStoredRelationshipRecord(
          recipientRecordSnapshot.data(),
          current.recipientUserId,
          current.recipientRelationshipId,
        );

        if (
          senderRecord.connectionId !== current.connectionId ||
          recipientRecord.connectionId !== current.connectionId
        ) {
          throw new RelationshipDomainError("INTEGRITY_ERROR");
        }

        if (
          current.connectionId === null ||
          current.recipientRelationshipId === null
        ) {
          throw new RelationshipDomainError(
            "INTEGRITY_ERROR",
          );
        }

        const connectionSnapshot =
          await transaction.get(
            relationshipConnectionAdminRef(
              current.connectionId,
            ),
          );

        const connection =
          parseStoredConnection(
            connectionSnapshot.data(),
            current.connectionId,
          );

        if (
          connection.invitationId !== current.id ||
          connection.initiatedByUserId !==
            current.senderUserId ||
          connection.acceptedByUserId !==
            current.recipientUserId
        ) {
          throw new RelationshipDomainError(
            "INTEGRITY_ERROR",
          );
        }

        assertActiveConnection(
          connection,
          actorUserId,
        );

        const pairSnapshot =
          await transaction.get(
            connectionPairReference,
          );

        const pair =
          parseStoredConnectionPair(
            pairSnapshot.data(),
            pairId,
            participants,
          );

        if (
          pair.activeConnectionId !==
          connection.id
        ) {
          throw new RelationshipDomainError(
            "INTEGRITY_ERROR",
          );
        }

        if (
          request.relationshipId !== null &&
          request.relationshipId !==
            current.recipientRelationshipId
        ) {
          throw new RelationshipDomainError(
            "CONFLICT",
          );
        }

        return {
          connectionId: connection.id,
          relationshipId:
            current.recipientRelationshipId,
        };
      }

      const now = new Date(
        Math.max(
          Date.now(),
          Date.parse(current.updatedAt),
        ),
      ).toISOString();

      if (
        effectiveInvitationStatus(
          current,
          now,
        ) !== "pending"
      ) {
        throw new RelationshipDomainError(
          "CONNECTION_UNAVAILABLE",
        );
      }

      await assertRecipientAllowsRequests(
        transaction,
        actorUserId,
      );

      const invitationPairReference =
        relationshipInvitationPairAdminRef(
          pairId,
        );

      const invitationPairSnapshot =
        await transaction.get(
          invitationPairReference,
        );

      const invitationPair =
        parseStoredInvitationPair(
          invitationPairSnapshot.data(),
          pairId,
          participants,
        );

      if (
        invitationPair.pendingInvitationId !==
        current.id
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
        );
      }

      await assertNoActiveConnection(
        transaction,
        current.senderUserId,
        current.recipientUserId,
      );

      /*
       * A code invitation must correspond to an
       * authentic, successfully redeemed code.
       */
      if (current.method === "code") {
        if (current.connectionCodeId === null) {
          throw new RelationshipDomainError(
            "INTEGRITY_ERROR",
          );
        }

        const codeSnapshot =
          await transaction.get(
            relationshipConnectionCodeAdminRef(
              current.connectionCodeId,
            ),
          );

        const code =
          parseStoredConnectionCode(
            codeSnapshot.data(),
            current.connectionCodeId,
          );

        if (
          code.status !== "redeemed" ||
          code.invitationId !== current.id ||
          code.creatorUserId !==
            current.recipientUserId ||
          code.redeemedByUserId !==
            current.senderUserId
        ) {
          throw new RelationshipDomainError(
            "INTEGRITY_ERROR",
          );
        }
      }

      const recipientRelationshipId =
        request.relationshipId ??
        current.recipientRelationshipId;

      const senderLink =
        await prepareRelationshipLink(
          transaction,
          {
            ownerUserId:
              current.senderUserId,
            relationshipId:
              current.senderRelationshipId,
            connectionId: newConnectionId,
            now,
          },
        );

      const recipientLink =
        await prepareRelationshipLink(
          transaction,
          {
            ownerUserId: actorUserId,
            relationshipId:
              recipientRelationshipId,
            connectionId: newConnectionId,
            now,
          },
        );

      const connection =
        buildAcceptedConnectionCandidate({
          id: newConnectionId,
          invitationId: current.id,
          initiatedByUserId:
            current.senderUserId,
          acceptedByUserId: actorUserId,
          now,
        });

      const acceptedInvitation =
        acceptInvitationCandidate(
          current,
          actorUserId,
          connection.id,
          recipientLink.record.id,
          now,
        );

      const finalInvitation = {
        ...acceptedInvitation,
        senderRelationshipId:
          senderLink.record.id,
      };

      const notification =
          buildInvitationAcceptedNotificationEvent(
            parseStoredInvitation(
            finalInvitation,
            current.id,
          ),
          connection,
        );

      /*
       * All transaction reads are complete.
       * Begin atomic persistence.
       */

      transaction.create(
        relationshipConnectionAdminRef(
          connection.id,
        ),
        connection,
      );

      writePreparedRelationshipLink(
        transaction,
        senderLink,
      );

      writePreparedRelationshipLink(
        transaction,
        recipientLink,
      );

      transaction.set(
        invitationReference,
        parseStoredInvitation(
          finalInvitation,
          current.id,
        ),
      );

      transaction.set(
        connectionPairReference,
        connectionPairSchema.parse({
          id: pairId,
          participantUserIds: participants,
          activeConnectionId: connection.id,
          updatedAt: now,
        }),
      );

      transaction.set(
        invitationPairReference,
        invitationPairSchema.parse({
          ...invitationPair,
          pendingInvitationId: null,
          updatedAt: now,
        }),
      );

      queueNotification(notification);

      return {
        connectionId: connection.id,
        relationshipId:
          recipientLink.record.id,
      };
    },
  );
}
