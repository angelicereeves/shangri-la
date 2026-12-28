import "server-only";

import {
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  relationshipConnectionAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  RELATIONSHIP_COLLECTIONS,
} from "@/lib/firebase/relationshipPaths";

import type {
  RelationshipConnectionView,
  RelationshipPage,
} from "@/types/relationship/views";

import {
  getConnectionSchema,
  listConnectionsSchema,
} from "@/lib/validation/relationship/queries";

import {
  assertConnectionParticipant,
  getOtherConnectionParticipant,
} from "../../shared/connectionPolicy";

import {
  projectConnection,
} from "../../shared/relationshipProjections";

import {
  RelationshipDomainError,
} from "../../shared/relationshipError";

import {
  resolveRelationshipAccount,
} from "../identity/accountResolution";

import {
  createParticipantProfileReader,
} from "../identity/participantProfile";

import {
  parseStoredConnection,
} from "./connectionIntegrity";

export async function getOwnedConnection(
  actorUserId: string,
  input: unknown,
): Promise<RelationshipConnectionView> {
  const request =
    getConnectionSchema.parse(input);

  await resolveRelationshipAccount(actorUserId);

  const snapshot =
    await relationshipConnectionAdminRef(
      request.connectionId,
    ).get();

  if (!snapshot.exists) {
    throw new RelationshipDomainError(
      "NOT_FOUND",
    );
  }

  const connection =
    parseStoredConnection(
      snapshot.data(),
      request.connectionId,
    );

  assertConnectionParticipant(
    connection,
    actorUserId,
  );

  const readProfile =
    createParticipantProfileReader();

  const profile =
    connection.status === "connected"
      ? await readProfile(
          getOtherConnectionParticipant(
            connection,
            actorUserId,
          ),
        )
      : null;

  return projectConnection(
    connection,
    actorUserId,
    profile,
  );
}

export async function listOwnedConnections(
  actorUserId: string,
  input: unknown = {},
): Promise<
  RelationshipPage<RelationshipConnectionView>
> {
  const request =
    listConnectionsSchema.parse(input);

  await resolveRelationshipAccount(actorUserId);

  const database =
    getFirebaseAdminFirestore();

  const readProfile =
    createParticipantProfileReader();

  let query = database
    .collection(
      RELATIONSHIP_COLLECTIONS.CONNECTIONS,
    )
    .where(
      "participantUserIds",
      "array-contains",
      actorUserId,
    )
    .orderBy("__name__");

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

  const connections = page.map(
    (document) => {
      const connection =
        parseStoredConnection(
          document.data(),
          document.id,
        );

      assertConnectionParticipant(
        connection,
        actorUserId,
      );

      return connection;
    },
  );

  const items = await Promise.all(
    connections.map(async (connection) => {
      const profile =
        connection.status === "connected"
          ? await readProfile(
              getOtherConnectionParticipant(
                connection,
                actorUserId,
              ),
            )
          : null;

      return projectConnection(
        connection,
        actorUserId,
        profile,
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
