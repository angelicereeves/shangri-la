import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  runTransaction: vi.fn(),
  resolveAccount: vi.fn(),
}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: () => ({
    runTransaction: mocks.runTransaction,
  }),
}));

vi.mock(
  "../identity/revocationIdentity",
  () => ({
    assertRelationshipRevocationAccount:
      mocks.resolveAccount,
  }),
);

vi.mock(
  "@/lib/firebase/relationshipAdminReferences",
  () => ({
    relationshipConnectionAdminRef:
      (id: string) => `connection:${id}`,

    relationshipConnectionPairAdminRef:
      (id: string) => `pair:${id}`,

    relationshipRecordAdminRef: vi.fn(),
    relationshipInvitationAdminRef: vi.fn(),
    relationshipInvitationPairAdminRef: vi.fn(),
  }),
);

import {
  buildAcceptedConnectionCandidate,
  disconnectConnection,
} from "../../shared/connectionPolicy";

import {
  createConnectionPairId,
} from "./connectionPair";

import {
  disconnectOwnedConnection,
} from "./disconnectConnection";

const NOW = "2026-01-01T10:00:00.000Z";

const pairId =
  createConnectionPairId("user-a", "user-b");

function connection() {
  return buildAcceptedConnectionCandidate({
    id: "connection-a",
    invitationId: "invitation-a",
    initiatedByUserId: "user-a",
    acceptedByUserId: "user-b",
    now: NOW,
  });
}

const documents = new Map<string, unknown>();

beforeEach(() => {
  vi.resetAllMocks();
  documents.clear();

  documents.set(
    "connection:connection-a",
    connection(),
  );

  documents.set(
    `pair:${pairId}`,
    {
      id: pairId,
      participantUserIds: ["user-a", "user-b"],
      activeConnectionId: "connection-a",
      updatedAt: NOW,
    },
  );

  mocks.get.mockImplementation(
    async (reference: string) => ({
      exists: documents.has(reference),
      data: () => documents.get(reference),
    }),
  );

  mocks.resolveAccount.mockResolvedValue({
    userId: "user-a",
    emailVerified: true,
    disabled: false,
  });

  mocks.runTransaction.mockImplementation(
    async (callback) =>
      callback({
        get: mocks.get,
        set: mocks.set,
      }),
  );
});

describe("transactional disconnection", () => {
  it.each(["user-a", "user-b"])(
    "allows participant %s to disconnect",
    async (actor) => {
      const result =
        await disconnectOwnedConnection(
          actor,
          { connectionId: "connection-a" },
        );

      expect(result.disconnected).toBe(true);

      expect(mocks.set)
        .toHaveBeenCalledWith(
          "connection:connection-a",
          expect.objectContaining({
            status: "disconnected",
            disconnectedByUserId: actor,
          }),
        );

      expect(mocks.set)
        .toHaveBeenCalledWith(
          `pair:${pairId}`,
          expect.objectContaining({
            activeConnectionId: null,
          }),
        );
    },
  );

  it("rejects unrelated accounts", async () => {
    await expect(
      disconnectOwnedConnection(
        "user-c",
        { connectionId: "connection-a" },
      ),
    ).rejects.toThrow("PERMISSION_DENIED");

    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("rejects missing connections", async () => {
    documents.delete("connection:connection-a");

    await expect(
      disconnectOwnedConnection(
        "user-a",
        { connectionId: "connection-a" },
      ),
    ).rejects.toThrow("NOT_FOUND");

    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("rejects inconsistent pair indexes", async () => {
    documents.set(
      `pair:${pairId}`,
      {
        id: pairId,
        participantUserIds: ["user-a", "user-b"],
        activeConnectionId: "another-connection",
        updatedAt: NOW,
      },
    );

    await expect(
      disconnectOwnedConnection(
        "user-a",
        { connectionId: "connection-a" },
      ),
    ).rejects.toThrow("INTEGRITY_ERROR");

    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("preserves the original disconnection", async () => {
    documents.set(
      "connection:connection-a",
      disconnectConnection(
        connection(),
        "user-a",
        NOW,
      ),
    );

    const result =
      await disconnectOwnedConnection(
        "user-b",
        { connectionId: "connection-a" },
      );

    expect(result.disconnectedAt).toBe(NOW);

    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("does not disconnect a newer connection during replay", async () => {
    documents.set(
      "connection:connection-a",
      disconnectConnection(
        connection(),
        "user-a",
        NOW,
      ),
    );

    documents.set(
      `pair:${pairId}`,
      {
        id: pairId,
        participantUserIds: ["user-a", "user-b"],
        activeConnectionId: "connection-b",
        updatedAt: NOW,
      },
    );

    await disconnectOwnedConnection(
      "user-a",
      { connectionId: "connection-a" },
    );

    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("rejects injected actor identities", async () => {
    await expect(
      disconnectOwnedConnection(
        "user-a",
        {
          connectionId: "connection-a",
          actorUserId: "user-b",
        },
      ),
    ).rejects.toThrow();

    expect(mocks.set).not.toHaveBeenCalled();
  });
});
