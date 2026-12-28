import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

vi.mock(
  "@/lib/firebase/relationshipAdminReferences",
  () => ({
    userNotificationAdminRef: vi.fn(),
  }),
);

import type {
  RelationshipNotificationCreationInput,
} from "@/types/notifications/creation";

import {
  createRelationshipNotificationId,
} from "./notificationIdentity";

import {
  buildRelationshipNotification,
  parseStoredAppNotification,
} from "./notificationIntegrity";

import {
  assertMatchingNotificationEvent,
} from "./notificationDeduplication";

const now = "2026-12-28T10:00:00.000Z";
const later = "2026-12-28T11:00:00.000Z";

const invitation = {
  type: "relationship.invitation.received",
  recipientUserId: "recipient-a",
  actorUserId: "actor-a",
  invitationId: "invitation-a",
  createdAt: now,
} as const satisfies RelationshipNotificationCreationInput;

const sharing = {
  type: "relationship.resource.shared",
  recipientUserId: "recipient-a",
  actorUserId: "actor-a",
  connectionId: "connection-a",
  grantId: "grant-a",
  grantRevision: 1,
  createdAt: now,
} as const satisfies RelationshipNotificationCreationInput;

describe("notification identity", () => {
  it("generates deterministic identifiers", () => {
    expect(
      createRelationshipNotificationId(invitation),
    ).toBe(
      createRelationshipNotificationId(invitation),
    );
  });

  it("generates SHA-256 identifiers", () => {
    expect(
      createRelationshipNotificationId(invitation),
    ).toMatch(/^[a-f0-9]{64}$/);
  });

  it("ignores retry timestamps", () => {
    expect(
      createRelationshipNotificationId(invitation),
    ).toBe(
      createRelationshipNotificationId({
        ...invitation,
        createdAt: later,
      }),
    );
  });

  it("isolates recipient identities", () => {
    expect(
      createRelationshipNotificationId(invitation),
    ).not.toBe(
      createRelationshipNotificationId({
        ...invitation,
        recipientUserId: "recipient-b",
      }),
    );
  });

  it("distinguishes separate invitations", () => {
    expect(
      createRelationshipNotificationId(invitation),
    ).not.toBe(
      createRelationshipNotificationId({
        ...invitation,
        invitationId: "invitation-b",
      }),
    );
  });

  it("distinguishes invitation event types", () => {
    expect(
      createRelationshipNotificationId(invitation),
    ).not.toBe(
      createRelationshipNotificationId({
        ...invitation,
        type: "relationship.invitation.accepted",
        connectionId: "connection-a",
      }),
    );
  });

  it("distinguishes sharing revisions", () => {
    expect(
      createRelationshipNotificationId(sharing),
    ).not.toBe(
      createRelationshipNotificationId({
        ...sharing,
        grantRevision: 2,
      }),
    );
  });

  it("distinguishes sharing event types", () => {
    expect(
      createRelationshipNotificationId(sharing),
    ).not.toBe(
      createRelationshipNotificationId({
        ...sharing,
        type:
          "relationship.resource.permissionRevoked",
      }),
    );
  });
});

describe("notification construction", () => {
  it("creates unread notifications", () => {
    expect(
      buildRelationshipNotification(invitation),
    ).toMatchObject({
      readAt: null,
      mandatory: false,
      recipientUserId: invitation.recipientUserId,
    });
  });

  it("rejects self-notifications", () => {
    expect(() =>
      buildRelationshipNotification({
        ...invitation,
        actorUserId: invitation.recipientUserId,
      }),
    ).toThrow();
  });

  it("rejects invalid event timestamps", () => {
    expect(() =>
      buildRelationshipNotification({
        ...invitation,
        createdAt: "invalid",
      }),
    ).toThrow();
  });

  it("rejects unexpected sensitive fields", () => {
    const input = {
      ...invitation,
      privateNotes: "Private information",
    };

    expect(() =>
      buildRelationshipNotification(input),
    ).toThrow();
  });
});

describe("stored notification integrity", () => {
  it("accepts canonical stored notifications", () => {
    const notification =
      buildRelationshipNotification(invitation);

    expect(
      parseStoredAppNotification(
        notification,
        notification.recipientUserId,
        notification.id,
      ),
    ).toEqual(notification);
  });

  it("rejects incorrect recipient paths", () => {
    const notification =
      buildRelationshipNotification(invitation);

    expect(() =>
      parseStoredAppNotification(
        notification,
        "different-recipient",
        notification.id,
      ),
    ).toThrow(expect.objectContaining({
      code: "INTEGRITY_ERROR",
    }));
  });

  it("rejects noncanonical notification identifiers", () => {
    const notification = {
      ...buildRelationshipNotification(invitation),
      id: "a".repeat(64),
    };

    expect(() =>
      parseStoredAppNotification(
        notification,
        notification.recipientUserId,
        notification.id,
      ),
    ).toThrow(expect.objectContaining({
      code: "INTEGRITY_ERROR",
    }));
  });

  it("rejects malformed notification documents", () => {
    expect(() =>
      parseStoredAppNotification(
        {},
        "recipient-a",
        "notification-a",
      ),
    ).toThrow(expect.objectContaining({
      code: "INTEGRITY_ERROR",
    }));
  });
});

describe("notification deduplication", () => {
  it("accepts identical event retries", () => {
    const existing =
      buildRelationshipNotification(invitation);

    const candidate =
      buildRelationshipNotification(invitation);

    expect(() =>
      assertMatchingNotificationEvent(
        existing,
        candidate,
      ),
    ).not.toThrow();
  });

  it("accepts retries with different timestamps", () => {
    const existing =
      buildRelationshipNotification(invitation);

    const candidate =
      buildRelationshipNotification({
        ...invitation,
        createdAt: later,
      });

    expect(() =>
      assertMatchingNotificationEvent(
        existing,
        candidate,
      ),
    ).not.toThrow();
  });

  it("accepts retries after a notification is read", () => {
    const existing = {
      ...buildRelationshipNotification(invitation),
      readAt: later,
    };

    expect(() =>
      assertMatchingNotificationEvent(
        existing,
        buildRelationshipNotification(invitation),
      ),
    ).not.toThrow();
  });

  it("rejects conflicting actor identities", () => {
    const existing =
      buildRelationshipNotification(invitation);

    const candidate =
      buildRelationshipNotification({
        ...invitation,
        actorUserId: "different-actor",
      });

    expect(() =>
      assertMatchingNotificationEvent(
        existing,
        candidate,
      ),
    ).toThrow(expect.objectContaining({
      code: "INTEGRITY_ERROR",
    }));
  });

  it("rejects conflicting connection identities", () => {
    const existing =
      buildRelationshipNotification(sharing);

    const candidate =
      buildRelationshipNotification({
        ...sharing,
        connectionId: "different-connection",
      });

    expect(() =>
      assertMatchingNotificationEvent(
        existing,
        candidate,
      ),
    ).toThrow(expect.objectContaining({
      code: "INTEGRITY_ERROR",
    }));
  });
});

