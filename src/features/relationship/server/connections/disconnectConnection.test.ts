import {
  afterEach,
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
  deliverNotification: vi.fn(),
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

  mocks.deliverNotification.mockResolvedValue({
    delivered: false,
    reason: "notificationsDisabled",
  });

  mocks.runTransaction.mockImplementation(
    async (callback) => {
      const result = await callback({
        get: mocks.get,
        set: mocks.set,
      });

      // Delivery must never occur inside the
      // primary disconnection transaction.
      expect(mocks.deliverNotification)
        .not.toHaveBeenCalled();

      return result;
    },
  );
});

afterEach(() => {
  vi.restoreAllMocks();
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

      expect(mocks.deliverNotification)
        .toHaveBeenCalledExactlyOnceWith({
          type: "relationship.connection.disconnected",
          recipientUserId:
            actor === "user-a" ? "user-b" : "user-a",
          actorUserId: actor,
          connectionId: "connection-a",
          createdAt: result.disconnectedAt,
        });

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

  it("preserves successful disconnection when optional notification delivery fails", async () => {
    const warning = vi
      .spyOn(console, "warn")
      .mockImplementation(() => {});

    mocks.deliverNotification.mockRejectedValue(
      new Error("Notification delivery unavailable"),
    );

    const result = await disconnectOwnedConnection(
      "user-a",
      { connectionId: "connection-a" },
    );

    expect(result.disconnected).toBe(true);

    expect(mocks.set).toHaveBeenCalledWith(
      "connection:connection-a",
      expect.objectContaining({
        status: "disconnected",
        disconnectedByUserId: "user-a",
      }),
    );

    expect(mocks.set).toHaveBeenCalledWith(
      `pair:${pairId}`,
      expect.objectContaining({
        activeConnectionId: null,
      }),
    );

    expect(mocks.deliverNotification)
      .toHaveBeenCalledOnce();

    expect(warning).toHaveBeenCalledOnce();
  });

  it("does not deliver notifications when the disconnection transaction fails to commit", async () => {
    mocks.runTransaction.mockImplementation(
      async (callback) => {
        await callback({
          get: mocks.get,
          set: mocks.set,
        });

        throw new Error("Transaction commit failed");
      },
    );

    await expect(
      disconnectOwnedConnection(
        "user-a",
        { connectionId: "connection-a" },
      ),
    ).rejects.toThrow("Transaction commit failed");

    expect(mocks.deliverNotification)
      .not.toHaveBeenCalled();
  });

  it("rejects unrelated accounts", async () => {
    await expect(
      disconnectOwnedConnection(
        "user-c",
        { connectionId: "connection-a" },
      ),
    ).rejects.toThrow("PERMISSION_DENIED");

    expect(mocks.set).not.toHaveBeenCalled();
    expect(mocks.deliverNotification)
      .not.toHaveBeenCalled();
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
    expect(mocks.deliverNotification)
      .not.toHaveBeenCalled();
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
    expect(mocks.deliverNotification)
      .not.toHaveBeenCalled();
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
    expect(mocks.deliverNotification)
      .not.toHaveBeenCalled();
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
    expect(mocks.deliverNotification)
      .not.toHaveBeenCalled();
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
    expect(mocks.deliverNotification)
      .not.toHaveBeenCalled();
  });
});


vi.mock(
  "@/features/notifications/server/notificationDelivery",
  () => ({
    deliverRelationshipNotification:
      mocks.deliverNotification,
    prepareNotificationDelivery: vi.fn(),
  }),
);
