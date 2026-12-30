import {
  describe,
  expect,
  it,
} from "vitest";

import {
  appNotificationSchema,
} from "@/lib/validation/notifications/notifications";

import {
  setNotificationReadStateSchema,
  setBulkNotificationReadStateSchema,
  markAllNotificationsReadSchema,
  bulkNotificationReadStateResultSchema,
} from "@/lib/validation/notifications/mutations";

import {
  transitionNotificationReadState,
} from "./notificationReadState";

const createdAt =
  "2026-12-28T10:00:00.000Z";

const later =
  "2026-12-28T11:00:00.000Z";

const latest =
  "2026-12-28T12:00:00.000Z";

const notification =
  appNotificationSchema.parse({
    id: "notification-a",
    type: "relationship.invitation.received",
    recipientUserId: "owner-a",
    actorUserId: "actor-a",
    invitationId: "invitation-a",
    mandatory: false,
    createdAt,
    readAt: null,
  });

const mandatoryNotification =
  appNotificationSchema.parse({
    id: "notification-b",
    type: "collaboration.resource.changed",
    recipientUserId: "owner-a",
    actorUserId: "actor-a",
    connectionId: "connection-a",
    mutationId: "mutation-a",

    resource: {
      module: "goals",
      resourceType: "goal",
      resourceId: "goal-a",
      ownerUserId: "owner-a",
    },

    operation: "progress.add",

    change: {
      actionLabel: "Added progress",
      resourceTitle: "Learn Albanian",
      changedFields: ["progress"],
    },

    mandatory: true,
    createdAt,
    readAt: null,
  });

describe("notification read-state transitions", () => {
  it("marks unread notifications as read", () => {
    const transition =
      transitionNotificationReadState(
        notification,
        "owner-a",
        "read",
        later,
      );

    expect(transition.result).toEqual({
      notificationId: notification.id,
      readAt: later,
      changed: true,
    });
  });

  it("marks read notifications as unread", () => {
    const transition =
      transitionNotificationReadState(
        {
          ...notification,
          readAt: later,
        },
        "owner-a",
        "unread",
        latest,
      );

    expect(transition.result).toEqual({
      notificationId: notification.id,
      readAt: null,
      changed: true,
    });
  });

  it("preserves the original read timestamp", () => {
    const transition =
      transitionNotificationReadState(
        {
          ...notification,
          readAt: later,
        },
        "owner-a",
        "read",
        latest,
      );

    expect(transition.result).toEqual({
      notificationId: notification.id,
      readAt: later,
      changed: false,
    });
  });

  it("does not modify already-unread notifications", () => {
    const transition =
      transitionNotificationReadState(
        notification,
        "owner-a",
        "unread",
        later,
      );

    expect(transition.notification)
      .toBe(notification);

    expect(transition.result.changed)
      .toBe(false);
  });

  it("preserves all original notification content", () => {
    const transition =
      transitionNotificationReadState(
        notification,
        "owner-a",
        "read",
        later,
      );

    expect(transition.notification).toEqual({
      ...notification,
      readAt: later,
    });
  });

  it("does not mutate the input object", () => {
    const frozen =
      Object.freeze({
        ...notification,
      });

    transitionNotificationReadState(
      frozen,
      "owner-a",
      "read",
      later,
    );

    expect(frozen.readAt).toBeNull();
  });

  it("allows mandatory notifications to be read", () => {
    const transition =
      transitionNotificationReadState(
        mandatoryNotification,
        "owner-a",
        "read",
        later,
      );

    expect(transition.notification.mandatory)
      .toBe(true);

    expect(transition.notification.readAt)
      .toBe(later);
  });

  it("allows mandatory notifications to become unread", () => {
    const transition =
      transitionNotificationReadState(
        {
          ...mandatoryNotification,
          readAt: later,
        },
        "owner-a",
        "unread",
        latest,
      );

    expect(transition.notification.mandatory)
      .toBe(true);

    expect(transition.notification.readAt)
      .toBeNull();
  });

  it("rejects cross-account mutations", () => {
    expect(() =>
      transitionNotificationReadState(
        notification,
        "outsider",
        "read",
        later,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "PERMISSION_DENIED",
      }),
    );
  });

  it("prevents invalid read chronology", () => {
    const transition =
      transitionNotificationReadState(
        notification,
        "owner-a",
        "read",
        "2026-12-28T09:00:00.000Z",
      );

    expect(transition.result.readAt)
      .toBe(createdAt);
  });

  it("rejects invalid timestamps", () => {
    expect(() =>
      transitionNotificationReadState(
        notification,
        "owner-a",
        "read",
        "invalid",
      ),
    ).toThrow();
  });
});

describe("notification mutation validation", () => {
  it("accepts valid individual mutations", () => {
    expect(
      setNotificationReadStateSchema.safeParse({
        notificationId: "notification-a",
        state: "read",
      }).success,
    ).toBe(true);
  });

  it("rejects arbitrary account overrides", () => {
    expect(
      setNotificationReadStateSchema.safeParse({
        notificationId: "notification-a",
        state: "read",
        recipientUserId: "other-account",
      }).success,
    ).toBe(false);
  });

  it("rejects attempts to change notification content", () => {
    expect(
      setNotificationReadStateSchema.safeParse({
        notificationId: "notification-a",
        state: "read",
        mandatory: false,
      }).success,
    ).toBe(false);
  });

  it("rejects duplicate bulk identifiers", () => {
    expect(
      setBulkNotificationReadStateSchema.safeParse({
        notificationIds: ["a", "a"],
        state: "read",
      }).success,
    ).toBe(false);
  });

  it("rejects empty bulk requests", () => {
    expect(
      setBulkNotificationReadStateSchema.safeParse({
        notificationIds: [],
        state: "read",
      }).success,
    ).toBe(false);
  });

  it("accepts 100 selected notifications", () => {
    expect(
      setBulkNotificationReadStateSchema.safeParse({
        notificationIds:
          Array.from(
            { length: 100 },
            (_, index) => `notification-${index}`,
          ),

        state: "read",
      }).success,
    ).toBe(true);
  });

  it("rejects oversized bulk requests", () => {
    expect(
      setBulkNotificationReadStateSchema.safeParse({
        notificationIds:
          Array.from(
            { length: 101 },
            (_, index) => `notification-${index}`,
          ),

        state: "read",
      }).success,
    ).toBe(false);
  });

  it("accepts an initial mark-all request", () => {
    expect(
      markAllNotificationsReadSchema.parse({}),
    ).toEqual({});
  });

  it("accepts a continuation cutoff", () => {
    expect(
      markAllNotificationsReadSchema.parse({
        cutoff: later,
      }),
    ).toEqual({
      cutoff: later,
    });
  });

  it("rejects invalid continuation cutoffs", () => {
    expect(
      markAllNotificationsReadSchema.safeParse({
        cutoff: "invalid",
      }).success,
    ).toBe(false);
  });

  it("rejects inconsistent bulk mutation results", () => {
    expect(
      bulkNotificationReadStateResultSchema.safeParse({
        results: [
          {
            notificationId: "notification-a",
            readAt: later,
            changed: true,
          },
        ],

        changedCount: 0,
      }).success,
    ).toBe(false);
  });
});
