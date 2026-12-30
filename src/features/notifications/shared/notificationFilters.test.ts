import {
  describe,
  expect,
  it,
} from "vitest";

import type {
  AppNotification,
} from "@/types/notifications/notifications";

import {
  DEFAULT_NOTIFICATION_FILTERS,
  filterNotifications,
  getNotificationFilterCategory,
  hasActiveNotificationFilters,
} from "./notificationFilters";

const base = {
  recipientUserId: "owner-a",
  actorUserId: "actor-b",
  createdAt: "2026-12-28T12:00:00.000Z",
  mandatory: false as const,
};

const notifications: AppNotification[] = [
  {
    ...base,
    id: "invitation",
    type: "relationship.invitation.received",
    invitationId: "invitation-a",
    readAt: null,
  },
  {
    ...base,
    id: "shared",
    type: "relationship.resource.shared",
    connectionId: "connection-a",
    grantId: "grant-a",
    grantRevision: 1,
    readAt: "2026-12-28T13:00:00.000Z",
  },
  {
    ...base,
    id: "collaboration",
    type: "collaboration.resource.changed",
    mandatory: true,
    connectionId: "connection-a",
    mutationId: "mutation-a",
    operation: "progress.record",
    resource: {
      module: "goals",
      resourceType: "goal",
      resourceId: "goal-a",
      ownerUserId: "owner-a",
    },
    change: {
      resourceTitle: "Learn Albanian",
      actionLabel: "Progress recorded",
      changedFields: ["progress"],
    },
    readAt: null,
  },
];

describe("notification filters", () => {
  it("returns all notifications by default", () => {
    expect(
      filterNotifications(
        notifications,
        DEFAULT_NOTIFICATION_FILTERS,
      ),
    ).toEqual(notifications);
  });

  it("filters unread notifications", () => {
    expect(
      filterNotifications(notifications, {
        status: "unread",
        category: "all",
      }).map((item) => item.id),
    ).toEqual([
      "invitation",
      "collaboration",
    ]);
  });

  it("filters read notifications", () => {
    expect(
      filterNotifications(notifications, {
        status: "read",
        category: "all",
      }).map((item) => item.id),
    ).toEqual(["shared"]);
  });

  it.each([
    ["relationship", "invitation"],
    ["sharing", "shared"],
    ["collaboration", "collaboration"],
  ] as const)(
    "filters the %s category",
    (category, expectedId) => {
      expect(
        filterNotifications(notifications, {
          status: "all",
          category,
        }).map((item) => item.id),
      ).toEqual([expectedId]);
    },
  );

  it("combines status and category filters", () => {
    expect(
      filterNotifications(notifications, {
        status: "unread",
        category: "sharing",
      }),
    ).toEqual([]);

    expect(
      filterNotifications(notifications, {
        status: "unread",
        category: "collaboration",
      }).map((item) => item.id),
    ).toEqual(["collaboration"]);
  });

  it("classifies mandatory collaboration activity", () => {
    expect(
      getNotificationFilterCategory(
        notifications[2],
      ),
    ).toBe("collaboration");
  });

  it("preserves original notification order", () => {
    const original = [...notifications];

    filterNotifications(notifications, {
      status: "unread",
      category: "all",
    });

    expect(notifications).toEqual(original);
  });

  it("detects active filters", () => {
    expect(
      hasActiveNotificationFilters(
        DEFAULT_NOTIFICATION_FILTERS,
      ),
    ).toBe(false);

    expect(
      hasActiveNotificationFilters({
        status: "unread",
        category: "all",
      }),
    ).toBe(true);

    expect(
      hasActiveNotificationFilters({
        status: "all",
        category: "sharing",
      }),
    ).toBe(true);
  });
});
