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
