import {
  describe,
  expect,
  it,
} from "vitest";

import {
  notificationPreferencesSchema,
  notificationPreferencePatchSchema,
} from "@/lib/validation/preferences";

const historicalPreferences = {
  enabled: true,
  scheduleReminders: true,
  habitReminders: true,
  hydrationReminders: true,
  journalReminders: true,
  weeklyReviewReminders: true,
};

describe("notification preference compatibility", () => {
  it("accepts historical preference documents", () => {
    expect(
      notificationPreferencesSchema.parse(
        historicalPreferences,
      ),
    ).toEqual({
      ...historicalPreferences,
      relationshipNotifications: true,
      sharingNotifications: true,
    });
  });

  it("preserves explicitly disabled preferences", () => {
    expect(
      notificationPreferencesSchema.parse({
        ...historicalPreferences,
        relationshipNotifications: false,
        sharingNotifications: false,
      }),
    ).toEqual({
      ...historicalPreferences,
      relationshipNotifications: false,
      sharingNotifications: false,
    });
  });

  it("does not inject defaults into partial updates", () => {
    expect(
      notificationPreferencePatchSchema.parse({
        enabled: false,
      }),
    ).toEqual({
      enabled: false,
    });
  });

  it("supports independent relationship preference updates", () => {
    expect(
      notificationPreferencePatchSchema.parse({
        relationshipNotifications: false,
      }),
    ).toEqual({
      relationshipNotifications: false,
    });
  });

  it("supports independent sharing preference updates", () => {
    expect(
      notificationPreferencePatchSchema.parse({
        sharingNotifications: false,
      }),
    ).toEqual({
      sharingNotifications: false,
    });
  });

  it("rejects attempts to disable mandatory collaboration notifications", () => {
    expect(
      notificationPreferencePatchSchema.safeParse({
        collaborativeOwnerNotifications: false,
      }).success,
    ).toBe(false);
  });

  it("rejects empty preference updates", () => {
    expect(
      notificationPreferencePatchSchema.safeParse({}).success,
    ).toBe(false);
  });
});
