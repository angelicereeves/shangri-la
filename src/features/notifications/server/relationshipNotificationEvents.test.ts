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

import type {
  RelationshipInvitation,
} from "@/types/relationship/invitations";

import type {
  RelationshipConnection,
} from "@/types/relationship/connections";

vi.mock("server-only", () => ({}));

vi.mock("./notificationDelivery", () => ({
  prepareNotificationDelivery: vi.fn(),
}));

import {
  prepareNotificationDelivery,
} from "./notificationDelivery";

import {
  prepareInvitationReceivedNotification,
  prepareInvitationAcceptedNotification,
  prepareConnectionDisconnectedNotification,
} from "./relationshipNotificationEvents";

const prepare =
  vi.mocked(prepareNotificationDelivery);

const transaction =
  {} as Transaction;

const createdAt =
  "2026-12-28T10:00:00.000Z";

const acceptedAt =
  "2026-12-28T11:00:00.000Z";

const disconnectedAt =
  "2026-12-28T12:00:00.000Z";

const pending: RelationshipInvitation = {
  id: "invitation-a",
  senderUserId: "account-a",
  recipientUserId: "account-b",
  senderRelationshipId: null,
  recipientRelationshipId: null,
  method: "email",
  status: "pending",
  connectionCodeId: null,
  connectionId: null,
  createdAt,
  updatedAt: createdAt,
  expiresAt: "2027-01-04T10:00:00.000Z",
  resolvedAt: null,
  resolvedByUserId: null,
};

const accepted: RelationshipInvitation = {
  ...pending,
  status: "accepted",
  connectionId: "connection-a",
  senderRelationshipId: "relationship-a",
  recipientRelationshipId: "relationship-b",
  updatedAt: acceptedAt,
  resolvedAt: acceptedAt,
  resolvedByUserId: "account-b",
};

const connected: RelationshipConnection = {
  id: "connection-a",
  participantUserIds: [
    "account-a",
    "account-b",
  ],
  initiatedByUserId: "account-a",
  acceptedByUserId: "account-b",
  invitationId: "invitation-a",
  status: "connected",
  connectedAt: acceptedAt,
  updatedAt: acceptedAt,
  disconnectedAt: null,
  disconnectedByUserId: null,
};

const disconnected: RelationshipConnection = {
  ...connected,
  status: "disconnected",
  updatedAt: disconnectedAt,
  disconnectedAt,
  disconnectedByUserId: "account-a",
};

beforeEach(() => {
  vi.clearAllMocks();

  prepare.mockResolvedValue({
    result: {
      delivered: true,
      notificationId: "notification-a",
      created: true,
    },
    apply: vi.fn(),
  });
});

describe("invitation received notifications", () => {
  it("notifies the invited account", async () => {
    await prepareInvitationReceivedNotification(
      transaction,
      pending,
    );

    expect(prepare).toHaveBeenCalledExactlyOnceWith(
      transaction,
      {
        type: "relationship.invitation.received",
        recipientUserId: "account-b",
        actorUserId: "account-a",
        invitationId: "invitation-a",
        createdAt,
      },
    );
  });

  it("supports connection code invitations", async () => {
    await prepareInvitationReceivedNotification(
      transaction,
      {
        ...pending,
        method: "code",
        connectionCodeId: "code-a",
      },
    );

    expect(prepare).toHaveBeenCalledExactlyOnceWith(
      transaction,
      {
        type: "relationship.invitation.received",
        recipientUserId: "account-b",
        actorUserId: "account-a",
        invitationId: "invitation-a",
        createdAt,
      },
    );
  });

  it.each([
    "accepted",
    "declined",
    "cancelled",
    "expired",
  ] as const)(
    "rejects invitations with status %s",
    async (status) => {
      await expect(
        prepareInvitationReceivedNotification(
          transaction,
          {
            ...pending,
            status,
          },
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(prepare).not.toHaveBeenCalled();
    },
  );
});

describe("invitation accepted notifications", () => {
  it("notifies the original invitation sender", async () => {
    await prepareInvitationAcceptedNotification(
      transaction,
      accepted,
      connected,
    );

    expect(prepare).toHaveBeenCalledExactlyOnceWith(
      transaction,
      {
        type: "relationship.invitation.accepted",
        recipientUserId: "account-a",
        actorUserId: "account-b",
        invitationId: "invitation-a",
        connectionId: "connection-a",
        createdAt: acceptedAt,
      },
    );
  });

  it("rejects pending invitations", async () => {
    await expect(
      prepareInvitationAcceptedNotification(
        transaction,
        pending,
        connected,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(prepare).not.toHaveBeenCalled();
  });

  it("rejects mismatched connections", async () => {
    await expect(
      prepareInvitationAcceptedNotification(
        transaction,
        accepted,
        {
          ...connected,
          id: "connection-other",
        },
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects mismatched invitation identifiers", async () => {
    await expect(
      prepareInvitationAcceptedNotification(
        transaction,
        accepted,
        {
          ...connected,
          invitationId: "invitation-other",
        },
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects mismatched participants", async () => {
    await expect(
      prepareInvitationAcceptedNotification(
        transaction,
        accepted,
        {
          ...connected,
          initiatedByUserId: "outsider",
        },
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects disconnected connections", async () => {
    await expect(
      prepareInvitationAcceptedNotification(
        transaction,
        accepted,
        disconnected,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects missing resolution timestamps", async () => {
    await expect(
      prepareInvitationAcceptedNotification(
        transaction,
        {
          ...accepted,
          resolvedAt: null,
        },
        connected,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });
});

describe("connection disconnected notifications", () => {
  it("notifies the other participant", async () => {
    await prepareConnectionDisconnectedNotification(
      transaction,
      disconnected,
    );

    expect(prepare).toHaveBeenCalledExactlyOnceWith(
      transaction,
      {
        type: "relationship.connection.disconnected",
        recipientUserId: "account-b",
        actorUserId: "account-a",
        connectionId: "connection-a",
        createdAt: disconnectedAt,
      },
    );
  });

  it("supports disconnection by either participant", async () => {
    await prepareConnectionDisconnectedNotification(
      transaction,
      {
        ...disconnected,
        disconnectedByUserId: "account-b",
      },
    );

    expect(prepare).toHaveBeenCalledExactlyOnceWith(
      transaction,
      {
        type: "relationship.connection.disconnected",
        recipientUserId: "account-a",
        actorUserId: "account-b",
        connectionId: "connection-a",
        createdAt: disconnectedAt,
      },
    );
  });

  it("rejects active connections", async () => {
    await expect(
      prepareConnectionDisconnectedNotification(
        transaction,
        connected,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects missing disconnection timestamps", async () => {
    await expect(
      prepareConnectionDisconnectedNotification(
        transaction,
        {
          ...disconnected,
          disconnectedAt: null,
        },
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects missing disconnecting participants", async () => {
    await expect(
      prepareConnectionDisconnectedNotification(
        transaction,
        {
          ...disconnected,
          disconnectedByUserId: null,
        },
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects unrelated disconnecting accounts", async () => {
    await expect(
      prepareConnectionDisconnectedNotification(
        transaction,
        {
          ...disconnected,
          disconnectedByUserId: "outsider",
        },
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(prepare).not.toHaveBeenCalled();
  });
});
