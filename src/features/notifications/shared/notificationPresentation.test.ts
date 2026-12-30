import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  AppNotification,
} from "@/types/notifications/notifications";

import {
  getNotificationPresentation,
} from "./notificationPresentation";

const base = {
  id: "notification-a",
  recipientUserId: "account-a",
  actorUserId: "account-b",
  createdAt: "2026-12-28T12:00:00.000Z",
  readAt: null,
  mandatory: false as const,
};

const resource = {
  ...base,
  connectionId: "connection-a",
  grantId: "grant-a",
  grantRevision: 1,
};

const notifications: AppNotification[] = [
  {
    ...base,
    type: "relationship.invitation.received",
    invitationId: "invitation-a",
  },
  {
    ...base,
    type: "relationship.invitation.accepted",
    invitationId: "invitation-a",
    connectionId: "connection-a",
  },
  {
    ...base,
    type: "relationship.connection.disconnected",
    connectionId: "connection-a",
  },
  {
    ...resource,
    type: "relationship.resource.shared",
  },
  {
    ...resource,
    type: "relationship.resource.collaborationGranted",
  },
  {
    ...resource,
    type: "relationship.resource.permissionRevoked",
  },
  {
    ...base,
    type: "collaboration.resource.changed",
    mandatory: true,
    connectionId: "connection-a",
    mutationId: "mutation-a",
    operation: "progress.record",
    resource: {
      module: "goals",
      resourceType: "goal",
      resourceId: "goal-a",
      ownerUserId: "account-a",
    },
    change: {
      resourceTitle: "Learn Albanian",
      actionLabel: "Progress recorded",
      changedFields: ["progress"],
    },
  },
];

describe("notification presentation", () => {
  it.each(notifications)(
    "presents $type",
    (notification) => {
      const result =
        getNotificationPresentation(notification);

      expect(result.title.length)
        .toBeGreaterThan(0);

      expect(result.description.length)
        .toBeGreaterThan(0);

      expect(result.category.length)
        .toBeGreaterThan(0);

      expect(result.icon).toBeDefined();
    },
  );

  it.each(notifications)(
    "does not expose raw account identifiers for $type",
    (notification) => {
      const result = JSON.stringify(
        getNotificationPresentation(notification),
      );

      expect(result).not.toContain("account-a");
      expect(result).not.toContain("account-b");
      expect(result).not.toContain("connection-a");
      expect(result).not.toContain("grant-a");
    },
  );

  it("describes collaborative changes", () => {
    const notification =
      notifications[notifications.length - 1];

    expect(
      getNotificationPresentation(notification),
    ).toMatchObject({
      title: "Learn Albanian was updated",
      description: "Progress recorded",
      category: "Collaborative activity",
      icon: "activity",
    });
  });

  it("distinguishes permission reductions", () => {
    expect(
      getNotificationPresentation({
        ...resource,
        type: "relationship.resource.permissionRevoked",
      }),
    ).toMatchObject({
      tone: "warning",
      icon: "permission",
    });
  });
});
