import {
  describe,
  expect,
  it,
} from "vitest";

import {
  notificationPreferencesSchema,
  notificationPreferencePatchSchema,
} from "./preferences";

const legacyPreferences = {
  enabled: false,
  scheduleReminders: false,
  habitReminders: false,
  hydrationReminders: false,
  journalReminders: false,
  weeklyReviewReminders: false,
};

describe("notification preference compatibility", () => {
  it("preserves compatibility with legacy accounts", () => {
    expect(
      notificationPreferencesSchema.parse(
        legacyPreferences,
      ),
    ).toEqual({
      ...legacyPreferences,
      relationshipNotifications: true,
      sharingNotifications: true,
    });
  });

  it("preserves explicitly disabled preferences", () => {
    expect(
      notificationPreferencesSchema.parse({
        ...legacyPreferences,
        relationshipNotifications: false,
        sharingNotifications: false,
      }),
    ).toEqual({
      ...legacyPreferences,
      relationshipNotifications: false,
      sharingNotifications: false,
    });
  });

  it("supports partially migrated preferences", () => {
    expect(
      notificationPreferencesSchema.parse({
        ...legacyPreferences,
        relationshipNotifications: false,
      }),
    ).toEqual({
      ...legacyPreferences,
      relationshipNotifications: false,
      sharingNotifications: true,
    });
  });

  it.each([
    "relationshipNotifications",
    "sharingNotifications",
  ] as const)(
    "supports independent updates to %s",
    (key) => {
      expect(
        notificationPreferencePatchSchema.parse({
          [key]: false,
        }),
      ).toEqual({
        [key]: false,
      });
    },
  );

  it("does not overwrite category selections when disabling optional notifications", () => {
    expect(
      notificationPreferencePatchSchema.parse({
        enabled: false,
      }),
    ).toEqual({
      enabled: false,
    });
  });

  it.each([
    "relationshipNotifications",
    "sharingNotifications",
  ] as const)(
    "rejects non-boolean values for %s",
    (key) => {
      for (const value of [
        "true",
        "false",
        0,
        1,
        null,
        {},
        [],
      ]) {
        expect(
          notificationPreferencePatchSchema.safeParse({
            [key]: value,
          }).success,
        ).toBe(false);
      }
    },
  );

  it("rejects empty preference updates", () => {
    expect(
      notificationPreferencePatchSchema.safeParse({})
        .success,
    ).toBe(false);
  });

  it("rejects attempts to configure mandatory notifications", () => {
    expect(
      notificationPreferencePatchSchema.safeParse({
        mandatoryNotifications: false,
      }).success,
    ).toBe(false);

    expect(
      notificationPreferencePatchSchema.safeParse({
        collaborativeChangeNotifications: false,
      }).success,
    ).toBe(false);
  });

  it("rejects unknown preference fields", () => {
    expect(
      notificationPreferencePatchSchema.safeParse({
        enabled: true,
        unknownPreference: true,
      }).success,
    ).toBe(false);
  });
});
