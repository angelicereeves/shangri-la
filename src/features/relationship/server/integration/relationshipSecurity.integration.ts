import {
  afterAll,
  beforeAll,
  describe,
  it,
} from "vitest";

import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  limit,
  setDoc,
  serverTimestamp,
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


describe("notification preference security", () => {
  const ownerId = "notification-preference-owner";

  const preferencePath =
    `users/${ownerId}/preferences/general`;

  const legacyNotifications = {
    enabled: true,
    scheduleReminders: true,
    habitReminders: true,
    hydrationReminders: true,
    journalReminders: true,
    weeklyReviewReminders: true,
  };

  const preferences = {
    appearance: {
      theme: "emerald",
      mode: "light",
      reducedMotion: false,
    },

    regional: {
      timezone: "UTC",
      locale: "en-US",
      timeFormat: "24-hour",
      measurementSystem: "metric",
      weekStartsOn: "monday",
    },

    wellness: {
      hydrationGoalMl: 2000,
      sleepGoalMinutes: 480,
    },

    dashboard: {
      showSchedule: true,
      showHydration: true,
      showMoodCheckIn: true,
      showPriorities: true,
      showHabits: true,
      showGoals: true,
      showDailyReflection: true,
    },

    notifications: legacyNotifications,

    privacy: {
      allowConnectionRequests: true,
    },

    features: Object.fromEntries(
      [
        "schedule",
        "physical-wellness",
        "mental-wellness",
        "growth",
        "habits",
        "goals",
        "journal",
        "insights",
        "relationship",
        "hydration",
        "sleep",
        "reading",
        "hobbies",
        "job-search",
        "projects",
        "learning",
      ].map((feature) => [feature, true]),
    ),
  };

  async function seedLegacyPreferences() {
    await environment.withSecurityRulesDisabled(
      async (context) => {
        const database = context.firestore();

        await setDoc(
          doc(database, preferencePath),
          {
            ...preferences,
            updatedAt: serverTimestamp(),
          },
        );
      },
    );
  }

  function ownerReference() {
    return doc(
      environment
        .authenticatedContext(ownerId, {
          email_verified: true,
        })
        .firestore(),
      preferencePath,
    );
  }

  it("allows legacy accounts to update notification preferences", async () => {
    await seedLegacyPreferences();

    const reference = ownerReference();

    await assertSucceeds(
      updateDoc(reference, {
        "notifications.relationshipNotifications": false,
        updatedAt: serverTimestamp(),
      }),
    );

    await assertSucceeds(
      updateDoc(reference, {
        "notifications.sharingNotifications": true,
        updatedAt: serverTimestamp(),
      }),
    );

    const snapshot = await getDoc(reference);

    if (
      snapshot.data()?.notifications
        .relationshipNotifications !== false ||
      snapshot.data()?.notifications
        .sharingNotifications !== true
    ) {
      throw new Error(
        "Notification preferences were not preserved.",
      );
    }
  });

  it("allows both new notification preferences to be disabled", async () => {
    await seedLegacyPreferences();

    await assertSucceeds(
      updateDoc(ownerReference(), {
        "notifications.relationshipNotifications": false,
        "notifications.sharingNotifications": false,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  for (const field of [
    "relationshipNotifications",
    "sharingNotifications",
  ]) {
    it(`rejects invalid values for ${field}`, async () => {
      await seedLegacyPreferences();

      for (const invalidValue of ["true", 1, null]) {
        await assertFails(
          updateDoc(ownerReference(), {
            [`notifications.${field}`]: invalidValue,
            updatedAt: serverTimestamp(),
          }),
        );
      }
    });

    it(`prevents other accounts from changing ${field}`, async () => {
      await seedLegacyPreferences();

      const reference = doc(
        environment
          .authenticatedContext("notification-outsider")
          .firestore(),
        preferencePath,
      );

      await assertFails(
        updateDoc(reference, {
          [`notifications.${field}`]: false,
          updatedAt: serverTimestamp(),
        }),
      );
    });
  }

  it("rejects unsupported mandatory notification preferences", async () => {
    await seedLegacyPreferences();

    for (const field of [
      "mandatoryNotifications",
      "collaborativeChangeNotifications",
    ]) {
      await assertFails(
        updateDoc(ownerReference(), {
          [`notifications.${field}`]: false,
          updatedAt: serverTimestamp(),
        }),
      );
    }
  });

  it("prevents unauthenticated notification preference updates", async () => {
    await seedLegacyPreferences();

    const reference = doc(
      environment
        .unauthenticatedContext()
        .firestore(),
      preferencePath,
    );

    await assertFails(
      updateDoc(reference, {
        "notifications.relationshipNotifications": false,
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

/* =========================================================
   CONNECTED-USER JOURNAL PRIVACY

   Relationship connections and sharing grants must never
   override the Journal module's owner-only access rules.
========================================================= */

describe("connected-user Journal privacy", () => {
  const ownerId = "journal-privacy-owner";
  const recipientId = "journal-privacy-recipient";
  const connectionId = "journal-privacy-connection";
  const grantId = "journal-privacy-forged-grant";

  const journalCollectionPath =
    `users/${ownerId}/journalEntries`;

  const privateContent =
    "PRIVATE_JOURNAL_CONTENT_MUST_NOT_BE_SHARED";

  const entryIds = [
    "private-draft",
    "private-published",
    "private-archived",
  ];

  beforeAll(async () => {
    await environment.withSecurityRulesDisabled(
      async (context) => {
        const database = context.firestore();

        await setDoc(
          doc(
            database,
            `relationshipConnections/${connectionId}`,
          ),
          {
            id: connectionId,
            status: "connected",
            participantUserIds: [
              ownerId,
              recipientId,
            ],
          },
        );

        await setDoc(
          doc(
            database,
            `relationshipSharingGrants/${grantId}`,
          ),
          {
            id: grantId,
            ownerUserId: ownerId,
            recipientUserId: recipientId,
            connectionId,
            status: "active",
            mode: "collaborative",
            capabilities: ["entry.edit"],
            resource: {
              module: "journal",
              resourceType: "entry",
              resourceId: "private-published",
              ownerUserId: ownerId,
            },
          },
        );

        for (const entryId of entryIds) {
          await setDoc(
            doc(
              database,
              `${journalCollectionPath}/${entryId}`,
            ),
            {
              id: entryId,
              userId: ownerId,
              title: "Private Journal title",
              content: privateContent,
              status: entryId.replace("private-", ""),
            },
          );
        }
      },
    );
  });

  afterAll(async () => {
    await environment.withSecurityRulesDisabled(
      async (context) => {
        const database = context.firestore();

        await Promise.all([
          ...entryIds.map((entryId) =>
            deleteDoc(
              doc(
                database,
                `${journalCollectionPath}/${entryId}`,
              ),
            ),
          ),
          deleteDoc(
            doc(
              database,
              `relationshipConnections/${connectionId}`,
            ),
          ),
          deleteDoc(
            doc(
              database,
              `relationshipSharingGrants/${grantId}`,
            ),
          ),
        ]);
      },
    );
  });

  function recipientDatabase() {
    return environment.authenticatedContext(
      recipientId,
      {
        email_verified: true,
      },
    ).firestore();
  }

  for (const entryId of entryIds) {
    it(`denies connected-user reads of ${entryId}`, async () => {
      await assertFails(
        getDoc(
          doc(
            recipientDatabase(),
            `${journalCollectionPath}/${entryId}`,
          ),
        ),
      );
    });

    it(`denies connected-user updates of ${entryId}`, async () => {
      await assertFails(
        updateDoc(
          doc(
            recipientDatabase(),
            `${journalCollectionPath}/${entryId}`,
          ),
          {
            content: "Unauthorized modification",
            updatedAt: serverTimestamp(),
          },
        ),
      );
    });

    it(`denies connected-user deletion of ${entryId}`, async () => {
      await assertFails(
        deleteDoc(
          doc(
            recipientDatabase(),
            `${journalCollectionPath}/${entryId}`,
          ),
        ),
      );
    });

    it(`preserves owner read access to ${entryId}`, async () => {
      const database =
        environment.authenticatedContext(
          ownerId,
          {
            email_verified: true,
          },
        ).firestore();

      const snapshot = await assertSucceeds(
        getDoc(
          doc(
            database,
            `${journalCollectionPath}/${entryId}`,
          ),
        ),
      );

      if (
        !snapshot.exists() ||
        snapshot.data()?.content !== privateContent
      ) {
        throw new Error(
          "Owner Journal content was not preserved.",
        );
      }
    });
  }

  it("denies connected-user Journal collection queries", async () => {
    await assertFails(
      getDocs(
        query(
          collection(
            recipientDatabase(),
            journalCollectionPath,
          ),
          limit(10),
        ),
      ),
    );
  });

  it("denies connected-user Journal entry creation", async () => {
    await assertFails(
      setDoc(
        doc(
          recipientDatabase(),
          `${journalCollectionPath}/unauthorized-entry`,
        ),
        {
          userId: ownerId,
          title: "Unauthorized entry",
          content: "Unauthorized content",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      ),
    );
  });

  it("preserves owner Journal collection access", async () => {
    const database =
      environment.authenticatedContext(
        ownerId,
        {
          email_verified: true,
        },
      ).firestore();

    const snapshot = await assertSucceeds(
      getDocs(
        query(
          collection(
            database,
            journalCollectionPath,
          ),
          limit(10),
        ),
      ),
    );

    if (snapshot.size !== entryIds.length) {
      throw new Error(
        "Owner Journal collection access was not preserved.",
      );
    }
  });
});
