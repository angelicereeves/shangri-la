import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  Transaction,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

vi.mock(
  "@/lib/firebase/relationshipAdminReferences",
  () => ({
    relationshipRecordAdminRef: (
      owner: string,
      id: string,
    ) => `record:${owner}:${id}`,

    relationshipConnectionAdminRef: (
      id: string,
    ) => `connection:${id}`,

    relationshipConnectionPairAdminRef: (
      id: string,
    ) => `connection-pair:${id}`,

    relationshipInvitationAdminRef: (
      id: string,
    ) => `invitation:${id}`,

    relationshipInvitationPairAdminRef: (
      id: string,
    ) => `invitation-pair:${id}`,
  }),
);

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: () => ({}),
}));

import {
  buildRelationshipRecord,
  buildAcceptedConnectionCandidate,
} from "../../shared/connectionPolicy";

import {
  buildInvitationCandidate,
} from "../../shared/invitationPolicy";

import {
  createConnectionPairId,
} from "../connections/connectionPair";

import {
  assertLinkableRelationship,
  assertNoActiveConnection,
  prepareInvitationSlot,
} from "./invitationGuards";

const NOW = "2026-12-28T10:00:00.000Z";
const EXPIRED = "2027-01-05T10:00:00.000Z";

const documents = new Map<string, unknown>();

const get = vi.fn(async (reference: string) => ({
  exists: documents.has(reference),
  data: () => documents.get(reference),
}));

const transaction = {
  get,
} as unknown as Transaction;

const pairId =
  createConnectionPairId("user-a", "user-b");

function seedInvitation() {
  const invitation = buildInvitationCandidate({
    id: "invitation-a",
    senderUserId: "user-a",
    recipientUserId: "user-b",
    senderRelationshipId: null,
    method: "email",
    now: NOW,
  });

  documents.set(
    "invitation:invitation-a",
    invitation,
  );

  documents.set(
    `invitation-pair:${pairId}`,
    {
      id: pairId,
      participantUserIds: ["user-a", "user-b"],
      pendingInvitationId: invitation.id,
      updatedAt: NOW,
    },
  );
}

beforeEach(() => {
  documents.clear();
  get.mockClear();
});

describe("linkable relationship guards", () => {
  it("allows no selected relationship", async () => {
    await expect(
      assertLinkableRelationship(
        transaction,
        "user-a",
        null,
      ),
    ).resolves.toBeUndefined();

    expect(get).not.toHaveBeenCalled();
  });

  it("allows an active owned independent relationship", async () => {
    documents.set(
      "record:user-a:record-a",
      buildRelationshipRecord({
        id: "record-a",
        ownerUserId: "user-a",
        presentation: {
          name: "Partner",
          category: "romantic",
        },
        now: NOW,
      }),
    );

    await expect(
      assertLinkableRelationship(
        transaction,
        "user-a",
        "record-a",
      ),
    ).resolves.toBeUndefined();
  });

  it("rejects missing relationships", async () => {
    await expect(
      assertLinkableRelationship(
        transaction,
        "user-a",
        "record-a",
      ),
    ).rejects.toThrow("NOT_FOUND");
  });

  it("rejects a record with inconsistent ownership", async () => {
    documents.set(
      "record:user-a:record-a",
      buildRelationshipRecord({
        id: "record-a",
        ownerUserId: "user-b",
        presentation: {
          name: "Partner",
          category: "romantic",
        },
        now: NOW,
      }),
    );

    await expect(
      assertLinkableRelationship(
        transaction,
        "user-a",
        "record-a",
      ),
    ).rejects.toThrow("INTEGRITY_ERROR");
  });
});

describe("active connection guards", () => {
  it("allows a pair without an active connection", async () => {
    await expect(
      assertNoActiveConnection(
        transaction,
        "user-a",
        "user-b",
      ),
    ).resolves.toBeUndefined();
  });

  it("rejects an existing active connection", async () => {
    documents.set(
      `connection-pair:${pairId}`,
      {
        id: pairId,
        participantUserIds: ["user-a", "user-b"],
        activeConnectionId: "connection-a",
        updatedAt: NOW,
      },
    );

    documents.set(
      "connection:connection-a",
      buildAcceptedConnectionCandidate({
        id: "connection-a",
        invitationId: "invitation-a",
        initiatedByUserId: "user-a",
        acceptedByUserId: "user-b",
        now: NOW,
      }),
    );

    await expect(
      assertNoActiveConnection(
        transaction,
        "user-a",
        "user-b",
      ),
    ).rejects.toThrow("CONNECTION_UNAVAILABLE");
  });

  it("rejects dangling connection indexes", async () => {
    documents.set(
      `connection-pair:${pairId}`,
      {
        id: pairId,
        participantUserIds: ["user-a", "user-b"],
        activeConnectionId: "missing-connection",
        updatedAt: NOW,
      },
    );

    await expect(
      assertNoActiveConnection(
        transaction,
        "user-a",
        "user-b",
      ),
    ).rejects.toThrow("INTEGRITY_ERROR");
  });
});

describe("transactional invitation slots", () => {
  it("prepares an empty invitation slot", async () => {
    const slot = await prepareInvitationSlot(
      transaction,
      "user-a",
      "user-b",
      NOW,
    );

    expect(slot.pairId).toBe(pairId);
    expect(slot.expiredInvitation).toBeNull();
  });

  it("rejects duplicate pending invitations", async () => {
    seedInvitation();

    await expect(
      prepareInvitationSlot(
        transaction,
        "user-a",
        "user-b",
        NOW,
      ),
    ).rejects.toThrow("CONNECTION_UNAVAILABLE");
  });

  it("rejects duplicate invitations in reverse direction", async () => {
    seedInvitation();

    await expect(
      prepareInvitationSlot(
        transaction,
        "user-b",
        "user-a",
        NOW,
      ),
    ).rejects.toThrow("CONNECTION_UNAVAILABLE");
  });

  it("allows replacement of an expired invitation", async () => {
    seedInvitation();

    const slot = await prepareInvitationSlot(
      transaction,
      "user-a",
      "user-b",
      EXPIRED,
    );

    expect(slot.expiredInvitation?.status)
      .toBe("expired");

    expect(slot.expiredInvitation?.id)
      .toBe("invitation-a");
  });

  it("rejects dangling invitation indexes", async () => {
    seedInvitation();

    documents.delete("invitation:invitation-a");

    await expect(
      prepareInvitationSlot(
        transaction,
        "user-a",
        "user-b",
        NOW,
      ),
    ).rejects.toThrow("INTEGRITY_ERROR");
  });
});
