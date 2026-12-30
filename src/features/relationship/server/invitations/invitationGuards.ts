import "server-only";

import type {
  Transaction,
} from "firebase-admin/firestore";

import { z } from "zod";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  COLLECTIONS,
  DOCUMENTS,
} from "@/config/database";

import {
  relationshipRecordAdminRef,
  relationshipConnectionAdminRef,
  relationshipConnectionPairAdminRef,
  relationshipInvitationAdminRef,
  relationshipInvitationPairAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  relationshipConnectionSchema,
  relationshipIdentifierSchema,
} from "@/lib/validation/relationship/connections";

import {
  allowsIncomingConnectionRequests,
} from "../../shared/identityPolicy";

import {
  canonicalConnectionParticipants,
} from "../../shared/connectionPolicy";

import {
  effectiveInvitationStatus,
  expireInvitation,
} from "../../shared/invitationPolicy";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  parseStoredRelationshipRecord,
} from "../records/recordIntegrity";

import {
  createConnectionPairId,
} from "../connections/connectionPair";

import {
  parseStoredInvitation,
  parseStoredInvitationPair,
} from "./invitationIntegrity";

import type {
  RelationshipInvitation,
} from "@/types/relationship/invitations";

export const connectionPairSchema = z
  .object({
    id: relationshipIdentifierSchema,

    participantUserIds: z.tuple([
      relationshipIdentifierSchema,
      relationshipIdentifierSchema,
    ]),

    activeConnectionId:
      relationshipIdentifierSchema.nullable(),

    updatedAt: z.string().datetime(),
  })
  .strict();

export async function assertRecipientAllowsRequests(
  transaction: Transaction,
  recipientUserId: string,
): Promise<void> {
  const reference =
    getFirebaseAdminFirestore()
      .collection(COLLECTIONS.USERS)
      .doc(recipientUserId)
      .collection(COLLECTIONS.PREFERENCES)
      .doc(DOCUMENTS.GENERAL_PREFERENCES);

  const snapshot =
    await transaction.get(reference);

  if (
    !snapshot.exists ||
    !allowsIncomingConnectionRequests(
      snapshot.data(),
    )
  ) {
    throw new RelationshipDomainError(
      "CONNECTION_UNAVAILABLE",
    );
  }
}

export async function assertLinkableRelationship(
  transaction: Transaction,
  ownerUserId: string,
  relationshipId: string | null,
): Promise<void> {
  if (relationshipId === null) {
    return;
  }

  const snapshot = await transaction.get(
    relationshipRecordAdminRef(
      ownerUserId,
      relationshipId,
    ),
  );

  if (!snapshot.exists) {
    throw new RelationshipDomainError(
      "NOT_FOUND",
    );
  }

  const record =
    parseStoredRelationshipRecord(
      snapshot.data(),
      ownerUserId,
      relationshipId,
    );

  if (record.status !== "active") {
    throw new RelationshipDomainError("CONFLICT");
  }

  if (record.connectionId === null) {
    return;
  }

  const connectionSnapshot =
    await transaction.get(
      relationshipConnectionAdminRef(
        record.connectionId,
      ),
    );

  const parsed =
    relationshipConnectionSchema.safeParse(
      connectionSnapshot.data(),
    );

  if (
    !connectionSnapshot.exists ||
    !parsed.success ||
    parsed.data.id !== record.connectionId ||
    !parsed.data.participantUserIds.includes(
      ownerUserId,
    )
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  if (parsed.data.status === "connected") {
    throw new RelationshipDomainError("CONFLICT");
  }
}

export async function assertNoActiveConnection(
  transaction: Transaction,
  firstUserId: string,
  secondUserId: string,
): Promise<void> {
  const participants =
    canonicalConnectionParticipants(
      firstUserId,
      secondUserId,
    );

  const pairId = createConnectionPairId(
    firstUserId,
    secondUserId,
  );

  const snapshot = await transaction.get(
    relationshipConnectionPairAdminRef(pairId),
  );

  if (!snapshot.exists) {
    return;
  }

  const parsed = connectionPairSchema.safeParse(
    snapshot.data(),
  );

  if (
    !parsed.success ||
    parsed.data.id !== pairId ||
    parsed.data.participantUserIds[0] !==
      participants[0] ||
    parsed.data.participantUserIds[1] !==
      participants[1]
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  const connectionId =
    parsed.data.activeConnectionId;

  if (connectionId === null) {
    return;
  }

  const connectionSnapshot =
    await transaction.get(
      relationshipConnectionAdminRef(
        connectionId,
      ),
    );

  const connection =
    relationshipConnectionSchema.safeParse(
      connectionSnapshot.data(),
    );

  if (
    !connectionSnapshot.exists ||
    !connection.success ||
    connection.data.id !== connectionId ||
    connection.data.status !== "connected" ||
    connection.data.participantUserIds[0] !==
      participants[0] ||
    connection.data.participantUserIds[1] !==
      participants[1]
  ) {
    throw new RelationshipDomainError(
      "INTEGRITY_ERROR",
    );
  }

  throw new RelationshipDomainError(
    "CONNECTION_UNAVAILABLE",
  );
}

export interface InvitationSlot {
  readonly pairId: string;
  readonly participants: [string, string];
  readonly expiredInvitation:
    RelationshipInvitation | null;
}

/**
 * Read-only transaction preparation.
 *
 * All transaction reads must finish before
 * the caller begins writing.
 */
export async function prepareInvitationSlot(
  transaction: Transaction,
  firstUserId: string,
  secondUserId: string,
  now: string,
): Promise<InvitationSlot> {
  const participants =
    canonicalConnectionParticipants(
      firstUserId,
      secondUserId,
    );

  const pairId = createConnectionPairId(
    firstUserId,
    secondUserId,
  );

  await assertNoActiveConnection(
    transaction,
    firstUserId,
    secondUserId,
  );

  const snapshot = await transaction.get(
    relationshipInvitationPairAdminRef(pairId),
  );

  let expiredInvitation:
    RelationshipInvitation | null = null;

  if (snapshot.exists) {
    const pair = parseStoredInvitationPair(
      snapshot.data(),
      pairId,
      participants,
    );

    if (pair.pendingInvitationId !== null) {
      const invitationSnapshot =
        await transaction.get(
          relationshipInvitationAdminRef(
            pair.pendingInvitationId,
          ),
        );

      if (!invitationSnapshot.exists) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
        );
      }

      const invitation = parseStoredInvitation(
        invitationSnapshot.data(),
        pair.pendingInvitationId,
      );

      const invitationParticipants =
        canonicalConnectionParticipants(
          invitation.senderUserId,
          invitation.recipientUserId,
        );

      if (
        invitationParticipants[0] !==
          participants[0] ||
        invitationParticipants[1] !==
          participants[1] ||
        invitation.status !== "pending"
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
        );
      }

      if (
        effectiveInvitationStatus(
          invitation,
          now,
        ) === "pending"
      ) {
        throw new RelationshipDomainError(
          "CONNECTION_UNAVAILABLE",
        );
      }

      expiredInvitation =
        expireInvitation(invitation, now);
    }
  }

  return {
    pairId,
    participants,
    expiredInvitation,
  };
}
