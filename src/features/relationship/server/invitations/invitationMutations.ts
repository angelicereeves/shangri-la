import "server-only";

import {
  runTransactionWithOptionalNotifications,
} from "@/features/notifications/server/optionalNotificationTransaction";

import {
  buildInvitationReceivedNotificationEvent,
} from "@/features/notifications/server/relationshipNotificationEvents";

import type {
  EmailInvitationSubmissionResult,
} from "@/types/relationship/emailInvitationReceipts";

import {
  emailInvitationReceiptAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  buildEmailInvitationReceipt,
} from "./emailInvitationReceiptPolicy";


import { randomUUID } from "node:crypto";

import type {
  Transaction,
} from "firebase-admin/firestore";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  relationshipInvitationAdminRef,
  relationshipInvitationPairAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  sendEmailInvitationSchema,
  resolveInvitationSchema,
} from "@/lib/validation/relationship/invitations";

import type {
  RelationshipInvitation,
} from "@/types/relationship/invitations";

import {
  resolveEmailInvitationCandidate,
  resolveRelationshipAccount,
} from "../identity/accountResolution";

import {
  buildInvitationCandidate,
  cancelInvitation,
  declineInvitation,
  assertInvitationParticipant,
  effectiveInvitationStatus,
  expireInvitation,
} from "../../shared/invitationPolicy";

import {
  canonicalConnectionParticipants,
} from "../../shared/connectionPolicy";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  createConnectionPairId,
} from "../connections/connectionPair";

import {
  parseStoredInvitation,
  parseStoredInvitationPair,
  invitationPairSchema,
} from "./invitationIntegrity";

import {
  assertLinkableRelationship,
  assertRecipientAllowsRequests,
  prepareInvitationSlot,
} from "./invitationGuards";

import type {
  InvitationSlot,
} from "./invitationGuards";

