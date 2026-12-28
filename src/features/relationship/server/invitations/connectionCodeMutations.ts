import "server-only";

import {
  runTransactionWithOptionalNotifications,
} from "@/features/notifications/server/optionalNotificationTransaction";

import {
  buildInvitationReceivedNotificationEvent,
} from "@/features/notifications/server/relationshipNotificationEvents";

import { randomUUID } from "node:crypto";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  relationshipConnectionCodeAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  generateConnectionCodeSchema,
  redeemConnectionCodeSchema,
} from "@/lib/validation/relationship/invitations";

import {
  resolveRelationshipAccount,
} from "../identity/accountResolution";

import {
  assertDistinctRelationshipAccounts,
} from "../../shared/identityPolicy";

import {
  buildInvitationCandidate,
} from "../../shared/invitationPolicy";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  generateConnectionCodeCandidate,
  digestConnectionCode,
  redeemConnectionCodeCandidate,
  revokeConnectionCode,
  expireConnectionCode,
  effectiveConnectionCodeStatus,
} from "./connectionCodePolicy";

import {
  parseStoredConnectionCode,
} from "./invitationIntegrity";

import {
  assertLinkableRelationship,
  assertRecipientAllowsRequests,
  prepareInvitationSlot,
} from "./invitationGuards";

import {
  writePreparedInvitation,
} from "./invitationMutations";

export interface GeneratedConnectionCode {
  readonly code: string;
  readonly expiresAt: string;
}

export async function generateOwnedConnectionCode(
  actorUserId: string,
  input: unknown,
): Promise<GeneratedConnectionCode> {
  const request =
    generateConnectionCodeSchema.parse(input);

  await resolveRelationshipAccount(actorUserId);

  const database =
    getFirebaseAdminFirestore();

  return database.runTransaction(
    async (transaction) => {
      await assertRecipientAllowsRequests(
        transaction,
        actorUserId,
      );

      await assertLinkableRelationship(
        transaction,
        actorUserId,
        request.relationshipId,
      );

      const candidate =
        generateConnectionCodeCandidate({
          creatorUserId: actorUserId,
          creatorRelationshipId:
            request.relationshipId,
          now: new Date().toISOString(),
        });

      transaction.create(
        relationshipConnectionCodeAdminRef(
          candidate.record.id,
        ),
        candidate.record,
      );

      return {
        code: candidate.plaintext,
        expiresAt: candidate.record.expiresAt,
      };
    },
  );
}

export async function redeemOwnedConnectionCode(
  actorUserId: string,
  input: unknown,
): Promise<{ submitted: true }> {
  const request =
    redeemConnectionCodeSchema.parse(input);

  await resolveRelationshipAccount(actorUserId);

  const digest =
    digestConnectionCode(request.code);

  const reference =
    relationshipConnectionCodeAdminRef(digest);

  const initialSnapshot =
    await reference.get();

  if (!initialSnapshot.exists) {
    throw new RelationshipDomainError(
      "CONNECTION_UNAVAILABLE",
    );
  }

  const initialCode =
    parseStoredConnectionCode(
      initialSnapshot.data(),
      digest,
    );

  assertDistinctRelationshipAccounts(
    actorUserId,
    initialCode.creatorUserId,
  );

  await resolveRelationshipAccount(
    initialCode.creatorUserId,
  );

  const invitationId = randomUUID();

  await runTransactionWithOptionalNotifications(
    async (transaction, queueNotification) => {
      const snapshot =
        await transaction.get(reference);

      if (!snapshot.exists) {
        throw new RelationshipDomainError(
          "CONNECTION_UNAVAILABLE",
        );
      }

      const current =
        parseStoredConnectionCode(
          snapshot.data(),
          digest,
        );

      if (
        current.creatorUserId !==
        initialCode.creatorUserId
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
        );
      }

      const now = new Date().toISOString();

      const redeemed =
        redeemConnectionCodeCandidate(
          current,
          actorUserId,
          invitationId,
          now,
        );

      await assertRecipientAllowsRequests(
        transaction,
        current.creatorUserId,
      );

      await assertLinkableRelationship(
        transaction,
        actorUserId,
        request.relationshipId,
      );

      await assertLinkableRelationship(
        transaction,
        current.creatorUserId,
        current.creatorRelationshipId,
      );

      const slot =
        await prepareInvitationSlot(
          transaction,
          actorUserId,
          current.creatorUserId,
          now,
        );

      const invitation =
        buildInvitationCandidate({
          id: invitationId,

          senderUserId: actorUserId,
          recipientUserId:
            current.creatorUserId,

          senderRelationshipId:
            request.relationshipId,

          recipientRelationshipId:
            current.creatorRelationshipId,

          method: "code",
          connectionCodeId: current.id,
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

      transaction.set(reference, redeemed);

      queueNotification(notification);
    },
  );

  return { submitted: true };
}

export async function revokeOwnedConnectionCode(
  actorUserId: string,
  code: string,
): Promise<{ revoked: boolean }> {
  await resolveRelationshipAccount(actorUserId);

  const digest =
    digestConnectionCode(code);

  const database =
    getFirebaseAdminFirestore();

  const reference =
    relationshipConnectionCodeAdminRef(digest);

  return database.runTransaction(
    async (transaction) => {
      const snapshot =
        await transaction.get(reference);

      if (!snapshot.exists) {
        throw new RelationshipDomainError(
          "NOT_FOUND",
        );
      }

      const current =
        parseStoredConnectionCode(
          snapshot.data(),
          digest,
        );

      if (
        current.creatorUserId !== actorUserId
      ) {
        throw new RelationshipDomainError(
          "PERMISSION_DENIED",
        );
      }

      const now = new Date(
        Math.max(
          Date.now(),
          Date.parse(current.updatedAt),
        ),
      ).toISOString();

      const candidate =
        effectiveConnectionCodeStatus(
          current,
          now,
        ) === "expired"
          ? expireConnectionCode(current, now)
          : revokeConnectionCode(
              current,
              actorUserId,
              now,
            );

      if (candidate !== current) {
        transaction.set(reference, candidate);
      }

      return {
        revoked: candidate.status === "revoked",
      };
    },
  );
}
