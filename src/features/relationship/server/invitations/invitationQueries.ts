import "server-only";

import {
  canReadInvitationParticipantProfile,
} from "./invitationProfilePolicy";


import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  relationshipInvitationAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  RELATIONSHIP_COLLECTIONS,
} from "@/lib/firebase/relationshipPaths";

import type {
  RelationshipInvitation,
} from "@/types/relationship/invitations";

import type {
  RelationshipInvitationView,
  RelationshipPage,
} from "@/types/relationship/views";

import {
  getInvitationSchema,
  listInvitationsSchema,
} from "@/lib/validation/relationship/queries";

import {
  getOtherInvitationParticipant,
  projectInvitation,
} from "../../shared/relationshipProjections";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  createParticipantProfileReader,
} from "../identity/participantProfile";

import {
  resolveRelationshipAccount,
} from "../identity/accountResolution";

import {
  parseStoredInvitation,
} from "./invitationIntegrity";

export function isInvitationVisible(
  invitation: RelationshipInvitation,
  actorUserId: string,
): boolean {
  if (
    invitation.senderUserId !== actorUserId &&
    invitation.recipientUserId !== actorUserId
  ) {
    return false;
  }

  return !(
    invitation.senderUserId === actorUserId &&
    invitation.method === "email" &&
    invitation.status !== "accepted" &&
    invitation.status !== "pending"
  );
}

export async function getOwnedInvitation(
  actorUserId: string,
  input: unknown,
): Promise<RelationshipInvitationView> {
  const request =
    getInvitationSchema.parse(input);

  await resolveRelationshipAccount(actorUserId);

  const snapshot =
    await relationshipInvitationAdminRef(
      request.invitationId,
    ).get();

  if (!snapshot.exists) {
    throw new RelationshipDomainError(
      "NOT_FOUND",
    );
  }

  const invitation =
    parseStoredInvitation(
      snapshot.data(),
      request.invitationId,
    );

  if (
    !isInvitationVisible(
      invitation,
      actorUserId,
    )
  ) {
    throw new RelationshipDomainError(
      "NOT_FOUND",
    );
  }

  const readProfile =
    createParticipantProfileReader();

  const profile =
        await canReadInvitationParticipantProfile(
          invitation,
          actorUserId,
          new Date().toISOString(),
        )
          ? await readProfile(
              getOtherInvitationParticipant(
                invitation,
                actorUserId,
              ),
            )
          : null;

  return projectInvitation(
    invitation,
    actorUserId,
    profile,
    new Date().toISOString(),
  );
}

export async function listOwnedInvitations(
  actorUserId: string,
  input: unknown,
): Promise<
  RelationshipPage<RelationshipInvitationView>
> {
  const request =
    listInvitationsSchema.parse(input);

  await resolveRelationshipAccount(actorUserId);

  const database =
    getFirebaseAdminFirestore();

  const collection = database.collection(
    RELATIONSHIP_COLLECTIONS.INVITATIONS,
  );

  const readProfile =
    createParticipantProfileReader();

  const now = new Date().toISOString();

  /*
   * Query only records involving the actor.
   *
   * Pending outgoing email invitations are included as
   * sender-owned, privacy-safe requests. Their participant
   * projection remains null, so this does not disclose the
   * target account or reveal account eligibility.
   */
  let query =
    request.direction === "incoming"
      ? collection.where(
          "recipientUserId",
          "==",
          actorUserId,
        )
      : collection.where(
          "senderUserId",
          "==",
          actorUserId,
        );

  if (request.direction === "outgoing") {
    const { Filter } =
      await import("firebase-admin/firestore");

    query = query.where(
      Filter.or(
        Filter.where(
          "method",
          "==",
          "code",
        ),
        Filter.and(
          Filter.where(
            "method",
            "==",
            "email",
          ),
          Filter.where(
            "status",
            "in",
            ["pending", "accepted"],
          ),
        ),
      ),
    );
  }

  query = query.orderBy("__name__");

  if (request.afterId !== undefined) {
    query = query.startAfter(
      request.afterId,
    );
  }

  const snapshot = await query
    .limit(request.limit + 1)
    .get();

  const page = snapshot.docs.slice(
    0,
    request.limit,
  );

  const invitations = page.map(
    (document) => {
      const invitation =
        parseStoredInvitation(
          document.data(),
          document.id,
        );

      const expectedActor =
        request.direction === "incoming"
          ? invitation.recipientUserId
          : invitation.senderUserId;

      if (
        expectedActor !== actorUserId ||
        !isInvitationVisible(
          invitation,
          actorUserId,
        )
      ) {
        throw new RelationshipDomainError(
          "INTEGRITY_ERROR",
        );
      }

      return invitation;
    },
  );

  const items = await Promise.all(
    invitations.map(async (invitation) => {
      const profile =
        await canReadInvitationParticipantProfile(
          invitation,
          actorUserId,
          now,
        )
          ? await readProfile(
              getOtherInvitationParticipant(
                invitation,
                actorUserId,
              ),
            )
          : null;

      return projectInvitation(
        invitation,
        actorUserId,
        profile,
        now,
      );
    }),
  );

  return {
    items,

    nextCursor:
      snapshot.docs.length > request.limit &&
      page.length > 0
        ? page[page.length - 1].id
        : null,
  };
}
