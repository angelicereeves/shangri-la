import {
  describe,
  expect,
  it,
} from "vitest";

import {
  dashboardPreferencesSchema,
  dashboardPreferencePatchSchema,
} from "@/lib/validation/preferences";

import {
  createDefaultPreferences,
} from "@/config/defaultPreferences";

const legacyPreferences = {
  showSchedule: true,
  showHydration: false,
  showMoodCheckIn: true,
  showPriorities: false,
  showHabits: true,
  showGoals: true,
  showDailyReflection: false,
};

const newFields = [
  "showSanctuaryOverview",
  "showModuleDirectory",
  "showAppearanceShortcut",
  "showClosingMessage",
] as const;

describe("Dashboard preference compatibility", () => {
  it("accepts existing preference documents", () => {
    const result =
      dashboardPreferencesSchema.parse(
        legacyPreferences
      );

    expect(result).toEqual({
      ...legacyPreferences,
      showSanctuaryOverview: true,
      showModuleDirectory: true,
      showAppearanceShortcut: true,
      showClosingMessage: true,
    });
  });

  it("does not mutate existing preferences", () => {
    const input = Object.freeze({
      ...legacyPreferences,
    });

    dashboardPreferencesSchema.parse(input);

    expect(input).toEqual(legacyPreferences);
  });

  it("provides all eleven defaults for new accounts", () => {
    const dashboard =
      createDefaultPreferences().dashboard;

    expect(Object.keys(dashboard)).toHaveLength(11);

    expect(
      Object.values(dashboard).every(
        (value) => value === true
      )
    ).toBe(true);
  });

  it.each(newFields)(
    "preserves an explicitly disabled %s",
    (field) => {
      const result =
        dashboardPreferencesSchema.parse({
          ...legacyPreferences,
          [field]: false,
        });

      expect(result[field]).toBe(false);
    }
  );

  it.each(newFields)(
    "supports an independent patch to %s",
    (field) => {
      const patch = {
        [field]: false,
      };

      expect(
        dashboardPreferencePatchSchema.parse(patch)
      ).toEqual(patch);
    }
  );

  it.each(newFields)(
    "rejects a malformed value for %s",
    (field) => {
      expect(
        dashboardPreferencesSchema.safeParse({
          ...legacyPreferences,
          [field]: "false",
        }).success
      ).toBe(false);
    }
  );

  it.each(newFields)(
    "rejects an undefined patch to %s",
    (field) => {
      expect(
        dashboardPreferencePatchSchema.safeParse({
          [field]: undefined,
        }).success
      ).toBe(false);
    }
  );

  it("does not inject defaults into existing field patches", () => {
    expect(
      dashboardPreferencePatchSchema.parse({
        showHabits: false,
      })
    ).toEqual({
      showHabits: false,
    });
  });

  it("rejects empty patches", () => {
    expect(
      dashboardPreferencePatchSchema.safeParse({})
        .success
    ).toBe(false);
  });

  it("rejects unknown patch fields", () => {
    expect(
      dashboardPreferencePatchSchema.safeParse({
        showUnknownWidget: true,
      }).success
    ).toBe(false);
  });

  it("continues requiring the original preferences", () => {
    const incomplete: Record<string, unknown> = {
      ...legacyPreferences,
    };

    delete incomplete.showSchedule;

    expect(
      dashboardPreferencesSchema.safeParse(incomplete)
        .success
    ).toBe(false);
  });
});
