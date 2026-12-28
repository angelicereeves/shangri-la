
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

        content: {
          progress: 25,
        },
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

    expect(result.content).toEqual({
      progress: 25,
    });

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

    expect(result.content).toEqual({
      progress: 25,
    });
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
