import "server-only";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  emailInvitationReceiptAdminRef,
  relationshipInvitationAdminRef,
  relationshipInvitationPairAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  cancelEmailInvitationReceiptSchema,
} from "@/lib/validation/relationship/emailInvitationReceipts";

import type {
  EmailInvitationReceiptView,
} from "@/types/relationship/emailInvitationReceipts";

import {
  assertRelationshipRevocationAccount,
} from "../identity/revocationIdentity";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  cancelInvitation,
} from "../../shared/invitationPolicy";

import {
  canonicalConnectionParticipants,
} from "../../shared/connectionPolicy";

import {
  createConnectionPairId,
} from "../connections/connectionPair";

import {
  parseStoredInvitation,
  parseStoredInvitationPair,
  invitationPairSchema,
} from "./invitationIntegrity";

import {
  parseStoredEmailInvitationReceipt,
  cancelEmailInvitationReceiptCandidate,
  projectEmailInvitationReceipt,
} from "./emailInvitationReceiptPolicy";

export async function cancelOwnedEmailInvitationReceipt(
  actorUserId: string,
  input: unknown,
): Promise<EmailInvitationReceiptView> {
  const request =
    cancelEmailInvitationReceiptSchema.parse(input);

  await assertRelationshipRevocationAccount(
    actorUserId,
  );

  const database =
    getFirebaseAdminFirestore();

  const reference =
    emailInvitationReceiptAdminRef(
      actorUserId,
      request.receiptId,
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

      const receipt =
        parseStoredEmailInvitationReceipt(
          snapshot.data(),
          actorUserId,
          request.receiptId,
        );

      const invitationReference =
        receipt.invitationId === null
          ? null
          : relationshipInvitationAdminRef(
              receipt.invitationId,
            );

      const invitation =
        invitationReference === null
          ? null
          : parseStoredInvitation(
              (
                await transaction.get(
                  invitationReference,
                )
              ).data(),
              invitationReference.id,
            );

      const now = new Date(
        Math.max(
          Date.now(),
          Date.parse(receipt.createdAt),
          invitation === null
            ? 0
            : Date.parse(invitation.updatedAt),
        ),
      ).toISOString();

      const candidate =
        cancelEmailInvitationReceiptCandidate(
          receipt,
          invitation,
          actorUserId,
          now,
        );

      if (candidate === receipt) {
        return projectEmailInvitationReceipt(
          receipt,
          invitation,
          actorUserId,
          now,
        );
      }

      let finalInvitation = invitation;

      if (
        invitation !== null &&
        invitationReference !== null &&
        invitation.status === "pending"
      ) {
        const participants =
          canonicalConnectionParticipants(
            invitation.senderUserId,
            invitation.recipientUserId,
          );

        const pairId =
          createConnectionPairId(...participants);

        const pairReference =
          relationshipInvitationPairAdminRef(
            pairId,
          );

        const pairSnapshot =
          await transaction.get(pairReference);

        const pair =
          parseStoredInvitationPair(
            pairSnapshot.data(),
            pairId,
            participants,
          );

        if (
          pair.pendingInvitationId !==
          invitation.id
        ) {
          throw new RelationshipDomainError(
            "INTEGRITY_ERROR",
          );
        }

        finalInvitation =
          cancelInvitation(
            invitation,
            actorUserId,
            now,
          );

        transaction.set(
          invitationReference,
          finalInvitation,
        );

        transaction.set(
          pairReference,
          invitationPairSchema.parse({
            ...pair,
            pendingInvitationId: null,
            updatedAt: now,
          }),
        );
      }

      const result =
        projectEmailInvitationReceipt(
          candidate,
          finalInvitation,
          actorUserId,
          now,
        );

      transaction.set(reference, candidate);

      return result;
    },
  );
}
