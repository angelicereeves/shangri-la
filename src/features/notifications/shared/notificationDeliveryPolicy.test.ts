import {
  describe,
  expect,
  it,
} from "vitest";

import {
  RELATIONSHIP_NOTIFICATION_TYPES,
} from "@/types/notifications/notifications";

import {
  getNotificationPreferenceKey,
  resolveNotificationDelivery,
} from "./notificationDeliveryPolicy";

const enabled = {
  enabled: true,
  relationshipNotifications: true,
  sharingNotifications: true,
};

const disabled = {
  enabled: false,
  relationshipNotifications: false,
  sharingNotifications: false,
};

describe("mandatory notification delivery", () => {
  it("delivers collaborative owner notifications when enabled", () => {
    expect(
      resolveNotificationDelivery(
        "collaboration.resource.changed",
        enabled,
      ),
    ).toEqual({
      deliver: true,
      reason: "mandatory",
    });
  });

  it("delivers collaborative owner notifications when every preference is disabled", () => {
    expect(
      resolveNotificationDelivery(
        "collaboration.resource.changed",
        disabled,
      ),
    ).toEqual({
      deliver: true,
      reason: "mandatory",
    });
  });

  it("does not assign mandatory notifications an optional preference", () => {
    expect(
      getNotificationPreferenceKey(
        "collaboration.resource.changed",
      ),
    ).toBeNull();
  });
});

describe("optional notification delivery", () => {
  it.each(RELATIONSHIP_NOTIFICATION_TYPES)(
    "delivers enabled notification type %s",
    (type) => {
      expect(
        resolveNotificationDelivery(type, enabled),
      ).toEqual({
        deliver: true,
        reason: "enabled",
      });
    },
  );

  it.each(RELATIONSHIP_NOTIFICATION_TYPES)(
    "suppresses %s when global notifications are disabled",
    (type) => {
      expect(
        resolveNotificationDelivery(type, disabled),
      ).toEqual({
        deliver: false,
        reason: "notificationsDisabled",
      });
    },
  );

  it("suppresses relationship notifications independently", () => {
    expect(
      resolveNotificationDelivery(
        "relationship.invitation.received",
        {
          ...enabled,
          relationshipNotifications: false,
        },
      ),
    ).toEqual({
      deliver: false,
      reason: "categoryDisabled",
    });
  });

  it("suppresses sharing notifications independently", () => {
    expect(
      resolveNotificationDelivery(
        "relationship.resource.shared",
        {
          ...enabled,
          sharingNotifications: false,
        },
      ),
    ).toEqual({
      deliver: false,
      reason: "categoryDisabled",
    });
  });

  it("preserves sharing notifications when relationship notifications are disabled", () => {
    expect(
      resolveNotificationDelivery(
        "relationship.resource.shared",
        {
          ...enabled,
          relationshipNotifications: false,
        },
      ).deliver,
    ).toBe(true);
  });

  it("preserves relationship notifications when sharing notifications are disabled", () => {
    expect(
      resolveNotificationDelivery(
        "relationship.invitation.accepted",
        {
          ...enabled,
          sharingNotifications: false,
        },
      ).deliver,
    ).toBe(true);
  });
});
