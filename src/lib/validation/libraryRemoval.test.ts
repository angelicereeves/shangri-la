import { describe, expect, it } from "vitest";

import { FEATURE_IDS } from "@/types/features";
import { createDefaultPreferences } from "@/config/defaultPreferences";
import { featurePreferencesSchema } from "@/lib/validation/preferences";
import { scheduleActivityLinkSchema } from "@/lib/validation/schedule";
import { createTestScheduleActivity } from "@/features/schedule/testing/fixtures";
import {
  createScheduleActivity,
  duplicateScheduleActivity,
  updateScheduleActivity,
} from "@/features/schedule/utils/activities";
import { ROUTES } from "@/config/routes";

describe("Library module removal", () => {
  it("excludes Library from active feature identifiers", () => {
    expect(FEATURE_IDS).not.toContain("library");
  });

  it("excludes Library from registered routes", () => {
    expect(Object.values(ROUTES)).not.toContain("/library");
  });

  it("excludes Library from new user preferences", () => {
    const preferences = createDefaultPreferences();

    expect(preferences.features).not.toHaveProperty("library");
  });

  it("accepts current feature preferences", () => {
    const { features } = createDefaultPreferences();

    expect(featurePreferencesSchema.parse(features))
      .toEqual(features);
  });

  it.each([true, false])(
    "normalizes legacy Library preference: %s",
    (library) => {
      const { features } = createDefaultPreferences();

      const legacy = {
        ...features,
        library,
      };

      const normalized =
        featurePreferencesSchema.parse(legacy);

      expect(normalized).toEqual(features);
      expect(normalized).not.toHaveProperty("library");

      // Parsing must not mutate the original input.
      expect(legacy.library).toBe(library);
    }
  );

  it("preserves customized active feature preferences", () => {
    const { features } = createDefaultPreferences();

    const customized = {
      ...features,
      habits: false,
      journal: true,
      goals: false,
    };

    expect(
      featurePreferencesSchema.parse({
        ...customized,
        library: true,
      })
    ).toEqual(customized);
  });

  it.each(["true", 1, null, {}, []])(
    "rejects malformed legacy Library preference: %j",
    (library) => {
      const { features } = createDefaultPreferences();

      expect(
        featurePreferencesSchema.safeParse({
          ...features,
          library,
        }).success
      ).toBe(false);
    }
  );

  it("rejects unknown feature preferences", () => {
    const { features } = createDefaultPreferences();

    expect(
      featurePreferencesSchema.safeParse({
        ...features,
        unknownFeature: true,
      }).success
    ).toBe(false);
  });

  it("rejects missing active feature preferences", () => {
    const { features } = createDefaultPreferences();

    const incomplete: Record<string, unknown> = {
      ...features,
    };

    delete incomplete.habits;

    expect(
      featurePreferencesSchema.safeParse(incomplete).success
    ).toBe(false);
  });

  it("preserves historical Library schedule links", () => {
    const link = {
      feature: "library",
      entityType: "resource",
      entityId: "historical-resource",
      autoComplete: false,
    };

    expect(scheduleActivityLinkSchema.parse(link))
      .toEqual(link);
  });

  it("preserves existing links during edits and excludes them from new activities", () => {
    const activity = createTestScheduleActivity({
      link: { feature: "library", entityType: "resource", entityId: "historical-resource", autoComplete: false },
    });
    const input = {
      title: activity.title,
      category: activity.category,
      color: activity.color,
      icon: activity.icon,
      timing: activity.timing,
      priority: activity.priority,
      optional: activity.optional,
      sortOrder: activity.sortOrder,
      link: activity.link,
    };

    expect(() => createScheduleActivity(input)).toThrow("Library is no longer available");
    expect(() =>
      updateScheduleActivity(activity, {
        link: { feature: "library", entityType: "resource", entityId: "another-resource", autoComplete: false },
      })
    ).toThrow("Library is no longer available");
    expect(updateScheduleActivity(activity, { title: "Edited", link: activity.link }).link)
      .toEqual(activity.link);
    expect(duplicateScheduleActivity(activity).link).toBeUndefined();
  });

  it("continues accepting active Schedule feature links", () => {
    for (const feature of FEATURE_IDS) {
      expect(
        scheduleActivityLinkSchema.safeParse({
          feature,
          autoComplete: false,
        }).success
      ).toBe(true);
    }
  });

  it("rejects unknown Schedule feature links", () => {
    expect(
      scheduleActivityLinkSchema.safeParse({
        feature: "unknown-feature",
        autoComplete: false,
      }).success
    ).toBe(false);
  });
});
