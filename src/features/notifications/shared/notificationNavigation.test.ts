import { describe, expect, it } from "vitest";

import type { AppNotification } from "@/types/notifications/notifications";

import { getNotificationDestination } from "./notificationNavigation";

const base = {
  id: "notification-a",
  recipientUserId: "user-a",
  actorUserId: "user-b",
  createdAt: "2026-12-31T12:00:00.000Z",
  readAt: null,
  mandatory: false as const,
};

describe("notification destinations", () => {
  it("routes invitations to relationship connections", () => {
    const notification: AppNotification = {
      ...base,
      type: "relationship.invitation.received",
      invitationId: "invitation-a",
    };

    expect(getNotificationDestination(notification)).toBe(
      "/relationship?section=connections",
    );
  });

  it("routes sharing notifications to the shared-resource workspace", () => {
    const notification: AppNotification = {
      ...base,
      type: "relationship.resource.shared",
      connectionId: "connection-a",
      grantId: "grant/a",
      grantRevision: 1,
    };

    expect(getNotificationDestination(notification)).toBe(
      "/relationship?section=shared-with-me&grantId=grant%2Fa",
    );
  });

  it.each([
    ["schedule", "/schedule"],
    ["habits", "/habits"],
    ["goals", "/goals"],
    ["growth", "/growth"],
  ] as const)("routes collaborative %s changes to its module", (module, route) => {
    const notification: AppNotification = {
      ...base,
      type: "collaboration.resource.changed",
      mandatory: true,
      connectionId: "connection-a",
      mutationId: "mutation-a",
      operation: "resource.update",
      resource: {
        module,
        resourceType: "resource",
        resourceId: "resource-a",
        ownerUserId: "user-a",
      },
      change: {
        resourceTitle: "Resource",
        actionLabel: "Updated",
        changedFields: ["title"],
      },
    };

    expect(getNotificationDestination(notification)).toBe(route);
  });
});
