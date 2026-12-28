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
    userNotificationAdminRef:
      vi.fn((owner: string, id: string) => ({
        owner,
        id,
      })),
  }),
);

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  CollaborativeMutationContext,
  CollaborativeChangeSummary,
} from "@/types/relationship/collaboration";

import {
  buildCollaborativeOwnerNotification,
  parseStoredCollaborativeNotification,
  persistCollaborativeOwnerNotification,
} from "./collaborativeOwnerNotification";

import {
  createCollaborativeNotificationId,
} from "../collaboration/mutationIdentity";

const context: CollaborativeMutationContext = {
  mutationId: "mutation-a",
  actorUserId: "actor-a",
  ownerUserId: "owner-a",
  connectionId: "connection-a",
  grantId: "grant-a",
  grantRevision: 1,

  resource: {
    module: "goals",
    resourceType: "goal",
    resourceId: "goal-a",
    ownerUserId: "owner-a",
  },

  operation: "progress.record",
  capability: "progress.add",
  occurredAt: "2026-12-28T10:00:00.000Z",
};

const change: CollaborativeChangeSummary = {
  actionLabel: "Added goal progress",
  resourceTitle: "Learn geography",
  changedFields: ["progress"],
};

function createNotification() {
  return buildCollaborativeOwnerNotification(
    context,
    change,
  );
}

describe("collaborative owner notification construction", () => {
  it("targets the original resource owner", () => {
    const notification =
      createNotification();

    expect(notification.recipientUserId)
      .toBe(context.ownerUserId);

    expect(notification.actorUserId)
      .toBe(context.actorUserId);
  });

  it("preserves resource and mutation attribution", () => {
    const notification =
      createNotification();

    expect(notification.resource)
      .toEqual(context.resource);

    expect(notification.mutationId)
      .toBe(context.mutationId);

    expect(notification.connectionId)
      .toBe(context.connectionId);

    expect(notification.operation)
      .toBe(context.operation);
  });

  it("creates mandatory unread notifications", () => {
    const notification =
      createNotification();

    expect(notification.mandatory).toBe(true);
    expect(notification.readAt).toBeNull();
  });

  it("uses deterministic notification identifiers", () => {
    const notification =
      createNotification();

    expect(notification.id).toBe(
      createCollaborativeNotificationId(
        context.ownerUserId,
        context.actorUserId,
        context.mutationId,
      ),
    );
  });

  it("preserves change metadata", () => {
    expect(
      createNotification().change,
    ).toEqual(change);
  });

  it("preserves the mutation timestamp", () => {
    expect(
      createNotification().createdAt,
    ).toBe(context.occurredAt);
  });
});

describe("collaborative notification integrity", () => {
  it("accepts valid persisted notifications", () => {
    const notification =
      createNotification();

    expect(
      parseStoredCollaborativeNotification(
        notification,
        context.ownerUserId,
        notification.id,
      ),
    ).toEqual(notification);
  });

  it("rejects incorrect owner paths", () => {
    const notification =
      createNotification();

    expect(() =>
      parseStoredCollaborativeNotification(
        notification,
        "another-owner",
        notification.id,
      ),
    ).toThrow(
      "Collaborative notification identity mismatch",
    );
  });

  it("rejects incorrect notification paths", () => {
    const notification =
      createNotification();

    expect(() =>
      parseStoredCollaborativeNotification(
        notification,
        context.ownerUserId,
        "incorrect-id",
      ),
    ).toThrow(
      "Collaborative notification identity mismatch",
    );
  });

  it("rejects noncanonical notification identifiers", () => {
    const notification = {
      ...createNotification(),
      id: "incorrect-id",
    };

    expect(() =>
      parseStoredCollaborativeNotification(
        notification,
        context.ownerUserId,
        notification.id,
      ),
    ).toThrow(
      "Collaborative notification identity mismatch",
    );
  });

  it("accepts valid previously read notifications", () => {
    const notification = {
      ...createNotification(),
      readAt: "2026-12-28T11:00:00.000Z",
    };

    expect(
      parseStoredCollaborativeNotification(
        notification,
        context.ownerUserId,
        notification.id,
      ).readAt,
    ).toBe(notification.readAt);
  });
});

describe("collaborative notification persistence", () => {
  it("creates the notification within the supplied transaction", () => {
    const create = vi.fn();

    const transaction = {
      create,
    } as unknown as Transaction;

    const notification =
      createNotification();

    persistCollaborativeOwnerNotification(
      transaction,
      notification,
    );

    expect(create).toHaveBeenCalledTimes(1);

    expect(create).toHaveBeenCalledWith(
      {
        owner: context.ownerUserId,
        id: notification.id,
      },
      notification,
    );
  });

  it("rejects already-read notifications during creation", () => {
    const create = vi.fn();

    const transaction = {
      create,
    } as unknown as Transaction;

    expect(() =>
      persistCollaborativeOwnerNotification(
        transaction,
        {
          ...createNotification(),
          readAt: "2026-12-28T11:00:00.000Z",
        },
      ),
    ).toThrow(
      "New notifications must be unread",
    );

    expect(create).not.toHaveBeenCalled();
  });
});
