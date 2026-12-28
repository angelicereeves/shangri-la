import {
  describe,
  expect,
  it,
} from "vitest";

import {
  appNotificationSchema,
  notificationPageSchema,
  notificationUnreadCountSchema,
} from "@/lib/validation/notifications/notifications";

import {
  NOTIFICATION_TYPES,
} from "@/types/notifications/notifications";

import {
  getNotificationCategory,
  getNotificationTarget,
  isMandatoryNotificationType,
  isNotificationUnread,
} from "./notificationPolicy";

const now = "2026-12-28T10:00:00.000Z";

const base = {
  id: "notification-1",
  recipientUserId: "owner-1",
  actorUserId: "actor-1",
  createdAt: now,
  readAt: null,
};

const invitation = {
  ...base,
  type: "relationship.invitation.received",
  invitationId: "invitation-1",
  mandatory: false,
};

const collaboration = {
  ...base,
  type: "collaboration.resource.changed",
  connectionId: "connection-1",
  mutationId: "mutation-1",
  resource: {
    module: "goals",
    resourceType: "goal",
    resourceId: "goal-1",
    ownerUserId: "owner-1",
  },
  operation: "progress.add",
  change: {
    actionLabel: "Added progress",
    resourceTitle: "Learn Albanian",
    changedFields: ["progress"],
  },
  mandatory: true,
};

const sharedResource = {
  ...base,
  type: "relationship.resource.shared",
  connectionId: "connection-1",
  grantId: "grant-1",
  grantRevision: 1,
  mandatory: false,
};

describe("unified notification contracts", () => {
  it("accepts existing collaborative notification documents", () => {
    expect(
      appNotificationSchema.parse(collaboration),
    ).toEqual(collaboration);
  });

  it("accepts received invitations", () => {
    expect(
      appNotificationSchema.parse(invitation),
    ).toEqual(invitation);
  });

  it("accepts accepted invitations", () => {
    expect(
      appNotificationSchema.safeParse({
        ...invitation,
        type: "relationship.invitation.accepted",
        connectionId: "connection-1",
      }).success,
    ).toBe(true);
  });

  it("accepts disconnected connections", () => {
    expect(
      appNotificationSchema.safeParse({
        ...base,
        type: "relationship.connection.disconnected",
        connectionId: "connection-1",
        mandatory: false,
      }).success,
    ).toBe(true);
  });

  it.each([
    "relationship.resource.shared",
    "relationship.resource.collaborationGranted",
    "relationship.resource.permissionRevoked",
  ])("accepts %s", (type) => {
    expect(
      appNotificationSchema.safeParse({
        ...sharedResource,
        type,
      }).success,
    ).toBe(true);
  });

  it("rejects unknown notification types", () => {
    expect(
      appNotificationSchema.safeParse({
        ...invitation,
        type: "unknown.event",
      }).success,
    ).toBe(false);
  });

  it("rejects self-generated relationship notifications", () => {
    expect(
      appNotificationSchema.safeParse({
        ...invitation,
        actorUserId: base.recipientUserId,
      }).success,
    ).toBe(false);
  });

  it("rejects collaborative notifications for nonowners", () => {
    expect(
      appNotificationSchema.safeParse({
        ...collaboration,
        recipientUserId: "different-owner",
      }).success,
    ).toBe(false);
  });

  it("rejects disabling mandatory owner notifications", () => {
    expect(
      appNotificationSchema.safeParse({
        ...collaboration,
        mandatory: false,
      }).success,
    ).toBe(false);
  });

  it("rejects incorrectly classified relationship notifications", () => {
    expect(
      appNotificationSchema.safeParse({
        ...invitation,
        mandatory: true,
      }).success,
    ).toBe(false);
  });

  it("rejects invalid read chronology", () => {
    expect(
      appNotificationSchema.safeParse({
        ...invitation,
        readAt: "2026-12-27T10:00:00.000Z",
      }).success,
    ).toBe(false);
  });

  it("accepts valid read chronology", () => {
    expect(
      appNotificationSchema.safeParse({
        ...invitation,
        readAt: "2026-12-28T11:00:00.000Z",
      }).success,
    ).toBe(true);
  });

  it("rejects arbitrary navigation URLs", () => {
    expect(
      appNotificationSchema.safeParse({
        ...invitation,
        url: "https://example.com",
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected private content", () => {
    expect(
      appNotificationSchema.safeParse({
        ...sharedResource,
        privateNotes: "Private information",
      }).success,
    ).toBe(false);
  });

  it("requires a positive grant revision", () => {
    expect(
      appNotificationSchema.safeParse({
        ...sharedResource,
        grantRevision: 0,
      }).success,
    ).toBe(false);
  });

  it("accepts a mixed notification page", () => {
    expect(
      notificationPageSchema.safeParse({
        items: [invitation, collaboration],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });

  it("validates unread counts", () => {
    expect(
      notificationUnreadCountSchema.safeParse({
        unreadCount: 12,
      }).success,
    ).toBe(true);

    expect(
      notificationUnreadCountSchema.safeParse({
        unreadCount: -1,
      }).success,
    ).toBe(false);
  });
});

describe("notification policies", () => {
  it.each(NOTIFICATION_TYPES)(
    "classifies mandatory status for %s",
    (type) => {
      expect(
        isMandatoryNotificationType(type),
      ).toBe(type === "collaboration.resource.changed");
    },
  );

  it("classifies notification categories", () => {
    expect(
      getNotificationCategory("collaboration.resource.changed"),
    ).toBe("collaboration");

    expect(
      getNotificationCategory("relationship.invitation.received"),
    ).toBe("relationship");
  });

  it("identifies unread notifications", () => {
    expect(
      isNotificationUnread(
        appNotificationSchema.parse(invitation),
      ),
    ).toBe(true);
  });

  it("identifies read notifications", () => {
    expect(
      isNotificationUnread(
        appNotificationSchema.parse({
          ...invitation,
          readAt: now,
        }),
      ),
    ).toBe(false);
  });

  it("targets the original owned resource", () => {
    expect(
      getNotificationTarget(
        appNotificationSchema.parse(collaboration),
      ),
    ).toEqual({
      kind: "ownedResource",
      resource: collaboration.resource,
    });
  });

  it("targets received invitations", () => {
    expect(
      getNotificationTarget(
        appNotificationSchema.parse(invitation),
      ),
    ).toEqual({
      kind: "invitation",
      invitationId: "invitation-1",
    });
  });

  it("targets shared resources", () => {
    expect(
      getNotificationTarget(
        appNotificationSchema.parse(sharedResource),
      ),
    ).toEqual({
      kind: "sharedResource",
      grantId: "grant-1",
      connectionId: "connection-1",
    });
  });

  it("does not target revoked shared resources", () => {
    expect(
      getNotificationTarget(
        appNotificationSchema.parse({
          ...sharedResource,
          type: "relationship.resource.permissionRevoked",
        }),
      ),
    ).toEqual({
      kind: "notificationHistory",
    });
  });

  it("does not target disconnected shared resources", () => {
    expect(
      getNotificationTarget(
        appNotificationSchema.parse({
          ...base,
          type: "relationship.connection.disconnected",
          connectionId: "connection-1",
          mandatory: false,
        }),
      ),
    ).toEqual({
      kind: "notificationHistory",
    });
  });
});

