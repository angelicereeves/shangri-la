import {
  createGoalFixture,
} from "../../testing/projectionFixtures";


import {
  RelationshipDomainError,
} from "../../shared/relationshipError";


import { z } from "zod";

import {
  executeCollaborativeMutation,
} from "../collaboration/executeCollaborativeMutation";

import {
  createCollaborativeOperationRegistry,
} from "../collaboration/collaborativeOperationRegistry";

import type {
  CollaborativeMutationAdapter,
} from "../collaboration/collaborativeMutationAdapter";

import {
  createCollaborativeReceiptId,
  createCollaborativeNotificationId,
  createCollaborativeActivityId,
} from "../collaboration/mutationIdentity";

import {
  parseStoredCollaborativeReceipt,
} from "../collaboration/mutationReceiptPolicy";

import {
  parseStoredCollaborativeActivity,
} from "../collaboration/collaborativeActivityPolicy";

import {
  parseStoredCollaborativeNotification,
} from "../notifications/collaborativeOwnerNotification";

import {
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { randomUUID } from "node:crypto";

vi.mock("server-only", () => ({}));

/**
 * Goal server services use Firebase client references while
 * their persistence operations run through Admin transactions.
 *
 * Keep those references bound to the isolated Relationship
 * emulator project without loading production configuration.
 */
vi.mock("@/lib/firebase/client", async () => {
  const projectId = "demo-shangri-la-relationship";

  if (
    process.env.GCLOUD_PROJECT !== projectId ||
    process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8185" ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9199"
  ) {
    throw new Error(
      "Unsafe Firebase configuration for Relationship integration tests.",
    );
  }

  const {
    initializeApp,
    getApps,
  } = await import("firebase/app");

  const {
    getFirestore,
    connectFirestoreEmulator,
  } = await import("firebase/firestore");

  const {
    getAuth,
    connectAuthEmulator,
  } = await import("firebase/auth");

  const appName = "relationship-integration-client";

  const existingApp = getApps().find(
    (candidate) => candidate.name === appName,
  );

  const app = existingApp ?? initializeApp(
    {
      apiKey: "demo-api-key",
      authDomain: `${projectId}.firebaseapp.com`,
      projectId,
      storageBucket: `${projectId}.appspot.com`,
      messagingSenderId: "000000000000",
      appId: "1:000000000000:web:demo",
    },
    appName,
  );

  if (app.options.projectId !== projectId) {
    throw new Error(
      "Unexpected Firebase client project.",
    );
  }

  const db = getFirestore(app);
  const auth = getAuth(app);

  if (!existingApp) {
    connectFirestoreEmulator(
      db,
      "127.0.0.1",
      8185,
    );

    connectAuthEmulator(
      auth,
      "http://127.0.0.1:9199",
      { disableWarnings: true },
    );
  }

  return { app, auth, db };
});


import {
  getFirebaseAdminAuth,
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  relationshipInvitationAdminRef,
  relationshipConnectionAdminRef,
  emailInvitationReceiptAdminRef,
} from "@/lib/firebase/relationshipAdminReferences";

import {
  COLLECTIONS,
  DOCUMENTS,
} from "@/config/database";

import {
  createRelationshipRecord,
  updateOwnedRelationship,
  archiveOwnedRelationship,
  restoreOwnedRelationship,
} from "../records/recordMutations";

import {
  getOwnedRelationship,
  listOwnedRelationships,
} from "../records/recordQueries";

import {
  sendEmailInvitation,
} from "../invitations/invitationMutations";

import {
  getOwnedEmailInvitationReceipt,
  listOwnedEmailInvitationReceipts,
} from "../invitations/emailInvitationReceiptQueries";

import {
  cancelOwnedEmailInvitationReceipt,
} from "../invitations/emailInvitationReceiptMutations";

import {
  acceptReceivedInvitation,
} from "../connections/acceptConnection";

import {
  disconnectOwnedConnection,
} from "../connections/disconnectConnection";

interface TestAccount {
  uid: string;
  email: string;
}

async function createAccount(
  allowsRequests = true,
): Promise<TestAccount> {
  const uid = randomUUID();
  const email = `${uid}@example.com`;

  await getFirebaseAdminAuth().createUser({
    uid,
    email,
    emailVerified: true,
    disabled: false,
    displayName: "Integration Test Account",
  });

  const reference =
    getFirebaseAdminFirestore()
      .collection(COLLECTIONS.USERS)
      .doc(uid);

  await reference.set({
    uid,
    email,
    displayName: "Integration Test Account",
  });

  await reference
    .collection(COLLECTIONS.PREFERENCES)
    .doc(DOCUMENTS.GENERAL_PREFERENCES)
    .set({
      privacy: {
        allowConnectionRequests: allowsRequests,
      },
    });

  return { uid, email };
}

async function submitInvitation(
  sender: TestAccount,
  recipient: TestAccount,
) {
  const result = await sendEmailInvitation(
    sender.uid,
    {
      email: recipient.email,
      relationshipId: null,
    },
  );

  const snapshot =
    await emailInvitationReceiptAdminRef(
      sender.uid,
      result.receiptId,
    ).get();

  const invitationId =
    snapshot.data()?.invitationId as string | null;

  return {
    ...result,
    invitationId,
  };
}

function requireInvitationId(
  value: string | null,
): string {
  if (!value) {
    throw new Error(
      "Expected an authoritative invitation.",
    );
  }

  return value;
}

beforeAll(() => {
  expect(
    process.env.FIRESTORE_EMULATOR_HOST,
  ).toBe("127.0.0.1:8185");

  expect(
    process.env.FIREBASE_AUTH_EMULATOR_HOST,
  ).toBe("127.0.0.1:9199");

  expect(
    process.env.GCLOUD_PROJECT,
  ).toBe("demo-shangri-la-relationship");
});

describe("relationship persistence", () => {
  it("creates, updates, archives and restores a private record", async () => {
    const owner = await createAccount();

    const record =
      await createRelationshipRecord(
        owner.uid,
        {
          name: "My relationship",
          category: "friendship",
        },
      );

    expect(record.ownerUserId).toBe(owner.uid);
    expect(record.connectionId).toBeNull();

    await updateOwnedRelationship(
      owner.uid,
      record.id,
      {
        name: "Updated relationship",
      },
    );

    const updated = await getOwnedRelationship(
      owner.uid,
      record.id,
    );

    expect(updated.name).toBe(
      "Updated relationship",
    );

    await archiveOwnedRelationship(
      owner.uid,
      record.id,
    );

    expect(
      (
        await getOwnedRelationship(
          owner.uid,
          record.id,
        )
      ).status,
    ).toBe("archived");

    await restoreOwnedRelationship(
      owner.uid,
      record.id,
    );

    expect(
      (
        await getOwnedRelationship(
          owner.uid,
          record.id,
        )
      ).status,
    ).toBe("active");
  });

  it("isolates private records between accounts", async () => {
    const owner = await createAccount();
    const outsider = await createAccount();

    const record =
      await createRelationshipRecord(
        owner.uid,
        {
          name: "Private relationship",
          category: "family",
          privateNotes: "Private information",
        },
      );

    await expect(
      getOwnedRelationship(
        outsider.uid,
        record.id,
      ),
    ).rejects.toThrow("NOT_FOUND");

    await expect(
      updateOwnedRelationship(
        outsider.uid,
        record.id,
        {
          name: "Unauthorized update",
        },
      ),
    ).rejects.toThrow("NOT_FOUND");

    const page =
      await listOwnedRelationships(
        outsider.uid,
      );

    expect(page.records).toHaveLength(0);
  });
});

describe("email invitation receipts", () => {
  it("conceals recipient eligibility", async () => {
    const sender = await createAccount();
    const eligible = await createAccount();
    const optedOut = await createAccount(false);

    const missing = {
      uid: randomUUID(),
      email: `${randomUUID()}@example.com`,
    };

    for (const recipient of [
      eligible,
      optedOut,
      missing,
    ]) {
      const result =
        await submitInvitation(
          sender,
          recipient,
        );

      expect(result.submitted).toBe(true);

      const view =
        await getOwnedEmailInvitationReceipt(
          sender.uid,
          {
            receiptId: result.receiptId,
          },
        );

      expect(view.status).toBe("submitted");
      expect(view.connectionId).toBeNull();
      expect(view).not.toHaveProperty(
        "invitationId",
      );
      expect(view).not.toHaveProperty(
        "recipientUserId",
      );
    }
  });

  it("paginates receipts without exposing internal linkage", async () => {
    const sender = await createAccount();

    for (let index = 0; index < 3; index++) {
      await sendEmailInvitation(
        sender.uid,
        {
          email: `${randomUUID()}@example.com`,
        },
      );
    }

    const first =
      await listOwnedEmailInvitationReceipts(
        sender.uid,
        { limit: 2 },
      );

    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();

    const second =
      await listOwnedEmailInvitationReceipts(
        sender.uid,
        {
          limit: 2,
          afterId: first.nextCursor!,
        },
      );

    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();

    expect(
      new Set(
        [...first.items, ...second.items]
          .map((item) => item.id),
      ).size,
    ).toBe(3);
  });

  it("prevents access to another account's receipt", async () => {
    const sender = await createAccount();
    const recipient = await createAccount();
    const outsider = await createAccount();

    const result =
      await submitInvitation(sender, recipient);

    await expect(
      getOwnedEmailInvitationReceipt(
        outsider.uid,
        {
          receiptId: result.receiptId,
        },
      ),
    ).rejects.toThrow("NOT_FOUND");

    await expect(
      cancelOwnedEmailInvitationReceipt(
        outsider.uid,
        {
          receiptId: result.receiptId,
        },
      ),
    ).rejects.toThrow("NOT_FOUND");
  });

  it("cancels a linked invitation atomically", async () => {
    const sender = await createAccount();
    const recipient = await createAccount();

    const result =
      await submitInvitation(sender, recipient);

    const invitationId =
      requireInvitationId(result.invitationId);

    const cancelled =
      await cancelOwnedEmailInvitationReceipt(
        sender.uid,
        {
          receiptId: result.receiptId,
        },
      );

    expect(cancelled.status).toBe("cancelled");

    const snapshot =
      await relationshipInvitationAdminRef(
        invitationId,
      ).get();

    expect(snapshot.data()?.status).toBe(
      "cancelled",
    );

    await expect(
      acceptReceivedInvitation(
        recipient.uid,
        { invitationId },
      ),
    ).rejects.toBeDefined();

    const replay =
      await cancelOwnedEmailInvitationReceipt(
        sender.uid,
        {
          receiptId: result.receiptId,
        },
      );

    expect(replay).toEqual(cancelled);
  });

  it("cancels an unavailable-recipient submission", async () => {
    const sender = await createAccount();

    const result = await sendEmailInvitation(
      sender.uid,
      {
        email: `${randomUUID()}@example.com`,
      },
    );

    const cancelled =
      await cancelOwnedEmailInvitationReceipt(
        sender.uid,
        {
          receiptId: result.receiptId,
        },
      );

    expect(cancelled.status).toBe("cancelled");
  });
});

describe("mutual connection lifecycle", () => {
  it("requires recipient consent and supports safe acceptance replay", async () => {
    const sender = await createAccount();
    const recipient = await createAccount();
    const outsider = await createAccount();

    const submission =
      await submitInvitation(sender, recipient);

    const invitationId =
      requireInvitationId(
        submission.invitationId,
      );

    await expect(
      acceptReceivedInvitation(
        sender.uid,
        { invitationId },
      ),
    ).rejects.toThrow("PERMISSION_DENIED");

    await expect(
      acceptReceivedInvitation(
        outsider.uid,
        { invitationId },
      ),
    ).rejects.toThrow("PERMISSION_DENIED");

    const accepted =
      await acceptReceivedInvitation(
        recipient.uid,
        { invitationId },
      );

    const replay =
      await acceptReceivedInvitation(
        recipient.uid,
        { invitationId },
      );

    expect(replay).toEqual(accepted);

    const receipt =
      await getOwnedEmailInvitationReceipt(
        sender.uid,
        {
          receiptId: submission.receiptId,
        },
      );

    expect(receipt.status).toBe("accepted");

    expect(receipt.connectionId).toBe(
      accepted.connectionId,
    );

    await expect(
      cancelOwnedEmailInvitationReceipt(
        sender.uid,
        {
          receiptId: submission.receiptId,
        },
      ),
    ).rejects.toThrow("CONFLICT");
  });

  it("allows unilateral disconnection without verified email", async () => {
    const sender = await createAccount();
    const recipient = await createAccount();
    const outsider = await createAccount();

    const submission =
      await submitInvitation(sender, recipient);

    const accepted =
      await acceptReceivedInvitation(
        recipient.uid,
        {
          invitationId: requireInvitationId(
            submission.invitationId,
          ),
        },
      );

    await expect(
      disconnectOwnedConnection(
        outsider.uid,
        {
          connectionId: accepted.connectionId,
        },
      ),
    ).rejects.toThrow("PERMISSION_DENIED");

    await getFirebaseAdminAuth().updateUser(
      sender.uid,
      {
        emailVerified: false,
      },
    );

    const disconnected =
      await disconnectOwnedConnection(
        sender.uid,
        {
          connectionId: accepted.connectionId,
        },
      );

    expect(disconnected.disconnected).toBe(true);

    const snapshot =
      await relationshipConnectionAdminRef(
        accepted.connectionId,
      ).get();

    expect(snapshot.data()?.status).toBe(
      "disconnected",
    );

    const replay =
      await disconnectOwnedConnection(
        recipient.uid,
        {
          connectionId: accepted.connectionId,
        },
      );

    expect(replay).toEqual(disconnected);
  });

  it("creates a new connection after mutual reconnection", async () => {
    const sender = await createAccount();
    const recipient = await createAccount();

    const first =
      await submitInvitation(sender, recipient);

    const original =
      await acceptReceivedInvitation(
        recipient.uid,
        {
          invitationId: requireInvitationId(
            first.invitationId,
          ),
        },
      );

    await disconnectOwnedConnection(
      sender.uid,
      {
        connectionId: original.connectionId,
      },
    );

    const second =
      await submitInvitation(sender, recipient);

    const reconnected =
      await acceptReceivedInvitation(
        recipient.uid,
        {
          invitationId: requireInvitationId(
            second.invitationId,
          ),
        },
      );

    expect(reconnected.connectionId).not.toBe(
      original.connectionId,
    );

    await disconnectOwnedConnection(
      sender.uid,
      {
        connectionId: original.connectionId,
      },
    );

    const snapshot =
      await relationshipConnectionAdminRef(
        reconnected.connectionId,
      ).get();

    expect(snapshot.data()?.status).toBe(
      "connected",
    );
  });

  it("prevents duplicate connections during concurrent acceptance", async () => {
    const sender = await createAccount();
    const recipient = await createAccount();

    const submission =
      await submitInvitation(sender, recipient);

    const invitationId =
      requireInvitationId(
        submission.invitationId,
      );

    const results = await Promise.all([
      acceptReceivedInvitation(
        recipient.uid,
        { invitationId },
      ),
      acceptReceivedInvitation(
        recipient.uid,
        { invitationId },
      ),
    ]);

    expect(results[0]).toEqual(results[1]);
  });

  it("preserves consistency during concurrent acceptance and cancellation", async () => {
    const sender = await createAccount();
    const recipient = await createAccount();

    const submission =
      await submitInvitation(sender, recipient);

    const invitationId =
      requireInvitationId(
        submission.invitationId,
      );

    const results = await Promise.allSettled([
      acceptReceivedInvitation(
        recipient.uid,
        { invitationId },
      ),
      cancelOwnedEmailInvitationReceipt(
        sender.uid,
        {
          receiptId: submission.receiptId,
        },
      ),
    ]);

    expect(
      results.filter(
        (result) =>
          result.status === "fulfilled",
      ),
    ).toHaveLength(1);

    const receipt =
      await getOwnedEmailInvitationReceipt(
        sender.uid,
        {
          receiptId: submission.receiptId,
        },
      );

    const invitation =
      await relationshipInvitationAdminRef(
        invitationId,
      ).get();

    expect([
      "accepted",
      "cancelled",
    ]).toContain(receipt.status);

    expect(invitation.data()?.status).toBe(
      receipt.status,
    );
  });
});

import {
  createOwnedSharingGrant,
  updateOwnedSharingGrant,
  revokeOwnedSharingGrant,
  reshareOwnedGrant,
} from "../sharing/sharingGrantMutations";

import {
  createBulkSharingGrants,
} from "../sharing/bulkSharingMutations";

import {
  getOwnedSharingGrant,
  listOwnedSharingGrants,
} from "../sharing/sharingGrantQueries";

import {
  createResourceAdapterRegistry,
} from "../resources/adapterRegistry";

import {
  resolveResourcePermissions,
} from "../../shared/sharing/permissionResolution";

import {
  parseStoredConnection,
} from "../connections/connectionIntegrity";

import type {
  RelationshipResourceAdapter,
} from "../resources/resourceAdapter";

import type {
  RelationshipResourceReference,
  RelationshipResourceSummary,
} from "@/types/relationship/resources";

async function createSharingConnection(
  owner: TestAccount,
  recipient: TestAccount,
) {
  const submission =
    await submitInvitation(owner, recipient);

  const accepted =
    await acceptReceivedInvitation(
      recipient.uid,
      {
        invitationId: requireInvitationId(
          submission.invitationId,
        ),
      },
    );

  const receipt =
    await getOwnedEmailInvitationReceipt(
      owner.uid,
      {
        receiptId: submission.receiptId,
      },
    );

  if (!receipt.relationshipId) {
    throw new Error(
      "Expected linked owner relationship.",
    );
  }

  return {
    connectionId: accepted.connectionId,
    relationshipId: receipt.relationshipId,
  };
}

function sharingResource(
  ownerUserId: string,
  resourceId = randomUUID(),
): RelationshipResourceReference {
  return {
    ownerUserId,
    module: "goals",
    resourceType: "goal",
    resourceId,
  };
}


function testResourceRef(
  resource: RelationshipResourceReference,
) {
  return getFirebaseAdminFirestore()
    .collection("users")
    .doc(resource.ownerUserId)
    .collection("relationshipTestResources")
    .doc(resource.resourceId);
}

async function seedSharingResource(
  resource: RelationshipResourceReference,
  archived = false,
): Promise<RelationshipResourceSummary> {
  const summary: RelationshipResourceSummary = {
    reference: resource,
    title: "Integration test goal",
    description: "Test resource description",
    categoryId: "learning",
    categoryLabel: "Learning",
    archived,
    updatedAt: new Date().toISOString(),
  };

  await testResourceRef(resource).set(summary);

  return summary;
}

function createSharingGoalProjection() {
  const projection = createGoalFixture();

  return {
    ...projection,
    goal: {
      ...projection.goal,
      title: "Integration test goal",
      description: "Test resource description",
    },
  };
}

function createSharingTestAdapters() {
  const adapter: RelationshipResourceAdapter = {
    definition: {
      module: "goals",
      resourceType: "goal",
      singularLabel: "Goal",
      pluralLabel: "Goals",

      supportedModes: [
        "associated",
        "shared",
        "collaborative",
      ],

      collaborativeCapabilities: [
        {
          id: "progress.add",
          label: "Add progress",
          description: "Record goal progress.",
        },
        {
          id: "details.edit",
          label: "Edit details",
          description: "Update goal details.",
        },
      ],
    },

    async discoverOwnedResources() {
      return {
        items: [],
        nextCursor: null,
      };
    },

    async readOwnedSummary(
      transaction,
      resource,
    ) {
      const snapshot =
        await transaction.get(
          testResourceRef(resource),
        );

      return snapshot.exists
        ? snapshot.data() as RelationshipResourceSummary
        : null;
    },

    async readSharedContent(
      transaction,
      resource,
    ) {
      const snapshot =
        await transaction.get(
          testResourceRef(resource),
        );

      if (!snapshot.exists) {
        return null;
      }

      return {
        summary:
          snapshot.data() as RelationshipResourceSummary,

        content: createSharingGoalProjection(),
      };
    },
  };

  return createResourceAdapterRegistry([
    adapter,
  ]);
}

async function createSharingFixture() {
  const owner = await createAccount();
  const recipient = await createAccount();

  const connection =
    await createSharingConnection(
      owner,
      recipient,
    );

  const resource =
    sharingResource(owner.uid);

  await seedSharingResource(resource);

  const adapters =
    createSharingTestAdapters();

  const selection = {
    relationshipId:
      connection.relationshipId,

    resource,

    mode: "shared" as const,

    capabilities: [],
  };

  return {
    owner,
    recipient,
    connection,
    resource,
    adapters,
    selection,
  };
}

async function readTestConnection(
  connectionId: string,
) {
  const snapshot =
    await relationshipConnectionAdminRef(
      connectionId,
    ).get();

  return parseStoredConnection(
    snapshot.data(),
    connectionId,
  );
}

describe("sharing authorization and private associations", () => {
  it("supports private associations without a connection", async () => {
    const owner = await createAccount();

    const relationship =
      await createRelationshipRecord(
        owner.uid,
        {
          name: "Independent relationship",
          category: "friendship",
        },
      );

    const resource =
      sharingResource(owner.uid);

    await seedSharingResource(resource);

    const adapters =
      createSharingTestAdapters();

    const selection = {
      relationshipId: relationship.id,
      resource,
      capabilities: [],
    };

    const grant =
      await createOwnedSharingGrant(
        owner.uid,
        {
          ...selection,
          mode: "associated",
        },
        adapters,
      );

    expect(grant.mode).toBe("associated");
    expect(grant.connectionId).toBeNull();
    expect(grant.recipientUserId).toBeNull();

    await expect(
      createOwnedSharingGrant(
        owner.uid,
        {
          ...selection,
          mode: "shared",
        },
        adapters,
      ),
    ).rejects.toMatchObject({
      code: "CONNECTION_UNAVAILABLE",
    });
  });

  it("creates explicit read-only sharing grants", async () => {
    const fixture =
      await createSharingFixture();

    const grant =
      await createOwnedSharingGrant(
        fixture.owner.uid,
        fixture.selection,
        fixture.adapters,
      );

    expect(grant.ownerUserId).toBe(
      fixture.owner.uid,
    );

    expect(grant.recipientUserId).toBe(
      fixture.recipient.uid,
    );

    expect(grant.connectionId).toBe(
      fixture.connection.connectionId,
    );

    expect(grant.resource).toEqual(
      fixture.resource,
    );

    expect(grant.capabilities).toEqual([]);
    expect(grant.revision).toBe(1);

    const permissions =
      resolveResourcePermissions({
        actorUserId: fixture.recipient.uid,
        resource: fixture.resource,
        grant,

        connection:
          await readTestConnection(
            fixture.connection.connectionId,
          ),

        registry: fixture.adapters.registry,
      });

    expect(permissions.canView).toBe(true);
    expect(permissions.canCollaborate).toBe(false);
    expect(permissions.canManageSharing).toBe(false);
  });

  it("rejects attempts to share another account's resource", async () => {
    const fixture =
      await createSharingFixture();

    await expect(
      createOwnedSharingGrant(
        fixture.recipient.uid,
        fixture.selection,
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "PERMISSION_DENIED",
    });
  });

  it("rejects missing and archived resources", async () => {
    const fixture =
      await createSharingFixture();

    const missing =
      sharingResource(fixture.owner.uid);

    await expect(
      createOwnedSharingGrant(
        fixture.owner.uid,
        {
          ...fixture.selection,
          resource: missing,
        },
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await seedSharingResource(
      fixture.resource,
      true,
    );

    await expect(
      createOwnedSharingGrant(
        fixture.owner.uid,
        fixture.selection,
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("rejects unsupported collaborative capabilities", async () => {
    const fixture =
      await createSharingFixture();

    await expect(
      createOwnedSharingGrant(
        fixture.owner.uid,
        {
          ...fixture.selection,
          mode: "collaborative",
          capabilities: ["resource.delete"],
        },
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "PERMISSION_DENIED",
    });

    const page =
      await listOwnedSharingGrants(
        fixture.owner.uid,
      );

    expect(page.items).toHaveLength(0);
  });
});

describe("transactional sharing grant lifecycle", () => {
  it("prevents duplicate grants during concurrent creation", async () => {
    const fixture =
      await createSharingFixture();

    const results = await Promise.all([
      createOwnedSharingGrant(
        fixture.owner.uid,
        fixture.selection,
        fixture.adapters,
      ),

      createOwnedSharingGrant(
        fixture.owner.uid,
        fixture.selection,
        fixture.adapters,
      ),
    ]);

    expect(results[0]).toEqual(results[1]);

    const page =
      await listOwnedSharingGrants(
        fixture.owner.uid,
      );

    expect(page.items).toHaveLength(1);
    expect(page.items[0].revision).toBe(1);
  });

  it("enforces revision-protected permission changes", async () => {
    const fixture =
      await createSharingFixture();

    const original =
      await createOwnedSharingGrant(
        fixture.owner.uid,
        fixture.selection,
        fixture.adapters,
      );

    const request = {
      grantId: original.id,
      expectedRevision: original.revision,
      mode: "collaborative",
      capabilities: ["progress.add"],
    };

    const updated =
      await updateOwnedSharingGrant(
        fixture.owner.uid,
        request,
        fixture.adapters,
      );

    expect(updated.id).toBe(original.id);
    expect(updated.revision).toBe(2);
    expect(updated.mode).toBe("collaborative");

    expect(updated.capabilities).toEqual([
      "progress.add",
    ]);

    const permissions =
      resolveResourcePermissions({
        actorUserId: fixture.recipient.uid,
        resource: fixture.resource,
        grant: updated,

        connection:
          await readTestConnection(
            fixture.connection.connectionId,
          ),

        registry: fixture.adapters.registry,
      });

    expect(permissions.canView).toBe(true);
    expect(permissions.canCollaborate).toBe(true);

    expect(permissions.capabilities).toEqual([
      "progress.add",
    ]);

    expect(permissions.capabilities).not.toContain(
      "details.edit",
    );

    await expect(
      updateOwnedSharingGrant(
        fixture.owner.uid,
        request,
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    const unchanged =
      await updateOwnedSharingGrant(
        fixture.owner.uid,
        {
          ...request,
          expectedRevision: updated.revision,
        },
        fixture.adapters,
      );

    expect(unchanged).toEqual(updated);
  });

  it("prevents recipients from managing owner grants", async () => {
    const fixture =
      await createSharingFixture();

    const grant =
      await createOwnedSharingGrant(
        fixture.owner.uid,
        fixture.selection,
        fixture.adapters,
      );

    await expect(
      getOwnedSharingGrant(
        fixture.recipient.uid,
        { grantId: grant.id },
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await expect(
      updateOwnedSharingGrant(
        fixture.recipient.uid,
        {
          grantId: grant.id,
          expectedRevision: grant.revision,
          mode: "collaborative",
          capabilities: ["details.edit"],
        },
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await expect(
      revokeOwnedSharingGrant(
        fixture.recipient.uid,
        {
          grantId: grant.id,
          expectedRevision: grant.revision,
        },
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const page =
      await listOwnedSharingGrants(
        fixture.recipient.uid,
      );

    expect(page.items).toHaveLength(0);
  });

  it("requires explicit re-sharing after revocation", async () => {
    const fixture =
      await createSharingFixture();

    const original =
      await createOwnedSharingGrant(
        fixture.owner.uid,
        fixture.selection,
        fixture.adapters,
      );

    const revokeRequest = {
      grantId: original.id,
      expectedRevision: original.revision,
    };

    const revoked =
      await revokeOwnedSharingGrant(
        fixture.owner.uid,
        revokeRequest,
      );

    expect(revoked.status).toBe("revoked");
    expect(revoked.revision).toBe(2);

    expect(
      await revokeOwnedSharingGrant(
        fixture.owner.uid,
        revokeRequest,
      ),
    ).toEqual(revoked);

    const permissions =
      resolveResourcePermissions({
        actorUserId: fixture.recipient.uid,
        resource: fixture.resource,
        grant: revoked,

        connection:
          await readTestConnection(
            fixture.connection.connectionId,
          ),

        registry: fixture.adapters.registry,
      });

    expect(permissions.canView).toBe(false);

    await expect(
      createOwnedSharingGrant(
        fixture.owner.uid,
        fixture.selection,
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    await expect(
      updateOwnedSharingGrant(
        fixture.owner.uid,
        {
          grantId: revoked.id,
          expectedRevision: revoked.revision,
          mode: "shared",
        },
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    const restored =
      await reshareOwnedGrant(
        fixture.owner.uid,
        {
          grantId: revoked.id,
          expectedRevision: revoked.revision,
          mode: "shared",
        },
        fixture.adapters,
      );

    expect(restored.id).toBe(original.id);
    expect(restored.status).toBe("active");
    expect(restored.revision).toBe(3);
    expect(restored.revokedAt).toBeNull();

    expect(restored.createdAt).toBe(
      original.createdAt,
    );
  });
});

describe("explicit bulk sharing transactions", () => {
  it("persists only explicitly selected resources", async () => {
    const fixture =
      await createSharingFixture();

    const second =
      sharingResource(fixture.owner.uid);

    const unselected =
      sharingResource(fixture.owner.uid);

    await seedSharingResource(second);
    await seedSharingResource(unselected);

    const request = {
      selections: [
        fixture.selection,
        {
          ...fixture.selection,
          resource: second,
        },
      ],
    };

    const result =
      await createBulkSharingGrants(
        fixture.owner.uid,
        request,
        fixture.adapters,
      );

    expect(result.createdCount).toBe(2);
    expect(result.unchangedCount).toBe(0);

    const replay =
      await createBulkSharingGrants(
        fixture.owner.uid,
        request,
        fixture.adapters,
      );

    expect(replay.createdCount).toBe(0);
    expect(replay.unchangedCount).toBe(2);

    const future =
      sharingResource(fixture.owner.uid);

    await seedSharingResource(future);

    const page =
      await listOwnedSharingGrants(
        fixture.owner.uid,
      );

    expect(page.items).toHaveLength(2);

    const sharedIds =
      page.items.map(
        (grant) => grant.resource.resourceId,
      );

    expect(sharedIds).not.toContain(
      unselected.resourceId,
    );

    expect(sharedIds).not.toContain(
      future.resourceId,
    );
  });

  it("rolls back an entire batch when one resource is invalid", async () => {
    const fixture =
      await createSharingFixture();

    const missing =
      sharingResource(fixture.owner.uid);

    await expect(
      createBulkSharingGrants(
        fixture.owner.uid,
        {
          selections: [
            fixture.selection,
            {
              ...fixture.selection,
              resource: missing,
            },
          ],
        },
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const page =
      await listOwnedSharingGrants(
        fixture.owner.uid,
      );

    expect(page.items).toHaveLength(0);
  });

  it("supports owner-scoped filtering and pagination", async () => {
    const fixture =
      await createSharingFixture();

    const resources = [
      fixture.resource,
      sharingResource(fixture.owner.uid),
      sharingResource(fixture.owner.uid),
    ];

    for (const resource of resources.slice(1)) {
      await seedSharingResource(resource);
    }

    const result =
      await createBulkSharingGrants(
        fixture.owner.uid,
        {
          selections: resources.map(
            (resource) => ({
              ...fixture.selection,
              resource,
            }),
          ),
        },
        fixture.adapters,
      );

    const first =
      await listOwnedSharingGrants(
        fixture.owner.uid,
        {
          relationshipId:
            fixture.connection.relationshipId,

          status: "active",
          limit: 2,
        },
      );

    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();

    const second =
      await listOwnedSharingGrants(
        fixture.owner.uid,
        {
          relationshipId:
            fixture.connection.relationshipId,

          status: "active",
          limit: 2,
          afterId: first.nextCursor!,
        },
      );

    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();

    expect(
      new Set(
        [...first.items, ...second.items]
          .map((grant) => grant.id),
      ).size,
    ).toBe(3);

    const target = result.grants[0];

    await revokeOwnedSharingGrant(
      fixture.owner.uid,
      {
        grantId: target.id,
        expectedRevision: target.revision,
      },
    );

    const revoked =
      await listOwnedSharingGrants(
        fixture.owner.uid,
        {
          status: "revoked",
        },
      );

    expect(revoked.items).toHaveLength(1);
    expect(revoked.items[0].id).toBe(target.id);
  });
});

describe("sharing isolation across connection lifecycles", () => {
  it("invalidates old grants without restoring them on reconnection", async () => {
    const fixture =
      await createSharingFixture();

    const original =
      await createOwnedSharingGrant(
        fixture.owner.uid,
        fixture.selection,
        fixture.adapters,
      );

    const association =
      await createOwnedSharingGrant(
        fixture.owner.uid,
        {
          ...fixture.selection,
          mode: "associated",
        },
        fixture.adapters,
      );

    await disconnectOwnedConnection(
      fixture.recipient.uid,
      {
        connectionId:
          fixture.connection.connectionId,
      },
    );

    const disconnected =
      await readTestConnection(
        fixture.connection.connectionId,
      );

    const oldPermissions =
      resolveResourcePermissions({
        actorUserId: fixture.recipient.uid,
        resource: fixture.resource,
        grant: original,
        connection: disconnected,
        registry: fixture.adapters.registry,
      });

    expect(oldPermissions.canView).toBe(false);

    expect(
      await getOwnedSharingGrant(
        fixture.owner.uid,
        { grantId: association.id },
      ),
    ).toEqual(association);

    await expect(
      createOwnedSharingGrant(
        fixture.owner.uid,
        fixture.selection,
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "CONNECTION_UNAVAILABLE",
    });

    const reconnected =
      await createSharingConnection(
        fixture.owner,
        fixture.recipient,
      );

    expect(reconnected.connectionId).not.toBe(
      fixture.connection.connectionId,
    );

    const replacement =
      await readTestConnection(
        reconnected.connectionId,
      );

    const inheritedPermissions =
      resolveResourcePermissions({
        actorUserId: fixture.recipient.uid,
        resource: fixture.resource,
        grant: original,
        connection: replacement,
        registry: fixture.adapters.registry,
      });

    expect(
      inheritedPermissions.canView,
    ).toBe(false);

    const newGrant =
      await createOwnedSharingGrant(
        fixture.owner.uid,
        {
          ...fixture.selection,

          relationshipId:
            reconnected.relationshipId,
        },
        fixture.adapters,
      );

    expect(newGrant.id).not.toBe(original.id);

    expect(newGrant.connectionId).toBe(
      reconnected.connectionId,
    );

    const newPermissions =
      resolveResourcePermissions({
        actorUserId: fixture.recipient.uid,
        resource: fixture.resource,
        grant: newGrant,
        connection: replacement,
        registry: fixture.adapters.registry,
      });

    expect(newPermissions.canView).toBe(true);
  });

  it("allows owners to revoke grants after disconnection", async () => {
    const fixture =
      await createSharingFixture();

    const grant =
      await createOwnedSharingGrant(
        fixture.owner.uid,
        fixture.selection,
        fixture.adapters,
      );

    await disconnectOwnedConnection(
      fixture.owner.uid,
      {
        connectionId:
          fixture.connection.connectionId,
      },
    );

    await getFirebaseAdminAuth().updateUser(
      fixture.owner.uid,
      {
        emailVerified: false,
      },
    );

    const revoked =
      await revokeOwnedSharingGrant(
        fixture.owner.uid,
        {
          grantId: grant.id,
          expectedRevision: grant.revision,
        },
      );

    expect(revoked.status).toBe("revoked");
  });
});

import {
  getSharedResource,
} from "../access/sharedResourceQueries";

import {
  listSharedResources,
} from "../access/sharedResourceListing";

import {
  authorizeSharedResource,
} from "../access/authorizeSharedResource";

describe("cross-account shared resource retrieval", () => {
  it("retrieves explicitly shared resource content", async () => {
    const fixture = await createSharingFixture();

    const grant = await createOwnedSharingGrant(
      fixture.owner.uid,
      fixture.selection,
      fixture.adapters,
    );

    const result = await getSharedResource(
      fixture.recipient.uid,
      { grantId: grant.id },
      fixture.adapters,
    );

    expect(result.grantId).toBe(grant.id);
    expect(result.grantRevision).toBe(1);
    expect(result.resource).toEqual(fixture.resource);

    expect(result.summary.title).toBe(
      "Integration test goal",
    );

    expect(result.content).toEqual(
      createSharingGoalProjection(),
    );

    expect(result.permissions.canView).toBe(true);
    expect(result.permissions.canCollaborate).toBe(false);
    expect(result.permissions.canManageSharing).toBe(false);
  });

  it("conceals shared resources from unrelated accounts", async () => {
    const fixture = await createSharingFixture();
    const outsider = await createAccount();

    const grant = await createOwnedSharingGrant(
      fixture.owner.uid,
      fixture.selection,
      fixture.adapters,
    );

    await expect(
      getSharedResource(
        outsider.uid,
        { grantId: grant.id },
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const page = await listSharedResources(
      outsider.uid,
      {},
      fixture.adapters,
    );

    expect(page.items).toHaveLength(0);
  });

  it("does not expose private relationship associations", async () => {
    const fixture = await createSharingFixture();

    const association = await createOwnedSharingGrant(
      fixture.owner.uid,
      {
        ...fixture.selection,
        mode: "associated",
      },
      fixture.adapters,
    );

    await expect(
      getSharedResource(
        fixture.recipient.uid,
        { grantId: association.id },
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const page = await listSharedResources(
      fixture.recipient.uid,
      {},
      fixture.adapters,
    );

    expect(page.items).toHaveLength(0);
  });

  it("does not expose private relationship presentation", async () => {
    const fixture = await createSharingFixture();

    const grant = await createOwnedSharingGrant(
      fixture.owner.uid,
      fixture.selection,
      fixture.adapters,
    );

    const result = await getSharedResource(
      fixture.recipient.uid,
      { grantId: grant.id },
      fixture.adapters,
    );

    expect(result).not.toHaveProperty("relationshipId");
    expect(result).not.toHaveProperty("privateNotes");
    expect(result).not.toHaveProperty("recipientUserId");
    expect(result).not.toHaveProperty("revokedByUserId");

    expect(result.content).toEqual(
      createSharingGoalProjection(),
    );
  });

  it("conceals nonexistent grant identifiers", async () => {
    const fixture = await createSharingFixture();

    await expect(
      getSharedResource(
        fixture.recipient.uid,
        { grantId: randomUUID() },
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("shared resource access invalidation", () => {
  it("removes access immediately after revocation", async () => {
    const fixture = await createSharingFixture();

    const grant = await createOwnedSharingGrant(
      fixture.owner.uid,
      fixture.selection,
      fixture.adapters,
    );

    await expect(
      getSharedResource(
        fixture.recipient.uid,
        { grantId: grant.id },
        fixture.adapters,
      ),
    ).resolves.toMatchObject({
      grantId: grant.id,
    });

    await revokeOwnedSharingGrant(
      fixture.owner.uid,
      {
        grantId: grant.id,
        expectedRevision: grant.revision,
      },
    );

    await expect(
      getSharedResource(
        fixture.recipient.uid,
        { grantId: grant.id },
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const page = await listSharedResources(
      fixture.recipient.uid,
      {},
      fixture.adapters,
    );

    expect(page.items).toHaveLength(0);
  });

  it("removes access to archived resources", async () => {
    const fixture = await createSharingFixture();

    const grant = await createOwnedSharingGrant(
      fixture.owner.uid,
      fixture.selection,
      fixture.adapters,
    );

    await seedSharingResource(
      fixture.resource,
      true,
    );

    await expect(
      getSharedResource(
        fixture.recipient.uid,
        { grantId: grant.id },
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const page = await listSharedResources(
      fixture.recipient.uid,
      {},
      fixture.adapters,
    );

    expect(page.items).toHaveLength(0);
  });

  it("removes access to deleted resources", async () => {
    const fixture = await createSharingFixture();

    const grant = await createOwnedSharingGrant(
      fixture.owner.uid,
      fixture.selection,
      fixture.adapters,
    );

    await testResourceRef(
      fixture.resource,
    ).delete();

    await expect(
      getSharedResource(
        fixture.recipient.uid,
        { grantId: grant.id },
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const page = await listSharedResources(
      fixture.recipient.uid,
      {},
      fixture.adapters,
    );

    expect(page.items).toHaveLength(0);
  });

  it("invalidates retrieval after disconnection and reconnection", async () => {
    const fixture = await createSharingFixture();

    const original = await createOwnedSharingGrant(
      fixture.owner.uid,
      fixture.selection,
      fixture.adapters,
    );

    await disconnectOwnedConnection(
      fixture.owner.uid,
      {
        connectionId:
          fixture.connection.connectionId,
      },
    );

    await expect(
      getSharedResource(
        fixture.recipient.uid,
        { grantId: original.id },
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const replacement =
      await createSharingConnection(
        fixture.owner,
        fixture.recipient,
      );

    await expect(
      getSharedResource(
        fixture.recipient.uid,
        { grantId: original.id },
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const newGrant = await createOwnedSharingGrant(
      fixture.owner.uid,
      {
        ...fixture.selection,
        relationshipId:
          replacement.relationshipId,
      },
      fixture.adapters,
    );

    const result = await getSharedResource(
      fixture.recipient.uid,
      { grantId: newGrant.id },
      fixture.adapters,
    );

    expect(result.connectionId).toBe(
      replacement.connectionId,
    );

    expect(result.grantId).not.toBe(original.id);

    const page = await listSharedResources(
      fixture.recipient.uid,
      {},
      fixture.adapters,
    );

    expect(page.items).toHaveLength(1);
    expect(page.items[0].grantId).toBe(newGrant.id);
  });
});

describe("authoritative collaborative capabilities", () => {
  it("authorizes only explicitly granted capabilities", async () => {
    const fixture = await createSharingFixture();

    const grant = await createOwnedSharingGrant(
      fixture.owner.uid,
      {
        ...fixture.selection,
        mode: "collaborative",
        capabilities: ["progress.add"],
      },
      fixture.adapters,
    );

    const database = getFirebaseAdminFirestore();

    const allowed = await database.runTransaction(
      (transaction) =>
        authorizeSharedResource(
          transaction,
          fixture.recipient.uid,
          {
            grantId: grant.id,
            expectedResource: fixture.resource,
            requiredCapability: "progress.add",
          },
          fixture.adapters,
        ),
    );

    expect(allowed.permissions.canCollaborate).toBe(true);

    expect(allowed.permissions.capabilities).toEqual([
      "progress.add",
    ]);

    await expect(
      database.runTransaction(
        (transaction) =>
          authorizeSharedResource(
            transaction,
            fixture.recipient.uid,
            {
              grantId: grant.id,
              expectedResource: fixture.resource,
              requiredCapability: "details.edit",
            },
            fixture.adapters,
          ),
      ),
    ).rejects.toMatchObject({
      code: "PERMISSION_DENIED",
    });
  });

  it("rejects capability use against a different resource", async () => {
    const fixture = await createSharingFixture();

    const grant = await createOwnedSharingGrant(
      fixture.owner.uid,
      {
        ...fixture.selection,
        mode: "collaborative",
        capabilities: ["progress.add"],
      },
      fixture.adapters,
    );

    await expect(
      getFirebaseAdminFirestore().runTransaction(
        (transaction) =>
          authorizeSharedResource(
            transaction,
            fixture.recipient.uid,
            {
              grantId: grant.id,
              expectedResource: {
                ...fixture.resource,
                resourceId: randomUUID(),
              },
              requiredCapability: "progress.add",
            },
            fixture.adapters,
          ),
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("reflects permission downgrades on subsequent retrieval", async () => {
    const fixture = await createSharingFixture();

    const original = await createOwnedSharingGrant(
      fixture.owner.uid,
      {
        ...fixture.selection,
        mode: "collaborative",
        capabilities: ["progress.add"],
      },
      fixture.adapters,
    );

    const updated = await updateOwnedSharingGrant(
      fixture.owner.uid,
      {
        grantId: original.id,
        expectedRevision: original.revision,
        mode: "shared",
      },
      fixture.adapters,
    );

    const result = await getSharedResource(
      fixture.recipient.uid,
      { grantId: original.id },
      fixture.adapters,
    );

    expect(result.grantRevision).toBe(updated.revision);
    expect(result.permissions.canView).toBe(true);
    expect(result.permissions.canCollaborate).toBe(false);
    expect(result.permissions.capabilities).toEqual([]);

    await expect(
      getFirebaseAdminFirestore().runTransaction(
        (transaction) =>
          authorizeSharedResource(
            transaction,
            fixture.recipient.uid,
            {
              grantId: original.id,
              requiredCapability: "progress.add",
            },
            fixture.adapters,
          ),
      ),
    ).rejects.toMatchObject({
      code: "PERMISSION_DENIED",
    });
  });
});

describe("recipient-scoped shared resource listing", () => {
  it("returns only explicitly shared resource summaries", async () => {
    const fixture = await createSharingFixture();

    const unshared = sharingResource(
      fixture.owner.uid,
    );

    await seedSharingResource(unshared);

    const grant = await createOwnedSharingGrant(
      fixture.owner.uid,
      fixture.selection,
      fixture.adapters,
    );

    const page = await listSharedResources(
      fixture.recipient.uid,
      {
        connectionId:
          fixture.connection.connectionId,
        module: "goals",
        resourceType: "goal",
      },
      fixture.adapters,
    );

    expect(page.items).toHaveLength(1);
    expect(page.items[0].grantId).toBe(grant.id);

    expect(page.items[0].resource).toEqual(
      fixture.resource,
    );

    expect(page.items[0]).not.toHaveProperty(
      "content",
    );

    expect(page.nextCursor).toBeNull();
  });

  it("isolates sharing across different recipients", async () => {
    const fixture = await createSharingFixture();
    const secondRecipient = await createAccount();

    const secondConnection =
      await createSharingConnection(
        fixture.owner,
        secondRecipient,
      );

    const firstGrant = await createOwnedSharingGrant(
      fixture.owner.uid,
      fixture.selection,
      fixture.adapters,
    );

    const secondGrant = await createOwnedSharingGrant(
      fixture.owner.uid,
      {
        ...fixture.selection,
        relationshipId:
          secondConnection.relationshipId,
        mode: "collaborative",
        capabilities: ["details.edit"],
      },
      fixture.adapters,
    );

    const first = await listSharedResources(
      fixture.recipient.uid,
      {},
      fixture.adapters,
    );

    const second = await listSharedResources(
      secondRecipient.uid,
      {},
      fixture.adapters,
    );

    expect(first.items).toHaveLength(1);
    expect(second.items).toHaveLength(1);

    expect(first.items[0].grantId).toBe(firstGrant.id);
    expect(second.items[0].grantId).toBe(secondGrant.id);

    expect(first.items[0].permissions.canCollaborate)
      .toBe(false);

    expect(second.items[0].permissions.capabilities)
      .toEqual(["details.edit"]);
  });

  it("supports pagination without duplicates or omissions", async () => {
    const fixture = await createSharingFixture();

    const resources = [
      fixture.resource,
      sharingResource(fixture.owner.uid),
      sharingResource(fixture.owner.uid),
      sharingResource(fixture.owner.uid),
      sharingResource(fixture.owner.uid),
    ];

    for (const resource of resources.slice(1)) {
      await seedSharingResource(resource);
    }

    const created = await createBulkSharingGrants(
      fixture.owner.uid,
      {
        selections: resources.map((resource) => ({
          ...fixture.selection,
          resource,
        })),
      },
      fixture.adapters,
    );

    const collected: string[] = [];

    let cursor: string | undefined;

    for (let index = 0; index < 5; index++) {
      const page = await listSharedResources(
        fixture.recipient.uid,
        {
          limit: 2,
          afterId: cursor,
        },
        fixture.adapters,
      );

      collected.push(
        ...page.items.map((item) => item.grantId),
      );

      if (page.nextCursor === null) {
        break;
      }

      expect(page.nextCursor).not.toBe(cursor);

      cursor = page.nextCursor;
    }

    expect(collected).toHaveLength(5);
    expect(new Set(collected).size).toBe(5);

    expect([...collected].sort()).toEqual(
      created.grants.map((grant) => grant.id).sort(),
    );
  });

  it("advances past inaccessible grants during pagination", async () => {
    const fixture = await createSharingFixture();

    const resources = [
      fixture.resource,
      sharingResource(fixture.owner.uid),
      sharingResource(fixture.owner.uid),
      sharingResource(fixture.owner.uid),
    ];

    for (const resource of resources.slice(1)) {
      await seedSharingResource(resource);
    }

    const created = await createBulkSharingGrants(
      fixture.owner.uid,
      {
        selections: resources.map((resource) => ({
          ...fixture.selection,
          resource,
        })),
      },
      fixture.adapters,
    );

    const ordered = [...created.grants].sort(
      (first, second) =>
        first.id < second.id
          ? -1
          : first.id > second.id
            ? 1
            : 0,
    );

    await seedSharingResource(
      ordered[0].resource,
      true,
    );

    await testResourceRef(
      ordered[1].resource,
    ).delete();

    const first = await listSharedResources(
      fixture.recipient.uid,
      { limit: 1 },
      fixture.adapters,
    );

    expect(first.items).toHaveLength(1);
    expect(first.items[0].grantId).toBe(ordered[2].id);
    expect(first.nextCursor).not.toBeNull();

    const second = await listSharedResources(
      fixture.recipient.uid,
      {
        limit: 1,
        afterId: first.nextCursor!,
      },
      fixture.adapters,
    );

    expect(second.items).toHaveLength(1);
    expect(second.items[0].grantId).toBe(ordered[3].id);
    expect(second.nextCursor).toBeNull();
  });
});

describe("shared resource relationship integrity", () => {
  it("denies access when the owner relationship no longer references the connection", async () => {
    const fixture = await createSharingFixture();

    const grant = await createOwnedSharingGrant(
      fixture.owner.uid,
      fixture.selection,
      fixture.adapters,
    );

    await getFirebaseAdminFirestore()
      .collection("users")
      .doc(fixture.owner.uid)
      .collection("relationships")
      .doc(fixture.connection.relationshipId)
      .update({
        connectionId: null,
      });

    await expect(
      getSharedResource(
        fixture.recipient.uid,
        { grantId: grant.id },
        fixture.adapters,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const page = await listSharedResources(
      fixture.recipient.uid,
      {},
      fixture.adapters,
    );

    expect(page.items).toHaveLength(0);
  });
});

const collaborativeProgressSchema =
  z.object({
    amount: z.number().int().min(0).max(1000),
    expectedVersion: z.number().int().nonnegative(),
  }).strict();

async function createCollaborativeFixture() {
  const fixture =
    await createSharingFixture();

  const grant =
    await createOwnedSharingGrant(
      fixture.owner.uid,
      {
        ...fixture.selection,
        mode: "collaborative",
        capabilities: ["progress.add"],
      },
      fixture.adapters,
    );

  const progressRef =
    getFirebaseAdminFirestore()
      .collection("users")
      .doc(fixture.owner.uid)
      .collection("relationshipTestProgress")
      .doc(fixture.resource.resourceId);

  await progressRef.set({
    progress: 0,
    version: 0,
    ownerUserId: fixture.owner.uid,
    lastModifiedBy: fixture.owner.uid,
  });

  const operation: CollaborativeMutationAdapter = {
    definition: {
      module: "goals",
      resourceType: "goal",
      operation: "progress.record",
      requiredCapability: "progress.add",
    },

    validatePayload(payload) {
      return collaborativeProgressSchema.parse(
        payload,
      );
    },

    async prepareMutation(
      transaction,
      context,
      input,
    ) {
      const payload =
        collaborativeProgressSchema.parse(input);

      const snapshot =
        await transaction.get(progressRef);

      const current = snapshot.data();

      if (
        !current ||
        current.ownerUserId !== context.ownerUserId ||
        context.resource.resourceId !==
          fixture.resource.resourceId
      ) {
        throw new Error(
          "Invalid authoritative test resource.",
        );
      }

      if (
        current.version !==
          payload.expectedVersion
      ) {
        throw new RelationshipDomainError(
          "CONFLICT",
          "Resource version has changed.",
        );
      }

      if (payload.amount === 0) {
        return {
          outcome: {
            changed: false,
            change: null,
          },

          apply() {
            throw new Error(
              "Unchanged operations must not apply writes.",
            );
          },
        };
      }

      const next = {
        progress:
          current.progress + payload.amount,

        version:
          current.version + 1,

        ownerUserId:
          current.ownerUserId,

        lastModifiedBy:
          context.actorUserId,
      };

      return {
        outcome: {
          changed: true,

          change: {
            actionLabel: "Added goal progress",
            resourceTitle: "Integration test goal",
            changedFields: ["progress"],
          },
        },

        apply(transaction) {
          transaction.set(
            progressRef,
            next,
          );
        },
      };
    },
  };

  const operations =
    createCollaborativeOperationRegistry(
      fixture.adapters.registry,
      [operation],
    );

  const request = {
    mutationId: randomUUID(),
    grantId: grant.id,
    expectedGrantRevision: grant.revision,
    resource: fixture.resource,
    operation: "progress.record",

    payload: {
      amount: 10,
      expectedVersion: 0,
    },
  };

  const dependencies = {
    resources: fixture.adapters,
    operations,
  };

  return {
    ...fixture,
    grant,
    request,
    dependencies,
    progressRef,
  };
}

type CollaborativeFixture =
  Awaited<
    ReturnType<typeof createCollaborativeFixture>
  >;

function collaborativeArtifactRefs(
  fixture: CollaborativeFixture,
  mutationId = fixture.request.mutationId,
) {
  const database =
    getFirebaseAdminFirestore();

  const actor =
    fixture.recipient.uid;

  const owner =
    fixture.owner.uid;

  const receiptId =
    createCollaborativeReceiptId(
      actor,
      mutationId,
    );

  const notificationId =
    createCollaborativeNotificationId(
      owner,
      actor,
      mutationId,
    );

  const activityId =
    createCollaborativeActivityId(
      actor,
      mutationId,
    );

  return {
    receiptId,
    notificationId,
    activityId,

    receipt:
      database
        .collection(
          "relationshipCollaborativeMutationReceipts",
        )
        .doc(receiptId),

    notification:
      database
        .collection("users")
        .doc(owner)
        .collection("notifications")
        .doc(notificationId),

    activity:
      database
        .collection("users")
        .doc(owner)
        .collection("collaborativeActivity")
        .doc(activityId),
  };
}

async function expectNoCollaborativeArtifacts(
  fixture: CollaborativeFixture,
  mutationId = fixture.request.mutationId,
) {
  const refs =
    collaborativeArtifactRefs(
      fixture,
      mutationId,
    );

  const snapshots =
    await Promise.all([
      refs.receipt.get(),
      refs.notification.get(),
      refs.activity.get(),
    ]);

  for (const snapshot of snapshots) {
    expect(snapshot.exists).toBe(false);
  }
}

describe("transactional collaborative modifications", () => {
  it("persists the resource, receipt, activity and owner notification", async () => {
    const fixture =
      await createCollaborativeFixture();

    const result =
      await executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      );

    expect(result.changed).toBe(true);

    const refs =
      collaborativeArtifactRefs(fixture);

    expect(result.notificationId)
      .toBe(refs.notificationId);

    const [
      progress,
      receiptSnapshot,
      notificationSnapshot,
      activitySnapshot,
    ] = await Promise.all([
      fixture.progressRef.get(),
      refs.receipt.get(),
      refs.notification.get(),
      refs.activity.get(),
    ]);

    expect(progress.data()).toMatchObject({
      progress: 10,
      version: 1,
      ownerUserId: fixture.owner.uid,
      lastModifiedBy: fixture.recipient.uid,
    });

    const receipt =
      parseStoredCollaborativeReceipt(
        receiptSnapshot.data(),
        refs.receiptId,
      );

    expect(receipt.result).toEqual(result);

    const notification =
      parseStoredCollaborativeNotification(
        notificationSnapshot.data(),
        fixture.owner.uid,
        refs.notificationId,
      );

    expect(notification).toMatchObject({
      recipientUserId: fixture.owner.uid,
      actorUserId: fixture.recipient.uid,
      mandatory: true,
      readAt: null,
    });

    const activity =
      parseStoredCollaborativeActivity(
        activitySnapshot.data(),
        fixture.owner.uid,
        refs.activityId,
      );

    expect(activity).toMatchObject({
      actorUserId: fixture.recipient.uid,
      ownerUserId: fixture.owner.uid,
      receiptId: refs.receiptId,
      notificationId: refs.notificationId,
      capability: "progress.add",
      grantId: fixture.grant.id,
      grantRevision: fixture.grant.revision,
    });

    expect(activity.occurredAt)
      .toBe(notification.createdAt);

    expect(activity.occurredAt)
      .toBe(result.completedAt);
  });

  it("records unchanged submissions without notifications or activity", async () => {
    const fixture =
      await createCollaborativeFixture();

    const result =
      await executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,

          payload: {
            amount: 0,
            expectedVersion: 0,
          },
        },
        fixture.dependencies,
      );

    expect(result.changed).toBe(false);
    expect(result.notificationId).toBeNull();

    const refs =
      collaborativeArtifactRefs(fixture);

    expect((await refs.receipt.get()).exists)
      .toBe(true);

    expect((await refs.notification.get()).exists)
      .toBe(false);

    expect((await refs.activity.get()).exists)
      .toBe(false);

    expect(
      (await fixture.progressRef.get()).data(),
    ).toMatchObject({
      progress: 0,
      version: 0,
    });
  });

  it("does not notify the modifying collaborator instead of the owner", async () => {
    const fixture =
      await createCollaborativeFixture();

    const result =
      await executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      );

    const recipientNotification =
      await getFirebaseAdminFirestore()
        .collection("users")
        .doc(fixture.recipient.uid)
        .collection("notifications")
        .doc(result.notificationId!)
        .get();

    expect(recipientNotification.exists)
      .toBe(false);
  });
});

describe("collaborative mutation idempotency and concurrency", () => {
  it("replays identical requests without repeating progress", async () => {
    const fixture =
      await createCollaborativeFixture();

    const first =
      await executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      );

    const second =
      await executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      );

    expect(second).toEqual(first);

    expect(
      (await fixture.progressRef.get()).data(),
    ).toMatchObject({
      progress: 10,
      version: 1,
    });

    const notifications =
      await getFirebaseAdminFirestore()
        .collection("users")
        .doc(fixture.owner.uid)
        .collection("notifications")
        .where(
          "mutationId",
          "==",
          fixture.request.mutationId,
        )
        .get();

    expect(notifications.size).toBe(1);
  });

  it("rejects conflicting reuse of a mutation identifier", async () => {
    const fixture =
      await createCollaborativeFixture();

    await executeCollaborativeMutation(
      fixture.recipient.uid,
      fixture.request,
      fixture.dependencies,
    );

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,

          payload: {
            amount: 50,
            expectedVersion: 1,
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect(
      (await fixture.progressRef.get()).data(),
    ).toMatchObject({
      progress: 10,
      version: 1,
    });
  });

  it("commits concurrent identical requests only once", async () => {
    const fixture =
      await createCollaborativeFixture();

    const results =
      await Promise.all([
        executeCollaborativeMutation(
          fixture.recipient.uid,
          fixture.request,
          fixture.dependencies,
        ),

        executeCollaborativeMutation(
          fixture.recipient.uid,
          fixture.request,
          fixture.dependencies,
        ),
      ]);

    expect(results[0]).toEqual(results[1]);

    expect(
      (await fixture.progressRef.get()).data(),
    ).toMatchObject({
      progress: 10,
      version: 1,
    });

    const notifications =
      await getFirebaseAdminFirestore()
        .collection("users")
        .doc(fixture.owner.uid)
        .collection("notifications")
        .where(
          "mutationId",
          "==",
          fixture.request.mutationId,
        )
        .get();

    expect(notifications.size).toBe(1);

    const activity =
      await getFirebaseAdminFirestore()
        .collection("users")
        .doc(fixture.owner.uid)
        .collection("collaborativeActivity")
        .where(
          "mutationId",
          "==",
          fixture.request.mutationId,
        )
        .get();

    expect(activity.size).toBe(1);
  });

  it("prevents concurrent stale resource modifications", async () => {
    const fixture =
      await createCollaborativeFixture();

    const secondRequest = {
      ...fixture.request,
      mutationId: randomUUID(),

      payload: {
        amount: 20,
        expectedVersion: 0,
      },
    };

    const results =
      await Promise.allSettled([
        executeCollaborativeMutation(
          fixture.recipient.uid,
          fixture.request,
          fixture.dependencies,
        ),

        executeCollaborativeMutation(
          fixture.recipient.uid,
          secondRequest,
          fixture.dependencies,
        ),
      ]);

    const successful =
      results.filter(
        (result) =>
          result.status === "fulfilled",
      );

    const rejected =
      results.filter(
        (result) =>
          result.status === "rejected",
      );

    expect(successful).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    expect(rejected[0]).toMatchObject({
      reason: {
        code: "CONFLICT",
      },
    });

    const current =
      (await fixture.progressRef.get()).data();

    expect(current?.version).toBe(1);

    expect([10, 20])
      .toContain(current?.progress);

    const failedMutationId =
      results[0].status === "rejected"
        ? fixture.request.mutationId
        : secondRequest.mutationId;

    await expectNoCollaborativeArtifacts(
      fixture,
      failedMutationId,
    );
  });
});

describe("collaborative mutation authorization", () => {
  it("rejects unrelated accounts", async () => {
    const fixture =
      await createCollaborativeFixture();

    const outsider =
      await createAccount();

    await expect(
      executeCollaborativeMutation(
        outsider.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    expect(
      (await fixture.progressRef.get()).data(),
    ).toMatchObject({
      progress: 0,
      version: 0,
    });

    await expectNoCollaborativeArtifacts(
      fixture,
    );
  });

  it("rejects collaborators without the required capability", async () => {
    const fixture =
      await createCollaborativeFixture();

    const updated =
      await updateOwnedSharingGrant(
        fixture.owner.uid,
        {
          grantId: fixture.grant.id,
          expectedRevision: fixture.grant.revision,
          mode: "collaborative",
          capabilities: ["details.edit"],
        },
        fixture.adapters,
      );

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          expectedGrantRevision: updated.revision,
        },
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "PERMISSION_DENIED",
    });

    await expectNoCollaborativeArtifacts(
      fixture,
    );
  });

  it("rejects read-only sharing grants", async () => {
    const fixture =
      await createCollaborativeFixture();

    const updated =
      await updateOwnedSharingGrant(
        fixture.owner.uid,
        {
          grantId: fixture.grant.id,
          expectedRevision: fixture.grant.revision,
          mode: "shared",
          capabilities: [],
        },
        fixture.adapters,
      );

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          expectedGrantRevision: updated.revision,
        },
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "PERMISSION_DENIED",
    });

    await expectNoCollaborativeArtifacts(
      fixture,
    );
  });

  it("rejects stale sharing grant revisions", async () => {
    const fixture =
      await createCollaborativeFixture();

    await updateOwnedSharingGrant(
      fixture.owner.uid,
      {
        grantId: fixture.grant.id,
        expectedRevision: fixture.grant.revision,
        mode: "collaborative",
        capabilities: [
          "progress.add",
          "details.edit",
        ],
      },
      fixture.adapters,
    );

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    await expectNoCollaborativeArtifacts(
      fixture,
    );
  });

  it("rejects new modifications after sharing is revoked", async () => {
    const fixture =
      await createCollaborativeFixture();

    await revokeOwnedSharingGrant(
      fixture.owner.uid,
      {
        grantId: fixture.grant.id,
        expectedRevision: fixture.grant.revision,
      },
    );

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await expectNoCollaborativeArtifacts(
      fixture,
    );
  });

  it("rejects new modifications after disconnection", async () => {
    const fixture =
      await createCollaborativeFixture();

    await disconnectOwnedConnection(
      fixture.owner.uid,
      {
        connectionId:
          fixture.connection.connectionId,
      },
    );

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await expectNoCollaborativeArtifacts(
      fixture,
    );
  });

  it("preserves completed historical activity after disconnection", async () => {
    const fixture =
      await createCollaborativeFixture();

    const original =
      await executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      );

    await disconnectOwnedConnection(
      fixture.owner.uid,
      {
        connectionId:
          fixture.connection.connectionId,
      },
    );

    const refs =
      collaborativeArtifactRefs(fixture);

    expect((await refs.activity.get()).exists)
      .toBe(true);

    expect((await refs.notification.get()).exists)
      .toBe(true);

    const replay =
      await executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      );

    expect(replay).toEqual(original);

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          mutationId: randomUUID(),

          payload: {
            amount: 10,
            expectedVersion: 1,
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    expect(
      (await fixture.progressRef.get()).data(),
    ).toMatchObject({
      progress: 10,
      version: 1,
    });
  });

  it("rejects archived authoritative resources", async () => {
    const fixture =
      await createCollaborativeFixture();

    await seedSharingResource(
      fixture.resource,
      true,
    );

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await expectNoCollaborativeArtifacts(
      fixture,
    );
  });

  it("rejects deleted authoritative resources", async () => {
    const fixture =
      await createCollaborativeFixture();

    await testResourceRef(
      fixture.resource,
    ).delete();

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await expectNoCollaborativeArtifacts(
      fixture,
    );
  });
});

describe("collaborative mutation atomic rollback", () => {
  it("rolls back resource changes when notification creation fails", async () => {
    const fixture =
      await createCollaborativeFixture();

    const refs =
      collaborativeArtifactRefs(fixture);

    const existing = {
      testCollision: true,
    };

    await refs.notification.create(
      existing,
    );

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toThrow();

    expect(
      (await fixture.progressRef.get()).data(),
    ).toMatchObject({
      progress: 0,
      version: 0,
      ownerUserId: fixture.owner.uid,
    });

    expect((await refs.receipt.get()).exists)
      .toBe(false);

    expect((await refs.activity.get()).exists)
      .toBe(false);

    expect(
      (await refs.notification.get()).data(),
    ).toEqual(existing);
  });

  it("rolls back resource changes when activity creation fails", async () => {
    const fixture =
      await createCollaborativeFixture();

    const refs =
      collaborativeArtifactRefs(fixture);

    const existing = {
      testCollision: true,
    };

    await refs.activity.create(
      existing,
    );

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toThrow();

    expect(
      (await fixture.progressRef.get()).data(),
    ).toMatchObject({
      progress: 0,
      version: 0,
    });

    expect((await refs.receipt.get()).exists)
      .toBe(false);

    expect((await refs.notification.get()).exists)
      .toBe(false);

    expect(
      (await refs.activity.get()).data(),
    ).toEqual(existing);
  });

  it("allows a failed mutation to be retried after the conflict is removed", async () => {
    const fixture =
      await createCollaborativeFixture();

    const refs =
      collaborativeArtifactRefs(fixture);

    await refs.notification.create({
      testCollision: true,
    });

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toThrow();

    await refs.notification.delete();

    const result =
      await executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      );

    expect(result.changed).toBe(true);

    expect(
      (await fixture.progressRef.get()).data(),
    ).toMatchObject({
      progress: 10,
      version: 1,
    });

    expect((await refs.receipt.get()).exists)
      .toBe(true);

    expect((await refs.activity.get()).exists)
      .toBe(true);

    expect((await refs.notification.get()).exists)
      .toBe(true);
  });
});


import {
  getOwnedNotification,
  listOwnedNotifications,
  getOwnedNotificationUnreadCount,
} from "@/features/notifications/server/notificationQueries";

import {
  setOwnedNotificationReadState,
} from "@/features/notifications/server/notificationReadMutations";

async function configureNotificationPreferences(
  userId: string,
  enabled = true,
  relationshipNotifications = true,
  sharingNotifications = true,
) {
  await getFirebaseAdminFirestore()
    .collection(COLLECTIONS.USERS)
    .doc(userId)
    .collection(COLLECTIONS.PREFERENCES)
    .doc(DOCUMENTS.GENERAL_PREFERENCES)
    .set({
      notifications: {
        enabled,
        scheduleReminders: false,
        habitReminders: false,
        hydrationReminders: false,
        journalReminders: false,
        weeklyReviewReminders: false,
        relationshipNotifications,
        sharingNotifications,
      },
    }, { merge: true });
}

describe("notification delivery integration", () => {
  it("delivers invitations and acceptance without duplicate notifications", async () => {
    const sender = await createAccount();
    const recipient = await createAccount();

    await configureNotificationPreferences(sender.uid);
    await configureNotificationPreferences(recipient.uid);

    const submission =
      await submitInvitation(sender, recipient);

    const invitationId =
      requireInvitationId(submission.invitationId);

    const received = await listOwnedNotifications(
      recipient.uid,
      {
        type: "relationship.invitation.received",
      },
    );

    expect(received.items).toHaveLength(1);

    expect(received.items[0]).toMatchObject({
      actorUserId: sender.uid,
      recipientUserId: recipient.uid,
      invitationId,
      mandatory: false,
      readAt: null,
    });

    const accepted = await acceptReceivedInvitation(
      recipient.uid,
      { invitationId },
    );

    await acceptReceivedInvitation(
      recipient.uid,
      { invitationId },
    );

    const notifications =
      await listOwnedNotifications(sender.uid, {
        type: "relationship.invitation.accepted",
      });

    expect(notifications.items).toHaveLength(1);

    expect(notifications.items[0]).toMatchObject({
      actorUserId: recipient.uid,
      recipientUserId: sender.uid,
      invitationId,
      connectionId: accepted.connectionId,
    });
  });

  it("suppresses optional relationship notifications without blocking invitations", async () => {
    const sender = await createAccount();
    const recipient = await createAccount();

    await configureNotificationPreferences(
      recipient.uid,
      true,
      false,
      true,
    );

    const submission =
      await submitInvitation(sender, recipient);

    expect(submission.invitationId).not.toBeNull();

    const notifications =
      await listOwnedNotifications(recipient.uid);

    expect(notifications.items).toHaveLength(0);
  });

  it("delivers sharing and permission change notifications", async () => {
    const fixture = await createSharingFixture();

    await configureNotificationPreferences(
      fixture.recipient.uid,
    );

    const grant = await createOwnedSharingGrant(
      fixture.owner.uid,
      fixture.selection,
      fixture.adapters,
    );

    await createOwnedSharingGrant(
      fixture.owner.uid,
      fixture.selection,
      fixture.adapters,
    );

    const updated = await updateOwnedSharingGrant(
      fixture.owner.uid,
      {
        grantId: grant.id,
        expectedRevision: grant.revision,
        mode: "collaborative",
        capabilities: ["progress.add"],
      },
      fixture.adapters,
    );

    await revokeOwnedSharingGrant(
      fixture.owner.uid,
      {
        grantId: updated.id,
        expectedRevision: updated.revision,
      },
    );

    const page = await listOwnedNotifications(
      fixture.recipient.uid,
    );

    const events = page.items.filter(
      (notification) =>
        "grantId" in notification &&
        notification.grantId === grant.id,
    );

    expect(events.map((event) => event.type).sort())
      .toEqual([
        "relationship.resource.shared",
        "relationship.resource.collaborationGranted",
        "relationship.resource.permissionRevoked",
      ].sort());
  });

  it("suppresses optional sharing notifications independently", async () => {
    const fixture = await createSharingFixture();

    await configureNotificationPreferences(
      fixture.recipient.uid,
      true,
      true,
      false,
    );

    const grant = await createOwnedSharingGrant(
      fixture.owner.uid,
      fixture.selection,
      fixture.adapters,
    );

    expect(grant.status).toBe("active");

    const page = await listOwnedNotifications(
      fixture.recipient.uid,
      {
        type: "relationship.resource.shared",
      },
    );

    expect(page.items).toHaveLength(0);
  });

  it("always delivers mandatory owner notifications despite disabled preferences", async () => {
    const fixture =
      await createCollaborativeFixture();

    await configureNotificationPreferences(
      fixture.owner.uid,
      false,
      false,
      false,
    );

    const result =
      await executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      );

    expect(result.notificationId).not.toBeNull();

    const notification = await getOwnedNotification(
      fixture.owner.uid,
      {
        notificationId: result.notificationId!,
      },
    );

    expect(notification).toMatchObject({
      type: "collaboration.resource.changed",
      mandatory: true,
      recipientUserId: fixture.owner.uid,
      actorUserId: fixture.recipient.uid,
      readAt: null,
    });

    await expect(
      getOwnedNotification(
        fixture.recipient.uid,
        {
          notificationId: result.notificationId!,
        },
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("preserves notification history after disconnection", async () => {
    const fixture = await createSharingFixture();

    await configureNotificationPreferences(
      fixture.recipient.uid,
    );

    await createOwnedSharingGrant(
      fixture.owner.uid,
      fixture.selection,
      fixture.adapters,
    );

    await disconnectOwnedConnection(
      fixture.owner.uid,
      {
        connectionId:
          fixture.connection.connectionId,
      },
    );

    await disconnectOwnedConnection(
      fixture.owner.uid,
      {
        connectionId:
          fixture.connection.connectionId,
      },
    );

    const page = await listOwnedNotifications(
      fixture.recipient.uid,
    );

    expect(
      page.items.filter(
        (item) =>
          item.type === "relationship.resource.shared",
      ),
    ).toHaveLength(1);

    expect(
      page.items.filter(
        (item) =>
          item.type === "relationship.connection.disconnected",
      ),
    ).toHaveLength(1);
  });
});

describe("notification retrieval and read state integration", () => {
  it("isolates notification retrieval and read-state changes", async () => {
    const fixture =
      await createCollaborativeFixture();

    const result =
      await executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      );

    const notificationId = result.notificationId!;

    await expect(
      setOwnedNotificationReadState(
        fixture.recipient.uid,
        {
          notificationId,
          state: "read",
        },
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const before = await getOwnedNotification(
      fixture.owner.uid,
      { notificationId },
    );

    expect(before.readAt).toBeNull();

    const read = await setOwnedNotificationReadState(
      fixture.owner.uid,
      {
        notificationId,
        state: "read",
      },
    );

    expect(read.changed).toBe(true);
    expect(read.readAt).not.toBeNull();

    const replay = await setOwnedNotificationReadState(
      fixture.owner.uid,
      {
        notificationId,
        state: "read",
      },
    );

    expect(replay.changed).toBe(false);
    expect(replay.readAt).toBe(read.readAt);

    const unread =
      await setOwnedNotificationReadState(
        fixture.owner.uid,
        {
          notificationId,
          state: "unread",
        },
      );

    expect(unread.changed).toBe(true);
    expect(unread.readAt).toBeNull();
  });

  it("keeps unread counts consistent with persisted read state", async () => {
    const sender = await createAccount();
    const recipient = await createAccount();

    await configureNotificationPreferences(
      recipient.uid,
    );

    await submitInvitation(sender, recipient);

    const page = await listOwnedNotifications(
      recipient.uid,
      { unreadOnly: true },
    );

    expect(page.items).toHaveLength(1);

    expect(
      await getOwnedNotificationUnreadCount(
        recipient.uid,
      ),
    ).toEqual({
      unreadCount: 1,
    });

    await setOwnedNotificationReadState(
      recipient.uid,
      {
        notificationId: page.items[0].id,
        state: "read",
      },
    );

    expect(
      await getOwnedNotificationUnreadCount(
        recipient.uid,
      ),
    ).toEqual({
      unreadCount: 0,
    });

    const history = await listOwnedNotifications(
      recipient.uid,
    );

    expect(history.items).toHaveLength(1);
    expect(history.items[0].readAt).not.toBeNull();

    const unread = await listOwnedNotifications(
      recipient.uid,
      { unreadOnly: true },
    );

    expect(unread.items).toHaveLength(0);
  });
});


import {
  setBulkOwnedNotificationReadState,
} from "@/features/notifications/server/notificationReadMutations";

import {
  markAllOwnedNotificationsRead,
} from "@/features/notifications/server/markAllNotificationsRead";

import {
  persistRelationshipNotification,
} from "@/features/notifications/server/notificationPersistence";

async function seedNotificationHistory(
  recipientUserId: string,
  actorUserId: string,
  count: number,
  createdAt = "2025-01-01T12:00:00.000Z",
) {
  const results = [];

  for (let index = 0; index < count; index += 1) {
    results.push(
      await persistRelationshipNotification({
        type: "relationship.invitation.received",
        recipientUserId,
        actorUserId,
        invitationId: randomUUID(),
        createdAt,
      }),
    );
  }

  return results.map(
    (result) => result.notificationId,
  );
}

describe("notification bulk operations integration", () => {
  it("paginates notifications with identical timestamps without omissions or duplicates", async () => {
    const owner = await createAccount();
    const actor = await createAccount();

    const expectedIds =
      await seedNotificationHistory(
        owner.uid,
        actor.uid,
        13,
      );

    const receivedIds: string[] = [];

    let cursor: string | undefined;

    for (let pageIndex = 0; pageIndex < 4; pageIndex += 1) {
      const page = await listOwnedNotifications(
        owner.uid,
        {
          limit: 4,
          ...(cursor ? { cursor } : {}),
        },
      );

      receivedIds.push(
        ...page.items.map((item) => item.id),
      );

      if (page.nextCursor === null) {
        expect(pageIndex).toBe(3);
        break;
      }

      expect(page.nextCursor).not.toBe(cursor);

      cursor = page.nextCursor;
    }

    expect(receivedIds).toHaveLength(13);

    expect(new Set(receivedIds).size).toBe(13);

    expect(receivedIds).toEqual(
      [...expectedIds].sort().reverse(),
    );
  });

  it("rejects cursors belonging to another account or filter", async () => {
    const owner = await createAccount();
    const actor = await createAccount();

    await seedNotificationHistory(
      owner.uid,
      actor.uid,
      3,
    );

    const page = await listOwnedNotifications(
      owner.uid,
      { limit: 1 },
    );

    expect(page.nextCursor).not.toBeNull();

    const cursor = page.nextCursor!;

    await expect(
      listOwnedNotifications(actor.uid, {
        limit: 1,
        cursor,
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    await expect(
      listOwnedNotifications(owner.uid, {
        limit: 1,
        cursor,
        unreadOnly: true,
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    await expect(
      listOwnedNotifications(owner.uid, {
        limit: 1,
        cursor,
        type: "relationship.invitation.received",
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("updates multiple notifications atomically and preserves event content", async () => {
    const owner = await createAccount();
    const actor = await createAccount();

    const notificationIds =
      await seedNotificationHistory(
        owner.uid,
        actor.uid,
        5,
      );

    const before = await listOwnedNotifications(
      owner.uid,
    );

    const result =
      await setBulkOwnedNotificationReadState(
        owner.uid,
        {
          notificationIds,
          state: "read",
        },
      );

    expect(result.changedCount).toBe(5);
    expect(result.results).toHaveLength(5);

    expect(
      result.results.every(
        (item) =>
          item.changed &&
          item.readAt !== null,
      ),
    ).toBe(true);

    const after = await listOwnedNotifications(
      owner.uid,
    );

    expect(after.items).toEqual(
      before.items.map((notification) => ({
        ...notification,
        readAt: result.results.find(
          (item) =>
            item.notificationId === notification.id,
        )!.readAt,
      })),
    );

    const replay =
      await setBulkOwnedNotificationReadState(
        owner.uid,
        {
          notificationIds,
          state: "read",
        },
      );

    expect(replay.changedCount).toBe(0);

    expect(
      await getOwnedNotificationUnreadCount(
        owner.uid,
      ),
    ).toEqual({
      unreadCount: 0,
    });
  });

  it("rolls back the entire bulk update when any notification is missing or unauthorized", async () => {
    const owner = await createAccount();
    const actor = await createAccount();

    const ownerIds =
      await seedNotificationHistory(
        owner.uid,
        actor.uid,
        3,
      );

    const otherIds =
      await seedNotificationHistory(
        actor.uid,
        owner.uid,
        1,
      );

    for (const invalidId of [
      randomUUID(),
      otherIds[0],
    ]) {
      await expect(
        setBulkOwnedNotificationReadState(
          owner.uid,
          {
            notificationIds: [
              ...ownerIds,
              invalidId,
            ],
            state: "read",
          },
        ),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    }

    expect(
      await getOwnedNotificationUnreadCount(
        owner.uid,
      ),
    ).toEqual({
      unreadCount: 3,
    });

    expect(
      await getOwnedNotificationUnreadCount(
        actor.uid,
      ),
    ).toEqual({
      unreadCount: 1,
    });
  });

  it("rejects duplicate notification identifiers", async () => {
    const owner = await createAccount();
    const actor = await createAccount();

    const [notificationId] =
      await seedNotificationHistory(
        owner.uid,
        actor.uid,
        1,
      );

    await expect(
      setBulkOwnedNotificationReadState(
        owner.uid,
        {
          notificationIds: [
            notificationId,
            notificationId,
          ],
          state: "read",
        },
      ),
    ).rejects.toThrow();

    expect(
      await getOwnedNotificationUnreadCount(
        owner.uid,
      ),
    ).toEqual({
      unreadCount: 1,
    });
  });

  it("marks notifications as read across multiple bounded batches", async () => {
    const owner = await createAccount();
    const actor = await createAccount();

    await seedNotificationHistory(
      owner.uid,
      actor.uid,
      105,
    );

    const first =
      await markAllOwnedNotificationsRead(
        owner.uid,
      );

    expect(first.changedCount).toBe(100);
    expect(first.hasMore).toBe(true);

    expect(
      await getOwnedNotificationUnreadCount(
        owner.uid,
      ),
    ).toEqual({
      unreadCount: 5,
    });

    const second =
      await markAllOwnedNotificationsRead(
        owner.uid,
        {
          cutoff: first.cutoff,
        },
      );

    expect(second.changedCount).toBe(5);
    expect(second.hasMore).toBe(false);
    expect(second.cutoff).toBe(first.cutoff);

    const replay =
      await markAllOwnedNotificationsRead(
        owner.uid,
        {
          cutoff: first.cutoff,
        },
      );

    expect(replay.changedCount).toBe(0);
    expect(replay.hasMore).toBe(false);

    expect(
      await getOwnedNotificationUnreadCount(
        owner.uid,
      ),
    ).toEqual({
      unreadCount: 0,
    });
  }, 60000);

  it("preserves notifications created after the mark-all cutoff", async () => {
    const owner = await createAccount();
    const actor = await createAccount();

    await seedNotificationHistory(
      owner.uid,
      actor.uid,
      3,
      "2025-01-01T12:00:00.000Z",
    );

    const newerIds =
      await seedNotificationHistory(
        owner.uid,
        actor.uid,
        2,
        "2025-01-03T12:00:00.000Z",
      );

    const result =
      await markAllOwnedNotificationsRead(
        owner.uid,
        {
          cutoff: "2025-01-02T12:00:00.000Z",
        },
      );

    expect(result.changedCount).toBe(3);
    expect(result.hasMore).toBe(false);

    const unread =
      await listOwnedNotifications(
        owner.uid,
        {
          unreadOnly: true,
        },
      );

    expect(
      unread.items.map((item) => item.id).sort(),
    ).toEqual(
      [...newerIds].sort(),
    );
  });

  it("rejects future mark-all cutoff timestamps", async () => {
    const owner = await createAccount();

    await expect(
      markAllOwnedNotificationsRead(
        owner.uid,
        {
          cutoff: new Date(
            Date.now() + 86400000,
          ).toISOString(),
        },
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });

  it("handles concurrent overlapping read-state mutations", async () => {
    const owner = await createAccount();
    const actor = await createAccount();

    const notificationIds =
      await seedNotificationHistory(
        owner.uid,
        actor.uid,
        6,
      );

    const results = await Promise.all([
      setBulkOwnedNotificationReadState(
        owner.uid,
        {
          notificationIds:
            notificationIds.slice(0, 4),
          state: "read",
        },
      ),

      setBulkOwnedNotificationReadState(
        owner.uid,
        {
          notificationIds:
            notificationIds.slice(2),
          state: "read",
        },
      ),
    ]);

    expect(
      results.reduce(
        (total, result) =>
          total + result.changedCount,
        0,
      ),
    ).toBe(6);

    expect(
      await getOwnedNotificationUnreadCount(
        owner.uid,
      ),
    ).toEqual({
      unreadCount: 0,
    });

    await setBulkOwnedNotificationReadState(
      owner.uid,
      {
        notificationIds,
        state: "unread",
      },
    );

    expect(
      await getOwnedNotificationUnreadCount(
        owner.uid,
      ),
    ).toEqual({
      unreadCount: 6,
    });
  });

  it("deduplicates concurrent creation of the same notification", async () => {
    const owner = await createAccount();
    const actor = await createAccount();

    const input = {
      type: "relationship.invitation.received",
      recipientUserId: owner.uid,
      actorUserId: actor.uid,
      invitationId: randomUUID(),
      createdAt: new Date().toISOString(),
    } as const;

    const results = await Promise.all([
      persistRelationshipNotification(input),
      persistRelationshipNotification(input),
      persistRelationshipNotification(input),
    ]);

    expect(
      new Set(
        results.map(
          (result) => result.notificationId,
        ),
      ).size,
    ).toBe(1);

    expect(
      results.filter(
        (result) => result.created,
      ),
    ).toHaveLength(1);

    expect(
      await getOwnedNotificationUnreadCount(
        owner.uid,
      ),
    ).toEqual({
      unreadCount: 1,
    });
  });

  it("preserves mandatory notification content during mark-all operations", async () => {
    const fixture =
      await createCollaborativeFixture();

    const mutation =
      await executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      );

    const notificationId =
      mutation.notificationId!;

    const before =
      await getOwnedNotification(
        fixture.owner.uid,
        { notificationId },
      );

    expect(before.mandatory).toBe(true);
    expect(before.readAt).toBeNull();

    await markAllOwnedNotificationsRead(
      fixture.owner.uid,
    );

    const after =
      await getOwnedNotification(
        fixture.owner.uid,
        { notificationId },
      );

    expect(after.readAt).not.toBeNull();

    expect(after).toEqual({
      ...before,
      readAt: after.readAt,
    });

    expect(after.mandatory).toBe(true);
  });
});

/* =========================================================
   Production Schedule collaborative integration
========================================================= */

import {
  createProductionRelationshipRegistries,
} from "../resources/productionRegistry";

import {
  createTestDailyScheduleRecord,
} from "@/features/schedule/testing/fixtures";

async function createProductionScheduleFixture(
  mode: "shared" | "collaborative" = "collaborative",
) {
  const owner = await createAccount();
  const recipient = await createAccount();

  const connection =
    await createSharingConnection(owner, recipient);

  const dependencies =
    createProductionRelationshipRegistries();

  const record = createTestDailyScheduleRecord({
    userId: owner.uid,
  });

  const resource = {
    module: "schedule" as const,
    resourceType: "daily-record",
    resourceId: record.id,
    ownerUserId: owner.uid,
  };

  const database = getFirebaseAdminFirestore();

  const recordRef = database
    .collection(COLLECTIONS.USERS)
    .doc(owner.uid)
    .collection(COLLECTIONS.DAILY_RECORDS)
    .doc(record.id);

  await recordRef.set(
    JSON.parse(JSON.stringify(record)),
  );

  const grant = await createOwnedSharingGrant(
    owner.uid,
    {
      relationshipId: connection.relationshipId,
      resource,
      mode,
      capabilities:
        mode === "collaborative"
          ? ["progress.edit"]
          : [],
    },
    dependencies.resources,
  );

  const request = {
    mutationId: randomUUID(),
    grantId: grant.id,
    expectedGrantRevision: grant.revision,
    resource,
    operation: "progress.update",
    payload: {
      occurrenceId:
        record.activities[0].activity.occurrenceId,
      status: "completed",
    },
  };

  function artifactRefs(
    mutationId = request.mutationId,
  ) {
    const receiptId =
      createCollaborativeReceiptId(
        recipient.uid,
        mutationId,
      );

    const notificationId =
      createCollaborativeNotificationId(
        owner.uid,
        recipient.uid,
        mutationId,
      );

    const activityId =
      createCollaborativeActivityId(
        recipient.uid,
        mutationId,
      );

    return {
      receiptId,
      notificationId,
      activityId,

      receipt: database
        .collection(
          "relationshipCollaborativeMutationReceipts",
        )
        .doc(receiptId),

      notification: database
        .collection("users")
        .doc(owner.uid)
        .collection("notifications")
        .doc(notificationId),

      activity: database
        .collection("users")
        .doc(owner.uid)
        .collection("collaborativeActivity")
        .doc(activityId),
    };
  }

  return {
    owner,
    recipient,
    connection,
    dependencies,
    record,
    recordRef,
    resource,
    grant,
    request,
    artifactRefs,
  };
}

type ProductionScheduleFixture =
  Awaited<
    ReturnType<typeof createProductionScheduleFixture>
  >;

async function expectNoScheduleMutationArtifacts(
  fixture: ProductionScheduleFixture,
  mutationId = fixture.request.mutationId,
) {
  const refs = fixture.artifactRefs(mutationId);

  const snapshots = await Promise.all([
    refs.receipt.get(),
    refs.activity.get(),
    refs.notification.get(),
  ]);

  for (const snapshot of snapshots) {
    expect(snapshot.exists).toBe(false);
  }
}

describe("production Schedule collaborative executor", () => {
  it("atomically persists progress and collaborative artifacts", async () => {
    const fixture =
      await createProductionScheduleFixture();

    const result = await executeCollaborativeMutation(
      fixture.recipient.uid,
      fixture.request,
      fixture.dependencies,
    );

    expect(result.changed).toBe(true);

    const refs = fixture.artifactRefs();

    const [
      record,
      receiptSnapshot,
      notificationSnapshot,
      activitySnapshot,
    ] = await Promise.all([
      fixture.recordRef.get(),
      refs.receipt.get(),
      refs.notification.get(),
      refs.activity.get(),
    ]);

    expect(record.data()?.activities[0].progress)
      .toMatchObject({
        status: "completed",
        completionPercentage: 100,
      });

    expect(result.notificationId)
      .toBe(refs.notificationId);

    expect(receiptSnapshot.exists).toBe(true);
    expect(notificationSnapshot.exists).toBe(true);
    expect(activitySnapshot.exists).toBe(true);

    const receipt = parseStoredCollaborativeReceipt(
      receiptSnapshot.data(),
      refs.receiptId,
    );

    expect(receipt.result).toEqual(result);

    expect(record.data()?.userId)
      .toBe(fixture.owner.uid);
  });

  it("returns the original result for an idempotent retry", async () => {
    const fixture =
      await createProductionScheduleFixture();

    const first = await executeCollaborativeMutation(
      fixture.recipient.uid,
      fixture.request,
      fixture.dependencies,
    );

    const before = await fixture.recordRef.get();

    const second = await executeCollaborativeMutation(
      fixture.recipient.uid,
      fixture.request,
      fixture.dependencies,
    );

    const after = await fixture.recordRef.get();

    expect(second).toEqual(first);
    expect(after.data()).toEqual(before.data());
    expect(after.updateTime).toEqual(before.updateTime);
  });

  it("rejects a read-only recipient", async () => {
    const fixture =
      await createProductionScheduleFixture("shared");

    const before = await fixture.recordRef.get();

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    expect((await fixture.recordRef.get()).data())
      .toEqual(before.data());

    await expectNoScheduleMutationArtifacts(fixture);
  });

  it("rejects an unrelated account", async () => {
    const fixture =
      await createProductionScheduleFixture();

    const outsider = await createAccount();

    const before = await fixture.recordRef.get();

    await expect(
      executeCollaborativeMutation(
        outsider.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    expect((await fixture.recordRef.get()).data())
      .toEqual(before.data());

    await expectNoScheduleMutationArtifacts(fixture);
  });

  it("rejects a stale grant revision", async () => {
    const fixture =
      await createProductionScheduleFixture();

    const before = await fixture.recordRef.get();

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          expectedGrantRevision:
            fixture.grant.revision + 1,
        },
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    expect((await fixture.recordRef.get()).data())
      .toEqual(before.data());

    await expectNoScheduleMutationArtifacts(fixture);
  });

  it("records a no-op without resource writes or notifications", async () => {
    const fixture =
      await createProductionScheduleFixture();

    const before = await fixture.recordRef.get();

    const result = await executeCollaborativeMutation(
      fixture.recipient.uid,
      {
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          status: "pending",
        },
      },
      fixture.dependencies,
    );

    const after = await fixture.recordRef.get();

    expect(result.changed).toBe(false);
    expect(result.notificationId).toBeNull();

    expect(after.data()).toEqual(before.data());
    expect(after.updateTime).toEqual(before.updateTime);

    const refs = fixture.artifactRefs();

    expect((await refs.receipt.get()).exists)
      .toBe(true);

    expect((await refs.notification.get()).exists)
      .toBe(false);

    expect((await refs.activity.get()).exists)
      .toBe(false);
  });

  it("rejects private progress field injection", async () => {
    const fixture =
      await createProductionScheduleFixture();

    const before = await fixture.recordRef.get();

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            notes: "Unauthorized modification",
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toThrow();

    expect((await fixture.recordRef.get()).data())
      .toEqual(before.data());

    await expectNoScheduleMutationArtifacts(fixture);
  });

  it("rejects modifications to finalized schedules", async () => {
    const fixture =
      await createProductionScheduleFixture();

    await fixture.recordRef.update({
      finalizedAt: new Date().toISOString(),
    });

    const before = await fixture.recordRef.get();

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect((await fixture.recordRef.get()).data())
      .toEqual(before.data());

    await expectNoScheduleMutationArtifacts(fixture);
  });
});

async function createProductionTemplateFixture(
  capabilities: string[] = ["template.edit"],
  mode: "shared" | "collaborative" = "collaborative",
) {
  const { createTestScheduleTemplate } =
    await import("@/features/schedule/testing/fixtures");

  const owner = await createAccount();
  const recipient = await createAccount();

  const connection =
    await createSharingConnection(owner, recipient);

  const dependencies =
    createProductionRelationshipRegistries();

  const template = createTestScheduleTemplate({
    userId: owner.uid,
  });

  const database = getFirebaseAdminFirestore();

  const ownerRef = database
    .collection(COLLECTIONS.USERS)
    .doc(owner.uid);

  const templateRef = ownerRef
    .collection(COLLECTIONS.SCHEDULE_TEMPLATES)
    .doc(template.id);

  const revisionRef = ownerRef
    .collection("scheduleMetadata")
    .doc("state");

  await templateRef.set(
    JSON.parse(JSON.stringify(template)),
  );

  const resource = {
    module: "schedule" as const,
    resourceType: "template",
    resourceId: template.id,
    ownerUserId: owner.uid,
  };

  const grant = await createOwnedSharingGrant(
    owner.uid,
    {
      relationshipId: connection.relationshipId,
      resource,
      mode,
      capabilities:
        mode === "collaborative"
          ? capabilities
          : [],
    },
    dependencies.resources,
  );

  const request = {
    mutationId: randomUUID(),
    grantId: grant.id,
    expectedGrantRevision: grant.revision,
    resource,
    operation: "template.update",
    payload: {
      expectedVersion: template.version,
      changes: {
        name: "Collaboratively updated template",
      },
    },
  };

  const receiptId = createCollaborativeReceiptId(
    recipient.uid,
    request.mutationId,
  );

  const notificationId =
    createCollaborativeNotificationId(
      owner.uid,
      recipient.uid,
      request.mutationId,
    );

  const activityId = createCollaborativeActivityId(
    recipient.uid,
    request.mutationId,
  );

  const artifacts = {
    receipt: database
      .collection("relationshipCollaborativeMutationReceipts")
      .doc(receiptId),

    notification: ownerRef
      .collection("notifications")
      .doc(notificationId),

    activity: ownerRef
      .collection("collaborativeActivity")
      .doc(activityId),
  };

  return {
    owner,
    recipient,
    dependencies,
    template,
    templateRef,
    revisionRef,
    request,
    artifacts,
    receiptId,
    notificationId,
  };
}

type ProductionTemplateFixture =
  Awaited<ReturnType<typeof createProductionTemplateFixture>>;

async function expectNoTemplateMutationWrites(
  fixture: ProductionTemplateFixture,
) {
  expect(
    (await fixture.templateRef.get()).data()?.version,
  ).toBe(fixture.template.version);

  expect((await fixture.revisionRef.get()).exists)
    .toBe(false);

  for (const reference of Object.values(fixture.artifacts)) {
    expect((await reference.get()).exists)
      .toBe(false);
  }
}

describe("production Schedule template collaboration", () => {
  it("atomically persists template changes, revisions, and collaborative artifacts", async () => {
    const fixture =
      await createProductionTemplateFixture();

    const result = await executeCollaborativeMutation(
      fixture.recipient.uid,
      fixture.request,
      fixture.dependencies,
    );

    expect(result.changed).toBe(true);

    expect(
      (await fixture.templateRef.get()).data(),
    ).toMatchObject({
      userId: fixture.owner.uid,
      name: "Collaboratively updated template",
      version: 2,
    });

    expect(
      (await fixture.revisionRef.get()).data(),
    ).toMatchObject({
      userId: fixture.owner.uid,
      revision: 1,
    });

    expect(result.notificationId)
      .toBe(fixture.notificationId);

    const receipt = parseStoredCollaborativeReceipt(
      (await fixture.artifacts.receipt.get()).data(),
      fixture.receiptId,
    );

    expect(receipt.result).toEqual(result);

    expect(
      (await fixture.artifacts.notification.get()).exists,
    ).toBe(true);

    expect(
      (await fixture.artifacts.activity.get()).exists,
    ).toBe(true);
  });

  it("does not increment revisions on an idempotent retry", async () => {
    const fixture =
      await createProductionTemplateFixture();

    const first = await executeCollaborativeMutation(
      fixture.recipient.uid,
      fixture.request,
      fixture.dependencies,
    );

    const beforeTemplate =
      await fixture.templateRef.get();

    const beforeRevision =
      await fixture.revisionRef.get();

    const second = await executeCollaborativeMutation(
      fixture.recipient.uid,
      fixture.request,
      fixture.dependencies,
    );

    expect(second).toEqual(first);

    expect(
      (await fixture.templateRef.get()).updateTime,
    ).toEqual(beforeTemplate.updateTime);

    expect(
      (await fixture.revisionRef.get()).updateTime,
    ).toEqual(beforeRevision.updateTime);
  });

  it("rejects recipients without the required capability", async () => {
    const fixture =
      await createProductionTemplateFixture([
        "activities.add",
      ]);

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    await expectNoTemplateMutationWrites(fixture);
  });

  it("rejects read-only recipients", async () => {
    const fixture =
      await createProductionTemplateFixture(
        [],
        "shared",
      );

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    await expectNoTemplateMutationWrites(fixture);
  });

  it("allows authorized structural activity removal", async () => {
    const fixture =
      await createProductionTemplateFixture([
        "activities.remove",
      ]);

    const result = await executeCollaborativeMutation(
      fixture.recipient.uid,
      {
        ...fixture.request,
        operation: "activity.remove",
        payload: {
          expectedVersion: fixture.template.version,
          activityId: fixture.template.activities[0].id,
        },
      },
      fixture.dependencies,
    );

    expect(result.changed).toBe(true);

    expect(
      (await fixture.templateRef.get()).data()?.activities,
    ).toEqual([]);

    expect(
      (await fixture.revisionRef.get()).data()?.revision,
    ).toBe(1);

    expect(
      (await fixture.artifacts.notification.get()).exists,
    ).toBe(true);
  });

  it("rejects stale template versions without collaborative artifacts", async () => {
    const fixture =
      await createProductionTemplateFixture();

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            expectedVersion:
              fixture.template.version + 1,
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    await expectNoTemplateMutationWrites(fixture);
  });

  it("records no-op receipts without revisions or notifications", async () => {
    const fixture =
      await createProductionTemplateFixture();

    const before = await fixture.templateRef.get();

    const result = await executeCollaborativeMutation(
      fixture.recipient.uid,
      {
        ...fixture.request,
        payload: {
          expectedVersion: fixture.template.version,
          changes: {
            name: fixture.template.name,
          },
        },
      },
      fixture.dependencies,
    );

    expect(result.changed).toBe(false);
    expect(result.notificationId).toBeNull();

    expect(
      (await fixture.templateRef.get()).updateTime,
    ).toEqual(before.updateTime);

    expect((await fixture.revisionRef.get()).exists)
      .toBe(false);

    expect(
      (await fixture.artifacts.receipt.get()).exists,
    ).toBe(true);

    expect(
      (await fixture.artifacts.notification.get()).exists,
    ).toBe(false);

    expect(
      (await fixture.artifacts.activity.get()).exists,
    ).toBe(false);
  });
});

async function createProductionAssignmentFixture(
  capabilities: string[] = ["assignment.edit"],
  mode: "shared" | "collaborative" = "collaborative",
) {
  const {
    createTestScheduleAssignment,
    createTestScheduleTemplate,
  } = await import("@/features/schedule/testing/fixtures");

  const {
    getAssignmentStateFingerprint,
  } = await import(
    "../../shared/collaboration/scheduleAssignmentState"
  );

  const {
    COLLECTIONS: collections,
    DOCUMENTS: documents,
  } = await import("@/config/database");

  const {
    getDateKey,
  } = await import("@/lib/utils/datetime");

  const {
    addCalendarDays,
  } = await import(
    "@/features/schedule/utils/recurrence"
  );

  const owner = await createAccount();
  const recipient = await createAccount();

  const connection =
    await createSharingConnection(owner, recipient);

  const dependencies =
    createProductionRelationshipRegistries();

  const database = getFirebaseAdminFirestore();

  const ownerRef = database
    .collection(collections.USERS)
    .doc(owner.uid);

  const today = getDateKey(new Date(), "UTC");

  const startDate = addCalendarDays(today, 30);

  const template = createTestScheduleTemplate({
    userId: owner.uid,
  });

  const assignment = createTestScheduleAssignment({
    userId: owner.uid,
    templateId: template.id,
    label: "Original assignment",
    priority: 10,
    recurrence: {
      type: "daily",
      startDate,
    },
  });

  const assignmentRef = ownerRef
    .collection(collections.SCHEDULE_ASSIGNMENTS)
    .doc(assignment.id);

  const templateRef = ownerRef
    .collection(collections.SCHEDULE_TEMPLATES)
    .doc(template.id);

  const revisionRef = ownerRef
    .collection("scheduleMetadata")
    .doc("state");

  const preferencesRef = ownerRef
    .collection(collections.PREFERENCES)
    .doc(documents.GENERAL_PREFERENCES);

  await Promise.all([
    assignmentRef.set(
      JSON.parse(JSON.stringify(assignment)),
    ),

    templateRef.set(
      JSON.parse(JSON.stringify(template)),
    ),

    preferencesRef.set({
      regional: {
        timezone: "UTC",
        locale: "en-US",
        timeFormat: "24-hour",
        measurementSystem: "metric",
        weekStartsOn: "monday",
      },
    }, {
      merge: true,
    }),
  ]);

  const resource = {
    module: "schedule" as const,
    resourceType: "assignment",
    resourceId: assignment.id,
    ownerUserId: owner.uid,
  };

  const grant = await createOwnedSharingGrant(
    owner.uid,
    {
      relationshipId: connection.relationshipId,
      resource,
      mode,
      capabilities:
        mode === "collaborative"
          ? capabilities
          : [],
    },
    dependencies.resources,
  );

  const expected = {
    expectedUpdatedAt: assignment.updatedAt,
    expectedStateFingerprint:
      getAssignmentStateFingerprint(assignment),
  };

  const request = {
    mutationId: randomUUID(),
    grantId: grant.id,
    expectedGrantRevision: grant.revision,
    resource,
    operation: "assignment.update",
    payload: {
      ...expected,
      changes: {
        label: "Collaboratively updated assignment",
      },
    },
  };

  const receiptId = createCollaborativeReceiptId(
    recipient.uid,
    request.mutationId,
  );

  const notificationId =
    createCollaborativeNotificationId(
      owner.uid,
      recipient.uid,
      request.mutationId,
    );

  const activityId = createCollaborativeActivityId(
    recipient.uid,
    request.mutationId,
  );

  const artifacts = {
    receipt: database
      .collection("relationshipCollaborativeMutationReceipts")
      .doc(receiptId),

    notification: ownerRef
      .collection("notifications")
      .doc(notificationId),

    activity: ownerRef
      .collection("collaborativeActivity")
      .doc(activityId),
  };

  const recurrence = {
    type: "weekly" as const,
    startDate: addCalendarDays(startDate, 7),
    daysOfWeek: ["monday", "friday"],
  };

  return {
    owner,
    recipient,
    dependencies,
    assignment,
    assignmentRef,
    templateRef,
    revisionRef,
    expected,
    request,
    recurrence,
    artifacts,
    receiptId,
    notificationId,
    originalAssignment:
      (await assignmentRef.get()).data(),
  };
}

type ProductionAssignmentFixture =
  Awaited<ReturnType<typeof createProductionAssignmentFixture>>;

async function expectNoAssignmentMutationWrites(
  fixture: ProductionAssignmentFixture,
) {
  expect(
    (await fixture.assignmentRef.get()).data(),
  ).toEqual(fixture.originalAssignment);

  expect(
    (await fixture.revisionRef.get()).exists,
  ).toBe(false);

  for (const reference of Object.values(fixture.artifacts)) {
    expect((await reference.get()).exists)
      .toBe(false);
  }
}

async function expectAssignmentMutationArtifacts(
  fixture: ProductionAssignmentFixture,
  result: Awaited<
    ReturnType<typeof executeCollaborativeMutation>
  >,
) {
  expect(result.changed).toBe(true);

  expect(result.notificationId)
    .toBe(fixture.notificationId);

  expect(
    (await fixture.revisionRef.get()).data(),
  ).toMatchObject({
    userId: fixture.owner.uid,
    revision: 1,
  });

  const receipt = parseStoredCollaborativeReceipt(
    (await fixture.artifacts.receipt.get()).data(),
    fixture.receiptId,
  );

  expect(receipt.result).toEqual(result);

  expect(
    (await fixture.artifacts.notification.get()).exists,
  ).toBe(true);

  expect(
    (await fixture.artifacts.activity.get()).exists,
  ).toBe(true);
}

describe("production Schedule assignment collaboration", () => {
  it("atomically persists assignment changes and collaborative artifacts", async () => {
    const fixture =
      await createProductionAssignmentFixture();

    const beforeTemplate =
      await fixture.templateRef.get();

    const result = await executeCollaborativeMutation(
      fixture.recipient.uid,
      fixture.request,
      fixture.dependencies,
    );

    expect(
      (await fixture.assignmentRef.get()).data(),
    ).toMatchObject({
      userId: fixture.owner.uid,
      label: "Collaboratively updated assignment",
      templateId: fixture.assignment.templateId,
      priority: fixture.assignment.priority,
      enabled: true,
      recurrence: fixture.assignment.recurrence,
    });

    expect(
      (await fixture.templateRef.get()).updateTime,
    ).toEqual(beforeTemplate.updateTime);

    await expectAssignmentMutationArtifacts(
      fixture,
      result,
    );
  });

  it("allows authorized recurrence collaboration", async () => {
    const fixture =
      await createProductionAssignmentFixture([
        "recurrence.edit",
      ]);

    const result = await executeCollaborativeMutation(
      fixture.recipient.uid,
      {
        ...fixture.request,
        operation: "recurrence.update",
        payload: {
          ...fixture.expected,
          recurrence: fixture.recurrence,
        },
      },
      fixture.dependencies,
    );

    expect(
      (await fixture.assignmentRef.get()).data(),
    ).toMatchObject({
      recurrence: fixture.recurrence,
      label: fixture.assignment.label,
      priority: fixture.assignment.priority,
      templateId: fixture.assignment.templateId,
    });

    await expectAssignmentMutationArtifacts(
      fixture,
      result,
    );
  });

  it("preserves assignment and revision state on idempotent retries", async () => {
    const fixture =
      await createProductionAssignmentFixture();

    const first = await executeCollaborativeMutation(
      fixture.recipient.uid,
      fixture.request,
      fixture.dependencies,
    );

    const beforeAssignment =
      await fixture.assignmentRef.get();

    const beforeRevision =
      await fixture.revisionRef.get();

    const beforeArtifacts = await Promise.all(
      Object.values(fixture.artifacts)
        .map((reference) => reference.get()),
    );

    const second = await executeCollaborativeMutation(
      fixture.recipient.uid,
      fixture.request,
      fixture.dependencies,
    );

    expect(second).toEqual(first);

    expect(
      (await fixture.assignmentRef.get()).updateTime,
    ).toEqual(beforeAssignment.updateTime);

    expect(
      (await fixture.revisionRef.get()).updateTime,
    ).toEqual(beforeRevision.updateTime);

    const afterArtifacts = await Promise.all(
      Object.values(fixture.artifacts)
        .map((reference) => reference.get()),
    );

    expect(
      afterArtifacts.map((item) => item.updateTime),
    ).toEqual(
      beforeArtifacts.map((item) => item.updateTime),
    );
  });

  it("rejects metadata editing with recurrence-only permission", async () => {
    const fixture =
      await createProductionAssignmentFixture([
        "recurrence.edit",
      ]);

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    await expectNoAssignmentMutationWrites(fixture);
  });

  it("rejects recurrence editing with metadata-only permission", async () => {
    const fixture =
      await createProductionAssignmentFixture([
        "assignment.edit",
      ]);

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          operation: "recurrence.update",
          payload: {
            ...fixture.expected,
            recurrence: fixture.recurrence,
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    await expectNoAssignmentMutationWrites(fixture);
  });

  it("rejects read-only assignment recipients", async () => {
    const fixture =
      await createProductionAssignmentFixture(
        [],
        "shared",
      );

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    await expectNoAssignmentMutationWrites(fixture);
  });

  it("rejects stale assignment state with a matching timestamp", async () => {
    const fixture =
      await createProductionAssignmentFixture();

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            expectedStateFingerprint: "stale-state",
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    await expectNoAssignmentMutationWrites(fixture);
  });

  it("rejects stale assignment timestamps", async () => {
    const fixture =
      await createProductionAssignmentFixture();

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            expectedUpdatedAt:
              "2000-01-01T00:00:00.000Z",
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    await expectNoAssignmentMutationWrites(fixture);
  });

  it("rejects protected assignment field injection", async () => {
    const fixture =
      await createProductionAssignmentFixture();

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          payload: {
            ...fixture.expected,
            changes: {
              label: "Unauthorized changes",
              enabled: false,
              templateId: "replacement-template",
            },
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toThrow();

    await expectNoAssignmentMutationWrites(fixture);
  });

  it("records no-op receipts without revisions or notifications", async () => {
    const fixture =
      await createProductionAssignmentFixture();

    const before =
      await fixture.assignmentRef.get();

    const result = await executeCollaborativeMutation(
      fixture.recipient.uid,
      {
        ...fixture.request,
        payload: {
          ...fixture.expected,
          changes: {
            label: fixture.assignment.label,
          },
        },
      },
      fixture.dependencies,
    );

    expect(result.changed).toBe(false);
    expect(result.notificationId).toBeNull();

    expect(
      (await fixture.assignmentRef.get()).updateTime,
    ).toEqual(before.updateTime);

    expect(
      (await fixture.revisionRef.get()).exists,
    ).toBe(false);

    const receipt = parseStoredCollaborativeReceipt(
      (await fixture.artifacts.receipt.get()).data(),
      fixture.receiptId,
    );

    expect(receipt.result).toEqual(result);

    expect(
      (await fixture.artifacts.notification.get()).exists,
    ).toBe(false);

    expect(
      (await fixture.artifacts.activity.get()).exists,
    ).toBe(false);
  });
});

/* =========================================================
   PRODUCTION HABIT COLLABORATION
========================================================= */

async function createProductionHabitFixture(
  capabilities: string[] = ["configuration.edit"],
  mode: "shared" | "collaborative" = "collaborative",
) {
  const {
    createTestHabit,
    createTestHabitRevision,
  } = await import("@/features/habits/testing/fixtures");

  const owner = await createAccount();
  const recipient = await createAccount();

  const connection =
    await createSharingConnection(owner, recipient);

  const dependencies =
    createProductionRelationshipRegistries();

  const database = getFirebaseAdminFirestore();

  const habit = createTestHabit({
    userId: owner.uid,
  });

  const revision = createTestHabitRevision({
    userId: owner.uid,
    habitId: habit.id,
  });

  const userRef = database
    .collection(COLLECTIONS.USERS)
    .doc(owner.uid);

  const habitRef = userRef
    .collection(COLLECTIONS.HABITS)
    .doc(habit.id);

  const revisionsRef = userRef
    .collection(COLLECTIONS.HABIT_REVISIONS);

  await Promise.all([
    habitRef.set(habit),
    revisionsRef.doc(revision.id).set(revision),
  ]);

  const resource = {
    module: "habits" as const,
    resourceType: "habit",
    resourceId: habit.id,
    ownerUserId: owner.uid,
  };

  const grant = await createOwnedSharingGrant(
    owner.uid,
    {
      relationshipId: connection.relationshipId,
      resource,
      mode,
      capabilities: mode === "collaborative"
        ? capabilities
        : [],
    },
    dependencies.resources,
  );

  const request = {
    mutationId: randomUUID(),
    grantId: grant.id,
    expectedGrantRevision: grant.revision,
    resource,
    operation: "configuration.update",
    payload: {
      expectedVersion: habit.version,
      updates: {
        name: "Collaboratively updated Habit",
      },
    },
  };

  function artifactRefs(
    mutationId = request.mutationId,
  ) {
    const receiptId =
      createCollaborativeReceiptId(
        recipient.uid,
        mutationId,
      );

    const notificationId =
      createCollaborativeNotificationId(
        owner.uid,
        recipient.uid,
        mutationId,
      );

    const activityId =
      createCollaborativeActivityId(
        recipient.uid,
        mutationId,
      );

    return {
      receiptId,
      notificationId,
      activityId,

      receipt: database
        .collection(
          "relationshipCollaborativeMutationReceipts",
        )
        .doc(receiptId),

      notification: userRef
        .collection("notifications")
        .doc(notificationId),

      activity: userRef
        .collection("collaborativeActivity")
        .doc(activityId),
    };
  }

  return {
    owner,
    recipient,
    connection,
    dependencies,
    database,
    habit,
    revision,
    habitRef,
    revisionsRef,
    resource,
    grant,
    request,
    artifactRefs,
  };
}

type ProductionHabitFixture =
  Awaited<
    ReturnType<typeof createProductionHabitFixture>
  >;

async function expectNoHabitMutationArtifacts(
  fixture: Pick<ProductionHabitFixture, "artifactRefs"> & {
    request: Pick<ProductionHabitFixture["request"], "mutationId">;
  },
  mutationId = fixture.request.mutationId,
) {
  const refs = fixture.artifactRefs(mutationId);

  const snapshots = await Promise.all([
    refs.receipt.get(),
    refs.notification.get(),
    refs.activity.get(),
  ]);

  for (const snapshot of snapshots) {
    expect(snapshot.exists).toBe(false);
  }
}

async function expectUnchangedProductionHabit(
  fixture: ProductionHabitFixture,
) {
  expect(
    (await fixture.habitRef.get()).data(),
  ).toEqual(fixture.habit);

  const revisions =
    await fixture.revisionsRef.get();

  expect(revisions.size).toBe(1);

  expect(revisions.docs[0].data())
    .toEqual(fixture.revision);

  await expectNoHabitMutationArtifacts(fixture);
}

describe("production Habit collaborative executor", () => {
  it("atomically persists configuration and collaborative artifacts", async () => {
    const fixture =
      await createProductionHabitFixture();

    const result =
      await executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      );

    expect(result.changed).toBe(true);

    const refs = fixture.artifactRefs();

    const [
      habitSnapshot,
      revisions,
      receiptSnapshot,
      notificationSnapshot,
      activitySnapshot,
    ] = await Promise.all([
      fixture.habitRef.get(),
      fixture.revisionsRef.get(),
      refs.receipt.get(),
      refs.notification.get(),
      refs.activity.get(),
    ]);

    expect(habitSnapshot.data()).toMatchObject({
      name: "Collaboratively updated Habit",
      userId: fixture.owner.uid,
      version: fixture.habit.version + 1,
    });

    expect(revisions.size).toBe(2);

    expect(
      revisions.docs.find(
        (document) =>
          document.id === fixture.revision.id,
      )?.data(),
    ).toEqual(fixture.revision);

    expect(receiptSnapshot.exists).toBe(true);
    expect(notificationSnapshot.exists).toBe(true);
    expect(activitySnapshot.exists).toBe(true);

    expect(result.notificationId)
      .toBe(refs.notificationId);

    const receipt = parseStoredCollaborativeReceipt(
      receiptSnapshot.data(),
      refs.receiptId,
    );

    expect(receipt.result).toEqual(result);

    const notification =
      parseStoredCollaborativeNotification(
        notificationSnapshot.data(),
        fixture.owner.uid,
        refs.notificationId,
      );

    expect(notification).toMatchObject({
      recipientUserId: fixture.owner.uid,
      actorUserId: fixture.recipient.uid,
      mandatory: true,
      readAt: null,
    });

    const activity =
      parseStoredCollaborativeActivity(
        activitySnapshot.data(),
        fixture.owner.uid,
        refs.activityId,
      );

    expect(activity).toMatchObject({
      actorUserId: fixture.recipient.uid,
      ownerUserId: fixture.owner.uid,
      capability: "configuration.edit",
      grantId: fixture.grant.id,
      grantRevision: fixture.grant.revision,
      receiptId: refs.receiptId,
      notificationId: refs.notificationId,
    });
  });

  it("replays identical requests without duplicate revisions", async () => {
    const fixture =
      await createProductionHabitFixture();

    const first =
      await executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      );

    const before = await fixture.habitRef.get();

    const second =
      await executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      );

    const after = await fixture.habitRef.get();

    expect(second).toEqual(first);
    expect(after.data()).toEqual(before.data());
    expect(after.updateTime).toEqual(before.updateTime);

    expect(
      (await fixture.revisionsRef.get()).size,
    ).toBe(2);
  });

  it("rejects unrelated accounts", async () => {
    const fixture =
      await createProductionHabitFixture();

    const outsider = await createAccount();

    await expect(
      executeCollaborativeMutation(
        outsider.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    await expectUnchangedProductionHabit(fixture);

    const outsiderReceiptId =
      createCollaborativeReceiptId(
        outsider.uid,
        fixture.request.mutationId,
      );

    expect(
      (
        await fixture.database
          .collection(
            "relationshipCollaborativeMutationReceipts",
          )
          .doc(outsiderReceiptId)
          .get()
      ).exists,
    ).toBe(false);
  });

  it("rejects read-only recipients", async () => {
    const fixture =
      await createProductionHabitFixture(
        [],
        "shared",
      );

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "PERMISSION_DENIED",
    });

    await expectUnchangedProductionHabit(fixture);
  });

  it.each([
    "progress.edit",
    "history.edit",
  ])(
    "does not allow configuration edits using %s",
    async (capability) => {
      const fixture =
        await createProductionHabitFixture([
          capability,
        ]);

      await expect(
        executeCollaborativeMutation(
          fixture.recipient.uid,
          fixture.request,
          fixture.dependencies,
        ),
      ).rejects.toMatchObject({
        code: "PERMISSION_DENIED",
      });

      await expectUnchangedProductionHabit(fixture);
    },
  );

  it("rejects stale sharing grant revisions", async () => {
    const fixture =
      await createProductionHabitFixture();

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          expectedGrantRevision:
            fixture.grant.revision + 1,
        },
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    await expectUnchangedProductionHabit(fixture);
  });

  it("rejects stale Habit versions", async () => {
    const fixture =
      await createProductionHabitFixture();

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            expectedVersion:
              fixture.habit.version + 1,
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    await expectUnchangedProductionHabit(fixture);
  });

  it("rejects mutations after capability removal", async () => {
    const fixture =
      await createProductionHabitFixture();

    const updated = await updateOwnedSharingGrant(
      fixture.owner.uid,
      {
        grantId: fixture.grant.id,
        expectedRevision: fixture.grant.revision,
        mode: "collaborative",
        capabilities: ["progress.edit"],
      },
      fixture.dependencies.resources,
    );

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          expectedGrantRevision: updated.revision,
        },
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "PERMISSION_DENIED",
    });

    await expectUnchangedProductionHabit(fixture);
  });

  it("records no-op receipts without revisions or notifications", async () => {
    const fixture =
      await createProductionHabitFixture();

    const before = await fixture.habitRef.get();

    const result =
      await executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          payload: {
            expectedVersion: fixture.habit.version,
            updates: {
              name: fixture.habit.name,
            },
          },
        },
        fixture.dependencies,
      );

    expect(result.changed).toBe(false);
    expect(result.notificationId).toBeNull();

    const after = await fixture.habitRef.get();

    expect(after.data()).toEqual(before.data());
    expect(after.updateTime).toEqual(before.updateTime);

    expect(
      (await fixture.revisionsRef.get()).size,
    ).toBe(1);

    const refs = fixture.artifactRefs();

    expect((await refs.receipt.get()).exists)
      .toBe(true);

    expect((await refs.notification.get()).exists)
      .toBe(false);

    expect((await refs.activity.get()).exists)
      .toBe(false);
  });

  it("rejects structural configuration injection", async () => {
    const fixture =
      await createProductionHabitFixture();

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          payload: {
            expectedVersion: fixture.habit.version,
            updates: {
              name: "Unauthorized structural change",
              timezone: "America/New_York",
            },
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toThrow();

    await expectUnchangedProductionHabit(fixture);
  });

  it("allows only one competing configuration mutation", async () => {
    const fixture =
      await createProductionHabitFixture();

    const secondRequest = {
      ...fixture.request,
      mutationId: randomUUID(),
      payload: {
        expectedVersion: fixture.habit.version,
        updates: {
          name: "Second competing Habit update",
        },
      },
    };

    const results = await Promise.allSettled([
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
      executeCollaborativeMutation(
        fixture.recipient.uid,
        secondRequest,
        fixture.dependencies,
      ),
    ]);

    expect(
      results.filter(
        (result) => result.status === "fulfilled",
      ),
    ).toHaveLength(1);

    expect(
      results.filter(
        (result) => result.status === "rejected",
      ),
    ).toHaveLength(1);

    expect(
      (await fixture.habitRef.get()).data()?.version,
    ).toBe(fixture.habit.version + 1);

    expect(
      (await fixture.revisionsRef.get()).size,
    ).toBe(2);

    const failedMutationId =
      results[0].status === "rejected"
        ? fixture.request.mutationId
        : secondRequest.mutationId;

    await expectNoHabitMutationArtifacts(
      fixture,
      failedMutationId,
    );
  });
});

/* =========================================================
   PRODUCTION HABIT PROGRESS AUTHORIZATION
========================================================= */

async function createProductionHabitProgressFixture(
  historical = false,
  capabilities: string[] = [
    historical ? "history.edit" : "progress.edit",
  ],
  mode: "shared" | "collaborative" = "collaborative",
) {
  const { createTestHabitRecord } =
    await import("@/features/habits/testing/fixtures");

  const fixture = await createProductionHabitFixture(
    capabilities,
    mode,
  );

  const now = new Date();

  if (historical) {
    now.setTime(now.getTime() - 24 * 60 * 60 * 1000);
  }

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: fixture.habit.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const part = (type: string) =>
    parts.find((entry) => entry.type === type)?.value;

  const dateKey =
    `${part("year")}-${part("month")}-${part("day")}`;

  const record = createTestHabitRecord({
    userId: fixture.owner.uid,
    habitId: fixture.habit.id,
    habitRevisionId: fixture.revision.id,
    dateKey,
    timezone: fixture.habit.timezone,
    value: 0,
    notes: "PRIVATE_HABIT_OWNER_NOTE",
    source: "manual",
  });

  const recordRef = fixture.database
    .collection(COLLECTIONS.USERS)
    .doc(fixture.owner.uid)
    .collection(COLLECTIONS.HABIT_RECORDS)
    .doc(record.id);

  await recordRef.set(record);

  const request = {
    ...fixture.request,
    operation: historical
      ? "progress.correct"
      : "progress.update",
    payload: {
      dateKey,
      value: 1,
      expectedRecord: {
        version: record.version,
        createdAt: record.createdAt,
      },
    },
  };

  return {
    ...fixture,
    record,
    recordRef,
    request,
  };
}

describe("production Habit progress collaborative executor", () => {
  it.each([false, true])(
    "atomically persists authorized progress (historical=%s)",
    async (historical) => {
      const fixture =
        await createProductionHabitProgressFixture(
          historical,
        );

      const result =
        await executeCollaborativeMutation(
          fixture.recipient.uid,
          fixture.request,
          fixture.dependencies,
        );

      expect(result.changed).toBe(true);

      expect(
        (await fixture.recordRef.get()).data(),
      ).toMatchObject({
        userId: fixture.owner.uid,
        habitId: fixture.habit.id,
        habitRevisionId: fixture.revision.id,
        value: 1,
        notes: fixture.record.notes,
        version: fixture.record.version + 1,
        createdAt: fixture.record.createdAt,
      });

      expect(
        (await fixture.habitRef.get()).data(),
      ).toEqual(fixture.habit);

      expect(
        (await fixture.revisionsRef.get()).size,
      ).toBe(1);

      const refs = fixture.artifactRefs();

      const receipt = parseStoredCollaborativeReceipt(
        (await refs.receipt.get()).data(),
        refs.receiptId,
      );

      expect(receipt.result).toEqual(result);

      expect((await refs.activity.get()).exists)
        .toBe(true);

      expect((await refs.notification.get()).exists)
        .toBe(true);

      expect(result.notificationId)
        .toBe(refs.notificationId);

      const artifacts = JSON.stringify([
        (await refs.receipt.get()).data(),
        (await refs.activity.get()).data(),
        (await refs.notification.get()).data(),
      ]);

      expect(artifacts)
        .not.toContain("PRIVATE_HABIT_OWNER_NOTE");
    },
  );

  it.each([false, true])(
    "rejects read-only progress mutations (historical=%s)",
    async (historical) => {
      const fixture =
        await createProductionHabitProgressFixture(
          historical,
          [],
          "shared",
        );

      await expect(
        executeCollaborativeMutation(
          fixture.recipient.uid,
          fixture.request,
          fixture.dependencies,
        ),
      ).rejects.toMatchObject({
        code: "PERMISSION_DENIED",
      });

      expect(
        (await fixture.recordRef.get()).data(),
      ).toEqual(fixture.record);

      await expectNoHabitMutationArtifacts(fixture);
    },
  );

  it.each([
    [false, "history.edit"],
    [false, "configuration.edit"],
    [true, "progress.edit"],
    [true, "configuration.edit"],
  ] as const)(
    "enforces capability separation (historical=%s, capability=%s)",
    async (historical, capability) => {
      const fixture =
        await createProductionHabitProgressFixture(
          historical,
          [capability],
        );

      await expect(
        executeCollaborativeMutation(
          fixture.recipient.uid,
          fixture.request,
          fixture.dependencies,
        ),
      ).rejects.toMatchObject({
        code: "PERMISSION_DENIED",
      });

      expect(
        (await fixture.recordRef.get()).data(),
      ).toEqual(fixture.record);

      await expectNoHabitMutationArtifacts(fixture);
    },
  );

  it.each([false, true])(
    "replays progress mutations without duplicate writes (historical=%s)",
    async (historical) => {
      const fixture =
        await createProductionHabitProgressFixture(
          historical,
        );

      const first =
        await executeCollaborativeMutation(
          fixture.recipient.uid,
          fixture.request,
          fixture.dependencies,
        );

      const before = await fixture.recordRef.get();

      const second =
        await executeCollaborativeMutation(
          fixture.recipient.uid,
          fixture.request,
          fixture.dependencies,
        );

      const after = await fixture.recordRef.get();

      expect(second).toEqual(first);
      expect(after.data()).toEqual(before.data());
      expect(after.updateTime).toEqual(before.updateTime);

      expect(after.data()?.version)
        .toBe(fixture.record.version + 1);
    },
  );

  it("rejects stale progress record identities", async () => {
    const fixture =
      await createProductionHabitProgressFixture();

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            expectedRecord: {
              version: fixture.record.version + 1,
              createdAt: fixture.record.createdAt,
            },
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect(
      (await fixture.recordRef.get()).data(),
    ).toEqual(fixture.record);

    await expectNoHabitMutationArtifacts(fixture);
  });

  it("rejects private notes injection", async () => {
    const fixture =
      await createProductionHabitProgressFixture();

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            notes: "Unauthorized private note",
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toThrow();

    expect(
      (await fixture.recordRef.get()).data(),
    ).toEqual(fixture.record);

    await expectNoHabitMutationArtifacts(fixture);
  });
});

/* =========================================================
   JOURNAL PRIVACY ISOLATION

   Journal must remain completely private regardless of
   connections, sharing grants or collaborative permissions.
========================================================= */

describe("Journal Relationship authorization isolation", () => {
  async function journalPrivacyFixture() {
    const fixture =
      await createProductionHabitFixture();

    const { relationshipSharingGrantAdminRef } =
      await import(
        "@/lib/firebase/relationshipAdminReferences"
      );

    const journalResource = {
      module: "journal",
      resourceType: "entry",
      resourceId: randomUUID(),
      ownerUserId: fixture.owner.uid,
    };

    const grantRef =
      relationshipSharingGrantAdminRef(
        fixture.grant.id,
      );

    return {
      ...fixture,
      journalResource,
      grantRef,
    };
  }

  it.each([
    "associated",
    "shared",
    "collaborative",
  ] as const)(
    "rejects Journal grant creation in %s mode",
    async (mode) => {
      const data = await journalPrivacyFixture();

      const grants = data.database
        .collection("relationshipSharingGrants")
        .where("ownerUserId", "==", data.owner.uid);

      const before = await grants.get();

      await expect(
        createOwnedSharingGrant(
          data.owner.uid,
          {
            relationshipId:
              data.grant.relationshipId,
            resource: data.journalResource,
            mode,
            capabilities:
              mode === "collaborative"
                ? ["entry.edit"]
                : [],
          },
          data.dependencies.resources,
        ),
      ).rejects.toMatchObject({
        name: "ZodError",
      });

      const after = await grants.get();

      expect(after.docs.map((doc) => doc.data()))
        .toEqual(before.docs.map((doc) => doc.data()));
    },
  );

  it("rejects a mixed bulk request containing a Journal resource", async () => {
    const { createBulkSharingGrants } =
      await import("../sharing/bulkSharingMutations");

    const data = await journalPrivacyFixture();

    const grants = data.database
      .collection("relationshipSharingGrants")
      .where("ownerUserId", "==", data.owner.uid);

    const before = await grants.get();

    await expect(
      createBulkSharingGrants(
        data.owner.uid,
        {
          selections: [
            {
              relationshipId:
                data.grant.relationshipId,
              resource: data.resource,
              mode: "associated",
              capabilities: [],
            },
            {
              relationshipId:
                data.grant.relationshipId,
              resource: data.journalResource,
              mode: "shared",
              capabilities: [],
            },
          ],
        },
        data.dependencies.resources,
      ),
    ).rejects.toMatchObject({
      name: "ZodError",
    });

    const after = await grants.get();

    expect(after.docs.map((doc) => doc.data()))
      .toEqual(before.docs.map((doc) => doc.data()));
  });

  it("prevents an existing grant from being redirected to Journal", async () => {
    const data = await journalPrivacyFixture();

    const before = await data.grantRef.get();

    await expect(
      updateOwnedSharingGrant(
        data.owner.uid,
        {
          grantId: data.grant.id,
          expectedRevision: data.grant.revision,
          mode: "shared",
          capabilities: [],
          resource: data.journalResource,
        },
        data.dependencies.resources,
      ),
    ).rejects.toMatchObject({
      name: "ZodError",
    });

    const after = await data.grantRef.get();

    expect(after.data()).toEqual(before.data());
    expect(after.updateTime).toEqual(before.updateTime);
  });

  it("rejects a Journal collaborative mutation without creating artifacts", async () => {
    const data = await journalPrivacyFixture();

    await expect(
      executeCollaborativeMutation(
        data.recipient.uid,
        {
          ...data.request,
          resource: data.journalResource,
          operation: "entry.update",
          payload: {
            content: "Unauthorized Journal change",
          },
        },
        data.dependencies,
      ),
    ).rejects.toMatchObject({
      name: "ZodError",
    });

    await expectUnchangedProductionHabit(data);
  });

  it("prevents Journal identifiers from substituting an authorized Habit resource", async () => {
    const data = await journalPrivacyFixture();

    await expect(
      executeCollaborativeMutation(
        data.recipient.uid,
        {
          ...data.request,
          resource: {
            ...data.resource,
            resourceId:
              data.journalResource.resourceId,
          },
        },
        data.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await expectUnchangedProductionHabit(data);
  });

  it("rejects Journal-filtered recipient resource listings", async () => {
    const { listSharedResources } =
      await import("../access/sharedResourceListing");

    const data = await journalPrivacyFixture();

    await expect(
      listSharedResources(
        data.recipient.uid,
        {
          module: "journal",
        },
        data.dependencies.resources,
      ),
    ).rejects.toMatchObject({
      name: "ZodError",
    });
  });

  it("rejects a forged persisted Journal grant at every authorization boundary", async () => {
    const { createHash } =
      await import("node:crypto");

    const { relationshipSharingGrantAdminRef } =
      await import(
        "@/lib/firebase/relationshipAdminReferences"
      );

    const { getSharedResource } =
      await import("../access/sharedResourceQueries");

    const { listSharedResources } =
      await import("../access/sharedResourceListing");

    const { getOwnedSharingGrant } =
      await import("../sharing/sharingGrantQueries");

    const data = await journalPrivacyFixture();

    // Reproduce the canonical identifier without using
    // the production helper, which now rejects Journal.
    const forgedId = createHash("sha256")
      .update(
        JSON.stringify([
          "relationship-sharing-grant-v1",
          data.owner.uid,
          data.grant.relationshipId,
          data.grant.connectionId,
          data.journalResource.module,
          data.journalResource.resourceType,
          data.journalResource.resourceId,
        ]),
      )
      .digest("hex");

    const forgedRef =
      relationshipSharingGrantAdminRef(forgedId);

    const forgedGrant = {
      ...data.grant,
      id: forgedId,
      resource: data.journalResource,
      mode: "collaborative",
      capabilities: ["entry.edit"],
    };

    await forgedRef.create(forgedGrant);

    try {
      await expect(
        data.database.runTransaction(
          (transaction) =>
            authorizeSharedResource(
              transaction,
              data.recipient.uid,
              {
                grantId: forgedId,
              },
              data.dependencies.resources,
            ),
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      await expect(
        getSharedResource(
          data.recipient.uid,
          {
            grantId: forgedId,
          },
          data.dependencies.resources,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      await expect(
        getOwnedSharingGrant(
          data.owner.uid,
          {
            grantId: forgedId,
          },
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      await expect(
        listSharedResources(
          data.recipient.uid,
          {},
          data.dependencies.resources,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      await expect(
        updateOwnedSharingGrant(
          data.owner.uid,
          {
            grantId: forgedId,
            expectedRevision: data.grant.revision,
            mode: "shared",
            capabilities: [],
          },
          data.dependencies.resources,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      await expect(
        executeCollaborativeMutation(
          data.recipient.uid,
          {
            ...data.request,
            grantId: forgedId,
            resource: data.journalResource,
            operation: "entry.update",
            payload: {
              content: "Unauthorized change",
            },
          },
          data.dependencies,
        ),
      ).rejects.toMatchObject({
        name: "ZodError",
      });

      expect((await forgedRef.get()).data())
        .toEqual(forgedGrant);

      await expectUnchangedProductionHabit(data);
    } finally {
      await forgedRef.delete();
    }
  });
});


/* =========================================================
   Production Goal sharing integration
========================================================= */

async function createProductionGoalFixture(
  capabilities: string[] = [],
  mode: "shared" | "collaborative" = "shared",
  measurement: unknown = {
    type: "numerical",
    mode: "increase",
    unit: "pages",
    decimalPlaces: 0,
    baseline: 0,
    target: 100,
  },
) {
  const { goalOperations } = await import(
    "@/services/server/goalOperations"
  );

  const { runServerGoalTransaction } = await import(
    "@/services/server/goalTransaction"
  );

  const owner = await createAccount();
  const recipient = await createAccount();

  const connection = await createSharingConnection(
    owner,
    recipient,
  );

  const database = getFirebaseAdminFirestore();
  const dependencies = createProductionRelationshipRegistries();

  const {
    COLLECTIONS: collections,
    DOCUMENTS: documents,
  } = await import("@/config/database");

  await database
    .collection(collections.USERS)
    .doc(owner.uid)
    .collection(collections.PREFERENCES)
    .doc(documents.GENERAL_PREFERENCES)
    .set({
      regional: {
        timezone: "UTC",
        locale: "en-US",
        timeFormat: "24-hour",
        measurementSystem: "metric",
        weekStartsOn: "monday",
      },
    }, {
      merge: true,
    });

  const today = new Date().toISOString().slice(0, 10);

  const runGoalTransaction = <T,>(
    operation: () => Promise<T>,
  ) => runServerGoalTransaction(
    database,
    owner.uid,
    operation,
  );

  const goal = await runGoalTransaction(() =>
    goalOperations.createGoal(owner.uid, [{
      input: {
        title: "Relationship integration goal",
        description: "Shared goal description",
        startImmediately: true,
        measurement,
      },
      effectiveDateKey: today,
      order: 0,
    }]),
  );

  const resource = {
    module: "goals" as const,
    resourceType: "goal",
    resourceId: goal.id,
    ownerUserId: owner.uid,
  };

  const selection = {
    relationshipId: connection.relationshipId,
    resource,
    mode,
    capabilities: mode === "collaborative" ? capabilities : [],
  };

  const grant = await createOwnedSharingGrant(
    owner.uid,
    selection,
    dependencies.resources,
  );

  const retrieve = () => getSharedResource(
    recipient.uid,
    { grantId: grant.id },
    dependencies.resources,
  );

  return {
    owner,
    recipient,
    connection,
    database,
    dependencies,
    today,
    goal,
    resource,
    selection,
    grant,
    retrieve,
    goalOperations,
    runGoalTransaction,
  };
}

describe("production Goal sharing", () => {
  it("retrieves a genuinely persisted Goal through an explicit sharing grant", async () => {
    const fixture = await createProductionGoalFixture();

    const result = await fixture.retrieve();

    expect(result.resource).toEqual(fixture.resource);

    expect(result.summary.title).toBe(
      fixture.goal.title,
    );

    expect(result.permissions.canView).toBe(true);
    expect(result.permissions.canCollaborate).toBe(false);

    expect(result.content).toMatchObject({
      goal: {
        title: fixture.goal.title,
        description: fixture.goal.description,
        status: "active",
        measurementType: "numerical",
      },
      measurement: {
        type: "numerical",
        mode: "increase",
        baseline: 0,
        target: 100,
        unit: "pages",
      },
      progress: {
        available: true,
        state: {
          currentValue: 0,
        },
      },
      calculatedProgress: {
        status: "available",
        rawPercentage: 0,
        displayPercentage: 0,
        targetReached: false,
        targetExceeded: false,
      },
      milestones: {
        items: [],
        hasMore: false,
      },
      actions: {
        items: [],
        hasMore: false,
      },
      progressHistory: {
        items: [],
        hasMore: false,
        limit: 50,
      },
      concurrency: {
        version: fixture.goal.version,
      },
    });
  }, 30_000);

  it("conceals a shared Goal from unrelated accounts", async () => {
    const fixture = await createProductionGoalFixture();
    const outsider = await createAccount();

    await expect(
      getSharedResource(
        outsider.uid,
        { grantId: fixture.grant.id },
        fixture.dependencies.resources,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  }, 30_000);

  it("supports explicitly authorized collaborative Goal sharing", async () => {
    const fixture = await createProductionGoalFixture(
      ["progress.add"],
      "collaborative",
    );

    const result = await fixture.retrieve();

    expect(result.permissions.canView).toBe(true);
    expect(result.permissions.canCollaborate).toBe(true);
  }, 30_000);

  it("immediately removes recipient access after revocation", async () => {
    const fixture = await createProductionGoalFixture();

    await expect(fixture.retrieve()).resolves.toMatchObject({
      grantId: fixture.grant.id,
    });

    await revokeOwnedSharingGrant(
      fixture.owner.uid,
      {
        grantId: fixture.grant.id,
        expectedRevision: fixture.grant.revision,
      },
    );

    await expect(
      fixture.retrieve(),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  }, 30_000);

  it("prevents retrieval after the owner archives a shared Goal", async () => {
    const fixture = await createProductionGoalFixture();

    const archived = await fixture.runGoalTransaction(() =>
      fixture.goalOperations.transitionGoalArchival(
        fixture.owner.uid,
        [
          fixture.goal.id,
          {
            expectedVersion: fixture.goal.version,
            effectiveDateKey: fixture.today,
            input: { operation: "archive" },
          },
        ],
      ),
    );

    expect(archived.archivedAt).toBeDefined();

    await expect(
      fixture.retrieve(),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  }, 30_000);

  it("reflects persisted progress corrections without exposing private writing", async () => {
    const fixture = await createProductionGoalFixture();

    const privateNote = "PRIVATE_GOAL_PROGRESS_NOTE";
    const privateReason = "PRIVATE_GOAL_CORRECTION_REASON";
    const privateReflection = "PRIVATE_GOAL_REFLECTION";

    const created = await fixture.runGoalTransaction(() =>
      fixture.goalOperations.persistGoalProgress(
        fixture.owner.uid,
        [
          fixture.goal.id,
          "create",
          {
            expectedGoalVersion: fixture.goal.version,
            asOfDateKey: fixture.today,
            input: {
              goalId: fixture.goal.id,
              operationId: randomUUID(),
              effectiveDateKey: fixture.today,
              expectation: {
                measurementRevision:
                  fixture.goal.measurementRevision,
                historyVersion:
                  fixture.goal.historyVersion,
              },
              operation: {
                type: "set_value",
                value: 25,
              },
              notes: privateNote,
            },
          },
        ],
      ),
    );

    const corrected = await fixture.runGoalTransaction(() =>
      fixture.goalOperations.persistGoalProgress(
        fixture.owner.uid,
        [
          fixture.goal.id,
          "correct",
          {
            expectedGoalVersion: created.goal.version,
            asOfDateKey: fixture.today,
            input: {
              goalId: fixture.goal.id,
              operationId: randomUUID(),
              recordId: created.record.id,
              expectation: {
                measurementRevision:
                  created.goal.measurementRevision,
                historyVersion:
                  created.goal.historyVersion,
                recordVersion: created.record.version,
              },
              correctedOperation: {
                type: "set_value",
                value: 50,
              },
              reason: privateReason,
            },
          },
        ],
      ),
    );

    await fixture.runGoalTransaction(() =>
      fixture.goalOperations.createGoalPersonalWriting(
        fixture.owner.uid,
        [
          fixture.goal.id,
          "reflections",
          {
            title: "Private reflection",
            content: privateReflection,
            dateKey: fixture.today,
          },
          corrected.goal.version,
        ],
      ),
    );

    const result = await fixture.retrieve();

    expect(result.content.progress).toMatchObject({
      available: true,
      state: {
        currentValue: 50,
      },
    });

    expect(result.content.calculatedProgress).toMatchObject({
      status: "available",
      rawPercentage: 50,
      displayPercentage: 50,
      targetReached: false,
      targetExceeded: false,
    });

    expect(result.content.progressHistory).toMatchObject({
      items: [
        {
          id: created.record.id,
          status: "effective",
          operation: {
            type: "set_value",
            value: 50,
          },
        },
      ],
      hasMore: false,
      limit: 50,
    });

    const serialized = JSON.stringify(result);

    expect(serialized).not.toContain(privateNote);
    expect(serialized).not.toContain(privateReason);
    expect(serialized).not.toContain(privateReflection);
    expect(serialized).not.toContain("Private reflection");
    expect(serialized).not.toContain("notesId");
    expect(serialized).not.toContain("reasonId");
  }, 30_000);
});


describe("production Goal child sharing", () => {
  it("shares persisted milestones and actions without exposing private child writing", async () => {
    const fixture = await createProductionGoalFixture();

    const privateMilestoneNote = "PRIVATE_MILESTONE_NOTE";
    const privateActionNote = "PRIVATE_ACTION_NOTE";

    const milestone = await fixture.runGoalTransaction(() =>
      fixture.goalOperations.createGoalMilestone(
        fixture.owner.uid,
        [
          fixture.goal.id,
          {
            expectedGoalVersion: fixture.goal.version,
            effectiveDateKey: fixture.today,
            order: 0,
            input: {
              goalId: fixture.goal.id,
              title: "Read first chapter",
              notes: privateMilestoneNote,
            },
          },
        ],
      ),
    );

    const action = await fixture.runGoalTransaction(() =>
      fixture.goalOperations.createGoalAction(
        fixture.owner.uid,
        [
          fixture.goal.id,
          {
            expectedGoalVersion: milestone.goal.version,
            effectiveDateKey: fixture.today,
            order: 0,
            input: {
              goalId: fixture.goal.id,
              milestoneId: milestone.entity.id,
              title: "Read ten pages",
              isRequired: true,
              notes: privateActionNote,
            },
          },
        ],
      ),
    );

    const result = await fixture.retrieve();

    expect(result.content.milestones).toMatchObject({
      items: [
        {
          id: milestone.entity.id,
          title: "Read first chapter",
          status: milestone.entity.status,
          version: milestone.entity.version,
        },
      ],
      hasMore: false,
    });

    expect(result.content.actions).toMatchObject({
      items: [
        {
          id: action.entity.id,
          milestoneId: milestone.entity.id,
          title: "Read ten pages",
          isRequired: true,
          status: action.entity.status,
          version: action.entity.version,
        },
      ],
      hasMore: false,
    });

    expect(result.content.concurrency).toMatchObject({
      version: action.goal.version,
      structuralVersion: action.goal.structuralVersion,
    });

    const milestoneSnapshot = await fixture.database
      .doc(
        `users/${fixture.owner.uid}/goals/${fixture.goal.id}/milestones/${milestone.entity.id}`,
      )
      .get();

    const actionSnapshot = await fixture.database
      .doc(
        `users/${fixture.owner.uid}/goals/${fixture.goal.id}/actions/${action.entity.id}`,
      )
      .get();

    expect(milestoneSnapshot.data()?.notes).toBe(
      privateMilestoneNote,
    );

    expect(actionSnapshot.data()?.notes).toBe(
      privateActionNote,
    );

    const serialized = JSON.stringify(result);

    expect(serialized).not.toContain(privateMilestoneNote);
    expect(serialized).not.toContain(privateActionNote);

    const archived = await fixture.runGoalTransaction(() =>
      fixture.goalOperations.mutateGoalAction(
        fixture.owner.uid,
        [
          fixture.goal.id,
          {
            expectedGoalVersion: action.goal.version,
            expectedVersion: action.entity.version,
            entityId: action.entity.id,
            effectiveDateKey: fixture.today,
            input: {
              operation: "archive",
            },
          },
        ],
      ),
    );

    expect(archived.entity.archivedAt).toBeDefined();
    expect(archived.entity.status).toBe(action.entity.status);

    const afterArchive = await fixture.retrieve();

    expect(afterArchive.content.actions).toMatchObject({
      items: [],
      hasMore: false,
    });

    expect(afterArchive.content.milestones).toMatchObject({
      items: [
        {
          id: milestone.entity.id,
        },
      ],
      hasMore: false,
    });
  }, 30_000);
});


describe("production staged Goal transactions", () => {
  async function createStagedProgressFixture() {
    const fixture = await createProductionGoalFixture();

    const { prepareServerGoalOperation } = await import(
      "@/services/server/goalTransaction"
    );

    const goalReference = fixture.database.doc(
      `users/${fixture.owner.uid}/goals/${fixture.goal.id}`,
    );

    const operationId = randomUUID();

    const operation = () =>
      fixture.goalOperations.persistGoalProgress(
        fixture.owner.uid,
        [
          fixture.goal.id,
          "create",
          {
            expectedGoalVersion: fixture.goal.version,
            asOfDateKey: fixture.today,
            input: {
              goalId: fixture.goal.id,
              operationId,
              effectiveDateKey: fixture.today,
              expectation: {
                measurementRevision:
                  fixture.goal.measurementRevision,
                historyVersion:
                  fixture.goal.historyVersion,
              },
              operation: {
                type: "set_value",
                value: 25,
              },
            },
          },
        ],
      );

    return {
      ...fixture,
      prepareServerGoalOperation,
      goalReference,
      operation,
    };
  }

  it("persists a prepared production Goal operation with other transaction writes", async () => {
    const fixture = await createStagedProgressFixture();

    const markerReference = fixture.database.doc(
      `users/${fixture.owner.uid}/relationshipTransactionTests/${randomUUID()}`,
    );

    const result = await fixture.database.runTransaction(
      async (transaction) => {
        const prepared =
          await fixture.prepareServerGoalOperation(
            fixture.database,
            transaction,
            fixture.owner.uid,
            fixture.operation,
          );

        expect(prepared.writeCount).toBeGreaterThan(0);

        const beforeApply = await transaction.get(
          fixture.goalReference,
        );

        expect(beforeApply.data()?.version).toBe(
          fixture.goal.version,
        );

        prepared.apply(transaction);

        transaction.set(markerReference, {
          committed: true,
        });

        return prepared.result;
      },
    );

    const persisted = await fixture.goalReference.get();

    expect(persisted.data()?.version).toBe(
      result.goal.version,
    );

    expect(result.goal.version).toBe(
      fixture.goal.version + 1,
    );

    const record = await fixture.goalReference
      .collection("progressRecords")
      .doc(result.record.id)
      .get();

    expect(record.exists).toBe(true);

    expect(record.data()?.operation).toMatchObject({
      type: "set_value",
      value: 25,
    });

    expect((await markerReference.get()).data()).toEqual({
      committed: true,
    });

    const shared = await fixture.retrieve();

    expect(shared.content.progress).toMatchObject({
      available: true,
      state: {
        currentValue: 25,
      },
    });

    expect(shared.content.calculatedProgress).toMatchObject({
      status: "available",
      displayPercentage: 25,
    });
  }, 30_000);

  it("does not persist prepared Goal writes when apply is omitted", async () => {
    const fixture = await createStagedProgressFixture();

    const preparedResult =
      await fixture.database.runTransaction(
        async (transaction) => {
          const prepared =
            await fixture.prepareServerGoalOperation(
              fixture.database,
              transaction,
              fixture.owner.uid,
              fixture.operation,
            );

          expect(prepared.writeCount).toBeGreaterThan(0);

          return prepared.result;
        },
      );

    const persisted = await fixture.goalReference.get();

    expect(persisted.data()?.version).toBe(
      fixture.goal.version,
    );

    const record = await fixture.goalReference
      .collection("progressRecords")
      .doc(preparedResult.record.id)
      .get();

    expect(record.exists).toBe(false);

    const shared = await fixture.retrieve();

    expect(shared.content.progress).toMatchObject({
      available: true,
      state: {
        currentValue: 0,
      },
    });
  }, 30_000);

  it("rolls back applied Goal writes when the outer transaction fails", async () => {
    const fixture = await createStagedProgressFixture();

    const markerReference = fixture.database.doc(
      `users/${fixture.owner.uid}/relationshipTransactionTests/${randomUUID()}`,
    );

    await expect(
      fixture.database.runTransaction(
        async (transaction) => {
          const prepared =
            await fixture.prepareServerGoalOperation(
              fixture.database,
              transaction,
              fixture.owner.uid,
              fixture.operation,
            );

          prepared.apply(transaction);

          transaction.set(markerReference, {
            committed: true,
          });

          throw new Error(
            "Intentional outer transaction failure",
          );
        },
      ),
    ).rejects.toThrow(
      "Intentional outer transaction failure",
    );

    const persisted = await fixture.goalReference.get();

    expect(persisted.data()?.version).toBe(
      fixture.goal.version,
    );

    expect((await markerReference.get()).exists).toBe(false);

    const records = await fixture.goalReference
      .collection("progressRecords")
      .get();

    expect(records.empty).toBe(true);

    const shared = await fixture.retrieve();

    expect(shared.content.progress).toMatchObject({
      available: true,
      state: {
        currentValue: 0,
      },
    });
  }, 30_000);

  it("preserves production Goal stale-version protection", async () => {
    const fixture = await createStagedProgressFixture();

    const committed = await fixture.runGoalTransaction(
      fixture.operation,
    );

    await expect(
      fixture.database.runTransaction(
        async (transaction) => {
          const prepared =
            await fixture.prepareServerGoalOperation(
              fixture.database,
              transaction,
              fixture.owner.uid,
              fixture.operation,
            );

          prepared.apply(transaction);
        },
      ),
    ).rejects.toThrow();

    const persisted = await fixture.goalReference.get();

    expect(persisted.data()?.version).toBe(
      committed.goal.version,
    );

    const records = await fixture.goalReference
      .collection("progressRecords")
      .get();

    expect(records.size).toBe(1);
  }, 30_000);
});


describe("production collaborative Goal progress", () => {
  async function createFixture(
    capabilities: string[] = [
      "progress.add",
      "history.edit",
    ],
    mode: "shared" | "collaborative" = "collaborative",
  ) {
    const fixture = await createProductionGoalFixture(
      capabilities,
      mode,
    );

    const goalReference = fixture.database.doc(
      `users/${fixture.owner.uid}/goals/${fixture.goal.id}`,
    );

    const request = {
      mutationId: randomUUID(),
      grantId: fixture.grant.id,
      expectedGrantRevision: fixture.grant.revision,
      resource: fixture.resource,
      operation: "progress.add",
      payload: {
        expectedGoalVersion: fixture.goal.version,
        expectation: {
          measurementRevision:
            fixture.goal.measurementRevision,
          historyVersion:
            fixture.goal.historyVersion,
        },
        effectiveDateKey: fixture.today,
        operation: {
          type: "set_value",
          value: 25,
        },
      },
    };

    return {
      ...fixture,
      goalReference,
      request,
    };
  }

  type Fixture = Awaited<ReturnType<typeof createFixture>>;

  function artifactRefs(
    fixture: Fixture,
    mutationId = fixture.request.mutationId,
  ) {
    const actor = fixture.recipient.uid;
    const owner = fixture.owner.uid;

    const userRef = fixture.database
      .collection("users")
      .doc(owner);

    return {
      receipt: fixture.database
        .collection("relationshipCollaborativeMutationReceipts")
        .doc(createCollaborativeReceiptId(actor, mutationId)),

      notification: userRef
        .collection("notifications")
        .doc(createCollaborativeNotificationId(
          owner,
          actor,
          mutationId,
        )),

      activity: userRef
        .collection("collaborativeActivity")
        .doc(createCollaborativeActivityId(actor, mutationId)),
    };
  }

  async function readArtifacts(
    fixture: Fixture,
    mutationId = fixture.request.mutationId,
  ) {
    const references = artifactRefs(fixture, mutationId);

    return Promise.all([
      references.receipt.get(),
      references.notification.get(),
      references.activity.get(),
    ]);
  }

  async function expectArtifacts(
    fixture: Fixture,
    exists: boolean,
    mutationId = fixture.request.mutationId,
  ) {
    const snapshots = await readArtifacts(
      fixture,
      mutationId,
    );

    for (const snapshot of snapshots) {
      expect(
        snapshot.exists,
        snapshot.ref.path,
      ).toBe(exists);
    }
  }


  async function readProgress(fixture: Fixture) {
    const goal = await fixture.goalReference.get();

    const records = await fixture.goalReference
      .collection("progressRecords")
      .get();

    expect(goal.exists).toBe(true);
    expect(records.size).toBe(1);

    return {
      goal: goal.data()!,
      record: records.docs[0].data(),
      recordId: records.docs[0].id,
    };
  }

  async function expectProgress(
    fixture: Fixture,
    value: number,
  ) {
    const shared = await fixture.retrieve();

    expect(shared.content.progress).toMatchObject({
      available: true,
      state: {
        currentValue: value,
      },
    });

    expect(shared.content.calculatedProgress).toMatchObject({
      status: "available",
      displayPercentage: value,
    });
  }

  async function expectUnchanged(fixture: Fixture) {
    const goal = await fixture.goalReference.get();

    expect(goal.data()?.version).toBe(
      fixture.goal.version,
    );

    const records = await fixture.goalReference
      .collection("progressRecords")
      .get();

    expect(records.empty).toBe(true);

    await expectArtifacts(fixture, false);
    await expectProgress(fixture, 0);
  }

  function historyRequest(
    fixture: Fixture,
    persisted: Awaited<ReturnType<typeof readProgress>>,
    operation:
      | "progress.correct"
      | "progress.void"
      | "progress.restore",
  ) {
    return {
      ...fixture.request,
      mutationId: randomUUID(),
      operation,
      payload: {
        expectedGoalVersion: persisted.goal.version,
        recordId: persisted.recordId,
        expectation: {
          measurementRevision:
            persisted.goal.measurementRevision,
          historyVersion:
            persisted.goal.historyVersion,
          recordVersion:
            persisted.record.version,
        },
        ...(operation === "progress.correct"
          ? {
              correctedOperation: {
                type: "set_value",
                value: 50,
              },
            }
          : {}),
      },
    };
  }

  it("records genuine Goal progress as the authorized recipient", async () => {
    const fixture = await createFixture();

    await executeCollaborativeMutation(
      fixture.recipient.uid,
      fixture.request,
      fixture.dependencies,
    );

    const persisted = await readProgress(fixture);

    expect(persisted.goal.version).toBe(
      fixture.goal.version + 1,
    );

    expect(persisted.record).toMatchObject({
      userId: fixture.owner.uid,
      goalId: fixture.goal.id,
      version: 1,
      currentRevision: 1,
      status: "effective",
      operation: {
        type: "set_value",
        value: 25,
      },
    });

    await expectProgress(fixture, 25);
    await expectArtifacts(fixture, true);
  }, 30_000);

  it("corrects, voids, and restores existing Goal progress", async () => {
    const fixture = await createFixture();

    await executeCollaborativeMutation(
      fixture.recipient.uid,
      fixture.request,
      fixture.dependencies,
    );

    const created = await readProgress(fixture);

    await executeCollaborativeMutation(
      fixture.recipient.uid,
      historyRequest(
        fixture,
        created,
        "progress.correct",
      ),
      fixture.dependencies,
    );

    const corrected = await readProgress(fixture);

    expect(corrected.recordId).toBe(created.recordId);

    expect(corrected.record).toMatchObject({
      version: created.record.version + 1,
      currentRevision: created.record.currentRevision + 1,
      operation: {
        type: "set_value",
        value: 50,
      },
    });

    await expectProgress(fixture, 50);

    await executeCollaborativeMutation(
      fixture.recipient.uid,
      historyRequest(
        fixture,
        corrected,
        "progress.void",
      ),
      fixture.dependencies,
    );

    const voided = await readProgress(fixture);

    expect(voided.record.status).toBe("voided");
    expect(voided.record.version).toBe(
      corrected.record.version + 1,
    );

    await expectProgress(fixture, 0);

    const sharedWhileVoided = await fixture.retrieve();

    expect(
      sharedWhileVoided.content.progressHistory,
    ).toMatchObject({
      items: [
        {
          id: voided.recordId,
          formattedValue: "50 pages",
          status: "voided",
          version: voided.record.version,
          currentRevision: voided.record.currentRevision,
          operation: {
            type: "set_value",
            value: 50,
          },
        },
      ],
      hasMore: false,
    });

    await executeCollaborativeMutation(
      fixture.recipient.uid,
      historyRequest(
        fixture,
        voided,
        "progress.restore",
      ),
      fixture.dependencies,
    );

    const restored = await readProgress(fixture);

    expect(restored.record.status).toBe("effective");
    expect(restored.recordId).toBe(created.recordId);
    expect(restored.record.version).toBe(
      voided.record.version + 1,
    );

    await expectProgress(fixture, 50);

    const sharedAfterRestore = await fixture.retrieve();

    expect(
      sharedAfterRestore.content.progressHistory,
    ).toMatchObject({
      items: [
        {
          id: restored.recordId,
          formattedValue: "50 pages",
          status: "effective",
          version: restored.record.version,
          currentRevision: restored.record.currentRevision,
        },
      ],
      hasMore: false,
    });

    const revisions = await fixture.goalReference
      .collection("progressRevisions")
      .get();

    expect(revisions.size).toBe(4);
  }, 30_000);

  it("replays an identical mutation without duplicating progress", async () => {
    const fixture = await createFixture();

    const first = await executeCollaborativeMutation(
      fixture.recipient.uid,
      fixture.request,
      fixture.dependencies,
    );

    const before = await readProgress(fixture);

    const artifactsBefore = await readArtifacts(fixture);

    for (const snapshot of artifactsBefore) {
      expect(snapshot.exists).toBe(true);
    }

    const replay = await executeCollaborativeMutation(
      fixture.recipient.uid,
      fixture.request,
      fixture.dependencies,
    );

    const after = await readProgress(fixture);

    expect(after.goal.version).toBe(before.goal.version);
    expect(after.recordId).toBe(before.recordId);
    expect(after.record.version).toBe(before.record.version);

    expect(replay).toEqual(first);

    const artifactsAfter = await readArtifacts(fixture);

    for (let index = 0; index < artifactsBefore.length; index++) {
      expect(artifactsAfter[index].data()).toEqual(
        artifactsBefore[index].data(),
      );

      expect(
        artifactsAfter[index].updateTime?.toMillis(),
      ).toBe(
        artifactsBefore[index].updateTime?.toMillis(),
      );
    }

    const revisions = await fixture.goalReference
      .collection("progressRevisions")
      .get();

    expect(revisions.size).toBe(1);

    await expectProgress(fixture, 25);
  }, 30_000);

  it("allows only one concurrent mutation using the same Goal version", async () => {
    const fixture = await createFixture();

    const secondRequest = {
      ...fixture.request,
      mutationId: randomUUID(),
      payload: {
        ...fixture.request.payload,
        operation: {
          type: "set_value",
          value: 75,
        },
      },
    };

    const results = await Promise.allSettled([
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
      executeCollaborativeMutation(
        fixture.recipient.uid,
        secondRequest,
        fixture.dependencies,
      ),
    ]);

    const successful = results.filter(
      (result) => result.status === "fulfilled",
    );

    const rejected = results.filter(
      (result) => result.status === "rejected",
    );

    expect(successful).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const persisted = await readProgress(fixture);

    expect(persisted.goal.version).toBe(
      fixture.goal.version + 1,
    );

    expect(persisted.record.version).toBe(1);

    await expectArtifacts(
      fixture,
      results[0].status === "fulfilled",
      fixture.request.mutationId,
    );

    await expectArtifacts(
      fixture,
      results[1].status === "fulfilled",
      secondRequest.mutationId,
    );

    const expectedValue =
      results[0].status === "fulfilled" ? 25 : 75;

    await expectProgress(fixture, expectedValue);

    const revisions = await fixture.goalReference
      .collection("progressRevisions")
      .get();

    expect(revisions.size).toBe(1);
  }, 30_000);

  it("rejects progress creation for a read-only recipient", async () => {
    const fixture = await createFixture([], "shared");

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    await expectUnchanged(fixture);
  }, 30_000);

  it("does not grant progress creation through history.edit", async () => {
    const fixture = await createFixture(["history.edit"]);

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    await expectUnchanged(fixture);
  }, 30_000);

  it("does not grant history correction through progress.add", async () => {
    const fixture = await createFixture(["progress.add"]);

    await executeCollaborativeMutation(
      fixture.recipient.uid,
      fixture.request,
      fixture.dependencies,
    );

    const before = await readProgress(fixture);

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        historyRequest(
          fixture,
          before,
          "progress.correct",
        ),
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    const after = await readProgress(fixture);

    expect(after.goal.version).toBe(before.goal.version);
    expect(after.record.version).toBe(before.record.version);

    await expectProgress(fixture, 25);
  }, 30_000);

  it("rejects unrelated accounts", async () => {
    const fixture = await createFixture();
    const outsider = await createAccount();

    await expect(
      executeCollaborativeMutation(
        outsider.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    await expectUnchanged(fixture);
  }, 30_000);

  it("rejects stale Goal versions without additional writes", async () => {
    const fixture = await createFixture();

    await executeCollaborativeMutation(
      fixture.recipient.uid,
      fixture.request,
      fixture.dependencies,
    );

    const before = await readProgress(fixture);

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          mutationId: randomUUID(),
        },
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    const after = await readProgress(fixture);

    expect(after.goal.version).toBe(before.goal.version);
    expect(after.recordId).toBe(before.recordId);

    await expectProgress(fixture, 25);
  }, 30_000);

  it.each([
    "measurementRevision",
    "historyVersion",
  ] as const)(
    "rejects incorrect %s",
    async (field) => {
      const fixture = await createFixture();

      await expect(
        executeCollaborativeMutation(
          fixture.recipient.uid,
          {
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              expectation: {
                ...fixture.request.payload.expectation,
                [field]: 999,
              },
            },
          },
          fixture.dependencies,
        ),
      ).rejects.toBeInstanceOf(RelationshipDomainError);

      await expectUnchanged(fixture);
    },
    30_000,
  );

  it("rejects stale progress record versions", async () => {
    const fixture = await createFixture();

    await executeCollaborativeMutation(
      fixture.recipient.uid,
      fixture.request,
      fixture.dependencies,
    );

    const before = await readProgress(fixture);

    const request = historyRequest(
      fixture,
      before,
      "progress.correct",
    );

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...request,
          payload: {
            ...request.payload,
            expectation: {
              ...request.payload.expectation,
              recordVersion: 999,
            },
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    const after = await readProgress(fixture);

    expect(after.goal.version).toBe(before.goal.version);
    expect(after.record.version).toBe(before.record.version);

    await expectProgress(fixture, 25);
  }, 30_000);

  it("rejects progress dated in the future", async () => {
    const fixture = await createFixture();

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            effectiveDateKey: "2099-01-01",
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    await expectUnchanged(fixture);
  }, 30_000);

  it("rejects measurement-incompatible progress operations", async () => {
    const fixture = await createFixture();

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            operation: {
              type: "set_percentage",
              percentage: 5000,
            },
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    await expectUnchanged(fixture);
  }, 30_000);

  it("preserves owner private writing through collaborative history changes", async () => {
    const fixture = await createFixture();

    const privateNote = "PRIVATE_OWNER_GOAL_PROGRESS_NOTE";
    const privateReason = "PRIVATE_OWNER_GOAL_CORRECTION_REASON";

    await fixture.runGoalTransaction(() =>
      fixture.goalOperations.persistGoalProgress(
        fixture.owner.uid,
        [
          fixture.goal.id,
          "create",
          {
            expectedGoalVersion: fixture.goal.version,
            asOfDateKey: fixture.today,
            input: {
              goalId: fixture.goal.id,
              operationId: randomUUID(),
              expectation: {
                measurementRevision:
                  fixture.goal.measurementRevision,
                historyVersion:
                  fixture.goal.historyVersion,
              },
              effectiveDateKey: fixture.today,
              operation: {
                type: "set_value",
                value: 25,
              },
              notes: privateNote,
            },
          },
        ],
      ),
    );

    const created = await readProgress(fixture);

    expect(created.record.notesId).toBeDefined();

    await fixture.runGoalTransaction(() =>
      fixture.goalOperations.persistGoalProgress(
        fixture.owner.uid,
        [
          fixture.goal.id,
          "correct",
          {
            expectedGoalVersion: created.goal.version,
            asOfDateKey: fixture.today,
            input: {
              goalId: fixture.goal.id,
              operationId: randomUUID(),
              recordId: created.recordId,
              expectation: {
                measurementRevision:
                  created.goal.measurementRevision,
                historyVersion:
                  created.goal.historyVersion,
                recordVersion:
                  created.record.version,
              },
              correctedOperation: {
                type: "set_value",
                value: 30,
              },
              reason: privateReason,
            },
          },
        ],
      ),
    );

    const privateTextBefore = await fixture.goalReference
      .collection("progressText")
      .get();

    expect(privateTextBefore.size).toBe(2);

    const revisionsBefore = await fixture.goalReference
      .collection("progressRevisions")
      .get();

    expect(revisionsBefore.size).toBe(2);

    const originalNotesId = created.record.notesId;

    for (const operation of [
      "progress.correct",
      "progress.void",
      "progress.restore",
    ] as const) {
      const before = await readProgress(fixture);

      const request = historyRequest(
        fixture,
        before,
        operation,
      );

      await executeCollaborativeMutation(
        fixture.recipient.uid,
        request,
        fixture.dependencies,
      );

      const after = await readProgress(fixture);

      expect(after.record.notesId).toBe(originalNotesId);

      await expectArtifacts(
        fixture,
        true,
        request.mutationId,
      );

      const shared = await fixture.retrieve();
      const serialized = JSON.stringify(shared);

      expect(serialized).not.toContain(privateNote);
      expect(serialized).not.toContain(privateReason);
      expect(serialized).not.toContain("notesId");
      expect(serialized).not.toContain("reasonId");
      expect(serialized).not.toContain(originalNotesId);

      const artifacts = await readArtifacts(
        fixture,
        request.mutationId,
      );

      for (const artifact of artifacts) {
        const data = JSON.stringify(artifact.data());

        expect(data).not.toContain(privateNote);
        expect(data).not.toContain(privateReason);
        expect(data).not.toContain(originalNotesId);
      }
    }

    const privateTextAfter = await fixture.goalReference
      .collection("progressText")
      .get();

    expect(privateTextAfter.size).toBe(2);

    for (const original of privateTextBefore.docs) {
      const current = await original.ref.get();

      expect(current.data()).toEqual(original.data());

      expect(current.updateTime?.toMillis()).toBe(
        original.updateTime.toMillis(),
      );
    }

    for (const original of revisionsBefore.docs) {
      const current = await original.ref.get();

      expect(current.data()).toEqual(original.data());

      expect(current.updateTime?.toMillis()).toBe(
        original.updateTime.toMillis(),
      );
    }

    const revisionsAfter = await fixture.goalReference
      .collection("progressRevisions")
      .get();

    expect(revisionsAfter.size).toBe(5);

    await expectProgress(fixture, 50);
  }, 30_000);

  it("rejects injected private progress writing", async () => {
    const fixture = await createFixture();

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            notes: "Unauthorized private writing",
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toThrow();

    await expectUnchanged(fixture);
  }, 30_000);

  it("rejects mutations after grant revocation", async () => {
    const fixture = await createFixture();

    await revokeOwnedSharingGrant(
      fixture.owner.uid,
      {
        grantId: fixture.grant.id,
        expectedRevision: fixture.grant.revision,
      },
    );

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        fixture.request,
        fixture.dependencies,
      ),
    ).rejects.toBeInstanceOf(RelationshipDomainError);

    const goal = await fixture.goalReference.get();

    expect(goal.data()?.version).toBe(
      fixture.goal.version,
    );

    const records = await fixture.goalReference
      .collection("progressRecords")
      .get();

    expect(records.empty).toBe(true);
  }, 30_000);
});

describe("production collaborative Goal configuration", () => {
  async function createFixture(
    capabilities: string[] = ["configuration.edit"],
    mode: "shared" | "collaborative" = "collaborative",
  ) {
    const fixture = await createProductionGoalFixture(
      capabilities,
      mode,
    );

    const goalReference = fixture.database
      .collection("users")
      .doc(fixture.owner.uid)
      .collection("goals")
      .doc(fixture.goal.id);

    const request = {
      mutationId: randomUUID(),
      grantId: fixture.grant.id,
      expectedGrantRevision: fixture.grant.revision,
      resource: fixture.resource,
      operation: "configuration.update",
      payload: {
        expectedVersion: fixture.goal.version,
        updates: {
          title: "Collaboratively updated Goal",
          description: "Updated shared description",
          priority: "high",
        },
      },
    };

    return {
      ...fixture,
      goalReference,
      request,
    };
  }

  type Fixture = Awaited<ReturnType<typeof createFixture>>;

  async function readState(fixture: Fixture) {
    const [goal, revisions, events] = await Promise.all([
      fixture.goalReference.get(),
      fixture.goalReference
        .collection("configurationRevisions")
        .get(),
      fixture.goalReference
        .collection("historyEvents")
        .get(),
    ]);

    return {
      goal: goal.data(),
      goalUpdateTime: goal.updateTime,
      revisions: revisions.docs.map((document) => ({
        id: document.id,
        data: document.data(),
        updateTime: document.updateTime,
      })),
      events: events.docs.map((document) => ({
        id: document.id,
        data: document.data(),
        updateTime: document.updateTime,
      })),
    };
  }

  async function execute(
    fixture: Fixture,
    request = fixture.request,
  ) {
    return executeCollaborativeMutation(
      fixture.recipient.uid,
      request,
      fixture.dependencies,
    );
  }

  function artifactRefs(
    fixture: Fixture,
    mutationId = fixture.request.mutationId,
  ) {
    const owner = fixture.owner.uid;
    const actor = fixture.recipient.uid;

    const userRef = fixture.database
      .collection("users")
      .doc(owner);

    return {
      receipt: fixture.database
        .collection("relationshipCollaborativeMutationReceipts")
        .doc(createCollaborativeReceiptId(actor, mutationId)),

      notification: userRef
        .collection("notifications")
        .doc(
          createCollaborativeNotificationId(
            owner,
            actor,
            mutationId,
          ),
        ),

      activity: userRef
        .collection("collaborativeActivity")
        .doc(createCollaborativeActivityId(actor, mutationId)),
    };
  }

  async function readArtifacts(
    fixture: Fixture,
    mutationId = fixture.request.mutationId,
  ) {
    const references = artifactRefs(fixture, mutationId);

    return Promise.all([
      references.receipt.get(),
      references.notification.get(),
      references.activity.get(),
    ]);
  }

  async function expectArtifacts(
    fixture: Fixture,
    expected: readonly boolean[],
    mutationId = fixture.request.mutationId,
  ) {
    const snapshots = await readArtifacts(
      fixture,
      mutationId,
    );

    expect(
      snapshots.map((snapshot) => snapshot.exists),
    ).toEqual(expected);
  }

  it("updates presentation fields and preserves protected Goal state", async () => {
    const fixture = await createFixture();
    const before = await readState(fixture);

    const result = await execute(fixture);
    const after = await readState(fixture);

    expect(result.changed).toBe(true);

    expect(after.goal).toEqual({
      ...before.goal,
      title: "Collaboratively updated Goal",
      description: "Updated shared description",
      priority: "high",
      version: fixture.goal.version + 1,
      configurationRevision:
        fixture.goal.configurationRevision + 1,
      updatedAt: expect.anything(),
    });

    expect(after.revisions).toHaveLength(
      before.revisions.length + 1,
    );

    for (const revision of before.revisions) {
      expect(after.revisions).toContainEqual(revision);
    }

    expect(after.events).toEqual(before.events);

    const shared = await fixture.retrieve();

    expect(shared.content).toMatchObject({
      goal: {
        title: "Collaboratively updated Goal",
        description: "Updated shared description",
        priority: "high",
      },
      concurrency: {
        version: fixture.goal.version + 1,
        configurationRevision:
          fixture.goal.configurationRevision + 1,
      },
    });

    await expectArtifacts(fixture, [true, true, true]);
  }, 30_000);

  it("updates description and priority without a configuration revision", async () => {
    const fixture = await createFixture();
    const before = await readState(fixture);

    const result = await execute(fixture, {
      ...fixture.request,
      payload: {
        ...fixture.request.payload,
        updates: {
          ...fixture.request.payload.updates,
          title: fixture.goal.title,
        },
      },
    });

    const after = await readState(fixture);

    expect(result.changed).toBe(true);
    expect(after.revisions).toEqual(before.revisions);
    expect(after.events).toEqual(before.events);

    expect(after.goal).toMatchObject({
      version: fixture.goal.version + 1,
      configurationRevision:
        fixture.goal.configurationRevision,
      description: "Updated shared description",
      priority: "high",
    });

    await expectArtifacts(fixture, [true, true, true]);
  }, 30_000);

  it("preserves private owner writing and personal preferences", async () => {
    const fixture = await createFixture();

    const privateMotivation = `private-motivation-${randomUUID()}`;
    const privateCriteria = `private-criteria-${randomUUID()}`;

    const updated = await fixture.runGoalTransaction(() =>
      fixture.goalOperations.updateGoal(
        fixture.owner.uid,
        [
          fixture.goal.id,
          {
            expectedVersion: fixture.goal.version,
            effectiveDateKey: fixture.today,
            input: {
              motivation: privateMotivation,
              successCriteria: privateCriteria,
              isFavorite: true,
              isPinned: true,
            },
          },
        ],
      ),
    );

    const before = await readState(fixture);

    await execute(fixture, {
      ...fixture.request,
      payload: {
        ...fixture.request.payload,
        expectedVersion: updated.version,
      },
    });

    const after = await readState(fixture);

    expect(after.goal).toMatchObject({
      motivation: privateMotivation,
      successCriteria: privateCriteria,
      isFavorite: true,
      isPinned: true,
      associations: before.goal?.associations,
      measurement: before.goal?.measurement,
      planning: before.goal?.planning,
    });

    const shared = JSON.stringify(
      await fixture.retrieve(),
    );

    expect(shared).not.toContain(privateMotivation);
    expect(shared).not.toContain(privateCriteria);

    const artifacts = await readArtifacts(fixture);

    for (const artifact of artifacts) {
      const serialized = JSON.stringify(artifact.data());

      expect(serialized).not.toContain(privateMotivation);
      expect(serialized).not.toContain(privateCriteria);
    }
  }, 30_000);

  it("accepts an unchanged configuration without resource writes", async () => {
    const fixture = await createFixture();
    const before = await readState(fixture);

    const request = {
      ...fixture.request,
      payload: {
        expectedVersion: fixture.goal.version,
        updates: {
          title: fixture.goal.title,
          description: fixture.goal.description ?? null,
          priority: fixture.goal.priority ?? null,
        },
      },
    };

    const result = await executeCollaborativeMutation(
      fixture.recipient.uid,
      request,
      fixture.dependencies,
    );

    expect(result.changed).toBe(false);
    expect(result.notificationId).toBeNull();

    expect(await readState(fixture)).toEqual(before);

    await expectArtifacts(fixture, [true, false, false]);
  }, 30_000);

  it("clears optional presentation fields", async () => {
    const fixture = await createFixture();

    await execute(fixture);

    const mutationId = randomUUID();

    const result = await executeCollaborativeMutation(
      fixture.recipient.uid,
      {
        ...fixture.request,
        mutationId,
        payload: {
          expectedVersion: fixture.goal.version + 1,
          updates: {
            description: null,
            priority: null,
          },
        },
      },
      fixture.dependencies,
    );

    expect(result.changed).toBe(true);

    const after = await readState(fixture);

    expect(after.goal?.description).toBeUndefined();
    expect(after.goal?.priority).toBeUndefined();

    expect(after.goal).toMatchObject({
      version: fixture.goal.version + 2,
      configurationRevision:
        fixture.goal.configurationRevision + 1,
    });

    await expectArtifacts(
      fixture,
      [true, true, true],
      mutationId,
    );
  }, 30_000);

  it("replays an identical mutation without additional writes", async () => {
    const fixture = await createFixture();

    const first = await execute(fixture);
    const before = await readState(fixture);
    const artifactsBefore = await readArtifacts(fixture);

    const replay = await execute(fixture);

    expect(replay).toEqual(first);
    expect(await readState(fixture)).toEqual(before);

    const artifactsAfter = await readArtifacts(fixture);

    artifactsAfter.forEach((snapshot, index) => {
      expect(snapshot.data()).toEqual(
        artifactsBefore[index].data(),
      );

      expect(snapshot.updateTime).toEqual(
        artifactsBefore[index].updateTime,
      );
    });
  }, 30_000);

  it.each([
    {
      label: "shared read-only recipient",
      capabilities: [],
      mode: "shared" as const,
    },
    {
      label: "progress-only collaborator",
      capabilities: ["progress.add"],
      mode: "collaborative" as const,
    },
    {
      label: "history-only collaborator",
      capabilities: ["history.edit"],
      mode: "collaborative" as const,
    },
  ])("rejects a $label", async ({ capabilities, mode }) => {
    const fixture = await createFixture(
      capabilities,
      mode,
    );

    const before = await readState(fixture);

    await expect(execute(fixture)).rejects.toThrow();

    expect(await readState(fixture)).toEqual(before);
    await expectArtifacts(fixture, [false, false, false]);
  }, 30_000);

  it("rejects stale Goal versions", async () => {
    const fixture = await createFixture();
    const before = await readState(fixture);

    await expect(execute(fixture, {
      ...fixture.request,
      payload: {
        ...fixture.request.payload,
        expectedVersion: fixture.goal.version + 1,
      },
    })).rejects.toThrow();

    expect(await readState(fixture)).toEqual(before);
    await expectArtifacts(fixture, [false, false, false]);
  }, 30_000);

  it.each([
    "measurement",
    "planning",
    "associations",
    "motivation",
    "successCriteria",
    "status",
    "isFavorite",
    "isPinned",
    "archivedAt",
  ])("rejects injected %s updates", async (field) => {
    const fixture = await createFixture();
    const before = await readState(fixture);

    await expect(execute(fixture, {
      ...fixture.request,
      payload: {
        ...fixture.request.payload,
        updates: {
          ...fixture.request.payload.updates,
          [field]: "unauthorized",
        },
      },
    })).rejects.toThrow();

    expect(await readState(fixture)).toEqual(before);
    await expectArtifacts(fixture, [false, false, false]);
  }, 30_000);

  it("allows only one concurrent update against the same Goal version", async () => {
    const fixture = await createFixture();
    const before = await readState(fixture);

    const secondRequest = {
      ...fixture.request,
      mutationId: randomUUID(),
      payload: {
        ...fixture.request.payload,
        updates: {
          ...fixture.request.payload.updates,
          title: "Concurrent alternative title",
        },
      },
    };

    const results = await Promise.allSettled([
      execute(fixture),
      execute(fixture, secondRequest),
    ]);

    expect(
      results.filter(
        (result) => result.status === "fulfilled",
      ),
    ).toHaveLength(1);

    expect(
      results.filter(
        (result) => result.status === "rejected",
      ),
    ).toHaveLength(1);

    const firstWon = results[0].status === "fulfilled";

    const after = await readState(fixture);

    expect(after.goal).toMatchObject({
      version: fixture.goal.version + 1,
      configurationRevision:
        fixture.goal.configurationRevision + 1,
      title: firstWon
        ? fixture.request.payload.updates.title
        : secondRequest.payload.updates.title,
    });

    expect(after.revisions).toHaveLength(
      before.revisions.length + 1,
    );

    await expectArtifacts(
      fixture,
      firstWon
        ? [true, true, true]
        : [false, false, false],
    );

    await expectArtifacts(
      fixture,
      firstWon
        ? [false, false, false]
        : [true, true, true],
      secondRequest.mutationId,
    );
  }, 30_000);
});

describe("production collaborative Goal children", () => {
  async function createFixture(
    capabilities: string[] = [
      "children.manage",
      "children.progress",
    ],
    mode: "shared" | "collaborative" = "collaborative",
  ) {
    const fixture = await createProductionGoalFixture(
      capabilities,
      mode,
    );

    const goalRef = fixture.database.doc(
      `users/${fixture.owner.uid}/goals/${fixture.goal.id}`,
    );

    return {
      ...fixture,
      goalRef,
    };
  }

  type Fixture = Awaited<ReturnType<typeof createFixture>>;

  async function readGoal(fixture: Fixture) {
    const snapshot = await fixture.goalRef.get();
    return snapshot.data()!;
  }

  async function readChildren(
    fixture: Fixture,
    collection: "milestones" | "actions",
  ) {
    const snapshot = await fixture.goalRef
      .collection(collection)
      .get();

    return snapshot.docs.map((document) => ({
      id: document.id,
      ...document.data(),
    })) as Array<{
      id: string;
      title: string;
      version: number;
      order: number;
      status: string;
      notes?: string;
      description?: string;
    }>;
  }

  function request(
    fixture: Fixture,
    operation: string,
    payload: Record<string, unknown>,
  ) {
    return {
      mutationId: randomUUID(),
      grantId: fixture.grant.id,
      expectedGrantRevision: fixture.grant.revision,
      resource: fixture.resource,
      operation,
      payload,
    };
  }

  function execute(
    fixture: Fixture,
    mutation: ReturnType<typeof request>,
  ) {
    return executeCollaborativeMutation(
      fixture.recipient.uid,
      mutation,
      fixture.dependencies,
    );
  }

  async function expectArtifacts(
    fixture: Fixture,
    mutationId: string,
    expected: readonly boolean[],
  ) {
    const owner = fixture.owner.uid;
    const actor = fixture.recipient.uid;

    const userRef = fixture.database
      .collection("users")
      .doc(owner);

    const snapshots = await Promise.all([
      fixture.database
        .collection("relationshipCollaborativeMutationReceipts")
        .doc(createCollaborativeReceiptId(actor, mutationId))
        .get(),

      userRef
        .collection("notifications")
        .doc(
          createCollaborativeNotificationId(
            owner,
            actor,
            mutationId,
          ),
        )
        .get(),

      userRef
        .collection("collaborativeActivity")
        .doc(
          createCollaborativeActivityId(actor, mutationId),
        )
        .get(),
    ]);

    expect(
      snapshots.map((snapshot) => snapshot.exists),
    ).toEqual(expected);
  }

  async function readState(fixture: Fixture) {
    const collections = [
      "milestones",
      "actions",
      "structuralRevisions",
      "measurementRevisions",
      "configurationRevisions",
      "historyEvents",
      "derivationEvidence",
    ];

    const [goal, ...children] = await Promise.all([
      fixture.goalRef.get(),
      ...collections.map((collection) =>
        fixture.goalRef.collection(collection).get(),
      ),
    ]);

    return {
      goal: goal.data(),
      updateTime: goal.updateTime,
      collections: children.map((snapshot) =>
        snapshot.docs.map((document) => ({
          id: document.id,
          data: document.data(),
          updateTime: document.updateTime,
        })),
      ),
    };
  }

  async function createOwnerChild(
    fixture: Fixture,
    kind: "milestone" | "action",
    title: string,
    order = 0,
  ) {
    const goal = await readGoal(fixture);

    const operation =
      kind === "milestone"
        ? fixture.goalOperations.createGoalMilestone
        : fixture.goalOperations.createGoalAction;

    return fixture.runGoalTransaction(async () =>
      await operation(fixture.owner.uid, [
        fixture.goal.id,
        {
          expectedGoalVersion: goal.version,
          effectiveDateKey: fixture.today,
          order,
          input: {
            goalId: fixture.goal.id,
            title,
            notes: `PRIVATE_NOTE_${title}`,
            description: `PRIVATE_DESCRIPTION_${title}`,
          },
        },
      ]),
    );
  }

  it.each([
    "milestone",
    "action",
  ] as const)(
    "creates, edits, reorders and transitions a shared %s",
    async (kind) => {
      const fixture = await createFixture();

      const collection =
        kind === "milestone" ? "milestones" : "actions";

      const original = await createOwnerChild(
        fixture,
        kind,
        "Original child",
      );

      const creation = request(
        fixture,
        `${kind}.create`,
        {
          expectedGoalVersion: original.goal.version,
          order: 1,
          input: {
            title: "Collaborative child",
          },
        },
      );

      expect(
        (await execute(fixture, creation)).changed,
      ).toBe(true);

      await expectArtifacts(
        fixture,
        creation.mutationId,
        [true, true, true],
      );

      const children = await readChildren(
        fixture,
        collection,
      );

      expect(children).toHaveLength(2);

      const created = children.find(
        (child) => child.title === "Collaborative child",
      )!;

      expect(created).toBeDefined();
      expect(created.version).toBe(1);
      expect(created.notes).toBeUndefined();
      expect(created.description).toBeUndefined();

      const goalAfterCreate = await readGoal(fixture);

      expect(goalAfterCreate.version).toBe(
        original.goal.version + 1,
      );

      const edit = request(
        fixture,
        `${kind}.edit`,
        {
          expectedGoalVersion: goalAfterCreate.version,
          entityId: original.entity.id,
          expectedVersion: original.entity.version,
          updates: {
            title: "Updated original child",
            priority: "high",
          },
        },
      );

      expect(
        (await execute(fixture, edit)).changed,
      ).toBe(true);

      const editedSnapshot = await fixture.goalRef
        .collection(collection)
        .doc(original.entity.id)
        .get();

      expect(editedSnapshot.data()).toMatchObject({
        title: "Updated original child",
        priority: "high",
        version: original.entity.version + 1,
        notes: "PRIVATE_NOTE_Original child",
        description: "PRIVATE_DESCRIPTION_Original child",
      });

      await expectArtifacts(
        fixture,
        edit.mutationId,
        [true, true, true],
      );

      const goalAfterEdit = await readGoal(fixture);

      const reorder = request(
        fixture,
        `${kind}.reorder`,
        {
          expectedGoalVersion: goalAfterEdit.version,
          orderedIds: [
            created.id,
            original.entity.id,
          ],
        },
      );

      expect(
        (await execute(fixture, reorder)).changed,
      ).toBe(true);

      const reordered = await readChildren(
        fixture,
        collection,
      );

      expect(
        [...reordered]
          .sort((a, b) => a.order - b.order)
          .map((child) => child.id),
      ).toEqual([
        created.id,
        original.entity.id,
      ]);

      await expectArtifacts(
        fixture,
        reorder.mutationId,
        [true, true, true],
      );

      const goalAfterReorder = await readGoal(fixture);

      const target = reordered.find(
        (child) => child.id === created.id,
      )!;

      const transition = request(
        fixture,
        `${kind}.transition`,
        {
          expectedGoalVersion: goalAfterReorder.version,
          entityId: target.id,
          expectedVersion: target.version,
          transition: "start",
        },
      );

      expect(
        (await execute(fixture, transition)).changed,
      ).toBe(true);

      const transitioned = await fixture.goalRef
        .collection(collection)
        .doc(target.id)
        .get();

      expect(transitioned.data()).toMatchObject({
        status: "in_progress",
        version: target.version + 1,
      });

      await expectArtifacts(
        fixture,
        transition.mutationId,
        [true, true, true],
      );

      const goalAfterTransition = await readGoal(fixture);

      expect(goalAfterTransition.version).toBe(
        goalAfterReorder.version + 1,
      );

      expect(goalAfterTransition.measurement).toEqual(
        fixture.goal.measurement,
      );

      const shared = JSON.stringify(
        await fixture.retrieve(),
      );

      expect(shared).toContain("Updated original child");
      expect(shared).not.toContain("PRIVATE_NOTE_");
      expect(shared).not.toContain("PRIVATE_DESCRIPTION_");

      const finalState = await readState(fixture);

      const replay = await execute(fixture, transition);

      expect(replay.changed).toBe(true);
      expect(await readState(fixture)).toEqual(finalState);
    },
    60_000,
  );

  it.each([
    {
      capabilities: ["children.progress"],
      mode: "collaborative" as const,
      operation: "action.create",
    },
    {
      capabilities: ["children.manage"],
      mode: "collaborative" as const,
      operation: "action.transition",
    },
    {
      capabilities: ["configuration.edit"],
      mode: "collaborative" as const,
      operation: "action.create",
    },
    {
      capabilities: [],
      mode: "shared" as const,
      operation: "action.create",
    },
  ])(
    "enforces capability separation: $capabilities / $operation",
    async ({ capabilities, mode, operation }) => {
      const fixture = await createFixture(
        capabilities,
        mode,
      );

      const child = await createOwnerChild(
        fixture,
        "action",
        "Protected action",
      );

      const mutation = request(
        fixture,
        operation,
        operation === "action.create"
          ? {
              expectedGoalVersion: child.goal.version,
              order: 1,
              input: {
                title: "Unauthorized child",
              },
            }
          : {
              expectedGoalVersion: child.goal.version,
              entityId: child.entity.id,
              expectedVersion: child.entity.version,
              transition: "start",
            },
      );

      const before = await readState(fixture);

      await expect(
        execute(fixture, mutation),
      ).rejects.toThrow();

      expect(await readState(fixture)).toEqual(before);

      await expectArtifacts(
        fixture,
        mutation.mutationId,
        [false, false, false],
      );
    },
    30_000,
  );

  it("rejects stale versions, private updates and unsupported transitions atomically", async () => {
    const fixture = await createFixture();

    const child = await createOwnerChild(
      fixture,
      "milestone",
      "Protected milestone",
    );

    const before = await readState(fixture);

    const base = {
      expectedGoalVersion: child.goal.version,
      entityId: child.entity.id,
      expectedVersion: child.entity.version,
    };

    const mutations = [
      request(fixture, "milestone.edit", {
        ...base,
        expectedGoalVersion: child.goal.version + 1,
        updates: { title: "Stale parent" },
      }),

      request(fixture, "milestone.edit", {
        ...base,
        expectedVersion: child.entity.version + 1,
        updates: { title: "Stale child" },
      }),

      ...[
        "notes",
        "description",
        "successCriteria",
        "weight",
        "dependencyIds",
        "archivedAt",
        "userId",
        "goalId",
      ].map((field) =>
        request(fixture, "milestone.edit", {
          ...base,
          updates: {
            [field]: "Unauthorized value",
          },
        }),
      ),

      ...["archive", "restore"].map((transition) =>
        request(fixture, "milestone.transition", {
          ...base,
          transition,
        }),
      ),

      request(fixture, "milestone.transition", {
        ...base,
        transition: "complete",
        completionOverride: true,
      }),

      request(fixture, "milestone.reorder", {
        expectedGoalVersion: child.goal.version,
        orderedIds: [
          child.entity.id,
          child.entity.id,
        ],
      }),
    ];

    for (const mutation of mutations) {
      await expect(
        execute(fixture, mutation),
      ).rejects.toThrow();

      await expectArtifacts(
        fixture,
        mutation.mutationId,
        [false, false, false],
      );
    }

    expect(await readState(fixture)).toEqual(before);
  }, 60_000);

  it("rejects cross-Goal child identifiers", async () => {
    const fixture = await createFixture();
    const other = await createFixture();

    const foreignChild = await createOwnerChild(
      other,
      "action",
      "Foreign action",
    );

    const before = await readState(fixture);
    const otherBefore = await readState(other);

    const mutation = request(
      fixture,
      "action.edit",
      {
        expectedGoalVersion: fixture.goal.version,
        entityId: foreignChild.entity.id,
        expectedVersion: foreignChild.entity.version,
        updates: {
          title: "Unauthorized cross-Goal update",
        },
      },
    );

    await expect(
      execute(fixture, mutation),
    ).rejects.toThrow();

    expect(await readState(fixture)).toEqual(before);
    expect(await readState(other)).toEqual(otherBefore);

    await expectArtifacts(
      fixture,
      mutation.mutationId,
      [false, false, false],
    );
  }, 30_000);

  it("accepts an unchanged child edit without resource writes", async () => {
    const fixture = await createFixture();

    const child = await createOwnerChild(
      fixture,
      "action",
      "Unchanged action",
    );

    const before = await readState(fixture);

    const mutation = request(
      fixture,
      "action.edit",
      {
        expectedGoalVersion: child.goal.version,
        entityId: child.entity.id,
        expectedVersion: child.entity.version,
        updates: {
          title: child.entity.title,
        },
      },
    );

    const result = await execute(fixture, mutation);

    expect(result.changed).toBe(false);
    expect(result.notificationId).toBeNull();

    expect(await readState(fixture)).toEqual(before);

    await expectArtifacts(
      fixture,
      mutation.mutationId,
      [true, false, false],
    );
  }, 30_000);
});

describe("production collaborative Goal measurement integrity", () => {
  const milestoneMeasurement = {
    type: "milestone",
    weightingMode: "equal",
  } as const;

  const hybridMeasurement = {
    type: "hybrid",
    milestoneComponent: milestoneMeasurement,
    secondaryComponent: {
      type: "percentage",
      startingPercentage: 5000,
    },
    milestoneWeight: 6000,
    secondaryWeight: 4000,
  } as const;

  async function createFixture(measurement: unknown) {
    const fixture = await createProductionGoalFixture(
      ["children.manage", "children.progress"],
      "collaborative",
      measurement,
    );

    const goalRef = fixture.database.doc(
      `users/${fixture.owner.uid}/goals/${fixture.goal.id}`,
    );

    return {
      ...fixture,
      goalRef,
    };
  }

  type Fixture = Awaited<ReturnType<typeof createFixture>>;

  async function readGoal(fixture: Fixture) {
    const snapshot = await fixture.goalRef.get();
    return snapshot.data()!;
  }

  async function execute(
    fixture: Fixture,
    operation: string,
    payload: Record<string, unknown>,
  ) {
    return executeCollaborativeMutation(
      fixture.recipient.uid,
      {
        mutationId: randomUUID(),
        grantId: fixture.grant.id,
        expectedGrantRevision: fixture.grant.revision,
        resource: fixture.resource,
        operation,
        payload,
      },
      fixture.dependencies,
    );
  }

  async function createMilestone(
    fixture: Fixture,
    title: string,
    order: number,
  ) {
    const goal = await readGoal(fixture);

    const result = await execute(
      fixture,
      "milestone.create",
      {
        expectedGoalVersion: goal.version,
        order,
        input: { title },
      },
    );

    expect(result.changed).toBe(true);

    const snapshot = await fixture.goalRef
      .collection("milestones")
      .where("title", "==", title)
      .get();

    expect(snapshot.size).toBe(1);

    return snapshot.docs[0].id;
  }

  async function transition(
    fixture: Fixture,
    entityId: string,
    operation: string,
    kind: "milestone" | "action" = "milestone",
  ) {
    const goal = await readGoal(fixture);

    const child = await fixture.goalRef
      .collection(
        kind === "milestone" ? "milestones" : "actions",
      )
      .doc(entityId)
      .get();

    return execute(
      fixture,
      `${kind}.transition`,
      {
        expectedGoalVersion: goal.version,
        expectedVersion: child.data()!.version,
        entityId,
        transition: operation,
      },
    );
  }

  async function expectProgress(
    fixture: Fixture,
    percentage: number,
  ) {
    const { projectGoalCalculatedProgress } = await import(
      "../resources/adapters/goalCalculatedProgress"
    );

    type StoredGoal = Parameters<
      typeof projectGoalCalculatedProgress
    >[0];

    const goal = await readGoal(fixture);

    expect(goal.measurementProjection.status).toBe("ready");

    expect(
      projectGoalCalculatedProgress(
        goal as StoredGoal,
      ),
    ).toMatchObject({
      status: "available",
      displayPercentage: percentage,
    });
  }

  async function readHistory(fixture: Fixture) {
    const collections = [
      "structuralRevisions",
      "measurementRevisions",
      "configurationRevisions",
      "historyEvents",
      "derivationEvidence",
    ];

    return Promise.all(
      collections.map(async (collection) => {
        const snapshot = await fixture.goalRef
          .collection(collection)
          .get();

        return snapshot.docs.map((document) => ({
          id: document.id,
          data: document.data(),
          updateTime: document.updateTime,
        }));
      }),
    );
  }

  it.each([
    {
      label: "equal milestone",
      measurement: milestoneMeasurement,
      expected: [0, 50, 100, 50],
    },
    {
      label: "hybrid",
      measurement: hybridMeasurement,
      expected: [20, 50, 80, 50],
    },
  ])(
    "recalculates $label progress through collaborative completion and reopening",
    async ({ measurement, expected }) => {
      const fixture = await createFixture(measurement);

      const first = await createMilestone(
        fixture,
        "First milestone",
        0,
      );

      const second = await createMilestone(
        fixture,
        "Second milestone",
        1,
      );

      await expectProgress(fixture, expected[0]);

      const before = await readHistory(fixture);

      await transition(fixture, first, "start");
      await transition(fixture, first, "complete");

      await expectProgress(fixture, expected[1]);

      await transition(fixture, second, "start");
      await transition(fixture, second, "complete");

      await expectProgress(fixture, expected[2]);

      await transition(fixture, first, "reopen");

      await expectProgress(fixture, expected[3]);

      const goal = await readGoal(fixture);

      expect(goal.measurement).toEqual(measurement);

      const after = await readHistory(fixture);

      before.forEach((documents, index) => {
        for (const document of documents) {
          expect(after[index]).toContainEqual(document);
        }
      });

      expect(
        after.reduce(
          (total, documents) => total + documents.length,
          0,
        ),
      ).toBeGreaterThan(
        before.reduce(
          (total, documents) => total + documents.length,
          0,
        ),
      );
    },
    60_000,
  );

  it("rejects milestone completion while a required action remains incomplete", async () => {
    const fixture = await createFixture(
      milestoneMeasurement,
    );

    const milestoneId = await createMilestone(
      fixture,
      "Protected milestone",
      0,
    );

    const goal = await readGoal(fixture);

    await execute(fixture, "action.create", {
      expectedGoalVersion: goal.version,
      order: 0,
      input: {
        title: "Required action",
        milestoneId,
        isRequired: true,
      },
    });

    const actions = await fixture.goalRef
      .collection("actions")
      .get();

    expect(actions.size).toBe(1);

    const actionId = actions.docs[0].id;

    await transition(
      fixture,
      milestoneId,
      "start",
    );

    const before = await readGoal(fixture);
    const historyBefore = await readHistory(fixture);

    await expect(
      transition(fixture, milestoneId, "complete"),
    ).rejects.toThrow();

    expect(await readGoal(fixture)).toEqual(before);

    expect(
      await readHistory(fixture),
    ).toEqual(historyBefore);

    await expectProgress(fixture, 0);

    await transition(
      fixture,
      actionId,
      "start",
      "action",
    );

    await transition(
      fixture,
      actionId,
      "complete",
      "action",
    );

    await transition(
      fixture,
      milestoneId,
      "complete",
    );

    await expectProgress(fixture, 100);
  }, 60_000);

  it("rejects child identifiers belonging to another Goal owned by the same user", async () => {
    const fixture = await createFixture(
      milestoneMeasurement,
    );

    const otherGoal = await fixture.runGoalTransaction(() =>
      fixture.goalOperations.createGoal(
        fixture.owner.uid,
        [{
          input: {
            title: "Unshared Goal",
            startImmediately: true,
            measurement: milestoneMeasurement,
          },
          effectiveDateKey: fixture.today,
          order: 1,
        }],
      ),
    );

    const foreignChild = await fixture.runGoalTransaction(() =>
      fixture.goalOperations.createGoalMilestone(
        fixture.owner.uid,
        [
          otherGoal.id,
          {
            expectedGoalVersion: otherGoal.version,
            effectiveDateKey: fixture.today,
            order: 0,
            input: {
              goalId: otherGoal.id,
              title: "Unshared milestone",
            },
          },
        ],
      ),
    );

    const foreignRef = fixture.database.doc(
      `users/${fixture.owner.uid}/goals/${otherGoal.id}`,
    );

    const childRef = foreignRef
      .collection("milestones")
      .doc(foreignChild.entity.id);

    const before = await readGoal(fixture);
    const foreignBefore = await foreignRef.get();
    const childBefore = await childRef.get();
    const historyBefore = await readHistory(fixture);

    await expect(
      execute(fixture, "milestone.edit", {
        expectedGoalVersion: before.version,
        entityId: foreignChild.entity.id,
        expectedVersion: foreignChild.entity.version,
        updates: {
          title: "Unauthorized modification",
        },
      }),
    ).rejects.toThrow();

    expect(await readGoal(fixture)).toEqual(before);

    expect(
      await readHistory(fixture),
    ).toEqual(historyBefore);

    const foreignAfter = await foreignRef.get();
    const childAfter = await childRef.get();

    expect(foreignAfter.data()).toEqual(
      foreignBefore.data(),
    );

    expect(foreignAfter.updateTime).toEqual(
      foreignBefore.updateTime,
    );

    expect(childAfter.data()).toEqual(
      childBefore.data(),
    );

    expect(childAfter.updateTime).toEqual(
      childBefore.updateTime,
    );
  }, 30_000);

  async function createCustomWeightingFixture() {
    const fixture = await createFixture(
      milestoneMeasurement,
    );

    const first = await createMilestone(
      fixture,
      "Seventy percent milestone",
      0,
    );

    const second = await createMilestone(
      fixture,
      "Thirty percent milestone",
      1,
    );

    const goal = await readGoal(fixture);

    const weights = [
      { milestoneId: first, weight: 7000 },
      { milestoneId: second, weight: 3000 },
    ];

    await fixture.runGoalTransaction(() =>
      fixture.goalOperations.updateGoalMilestoneWeighting(
        fixture.owner.uid,
        [
          fixture.goal.id,
          {
            expectedGoalVersion: goal.version,
            effectiveDateKey: fixture.today,
            weightingMode: "custom",
            weights,
          },
        ],
      ),
    );

    return {
      fixture,
      first,
      second,
      weights,
    };
  }

  async function readWeights(fixture: Fixture) {
    const snapshot = await fixture.goalRef
      .collection("milestones")
      .get();

    return new Map(
      snapshot.docs.map((document) => [
        document.id,
        document.data().weight,
      ]),
    );
  }

  it("preserves owner-defined custom milestone weights through collaborative transitions", async () => {
    const {
      fixture,
      first,
      second,
    } = await createCustomWeightingFixture();

    const expectedWeights = new Map([
      [first, 7000],
      [second, 3000],
    ]);

    expect(await readWeights(fixture)).toEqual(
      expectedWeights,
    );

    await expectProgress(fixture, 0);

    const historyBefore = await readHistory(fixture);

    await transition(fixture, first, "start");
    await transition(fixture, first, "complete");

    await expectProgress(fixture, 70);

    expect(await readWeights(fixture)).toEqual(
      expectedWeights,
    );

    await transition(fixture, second, "start");
    await transition(fixture, second, "complete");

    await expectProgress(fixture, 100);

    await transition(fixture, first, "reopen");

    await expectProgress(fixture, 30);

    expect(await readWeights(fixture)).toEqual(
      expectedWeights,
    );

    const goal = await readGoal(fixture);

    expect(goal.measurement).toEqual({
      type: "milestone",
      weightingMode: "custom",
    });

    const historyAfter = await readHistory(fixture);

    historyBefore.forEach((documents, index) => {
      for (const document of documents) {
        expect(historyAfter[index]).toContainEqual(
          document,
        );
      }
    });

    const shared = await fixture.retrieve();

    expect(shared.content.milestones).toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({
          id: first,
          weight: 7000,
        }),
        expect.objectContaining({
          id: second,
          weight: 3000,
        }),
      ]),
    });
  }, 60_000);

  it("rejects unauthorized custom weighting changes without partial writes", async () => {
    const {
      fixture,
      first,
      second,
    } = await createCustomWeightingFixture();

    const goalBefore = await readGoal(fixture);
    const historyBefore = await readHistory(fixture);
    const weightsBefore = await readWeights(fixture);

    const milestoneRef = fixture.goalRef
      .collection("milestones")
      .doc(first);

    const milestoneBefore = await milestoneRef.get();

    const invalidRequests = [
      {
        operation: "milestone.edit",
        payload: {
          expectedGoalVersion: goalBefore.version,
          entityId: first,
          expectedVersion: milestoneBefore.data()!.version,
          updates: {
            weight: 1000,
          },
        },
      },
      {
        operation: "milestone.create",
        payload: {
          expectedGoalVersion: goalBefore.version,
          order: 2,
          input: {
            title: "Unauthorized weighted milestone",
            weight: 1000,
          },
        },
      },
      {
        operation: "milestone.weighting.update",
        payload: {
          expectedGoalVersion: goalBefore.version,
          weightingMode: "custom",
          weights: [
            { milestoneId: first, weight: 1000 },
            { milestoneId: second, weight: 9000 },
          ],
        },
      },
    ];

    for (const mutation of invalidRequests) {
      const mutationId = randomUUID();

      await expect(
        executeCollaborativeMutation(
          fixture.recipient.uid,
          {
            mutationId,
            grantId: fixture.grant.id,
            expectedGrantRevision: fixture.grant.revision,
            resource: fixture.resource,
            ...mutation,
          },
          fixture.dependencies,
        ),
      ).rejects.toThrow();

      const receipt = await fixture.database
        .collection("relationshipCollaborativeMutationReceipts")
        .doc(
          createCollaborativeReceiptId(
            fixture.recipient.uid,
            mutationId,
          ),
        )
        .get();

      expect(receipt.exists).toBe(false);
    }

    expect(await readGoal(fixture)).toEqual(goalBefore);
    expect(await readHistory(fixture)).toEqual(historyBefore);
    expect(await readWeights(fixture)).toEqual(weightsBefore);

    const milestoneAfter = await milestoneRef.get();

    expect(milestoneAfter.data()).toEqual(
      milestoneBefore.data(),
    );

    expect(milestoneAfter.updateTime).toEqual(
      milestoneBefore.updateTime,
    );

    await expectProgress(fixture, 0);
  }, 60_000);

});

/* =========================================================
   Production Growth sharing integration
========================================================= */

const productionGrowthResourceTypes = [
  "skill",
  "learning-item",
  "interest",
  "development-area",
  "career-direction",
  "career-role",
  "path",
] as const;

type ProductionGrowthResourceType =
  (typeof productionGrowthResourceTypes)[number];

interface ProductionGrowthFixtureContext {
  owner: Awaited<ReturnType<typeof createAccount>>;
  recipient: Awaited<ReturnType<typeof createAccount>>;
  connection: Awaited<ReturnType<typeof createSharingConnection>>;
}

async function createProductionGrowthFixture(
  resourceType: ProductionGrowthResourceType,
  mode: "shared" | "associated" | "collaborative" = "shared",
  existingContext?: ProductionGrowthFixtureContext,
) {
  const owner =
    existingContext?.owner ?? await createAccount();

  const recipient =
    existingContext?.recipient ?? await createAccount();

  const connection =
    existingContext?.connection ??
    await createSharingConnection(owner, recipient);

  const database = getFirebaseAdminFirestore();
  const dependencies = createProductionRelationshipRegistries();

  const title = `Relationship integration ${resourceType}`;
  const timestamp = new Date().toISOString();

  const mutationDependencies = {
    database,
    createTimestamp: () => timestamp,
  };

  const context = {
    userId: owner.uid,
  };

  const operationId = randomUUID();

  const payload = {
    title,
    description: "Public Growth description",
  };

  let entityId: string;

  switch (resourceType) {
    case "skill": {
      const { executeGrowthSkillMutation } = await import(
        "@/features/growth/server/skills/executeMutation"
      );

      const result = await executeGrowthSkillMutation(
        {
          ...context,
          request: {
            operationId,
            operationType: "skill.createSkill",
            payload,
          },
        },
        mutationDependencies,
      );

      entityId = result.entityId;
      break;
    }

    case "learning-item": {
      const { executeGrowthLearningMutation } = await import(
        "@/features/growth/server/learning/executeMutation"
      );

      const result = await executeGrowthLearningMutation(
        {
          ...context,
          request: {
            operationId,
            operationType: "learning.createItem",
            payload: {
              ...payload,
              type: "course",
            },
          },
        },
        mutationDependencies,
      );

      entityId = result.entityId;
      break;
    }

    case "interest":
    case "development-area": {
      const { executeGrowthPersonalMutation } = await import(
        "@/features/growth/server/personal/executeMutation"
      );

      const result = await executeGrowthPersonalMutation(
        {
          ...context,
          request: {
            operationId,
            operationType:
              resourceType === "interest"
                ? "personal.createInterest"
                : "personal.createDevelopmentArea",
            payload,
          },
        },
        mutationDependencies,
      );

      entityId = result.entityId;
      break;
    }

    case "career-direction":
    case "career-role": {
      const { executeGrowthCareerMutation } = await import(
        "@/features/growth/server/career/executeMutation"
      );

      const result = await executeGrowthCareerMutation(
        {
          ...context,
          request: {
            operationId,
            operationType:
              resourceType === "career-direction"
                ? "career.createDirection"
                : "career.createRole",
            payload,
          },
        },
        mutationDependencies,
      );

      entityId = result.entityId;
      break;
    }

    case "path": {
      const { executeGrowthPathMutation } = await import(
        "@/features/growth/server/paths/executeMutation"
      );

      const result = await executeGrowthPathMutation(
        {
          ...context,
          request: {
            operationId,
            operationType: "path.createPath",
            payload,
          },
        },
        mutationDependencies,
      );

      entityId = result.entityId;
      break;
    }
  }

  const resource = {
    module: "growth" as const,
    resourceType,
    resourceId: entityId,
    ownerUserId: owner.uid,
  };

  const selection = {
    relationshipId: connection.relationshipId,
    resource,
    mode,
    capabilities:
      mode === "collaborative"
        ? ["configuration.edit"]
        : [],
  };

  const grant = await createOwnedSharingGrant(
    owner.uid,
    selection,
    dependencies.resources,
  );

  const retrieve = () => getSharedResource(
    recipient.uid,
    { grantId: grant.id },
    dependencies.resources,
  );

  return {
    owner,
    recipient,
    connection,
    database,
    dependencies,
    entityId,
    title,
    resource,
    selection,
    grant,
    retrieve,
  };
}

describe("production Growth sharing", () => {
  describe.each(productionGrowthResourceTypes)(
    "%s sharing",
    (resourceType) => {
      it("shares a canonically persisted Growth resource", async () => {
        const fixture =
          await createProductionGrowthFixture(resourceType);

        const result = await fixture.retrieve();

        expect(result.resource).toEqual(fixture.resource);

        expect(result.summary.title).toBe(fixture.title);

        expect(result.permissions.canView).toBe(true);
        expect(result.permissions.canCollaborate).toBe(false);

        expect(result.content).toBeDefined();
      }, 30_000);

      it("conceals the shared resource from unrelated accounts", async () => {
        const fixture =
          await createProductionGrowthFixture(resourceType);

        const outsider = await createAccount();

        await expect(
          getSharedResource(
            outsider.uid,
            { grantId: fixture.grant.id },
            fixture.dependencies.resources,
          ),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
      }, 30_000);
    },
  );
});


describe("production Growth discovery and permissions", () => {
  describe.each(productionGrowthResourceTypes)(
    "%s discovery and permissions",
    (resourceType) => {
      it("discovers the canonical resource for its owner", async () => {
        const fixture =
          await createProductionGrowthFixture(resourceType);

        const page =
          await fixture.dependencies.resources.discoverOwnedResources(
            "growth",
            resourceType,
            {
              ownerUserId: fixture.owner.uid,
              limit: 10,
            },
          );

        expect(page.items).toHaveLength(1);

        expect(page.items[0]).toMatchObject({
          title: fixture.title,
          archived: false,
        });

        expect(page.nextCursor).toBeNull();
      }, 30_000);

      it("does not discover another user's shared resource as recipient-owned", async () => {
        const fixture =
          await createProductionGrowthFixture(resourceType);

        const page =
          await fixture.dependencies.resources.discoverOwnedResources(
            "growth",
            resourceType,
            {
              ownerUserId: fixture.recipient.uid,
              limit: 10,
            },
          );

        expect(page.items).toEqual([]);
        expect(page.nextCursor).toBeNull();

        const shared = await fixture.retrieve();

        expect(shared.resource).toEqual(fixture.resource);
      }, 30_000);

      it("does not expose associated Growth content to the recipient", async () => {
        const fixture =
          await createProductionGrowthFixture(
            resourceType,
            "associated",
          );

        expect(fixture.grant.mode).toBe("associated");
        expect(fixture.grant.capabilities).toEqual([]);

        await expect(
          fixture.retrieve(),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });

        const { listSharedResources } = await import(
          "../access/sharedResourceListing"
        );

        const page = await listSharedResources(
          fixture.recipient.uid,
          {
            module: "growth",
            resourceType,
            limit: 10,
          },
          fixture.dependencies.resources,
        );

        expect(page.items).toEqual([]);
      }, 30_000);

      it("lists the shared Growth resource for its authorized recipient", async () => {
        const fixture =
          await createProductionGrowthFixture(resourceType);

        const { listSharedResources } = await import(
          "../access/sharedResourceListing"
        );

        const page = await listSharedResources(
          fixture.recipient.uid,
          {
            module: "growth",
            resourceType,
            limit: 10,
          },
          fixture.dependencies.resources,
        );

        expect(page.items).toHaveLength(1);

        expect(page.items[0]).toMatchObject({
          resource: fixture.resource,
          summary: {
            title: fixture.title,
          },
          permissions: {
            canView: true,
            canCollaborate: false,
          },
        });

        expect(page.nextCursor).toBeNull();

        const outsider = await createAccount();

        const outsiderPage = await listSharedResources(
          outsider.uid,
          {
            module: "growth",
            resourceType,
            limit: 10,
          },
          fixture.dependencies.resources,
        );

        expect(outsiderPage.items).toEqual([]);
      }, 30_000);

      it("rejects unsupported collaborative Growth capabilities at grant creation", async () => {
        const fixture =
          await createProductionGrowthFixture(
            resourceType,
            "associated",
          );

        await expect(
          createOwnedSharingGrant(
            fixture.owner.uid,
            {
              ...fixture.selection,
              mode: "collaborative",
              capabilities: ["lifecycle.edit"],
            },
            fixture.dependencies.resources,
          ),
        ).rejects.toMatchObject({
          code: "PERMISSION_DENIED",
        });

        await expect(
          fixture.retrieve(),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });

        const { listSharedResources } = await import(
          "../access/sharedResourceListing"
        );

        const page = await listSharedResources(
          fixture.recipient.uid,
          {
            module: "growth",
            resourceType,
            limit: 10,
          },
          fixture.dependencies.resources,
        );

        expect(page.items).toEqual([]);
      }, 30_000);

      it("rejects unsupported collaborative capabilities without changing the shared grant", async () => {
        const fixture =
          await createProductionGrowthFixture(resourceType);

        const { updateOwnedSharingGrant } = await import(
          "../sharing/sharingGrantMutations"
        );

        const { relationshipSharingGrantAdminRef } = await import(
          "@/lib/firebase/relationshipAdminReferences"
        );

        const reference =
          relationshipSharingGrantAdminRef(fixture.grant.id);

        const before = (await reference.get()).data();

        expect(before).toBeDefined();

        await expect(
          updateOwnedSharingGrant(
            fixture.owner.uid,
            {
              grantId: fixture.grant.id,
              expectedRevision: fixture.grant.revision,
              mode: "collaborative",
              capabilities: ["lifecycle.edit"],
            },
            fixture.dependencies.resources,
          ),
        ).rejects.toMatchObject({
          code: "PERMISSION_DENIED",
        });

        expect((await reference.get()).data()).toEqual(before);

        const result = await fixture.retrieve();

        expect(result.permissions.canView).toBe(true);
        expect(result.permissions.canCollaborate).toBe(false);
      }, 30_000);

      it("prevents recipients from modifying owner-controlled Growth grants", async () => {
        const fixture =
          await createProductionGrowthFixture(resourceType);

        const { updateOwnedSharingGrant } = await import(
          "../sharing/sharingGrantMutations"
        );

        const { relationshipSharingGrantAdminRef } = await import(
          "@/lib/firebase/relationshipAdminReferences"
        );

        const reference =
          relationshipSharingGrantAdminRef(fixture.grant.id);

        const before = (await reference.get()).data();

        expect(before).toBeDefined();

        await expect(
          updateOwnedSharingGrant(
            fixture.recipient.uid,
            {
              grantId: fixture.grant.id,
              expectedRevision: fixture.grant.revision,
              mode: "shared",
              capabilities: [],
            },
            fixture.dependencies.resources,
          ),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });

        expect((await reference.get()).data()).toEqual(before);

        const result = await fixture.retrieve();

        expect(result.permissions.canView).toBe(true);
        expect(result.permissions.canCollaborate).toBe(false);
      }, 30_000);
    },
  );
});


/* =========================================================
   Production Growth projection integrity
========================================================= */

const productionGrowthCollections = {
  skill: COLLECTIONS.GROWTH_SKILLS,
  "learning-item": COLLECTIONS.GROWTH_LEARNING_ITEMS,
  interest: COLLECTIONS.GROWTH_INTERESTS,
  "development-area": COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
  "career-direction": COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
  "career-role": COLLECTIONS.GROWTH_CAREER_ROLES,
  path: COLLECTIONS.GROWTH_PATHS,
} as const;

async function readProductionGrowthCanonical(
  fixture: Awaited<ReturnType<typeof createProductionGrowthFixture>>,
) {
  const { growthAdminDocument } = await import(
    "@/lib/firebase/growthAdminReferences"
  );

  const reference = growthAdminDocument(
    fixture.database,
    fixture.owner.uid,
    productionGrowthCollections[fixture.resource.resourceType],
    fixture.entityId,
  );

  const snapshot = await reference.get();
  const canonical = snapshot.data();

  expect(snapshot.exists).toBe(true);

  if (!canonical) {
    throw new Error("Expected a canonical Growth document.");
  }

  return { reference, canonical };
}

function expectedProductionGrowthProjection(
  resourceType: ProductionGrowthResourceType,
  canonical: FirebaseFirestore.DocumentData,
): Record<string, unknown> {
  const presentation = {
    title: canonical.title,
    description: canonical.description ?? null,
    version: canonical.version,
  };

  switch (resourceType) {
    case "skill":
      return {
        ...presentation,
        currentProficiency: canonical.currentProficiency,
        targetProficiency: canonical.targetProficiency ?? null,
      };

    case "interest":
    case "development-area":
    case "career-role":
      return presentation;

    case "career-direction":
      return {
        ...presentation,
        status: canonical.status,
        targetDate: canonical.targetDate ?? null,
      };

    case "learning-item":
      return {
        ...presentation,
        type: canonical.type,
        status: canonical.status,
        targetCompletionDate:
          canonical.targetCompletionDate ?? null,
        startedAt: canonical.startedAt ?? null,
        completedAt: canonical.completedAt ?? null,
        progress: {
          progressMode: canonical.progressMode,
          progressBasisPoints: canonical.progressBasisPoints,
          totalUnits: canonical.totalUnits,
          completedUnits: canonical.completedUnits,
        },
        units: {
          items: [],
          hasMore: false,
          limit: 100,
        },
      };

    case "path":
      return {
        ...presentation,
        status: canonical.status,
        targetCompletionDate:
          canonical.targetCompletionDate ?? null,
        startedAt: canonical.startedAt ?? null,
        completedAt: canonical.completedAt ?? null,
        progress: {
          totalSteps: canonical.totalSteps,
          completedSteps: canonical.completedSteps,
          progressBasisPoints: canonical.progressBasisPoints,
        },
        steps: {
          items: [],
          hasMore: false,
          limit: 100,
        },
      };
  }
}

describe("production Growth projection integrity", () => {
  describe.each(productionGrowthResourceTypes)(
    "%s projection",
    (resourceType) => {
      it("returns exactly the permitted canonical content", async () => {
        const fixture =
          await createProductionGrowthFixture(resourceType);

        const { canonical } =
          await readProductionGrowthCanonical(fixture);

        const result = await fixture.retrieve();

        expect(canonical.title).toBe(fixture.title);
        expect(canonical.description).toBe(
          "Public Growth description",
        );

        expect(result.content).toStrictEqual(
          expectedProductionGrowthProjection(
            resourceType,
            canonical,
          ),
        );
      }, 30_000);

      it("returns only the permitted resource summary", async () => {
        const fixture =
          await createProductionGrowthFixture(resourceType);

        const { canonical } =
          await readProductionGrowthCanonical(fixture);

        const result = await fixture.retrieve();

        expect(result.summary).toStrictEqual({
          reference: fixture.resource,
          title: canonical.title,
          description: canonical.description ?? null,
          categoryId: null,
          categoryLabel: null,
          archived: false,
          updatedAt: canonical.updatedAt,
        });
      }, 30_000);

      it("does not expose canonical ownership or persistence metadata inside content", async () => {
        const fixture =
          await createProductionGrowthFixture(resourceType);

        const { canonical } =
          await readProductionGrowthCanonical(fixture);

        expect(canonical.userId).toBe(fixture.owner.uid);
        expect(canonical.id).toBe(fixture.entityId);

        const result = await fixture.retrieve();

        expect(result.content).not.toHaveProperty("userId");
        expect(result.content).not.toHaveProperty("id");
        expect(result.content).not.toHaveProperty("createdAt");
        expect(result.content).not.toHaveProperty("updatedAt");
        expect(result.content).not.toHaveProperty("archivedAt");
        expect(result.content).not.toHaveProperty("schemaVersion");

        expect(JSON.stringify(result.content)).not.toContain(
          fixture.owner.uid,
        );

        expect(result.content).toStrictEqual(
          expectedProductionGrowthProjection(
            resourceType,
            canonical,
          ),
        );
      }, 30_000);

      it("does not modify canonical Growth state during shared retrieval", async () => {
        const fixture =
          await createProductionGrowthFixture(resourceType);

        const { reference, canonical } =
          await readProductionGrowthCanonical(fixture);

        const first = await fixture.retrieve();
        const second = await fixture.retrieve();

        expect(second.content).toStrictEqual(first.content);

        expect(
          (await reference.get()).data(),
        ).toStrictEqual(canonical);
      }, 30_000);
    },
  );
});

/* =========================================================
   Production Growth populated child privacy
========================================================= */

describe("production Growth populated child privacy", () => {
  it("protects private Learning unit writing", async () => {
    const fixture =
      await createProductionGrowthFixture("learning-item");

    const { executeGrowthLearningMutation } = await import(
      "@/features/growth/server/learning/executeMutation"
    );

    const { growthAdminDocument } = await import(
      "@/lib/firebase/growthAdminReferences"
    );

    const sentinel = `private-learning-${randomUUID()}`;

    const mutationDependencies = {
      database: fixture.database,
      createTimestamp: () => new Date().toISOString(),
    };

    const created = await executeGrowthLearningMutation(
      {
        userId: fixture.owner.uid,
        request: {
          operationId: randomUUID(),
          operationType: "learning.createUnit",
          payload: {
            learningItemId: fixture.entityId,
            title: "Public learning unit",
            order: 0,
          },
        },
      },
      mutationDependencies,
    );

    await executeGrowthLearningMutation(
      {
        userId: fixture.owner.uid,
        request: {
          operationId: randomUUID(),
          operationType: "learning.updateUnit",
          payload: {
            entityId: created.entityId,
            expectedVersion: created.version,
            changes: {
              notes: sentinel,
            },
          },
        },
      },
      mutationDependencies,
    );

    const reference = growthAdminDocument(
      fixture.database,
      fixture.owner.uid,
      COLLECTIONS.GROWTH_LEARNING_UNITS,
      created.entityId,
    );

    const canonical = (await reference.get()).data();

    expect(canonical).toBeDefined();
    expect(canonical?.notes).toBe(sentinel);

    const result = await fixture.retrieve();

    expect(result.content).toMatchObject({
      units: {
        items: [
          {
            id: created.entityId,
            title: "Public learning unit",
          },
        ],
      },
    });

    expect(JSON.stringify(result)).not.toContain(sentinel);

    expect(
      (await reference.get()).data(),
    ).toStrictEqual(canonical);
  }, 30_000);

  it("projects canonically created Learning units in order", async () => {
    const fixture =
      await createProductionGrowthFixture("learning-item");

    const { executeGrowthLearningMutation } = await import(
      "@/features/growth/server/learning/executeMutation"
    );

    const mutationDependencies = {
      database: fixture.database,
      createTimestamp: () => new Date().toISOString(),
    };

    const createUnit = (title: string, order: number) =>
      executeGrowthLearningMutation(
        {
          userId: fixture.owner.uid,
          request: {
            operationId: randomUUID(),
            operationType: "learning.createUnit",
            payload: {
              learningItemId: fixture.entityId,
              title,
              order,
            },
          },
        },
        mutationDependencies,
      );

    const last = await createUnit("Third unit", 30);
    const first = await createUnit("First unit", 10);
    const middle = await createUnit("Second unit", 20);

    const result = await fixture.retrieve();

    expect(result.content).toMatchObject({
      units: {
        items: [
          {
            id: first.entityId,
            title: "First unit",
          },
          {
            id: middle.entityId,
            title: "Second unit",
          },
          {
            id: last.entityId,
            title: "Third unit",
          },
        ],
        hasMore: false,
        limit: 100,
      },
    });
  }, 30_000);

  it("projects canonically created Development Path steps", async () => {
    const fixture =
      await createProductionGrowthFixture("path");

    const { executeGrowthPathMutation } = await import(
      "@/features/growth/server/paths/executeMutation"
    );

    const mutationDependencies = {
      database: fixture.database,
      createTimestamp: () => new Date().toISOString(),
    };

    const createStep = async (title: string) => {
      const { canonical } =
        await readProductionGrowthCanonical(fixture);

      return executeGrowthPathMutation(
        {
          userId: fixture.owner.uid,
          request: {
            operationId: randomUUID(),
            operationType: "path.createStep",
            payload: {
              pathId: fixture.entityId,
              expectedPathVersion: canonical.version,
              title,
            },
          },
        },
        mutationDependencies,
      );
    };

    const first = await createStep("First development step");
    const second = await createStep("Second development step");

    const result = await fixture.retrieve();

    expect(result.content).toMatchObject({
      steps: {
        items: [
          {
            id: first.entityId,
            title: "First development step",
          },
          {
            id: second.entityId,
            title: "Second development step",
          },
        ],
        hasMore: false,
        limit: 100,
      },
    });
  }, 30_000);
});

/* =========================================================
   Production Growth child lifecycle integrity
========================================================= */

describe("production Growth child lifecycle integrity", () => {
  it("excludes archived Learning units and restores their shared projection", async () => {
    const fixture =
      await createProductionGrowthFixture("learning-item");

    const { executeGrowthLearningMutation } = await import(
      "@/features/growth/server/learning/executeMutation"
    );

    const mutationDependencies = {
      database: fixture.database,
      createTimestamp: () => new Date().toISOString(),
    };

    const mutate = (
      operationType: string,
      payload: object,
    ) =>
      executeGrowthLearningMutation(
        {
          userId: fixture.owner.uid,
          request: {
            operationId: randomUUID(),
            operationType,
            payload,
          },
        },
        mutationDependencies,
      );

    const first = await mutate("learning.createUnit", {
      learningItemId: fixture.entityId,
      title: "First visible unit",
      order: 0,
    });

    const second = await mutate("learning.createUnit", {
      learningItemId: fixture.entityId,
      title: "Second visible unit",
      order: 1,
    });

    expect((await fixture.retrieve()).content).toMatchObject({
      units: {
        items: [
          { id: first.entityId },
          { id: second.entityId },
        ],
        hasMore: false,
        limit: 100,
      },
    });

    const archived = await mutate("learning.archiveUnit", {
      entityId: first.entityId,
      expectedVersion: first.version,
    });

    const archivedProjection = await fixture.retrieve();

    expect(archivedProjection.content).toMatchObject({
      units: {
        items: [{ id: second.entityId }],
        hasMore: false,
        limit: 100,
      },
    });

    expect(
      JSON.stringify(archivedProjection.content),
    ).not.toContain(first.entityId);

    expect(archivedProjection.content).toMatchObject({
      progress: {
        totalUnits: 1,
        completedUnits: 0,
      },
    });

    await mutate("learning.restoreUnit", {
      entityId: first.entityId,
      expectedVersion: archived.version,
    });

    expect((await fixture.retrieve()).content).toMatchObject({
      units: {
        items: [
          { id: first.entityId },
          { id: second.entityId },
        ],
        hasMore: false,
        limit: 100,
      },
      progress: {
        totalUnits: 2,
        completedUnits: 0,
      },
    });
  }, 30_000);

  it("reconciles shared Learning progress after completion, archival and restoration", async () => {
    const fixture =
      await createProductionGrowthFixture("learning-item");

    const { executeGrowthLearningMutation } = await import(
      "@/features/growth/server/learning/executeMutation"
    );

    const mutationDependencies = {
      database: fixture.database,
      createTimestamp: () => new Date().toISOString(),
    };

    const mutate = (
      operationType: string,
      payload: object,
    ) =>
      executeGrowthLearningMutation(
        {
          userId: fixture.owner.uid,
          request: {
            operationId: randomUUID(),
            operationType,
            payload,
          },
        },
        mutationDependencies,
      );

    const first = await mutate("learning.createUnit", {
      learningItemId: fixture.entityId,
      title: "First measured unit",
      order: 0,
    });

    const second = await mutate("learning.createUnit", {
      learningItemId: fixture.entityId,
      title: "Second measured unit",
      order: 1,
    });

    const { canonical } =
      await readProductionGrowthCanonical(fixture);

    await mutate("learning.setProgressMode", {
      entityId: fixture.entityId,
      expectedVersion: canonical.version,
      progressMode: "units",
    });

    const completed = await mutate("learning.updateUnit", {
      entityId: first.entityId,
      expectedVersion: first.version,
      changes: {
        status: "completed",
      },
    });

    expect((await fixture.retrieve()).content).toMatchObject({
      progress: {
        progressMode: "units",
        totalUnits: 2,
        completedUnits: 1,
        progressBasisPoints: 5000,
      },
      units: {
        items: [
          {
            id: first.entityId,
            status: "completed",
          },
          {
            id: second.entityId,
          },
        ],
      },
    });

    const archived = await mutate("learning.archiveUnit", {
      entityId: first.entityId,
      expectedVersion: completed.version,
    });

    expect((await fixture.retrieve()).content).toMatchObject({
      progress: {
        progressMode: "units",
        totalUnits: 1,
        completedUnits: 0,
        progressBasisPoints: 0,
      },
      units: {
        items: [{ id: second.entityId }],
      },
    });

    await mutate("learning.restoreUnit", {
      entityId: first.entityId,
      expectedVersion: archived.version,
    });

    expect((await fixture.retrieve()).content).toMatchObject({
      progress: {
        progressMode: "units",
        totalUnits: 2,
        completedUnits: 1,
        progressBasisPoints: 5000,
      },
      units: {
        items: [
          {
            id: first.entityId,
            status: "completed",
          },
          {
            id: second.entityId,
          },
        ],
      },
    });
  }, 30_000);

  it("reconciles shared Development Path progress after completion, archival and restoration", async () => {
    const fixture =
      await createProductionGrowthFixture("path");

    const { executeGrowthPathMutation } = await import(
      "@/features/growth/server/paths/executeMutation"
    );

    const { growthAdminDocument } = await import(
      "@/lib/firebase/growthAdminReferences"
    );

    const mutationDependencies = {
      database: fixture.database,
      createTimestamp: () => new Date().toISOString(),
    };

    const mutate = (
      operationType: string,
      payload: object,
    ) =>
      executeGrowthPathMutation(
        {
          userId: fixture.owner.uid,
          request: {
            operationId: randomUUID(),
            operationType,
            payload,
          },
        },
        mutationDependencies,
      );

    const createStep = async (title: string) => {
      const { canonical } =
        await readProductionGrowthCanonical(fixture);

      return mutate("path.createStep", {
        pathId: fixture.entityId,
        expectedPathVersion: canonical.version,
        title,
      });
    };

    const mutateStep = async (
      entityId: string,
      operationType: string,
      payload: object = {},
    ) => {
      const { canonical } =
        await readProductionGrowthCanonical(fixture);

      const reference = growthAdminDocument(
        fixture.database,
        fixture.owner.uid,
        COLLECTIONS.GROWTH_PATH_STEPS,
        entityId,
      );

      const child = (await reference.get()).data();

      if (!child) {
        throw new Error("Expected a canonical Path step.");
      }

      return mutate(operationType, {
        entityId,
        expectedVersion: child.version,
        pathId: fixture.entityId,
        expectedPathVersion: canonical.version,
        ...payload,
      });
    };

    const first = await createStep("First measured step");
    const second = await createStep("Second measured step");

    const { canonical } =
      await readProductionGrowthCanonical(fixture);

    await mutate("path.setStatus", {
      entityId: fixture.entityId,
      expectedVersion: canonical.version,
      status: "active",
    });

    await mutateStep(
      first.entityId,
      "path.setStepStatus",
      { status: "completed" },
    );

    expect((await fixture.retrieve()).content).toMatchObject({
      progress: {
        totalSteps: 2,
        completedSteps: 1,
        progressBasisPoints: 5000,
      },
      steps: {
        items: [
          {
            id: first.entityId,
            status: "completed",
          },
          {
            id: second.entityId,
          },
        ],
      },
    });

    await mutateStep(
      first.entityId,
      "path.archiveStep",
    );

    const archivedProjection = await fixture.retrieve();

    expect(archivedProjection.content).toMatchObject({
      progress: {
        totalSteps: 1,
        completedSteps: 0,
        progressBasisPoints: 0,
      },
      steps: {
        items: [{ id: second.entityId }],
      },
    });

    expect(
      JSON.stringify(archivedProjection.content),
    ).not.toContain(first.entityId);

    await mutateStep(
      first.entityId,
      "path.restoreStep",
    );

    expect((await fixture.retrieve()).content).toMatchObject({
      progress: {
        totalSteps: 2,
        completedSteps: 1,
        progressBasisPoints: 5000,
      },
      steps: {
        items: [
          {
            id: first.entityId,
            status: "completed",
          },
          {
            id: second.entityId,
          },
        ],
      },
    });
  }, 30_000);
});

/* =========================================================
   Production Growth populated private data
========================================================= */

type ProductionGrowthPrivacyFixture = Awaited<
  ReturnType<typeof createProductionGrowthFixture>
>;

async function mutateProductionGrowthPrivateData(
  fixture: ProductionGrowthPrivacyFixture,
  operationType: string,
  payload: object,
) {
  const input = {
    userId: fixture.owner.uid,
    request: {
      operationId: randomUUID(),
      operationType,
      payload,
    },
  };

  const dependencies = {
    database: fixture.database,
    createTimestamp: () => new Date().toISOString(),
  };

  if (operationType.startsWith("skill.")) {
    const { executeGrowthSkillMutation } = await import(
      "@/features/growth/server/skills/executeMutation"
    );

    return executeGrowthSkillMutation(input, dependencies);
  }

  if (operationType.startsWith("learning.")) {
    const { executeGrowthLearningMutation } = await import(
      "@/features/growth/server/learning/executeMutation"
    );

    return executeGrowthLearningMutation(input, dependencies);
  }

  if (operationType.startsWith("personal.")) {
    const { executeGrowthPersonalMutation } = await import(
      "@/features/growth/server/personal/executeMutation"
    );

    return executeGrowthPersonalMutation(input, dependencies);
  }

  if (operationType.startsWith("career.")) {
    const { executeGrowthCareerMutation } = await import(
      "@/features/growth/server/career/executeMutation"
    );

    return executeGrowthCareerMutation(input, dependencies);
  }

  if (operationType.startsWith("path.")) {
    const { executeGrowthPathMutation } = await import(
      "@/features/growth/server/paths/executeMutation"
    );

    return executeGrowthPathMutation(input, dependencies);
  }

  throw new Error(
    `Unsupported privacy fixture operation: ${operationType}`,
  );
}

async function createProductionGrowthPrivateSkill(
  fixture: ProductionGrowthPrivacyFixture,
) {
  return mutateProductionGrowthPrivateData(
    fixture,
    "skill.createSkill",
    {
      title: `Private associated skill ${randomUUID()}`,
    },
  );
}

async function assertProductionGrowthPrivateChanges(
  fixture: ProductionGrowthPrivacyFixture,
  operationType: string,
  changes: Record<string, unknown>,
  privateValues: readonly string[],
) {
  const before =
    await readProductionGrowthCanonical(fixture);

  await mutateProductionGrowthPrivateData(
    fixture,
    operationType,
    {
      entityId: fixture.entityId,
      expectedVersion: before.canonical.version,
      changes,
    },
  );

  const { reference, canonical } =
    await readProductionGrowthCanonical(fixture);

  // Prove that the private fields were actually persisted.
  expect(canonical).toMatchObject(changes);

  const result = await fixture.retrieve();

  // Verify the entire permitted projection, not only the
  // absence of individual private values.
  expect(result.content).toStrictEqual(
    expectedProductionGrowthProjection(
      fixture.resource.resourceType,
      canonical,
    ),
  );

  for (const field of Object.keys(changes)) {
    expect(result.content).not.toHaveProperty(field);
  }

  for (const value of privateValues) {
    expect(JSON.stringify(result)).not.toContain(value);
  }

  expect(result.summary.title).toBe(fixture.title);

  expect(
    (await reference.get()).data(),
  ).toStrictEqual(canonical);
}

describe("production Growth populated private data", () => {
  it("protects Skill dependency associations and favorite state", async () => {
    const fixture =
      await createProductionGrowthFixture("skill");

    const dependency =
      await createProductionGrowthPrivateSkill(fixture);

    await assertProductionGrowthPrivateChanges(
      fixture,
      "skill.updateSkill",
      {
        dependencyIds: [dependency.entityId],
        favorite: true,
      },
      [dependency.entityId],
    );
  }, 30_000);

  it("protects Learning item notes, provider, URL and Skill associations", async () => {
    const fixture =
      await createProductionGrowthFixture("learning-item");

    const skill =
      await createProductionGrowthPrivateSkill(fixture);

    const sentinel = `private-${randomUUID()}`;

    const notes = `${sentinel}-notes`;
    const provider = `${sentinel}-provider`;
    const url = `https://example.com/${sentinel}`;

    await assertProductionGrowthPrivateChanges(
      fixture,
      "learning.updateItem",
      {
        notes,
        provider,
        url,
        skillIds: [skill.entityId],
        favorite: true,
      },
      [
        notes,
        provider,
        url,
        skill.entityId,
      ],
    );
  }, 30_000);

  it("protects Interest notes and motivation", async () => {
    const fixture =
      await createProductionGrowthFixture("interest");

    const sentinel = `private-${randomUUID()}`;

    const notes = `${sentinel}-notes`;
    const motivation = `${sentinel}-motivation`;

    await assertProductionGrowthPrivateChanges(
      fixture,
      "personal.updateInterest",
      {
        notes,
        motivation,
        favorite: true,
      },
      [notes, motivation],
    );
  }, 30_000);

  it("protects Development Area private writing", async () => {
    const fixture =
      await createProductionGrowthFixture("development-area");

    const sentinel = `private-${randomUUID()}`;

    const notes = `${sentinel}-notes`;
    const motivation = `${sentinel}-motivation`;
    const desiredOutcome = `${sentinel}-outcome`;

    await assertProductionGrowthPrivateChanges(
      fixture,
      "personal.updateDevelopmentArea",
      {
        notes,
        motivation,
        desiredOutcome,
        favorite: true,
      },
      [notes, motivation, desiredOutcome],
    );
  }, 30_000);

  it("protects Career Direction private writing and associations", async () => {
    const fixture =
      await createProductionGrowthFixture("career-direction");

    const skill =
      await createProductionGrowthPrivateSkill(fixture);

    const developmentPath =
      await mutateProductionGrowthPrivateData(
        fixture,
        "path.createPath",
        {
          title: `Private career path ${randomUUID()}`,
        },
      );

    const sentinel = `private-${randomUUID()}`;

    const notes = `${sentinel}-notes`;
    const motivation = `${sentinel}-motivation`;
    const desiredOutcome = `${sentinel}-outcome`;

    await assertProductionGrowthPrivateChanges(
      fixture,
      "career.updateDirection",
      {
        notes,
        motivation,
        desiredOutcome,
        skillIds: [skill.entityId],
        pathIds: [developmentPath.entityId],
        favorite: true,
      },
      [
        notes,
        motivation,
        desiredOutcome,
        skill.entityId,
        developmentPath.entityId,
      ],
    );
  }, 30_000);

  it("protects Career Role private writing and associations", async () => {
    const fixture =
      await createProductionGrowthFixture("career-role");

    const direction =
      await mutateProductionGrowthPrivateData(
        fixture,
        "career.createDirection",
        {
          title: `Private career direction ${randomUUID()}`,
        },
      );

    const sentinel = `private-${randomUUID()}`;

    const notes = `${sentinel}-notes`;
    const responsibilities = `${sentinel}-responsibilities`;
    const qualifications = `${sentinel}-qualifications`;

    await assertProductionGrowthPrivateChanges(
      fixture,
      "career.updateRole",
      {
        notes,
        responsibilities,
        qualifications,
        directionIds: [direction.entityId],
        favorite: true,
      },
      [
        notes,
        responsibilities,
        qualifications,
        direction.entityId,
      ],
    );
  }, 30_000);

  it("protects Development Path notes and Skill associations", async () => {
    const fixture =
      await createProductionGrowthFixture("path");

    const skill =
      await createProductionGrowthPrivateSkill(fixture);

    const notes = `private-path-${randomUUID()}`;

    await assertProductionGrowthPrivateChanges(
      fixture,
      "path.updatePath",
      {
        notes,
        skillIds: [skill.entityId],
        favorite: true,
      },
      [notes, skill.entityId],
    );
  }, 30_000);

  it("protects Development Path step notes and associations", async () => {
    const fixture =
      await createProductionGrowthFixture("path");

    const { growthAdminDocument } = await import(
      "@/lib/firebase/growthAdminReferences"
    );

    const skill =
      await createProductionGrowthPrivateSkill(fixture);

    const learning =
      await mutateProductionGrowthPrivateData(
        fixture,
        "learning.createItem",
        {
          title: `Private associated learning ${randomUUID()}`,
          type: "course",
        },
      );

    const notes = `private-step-${randomUUID()}`;

    const { canonical: parent } =
      await readProductionGrowthCanonical(fixture);

    const step =
      await mutateProductionGrowthPrivateData(
        fixture,
        "path.createStep",
        {
          pathId: fixture.entityId,
          expectedPathVersion: parent.version,
          title: "Public development step",
          description: "Public step description",
          notes,
          skillIds: [skill.entityId],
          learningItemIds: [learning.entityId],
        },
      );

    const reference = growthAdminDocument(
      fixture.database,
      fixture.owner.uid,
      COLLECTIONS.GROWTH_PATH_STEPS,
      step.entityId,
    );

    const canonical = (await reference.get()).data();

    if (!canonical) {
      throw new Error("Expected canonical Path step.");
    }

    expect(canonical).toMatchObject({
      notes,
      skillIds: [skill.entityId],
      learningItemIds: [learning.entityId],
    });

    const result = await fixture.retrieve();

    expect(result.content).toMatchObject({
      steps: {
        items: [
          {
            id: step.entityId,
            title: "Public development step",
            description: "Public step description",
            status: canonical.status,
            order: canonical.order,
            version: canonical.version,
          },
        ],
        hasMore: false,
        limit: 100,
      },
    });

    const projectedStep = {
      id: canonical.id,
      title: canonical.title,
      description: canonical.description ?? null,
      status: canonical.status,
      order: canonical.order,
      version: canonical.version,
      completedAt: canonical.completedAt ?? null,
      targetCompletionDate:
        canonical.targetCompletionDate ?? null,
    };

    const { canonical: updatedParent } =
      await readProductionGrowthCanonical(fixture);

    expect(result.content).toStrictEqual({
      ...expectedProductionGrowthProjection(
        "path",
        updatedParent,
      ),
      steps: {
        items: [projectedStep],
        hasMore: false,
        limit: 100,
      },
    });

    for (const value of [
      notes,
      skill.entityId,
      learning.entityId,
    ]) {
      expect(JSON.stringify(result)).not.toContain(value);
    }

    expect(
      (await reference.get()).data(),
    ).toStrictEqual(canonical);
  }, 30_000);
});

describe("production Growth specialized record privacy", () => {
  it("shares current proficiency without exposing private assessment records", async () => {
    const fixture = await createProductionGrowthFixture("skill");

    const { executeGrowthSkillMutation } = await import(
      "@/features/growth/server/skills/executeMutation"
    );

    const { growthAdminDocument } = await import(
      "@/lib/firebase/growthAdminReferences"
    );

    const timestamp = new Date().toISOString();
    const notes = `private-assessment-notes-${randomUUID()}`;
    const evidence = `private-assessment-evidence-${randomUUID()}`;

    const assessment = await executeGrowthSkillMutation(
      {
        userId: fixture.owner.uid,
        request: {
          operationId: randomUUID(),
          operationType: "skill.recordAssessment",
          payload: {
            skillId: fixture.entityId,
            proficiency: 3,
            assessedAt: timestamp,
            notes,
            evidence,
          },
        },
      },
      {
        database: fixture.database,
        createTimestamp: () => timestamp,
      },
    );

    const assessmentReference = growthAdminDocument(
      fixture.database,
      fixture.owner.uid,
      COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
      assessment.entityId,
    );

    const before = (await assessmentReference.get()).data();

    expect(before).toMatchObject({
      skillId: fixture.entityId,
      proficiency: 3,
      notes,
      evidence,
    });

    const canonical = await readProductionGrowthCanonical(fixture);

    expect(canonical.canonical).toMatchObject({
      currentProficiency: 3,
      currentAssessmentId: assessment.entityId,
    });

    const shared = await fixture.retrieve();

    expect(shared.content).toEqual(
      expectedProductionGrowthProjection(
        "skill",
        canonical.canonical,
      ),
    );

    expect(shared.content).toMatchObject({
      currentProficiency: 3,
    });

    const serialized = JSON.stringify(shared);

    expect(serialized).not.toContain(notes);
    expect(serialized).not.toContain(evidence);
    expect(serialized).not.toContain(assessment.entityId);

    expect(shared.content).not.toHaveProperty("currentAssessmentId");
    expect(shared.content).not.toHaveProperty("assessments");
    expect(shared.content).not.toHaveProperty("notes");
    expect(shared.content).not.toHaveProperty("evidence");

    expect((await assessmentReference.get()).data()).toEqual(before);

    expect(
      (await readProductionGrowthCanonical(fixture)).canonical,
    ).toEqual(canonical.canonical);
  });
});

describe("production Growth specialized association privacy", () => {
  it("protects private Career Role skill requirements", async () => {
    const fixture =
      await createProductionGrowthFixture("career-role");

    const skill =
      await createProductionGrowthPrivateSkill(fixture);

    const notes =
      `private-skill-requirement-${randomUUID()}`;

    await assertProductionGrowthPrivateChanges(
      fixture,
      "career.updateRole",
      {
        skillRequirements: [
          {
            skillId: skill.entityId,
            requiredProficiency: 4,
            notes,
          },
        ],
      },
      [
        skill.entityId,
        notes,
      ],
    );
  }, 30_000);
});

describe("production Growth career history privacy", () => {
  it("does not expose private history associated with a shared Career Direction", async () => {
    const fixture =
      await createProductionGrowthFixture("career-direction");

    const { growthAdminDocument } = await import(
      "@/lib/firebase/growthAdminReferences"
    );

    const sentinel = `private-career-history-${randomUUID()}`;

    const privateFields = {
      title: `${sentinel}-title`,
      organizationName: `${sentinel}-organization`,
      responsibilities: `${sentinel}-responsibilities`,
      accomplishments: `${sentinel}-accomplishments`,
      notes: `${sentinel}-notes`,
    };

    const history =
      await mutateProductionGrowthPrivateData(
        fixture,
        "career.createHistory",
        {
          ...privateFields,
          experienceType: "employment",
          directionIds: [fixture.entityId],
        },
      );

    const reference = growthAdminDocument(
      fixture.database,
      fixture.owner.uid,
      COLLECTIONS.GROWTH_CAREER_HISTORY,
      history.entityId,
    );

    const before = (await reference.get()).data();

    expect(before).toMatchObject({
      ...privateFields,
      experienceType: "employment",
      directionIds: [fixture.entityId],
    });

    const canonical =
      await readProductionGrowthCanonical(fixture);

    const shared = await fixture.retrieve();

    expect(shared.content).toStrictEqual(
      expectedProductionGrowthProjection(
        "career-direction",
        canonical.canonical,
      ),
    );

    expect(shared.summary.title).toBe(fixture.title);

    const serialized = JSON.stringify(shared);

    for (const value of Object.values(privateFields)) {
      expect(serialized).not.toContain(value);
    }

    expect(serialized).not.toContain(history.entityId);

    expect(shared.content).not.toHaveProperty("history");
    expect(shared.content).not.toHaveProperty("experience");
    expect(shared.content).not.toHaveProperty("historyIds");

    expect(
      (await reference.get()).data(),
    ).toStrictEqual(before);

    expect(
      (await readProductionGrowthCanonical(fixture)).canonical,
    ).toStrictEqual(canonical.canonical);
  }, 30_000);
});

describe("production Growth organization privacy", () => {
  it("protects private organizational references and tag associations", async () => {
    const fixture =
      await createProductionGrowthFixture("skill");

    const { executeGrowthOrganizationMutation } = await import(
      "@/features/growth/server/organization/executeMutation"
    );

    const sentinel = `private-organization-${randomUUID()}`;

    const domainName = `${sentinel}-domain`;
    const tagName = `private-${randomUUID().slice(0, 8)}`;

    const dependencies = {
      database: fixture.database,
      createTimestamp: () => new Date().toISOString(),
      generateEntityId: () => randomUUID(),
    };

    const domain = await executeGrowthOrganizationMutation(
      {
        userId: fixture.owner.uid,
        request: {
          operationId: randomUUID(),
          operationType: "organization.createDomain",
          payload: {
            name: domainName,
            order: 0,
          },
        },
      },
      dependencies,
    );

    const tag = await executeGrowthOrganizationMutation(
      {
        userId: fixture.owner.uid,
        request: {
          operationId: randomUUID(),
          operationType: "organization.createTag",
          payload: {
            name: tagName,
          },
        },
      },
      dependencies,
    );

    await assertProductionGrowthPrivateChanges(
      fixture,
      "skill.updateSkill",
      {
        organization: {
          kind: "domain",
          id: domain.entityId,
        },
        tagIds: [tag.entityId],
      },
      [
        domain.entityId,
        domainName,
        tag.entityId,
        tagName,
      ],
    );

    const shared = await fixture.retrieve();

    expect(shared.summary).toMatchObject({
      categoryId: null,
      categoryLabel: null,
    });

    expect(shared.content).not.toHaveProperty("organization");
    expect(shared.content).not.toHaveProperty("tagIds");
    expect(shared.content).not.toHaveProperty("tags");
  }, 30_000);
});

describe("production Growth path dependency privacy", () => {
  it("shares visible Path steps without exposing their private dependency configuration", async () => {
    const fixture =
      await createProductionGrowthFixture("path");

    const { growthAdminDocument } = await import(
      "@/lib/firebase/growthAdminReferences"
    );

    const firstParent =
      await readProductionGrowthCanonical(fixture);

    const first =
      await mutateProductionGrowthPrivateData(
        fixture,
        "path.createStep",
        {
          pathId: fixture.entityId,
          expectedPathVersion: firstParent.canonical.version,
          title: "Public prerequisite step",
        },
      );

    const secondParent =
      await readProductionGrowthCanonical(fixture);

    const second =
      await mutateProductionGrowthPrivateData(
        fixture,
        "path.createStep",
        {
          pathId: fixture.entityId,
          expectedPathVersion: secondParent.canonical.version,
          title: "Public dependent step",
          dependencyIds: [first.entityId],
        },
      );

    const firstReference = growthAdminDocument(
      fixture.database,
      fixture.owner.uid,
      COLLECTIONS.GROWTH_PATH_STEPS,
      first.entityId,
    );

    const secondReference = growthAdminDocument(
      fixture.database,
      fixture.owner.uid,
      COLLECTIONS.GROWTH_PATH_STEPS,
      second.entityId,
    );

    const firstBefore =
      (await firstReference.get()).data();

    const secondBefore =
      (await secondReference.get()).data();

    expect(secondBefore).toMatchObject({
      dependencyIds: [first.entityId],
    });

    const parentBefore =
      await readProductionGrowthCanonical(fixture);

    const shared = await fixture.retrieve();

    expect(shared.content).toMatchObject({
      steps: {
        items: [
          {
            id: first.entityId,
            title: "Public prerequisite step",
          },
          {
            id: second.entityId,
            title: "Public dependent step",
          },
        ],
        hasMore: false,
        limit: 100,
      },
    });

    const serialized = JSON.stringify(shared);

    expect(serialized).not.toContain('"dependencyIds"');
    expect(serialized).not.toContain('"dependencies"');

    expect(
      (await firstReference.get()).data(),
    ).toStrictEqual(firstBefore);

    expect(
      (await secondReference.get()).data(),
    ).toStrictEqual(secondBefore);

    expect(
      (await readProductionGrowthCanonical(fixture)).canonical,
    ).toStrictEqual(parentBefore.canonical);
  }, 30_000);
});

describe("production Growth practice session privacy", () => {
  it("protects Practice sessions associated with shared Development Path steps", async () => {
    const fixture =
      await createProductionGrowthFixture("path");

    const { executeGrowthPracticeMutation } = await import(
      "@/features/growth/server/practice/executeMutation"
    );

    const { growthAdminDocument } = await import(
      "@/lib/firebase/growthAdminReferences"
    );

    const sentinel = `private-practice-${randomUUID()}`;

    const title = `${sentinel}-title`;
    const notes = `${sentinel}-notes`;
    const reflection = `${sentinel}-reflection`;

    const timestamp = new Date().toISOString();

    const endedAt = new Date(
      Date.now() - 60_000,
    ).toISOString();

    const startedAt = new Date(
      Date.parse(endedAt) - 1_800_000,
    ).toISOString();

    const session = await executeGrowthPracticeMutation(
      {
        userId: fixture.owner.uid,
        request: {
          operationId: randomUUID(),
          operationType: "practice.recordSession",
          payload: {
            title,
            notes,
            reflection,
            startedAt,
            endedAt,
            durationMs: 1_800_000,
          },
        },
      },
      {
        database: fixture.database,
        createTimestamp: () => timestamp,
      },
    );

    const sessionReference = growthAdminDocument(
      fixture.database,
      fixture.owner.uid,
      COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
      session.entityId,
    );

    const sessionBefore =
      (await sessionReference.get()).data();

    expect(sessionBefore).toMatchObject({
      title,
      notes,
      reflection,
      startedAt,
      endedAt,
      durationMs: 1_800_000,
    });

    const parent =
      await readProductionGrowthCanonical(fixture);

    const step =
      await mutateProductionGrowthPrivateData(
        fixture,
        "path.createStep",
        {
          pathId: fixture.entityId,
          expectedPathVersion: parent.canonical.version,
          title: "Public practice milestone",
          practiceSessionIds: [session.entityId],
        },
      );

    const stepReference = growthAdminDocument(
      fixture.database,
      fixture.owner.uid,
      COLLECTIONS.GROWTH_PATH_STEPS,
      step.entityId,
    );

    const stepBefore =
      (await stepReference.get()).data();

    expect(stepBefore).toMatchObject({
      practiceSessionIds: [session.entityId],
    });

    const parentBefore =
      await readProductionGrowthCanonical(fixture);

    const shared = await fixture.retrieve();

    expect(shared.content).toMatchObject({
      steps: {
        items: [
          {
            id: step.entityId,
            title: "Public practice milestone",
          },
        ],
        hasMore: false,
        limit: 100,
      },
    });

    const serialized = JSON.stringify(shared);

    for (const value of [
      session.entityId,
      title,
      notes,
      reflection,
      startedAt,
      endedAt,
    ]) {
      expect(serialized).not.toContain(value);
    }

    for (const field of [
      "practiceSessionIds",
      "practiceSessions",
      "reflection",
      "durationMs",
    ]) {
      expect(serialized).not.toContain(`"${field}"`);
    }

    expect(
      (await sessionReference.get()).data(),
    ).toStrictEqual(sessionBefore);

    expect(
      (await stepReference.get()).data(),
    ).toStrictEqual(stepBefore);

    expect(
      (await readProductionGrowthCanonical(fixture)).canonical,
    ).toStrictEqual(parentBefore.canonical);
  }, 30_000);
});

describe("production Growth assessment correction privacy", () => {
  it("shares corrected proficiency without exposing assessment revision history", async () => {
    const fixture =
      await createProductionGrowthFixture("skill");

    const {
      growthAdminDocument,
      growthAdminCollection,
    } = await import(
      "@/lib/firebase/growthAdminReferences"
    );

    const sentinel = `private-assessment-revision-${randomUUID()}`;

    const originalNotes = `${sentinel}-original-notes`;
    const originalEvidence = `${sentinel}-original-evidence`;
    const correctedNotes = `${sentinel}-corrected-notes`;
    const correctedEvidence = `${sentinel}-corrected-evidence`;
    const reason = `${sentinel}-correction-reason`;

    const assessment =
      await mutateProductionGrowthPrivateData(
        fixture,
        "skill.recordAssessment",
        {
          skillId: fixture.entityId,
          proficiency: 2,
          assessedAt: new Date().toISOString(),
          notes: originalNotes,
          evidence: originalEvidence,
        },
      );

    const originalShared = await fixture.retrieve();

    expect(originalShared.content).toMatchObject({
      currentProficiency: 2,
    });

    expect(JSON.stringify(originalShared))
      .not.toContain(sentinel);

    await mutateProductionGrowthPrivateData(
      fixture,
      "skill.correctAssessment",
      {
        entityId: assessment.entityId,
        expectedVersion: assessment.version,
        changes: {
          proficiency: 4,
          notes: correctedNotes,
          evidence: correctedEvidence,
        },
        reason,
      },
    );

    const assessmentReference = growthAdminDocument(
      fixture.database,
      fixture.owner.uid,
      COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
      assessment.entityId,
    );

    const assessmentBefore =
      (await assessmentReference.get()).data();

    expect(assessmentBefore).toMatchObject({
      proficiency: 4,
      notes: correctedNotes,
      evidence: correctedEvidence,
    });

    const revisionCollection = growthAdminCollection(
      fixture.database,
      fixture.owner.uid,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    );

    const revisionSnapshot =
      await revisionCollection.get();

    const revisionsBefore = revisionSnapshot.docs
      .map((document) => ({
        id: document.id,
        data: document.data(),
      }))
      .sort((left, right) =>
        left.id.localeCompare(right.id),
      );

    expect(revisionsBefore).toHaveLength(2);

    const serializedRevisions =
      JSON.stringify(revisionsBefore);

    for (const value of [
      originalNotes,
      originalEvidence,
      correctedNotes,
      correctedEvidence,
      reason,
    ]) {
      expect(serializedRevisions).toContain(value);
    }

    const canonical =
      await readProductionGrowthCanonical(fixture);

    expect(canonical.canonical).toMatchObject({
      currentProficiency: 4,
      currentAssessmentId: assessment.entityId,
    });

    const shared = await fixture.retrieve();

    expect(shared.content).toStrictEqual(
      expectedProductionGrowthProjection(
        "skill",
        canonical.canonical,
      ),
    );

    expect(shared.content).toMatchObject({
      currentProficiency: 4,
    });

    const serializedShared = JSON.stringify(shared);

    expect(serializedShared).not.toContain(sentinel);
    expect(serializedShared)
      .not.toContain(assessment.entityId);

    for (const revision of revisionsBefore) {
      expect(serializedShared)
        .not.toContain(revision.id);
    }

    for (const field of [
      "currentAssessmentId",
      "assessments",
      "revisions",
      "previousRevisionId",
      "reason",
      "evidence",
      "notes",
    ]) {
      expect(shared.content).not.toHaveProperty(field);
    }

    expect(
      (await assessmentReference.get()).data(),
    ).toStrictEqual(assessmentBefore);

    const revisionsAfter =
      (await revisionCollection.get()).docs
        .map((document) => ({
          id: document.id,
          data: document.data(),
        }))
        .sort((left, right) =>
          left.id.localeCompare(right.id),
        );

    expect(revisionsAfter)
      .toStrictEqual(revisionsBefore);

    expect(
      (await readProductionGrowthCanonical(fixture)).canonical,
    ).toStrictEqual(canonical.canonical);
  }, 30_000);
});

describe("production Growth career history correction privacy", () => {
  it("protects original and corrected Career history records and revisions", async () => {
    const fixture =
      await createProductionGrowthFixture("career-direction");

    const {
      growthAdminDocument,
      growthAdminCollection,
    } = await import(
      "@/lib/firebase/growthAdminReferences"
    );

    const sentinel = `private-career-revision-${randomUUID()}`;

    const originalFields = {
      title: `${sentinel}-original-title`,
      organizationName: `${sentinel}-original-organization`,
      notes: `${sentinel}-original-notes`,
      accomplishments: `${sentinel}-original-accomplishments`,
    };

    const correctedFields = {
      title: `${sentinel}-corrected-title`,
      organizationName: `${sentinel}-corrected-organization`,
      notes: `${sentinel}-corrected-notes`,
      accomplishments: `${sentinel}-corrected-accomplishments`,
    };

    const reason = `${sentinel}-correction-reason`;

    const history =
      await mutateProductionGrowthPrivateData(
        fixture,
        "career.createHistory",
        {
          ...originalFields,
          experienceType: "employment",
          directionIds: [fixture.entityId],
        },
      );

    const originalShared = await fixture.retrieve();

    expect(JSON.stringify(originalShared))
      .not.toContain(sentinel);

    await mutateProductionGrowthPrivateData(
      fixture,
      "career.correctHistory",
      {
        entityId: history.entityId,
        expectedVersion: history.version,
        changes: correctedFields,
        reason,
      },
    );

    const historyReference = growthAdminDocument(
      fixture.database,
      fixture.owner.uid,
      COLLECTIONS.GROWTH_CAREER_HISTORY,
      history.entityId,
    );

    const historyBefore =
      (await historyReference.get()).data();

    expect(historyBefore).toMatchObject({
      ...correctedFields,
      directionIds: [fixture.entityId],
      experienceType: "employment",
    });

    const revisionCollection = growthAdminCollection(
      fixture.database,
      fixture.owner.uid,
      COLLECTIONS.GROWTH_RECORD_REVISIONS,
    );

    const readRevisions = async () =>
      (await revisionCollection.get()).docs
        .map((document) => ({
          id: document.id,
          data: document.data(),
        }))
        .sort((left, right) =>
          left.id.localeCompare(right.id),
        );

    const revisionsBefore = await readRevisions();

    expect(revisionsBefore).toHaveLength(2);

    const serializedRevisions =
      JSON.stringify(revisionsBefore);

    for (const value of [
      ...Object.values(originalFields),
      ...Object.values(correctedFields),
      reason,
    ]) {
      expect(serializedRevisions).toContain(value);
    }

    const canonical =
      await readProductionGrowthCanonical(fixture);

    const shared = await fixture.retrieve();

    expect(shared.content).toStrictEqual(
      expectedProductionGrowthProjection(
        "career-direction",
        canonical.canonical,
      ),
    );

    expect(shared.summary.title).toBe(fixture.title);

    const serializedShared = JSON.stringify(shared);

    expect(serializedShared).not.toContain(sentinel);
    expect(serializedShared).not.toContain(history.entityId);

    for (const revision of revisionsBefore) {
      expect(serializedShared).not.toContain(revision.id);
    }

    for (const field of [
      "history",
      "historyIds",
      "revisions",
      "previousRevisionId",
      "reason",
      "accomplishments",
      "organizationName",
      "notes",
    ]) {
      expect(shared.content).not.toHaveProperty(field);
    }

    expect(
      (await historyReference.get()).data(),
    ).toStrictEqual(historyBefore);

    expect(
      await readRevisions(),
    ).toStrictEqual(revisionsBefore);

    expect(
      (await readProductionGrowthCanonical(fixture)).canonical,
    ).toStrictEqual(canonical.canonical);
  }, 30_000);
});

/* =========================================================
   Production Growth resource lifecycle
========================================================= */

const productionGrowthLifecycleOperations = {
  skill: {
    archive: "skill.archiveSkill",
    restore: "skill.restoreSkill",
  },
  "learning-item": {
    archive: "learning.archiveItem",
    restore: "learning.restoreItem",
  },
  interest: {
    archive: "personal.archiveInterest",
    restore: "personal.restoreInterest",
  },
  "development-area": {
    archive: "personal.archiveDevelopmentArea",
    restore: "personal.restoreDevelopmentArea",
  },
  "career-direction": {
    archive: "career.archiveDirection",
    restore: "career.restoreDirection",
  },
  "career-role": {
    archive: "career.archiveRole",
    restore: "career.restoreRole",
  },
  path: {
    archive: "path.archivePath",
    restore: "path.restorePath",
  },
} as const;

async function mutateProductionGrowthLifecycle(
  fixture: ProductionGrowthPrivacyFixture,
  action: "archive" | "restore",
) {
  const { canonical } =
    await readProductionGrowthCanonical(fixture);

  return mutateProductionGrowthPrivateData(
    fixture,
    productionGrowthLifecycleOperations[
      fixture.resource.resourceType
    ][action],
    {
      entityId: fixture.entityId,
      expectedVersion: canonical.version,
    },
  );
}

async function listProductionGrowthSharedResources(
  fixture: ProductionGrowthPrivacyFixture,
) {
  const { listSharedResources } = await import(
    "../access/sharedResourceListing"
  );

  return listSharedResources(
    fixture.recipient.uid,
    {
      module: "growth",
      resourceType: fixture.resource.resourceType,
      limit: 25,
    },
    fixture.dependencies.resources,
  );
}

describe("production Growth resource lifecycle", () => {
  for (const resourceType of productionGrowthResourceTypes) {
    it(`conceals archived ${resourceType} resources from recipients`, async () => {
      const fixture =
        await createProductionGrowthFixture(resourceType);

      const initial =
        await readProductionGrowthCanonical(fixture);

      expect(initial.canonical.archivedAt).toBeUndefined();

      expect(
        (await fixture.retrieve()).summary.archived,
      ).toBe(false);

      expect(
        (await listProductionGrowthSharedResources(fixture))
          .items,
      ).toHaveLength(1);

      await mutateProductionGrowthLifecycle(
        fixture,
        "archive",
      );

      const archived =
        await readProductionGrowthCanonical(fixture);

      expect(archived.canonical.archivedAt).toEqual(
        expect.any(String),
      );

      expect(archived.canonical.version).toBe(
        initial.canonical.version + 1,
      );

      expect(archived.canonical.title).toBe(
        initial.canonical.title,
      );

      expect(archived.canonical.description).toBe(
        initial.canonical.description,
      );

      await expect(
        fixture.retrieve(),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      const listing =
        await listProductionGrowthSharedResources(fixture);

      expect(listing.items).toEqual([]);

      expect(
        (await archived.reference.get()).data(),
      ).toStrictEqual(archived.canonical);
    });

    it(`restores eligible shared access to ${resourceType} resources`, async () => {
      const fixture =
        await createProductionGrowthFixture(resourceType);

      const initial =
        await readProductionGrowthCanonical(fixture);

      const initialShared = await fixture.retrieve();

      await mutateProductionGrowthLifecycle(
        fixture,
        "archive",
      );

      await expect(
        fixture.retrieve(),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      await mutateProductionGrowthLifecycle(
        fixture,
        "restore",
      );

      const restored =
        await readProductionGrowthCanonical(fixture);

      expect(restored.canonical.archivedAt).toBeUndefined();

      expect(restored.canonical.version).toBe(
        initial.canonical.version + 2,
      );

      expect(restored.canonical.title).toBe(
        initial.canonical.title,
      );

      expect(restored.canonical.description).toBe(
        initial.canonical.description,
      );

      const shared = await fixture.retrieve();

      expect(shared.summary.archived).toBe(false);

      expect(shared.summary.reference).toStrictEqual(
        initialShared.summary.reference,
      );

      expect(shared.content).toStrictEqual(
        expectedProductionGrowthProjection(
          resourceType,
          restored.canonical,
        ),
      );

      const listing =
        await listProductionGrowthSharedResources(fixture);

      expect(listing.items).toHaveLength(1);

      expect(listing.items[0].summary.reference)
        .toStrictEqual(fixture.resource);

      expect(
        (await restored.reference.get()).data(),
      ).toStrictEqual(restored.canonical);
    });
  }
});

/* =========================================================
   Production Growth grant lifecycle
========================================================= */

async function readProductionGrowthGrant(
  fixture: ProductionGrowthPrivacyFixture,
) {
  const { relationshipSharingGrantAdminRef } = await import(
    "@/lib/firebase/relationshipAdminReferences"
  );

  const snapshot = await relationshipSharingGrantAdminRef(
    fixture.grant.id,
  ).get();

  expect(snapshot.exists).toBe(true);

  return snapshot.data();
}

async function revokeProductionGrowthGrant(
  fixture: ProductionGrowthPrivacyFixture,
) {
  const { revokeOwnedSharingGrant } = await import(
    "../sharing/sharingGrantMutations"
  );

  return revokeOwnedSharingGrant(
    fixture.owner.uid,
    {
      grantId: fixture.grant.id,
      expectedRevision: fixture.grant.revision,
    },
  );
}

async function assertProductionGrowthRecipientDenied(
  fixture: ProductionGrowthPrivacyFixture,
) {
  await expect(
    fixture.retrieve(),
  ).rejects.toMatchObject({
    code: "NOT_FOUND",
  });

  const listing =
    await listProductionGrowthSharedResources(fixture);

  expect(listing.items).toEqual([]);
}

async function assertProductionGrowthOwnerDiscovery(
  fixture: ProductionGrowthPrivacyFixture,
) {
  const page =
    await fixture.dependencies.resources.discoverOwnedResources(
      "growth",
      fixture.resource.resourceType,
      {
        ownerUserId: fixture.owner.uid,
        limit: 10,
      },
    );

  expect(page.items).toHaveLength(1);

  expect(page.items[0]).toMatchObject({
    reference: fixture.resource,
    title: fixture.title,
    archived: false,
  });

  expect(page.nextCursor).toBeNull();
}

describe("production Growth grant lifecycle", () => {
  for (const resourceType of productionGrowthResourceTypes) {
    it(`revokes recipient access to ${resourceType} without changing canonical data`, async () => {
      const fixture =
        await createProductionGrowthFixture(resourceType);

      const before =
        await readProductionGrowthCanonical(fixture);

      expect(
        await readProductionGrowthGrant(fixture),
      ).toStrictEqual(fixture.grant);

      await expect(
        fixture.retrieve(),
      ).resolves.toMatchObject({
        grantId: fixture.grant.id,
      });

      expect(
        (await listProductionGrowthSharedResources(fixture))
          .items,
      ).toHaveLength(1);

      const revoked =
        await revokeProductionGrowthGrant(fixture);

      expect(revoked).toMatchObject({
        id: fixture.grant.id,
        status: "revoked",
        revision: fixture.grant.revision + 1,
        resource: fixture.resource,
        createdAt: fixture.grant.createdAt,
      });

      expect(
        await readProductionGrowthGrant(fixture),
      ).toStrictEqual(revoked);

      await assertProductionGrowthRecipientDenied(fixture);
      await assertProductionGrowthOwnerDiscovery(fixture);

      expect(
        (await before.reference.get()).data(),
      ).toStrictEqual(before.canonical);

      const repeated =
        await revokeProductionGrowthGrant(fixture);

      expect(repeated).toStrictEqual(revoked);

      expect(
        await readProductionGrowthGrant(fixture),
      ).toStrictEqual(revoked);
    }, 30_000);

    it(`preserves ${resourceType} revocation across archive and restore`, async () => {
      const fixture =
        await createProductionGrowthFixture(resourceType);

      const initial =
        await readProductionGrowthCanonical(fixture);

      const revoked =
        await revokeProductionGrowthGrant(fixture);

      await assertProductionGrowthRecipientDenied(fixture);

      await mutateProductionGrowthLifecycle(
        fixture,
        "archive",
      );

      const archived =
        await readProductionGrowthCanonical(fixture);

      expect(archived.canonical.archivedAt).toEqual(
        expect.any(String),
      );

      expect(
        await readProductionGrowthGrant(fixture),
      ).toStrictEqual(revoked);

      await assertProductionGrowthRecipientDenied(fixture);

      await mutateProductionGrowthLifecycle(
        fixture,
        "restore",
      );

      const restored =
        await readProductionGrowthCanonical(fixture);

      expect(restored.canonical.archivedAt).toBeUndefined();

      expect(restored.canonical.version).toBe(
        initial.canonical.version + 2,
      );

      expect(restored.canonical.title).toBe(
        initial.canonical.title,
      );

      expect(restored.canonical.description).toBe(
        initial.canonical.description,
      );

      await assertProductionGrowthRecipientDenied(fixture);
      await assertProductionGrowthOwnerDiscovery(fixture);

      expect(
        await readProductionGrowthGrant(fixture),
      ).toStrictEqual(revoked);

      expect(
        (await restored.reference.get()).data(),
      ).toStrictEqual(restored.canonical);
    }, 30_000);

    it(`explicitly reshares ${resourceType} with correct grant revision integrity`, async () => {
      const fixture =
        await createProductionGrowthFixture(resourceType);

      const { reshareOwnedGrant } = await import(
        "../sharing/sharingGrantMutations"
      );

      const before =
        await readProductionGrowthCanonical(fixture);

      const initialShared = await fixture.retrieve();

      const revoked =
        await revokeProductionGrowthGrant(fixture);

      await assertProductionGrowthRecipientDenied(fixture);

      await expect(
        createOwnedSharingGrant(
          fixture.owner.uid,
          fixture.selection,
          fixture.dependencies.resources,
        ),
      ).rejects.toMatchObject({
        code: "CONFLICT",
      });

      await expect(
        reshareOwnedGrant(
          fixture.owner.uid,
          {
            grantId: revoked.id,
            expectedRevision: fixture.grant.revision,
            mode: "shared",
            capabilities: [],
          },
          fixture.dependencies.resources,
        ),
      ).rejects.toMatchObject({
        code: "CONFLICT",
      });

      expect(
        await readProductionGrowthGrant(fixture),
      ).toStrictEqual(revoked);

      const reshared = await reshareOwnedGrant(
        fixture.owner.uid,
        {
          grantId: revoked.id,
          expectedRevision: revoked.revision,
          mode: "shared",
          capabilities: [],
        },
        fixture.dependencies.resources,
      );

      expect(reshared).toMatchObject({
        id: fixture.grant.id,
        status: "active",
        revision: revoked.revision + 1,
        createdAt: fixture.grant.createdAt,
        ownerUserId: fixture.owner.uid,
        recipientUserId: fixture.recipient.uid,
        relationshipId: fixture.grant.relationshipId,
        connectionId: fixture.grant.connectionId,
        resource: fixture.resource,
        mode: "shared",
        capabilities: [],
      });

      expect(
        await readProductionGrowthGrant(fixture),
      ).toStrictEqual(reshared);

      const shared = await fixture.retrieve();

      expect(shared.grantId).toBe(fixture.grant.id);

      expect(shared.content).toStrictEqual(
        initialShared.content,
      );

      expect(shared.summary).toStrictEqual(
        initialShared.summary,
      );

      expect(shared.permissions.canView).toBe(true);
      expect(shared.permissions.canCollaborate).toBe(false);

      const listing =
        await listProductionGrowthSharedResources(fixture);

      expect(listing.items).toHaveLength(1);

      expect(listing.items[0].summary.reference)
        .toStrictEqual(fixture.resource);

      await expect(
        reshareOwnedGrant(
          fixture.owner.uid,
          {
            grantId: reshared.id,
            expectedRevision: reshared.revision,
            mode: "shared",
            capabilities: [],
          },
          fixture.dependencies.resources,
        ),
      ).rejects.toMatchObject({
        code: "CONFLICT",
      });

      expect(
        await readProductionGrowthGrant(fixture),
      ).toStrictEqual(reshared);

      expect(
        (await before.reference.get()).data(),
      ).toStrictEqual(before.canonical);
    }, 30_000);

    it(`rejects unauthorized ${resourceType} grant resharing without persisted changes`, async () => {
      const fixture =
        await createProductionGrowthFixture(resourceType);

      const { reshareOwnedGrant } = await import(
        "../sharing/sharingGrantMutations"
      );

      const outsider = await createAccount();

      const before =
        await readProductionGrowthCanonical(fixture);

      const revoked =
        await revokeProductionGrowthGrant(fixture);

      const request = {
        grantId: revoked.id,
        expectedRevision: revoked.revision,
        mode: "shared",
        capabilities: [],
      };

      for (const actorUserId of [
        fixture.recipient.uid,
        outsider.uid,
      ]) {
        await expect(
          reshareOwnedGrant(
            actorUserId,
            request,
            fixture.dependencies.resources,
          ),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });

        expect(
          await readProductionGrowthGrant(fixture),
        ).toStrictEqual(revoked);

        expect(
          (await before.reference.get()).data(),
        ).toStrictEqual(before.canonical);

        await assertProductionGrowthRecipientDenied(fixture);
      }

      await expect(
        getSharedResource(
          outsider.uid,
          { grantId: revoked.id },
          fixture.dependencies.resources,
        ),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      await assertProductionGrowthOwnerDiscovery(fixture);

      expect(
        await readProductionGrowthGrant(fixture),
      ).toStrictEqual(revoked);
    }, 30_000);
  }
});

/* =========================================================
   Production Growth connection lifecycle
========================================================= */

async function disconnectProductionGrowthConnection(
  fixture: ProductionGrowthPrivacyFixture,
  actorUserId: string,
) {
  const result = await disconnectOwnedConnection(
    actorUserId,
    {
      connectionId: fixture.connection.connectionId,
    },
  );

  expect(result).toMatchObject({
    connectionId: fixture.connection.connectionId,
    disconnected: true,
    disconnectedAt: expect.any(String),
  });

  const connection = await readTestConnection(
    fixture.connection.connectionId,
  );

  expect(connection).toMatchObject({
    id: fixture.connection.connectionId,
    status: "disconnected",
    disconnectedAt: result.disconnectedAt,
  });

  return result;
}

async function assertProductionGrowthConnectionInactive(
  fixture: ProductionGrowthPrivacyFixture,
) {
  const connection = await readTestConnection(
    fixture.connection.connectionId,
  );

  expect(connection.status).toBe("disconnected");

  await assertProductionGrowthRecipientDenied(fixture);

  expect(
    await readProductionGrowthGrant(fixture),
  ).toStrictEqual(fixture.grant);

  await assertProductionGrowthOwnerDiscovery(fixture);
}

describe("production Growth connection lifecycle", () => {
  for (const resourceType of productionGrowthResourceTypes) {
    it(`invalidates ${resourceType} access when the owner disconnects`, async () => {
      const fixture =
        await createProductionGrowthFixture(resourceType);

      const before =
        await readProductionGrowthCanonical(fixture);

      const initialShared = await fixture.retrieve();

      expect(initialShared.permissions.canView).toBe(true);

      expect(
        (await listProductionGrowthSharedResources(fixture))
          .items,
      ).toHaveLength(1);

      const disconnected =
        await disconnectProductionGrowthConnection(
          fixture,
          fixture.owner.uid,
        );

      await assertProductionGrowthConnectionInactive(
        fixture,
      );

      await expect(
        createOwnedSharingGrant(
          fixture.owner.uid,
          fixture.selection,
          fixture.dependencies.resources,
        ),
      ).rejects.toMatchObject({
        code: "CONNECTION_UNAVAILABLE",
      });

      const repeated =
        await disconnectProductionGrowthConnection(
          fixture,
          fixture.owner.uid,
        );

      expect(repeated).toStrictEqual(disconnected);

      expect(
        await readProductionGrowthGrant(fixture),
      ).toStrictEqual(fixture.grant);

      expect(
        (await before.reference.get()).data(),
      ).toStrictEqual(before.canonical);
    }, 30_000);

    it(`invalidates ${resourceType} access when the recipient disconnects`, async () => {
      const fixture =
        await createProductionGrowthFixture(resourceType);

      const before =
        await readProductionGrowthCanonical(fixture);

      const initialShared = await fixture.retrieve();

      expect(initialShared.permissions.canView).toBe(true);

      const disconnected =
        await disconnectProductionGrowthConnection(
          fixture,
          fixture.recipient.uid,
        );

      await assertProductionGrowthConnectionInactive(
        fixture,
      );

      const repeated =
        await disconnectProductionGrowthConnection(
          fixture,
          fixture.owner.uid,
        );

      expect(repeated).toStrictEqual(disconnected);

      const revoked =
        await revokeProductionGrowthGrant(fixture);

      expect(revoked).toMatchObject({
        id: fixture.grant.id,
        status: "revoked",
        revision: fixture.grant.revision + 1,
        connectionId: fixture.connection.connectionId,
      });

      expect(
        await readProductionGrowthGrant(fixture),
      ).toStrictEqual(revoked);

      await assertProductionGrowthRecipientDenied(fixture);
      await assertProductionGrowthOwnerDiscovery(fixture);

      expect(
        (await before.reference.get()).data(),
      ).toStrictEqual(before.canonical);
    }, 30_000);

    it(`does not resurrect historical ${resourceType} grants after reconnection`, async () => {
      const fixture =
        await createProductionGrowthFixture(resourceType);

      const before =
        await readProductionGrowthCanonical(fixture);

      await disconnectProductionGrowthConnection(
        fixture,
        fixture.recipient.uid,
      );

      await assertProductionGrowthConnectionInactive(
        fixture,
      );

      const reconnected =
        await createSharingConnection(
          fixture.owner,
          fixture.recipient,
        );

      expect(reconnected.connectionId).not.toBe(
        fixture.connection.connectionId,
      );

      const replacement = await readTestConnection(
        reconnected.connectionId,
      );

      expect(replacement.status).toBe("connected");

      await assertProductionGrowthConnectionInactive(
        fixture,
      );

      const revoked =
        await revokeProductionGrowthGrant(fixture);

      const { reshareOwnedGrant } = await import(
        "../sharing/sharingGrantMutations"
      );

      await expect(
        reshareOwnedGrant(
          fixture.owner.uid,
          {
            grantId: revoked.id,
            expectedRevision: revoked.revision,
            mode: "shared",
            capabilities: [],
          },
          fixture.dependencies.resources,
        ),
      ).rejects.toMatchObject({
        code: "CONNECTION_UNAVAILABLE",
      });

      expect(
        await readProductionGrowthGrant(fixture),
      ).toStrictEqual(revoked);

      await assertProductionGrowthRecipientDenied(fixture);
      await assertProductionGrowthOwnerDiscovery(fixture);

      expect(
        (await before.reference.get()).data(),
      ).toStrictEqual(before.canonical);
    }, 30_000);

    it(`allows fresh ${resourceType} sharing after reconnection without restoring historical access`, async () => {
      const fixture =
        await createProductionGrowthFixture(resourceType);

      const before =
        await readProductionGrowthCanonical(fixture);

      const originalShared = await fixture.retrieve();

      await disconnectProductionGrowthConnection(
        fixture,
        fixture.owner.uid,
      );

      await assertProductionGrowthRecipientDenied(fixture);

      const reconnected =
        await createSharingConnection(
          fixture.owner,
          fixture.recipient,
        );

      expect(reconnected.connectionId).not.toBe(
        fixture.connection.connectionId,
      );

      await assertProductionGrowthRecipientDenied(fixture);

      const newGrant =
        await createOwnedSharingGrant(
          fixture.owner.uid,
          {
            ...fixture.selection,
            relationshipId: reconnected.relationshipId,
          },
          fixture.dependencies.resources,
        );

      expect(newGrant.id).not.toBe(fixture.grant.id);

      expect(newGrant).toMatchObject({
        status: "active",
        connectionId: reconnected.connectionId,
        relationshipId: reconnected.relationshipId,
        resource: fixture.resource,
        mode: "shared",
        capabilities: [],
      });

      const shared = await getSharedResource(
        fixture.recipient.uid,
        { grantId: newGrant.id },
        fixture.dependencies.resources,
      );

      expect(shared.grantId).toBe(newGrant.id);
      expect(shared.connectionId).toBe(
        reconnected.connectionId,
      );

      expect(shared.permissions.canView).toBe(true);
      expect(shared.permissions.canCollaborate).toBe(false);

      expect(shared.content).toStrictEqual(
        originalShared.content,
      );

      expect(shared.summary).toStrictEqual(
        originalShared.summary,
      );

      await expect(
        fixture.retrieve(),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      const listing =
        await listProductionGrowthSharedResources(fixture);

      expect(listing.items).toHaveLength(1);
      expect(listing.items[0].grantId).toBe(newGrant.id);

      expect(
        listing.items[0].summary.reference,
      ).toStrictEqual(fixture.resource);

      // Replaying an old disconnection must not invalidate
      // the newly established connection.
      await disconnectProductionGrowthConnection(
        fixture,
        fixture.owner.uid,
      );

      const replacement = await readTestConnection(
        reconnected.connectionId,
      );

      expect(replacement.status).toBe("connected");

      await expect(
        getSharedResource(
          fixture.recipient.uid,
          { grantId: newGrant.id },
          fixture.dependencies.resources,
        ),
      ).resolves.toMatchObject({
        grantId: newGrant.id,
        connectionId: reconnected.connectionId,
      });

      await expect(
        fixture.retrieve(),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(
        await readProductionGrowthGrant(fixture),
      ).toStrictEqual(fixture.grant);

      const { relationshipSharingGrantAdminRef } =
        await import(
          "@/lib/firebase/relationshipAdminReferences"
        );

      expect(
        (
          await relationshipSharingGrantAdminRef(
            newGrant.id,
          ).get()
        ).data(),
      ).toStrictEqual(newGrant);

      await assertProductionGrowthOwnerDiscovery(fixture);

      expect(
        (await before.reference.get()).data(),
      ).toStrictEqual(before.canonical);
    }, 30_000);
  }
});

/* =========================================================
   Production Growth discovery and pagination
========================================================= */

async function createProductionGrowthPaginationFixtures(
  resourceType: ProductionGrowthResourceType,
  count: number,
) {
  const first =
    await createProductionGrowthFixture(resourceType);

  const fixtures = [first];

  for (let index = 1; index < count; index += 1) {
    fixtures.push(
      await createProductionGrowthFixture(
        resourceType,
        "shared",
        first,
      ),
    );
  }

  return fixtures;
}

describe("production Growth owner discovery pagination", () => {
  for (const resourceType of productionGrowthResourceTypes) {
    it(`paginates owned ${resourceType} resources without omissions, duplicates or account leakage`, async () => {
      const fixtures =
        await createProductionGrowthPaginationFixtures(
          resourceType,
          5,
        );

      const first = fixtures[0];

      const unrelated =
        await createProductionGrowthFixture(resourceType);

      const canonicalBefore = await Promise.all(
        fixtures.map(readProductionGrowthCanonical),
      );

      const grantsBefore = await Promise.all(
        fixtures.map(readProductionGrowthGrant),
      );

      const expectedIds = fixtures
        .map((fixture) => fixture.entityId)
        .sort();

      expect(new Set(expectedIds).size).toBe(5);

      const discover = (
        ownerUserId: string,
        limit: number,
        afterId?: string,
        categoryId?: string,
      ) =>
        first.dependencies.resources.discoverOwnedResources(
          "growth",
          resourceType,
          {
            ownerUserId,
            limit,
            ...(afterId === undefined ? {} : { afterId }),
            ...(categoryId === undefined
              ? {}
              : { categoryId }),
          },
        );

      // First page: exactly two canonical resources.
      const pageOne = await discover(first.owner.uid, 2);

      expect(
        pageOne.items.map(
          (item) => item.reference.resourceId,
        ),
      ).toStrictEqual(expectedIds.slice(0, 2));

      expect(pageOne.nextCursor).toBe(expectedIds[1]);

      // Second page: resumes strictly after the cursor.
      const pageTwo = await discover(
        first.owner.uid,
        2,
        expectedIds[1],
      );

      expect(
        pageTwo.items.map(
          (item) => item.reference.resourceId,
        ),
      ).toStrictEqual(expectedIds.slice(2, 4));

      expect(pageTwo.nextCursor).toBe(expectedIds[3]);

      // Final page: one remaining resource.
      const pageThree = await discover(
        first.owner.uid,
        2,
        expectedIds[3],
      );

      expect(
        pageThree.items.map(
          (item) => item.reference.resourceId,
        ),
      ).toStrictEqual(expectedIds.slice(4));

      expect(pageThree.nextCursor).toBeNull();

      const allItems = [
        ...pageOne.items,
        ...pageTwo.items,
        ...pageThree.items,
      ];

      const discoveredIds = allItems.map(
        (item) => item.reference.resourceId,
      );

      expect(discoveredIds).toStrictEqual(expectedIds);
      expect(new Set(discoveredIds).size).toBe(5);

      expect(discoveredIds).not.toContain(
        unrelated.entityId,
      );

      for (const item of allItems) {
        expect(item.reference).toMatchObject({
          module: "growth",
          resourceType,
          ownerUserId: first.owner.uid,
        });

        expect(item.archived).toBe(false);
        expect(item.categoryId).toBeNull();
        expect(item.categoryLabel).toBeNull();
      }

      // Replaying the same cursor produces the same page.
      expect(
        await discover(
          first.owner.uid,
          2,
          expectedIds[1],
        ),
      ).toStrictEqual(pageTwo);

      // A cursor at the final resource returns an empty page.
      expect(
        await discover(
          first.owner.uid,
          2,
          expectedIds[4],
        ),
      ).toStrictEqual({
        items: [],
        nextCursor: null,
      });

      // An exact-size page must not advertise another page.
      const exactPage = await discover(first.owner.uid, 5);

      expect(exactPage.items).toStrictEqual(allItems);
      expect(exactPage.nextCursor).toBeNull();

      // Maximum supported page size.
      const maximumPage = await discover(
        first.owner.uid,
        100,
      );

      expect(maximumPage.items).toStrictEqual(allItems);
      expect(maximumPage.nextCursor).toBeNull();

      // Shared access does not confer canonical ownership.
      expect(
        await discover(first.recipient.uid, 100),
      ).toStrictEqual({
        items: [],
        nextCursor: null,
      });

      // Another account discovers only its own resources.
      const unrelatedPage = await discover(
        unrelated.owner.uid,
        100,
      );

      expect(unrelatedPage.items).toHaveLength(1);

      expect(
        unrelatedPage.items[0].reference,
      ).toStrictEqual(unrelated.resource);

      expect(unrelatedPage.nextCursor).toBeNull();

      // Growth resources are exposed as uncategorized.
      expect(
        await discover(
          first.owner.uid,
          100,
          undefined,
          randomUUID(),
        ),
      ).toStrictEqual({
        items: [],
        nextCursor: null,
      });

      // Discovery must not mutate canonical data or grants.
      for (let index = 0; index < fixtures.length; index += 1) {
        expect(
          (
            await canonicalBefore[index].reference.get()
          ).data(),
        ).toStrictEqual(
          canonicalBefore[index].canonical,
        );

        expect(
          await readProductionGrowthGrant(fixtures[index]),
        ).toStrictEqual(grantsBefore[index]);
      }

      // Archival preserves owner discovery and cursor order.
      const archivedFixture = fixtures.find(
        (fixture) => fixture.entityId === expectedIds[1],
      );

      if (!archivedFixture) {
        throw new Error("Expected an archival fixture.");
      }

      await mutateProductionGrowthLifecycle(
        archivedFixture,
        "archive",
      );

      const archivedCanonical =
        await readProductionGrowthCanonical(
          archivedFixture,
        );

      expect(
        archivedCanonical.canonical.archivedAt,
      ).toEqual(expect.any(String));

      const archivedPage = await discover(
        first.owner.uid,
        2,
      );

      expect(
        archivedPage.items.map(
          (item) => item.reference.resourceId,
        ),
      ).toStrictEqual(expectedIds.slice(0, 2));

      expect(archivedPage.items[0].archived).toBe(false);
      expect(archivedPage.items[1].archived).toBe(true);
      expect(archivedPage.nextCursor).toBe(expectedIds[1]);

      // An archived resource remains a valid owner cursor.
      expect(
        await discover(
          first.owner.uid,
          2,
          expectedIds[1],
        ),
      ).toStrictEqual(pageTwo);

      await expect(
        archivedFixture.retrieve(),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(
        await readProductionGrowthGrant(archivedFixture),
      ).toStrictEqual(archivedFixture.grant);

      expect(
        (await archivedCanonical.reference.get()).data(),
      ).toStrictEqual(archivedCanonical.canonical);

      // Restoration preserves identity and pagination order.
      await mutateProductionGrowthLifecycle(
        archivedFixture,
        "restore",
      );

      const restoredPage = await discover(
        first.owner.uid,
        100,
      );

      expect(
        restoredPage.items.map(
          (item) => item.reference.resourceId,
        ),
      ).toStrictEqual(expectedIds);

      expect(
        restoredPage.items.every(
          (item) => item.archived === false,
        ),
      ).toBe(true);

      expect(restoredPage.nextCursor).toBeNull();

      await expect(
        archivedFixture.retrieve(),
      ).resolves.toMatchObject({
        grantId: archivedFixture.grant.id,
      });

      expect(
        await readProductionGrowthGrant(archivedFixture),
      ).toStrictEqual(archivedFixture.grant);
    }, 30_000);
  }
});

async function listProductionGrowthPage(
  fixture: ProductionGrowthPrivacyFixture,
  options: {
    limit: number;
    afterId?: string;
    connectionId?: string;
    resourceType?: ProductionGrowthResourceType;
    actorUserId?: string;
  },
) {
  const { listSharedResources } = await import(
    "../access/sharedResourceListing"
  );

  return listSharedResources(
    options.actorUserId ?? fixture.recipient.uid,
    {
      module: "growth",
      resourceType:
        options.resourceType ??
        fixture.resource.resourceType,
      limit: options.limit,
      ...(options.afterId === undefined
        ? {}
        : { afterId: options.afterId }),
      ...(options.connectionId === undefined
        ? {}
        : { connectionId: options.connectionId }),
    },
    fixture.dependencies.resources,
  );
}

describe("production Growth recipient pagination", () => {
  for (const resourceType of productionGrowthResourceTypes) {
    it(`paginates shared ${resourceType} grants without duplicates, omissions or account leakage`, async () => {
      const fixtures =
        await createProductionGrowthPaginationFixtures(
          resourceType,
          5,
        );

      const first = fixtures[0];

      const unrelated =
        await createProductionGrowthFixture(resourceType);

      const otherType = productionGrowthResourceTypes.find(
        (candidate) => candidate !== resourceType,
      );

      if (!otherType) {
        throw new Error("Expected another Growth resource type.");
      }

      const otherResource =
        await createProductionGrowthFixture(
          otherType,
          "shared",
          first,
        );

      const associated =
        await createProductionGrowthFixture(
          resourceType,
          "associated",
          first,
        );

      const allFixtures = [
        ...fixtures,
        unrelated,
        otherResource,
        associated,
      ];

      const canonicalBefore = await Promise.all(
        allFixtures.map(readProductionGrowthCanonical),
      );

      const grantsBefore = await Promise.all(
        allFixtures.map(readProductionGrowthGrant),
      );

      const expectedGrantIds = fixtures
        .map((fixture) => fixture.grant.id)
        .sort();

      expect(new Set(expectedGrantIds).size).toBe(5);

      const collectedGrantIds: string[] = [];

      let cursor: string | undefined;
      let finished = false;

      // Follow returned cursors rather than assuming that
      // every scanned grant is visible to the recipient.
      for (let index = 0; index < 10; index += 1) {
        const page = await listProductionGrowthPage(
          first,
          {
            limit: 2,
            afterId: cursor,
          },
        );

        expect(page.items.length).toBeLessThanOrEqual(2);

        for (const item of page.items) {
          expect(item.permissions.canView).toBe(true);

          expect(
            item.permissions.canCollaborate,
          ).toBe(false);

          expect(item.connectionId).toBe(
            first.connection.connectionId,
          );

          expect(item.summary.reference).toMatchObject({
            module: "growth",
            resourceType,
            ownerUserId: first.owner.uid,
          });

          expect(item.summary.archived).toBe(false);

          expect(collectedGrantIds).not.toContain(
            item.grantId,
          );

          collectedGrantIds.push(item.grantId);

          const matchingFixture = fixtures.find(
            (fixture) => fixture.grant.id === item.grantId,
          );

          expect(matchingFixture).toBeDefined();

          expect(item.summary.reference).toStrictEqual(
            matchingFixture?.resource,
          );
        }

        if (page.nextCursor === null) {
          finished = true;
          break;
        }

        expect(page.nextCursor).not.toBe(cursor);

        cursor = page.nextCursor;
      }

      expect(finished).toBe(true);

      expect(collectedGrantIds).toStrictEqual(
        expectedGrantIds,
      );

      expect(collectedGrantIds).not.toContain(
        unrelated.grant.id,
      );

      expect(collectedGrantIds).not.toContain(
        associated.grant.id,
      );

      expect(collectedGrantIds).not.toContain(
        otherResource.grant.id,
      );

      // Repeated reads of an unchanged page are deterministic.
      const initialPage = await listProductionGrowthPage(
        first,
        { limit: 2 },
      );

      expect(
        await listProductionGrowthPage(first, {
          limit: 2,
        }),
      ).toStrictEqual(initialPage);

      // Explicit connection filtering preserves valid results.
      const connectionPage =
        await listProductionGrowthPage(first, {
          limit: 25,
          connectionId: first.connection.connectionId,
        });

      expect(
        connectionPage.items.map((item) => item.grantId),
      ).toStrictEqual(expectedGrantIds);

      expect(connectionPage.nextCursor).toBeNull();

      // An unrelated connection cannot expose its grants.
      expect(
        await listProductionGrowthPage(first, {
          limit: 25,
          connectionId:
            unrelated.connection.connectionId,
        }),
      ).toStrictEqual({
        items: [],
        nextCursor: null,
      });

      // Resource-type filtering selects only the requested type.
      const otherPage = await listProductionGrowthPage(
        first,
        {
          limit: 25,
          resourceType: otherType,
        },
      );

      expect(otherPage.items).toHaveLength(1);

      expect(otherPage.items[0].grantId).toBe(
        otherResource.grant.id,
      );

      expect(otherPage.nextCursor).toBeNull();

      // Owners do not receive their own outbound grants.
      expect(
        await listProductionGrowthPage(first, {
          limit: 25,
          actorUserId: first.owner.uid,
        }),
      ).toStrictEqual({
        items: [],
        nextCursor: null,
      });

      // An unrelated recipient receives only their own grant.
      const unrelatedPage =
        await listProductionGrowthPage(first, {
          limit: 25,
          actorUserId: unrelated.recipient.uid,
        });

      expect(unrelatedPage.items).toHaveLength(1);

      expect(unrelatedPage.items[0].grantId).toBe(
        unrelated.grant.id,
      );

      expect(unrelatedPage.nextCursor).toBeNull();

      // Associated grants do not confer recipient visibility.
      await expect(
        associated.retrieve(),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      // Listing must not modify canonical data or grants.
      for (
        let index = 0;
        index < allFixtures.length;
        index += 1
      ) {
        expect(
          (
            await canonicalBefore[index].reference.get()
          ).data(),
        ).toStrictEqual(
          canonicalBefore[index].canonical,
        );

        expect(
          await readProductionGrowthGrant(
            allFixtures[index],
          ),
        ).toStrictEqual(grantsBefore[index]);
      }
    }, 30_000);
  }
});

async function collectProductionGrowthPages(
  fixture: ProductionGrowthPrivacyFixture,
  options: {
    limit: number;
    afterId?: string;
    connectionId?: string;
  },
) {
  const items = [];
  const seenGrantIds = new Set<string>();
  const seenCursors = new Set<string>();

  let cursor = options.afterId;

  if (cursor !== undefined) {
    seenCursors.add(cursor);
  }

  for (let index = 0; index < 20; index += 1) {
    const page = await listProductionGrowthPage(
      fixture,
      {
        ...options,
        afterId: cursor,
      },
    );

    expect(page.items.length).toBeLessThanOrEqual(
      options.limit,
    );

    for (const item of page.items) {
      expect(seenGrantIds.has(item.grantId)).toBe(false);
      expect(item.permissions.canView).toBe(true);
      expect(item.permissions.canCollaborate).toBe(false);
      expect(item.summary.archived).toBe(false);

      seenGrantIds.add(item.grantId);
      items.push(item);
    }

    if (page.nextCursor === null) {
      return items;
    }

    expect(seenCursors.has(page.nextCursor)).toBe(false);

    if (cursor !== undefined) {
      expect(page.nextCursor > cursor).toBe(true);
    }

    seenCursors.add(page.nextCursor);
    cursor = page.nextCursor;
  }

  throw new Error(
    "Growth recipient pagination failed to terminate.",
  );
}

describe("production Growth revoked grant pagination", () => {
  for (const resourceType of productionGrowthResourceTypes) {
    it(`excludes revoked ${resourceType} grants without disrupting valid recipient pagination`, async () => {
      const fixtures =
        await createProductionGrowthPaginationFixtures(
          resourceType,
          7,
        );

      const ordered = [...fixtures].sort(
        (left, right) =>
          left.grant.id < right.grant.id
            ? -1
            : left.grant.id > right.grant.id
              ? 1
              : 0,
      );

      const first = ordered[0];

      const canonicalBefore = await Promise.all(
        ordered.map(readProductionGrowthCanonical),
      );

      const originalGrantIds = ordered.map(
        (fixture) => fixture.grant.id,
      );

      const initialItems =
        await collectProductionGrowthPages(first, {
          limit: 2,
        });

      expect(
        initialItems.map((item) => item.grantId),
      ).toStrictEqual(originalGrantIds);

      // Capture a cursor before invalidating its grant.
      const initialPage = await listProductionGrowthPage(
        first,
        { limit: 2 },
      );

      expect(
        initialPage.items.map((item) => item.grantId),
      ).toStrictEqual(originalGrantIds.slice(0, 2));

      expect(initialPage.nextCursor).toBe(
        originalGrantIds[1],
      );

      // Revoke grants at the beginning, at a previous
      // cursor boundary, and at the end of the result set.
      const revokedFixtures = [
        ordered[0],
        ordered[1],
        ordered[6],
      ];

      const revokedGrants = [];

      for (const fixture of revokedFixtures) {
        const revoked =
          await revokeProductionGrowthGrant(fixture);

        expect(revoked).toMatchObject({
          id: fixture.grant.id,
          status: "revoked",
          revision: fixture.grant.revision + 1,
        });

        expect(
          await readProductionGrowthGrant(fixture),
        ).toStrictEqual(revoked);

        await expect(
          fixture.retrieve(),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });

        revokedGrants.push(revoked);
      }

      const revokedIds = new Set(
        revokedGrants.map((grant) => grant.id),
      );

      const expectedActiveIds = originalGrantIds.filter(
        (id) => !revokedIds.has(id),
      );

      expect(expectedActiveIds).toHaveLength(4);

      // Every page size must return the same authorized set.
      for (const limit of [1, 2, 3, 25]) {
        const items =
          await collectProductionGrowthPages(first, {
            limit,
          });

        expect(
          items.map((item) => item.grantId),
        ).toStrictEqual(expectedActiveIds);

        for (const item of items) {
          expect(revokedIds.has(item.grantId)).toBe(false);

          expect(item.summary.reference).toMatchObject({
            module: "growth",
            resourceType,
            ownerUserId: first.owner.uid,
          });
        }
      }

      // A previously issued cursor remains a position,
      // not an authorization token.
      const resumedItems =
        await collectProductionGrowthPages(first, {
          limit: 2,
          afterId: originalGrantIds[1],
        });

      expect(
        resumedItems.map((item) => item.grantId),
      ).toStrictEqual(expectedActiveIds);

      // A revoked terminal cursor cannot restart pagination.
      expect(
        await listProductionGrowthPage(first, {
          limit: 2,
          afterId: originalGrantIds[6],
        }),
      ).toStrictEqual({
        items: [],
        nextCursor: null,
      });

      // Explicit connection filtering must also exclude
      // revoked grants.
      const connectionItems =
        await collectProductionGrowthPages(first, {
          limit: 2,
          connectionId: first.connection.connectionId,
        });

      expect(
        connectionItems.map((item) => item.grantId),
      ).toStrictEqual(expectedActiveIds);

      // Revocation must not remove canonical owner resources.
      const ownerPage =
        await first.dependencies.resources.discoverOwnedResources(
          "growth",
          resourceType,
          {
            ownerUserId: first.owner.uid,
            limit: 100,
          },
        );

      expect(
        ownerPage.items.map(
          (item) => item.reference.resourceId,
        ),
      ).toStrictEqual(
        ordered.map((fixture) => fixture.entityId).sort(),
      );

      expect(
        ownerPage.items.every(
          (item) => item.archived === false,
        ),
      ).toBe(true);

      expect(ownerPage.nextCursor).toBeNull();

      // Valid grants retain their original access.
      for (const fixture of ordered) {
        if (!revokedIds.has(fixture.grant.id)) {
          await expect(
            fixture.retrieve(),
          ).resolves.toMatchObject({
            grantId: fixture.grant.id,
          });

          expect(
            await readProductionGrowthGrant(fixture),
          ).toStrictEqual(fixture.grant);
        }
      }

      // Explicitly reshare the revoked cursor grant.
      const resharedFixture = revokedFixtures[1];
      const revoked = revokedGrants[1];

      const { reshareOwnedGrant } = await import(
        "../sharing/sharingGrantMutations"
      );

      const reshared = await reshareOwnedGrant(
        resharedFixture.owner.uid,
        {
          grantId: revoked.id,
          expectedRevision: revoked.revision,
          mode: "shared",
          capabilities: [],
        },
        resharedFixture.dependencies.resources,
      );

      expect(reshared).toMatchObject({
        id: revoked.id,
        status: "active",
        revision: revoked.revision + 1,
        resource: resharedFixture.resource,
        connectionId: first.connection.connectionId,
      });

      const expectedResharedIds = [
        ...expectedActiveIds,
        reshared.id,
      ].sort();

      const resharedItems =
        await collectProductionGrowthPages(first, {
          limit: 2,
        });

      expect(
        resharedItems.map((item) => item.grantId),
      ).toStrictEqual(expectedResharedIds);

      await expect(
        resharedFixture.retrieve(),
      ).resolves.toMatchObject({
        grantId: reshared.id,
      });

      // Resharing does not reactivate other revoked grants.
      for (const index of [0, 2]) {
        await expect(
          revokedFixtures[index].retrieve(),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });

        expect(
          await readProductionGrowthGrant(
            revokedFixtures[index],
          ),
        ).toStrictEqual(revokedGrants[index]);
      }

      expect(
        await readProductionGrowthGrant(resharedFixture),
      ).toStrictEqual(reshared);

      // All canonical documents must remain unchanged.
      for (
        let index = 0;
        index < canonicalBefore.length;
        index += 1
      ) {
        expect(
          (
            await canonicalBefore[index].reference.get()
          ).data(),
        ).toStrictEqual(
          canonicalBefore[index].canonical,
        );
      }
    }, 30_000);
  }
});

describe("production Growth archived resource pagination", () => {
  for (const resourceType of productionGrowthResourceTypes) {
    it(`skips archived ${resourceType} resources without losing authorized pagination results`, async () => {
      const fixtures =
        await createProductionGrowthPaginationFixtures(
          resourceType,
          7,
        );

      const ordered = [...fixtures].sort(
        (left, right) =>
          left.grant.id < right.grant.id
            ? -1
            : left.grant.id > right.grant.id
              ? 1
              : 0,
      );

      const first = ordered[0];

      const canonicalBefore = await Promise.all(
        ordered.map(readProductionGrowthCanonical),
      );

      const grantsBefore = await Promise.all(
        ordered.map(readProductionGrowthGrant),
      );

      const originalGrantIds = ordered.map(
        (fixture) => fixture.grant.id,
      );

      const initialItems =
        await collectProductionGrowthPages(first, {
          limit: 2,
        });

      expect(
        initialItems.map((item) => item.grantId),
      ).toStrictEqual(originalGrantIds);

      const initialPage = await listProductionGrowthPage(
        first,
        { limit: 2 },
      );

      expect(initialPage.nextCursor).toBe(
        originalGrantIds[1],
      );

      // Archive resources at the beginning, at a previous
      // cursor boundary, in the middle, and at the end.
      const archivedIndexes = [0, 1, 3, 6];

      const archivedFixtures = archivedIndexes.map(
        (index) => ordered[index],
      );

      const archivedIds = new Set(
        archivedFixtures.map(
          (fixture) => fixture.grant.id,
        ),
      );

      const archivedResourceIds = new Set(
        archivedFixtures.map(
          (fixture) => fixture.entityId,
        ),
      );

      for (const fixture of archivedFixtures) {
        await mutateProductionGrowthLifecycle(
          fixture,
          "archive",
        );

        const { canonical } =
          await readProductionGrowthCanonical(fixture);

        expect(canonical.archivedAt).toEqual(
          expect.any(String),
        );

        await expect(
          fixture.retrieve(),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });

        // Archival must not revoke or rewrite the grant.
        expect(
          await readProductionGrowthGrant(fixture),
        ).toStrictEqual(fixture.grant);
      }

      const canonicalAfterArchive = await Promise.all(
        ordered.map(readProductionGrowthCanonical),
      );

      const expectedVisibleIds = originalGrantIds.filter(
        (id) => !archivedIds.has(id),
      );

      expect(expectedVisibleIds).toHaveLength(3);

      // Different page sizes must expose exactly the same
      // authorized resources despite skipped grants.
      for (const limit of [1, 2, 3, 25]) {
        const items =
          await collectProductionGrowthPages(first, {
            limit,
          });

        expect(
          items.map((item) => item.grantId),
        ).toStrictEqual(expectedVisibleIds);

        for (const item of items) {
          expect(
            archivedIds.has(item.grantId),
          ).toBe(false);

          expect(
            archivedResourceIds.has(
              item.summary.reference.resourceId,
            ),
          ).toBe(false);

          expect(item.summary.archived).toBe(false);
        }
      }

      // An archived resource's previous cursor remains
      // usable without restoring its visibility.
      const resumedItems =
        await collectProductionGrowthPages(first, {
          limit: 2,
          afterId: originalGrantIds[1],
        });

      expect(
        resumedItems.map((item) => item.grantId),
      ).toStrictEqual(expectedVisibleIds);

      // A terminal archived cursor cannot restart listing.
      expect(
        await listProductionGrowthPage(first, {
          limit: 2,
          afterId: originalGrantIds[6],
        }),
      ).toStrictEqual({
        items: [],
        nextCursor: null,
      });

      const connectionItems =
        await collectProductionGrowthPages(first, {
          limit: 2,
          connectionId: first.connection.connectionId,
        });

      expect(
        connectionItems.map((item) => item.grantId),
      ).toStrictEqual(expectedVisibleIds);

      // Owners retain discovery access to archived records.
      const ownerPage =
        await first.dependencies.resources.discoverOwnedResources(
          "growth",
          resourceType,
          {
            ownerUserId: first.owner.uid,
            limit: 100,
          },
        );

      expect(ownerPage.items).toHaveLength(7);
      expect(ownerPage.nextCursor).toBeNull();

      expect(
        ownerPage.items.map(
          (item) => item.reference.resourceId,
        ),
      ).toStrictEqual(
        ordered.map(
          (fixture) => fixture.entityId,
        ).sort(),
      );

      for (const item of ownerPage.items) {
        expect(item.archived).toBe(
          archivedResourceIds.has(
            item.reference.resourceId,
          ),
        );
      }

      // Discovery and listing must not change the archived
      // canonical records or any sharing grants.
      for (
        let index = 0;
        index < ordered.length;
        index += 1
      ) {
        expect(
          (
            await canonicalAfterArchive[index]
              .reference.get()
          ).data(),
        ).toStrictEqual(
          canonicalAfterArchive[index].canonical,
        );

        expect(
          await readProductionGrowthGrant(
            ordered[index],
          ),
        ).toStrictEqual(grantsBefore[index]);

        if (!archivedIndexes.includes(index)) {
          expect(
            canonicalAfterArchive[index].canonical,
          ).toStrictEqual(
            canonicalBefore[index].canonical,
          );

          await expect(
            ordered[index].retrieve(),
          ).resolves.toMatchObject({
            grantId: ordered[index].grant.id,
          });
        }
      }

      // Restore one archived resource without restoring
      // any of the other archived resources.
      const restoredFixture = ordered[3];

      await mutateProductionGrowthLifecycle(
        restoredFixture,
        "restore",
      );

      const restoredCanonical =
        await readProductionGrowthCanonical(
          restoredFixture,
        );

      expect(
        restoredCanonical.canonical.archivedAt,
      ).toBeUndefined();

      expect(
        restoredCanonical.canonical.version,
      ).toBe(
        canonicalBefore[3].canonical.version + 2,
      );

      const expectedRestoredIds = [
        ...expectedVisibleIds,
        restoredFixture.grant.id,
      ].sort();

      const restoredItems =
        await collectProductionGrowthPages(first, {
          limit: 2,
        });

      expect(
        restoredItems.map((item) => item.grantId),
      ).toStrictEqual(expectedRestoredIds);

      await expect(
        restoredFixture.retrieve(),
      ).resolves.toMatchObject({
        grantId: restoredFixture.grant.id,
      });

      expect(
        await readProductionGrowthGrant(
          restoredFixture,
        ),
      ).toStrictEqual(restoredFixture.grant);

      for (const index of [0, 1, 6]) {
        await expect(
          ordered[index].retrieve(),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });

        expect(
          (
            await canonicalAfterArchive[index]
              .reference.get()
          ).data(),
        ).toStrictEqual(
          canonicalAfterArchive[index].canonical,
        );
      }

      // Restore all remaining resources and confirm the
      // original complete result set is recovered.
      for (const index of [0, 1, 6]) {
        await mutateProductionGrowthLifecycle(
          ordered[index],
          "restore",
        );
      }

      const finalCanonical = await Promise.all(
        ordered.map(readProductionGrowthCanonical),
      );

      const finalItems =
        await collectProductionGrowthPages(first, {
          limit: 2,
        });

      expect(
        finalItems.map((item) => item.grantId),
      ).toStrictEqual(originalGrantIds);

      for (
        let index = 0;
        index < ordered.length;
        index += 1
      ) {
        const canonical =
          finalCanonical[index].canonical;

        expect(canonical.archivedAt).toBeUndefined();

        expect(canonical.version).toBe(
          canonicalBefore[index].canonical.version +
            (archivedIndexes.includes(index) ? 2 : 0),
        );

        expect(canonical.title).toBe(
          canonicalBefore[index].canonical.title,
        );

        expect(canonical.description).toBe(
          canonicalBefore[index].canonical.description,
        );

        expect(
          await readProductionGrowthGrant(
            ordered[index],
          ),
        ).toStrictEqual(grantsBefore[index]);

        await expect(
          ordered[index].retrieve(),
        ).resolves.toMatchObject({
          grantId: ordered[index].grant.id,
        });

        expect(
          (
            await finalCanonical[index].reference.get()
          ).data(),
        ).toStrictEqual(canonical);
      }
    }, 30_000);
  }
});

describe("production Growth disconnected connection pagination", () => {
  for (const resourceType of productionGrowthResourceTypes) {
    it(`isolates disconnected ${resourceType} grants while preserving other connected owners`, async () => {
      const disconnectedFixtures =
        await createProductionGrowthPaginationFixtures(
          resourceType,
          4,
        );

      const first = disconnectedFixtures[0];

      const secondOwner = await createAccount();

      const secondConnection =
        await createSharingConnection(
          secondOwner,
          first.recipient,
        );

      const secondContext: ProductionGrowthFixtureContext = {
        owner: secondOwner,
        recipient: first.recipient,
        connection: secondConnection,
      };

      const connectedFixtures = [];

      for (let index = 0; index < 4; index += 1) {
        connectedFixtures.push(
          await createProductionGrowthFixture(
            resourceType,
            "shared",
            secondContext,
          ),
        );
      }

      const allFixtures = [
        ...disconnectedFixtures,
        ...connectedFixtures,
      ];

      const canonicalBefore = await Promise.all(
        allFixtures.map(readProductionGrowthCanonical),
      );

      const grantsBefore = await Promise.all(
        allFixtures.map(readProductionGrowthGrant),
      );

      const originalGrantIds = allFixtures
        .map((fixture) => fixture.grant.id)
        .sort();

      const disconnectedIds = new Set(
        disconnectedFixtures.map(
          (fixture) => fixture.grant.id,
        ),
      );

      const expectedConnectedIds = connectedFixtures
        .map((fixture) => fixture.grant.id)
        .sort();

      expect(new Set(originalGrantIds).size).toBe(8);

      const initialItems =
        await collectProductionGrowthPages(first, {
          limit: 2,
        });

      expect(
        initialItems.map((item) => item.grantId),
      ).toStrictEqual(originalGrantIds);

      // Both connections are independently discoverable.
      const initialDisconnectedItems =
        await collectProductionGrowthPages(first, {
          limit: 2,
          connectionId: first.connection.connectionId,
        });

      expect(
        initialDisconnectedItems.map(
          (item) => item.grantId,
        ),
      ).toStrictEqual(
        [...disconnectedIds].sort(),
      );

      const initialConnectedItems =
        await collectProductionGrowthPages(first, {
          limit: 2,
          connectionId: secondConnection.connectionId,
        });

      expect(
        initialConnectedItems.map(
          (item) => item.grantId,
        ),
      ).toStrictEqual(expectedConnectedIds);

      // Capture a genuine pagination cursor belonging
      // to the connection that will be disconnected.
      const historicalPage =
        await listProductionGrowthPage(first, {
          limit: 1,
          connectionId: first.connection.connectionId,
        });

      expect(historicalPage.items).toHaveLength(1);

      const historicalCursor = historicalPage.nextCursor;

      if (historicalCursor === null) {
        throw new Error(
          "Expected a historical connection cursor.",
        );
      }

      expect(
        disconnectedIds.has(historicalCursor),
      ).toBe(true);

      // Disconnect only the first owner.
      await disconnectProductionGrowthConnection(
        first,
        first.owner.uid,
      );

      const survivingConnection =
        await readTestConnection(
          secondConnection.connectionId,
        );

      expect(survivingConnection.status).toBe(
        "connected",
      );

      // Every page size must return only resources from
      // the connection that remains authorized.
      for (const limit of [1, 2, 3, 25]) {
        const items =
          await collectProductionGrowthPages(first, {
            limit,
          });

        expect(
          items.map((item) => item.grantId),
        ).toStrictEqual(expectedConnectedIds);

        for (const item of items) {
          expect(
            disconnectedIds.has(item.grantId),
          ).toBe(false);

          expect(item.connectionId).toBe(
            secondConnection.connectionId,
          );

          expect(item.summary.reference).toMatchObject({
            module: "growth",
            resourceType,
            ownerUserId: secondOwner.uid,
          });
        }
      }

      // Explicitly filtering the disconnected connection
      // must never expose historical grants.
      const disconnectedItems =
        await collectProductionGrowthPages(first, {
          limit: 2,
          connectionId: first.connection.connectionId,
        });

      expect(disconnectedItems).toStrictEqual([]);

      const historicalItems =
        await collectProductionGrowthPages(first, {
          limit: 1,
          connectionId: first.connection.connectionId,
          afterId: historicalCursor,
        });

      expect(historicalItems).toStrictEqual([]);

      // A historical cursor used without the connection
      // filter remains only a position in grant-ID order.
      const resumedItems =
        await collectProductionGrowthPages(first, {
          limit: 2,
          afterId: historicalCursor,
        });

      expect(
        resumedItems.map((item) => item.grantId),
      ).toStrictEqual(
        expectedConnectedIds.filter(
          (id) => id > historicalCursor,
        ),
      );

      const survivingItems =
        await collectProductionGrowthPages(first, {
          limit: 2,
          connectionId: secondConnection.connectionId,
        });

      expect(
        survivingItems.map((item) => item.grantId),
      ).toStrictEqual(expectedConnectedIds);

      // Direct retrieval must enforce the same isolation.
      for (const fixture of disconnectedFixtures) {
        await expect(
          fixture.retrieve(),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
      }

      for (const fixture of connectedFixtures) {
        await expect(
          fixture.retrieve(),
        ).resolves.toMatchObject({
          grantId: fixture.grant.id,
          connectionId: secondConnection.connectionId,
        });
      }

      // Both owners retain canonical discovery access.
      for (const fixtures of [
        disconnectedFixtures,
        connectedFixtures,
      ]) {
        const ownerFixture = fixtures[0];

        const ownerPage =
          await ownerFixture.dependencies.resources.discoverOwnedResources(
            "growth",
            resourceType,
            {
              ownerUserId: ownerFixture.owner.uid,
              limit: 100,
            },
          );

        expect(
          ownerPage.items.map(
            (item) => item.reference.resourceId,
          ),
        ).toStrictEqual(
          fixtures.map(
            (fixture) => fixture.entityId,
          ).sort(),
        );

        expect(ownerPage.nextCursor).toBeNull();

        expect(
          ownerPage.items.every(
            (item) => item.archived === false,
          ),
        ).toBe(true);
      }

      // Replaying disconnection must not affect the
      // recipient's other active connection.
      await disconnectProductionGrowthConnection(
        first,
        first.recipient.uid,
      );

      const finalConnection =
        await readTestConnection(
          secondConnection.connectionId,
        );

      expect(finalConnection).toStrictEqual(
        survivingConnection,
      );

      const finalItems =
        await collectProductionGrowthPages(first, {
          limit: 2,
        });

      expect(
        finalItems.map((item) => item.grantId),
      ).toStrictEqual(expectedConnectedIds);

      // Connection invalidation must not rewrite any
      // historical grants or canonical Growth records.
      for (
        let index = 0;
        index < allFixtures.length;
        index += 1
      ) {
        expect(
          await readProductionGrowthGrant(
            allFixtures[index],
          ),
        ).toStrictEqual(grantsBefore[index]);

        expect(
          (
            await canonicalBefore[index].reference.get()
          ).data(),
        ).toStrictEqual(
          canonicalBefore[index].canonical,
        );
      }
    }, 30_000);
  }
});

describe("production Growth mixed pagination invalidation", () => {
  for (const resourceType of productionGrowthResourceTypes) {
    it(`preserves ${resourceType} cursor continuity across mixed resource and grant invalidation`, async () => {
      const fixtures =
        await createProductionGrowthPaginationFixtures(
          resourceType,
          8,
        );

      const ordered = [...fixtures].sort(
        (left, right) =>
          left.grant.id < right.grant.id
            ? -1
            : left.grant.id > right.grant.id
              ? 1
              : 0,
      );

      const first = ordered[0];

      const originalGrantIds = ordered.map(
        (fixture) => fixture.grant.id,
      );

      const canonicalBefore = await Promise.all(
        ordered.map(readProductionGrowthCanonical),
      );

      const grantsBefore = await Promise.all(
        ordered.map(readProductionGrowthGrant),
      );

      expect(new Set(originalGrantIds).size).toBe(8);

      // Obtain genuine cursors before changing authorization.
      const firstPage = await listProductionGrowthPage(
        first,
        { limit: 2 },
      );

      expect(
        firstPage.items.map((item) => item.grantId),
      ).toStrictEqual(originalGrantIds.slice(0, 2));

      expect(firstPage.nextCursor).toBe(
        originalGrantIds[1],
      );

      const secondPage = await listProductionGrowthPage(
        first,
        {
          limit: 2,
          afterId: originalGrantIds[1],
        },
      );

      expect(
        secondPage.items.map((item) => item.grantId),
      ).toStrictEqual(originalGrantIds.slice(2, 4));

      expect(secondPage.nextCursor).toBe(
        originalGrantIds[3],
      );

      // Invalidate resources and grants at different
      // positions, including both issued cursor boundaries.
      const revokedIndexes = [1, 5];
      const archivedIndexes = [3, 5, 7];

      const revokedGrants = new Map<
        string,
        Awaited<ReturnType<typeof revokeProductionGrowthGrant>>
      >();

      for (const index of revokedIndexes) {
        const fixture = ordered[index];

        const revoked =
          await revokeProductionGrowthGrant(fixture);

        expect(revoked).toMatchObject({
          id: fixture.grant.id,
          status: "revoked",
          revision: fixture.grant.revision + 1,
        });

        revokedGrants.set(
          fixture.grant.id,
          revoked,
        );
      }

      for (const index of archivedIndexes) {
        await mutateProductionGrowthLifecycle(
          ordered[index],
          "archive",
        );
      }

      const invalidatedIndexes = new Set([
        ...revokedIndexes,
        ...archivedIndexes,
      ]);

      const expectedVisibleIds =
        originalGrantIds.filter(
          (_, index) => !invalidatedIndexes.has(index),
        );

      expect(expectedVisibleIds).toHaveLength(4);

      const canonicalAfterInvalidation =
        await Promise.all(
          ordered.map(readProductionGrowthCanonical),
        );

      // Direct retrieval must enforce the combined state.
      for (
        let index = 0;
        index < ordered.length;
        index += 1
      ) {
        const fixture = ordered[index];

        if (invalidatedIndexes.has(index)) {
          await expect(
            fixture.retrieve(),
          ).rejects.toMatchObject({
            code: "NOT_FOUND",
          });
        } else {
          await expect(
            fixture.retrieve(),
          ).resolves.toMatchObject({
            grantId: fixture.grant.id,
          });
        }

        expect(
          await readProductionGrowthGrant(fixture),
        ).toStrictEqual(
          revokedGrants.get(fixture.grant.id) ??
            grantsBefore[index],
        );
      }

      // Fresh pagination must return exactly the currently
      // authorized result set.
      for (const limit of [1, 2, 3, 25]) {
        const items =
          await collectProductionGrowthPages(first, {
            limit,
          });

        expect(
          items.map((item) => item.grantId),
        ).toStrictEqual(expectedVisibleIds);
      }

      // Previously issued cursors must remain positional.
      // They must never restore historical authorization.
      for (const cursor of [
        originalGrantIds[1],
        originalGrantIds[3],
      ]) {
        const resumedItems =
          await collectProductionGrowthPages(first, {
            limit: 2,
            afterId: cursor,
          });

        expect(
          resumedItems.map((item) => item.grantId),
        ).toStrictEqual(
          expectedVisibleIds.filter(
            (id) => id > cursor,
          ),
        );

        const filteredItems =
          await collectProductionGrowthPages(first, {
            limit: 2,
            afterId: cursor,
            connectionId:
              first.connection.connectionId,
          });

        expect(
          filteredItems.map((item) => item.grantId),
        ).toStrictEqual(
          expectedVisibleIds.filter(
            (id) => id > cursor,
          ),
        );
      }

      // Pagination must not modify invalidated records.
      for (
        let index = 0;
        index < ordered.length;
        index += 1
      ) {
        expect(
          (
            await canonicalAfterInvalidation[index]
              .reference.get()
          ).data(),
        ).toStrictEqual(
          canonicalAfterInvalidation[index].canonical,
        );

        expect(
          await readProductionGrowthGrant(
            ordered[index],
          ),
        ).toStrictEqual(
          revokedGrants.get(
            ordered[index].grant.id,
          ) ?? grantsBefore[index],
        );
      }

      // Restore a resource that has also been revoked.
      // Resource restoration must not override revocation.
      const doublyInvalidated = ordered[5];

      await mutateProductionGrowthLifecycle(
        doublyInvalidated,
        "restore",
      );

      const restoredCanonical =
        await readProductionGrowthCanonical(
          doublyInvalidated,
        );

      expect(
        restoredCanonical.canonical.archivedAt,
      ).toBeUndefined();

      expect(
        restoredCanonical.canonical.version,
      ).toBe(
        canonicalBefore[5].canonical.version + 2,
      );

      await expect(
        doublyInvalidated.retrieve(),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      const afterPartialRestore =
        await collectProductionGrowthPages(first, {
          limit: 2,
        });

      expect(
        afterPartialRestore.map(
          (item) => item.grantId,
        ),
      ).toStrictEqual(expectedVisibleIds);

      expect(
        await readProductionGrowthGrant(
          doublyInvalidated,
        ),
      ).toStrictEqual(
        revokedGrants.get(
          doublyInvalidated.grant.id,
        ),
      );

      // Restore an archived resource whose grant
      // has remained active.
      const archivedCursorFixture = ordered[3];

      await mutateProductionGrowthLifecycle(
        archivedCursorFixture,
        "restore",
      );

      const expectedRestoredIds = [
        ...expectedVisibleIds,
        archivedCursorFixture.grant.id,
      ].sort();

      const afterRestore =
        await collectProductionGrowthPages(first, {
          limit: 2,
        });

      expect(
        afterRestore.map((item) => item.grantId),
      ).toStrictEqual(expectedRestoredIds);

      // Restoring the resource at a cursor boundary
      // must not cause it to be returned after itself.
      const afterRestoredCursor =
        await collectProductionGrowthPages(first, {
          limit: 2,
          afterId: originalGrantIds[3],
        });

      expect(
        afterRestoredCursor.map(
          (item) => item.grantId,
        ),
      ).toStrictEqual(
        expectedRestoredIds.filter(
          (id) => id > originalGrantIds[3],
        ),
      );

      // Explicit resharing is required to restore access
      // to the previously revoked and archived resource.
      const revoked = revokedGrants.get(
        doublyInvalidated.grant.id,
      );

      if (!revoked) {
        throw new Error(
          "Expected a persisted revoked grant.",
        );
      }

      const { reshareOwnedGrant } = await import(
        "../sharing/sharingGrantMutations"
      );

      const reshared = await reshareOwnedGrant(
        doublyInvalidated.owner.uid,
        {
          grantId: revoked.id,
          expectedRevision: revoked.revision,
          mode: "shared",
          capabilities: [],
        },
        doublyInvalidated.dependencies.resources,
      );

      expect(reshared).toMatchObject({
        id: revoked.id,
        status: "active",
        revision: revoked.revision + 1,
        resource: doublyInvalidated.resource,
      });

      const expectedFinalIds = [
        ...expectedRestoredIds,
        reshared.id,
      ].sort();

      const finalCanonical = await Promise.all(
        ordered.map(readProductionGrowthCanonical),
      );

      for (const limit of [1, 2, 3, 25]) {
        const items =
          await collectProductionGrowthPages(first, {
            limit,
          });

        expect(
          items.map((item) => item.grantId),
        ).toStrictEqual(expectedFinalIds);
      }

      // Unrelated invalidations must remain effective.
      for (const index of [1, 7]) {
        await expect(
          ordered[index].retrieve(),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
      }

      // Owner discovery retains all canonical resources.
      const ownerPage =
        await first.dependencies.resources.discoverOwnedResources(
          "growth",
          resourceType,
          {
            ownerUserId: first.owner.uid,
            limit: 100,
          },
        );

      expect(ownerPage.items).toHaveLength(8);
      expect(ownerPage.nextCursor).toBeNull();

      expect(
        ownerPage.items.map(
          (item) => item.reference.resourceId,
        ),
      ).toStrictEqual(
        ordered.map(
          (fixture) => fixture.entityId,
        ).sort(),
      );

      expect(
        ownerPage.items
          .filter((item) => item.archived)
          .map((item) => item.reference.resourceId),
      ).toStrictEqual([ordered[7].entityId]);

      // Verify final canonical and persisted grant integrity.
      for (
        let index = 0;
        index < ordered.length;
        index += 1
      ) {
        const fixture = ordered[index];
        const canonical = finalCanonical[index].canonical;

        const expectedVersionIncrease =
          index === 3 || index === 5
            ? 2
            : index === 7
              ? 1
              : 0;

        expect(canonical.version).toBe(
          canonicalBefore[index].canonical.version +
            expectedVersionIncrease,
        );

        expect(canonical.title).toBe(
          canonicalBefore[index].canonical.title,
        );

        expect(canonical.description).toBe(
          canonicalBefore[index].canonical.description,
        );

        expect(
          (
            await finalCanonical[index].reference.get()
          ).data(),
        ).toStrictEqual(canonical);

        const expectedGrant =
          index === 5
            ? reshared
            : revokedGrants.get(fixture.grant.id) ??
              grantsBefore[index];

        expect(
          await readProductionGrowthGrant(fixture),
        ).toStrictEqual(expectedGrant);

        if (expectedFinalIds.includes(fixture.grant.id)) {
          await expect(
            fixture.retrieve(),
          ).resolves.toMatchObject({
            grantId: fixture.grant.id,
          });
        }
      }
    }, 30_000);
  }
});

/* =========================================================
   Production Growth canonical parent integrity
========================================================= */

describe("production Growth canonical parent integrity", () => {
  describe.each(productionGrowthResourceTypes)(
    "%s canonical integrity",
    (resourceType) => {
      it("rejects shared retrieval when the canonical parent is missing", async () => {
        const fixture =
          await createProductionGrowthFixture(resourceType);

        const { reference } =
          await readProductionGrowthCanonical(fixture);

        const { relationshipSharingGrantAdminRef } =
          await import(
            "@/lib/firebase/relationshipAdminReferences"
          );

        const grantReference =
          relationshipSharingGrantAdminRef(fixture.grant.id);

        const grantBefore = await grantReference.get();

        const valid = await fixture.retrieve();

        expect(valid.resource).toEqual(fixture.resource);

        await reference.delete();

        await expect(
          fixture.retrieve(),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });

        expect(
          (await reference.get()).exists,
        ).toBe(false);

        const grantAfter = await grantReference.get();

        expect(grantAfter.data()).toStrictEqual(
          grantBefore.data(),
        );

        expect(grantAfter.updateTime).toEqual(
          grantBefore.updateTime,
        );
      }, 30_000);

      const corruptionCases = [
        {
          label: "mismatched canonical ownership",
          patch: () => ({
            userId: randomUUID(),
          }),
        },
        {
          label: "mismatched canonical document identity",
          patch: () => ({
            id: randomUUID(),
          }),
        },
        {
          label: "malformed canonical title",
          patch: () => ({
            title: 12345,
          }),
        },
        {
          label: "invalid canonical version",
          patch: () => ({
            version: -1,
          }),
        },
      ];

      for (const corruption of corruptionCases) {
        it(`rejects ${corruption.label} without modifying stored state`, async () => {
          const fixture =
            await createProductionGrowthFixture(resourceType);

          const { reference, canonical } =
            await readProductionGrowthCanonical(fixture);

          const { relationshipSharingGrantAdminRef } =
            await import(
              "@/lib/firebase/relationshipAdminReferences"
            );

          const grantReference =
            relationshipSharingGrantAdminRef(
              fixture.grant.id,
            );

          const valid = await fixture.retrieve();

          expect(valid.resource).toEqual(
            fixture.resource,
          );

          expect(valid.content).toStrictEqual(
            expectedProductionGrowthProjection(
              resourceType,
              canonical,
            ),
          );

          const grantBefore = await grantReference.get();

          const corrupted = {
            ...canonical,
            ...corruption.patch(),
          };

          await reference.set(corrupted);

          const corruptedBefore = await reference.get();

          expect(corruptedBefore.data()).toStrictEqual(
            corrupted,
          );

          await expect(
            fixture.retrieve(),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          const corruptedAfter = await reference.get();

          expect(corruptedAfter.data()).toStrictEqual(
            corruptedBefore.data(),
          );

          expect(corruptedAfter.updateTime).toEqual(
            corruptedBefore.updateTime,
          );

          const grantAfter = await grantReference.get();

          expect(grantAfter.data()).toStrictEqual(
            grantBefore.data(),
          );

          expect(grantAfter.updateTime).toEqual(
            grantBefore.updateTime,
          );
        }, 30_000);
      }
    },
  );
});

/* =========================================================
   Production Growth Learning canonical child integrity
========================================================= */

async function createProductionLearningCorruptionFixture() {
  const fixture =
    await createProductionGrowthFixture("learning-item");

  const { executeGrowthLearningMutation } = await import(
    "@/features/growth/server/learning/executeMutation"
  );

  const { growthAdminDocument } = await import(
    "@/lib/firebase/growthAdminReferences"
  );

  const { relationshipSharingGrantAdminRef } = await import(
    "@/lib/firebase/relationshipAdminReferences"
  );

  const mutate = (
    operationType: string,
    payload: object,
  ) =>
    executeGrowthLearningMutation(
      {
        userId: fixture.owner.uid,
        request: {
          operationId: randomUUID(),
          operationType,
          payload,
        },
      },
      {
        database: fixture.database,
        createTimestamp: () => new Date().toISOString(),
      },
    );

  const first = await mutate("learning.createUnit", {
    learningItemId: fixture.entityId,
    title: "First canonical unit",
    order: 0,
  });

  const second = await mutate("learning.createUnit", {
    learningItemId: fixture.entityId,
    title: "Second canonical unit",
    order: 1,
  });

  const initial =
    await readProductionGrowthCanonical(fixture);

  await mutate("learning.setProgressMode", {
    entityId: fixture.entityId,
    expectedVersion: initial.canonical.version,
    progressMode: "units",
  });

  await mutate("learning.updateUnit", {
    entityId: first.entityId,
    expectedVersion: first.version,
    changes: {
      status: "completed",
    },
  });

  const parent =
    await readProductionGrowthCanonical(fixture);

  const firstReference = growthAdminDocument(
    fixture.database,
    fixture.owner.uid,
    COLLECTIONS.GROWTH_LEARNING_UNITS,
    first.entityId,
  );

  const secondReference = growthAdminDocument(
    fixture.database,
    fixture.owner.uid,
    COLLECTIONS.GROWTH_LEARNING_UNITS,
    second.entityId,
  );

  const firstCanonical =
    (await firstReference.get()).data();

  const secondCanonical =
    (await secondReference.get()).data();

  if (!firstCanonical || !secondCanonical) {
    throw new Error(
      "Expected canonical Learning unit documents.",
    );
  }

  const grantReference =
    relationshipSharingGrantAdminRef(fixture.grant.id);

  const valid = await fixture.retrieve();

  expect(valid.content).toMatchObject({
    progress: {
      progressMode: "units",
      totalUnits: 2,
      completedUnits: 1,
      progressBasisPoints: 5000,
    },
    units: {
      items: [
        {
          id: first.entityId,
          status: "completed",
        },
        {
          id: second.entityId,
          status: "not-started",
        },
      ],
    },
  });

  const unaffected =
    await createProductionGrowthFixture("learning-item");

  const unaffectedBefore = await unaffected.retrieve();

  return {
    fixture,
    parent,
    firstReference,
    secondReference,
    firstCanonical,
    secondCanonical,
    grantReference,
    unaffected,
    unaffectedBefore,
  };
}

type ProductionLearningCorruptionFixture = Awaited<
  ReturnType<typeof createProductionLearningCorruptionFixture>
>;

async function assertProductionLearningCorruptionIsolation(
  setup: ProductionLearningCorruptionFixture,
) {
  const references = [
    setup.parent.reference,
    setup.firstReference,
    setup.secondReference,
    setup.grantReference,
  ];

  const before = await Promise.all(
    references.map((reference) => reference.get()),
  );

  await expect(
    setup.fixture.retrieve(),
  ).rejects.toMatchObject({
    code: "INTEGRITY_ERROR",
  });

  const after = await Promise.all(
    references.map((reference) => reference.get()),
  );

  for (let index = 0; index < before.length; index++) {
    expect(after[index].exists).toBe(
      before[index].exists,
    );

    expect(after[index].data()).toStrictEqual(
      before[index].data(),
    );

    expect(after[index].updateTime).toEqual(
      before[index].updateTime,
    );
  }

  const unaffectedAfter =
    await setup.unaffected.retrieve();

  expect(unaffectedAfter.resource).toStrictEqual(
    setup.unaffectedBefore.resource,
  );

  expect(unaffectedAfter.content).toStrictEqual(
    setup.unaffectedBefore.content,
  );
}

describe("production Growth Learning canonical child integrity", () => {
  const childCorruptions = [
    {
      label: "incorrect child ownership",
      patch: () => ({
        userId: randomUUID(),
      }),
    },
    {
      label: "incorrect child document identity",
      patch: () => ({
        id: randomUUID(),
      }),
    },
    {
      label: "incorrect parent association",
      patch: () => ({
        learningItemId: randomUUID(),
      }),
    },
    {
      label: "malformed child title",
      patch: () => ({
        title: 12345,
      }),
    },
    {
      label: "invalid child version",
      patch: () => ({
        version: -1,
      }),
    },
    {
      label: "unexpected canonical field",
      patch: () => ({
        unexpectedPrivateField: randomUUID(),
      }),
    },
    {
      label: "invalid completion timestamp",
      patch: () => ({
        completedAt: "invalid-timestamp",
      }),
    },
  ];

  for (const corruption of childCorruptions) {
    it(`rejects ${corruption.label} without modifying stored state`, async () => {
      const setup =
        await createProductionLearningCorruptionFixture();

      await setup.firstReference.set({
        ...setup.firstCanonical,
        ...corruption.patch(),
      });

      await assertProductionLearningCorruptionIsolation(
        setup,
      );
    }, 30_000);
  }

  it("rejects a missing canonical unit implied by stored totals", async () => {
    const setup =
      await createProductionLearningCorruptionFixture();

    await setup.firstReference.delete();

    await assertProductionLearningCorruptionIsolation(
      setup,
    );

    expect(
      (await setup.firstReference.get()).exists,
    ).toBe(false);
  }, 30_000);

  it("rejects an unexpected canonical unit absent from stored totals", async () => {
    const setup =
      await createProductionLearningCorruptionFixture();

    const extraId = randomUUID();

    const extraReference =
      setup.secondReference.parent.doc(extraId);

    await extraReference.set({
      ...setup.secondCanonical,
      id: extraId,
      title: "Unexpected canonical unit",
      order: 2,
    });

    const extraBefore = await extraReference.get();

    await assertProductionLearningCorruptionIsolation(
      setup,
    );

    const extraAfter = await extraReference.get();

    expect(extraAfter.data()).toStrictEqual(
      extraBefore.data(),
    );

    expect(extraAfter.updateTime).toEqual(
      extraBefore.updateTime,
    );
  }, 30_000);

  it("rejects schema-valid but inconsistent total unit counts", async () => {
    const setup =
      await createProductionLearningCorruptionFixture();

    const { growthLearningItemSchema } = await import(
      "@/lib/validation/growth/learning"
    );

    const corrupted = {
      ...setup.parent.canonical,
      totalUnits: 4,
      completedUnits: 1,
      progressBasisPoints: 2500,
    };

    expect(
      growthLearningItemSchema.safeParse(corrupted).success,
    ).toBe(true);

    await setup.parent.reference.set(corrupted);

    await assertProductionLearningCorruptionIsolation(
      setup,
    );
  }, 30_000);

  it("rejects inconsistent completed unit counts in manual progress mode", async () => {
    const setup =
      await createProductionLearningCorruptionFixture();

    const { growthLearningItemSchema } = await import(
      "@/lib/validation/growth/learning"
    );

    const corrupted = {
      ...setup.parent.canonical,
      progressMode: "manual",
      completedUnits: 0,
    };

    expect(
      growthLearningItemSchema.safeParse(corrupted).success,
    ).toBe(true);

    await setup.parent.reference.set(corrupted);

    await assertProductionLearningCorruptionIsolation(
      setup,
    );
  }, 30_000);

  it("rejects internally consistent but inaccurate unit-derived progress", async () => {
    const setup =
      await createProductionLearningCorruptionFixture();

    const { growthLearningItemSchema } = await import(
      "@/lib/validation/growth/learning"
    );

    const corrupted = {
      ...setup.parent.canonical,
      completedUnits: 0,
      progressBasisPoints: 0,
    };

    expect(
      growthLearningItemSchema.safeParse(corrupted).success,
    ).toBe(true);

    await setup.parent.reference.set(corrupted);

    await assertProductionLearningCorruptionIsolation(
      setup,
    );
  }, 30_000);
});

/* =========================================================
   Production Growth Development Path canonical integrity
========================================================= */

async function createProductionPathCorruptionFixture() {
  const fixture =
    await createProductionGrowthFixture("path");

  const { executeGrowthPathMutation } = await import(
    "@/features/growth/server/paths/executeMutation"
  );

  const {
    growthAdminDocument,
    growthAdminCollection,
  } = await import(
    "@/lib/firebase/growthAdminReferences"
  );

  const { relationshipSharingGrantAdminRef } = await import(
    "@/lib/firebase/relationshipAdminReferences"
  );

  const mutate = (
    operationType: string,
    payload: object,
  ) =>
    executeGrowthPathMutation(
      {
        userId: fixture.owner.uid,
        request: {
          operationId: randomUUID(),
          operationType,
          payload,
        },
      },
      {
        database: fixture.database,
        createTimestamp: () => new Date().toISOString(),
      },
    );

  const createStep = async (title: string) => {
    const { canonical } =
      await readProductionGrowthCanonical(fixture);

    return mutate("path.createStep", {
      pathId: fixture.entityId,
      expectedPathVersion: canonical.version,
      title,
    });
  };

  const first = await createStep("First canonical step");
  const second = await createStep("Second canonical step");

  const firstReference = growthAdminDocument(
    fixture.database,
    fixture.owner.uid,
    COLLECTIONS.GROWTH_PATH_STEPS,
    first.entityId,
  );

  const secondReference = growthAdminDocument(
    fixture.database,
    fixture.owner.uid,
    COLLECTIONS.GROWTH_PATH_STEPS,
    second.entityId,
  );

  const firstCanonical =
    (await firstReference.get()).data();

  const secondCanonical =
    (await secondReference.get()).data();

  if (!firstCanonical || !secondCanonical) {
    throw new Error(
      "Expected canonical Development Path steps.",
    );
  }

  const parent =
    await readProductionGrowthCanonical(fixture);

  const historyCollection = growthAdminCollection(
    fixture.database,
    fixture.owner.uid,
    COLLECTIONS.GROWTH_PATH_EVENTS,
  );

  const history = await historyCollection
    .where("entityId", "==", fixture.entityId)
    .get();

  const events = [...history.docs].sort(
    (left, right) =>
      left.data().sequence - right.data().sequence,
  );

  expect(events).toHaveLength(3);

  const grantReference =
    relationshipSharingGrantAdminRef(fixture.grant.id);

  const valid = await fixture.retrieve();

  expect(valid.content).toMatchObject({
    progress: {
      totalSteps: 2,
      completedSteps: 0,
      progressBasisPoints: 0,
    },
    steps: {
      items: [
        { id: first.entityId },
        { id: second.entityId },
      ],
      hasMore: false,
    },
  });

  const unaffected =
    await createProductionGrowthFixture("path");

  const unaffectedBefore = await unaffected.retrieve();

  return {
    fixture,
    parent,
    firstReference,
    secondReference,
    firstCanonical,
    secondCanonical,
    events,
    historyCollection,
    grantReference,
    unaffected,
    unaffectedBefore,
    valid,
  };
}

type ProductionPathCorruptionFixture = Awaited<
  ReturnType<typeof createProductionPathCorruptionFixture>
>;

async function assertProductionPathCorruptionIsolation(
  setup: ProductionPathCorruptionFixture,
) {
  const references = [
    setup.parent.reference,
    setup.firstReference,
    setup.secondReference,
    setup.grantReference,
    ...setup.events.map((event) => event.ref),
  ];

  const before = await Promise.all(
    references.map((reference) => reference.get()),
  );

  const historyBefore = await setup.historyCollection
    .where("entityId", "==", setup.fixture.entityId)
    .get();

  await expect(
    setup.fixture.retrieve(),
  ).rejects.toMatchObject({
    code: "INTEGRITY_ERROR",
  });

  const after = await Promise.all(
    references.map((reference) => reference.get()),
  );

  for (let index = 0; index < before.length; index++) {
    expect(after[index].exists).toBe(
      before[index].exists,
    );

    expect(after[index].data()).toStrictEqual(
      before[index].data(),
    );

    expect(after[index].updateTime).toEqual(
      before[index].updateTime,
    );
  }

  const historyAfter = await setup.historyCollection
    .where("entityId", "==", setup.fixture.entityId)
    .get();

  expect(
    historyAfter.docs.map((document) => ({
      id: document.id,
      data: document.data(),
      updateTime: document.updateTime,
    })),
  ).toStrictEqual(
    historyBefore.docs.map((document) => ({
      id: document.id,
      data: document.data(),
      updateTime: document.updateTime,
    })),
  );

  const unaffectedAfter =
    await setup.unaffected.retrieve();

  expect(unaffectedAfter.resource).toStrictEqual(
    setup.unaffectedBefore.resource,
  );

  expect(unaffectedAfter.content).toStrictEqual(
    setup.unaffectedBefore.content,
  );
}

describe("production Growth Path canonical step integrity", () => {
  const corruptions = [
    {
      label: "incorrect step ownership",
      patch: () => ({
        userId: randomUUID(),
      }),
    },
    {
      label: "incorrect step document identity",
      patch: () => ({
        id: randomUUID(),
      }),
    },
    {
      label: "incorrect parent association",
      patch: () => ({
        pathId: randomUUID(),
      }),
    },
    {
      label: "malformed step title",
      patch: () => ({
        title: 12345,
      }),
    },
    {
      label: "invalid step version",
      patch: () => ({
        version: -1,
      }),
    },
    {
      label: "unexpected canonical step field",
      patch: () => ({
        unexpectedPrivateField: randomUUID(),
      }),
    },
    {
      label: "invalid step completion timestamp",
      patch: () => ({
        completedAt: "invalid-timestamp",
      }),
    },
  ];

  for (const corruption of corruptions) {
    it(`rejects ${corruption.label} without modifying stored state`, async () => {
      const setup =
        await createProductionPathCorruptionFixture();

      await setup.firstReference.set({
        ...setup.firstCanonical,
        ...corruption.patch(),
      });

      await assertProductionPathCorruptionIsolation(
        setup,
      );
    }, 30_000);
  }

  it("rejects missing canonical steps", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    await setup.firstReference.delete();

    await assertProductionPathCorruptionIsolation(
      setup,
    );

    expect(
      (await setup.firstReference.get()).exists,
    ).toBe(false);
  }, 30_000);

  it("rejects unexpected canonical steps", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    const extraId = randomUUID();

    const extraReference =
      setup.secondReference.parent.doc(extraId);

    await extraReference.set({
      ...setup.secondCanonical,
      id: extraId,
      title: "Unexpected canonical step",
      order: Math.max(
        setup.firstCanonical.order,
        setup.secondCanonical.order,
      ) + 1,
    });

    const before = await extraReference.get();

    await assertProductionPathCorruptionIsolation(
      setup,
    );

    const after = await extraReference.get();

    expect(after.data()).toStrictEqual(before.data());
    expect(after.updateTime).toEqual(before.updateTime);
  }, 30_000);

  it("rejects duplicate active step ordering", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    await setup.secondReference.set({
      ...setup.secondCanonical,
      order: setup.firstCanonical.order,
    });

    await assertProductionPathCorruptionIsolation(
      setup,
    );
  }, 30_000);

  it("rejects missing step dependencies", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    await setup.firstReference.set({
      ...setup.firstCanonical,
      dependencyIds: [randomUUID()],
    });

    await assertProductionPathCorruptionIsolation(
      setup,
    );
  }, 30_000);

  it("rejects circular step dependencies", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    const batch = setup.fixture.database.batch();

    batch.set(setup.firstReference, {
      ...setup.firstCanonical,
      dependencyIds: [setup.secondReference.id],
    });

    batch.set(setup.secondReference, {
      ...setup.secondCanonical,
      dependencyIds: [setup.firstReference.id],
    });

    await batch.commit();

    await assertProductionPathCorruptionIsolation(
      setup,
    );
  }, 30_000);

  it("rejects schema-valid but inconsistent aggregate step counts", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    const { growthPathSchema } = await import(
      "@/lib/validation/growth/paths"
    );

    const corrupted = {
      ...setup.parent.canonical,
      totalSteps: 3,
    };

    expect(
      growthPathSchema.safeParse(corrupted).success,
    ).toBe(true);

    await setup.parent.reference.set(corrupted);

    await assertProductionPathCorruptionIsolation(
      setup,
    );
  }, 30_000);
});

/* =========================================================
   Production Growth Development Path historical integrity
========================================================= */

async function assertProductionPathCanonicalAggregateValid(
  setup: ProductionPathCorruptionFixture,
) {
  const {
    growthPathSchema,
    growthPathStepSchema,
  } = await import(
    "@/lib/validation/growth/paths"
  );

  const {
    assertGrowthPathAggregateIntegrity,
  } = await import(
    "@/features/growth/server/paths/pathAggregateIntegrity"
  );

  const path = growthPathSchema.parse(
    (await setup.parent.reference.get()).data(),
  );

  const steps = await Promise.all(
    [
      setup.firstReference,
      setup.secondReference,
    ].map(async (reference) => ({
      reference,
      entity: growthPathStepSchema.parse(
        (await reference.get()).data(),
      ),
    })),
  );

  expect(() =>
    assertGrowthPathAggregateIntegrity(
      {
        path: {
          entity: path,
          reference: setup.parent.reference,
        },
        steps,
      },
      {
        userId: setup.fixture.owner.uid,
        pathId: setup.fixture.entityId,
      },
    ),
  ).not.toThrow();

  return {
    path,
    steps: steps.map(({ entity }) => entity),
  };
}

describe("production Growth Path historical integrity", () => {
  const corruptions = [
    {
      label: "incorrect historical event ownership",
      patch: () => ({
        userId: randomUUID(),
      }),
      schemaValid: true,
    },
    {
      label: "incorrect historical document identity",
      patch: () => ({
        id: randomUUID(),
      }),
      schemaValid: true,
    },
    {
      label: "incorrect historical parent association",
      patch: () => ({
        entityId: randomUUID(),
      }),
      schemaValid: true,
    },
    {
      label: "malformed historical operation identifier",
      patch: () => ({
        operationId: 12345,
      }),
      schemaValid: false,
    },
    {
      label: "invalid historical event sequence",
      patch: () => ({
        sequence: -1,
      }),
      schemaValid: false,
    },
    {
      label: "discontinuous historical event sequence",
      patch: () => ({
        sequence: 10,
      }),
      schemaValid: true,
    },
    {
      label: "unexpected private historical field",
      patch: () => ({
        unexpectedPrivateField: randomUUID(),
      }),
      schemaValid: false,
    },
    {
      label: "unsupported historical event type",
      patch: () => ({
        type: "unsupported-event",
      }),
      schemaValid: false,
    },
  ];

  for (const corruption of corruptions) {
    it(`rejects ${corruption.label}`, async () => {
      const setup =
        await createProductionPathCorruptionFixture();

      const { growthPathEventSchema } = await import(
        "@/lib/validation/growth/pathEvents"
      );

      const event = setup.events[1];

      const corrupted = {
        ...event.data(),
        ...corruption.patch(),
      };

      expect(
        growthPathEventSchema.safeParse(corrupted).success,
      ).toBe(corruption.schemaValid);

      await event.ref.set(corrupted);

      await assertProductionPathCanonicalAggregateValid(
        setup,
      );

      await assertProductionPathCorruptionIsolation(
        setup,
      );
    }, 30_000);
  }

  it("rejects duplicate historical event sequences", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    const { growthPathEventSchema } = await import(
      "@/lib/validation/growth/pathEvents"
    );

    const corrupted = {
      ...setup.events[2].data(),
      sequence: setup.events[1].data().sequence,
    };

    expect(
      growthPathEventSchema.safeParse(corrupted).success,
    ).toBe(true);

    await setup.events[2].ref.set(corrupted);

    await assertProductionPathCanonicalAggregateValid(
      setup,
    );

    await assertProductionPathCorruptionIsolation(
      setup,
    );
  }, 30_000);

  it("rejects duplicate historical operation identifiers", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    const { growthPathEventSchema } = await import(
      "@/lib/validation/growth/pathEvents"
    );

    const corrupted = {
      ...setup.events[2].data(),
      operationId:
        setup.events[1].data().operationId,
    };

    expect(
      growthPathEventSchema.safeParse(corrupted).success,
    ).toBe(true);

    await setup.events[2].ref.set(corrupted);

    await assertProductionPathCanonicalAggregateValid(
      setup,
    );

    await assertProductionPathCorruptionIsolation(
      setup,
    );
  }, 30_000);

  for (const missing of [
    { index: 0, label: "creation" },
    { index: 1, label: "intermediate" },
    { index: 2, label: "latest" },
  ]) {
    it(`rejects missing ${missing.label} historical events`, async () => {
      const setup =
        await createProductionPathCorruptionFixture();

      const reference =
        setup.events[missing.index].ref;

      await reference.delete();

      await assertProductionPathCanonicalAggregateValid(
        setup,
      );

      await assertProductionPathCorruptionIsolation(
        setup,
      );

      expect(
        (await reference.get()).exists,
      ).toBe(false);
    }, 30_000);
  }

  it("rejects unexpected schema-valid historical events", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    const { growthPathEventSchema } = await import(
      "@/lib/validation/growth/pathEvents"
    );

    const id = randomUUID();

    const reference =
      setup.historyCollection.doc(id);

    const extra = {
      ...setup.events[2].data(),
      id,
      operationId: randomUUID(),
      sequence: 4,
    };

    expect(
      growthPathEventSchema.safeParse(extra).success,
    ).toBe(true);

    await reference.set(extra);

    const before = await reference.get();

    await assertProductionPathCanonicalAggregateValid(
      setup,
    );

    await assertProductionPathCorruptionIsolation(
      setup,
    );

    const after = await reference.get();

    expect(after.data()).toStrictEqual(before.data());
    expect(after.updateTime).toEqual(before.updateTime);
  }, 30_000);

  it("rejects aggregate-valid but historically divergent step ordering", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    await setup.firstReference.set({
      ...setup.firstCanonical,
      order: Math.max(
        setup.firstCanonical.order,
        setup.secondCanonical.order,
      ) + 10,
    });

    const { path, steps } =
      await assertProductionPathCanonicalAggregateValid(
        setup,
      );

    const { growthPathEventSchema } = await import(
      "@/lib/validation/growth/pathEvents"
    );

    const {
      assertGrowthPathHistoryContinuity,
      assertGrowthPathHistoryReconciliation,
    } = await import(
      "@/features/growth/shared/pathHistoryReconciliation"
    );

    const events = setup.events.map((event) =>
      growthPathEventSchema.parse(event.data()),
    );

    expect(() =>
      assertGrowthPathHistoryContinuity(path, events),
    ).not.toThrow();

    expect(() =>
      assertGrowthPathHistoryReconciliation(
        path,
        steps,
        events,
      ),
    ).toThrow();

    await assertProductionPathCorruptionIsolation(
      setup,
    );
  }, 30_000);

  it("rejects aggregate-valid but historically divergent step dependencies", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    await setup.secondReference.set({
      ...setup.secondCanonical,
      dependencyIds: [setup.firstReference.id],
    });

    const { path, steps } =
      await assertProductionPathCanonicalAggregateValid(
        setup,
      );

    const { growthPathEventSchema } = await import(
      "@/lib/validation/growth/pathEvents"
    );

    const {
      assertGrowthPathHistoryContinuity,
      assertGrowthPathHistoryReconciliation,
    } = await import(
      "@/features/growth/shared/pathHistoryReconciliation"
    );

    const events = setup.events.map((event) =>
      growthPathEventSchema.parse(event.data()),
    );

    expect(() =>
      assertGrowthPathHistoryContinuity(path, events),
    ).not.toThrow();

    expect(() =>
      assertGrowthPathHistoryReconciliation(
        path,
        steps,
        events,
      ),
    ).toThrow();

    await assertProductionPathCorruptionIsolation(
      setup,
    );
  }, 30_000);

  it("rejects schema-valid historical replay with duplicate step creation", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    const { growthPathEventSchema } = await import(
      "@/lib/validation/growth/pathEvents"
    );

    const {
      assertGrowthPathHistoryContinuity,
      assertGrowthPathHistoryReconciliation,
    } = await import(
      "@/features/growth/shared/pathHistoryReconciliation"
    );

    const corrupted = {
      ...setup.events[2].data(),
      stepId: setup.firstReference.id,
    };

    const parsed =
      growthPathEventSchema.parse(corrupted);

    await setup.events[2].ref.set(corrupted);

    const { path, steps } =
      await assertProductionPathCanonicalAggregateValid(
        setup,
      );

    const events = [
      growthPathEventSchema.parse(
        setup.events[0].data(),
      ),
      growthPathEventSchema.parse(
        setup.events[1].data(),
      ),
      parsed,
    ];

    expect(() =>
      assertGrowthPathHistoryContinuity(path, events),
    ).not.toThrow();

    expect(() =>
      assertGrowthPathHistoryReconciliation(
        path,
        steps,
        events,
      ),
    ).toThrow();

    await assertProductionPathCorruptionIsolation(
      setup,
    );
  }, 30_000);

  it("rejects schema-valid historical replay with invalid creation ordering", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    const { growthPathEventSchema } = await import(
      "@/lib/validation/growth/pathEvents"
    );

    const {
      assertGrowthPathHistoryContinuity,
      assertGrowthPathHistoryReconciliation,
    } = await import(
      "@/features/growth/shared/pathHistoryReconciliation"
    );

    const original = setup.events[2].data();

    const corrupted = {
      ...original,
      resultingStep: {
        ...original.resultingStep,
        order: original.resultingStep.order + 10,
      },
    };

    const parsed =
      growthPathEventSchema.parse(corrupted);

    await setup.events[2].ref.set(corrupted);

    const { path, steps } =
      await assertProductionPathCanonicalAggregateValid(
        setup,
      );

    const events = [
      growthPathEventSchema.parse(
        setup.events[0].data(),
      ),
      growthPathEventSchema.parse(
        setup.events[1].data(),
      ),
      parsed,
    ];

    expect(() =>
      assertGrowthPathHistoryContinuity(path, events),
    ).not.toThrow();

    expect(() =>
      assertGrowthPathHistoryReconciliation(
        path,
        steps,
        events,
      ),
    ).toThrow();

    await assertProductionPathCorruptionIsolation(
      setup,
    );
  }, 30_000);
});

/* =========================================================
   Production Growth owner discovery corruption integrity
========================================================= */

describe("production Growth owner discovery corruption integrity", () => {
  describe.each(productionGrowthResourceTypes)(
    "%s discovery corruption",
    (resourceType) => {
      const corruptionCases = [
        {
          label: "mismatched canonical ownership",
          patch: () => ({
            userId: randomUUID(),
          }),
        },
        {
          label: "mismatched canonical document identity",
          patch: () => ({
            id: randomUUID(),
          }),
        },
        {
          label: "malformed canonical title",
          patch: () => ({
            title: 12345,
          }),
        },
        {
          label: "invalid canonical version",
          patch: () => ({
            version: -1,
          }),
        },
      ];

      for (const corruption of corruptionCases) {
        it(`rejects ${corruption.label} without leaking or modifying resources`, async () => {
          const fixtures =
            await createProductionGrowthPaginationFixtures(
              resourceType,
              2,
            );

          const [corruptedFixture, validFixture] = fixtures;

          const unrelated =
            await createProductionGrowthFixture(resourceType);

          const discover = (
            ownerUserId: string,
          ) =>
            corruptedFixture.dependencies.resources.discoverOwnedResources(
              "growth",
              resourceType,
              {
                ownerUserId,
                limit: 10,
              },
            );

          const initialPage = await discover(
            corruptedFixture.owner.uid,
          );

          expect(initialPage.items).toHaveLength(2);
          expect(initialPage.nextCursor).toBeNull();

          const expectedIds = fixtures
            .map((fixture) => fixture.entityId)
            .sort();

          expect(
            initialPage.items.map(
              (item) => item.reference.resourceId,
            ),
          ).toStrictEqual(expectedIds);

          const unrelatedBefore = await discover(
            unrelated.owner.uid,
          );

          const validBefore =
            await validFixture.retrieve();

          const {
            reference,
            canonical,
          } = await readProductionGrowthCanonical(
            corruptedFixture,
          );

          const validCanonical =
            await readProductionGrowthCanonical(
              validFixture,
            );

          const unrelatedCanonical =
            await readProductionGrowthCanonical(
              unrelated,
            );

          const {
            relationshipSharingGrantAdminRef,
          } = await import(
            "@/lib/firebase/relationshipAdminReferences"
          );

          await reference.set({
            ...canonical,
            ...corruption.patch(),
          });

          const references = [
            reference,
            validCanonical.reference,
            unrelatedCanonical.reference,
            ...[
              corruptedFixture,
              validFixture,
              unrelated,
            ].map((fixture) =>
              relationshipSharingGrantAdminRef(
                fixture.grant.id,
              ),
            ),
          ];

          const before = await Promise.all(
            references.map((document) => document.get()),
          );

          // A corrupted canonical parent invalidates the page.
          // Discovery must not return a partial result.
          await expect(
            discover(corruptedFixture.owner.uid),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          // Repeated discovery must fail consistently.
          await expect(
            discover(corruptedFixture.owner.uid),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          // Shared access does not confer canonical ownership.
          expect(
            await discover(corruptedFixture.recipient.uid),
          ).toStrictEqual({
            items: [],
            nextCursor: null,
          });

          // An unrelated account remains independently usable.
          expect(
            await discover(unrelated.owner.uid),
          ).toStrictEqual(unrelatedBefore);

          expect(
            unrelatedBefore.items.map(
              (item) => item.reference,
            ),
          ).toStrictEqual([unrelated.resource]);

          // A valid neighboring resource remains accessible.
          const validAfter =
            await validFixture.retrieve();

          expect(validAfter.resource).toStrictEqual(
            validBefore.resource,
          );

          expect(validAfter.summary).toStrictEqual(
            validBefore.summary,
          );

          expect(validAfter.content).toStrictEqual(
            validBefore.content,
          );

          // Corruption must not bypass direct summary validation.
          await expect(
            corruptedFixture.database.runTransaction(
              (transaction) =>
                corruptedFixture.dependencies.resources.readOwnedSummary(
                  transaction,
                  corruptedFixture.resource,
                ),
            ),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          // Neither discovery nor retrieval may modify stored state.
          const after = await Promise.all(
            references.map((document) => document.get()),
          );

          for (
            let index = 0;
            index < before.length;
            index += 1
          ) {
            expect(after[index].exists).toBe(
              before[index].exists,
            );

            expect(after[index].data()).toStrictEqual(
              before[index].data(),
            );

            expect(after[index].updateTime).toEqual(
              before[index].updateTime,
            );
          }
        }, 30_000);
      }

      it("excludes a deleted canonical resource without losing valid neighbors", async () => {
        const fixtures =
          await createProductionGrowthPaginationFixtures(
            resourceType,
            3,
          );

        const [
          deletedFixture,
          firstValid,
          secondValid,
        ] = fixtures;

        const discover = (
          ownerUserId: string,
        ) =>
          deletedFixture.dependencies.resources.discoverOwnedResources(
            "growth",
            resourceType,
            {
              ownerUserId,
              limit: 10,
            },
          );

        const initialPage = await discover(
          deletedFixture.owner.uid,
        );

        expect(initialPage.items).toHaveLength(3);
        expect(initialPage.nextCursor).toBeNull();

        const canonicalDocuments = await Promise.all(
          fixtures.map(readProductionGrowthCanonical),
        );

        const {
          relationshipSharingGrantAdminRef,
        } = await import(
          "@/lib/firebase/relationshipAdminReferences"
        );

        await canonicalDocuments[0].reference.delete();

        const references = [
          ...canonicalDocuments.map(
            (document) => document.reference,
          ),
          ...fixtures.map((fixture) =>
            relationshipSharingGrantAdminRef(
              fixture.grant.id,
            ),
          ),
        ];

        const before = await Promise.all(
          references.map((reference) => reference.get()),
        );

        const expectedItems = initialPage.items.filter(
          (item) =>
            item.reference.resourceId !==
            deletedFixture.entityId,
        );

        const page = await discover(
          deletedFixture.owner.uid,
        );

        expect(page).toStrictEqual({
          items: expectedItems,
          nextCursor: null,
        });

        expect(page.items).toHaveLength(2);

        expect(
          await discover(deletedFixture.owner.uid),
        ).toStrictEqual(page);

        expect(
          await discover(deletedFixture.recipient.uid),
        ).toStrictEqual({
          items: [],
          nextCursor: null,
        });

        await expect(
          deletedFixture.database.runTransaction(
            (transaction) =>
              deletedFixture.dependencies.resources.readOwnedSummary(
                transaction,
                deletedFixture.resource,
              ),
          ),
        ).resolves.toBeNull();

        await expect(
          deletedFixture.retrieve(),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });

        for (const fixture of [firstValid, secondValid]) {
          await expect(
            fixture.retrieve(),
          ).resolves.toMatchObject({
            resource: fixture.resource,
            grantId: fixture.grant.id,
          });
        }

        const after = await Promise.all(
          references.map((reference) => reference.get()),
        );

        expect(after[0].exists).toBe(false);

        for (
          let index = 0;
          index < before.length;
          index += 1
        ) {
          expect(after[index].exists).toBe(
            before[index].exists,
          );

          expect(after[index].data()).toStrictEqual(
            before[index].data(),
          );

          expect(after[index].updateTime).toEqual(
            before[index].updateTime,
          );
        }
      }, 30_000);
    },
  );
});

/* =========================================================
   Production Growth recipient listing corruption integrity
========================================================= */

async function assertProductionGrowthListingReadOnly(
  fixtures: ProductionGrowthPrivacyFixture[],
  operation: () => Promise<void>,
) {
  const { relationshipSharingGrantAdminRef } =
    await import(
      "@/lib/firebase/relationshipAdminReferences"
    );

  const { growthAdminDocument } = await import(
    "@/lib/firebase/growthAdminReferences"
  );

  const references = fixtures.flatMap((fixture) => [
    growthAdminDocument(
      fixture.database,
      fixture.owner.uid,
      productionGrowthCollections[
        fixture.resource.resourceType
      ],
      fixture.entityId,
    ),
    relationshipSharingGrantAdminRef(
      fixture.grant.id,
    ),
  ]);

  const before = await Promise.all(
    references.map((reference) => reference.get()),
  );

  await operation();

  const after = await Promise.all(
    references.map((reference) => reference.get()),
  );

  for (let index = 0; index < before.length; index++) {
    expect(after[index].exists).toBe(
      before[index].exists,
    );

    expect(after[index].data()).toStrictEqual(
      before[index].data(),
    );

    expect(after[index].updateTime).toEqual(
      before[index].updateTime,
    );
  }
}

describe("production Growth recipient listing corruption integrity", () => {
  describe.each(productionGrowthResourceTypes)(
    "%s recipient listing corruption",
    (resourceType) => {
      const corruptionCases = [
        {
          label: "mismatched canonical ownership",
          patch: () => ({
            userId: randomUUID(),
          }),
        },
        {
          label: "mismatched canonical document identity",
          patch: () => ({
            id: randomUUID(),
          }),
        },
        {
          label: "malformed canonical title",
          patch: () => ({
            title: 12345,
          }),
        },
        {
          label: "invalid canonical version",
          patch: () => ({
            version: -1,
          }),
        },
      ];

      for (const corruption of corruptionCases) {
        it(`rejects ${corruption.label} without returning partial or unauthorized results`, async () => {
          const [
            corruptedFixture,
            validFixture,
          ] =
            await createProductionGrowthPaginationFixtures(
              resourceType,
              2,
            );

          const unrelated =
            await createProductionGrowthFixture(
              resourceType,
            );

          const initialPage =
            await listProductionGrowthPage(
              corruptedFixture,
              { limit: 10 },
            );

          expect(initialPage.items).toHaveLength(2);
          expect(initialPage.nextCursor).toBeNull();

          const validBefore =
            await validFixture.retrieve();

          const unrelatedBefore =
            await listProductionGrowthPage(
              unrelated,
              { limit: 10 },
            );

          const { reference, canonical } =
            await readProductionGrowthCanonical(
              corruptedFixture,
            );

          await reference.set({
            ...canonical,
            ...corruption.patch(),
          });

          await assertProductionGrowthListingReadOnly(
            [
              corruptedFixture,
              validFixture,
              unrelated,
            ],
            async () => {
              for (let attempt = 0; attempt < 2; attempt++) {
                await expect(
                  listProductionGrowthPage(
                    corruptedFixture,
                    { limit: 10 },
                  ),
                ).rejects.toMatchObject({
                  code: "INTEGRITY_ERROR",
                });
              }

              await expect(
                listProductionGrowthPage(
                  corruptedFixture,
                  {
                    limit: 10,
                    connectionId:
                      corruptedFixture.connection
                        .connectionId,
                  },
                ),
              ).rejects.toMatchObject({
                code: "INTEGRITY_ERROR",
              });

              // The owner does not receive outbound grants.
              expect(
                await listProductionGrowthPage(
                  corruptedFixture,
                  {
                    limit: 10,
                    actorUserId:
                      corruptedFixture.owner.uid,
                  },
                ),
              ).toStrictEqual({
                items: [],
                nextCursor: null,
              });

              // An unrelated recipient remains unaffected.
              expect(
                await listProductionGrowthPage(
                  corruptedFixture,
                  {
                    limit: 10,
                    actorUserId:
                      unrelated.recipient.uid,
                  },
                ),
              ).toStrictEqual(unrelatedBefore);

              // An unrelated connection cannot expose grants.
              expect(
                await listProductionGrowthPage(
                  corruptedFixture,
                  {
                    limit: 10,
                    connectionId:
                      unrelated.connection.connectionId,
                  },
                ),
              ).toStrictEqual({
                items: [],
                nextCursor: null,
              });

              const validAfter =
                await validFixture.retrieve();

              expect(validAfter.resource).toStrictEqual(
                validBefore.resource,
              );

              expect(validAfter.summary).toStrictEqual(
                validBefore.summary,
              );

              expect(validAfter.content).toStrictEqual(
                validBefore.content,
              );
            },
          );
        }, 30_000);
      }

      it("skips a deleted canonical resource without losing valid grants", async () => {
        const fixtures =
          await createProductionGrowthPaginationFixtures(
            resourceType,
            3,
          );

        const [
          deletedFixture,
          firstValid,
          secondValid,
        ] = fixtures;

        const initialPage =
          await listProductionGrowthPage(
            deletedFixture,
            { limit: 10 },
          );

        expect(initialPage.items).toHaveLength(3);
        expect(initialPage.nextCursor).toBeNull();

        const { reference } =
          await readProductionGrowthCanonical(
            deletedFixture,
          );

        await reference.delete();

        await assertProductionGrowthListingReadOnly(
          fixtures,
          async () => {
            const expectedItems =
              initialPage.items.filter(
                (item) =>
                  item.grantId !== deletedFixture.grant.id,
              );

            const page =
              await listProductionGrowthPage(
                deletedFixture,
                { limit: 10 },
              );

            expect(page).toStrictEqual({
              items: expectedItems,
              nextCursor: null,
            });

            expect(page.items).toHaveLength(2);

            expect(
              await listProductionGrowthPage(
                deletedFixture,
                { limit: 10 },
              ),
            ).toStrictEqual(page);

            await expect(
              deletedFixture.retrieve(),
            ).rejects.toMatchObject({
              code: "NOT_FOUND",
            });

            for (const fixture of [
              firstValid,
              secondValid,
            ]) {
              await expect(
                fixture.retrieve(),
              ).resolves.toMatchObject({
                grantId: fixture.grant.id,
                resource: fixture.resource,
              });
            }

            expect(
              (await reference.get()).exists,
            ).toBe(false);
          },
        );
      }, 30_000);

      it("does not retrieve corrupted canonical content behind a revoked grant", async () => {
        const [
          revokedFixture,
          validFixture,
        ] =
          await createProductionGrowthPaginationFixtures(
            resourceType,
            2,
          );

        await revokeProductionGrowthGrant(
          revokedFixture,
        );

        const expectedPage =
          await listProductionGrowthPage(
            revokedFixture,
            { limit: 10 },
          );

        expect(
          expectedPage.items.map(
            (item) => item.grantId,
          ),
        ).toStrictEqual([validFixture.grant.id]);

        const { reference, canonical } =
          await readProductionGrowthCanonical(
            revokedFixture,
          );

        await reference.set({
          ...canonical,
          title: 12345,
        });

        await assertProductionGrowthListingReadOnly(
          [revokedFixture, validFixture],
          async () => {
            expect(
              await listProductionGrowthPage(
                revokedFixture,
                { limit: 10 },
              ),
            ).toStrictEqual(expectedPage);

            await expect(
              revokedFixture.retrieve(),
            ).rejects.toMatchObject({
              code: "NOT_FOUND",
            });

            await expect(
              validFixture.retrieve(),
            ).resolves.toMatchObject({
              grantId: validFixture.grant.id,
            });
          },
        );
      }, 30_000);

      it("does not retrieve corrupted canonical content behind an associated grant", async () => {
        const validFixture =
          await createProductionGrowthFixture(
            resourceType,
          );

        const associatedFixture =
          await createProductionGrowthFixture(
            resourceType,
            "associated",
            validFixture,
          );

        const expectedPage =
          await listProductionGrowthPage(
            validFixture,
            { limit: 10 },
          );

        expect(
          expectedPage.items.map(
            (item) => item.grantId,
          ),
        ).toStrictEqual([validFixture.grant.id]);

        const { reference, canonical } =
          await readProductionGrowthCanonical(
            associatedFixture,
          );

        await reference.set({
          ...canonical,
          title: 12345,
        });

        await assertProductionGrowthListingReadOnly(
          [associatedFixture, validFixture],
          async () => {
            expect(
              await listProductionGrowthPage(
                validFixture,
                { limit: 10 },
              ),
            ).toStrictEqual(expectedPage);

            await expect(
              associatedFixture.retrieve(),
            ).rejects.toMatchObject({
              code: "NOT_FOUND",
            });

            await expect(
              validFixture.retrieve(),
            ).resolves.toMatchObject({
              grantId: validFixture.grant.id,
            });
          },
        );
      }, 30_000);

      it("does not retrieve corrupted canonical content behind a disconnected connection", async () => {
        const disconnectedFixture =
          await createProductionGrowthFixture(
            resourceType,
          );

        const unaffected =
          await createProductionGrowthFixture(
            resourceType,
          );

        const unaffectedBefore =
          await listProductionGrowthPage(
            unaffected,
            { limit: 10 },
          );

        await disconnectProductionGrowthConnection(
          disconnectedFixture,
          disconnectedFixture.owner.uid,
        );

        const { reference, canonical } =
          await readProductionGrowthCanonical(
            disconnectedFixture,
          );

        await reference.set({
          ...canonical,
          title: 12345,
        });

        await assertProductionGrowthListingReadOnly(
          [disconnectedFixture, unaffected],
          async () => {
            expect(
              await listProductionGrowthPage(
                disconnectedFixture,
                { limit: 10 },
              ),
            ).toStrictEqual({
              items: [],
              nextCursor: null,
            });

            expect(
              await listProductionGrowthPage(
                disconnectedFixture,
                {
                  limit: 10,
                  connectionId:
                    disconnectedFixture.connection
                      .connectionId,
                },
              ),
            ).toStrictEqual({
              items: [],
              nextCursor: null,
            });

            await expect(
              disconnectedFixture.retrieve(),
            ).rejects.toMatchObject({
              code: "NOT_FOUND",
            });

            expect(
              await listProductionGrowthPage(
                unaffected,
                { limit: 10 },
              ),
            ).toStrictEqual(unaffectedBefore);
          },
        );
      }, 30_000);
    },
  );
});

/* =========================================================
   Production Growth pagination corruption boundaries
========================================================= */

describe("production Growth pagination corruption boundaries", () => {
  describe.each(productionGrowthResourceTypes)(
    "%s pagination integrity",
    (resourceType) => {
      it("preserves owner discovery cursors across corrupted lookahead resources and repair", async () => {
        const fixtures =
          await createProductionGrowthPaginationFixtures(
            resourceType,
            3,
          );

        const anchor = fixtures[0];

        const discover = (
          limit: number,
          afterId?: string,
        ) =>
          anchor.dependencies.resources.discoverOwnedResources(
            "growth",
            resourceType,
            {
              ownerUserId: anchor.owner.uid,
              limit,
              ...(afterId === undefined
                ? {}
                : { afterId }),
            },
          );

        const baseline = await discover(10);

        expect(baseline.items).toHaveLength(3);
        expect(baseline.nextCursor).toBeNull();

        const firstPage = await discover(1);

        expect(firstPage.items).toStrictEqual(
          baseline.items.slice(0, 1),
        );

        const cursor = firstPage.nextCursor;

        if (cursor === null) {
          throw new Error(
            "Expected owner discovery continuation cursor.",
          );
        }

        expect(cursor).toBe(
          baseline.items[0].reference.resourceId,
        );

        const corruptedFixture = fixtures.find(
          (fixture) =>
            fixture.entityId ===
            baseline.items[1].reference.resourceId,
        );

        if (!corruptedFixture) {
          throw new Error(
            "Expected owner discovery boundary fixture.",
          );
        }

        const { reference, canonical } =
          await readProductionGrowthCanonical(
            corruptedFixture,
          );

        await reference.set({
          ...canonical,
          title: 12345,
        });

        await assertProductionGrowthListingReadOnly(
          fixtures,
          async () => {
            // The corrupted lookahead document is not
            // part of the first requested page.
            expect(
              await discover(1),
            ).toStrictEqual(firstPage);

            for (
              let attempt = 0;
              attempt < 2;
              attempt++
            ) {
              await expect(
                discover(1, cursor),
              ).rejects.toMatchObject({
                code: "INTEGRITY_ERROR",
              });
            }

            await expect(
              discover(10),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            // Valid neighboring resources remain
            // independently accessible.
            for (const fixture of fixtures) {
              if (
                fixture.entityId !==
                corruptedFixture.entityId
              ) {
                await expect(
                  fixture.retrieve(),
                ).resolves.toMatchObject({
                  resource: fixture.resource,
                  grantId: fixture.grant.id,
                });
              }
            }
          },
        );

        // Explicit administrative repair.
        // Discovery itself must never repair documents.
        await reference.set(canonical);

        await assertProductionGrowthListingReadOnly(
          fixtures,
          async () => {
            expect(
              await discover(1),
            ).toStrictEqual(firstPage);

            const secondPage =
              await discover(1, cursor);

            expect(secondPage.items).toStrictEqual(
              baseline.items.slice(1, 2),
            );

            const secondCursor =
              secondPage.nextCursor;

            if (secondCursor === null) {
              throw new Error(
                "Expected second discovery cursor.",
              );
            }

            expect(secondCursor).toBe(
              corruptedFixture.entityId,
            );

            const thirdPage =
              await discover(1, secondCursor);

            expect(thirdPage.items).toStrictEqual(
              baseline.items.slice(2),
            );

            expect(thirdPage.nextCursor).toBeNull();

            const recovered = [
              ...firstPage.items,
              ...secondPage.items,
              ...thirdPage.items,
            ];

            expect(recovered).toStrictEqual(
              baseline.items,
            );

            expect(
              new Set(
                recovered.map(
                  (item) =>
                    item.reference.resourceId,
                ),
              ).size,
            ).toBe(3);

            expect(
              await discover(10),
            ).toStrictEqual(baseline);
          },
        );
      }, 30_000);

      it("preserves recipient listing cursors across corrupted boundary resources and repair", async () => {
        const fixtures =
          await createProductionGrowthPaginationFixtures(
            resourceType,
            3,
          );

        const anchor = fixtures[0];

        const list = (
          limit: number,
          afterId?: string,
        ) =>
          listProductionGrowthPage(
            anchor,
            {
              limit,
              ...(afterId === undefined
                ? {}
                : { afterId }),
            },
          );

        const baseline = await list(10);

        expect(baseline.items).toHaveLength(3);
        expect(baseline.nextCursor).toBeNull();

        const firstPage = await list(1);

        expect(firstPage.items).toStrictEqual(
          baseline.items.slice(0, 1),
        );

        const cursor = firstPage.nextCursor;

        if (cursor === null) {
          throw new Error(
            "Expected recipient listing continuation cursor.",
          );
        }

        expect(cursor).toBe(
          baseline.items[0].grantId,
        );

        const corruptedFixture = fixtures.find(
          (fixture) =>
            fixture.grant.id ===
            baseline.items[1].grantId,
        );

        if (!corruptedFixture) {
          throw new Error(
            "Expected recipient listing boundary fixture.",
          );
        }

        const { reference, canonical } =
          await readProductionGrowthCanonical(
            corruptedFixture,
          );

        await reference.set({
          ...canonical,
          title: 12345,
        });

        await assertProductionGrowthListingReadOnly(
          fixtures,
          async () => {
            // Filling the first page must not require
            // reading the next grant's canonical content.
            expect(
              await list(1),
            ).toStrictEqual(firstPage);

            for (
              let attempt = 0;
              attempt < 2;
              attempt++
            ) {
              await expect(
                list(1, cursor),
              ).rejects.toMatchObject({
                code: "INTEGRITY_ERROR",
              });
            }

            // A larger request must not return
            // partial results after encountering corruption.
            await expect(
              list(10),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            for (const fixture of fixtures) {
              if (
                fixture.grant.id !==
                corruptedFixture.grant.id
              ) {
                await expect(
                  fixture.retrieve(),
                ).resolves.toMatchObject({
                  resource: fixture.resource,
                  grantId: fixture.grant.id,
                });
              }
            }
          },
        );

        await reference.set(canonical);

        await assertProductionGrowthListingReadOnly(
          fixtures,
          async () => {
            expect(
              await list(1),
            ).toStrictEqual(firstPage);

            const secondPage =
              await list(1, cursor);

            expect(secondPage.items).toStrictEqual(
              baseline.items.slice(1, 2),
            );

            const secondCursor =
              secondPage.nextCursor;

            if (secondCursor === null) {
              throw new Error(
                "Expected second recipient listing cursor.",
              );
            }

            expect(secondCursor).toBe(
              corruptedFixture.grant.id,
            );

            const thirdPage =
              await list(1, secondCursor);

            expect(thirdPage.items).toStrictEqual(
              baseline.items.slice(2),
            );

            expect(thirdPage.nextCursor).toBeNull();

            const recovered = [
              ...firstPage.items,
              ...secondPage.items,
              ...thirdPage.items,
            ];

            expect(recovered).toStrictEqual(
              baseline.items,
            );

            expect(
              new Set(
                recovered.map(
                  (item) => item.grantId,
                ),
              ).size,
            ).toBe(3);

            expect(
              await list(10),
            ).toStrictEqual(baseline);
          },
        );
      }, 30_000);

      it("preserves outgoing grant management when canonical resources are corrupted or missing", async () => {
        const fixtures =
          await createProductionGrowthPaginationFixtures(
            resourceType,
            3,
          );

        const [
          corruptedFixture,
          deletedFixture,
          validFixture,
        ] = fixtures;

        const {
          getOwnedSharingGrant,
          listOwnedSharingGrants,
        } = await import(
          "@/features/relationship/server/sharing/sharingGrantQueries"
        );

        const ownerUserId =
          corruptedFixture.owner.uid;

        const recipientUserId =
          corruptedFixture.recipient.uid;

        const list = (
          limit: number,
          afterId?: string,
        ) =>
          listOwnedSharingGrants(
            ownerUserId,
            {
              limit,
              ...(afterId === undefined
                ? {}
                : { afterId }),
            },
          );

        const baseline = await list(10);

        expect(baseline.items).toHaveLength(3);
        expect(baseline.nextCursor).toBeNull();

        expect(
          baseline.items.map((grant) => grant.id),
        ).toStrictEqual(
          fixtures
            .map((fixture) => fixture.grant.id)
            .sort(),
        );

        const firstPage = await list(1);

        const firstCursor =
          firstPage.nextCursor;

        if (firstCursor === null) {
          throw new Error(
            "Expected outgoing grant continuation cursor.",
          );
        }

        const corrupted =
          await readProductionGrowthCanonical(
            corruptedFixture,
          );

        const deleted =
          await readProductionGrowthCanonical(
            deletedFixture,
          );

        await corrupted.reference.set({
          ...corrupted.canonical,
          title: 12345,
        });

        await deleted.reference.delete();

        await assertProductionGrowthListingReadOnly(
          fixtures,
          async () => {
            // Outgoing grant metadata remains available
            // independently of canonical resource integrity.
            expect(
              await list(10),
            ).toStrictEqual(baseline);

            expect(
              await list(1),
            ).toStrictEqual(firstPage);

            const secondPage =
              await list(1, firstCursor);

            const secondCursor =
              secondPage.nextCursor;

            if (secondCursor === null) {
              throw new Error(
                "Expected second outgoing grant cursor.",
              );
            }

            const thirdPage =
              await list(1, secondCursor);

            expect(thirdPage.nextCursor).toBeNull();

            expect([
              ...firstPage.items,
              ...secondPage.items,
              ...thirdPage.items,
            ]).toStrictEqual(baseline.items);

            for (const grant of baseline.items) {
              expect(
                await getOwnedSharingGrant(
                  ownerUserId,
                  { grantId: grant.id },
                ),
              ).toStrictEqual(grant);

              await expect(
                getOwnedSharingGrant(
                  recipientUserId,
                  { grantId: grant.id },
                ),
              ).rejects.toMatchObject({
                code: "NOT_FOUND",
              });
            }

            expect(
              await listOwnedSharingGrants(
                recipientUserId,
                { limit: 10 },
              ),
            ).toStrictEqual({
              items: [],
              nextCursor: null,
            });

            await expect(
              corruptedFixture.retrieve(),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            await expect(
              deletedFixture.retrieve(),
            ).rejects.toMatchObject({
              code: "NOT_FOUND",
            });

            await expect(
              validFixture.retrieve(),
            ).resolves.toMatchObject({
              resource: validFixture.resource,
              grantId: validFixture.grant.id,
            });

            expect(
              (await deleted.reference.get()).exists,
            ).toBe(false);
          },
        );
      }, 30_000);
    },
  );
});

/* =========================================================
   Production Growth nested corruption listing integrity
========================================================= */

async function captureProductionGrowthNestedListingBaseline(
  fixture: ProductionGrowthPrivacyFixture,
) {
  const discover = () =>
    fixture.dependencies.resources.discoverOwnedResources(
      "growth",
      fixture.resource.resourceType,
      {
        ownerUserId: fixture.owner.uid,
        limit: 10,
      },
    );

  const list = () =>
    listProductionGrowthPage(
      fixture,
      { limit: 10 },
    );

  const readSummary = () =>
    fixture.database.runTransaction(
      (transaction) =>
        fixture.dependencies.resources.readOwnedSummary(
          transaction,
          fixture.resource,
        ),
    );

  const discovery = await discover();
  const listing = await list();
  const summary = await readSummary();
  const shared = await fixture.retrieve();

  expect(discovery.items).toHaveLength(1);
  expect(discovery.nextCursor).toBeNull();

  expect(listing.items).toHaveLength(1);
  expect(listing.nextCursor).toBeNull();

  expect(discovery.items[0].reference).toStrictEqual(
    fixture.resource,
  );

  expect(listing.items[0].grantId).toBe(
    fixture.grant.id,
  );

  expect(summary).toStrictEqual(
    discovery.items[0],
  );

  return {
    discover,
    list,
    readSummary,
    discovery,
    listing,
    summary,
    shared,
  };
}

type ProductionGrowthNestedListingBaseline =
  Awaited<
    ReturnType<
      typeof captureProductionGrowthNestedListingBaseline
    >
  >;

async function assertProductionGrowthNestedListingFailure(
  fixture: ProductionGrowthPrivacyFixture,
  baseline: ProductionGrowthNestedListingBaseline,
) {
  await assertProductionGrowthListingReadOnly(
    [fixture],
    async () => {
      // Owner discovery validates the parent summary,
      // not the complete nested resource.
      expect(
        await baseline.discover(),
      ).toStrictEqual(baseline.discovery);

      expect(
        await baseline.readSummary(),
      ).toStrictEqual(baseline.summary);

      // Recipient listing must validate full content.
      for (let attempt = 0; attempt < 2; attempt++) {
        await expect(
          baseline.list(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });
      }

      await expect(
        listProductionGrowthPage(
          fixture,
          {
            limit: 1,
            connectionId:
              fixture.connection.connectionId,
          },
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      await expect(
        fixture.retrieve(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      // Shared access never confers canonical ownership.
      expect(
        await fixture.dependencies.resources.discoverOwnedResources(
          "growth",
          fixture.resource.resourceType,
          {
            ownerUserId: fixture.recipient.uid,
            limit: 10,
          },
        ),
      ).toStrictEqual({
        items: [],
        nextCursor: null,
      });
    },
  );
}

async function assertProductionGrowthNestedListingRecovery(
  fixture: ProductionGrowthPrivacyFixture,
  baseline: ProductionGrowthNestedListingBaseline,
) {
  await assertProductionGrowthListingReadOnly(
    [fixture],
    async () => {
      expect(
        await baseline.discover(),
      ).toStrictEqual(baseline.discovery);

      expect(
        await baseline.readSummary(),
      ).toStrictEqual(baseline.summary);

      expect(
        await baseline.list(),
      ).toStrictEqual(baseline.listing);

      expect(
        await fixture.retrieve(),
      ).toStrictEqual(baseline.shared);
    },
  );
}

describe("production Growth nested corruption listing integrity", () => {
  it("preserves Learning discovery but rejects recipient listing with a malformed unit", async () => {
    const setup =
      await createProductionLearningCorruptionFixture();

    const baseline =
      await captureProductionGrowthNestedListingBaseline(
        setup.fixture,
      );

    const reference = setup.firstReference;
    const canonical = (await reference.get()).data();

    if (!canonical) {
      throw new Error(
        "Expected canonical Learning unit.",
      );
    }

    await reference.set({
      ...canonical,
      title: 12345,
    });

    const corrupted = await reference.get();

    await assertProductionGrowthNestedListingFailure(
      setup.fixture,
      baseline,
    );

    const after = await reference.get();

    expect(after.data()).toStrictEqual(
      corrupted.data(),
    );

    expect(after.updateTime).toEqual(
      corrupted.updateTime,
    );

    await reference.set(canonical);

    await assertProductionGrowthNestedListingRecovery(
      setup.fixture,
      baseline,
    );
  }, 30_000);

  it("preserves Learning discovery but rejects recipient listing with an inconsistent aggregate", async () => {
    const setup =
      await createProductionLearningCorruptionFixture();

    const baseline =
      await captureProductionGrowthNestedListingBaseline(
        setup.fixture,
      );

    const { reference, canonical } =
      await readProductionGrowthCanonical(
        setup.fixture,
      );

    const { growthLearningItemSchema } =
      await import(
        "@/lib/validation/growth/learning"
      );

    const corrupted = {
      ...canonical,
      totalUnits: 4,
      completedUnits: 1,
      progressBasisPoints: 2500,
    };

    // The parent remains schema-valid, but its
    // aggregate no longer matches its canonical units.
    expect(
      growthLearningItemSchema.safeParse(corrupted)
        .success,
    ).toBe(true);

    await reference.set(corrupted);

    await assertProductionGrowthNestedListingFailure(
      setup.fixture,
      baseline,
    );

    await reference.set(canonical);

    await assertProductionGrowthNestedListingRecovery(
      setup.fixture,
      baseline,
    );
  }, 30_000);

  it("preserves Path discovery but rejects recipient listing with a malformed step", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    const baseline =
      await captureProductionGrowthNestedListingBaseline(
        setup.fixture,
      );

    await setup.firstReference.set({
      ...setup.firstCanonical,
      title: 12345,
    });

    const corrupted =
      await setup.firstReference.get();

    await assertProductionGrowthNestedListingFailure(
      setup.fixture,
      baseline,
    );

    await assertProductionPathCorruptionIsolation(
      setup,
    );

    const after =
      await setup.firstReference.get();

    expect(after.data()).toStrictEqual(
      corrupted.data(),
    );

    expect(after.updateTime).toEqual(
      corrupted.updateTime,
    );

    await setup.firstReference.set(
      setup.firstCanonical,
    );

    await assertProductionGrowthNestedListingRecovery(
      setup.fixture,
      baseline,
    );
  }, 30_000);

  it("preserves Path discovery but rejects recipient listing with a malformed historical event", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    const baseline =
      await captureProductionGrowthNestedListingBaseline(
        setup.fixture,
      );

    const event = setup.events[1];
    const canonical = event.data();

    await event.ref.set({
      ...canonical,
      operationId: 12345,
    });

    const corrupted = await event.ref.get();

    await assertProductionGrowthNestedListingFailure(
      setup.fixture,
      baseline,
    );

    await assertProductionPathCorruptionIsolation(
      setup,
    );

    const after = await event.ref.get();

    expect(after.data()).toStrictEqual(
      corrupted.data(),
    );

    expect(after.updateTime).toEqual(
      corrupted.updateTime,
    );

    await event.ref.set(canonical);

    await assertProductionGrowthNestedListingRecovery(
      setup.fixture,
      baseline,
    );
  }, 30_000);

  it("preserves Path discovery but rejects recipient listing with historically divergent canonical steps", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    const baseline =
      await captureProductionGrowthNestedListingBaseline(
        setup.fixture,
      );

    await setup.firstReference.set({
      ...setup.firstCanonical,
      order:
        Math.max(
          setup.firstCanonical.order,
          setup.secondCanonical.order,
        ) + 10,
    });

    // The canonical aggregate remains valid.
    // Historical reconciliation must detect divergence.
    await assertProductionPathCanonicalAggregateValid(
      setup,
    );

    await assertProductionGrowthNestedListingFailure(
      setup.fixture,
      baseline,
    );

    await assertProductionPathCorruptionIsolation(
      setup,
    );

    await setup.firstReference.set(
      setup.firstCanonical,
    );

    await assertProductionGrowthNestedListingRecovery(
      setup.fixture,
      baseline,
    );
  }, 30_000);
});

/* =========================================================
   Production Growth canonical recovery and revocation
========================================================= */

describe("production Growth canonical recovery and revocation", () => {
  describe.each(productionGrowthResourceTypes)(
    "%s recovery integrity",
    (resourceType) => {
      it("restores authorized access after explicit recovery of a missing canonical parent", async () => {
        const fixture =
          await createProductionGrowthFixture(resourceType);

        const baseline =
          await captureProductionGrowthNestedListingBaseline(
            fixture,
          );

        const { reference, canonical } =
          await readProductionGrowthCanonical(fixture);

        await reference.delete();

        await assertProductionGrowthListingReadOnly(
          [fixture],
          async () => {
            await expect(
              fixture.retrieve(),
            ).rejects.toMatchObject({
              code: "NOT_FOUND",
            });

            expect(
              await baseline.discover(),
            ).toStrictEqual({
              items: [],
              nextCursor: null,
            });

            expect(
              await baseline.list(),
            ).toStrictEqual({
              items: [],
              nextCursor: null,
            });

            expect(
              await baseline.readSummary(),
            ).toBeNull();

            expect(
              await readProductionGrowthGrant(fixture),
            ).toStrictEqual(fixture.grant);

            expect(
              (await reference.get()).exists,
            ).toBe(false);
          },
        );

        // Explicit administrative recovery.
        await reference.set(canonical);

        await assertProductionGrowthNestedListingRecovery(
          fixture,
          baseline,
        );

        expect(
          await readProductionGrowthGrant(fixture),
        ).toStrictEqual(fixture.grant);
      }, 30_000);

      describe.each([
        {
          label: "corrupted",
          missing: false,
          expectedError: "INTEGRITY_ERROR",
        },
        {
          label: "missing",
          missing: true,
          expectedError: "NOT_FOUND",
        },
      ])("$label canonical parent", (scenario) => {
        it("permits owner revocation and requires explicit resharing after repair", async () => {
          const fixture =
            await createProductionGrowthFixture(resourceType);

          const baseline =
            await captureProductionGrowthNestedListingBaseline(
              fixture,
            );

          const { reference, canonical } =
            await readProductionGrowthCanonical(fixture);

          const {
            revokeOwnedSharingGrant,
            reshareOwnedGrant,
          } = await import(
            "../sharing/sharingGrantMutations"
          );

          if (scenario.missing) {
            await reference.delete();
          } else {
            await reference.set({
              ...canonical,
              title: 12345,
            });
          }

          const damagedBefore =
            await reference.get();

          await expect(
            fixture.retrieve(),
          ).rejects.toMatchObject({
            code: scenario.expectedError,
          });

          // The recipient cannot revoke the owner's grant.
          await expect(
            revokeOwnedSharingGrant(
              fixture.recipient.uid,
              {
                grantId: fixture.grant.id,
                expectedRevision:
                  fixture.grant.revision,
              },
            ),
          ).rejects.toMatchObject({
            code: "NOT_FOUND",
          });

          expect(
            await readProductionGrowthGrant(fixture),
          ).toStrictEqual(fixture.grant);

          // Canonical corruption must not prevent
          // the owner from withdrawing access.
          const revoked =
            await revokeProductionGrowthGrant(fixture);

          expect(revoked).toMatchObject({
            id: fixture.grant.id,
            status: "revoked",
            revision: fixture.grant.revision + 1,
            resource: fixture.resource,
            createdAt: fixture.grant.createdAt,
          });

          expect(
            await readProductionGrowthGrant(fixture),
          ).toStrictEqual(revoked);

          await expect(
            fixture.retrieve(),
          ).rejects.toMatchObject({
            code: "NOT_FOUND",
          });

          expect(
            await baseline.list(),
          ).toStrictEqual({
            items: [],
            nextCursor: null,
          });

          // Resharing is not permitted while the
          // canonical parent remains invalid.
          await expect(
            reshareOwnedGrant(
              fixture.owner.uid,
              {
                grantId: revoked.id,
                expectedRevision: revoked.revision,
                mode: "shared",
                capabilities: [],
              },
              fixture.dependencies.resources,
            ),
          ).rejects.toMatchObject({
            code: scenario.expectedError,
          });

          expect(
            await readProductionGrowthGrant(fixture),
          ).toStrictEqual(revoked);

          const damagedAfter =
            await reference.get();

          expect(damagedAfter.exists).toBe(
            damagedBefore.exists,
          );

          expect(damagedAfter.data()).toStrictEqual(
            damagedBefore.data(),
          );

          expect(damagedAfter.updateTime).toEqual(
            damagedBefore.updateTime,
          );

          // Administrative repair must never
          // implicitly restore revoked permissions.
          await reference.set(canonical);

          await assertProductionGrowthListingReadOnly(
            [fixture],
            async () => {
              expect(
                await baseline.discover(),
              ).toStrictEqual(baseline.discovery);

              expect(
                await baseline.readSummary(),
              ).toStrictEqual(baseline.summary);

              await expect(
                fixture.retrieve(),
              ).rejects.toMatchObject({
                code: "NOT_FOUND",
              });

              expect(
                await baseline.list(),
              ).toStrictEqual({
                items: [],
                nextCursor: null,
              });

              expect(
                await readProductionGrowthGrant(fixture),
              ).toStrictEqual(revoked);
            },
          );

          const repairedBefore =
            await reference.get();

          // A stale revision cannot reactivate access.
          await expect(
            reshareOwnedGrant(
              fixture.owner.uid,
              {
                grantId: revoked.id,
                expectedRevision:
                  fixture.grant.revision,
                mode: "shared",
                capabilities: [],
              },
              fixture.dependencies.resources,
            ),
          ).rejects.toMatchObject({
            code: "CONFLICT",
          });

          expect(
            await readProductionGrowthGrant(fixture),
          ).toStrictEqual(revoked);

          // Only explicit, authorized resharing
          // with the current revision restores access.
          const reshared = await reshareOwnedGrant(
            fixture.owner.uid,
            {
              grantId: revoked.id,
              expectedRevision: revoked.revision,
              mode: "shared",
              capabilities: [],
            },
            fixture.dependencies.resources,
          );

          expect(reshared).toMatchObject({
            id: fixture.grant.id,
            status: "active",
            revision: revoked.revision + 1,
            resource: fixture.resource,
            createdAt: fixture.grant.createdAt,
            connectionId:
              fixture.connection.connectionId,
          });

          expect(
            await readProductionGrowthGrant(fixture),
          ).toStrictEqual(reshared);

          const recovered =
            await fixture.retrieve();

          expect(recovered.resource).toStrictEqual(
            baseline.shared.resource,
          );

          expect(recovered.content).toStrictEqual(
            baseline.shared.content,
          );

          const recoveredListing =
            await baseline.list();

          expect(recoveredListing.items).toHaveLength(1);

          expect(
            recoveredListing.items[0].grantId,
          ).toBe(reshared.id);

          expect(
            recoveredListing.items[0].summary,
          ).toStrictEqual(baseline.summary);

          expect(
            recoveredListing.nextCursor,
          ).toBeNull();

          const repairedAfter =
            await reference.get();

          expect(repairedAfter.data()).toStrictEqual(
            repairedBefore.data(),
          );

          expect(repairedAfter.updateTime).toEqual(
            repairedBefore.updateTime,
          );
        }, 30_000);
      });

      it("preserves disconnection after repair of a corrupted canonical parent", async () => {
        const fixture =
          await createProductionGrowthFixture(resourceType);

        const baseline =
          await captureProductionGrowthNestedListingBaseline(
            fixture,
          );

        const { reference, canonical } =
          await readProductionGrowthCanonical(fixture);

        await reference.set({
          ...canonical,
          title: 12345,
        });

        const corruptedBefore =
          await reference.get();

        await expect(
          fixture.retrieve(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        await disconnectProductionGrowthConnection(
          fixture,
          fixture.owner.uid,
        );

        const disconnected =
          await readTestConnection(
            fixture.connection.connectionId,
          );

        expect(disconnected.status).toBe(
          "disconnected",
        );

        // Disconnection must invalidate access before
        // attempting to retrieve corrupted content.
        await expect(
          fixture.retrieve(),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });

        expect(
          await baseline.list(),
        ).toStrictEqual({
          items: [],
          nextCursor: null,
        });

        expect(
          await readProductionGrowthGrant(fixture),
        ).toStrictEqual(fixture.grant);

        const corruptedAfter =
          await reference.get();

        expect(corruptedAfter.data()).toStrictEqual(
          corruptedBefore.data(),
        );

        expect(corruptedAfter.updateTime).toEqual(
          corruptedBefore.updateTime,
        );

        await reference.set(canonical);

        await assertProductionGrowthListingReadOnly(
          [fixture],
          async () => {
            // Owner access recovers independently
            // of the disconnected recipient.
            expect(
              await baseline.discover(),
            ).toStrictEqual(baseline.discovery);

            expect(
              await baseline.readSummary(),
            ).toStrictEqual(baseline.summary);

            await expect(
              fixture.retrieve(),
            ).rejects.toMatchObject({
              code: "NOT_FOUND",
            });

            expect(
              await baseline.list(),
            ).toStrictEqual({
              items: [],
              nextCursor: null,
            });

            expect(
              await readProductionGrowthGrant(fixture),
            ).toStrictEqual(fixture.grant);

            expect(
              await readTestConnection(
                fixture.connection.connectionId,
              ),
            ).toStrictEqual(disconnected);
          },
        );
      }, 30_000);
    },
  );
});

/* =========================================================
   Production Growth nested corruption revocation integrity
========================================================= */

async function verifyProductionGrowthNestedRevocation(
  fixture: ProductionGrowthPrivacyFixture,
  corrupt: () => Promise<unknown>,
  repair: () => Promise<unknown>,
  readNestedState: () => Promise<unknown>,
) {
  const baseline =
    await captureProductionGrowthNestedListingBaseline(
      fixture,
    );

  const {
    revokeOwnedSharingGrant,
    reshareOwnedGrant,
  } = await import(
    "../sharing/sharingGrantMutations"
  );

  await corrupt();

  const corruptedBefore = await readNestedState();

  await assertProductionGrowthNestedListingFailure(
    fixture,
    baseline,
  );

  // Recipients cannot revoke the owner's grant.
  await expect(
    revokeOwnedSharingGrant(
      fixture.recipient.uid,
      {
        grantId: fixture.grant.id,
        expectedRevision: fixture.grant.revision,
      },
    ),
  ).rejects.toMatchObject({
    code: "NOT_FOUND",
  });

  expect(
    await readProductionGrowthGrant(fixture),
  ).toStrictEqual(fixture.grant);

  // Revocation must succeed independently of
  // nested canonical content integrity.
  const revoked =
    await revokeProductionGrowthGrant(fixture);

  expect(revoked).toMatchObject({
    id: fixture.grant.id,
    status: "revoked",
    revision: fixture.grant.revision + 1,
    resource: fixture.resource,
    createdAt: fixture.grant.createdAt,
  });

  expect(
    await readProductionGrowthGrant(fixture),
  ).toStrictEqual(revoked);

  await assertProductionGrowthListingReadOnly(
    [fixture],
    async () => {
      await expect(
        fixture.retrieve(),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(
        await baseline.list(),
      ).toStrictEqual({
        items: [],
        nextCursor: null,
      });

      expect(
        await baseline.discover(),
      ).toStrictEqual(baseline.discovery);

      expect(
        await baseline.readSummary(),
      ).toStrictEqual(baseline.summary);
    },
  );

  expect(
    await readNestedState(),
  ).toStrictEqual(corruptedBefore);

  // Administrative repair must not reactivate
  // the revoked grant.
  await repair();

  const repairedBefore = await readNestedState();

  await assertProductionGrowthListingReadOnly(
    [fixture],
    async () => {
      await expect(
        fixture.retrieve(),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(
        await baseline.list(),
      ).toStrictEqual({
        items: [],
        nextCursor: null,
      });

      expect(
        await baseline.discover(),
      ).toStrictEqual(baseline.discovery);

      expect(
        await readProductionGrowthGrant(fixture),
      ).toStrictEqual(revoked);
    },
  );

  // Stale revisions cannot restore authorization.
  await expect(
    reshareOwnedGrant(
      fixture.owner.uid,
      {
        grantId: revoked.id,
        expectedRevision: fixture.grant.revision,
        mode: "shared",
        capabilities: [],
      },
      fixture.dependencies.resources,
    ),
  ).rejects.toMatchObject({
    code: "CONFLICT",
  });

  expect(
    await readProductionGrowthGrant(fixture),
  ).toStrictEqual(revoked);

  // Explicit resharing is required.
  const reshared = await reshareOwnedGrant(
    fixture.owner.uid,
    {
      grantId: revoked.id,
      expectedRevision: revoked.revision,
      mode: "shared",
      capabilities: [],
    },
    fixture.dependencies.resources,
  );

  expect(reshared).toMatchObject({
    id: fixture.grant.id,
    status: "active",
    revision: revoked.revision + 1,
    resource: fixture.resource,
    createdAt: fixture.grant.createdAt,
  });

  expect(
    await readProductionGrowthGrant(fixture),
  ).toStrictEqual(reshared);

  const recovered = await fixture.retrieve();

  expect(recovered.resource).toStrictEqual(
    baseline.shared.resource,
  );

  expect(recovered.content).toStrictEqual(
    baseline.shared.content,
  );

  const listing = await baseline.list();

  expect(listing.items).toHaveLength(1);
  expect(listing.items[0].grantId).toBe(reshared.id);

  expect(listing.items[0].summary).toStrictEqual(
    baseline.summary,
  );

  expect(listing.nextCursor).toBeNull();

  expect(
    await readNestedState(),
  ).toStrictEqual(repairedBefore);
}

describe("production Growth nested corruption revocation integrity", () => {
  it("permits revocation during malformed Learning unit corruption", async () => {
    const setup =
      await createProductionLearningCorruptionFixture();

    const reference = setup.firstReference;
    const canonical = (await reference.get()).data();

    if (!canonical) {
      throw new Error("Expected canonical Learning unit.");
    }

    await verifyProductionGrowthNestedRevocation(
      setup.fixture,
      () => reference.set({
        ...canonical,
        title: 12345,
      }),
      () => reference.set(canonical),
      async () => {
        const snapshot = await reference.get();

        return {
          data: snapshot.data(),
          updateTime: snapshot.updateTime,
        };
      },
    );
  }, 30_000);

  it("permits revocation during Learning aggregate corruption", async () => {
    const setup =
      await createProductionLearningCorruptionFixture();

    const { reference, canonical } =
      await readProductionGrowthCanonical(
        setup.fixture,
      );

    await verifyProductionGrowthNestedRevocation(
      setup.fixture,
      () => reference.set({
        ...canonical,
        totalUnits: 4,
        completedUnits: 1,
        progressBasisPoints: 2500,
      }),
      () => reference.set(canonical),
      async () => {
        const snapshot = await reference.get();

        return {
          data: snapshot.data(),
          updateTime: snapshot.updateTime,
        };
      },
    );
  }, 30_000);

  it("permits revocation during malformed Path step corruption", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    await verifyProductionGrowthNestedRevocation(
      setup.fixture,
      () => setup.firstReference.set({
        ...setup.firstCanonical,
        title: 12345,
      }),
      () => setup.firstReference.set(
        setup.firstCanonical,
      ),
      async () => {
        const snapshot =
          await setup.firstReference.get();

        return {
          data: snapshot.data(),
          updateTime: snapshot.updateTime,
        };
      },
    );
  }, 30_000);

  it("permits revocation during malformed Path historical event corruption", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    const event = setup.events[1];
    const canonical = event.data();

    await verifyProductionGrowthNestedRevocation(
      setup.fixture,
      () => event.ref.set({
        ...canonical,
        operationId: 12345,
      }),
      () => event.ref.set(canonical),
      async () => {
        const snapshot = await event.ref.get();

        return {
          data: snapshot.data(),
          updateTime: snapshot.updateTime,
        };
      },
    );
  }, 30_000);

  it("permits revocation during Path historical reconciliation divergence", async () => {
    const setup =
      await createProductionPathCorruptionFixture();

    await verifyProductionGrowthNestedRevocation(
      setup.fixture,
      async () => {
        await setup.firstReference.set({
          ...setup.firstCanonical,
          order: Math.max(
            setup.firstCanonical.order,
            setup.secondCanonical.order,
          ) + 10,
        });

        await assertProductionPathCanonicalAggregateValid(
          setup,
        );
      },
      () => setup.firstReference.set(
        setup.firstCanonical,
      ),
      async () => {
        const snapshot =
          await setup.firstReference.get();

        return {
          data: snapshot.data(),
          updateTime: snapshot.updateTime,
        };
      },
    );
  }, 30_000);
});

/* =========================================================
   Production Growth Skill collaboration
========================================================= */

describe("production Growth Skill collaboration", () => {
  it("creates an explicitly authorized collaborative Skill grant", async () => {
    const fixture = await createProductionGrowthFixture(
      "skill",
      "collaborative",
    );

    expect(fixture.grant).toMatchObject({
      resource: fixture.resource,
      mode: "collaborative",
      capabilities: ["configuration.edit"],
    });

    const result = await fixture.retrieve();

    expect(result.permissions).toMatchObject({
      canView: true,
      canCollaborate: true,
      capabilities: ["configuration.edit"],
    });

    expect(result.summary.title).toBe(fixture.title);
    expect(result.content).toBeDefined();
  }, 30_000);

  it("allows an owner to upgrade a shared Skill grant", async () => {
    const fixture =
      await createProductionGrowthFixture("skill");

    const { updateOwnedSharingGrant } = await import(
      "../sharing/sharingGrantMutations"
    );

    const before =
      await readProductionGrowthCanonical(fixture);

    const updated = await updateOwnedSharingGrant(
      fixture.owner.uid,
      {
        grantId: fixture.grant.id,
        expectedRevision: fixture.grant.revision,
        mode: "collaborative",
        capabilities: ["configuration.edit"],
      },
      fixture.dependencies.resources,
    );

    expect(updated).toMatchObject({
      id: fixture.grant.id,
      revision: fixture.grant.revision + 1,
      mode: "collaborative",
      capabilities: ["configuration.edit"],
    });

    const result = await fixture.retrieve();

    expect(result.permissions).toMatchObject({
      canView: true,
      canCollaborate: true,
      capabilities: ["configuration.edit"],
    });

    const after =
      await readProductionGrowthCanonical(fixture);

    expect(after.canonical).toEqual(before.canonical);
  }, 30_000);

  it("does not allow recipients to upgrade their own Skill permissions", async () => {
    const fixture =
      await createProductionGrowthFixture("skill");

    const { updateOwnedSharingGrant } = await import(
      "../sharing/sharingGrantMutations"
    );

    await expect(
      updateOwnedSharingGrant(
        fixture.recipient.uid,
        {
          grantId: fixture.grant.id,
          expectedRevision: fixture.grant.revision,
          mode: "collaborative",
          capabilities: ["configuration.edit"],
        },
        fixture.dependencies.resources,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const result = await fixture.retrieve();

    expect(result.permissions).toMatchObject({
      canView: true,
      canCollaborate: false,
    });
  }, 30_000);

  it("rejects unsupported capabilities on collaborative Skills", async () => {
    const fixture =
      await createProductionGrowthFixture("skill");

    const { updateOwnedSharingGrant } = await import(
      "../sharing/sharingGrantMutations"
    );

    await expect(
      updateOwnedSharingGrant(
        fixture.owner.uid,
        {
          grantId: fixture.grant.id,
          expectedRevision: fixture.grant.revision,
          mode: "collaborative",
          capabilities: [
            "configuration.edit",
            "progress.edit",
          ],
        },
        fixture.dependencies.resources,
      ),
    ).rejects.toMatchObject({
      code: "PERMISSION_DENIED",
    });

    const result = await fixture.retrieve();

    expect(result.permissions.canCollaborate).toBe(false);
  }, 30_000);

  it("conceals collaborative Skills from unrelated accounts", async () => {
    const fixture = await createProductionGrowthFixture(
      "skill",
      "collaborative",
    );

    const outsider = await createAccount();

    await expect(
      getSharedResource(
        outsider.uid,
        { grantId: fixture.grant.id },
        fixture.dependencies.resources,
      ),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  }, 30_000);

  it("executes canonical Skill configuration through production registries", async () => {
    const fixture = await createProductionGrowthFixture(
      "skill",
      "collaborative",
    );

    const { executeCollaborativeMutation } = await import(
      "../collaboration/executeCollaborativeMutation"
    );

    const { normalizeGrowthText } = await import(
      "@/features/growth/shared/normalization"
    );

    const before =
      await readProductionGrowthCanonical(fixture);

    const title = "Production collaborative Skill";
    const description = "Updated through Relationship";

    const request = {
      mutationId: randomUUID(),
      grantId: fixture.grant.id,
      expectedGrantRevision: fixture.grant.revision,
      resource: fixture.resource,
      operation: "configuration.update",
      payload: {
        expectedVersion: before.canonical.version,
        updates: {
          title,
          description,
        },
      },
    };

    const result = await executeCollaborativeMutation(
      fixture.recipient.uid,
      request,
      fixture.dependencies,
    );

    expect(result).toMatchObject({
      mutationId: request.mutationId,
      resource: fixture.resource,
      operation: "configuration.update",
      changed: true,
    });

    expect(result.notificationId).toBeTruthy();

    const after =
      await readProductionGrowthCanonical(fixture);

    expect(after.canonical).toEqual({
      ...before.canonical,
      title,
      normalizedTitle: normalizeGrowthText(title),
      description,
      version: before.canonical.version + 1,
      updatedAt: result.completedAt,
    });

    const shared = await fixture.retrieve();

    expect(shared.summary.title).toBe(title);

    expect(shared.content).toMatchObject({
      title,
      description,
      version: before.canonical.version + 1,
    });

    const replay = await executeCollaborativeMutation(
      fixture.recipient.uid,
      request,
      fixture.dependencies,
    );

    expect(replay).toEqual(result);

    expect(
      (await readProductionGrowthCanonical(fixture)).canonical,
    ).toEqual(after.canonical);
  }, 30_000);

  it("rejects Skill mutations through read-only production grants", async () => {
    const fixture =
      await createProductionGrowthFixture("skill");

    const { executeCollaborativeMutation } = await import(
      "../collaboration/executeCollaborativeMutation"
    );

    const before =
      await readProductionGrowthCanonical(fixture);

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          mutationId: randomUUID(),
          grantId: fixture.grant.id,
          expectedGrantRevision: fixture.grant.revision,
          resource: fixture.resource,
          operation: "configuration.update",
          payload: {
            expectedVersion: before.canonical.version,
            updates: {
              title: "Unauthorized update",
            },
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toThrow();

    expect(
      (await readProductionGrowthCanonical(fixture)).canonical,
    ).toEqual(before.canonical);
  }, 30_000);

  it("rejects protected fields through production Skill collaboration", async () => {
    const fixture = await createProductionGrowthFixture(
      "skill",
      "collaborative",
    );

    const { executeCollaborativeMutation } = await import(
      "../collaboration/executeCollaborativeMutation"
    );

    const before =
      await readProductionGrowthCanonical(fixture);

    await expect(
      executeCollaborativeMutation(
        fixture.recipient.uid,
        {
          mutationId: randomUUID(),
          grantId: fixture.grant.id,
          expectedGrantRevision: fixture.grant.revision,
          resource: fixture.resource,
          operation: "configuration.update",
          payload: {
            expectedVersion: before.canonical.version,
            updates: {
              title: "Valid presentation update",
              currentProficiency: 5,
              favorite: true,
            },
          },
        },
        fixture.dependencies,
      ),
    ).rejects.toThrow();

    expect(
      (await readProductionGrowthCanonical(fixture)).canonical,
    ).toEqual(before.canonical);
  }, 30_000);
});
