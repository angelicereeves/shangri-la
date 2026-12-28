import {
  afterAll,
  beforeAll,
  describe,
  it,
} from "vitest";

import {
  initializeTestEnvironment,
  assertFails,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
} from "firebase/firestore";

import { readFileSync } from "node:fs";

let environment: RulesTestEnvironment;

const protectedPaths = [
  "users/security-owner/relationships/record-a",

  "users/security-owner/relationshipEmailInvitationReceipts/receipt-a",

  "relationshipConnections/connection-a",

  "relationshipConnectionPairs/pair-a",

  "relationshipInvitations/invitation-a",

  "relationshipInvitationPairs/pair-a",

  "relationshipConnectionCodes/code-a",

  "relationshipSharingGrants/grant-a",

  "users/security-owner/notifications/notification-a",

  "relationshipCollaborativeMutationReceipts/receipt-a",

  "users/security-owner/collaborativeActivity/activity-a",
];

beforeAll(async () => {
  if (
    process.env.FIRESTORE_EMULATOR_HOST !==
    "127.0.0.1:8185"
  ) {
    throw new Error(
      "Unsafe Firestore emulator configuration.",
    );
  }

  environment =
    await initializeTestEnvironment({
      projectId:
        "demo-shangri-la-relationship",

      firestore: {
        host: "127.0.0.1",
        port: 8185,
        rules: readFileSync(
          "firestore.rules",
          "utf8",
        ),
      },
    });

  await environment.withSecurityRulesDisabled(
    async (context) => {
      const database = context.firestore();

      await Promise.all(
        protectedPaths.map((path) =>
          setDoc(doc(database, path), {
            ownerUserId: "security-owner",

            participantUserIds: [
              "security-owner",
              "security-participant",
            ],

            senderUserId: "security-owner",

            recipientUserId:
              "security-participant",

            privateNotes: "Protected data",
          }),
        ),
      );
    },
  );
});

afterAll(async () => {
  await environment?.cleanup();
});

describe("relationship direct Firestore protection", () => {
  const identities = [
    "security-owner",
    "security-participant",
    "security-outsider",
    null,
  ];

  for (const identity of identities) {
    describe(identity ?? "unauthenticated", () => {
      for (const path of protectedPaths) {
        it(`denies direct access to ${path}`, async () => {
          const context =
            identity === null
              ? environment
                  .unauthenticatedContext()
              : environment
                  .authenticatedContext(
                    identity,
                    {
                      email_verified: true,
                    },
                  );

          const database = context.firestore();

          const reference =
            doc(database, path);

          const collectionPath =
            path.split("/").slice(0, -1)
              .join("/");

          await assertFails(
            getDoc(reference),
          );

          await assertFails(
            getDocs(
              collection(
                database,
                collectionPath,
              ),
            ),
          );

          await assertFails(
            updateDoc(reference, {
              privateNotes:
                "Unauthorized modification",
            }),
          );

          await assertFails(
            deleteDoc(reference),
          );

          await assertFails(
            setDoc(
              doc(
                database,
                `${collectionPath}/unauthorized-create`,
              ),
              {
                ownerUserId:
                  identity ?? "anonymous",
              },
            ),
          );
        });
      }
    });
  }
});