export function writePreparedInvitation(
  transaction: Transaction,
  invitation: RelationshipInvitation,
  slot: InvitationSlot,
): void {
  const participants =
    canonicalConnectionParticipants(
      invitation.senderUserId,
      invitation.recipientUserId,
    );

  if (
    invitation.status !== "pending" ||
    participants[0] !== slot.participants[0] ||
    participants[1] !== slot.participants[1] ||
    slot.pairId !== createConnectionPairId(
      ...participants,
    )
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  if (slot.expiredInvitation !== null) {
    transaction.set(
      relationshipInvitationAdminRef(
        slot.expiredInvitation.id,
      ),
      slot.expiredInvitation,
    );
  }

  transaction.create(
    relationshipInvitationAdminRef(invitation.id),
    invitation,
  );

  transaction.set(
    relationshipInvitationPairAdminRef(
      slot.pairId,
    ),
    invitationPairSchema.parse({
      id: slot.pairId,
      participantUserIds: slot.participants,
      pendingInvitationId: invitation.id,
      updatedAt: invitation.updatedAt,
    }),
  );
}

export async function sendEmailInvitation(
  actorUserId: string,
  input: unknown,
): Promise<EmailInvitationSubmissionResult> {
  const request =
    sendEmailInvitationSchema.parse(input);

  await resolveRelationshipAccount(actorUserId);

  const database =
    getFirebaseAdminFirestore();

  await database.runTransaction(
    async (transaction) => {
      await assertLinkableRelationship(
        transaction,
        actorUserId,
        request.relationshipId,
      );
    },
  );

  const target =
    await resolveEmailInvitationCandidate(
      actorUserId,
      request.email,
    );

  const receiptId = randomUUID();
  const invitationId = randomUUID();

  const receiptReference =
    emailInvitationReceiptAdminRef(
      actorUserId,
      receiptId,
    );

  return runTransactionWithOptionalNotifications(
    async (transaction, queueNotification) => {
      const now = new Date().toISOString();

      await assertLinkableRelationship(
        transaction,
        actorUserId,
        request.relationshipId,
      );

      let slot: InvitationSlot | null = null;

      if (target !== null) {
        let recipientAllowsRequests = true;

        try {
          await assertRecipientAllowsRequests(
            transaction,
            target.userId,
          );
        } catch (error) {
          if (
            !(error instanceof RelationshipDomainError) ||
            error.code !== "CONNECTION_UNAVAILABLE"
          ) {
            throw error;
          }

          recipientAllowsRequests = false;
        }

        if (recipientAllowsRequests) {
          /*
           * Do not catch prepareInvitationSlot: its
           * CONNECTION_UNAVAILABLE result is the authoritative
           * duplicate-pending or active-connection guard.
           */
          slot = await prepareInvitationSlot(
            transaction,
            actorUserId,
            target.userId,
            now,
          );
        }
      }

      const receipt =
        buildEmailInvitationReceipt({
          id: receiptId,
          ownerUserId: actorUserId,
          email: request.email,
          relationshipId: request.relationshipId,
          invitationId:
            slot !== null ? invitationId : null,
          now,
        });

      if (slot !== null && target !== null) {
        const invitation =
          buildInvitationCandidate({
            id: invitationId,
            senderUserId: actorUserId,
            recipientUserId: target.userId,
            senderRelationshipId:
              request.relationshipId,
            method: "email",
            now,
          });

        const notification =
          buildInvitationReceivedNotificationEvent(
            invitation,
          );

        writePreparedInvitation(
          transaction,
          invitation,
          slot,
        );

        queueNotification(notification);
      }

      transaction.create(
        receiptReference,
        receipt,
      );

      return {
        submitted: true,
        receiptId: receipt.id,
        expiresAt: receipt.expiresAt,
      };
    },
  );
}

async function resolvePendingInvitation(
  actorUserId: string,
  input: unknown,
  action: "cancel" | "decline",
): Promise<RelationshipInvitation> {
  const request =
    resolveInvitationSchema.parse(input);

  await resolveRelationshipAccount(actorUserId);

  const database =
    getFirebaseAdminFirestore();

  const reference =
    relationshipInvitationAdminRef(
      request.invitationId,
    );

  return database.runTransaction(
    async (transaction) => {
      const snapshot =
        await transaction.get(reference);

      if (!snapshot.exists) {
        throw new RelationshipDomainError(
          "NOT_FOUND",
        );
      }

      const current = parseStoredInvitation(
        snapshot.data(),
        request.invitationId,
      );

      assertInvitationParticipant(
        current,
        actorUserId,
      );

      const expectedActor =
        action === "cancel"
          ? current.senderUserId
          : current.recipientUserId;

      if (actorUserId !== expectedActor) {
        throw new RelationshipDomainError(
          "PERMISSION_DENIED",
        );
      }

      // Email invitations must be cancelled through their receipt.
      if (
        action === "cancel" &&
        current.method === "email"
      ) {
        throw new RelationshipDomainError(
          "NOT_FOUND",
        );
      }

      const expectedStatus =
        action === "cancel"
          ? "cancelled"
          : "declined";

      if (current.status === expectedStatus) {
        return current;
      }

      if (current.status !== "pending") {
        throw new RelationshipDomainError(
          "CONNECTION_UNAVAILABLE",
        );
      }

      const now = new Date(
        Math.max(
          Date.now(),
          Date.parse(current.updatedAt),
        ),
      ).toISOString();

      const participants =
        canonicalConnectionParticipants(
          current.senderUserId,
          current.recipientUserId,
        );

      const pairId = createConnectionPairId(
        ...participants,
      );

      const pairReference =
        relationshipInvitationPairAdminRef(
          pairId,
        );

      const pairSnapshot =
        await transaction.get(pairReference);

      if (!pairSnapshot.exists) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
        );
      }

      const pair = parseStoredInvitationPair(
        pairSnapshot.data(),
        pairId,
        participants,
      );

      if (
        pair.pendingInvitationId !== current.id
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
        );
      }

      const candidate =
        effectiveInvitationStatus(
          current,
          now,
        ) === "expired"
          ? expireInvitation(current, now)
          : action === "cancel"
            ? cancelInvitation(
                current,
                actorUserId,
                now,
              )
            : declineInvitation(
                current,
                actorUserId,
                now,
              );

      transaction.set(reference, candidate);

      transaction.set(
        pairReference,
        invitationPairSchema.parse({
          ...pair,
          pendingInvitationId: null,
          updatedAt: now,
        }),
      );

      return candidate;
    },
  );
}

export function cancelOwnedInvitation(
  actorUserId: string,
  input: unknown,
): Promise<RelationshipInvitation> {
  return resolvePendingInvitation(
    actorUserId,
    input,
    "cancel",
  );
}

export function declineReceivedInvitation(
  actorUserId: string,
  input: unknown,
): Promise<RelationshipInvitation> {
  return resolvePendingInvitation(
    actorUserId,
    input,
    "decline",
  );
}
