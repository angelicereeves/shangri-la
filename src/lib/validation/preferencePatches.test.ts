import { describe, expect, it } from "vitest";

import {
  appearancePreferencePatchSchema,
  regionalPreferencePatchSchema,
  wellnessPreferencePatchSchema,
  dashboardPreferencePatchSchema,
  notificationPreferencePatchSchema,
  privacyPreferencePatchSchema,
  featurePreferencePatchSchema,
} from "@/lib/validation/preferences";

import { FEATURE_IDS } from "@/types/features";

const schemas = [
  ["appearance", appearancePreferencePatchSchema],
  ["regional", regionalPreferencePatchSchema],
  ["wellness", wellnessPreferencePatchSchema],
  ["dashboard", dashboardPreferencePatchSchema],
  ["notifications", notificationPreferencePatchSchema],
  ["privacy", privacyPreferencePatchSchema],
  ["features", featurePreferencePatchSchema],
] as const;

describe("Preference patch validation", () => {
  describe.each(schemas)("%s preferences", (_, schema) => {
    it("rejects empty patches", () => {
      expect(schema.safeParse({}).success).toBe(false);
    });

    it("rejects unknown fields", () => {
      expect(
        schema.safeParse({ unknownField: true }).success
      ).toBe(false);
    });

    it("rejects null", () => {
      expect(schema.safeParse(null).success).toBe(false);
    });

    it("rejects arrays", () => {
      expect(schema.safeParse([]).success).toBe(false);
    });
  });

  describe("Appearance", () => {
    it.each(["light", "dark", "system"])(
      "accepts %s mode",
      (mode) => {
        expect(
          appearancePreferencePatchSchema.safeParse({ mode }).success
        ).toBe(true);
      }
    );

    it("accepts reduced motion independently", () => {
      expect(
        appearancePreferencePatchSchema.parse({
          reducedMotion: false,
        })
      ).toEqual({ reducedMotion: false });
    });

    it("accepts multiple appearance fields", () => {
      expect(
        appearancePreferencePatchSchema.parse({
          theme: "emerald",
          reducedMotion: true,
        })
      ).toEqual({
        theme: "emerald",
        reducedMotion: true,
      });
    });

    it("rejects invalid themes", () => {
      expect(
        appearancePreferencePatchSchema.safeParse({
          theme: "invalid-theme",
        }).success
      ).toBe(false);
    });

    it("rejects invalid modes", () => {
      expect(
        appearancePreferencePatchSchema.safeParse({
          mode: "invalid",
        }).success
      ).toBe(false);
    });

    it("rejects explicitly undefined values", () => {
      expect(
        appearancePreferencePatchSchema.safeParse({
          reducedMotion: undefined,
        }).success
      ).toBe(false);
    });
  });

  describe("Regional", () => {
    it("accepts independent timezone changes", () => {
      expect(
        regionalPreferencePatchSchema.parse({
          timezone: "Europe/Tirane",
        })
      ).toEqual({ timezone: "Europe/Tirane" });
    });

    it("rejects invalid timezones", () => {
      expect(
        regionalPreferencePatchSchema.safeParse({
          timezone: "Invalid/Timezone",
        }).success
      ).toBe(false);
    });

    it.each(["12-hour", "24-hour"])(
      "accepts %s time format",
      (timeFormat) => {
        expect(
          regionalPreferencePatchSchema.safeParse({
            timeFormat,
          }).success
        ).toBe(true);
      }
    );

    it("accepts multiple regional fields", () => {
      const patch = {
        locale: "en-US",
        measurementSystem: "metric",
        weekStartsOn: "monday",
      };

      expect(
        regionalPreferencePatchSchema.parse(patch)
      ).toEqual(patch);
    });

    it("rejects explicitly undefined fields", () => {
      expect(
        regionalPreferencePatchSchema.safeParse({
          locale: undefined,
          timezone: "Europe/Tirane",
        }).success
      ).toBe(false);
    });
  });

  describe("Wellness", () => {
    it("accepts hydration changes independently", () => {
      expect(
        wellnessPreferencePatchSchema.parse({
          hydrationGoalMl: 2500,
        })
      ).toEqual({ hydrationGoalMl: 2500 });
    });

    it.each([0, -1, 1.5, Infinity, NaN])(
      "rejects invalid hydration goal %s",
      (hydrationGoalMl) => {
        expect(
          wellnessPreferencePatchSchema.safeParse({
            hydrationGoalMl,
          }).success
        ).toBe(false);
      }
    );

    it.each([0, 480, 1440])(
      "accepts supported sleep goal %s",
      (sleepGoalMinutes) => {
        expect(
          wellnessPreferencePatchSchema.safeParse({
            sleepGoalMinutes,
          }).success
        ).toBe(true);
      }
    );

    it.each([-1, 1441, 480.5])(
      "rejects invalid sleep goal %s",
      (sleepGoalMinutes) => {
        expect(
          wellnessPreferencePatchSchema.safeParse({
            sleepGoalMinutes,
          }).success
        ).toBe(false);
      }
    );
  });

  describe("Dashboard", () => {
    it.each([
      "showSchedule",
      "showHydration",
      "showMoodCheckIn",
      "showPriorities",
      "showHabits",
      "showGoals",
      "showDailyReflection",
    ])("accepts independent changes to %s", (key) => {
      const patch = { [key]: false };

      expect(
        dashboardPreferencePatchSchema.parse(patch)
      ).toEqual(patch);
    });

    it("rejects non-boolean values", () => {
      expect(
        dashboardPreferencePatchSchema.safeParse({
          showGoals: "false",
        }).success
      ).toBe(false);
    });
  });

  describe("Notifications", () => {
    it.each([
      "enabled",
      "scheduleReminders",
      "habitReminders",
      "hydrationReminders",
      "journalReminders",
      "weeklyReviewReminders",
    ])("accepts independent changes to %s", (key) => {
      const patch = { [key]: true };

      expect(
        notificationPreferencePatchSchema.parse(patch)
      ).toEqual(patch);
    });

    it("rejects non-boolean values", () => {
      expect(
        notificationPreferencePatchSchema.safeParse({
          enabled: 1,
        }).success
      ).toBe(false);
    });
  });

  describe("Privacy", () => {
    it.each([true, false])(
      "accepts connection request preference %s",
      (allowConnectionRequests) => {
        expect(
          privacyPreferencePatchSchema.parse({
            allowConnectionRequests,
          })
        ).toEqual({ allowConnectionRequests });
      }
    );
  });

  describe("Features", () => {
    it.each(FEATURE_IDS)(
      "accepts independent changes to %s",
      (feature) => {
        const patch = { [feature]: false };

        expect(
          featurePreferencePatchSchema.parse(patch)
        ).toEqual(patch);
      }
    );

    it("accepts multiple feature changes", () => {
      const patch = Object.fromEntries(
        FEATURE_IDS.map((feature) => [feature, false])
      );

      expect(
        featurePreferencePatchSchema.parse(patch)
      ).toEqual(patch);
    });

    it("rejects the retired Library feature", () => {
      expect(
        featurePreferencePatchSchema.safeParse({
          library: true,
        }).success
      ).toBe(false);
    });

    it("rejects non-boolean feature values", () => {
      expect(
        featurePreferencePatchSchema.safeParse({
          [FEATURE_IDS[0]]: "true",
        }).success
      ).toBe(false);
    });
  });

  describe("Input immutability", () => {
    it("does not mutate the supplied patch", () => {
      const patch = Object.freeze({
        theme: "emerald",
        reducedMotion: true,
      });

      const result =
        appearancePreferencePatchSchema.parse(patch);

      expect(result).toEqual(patch);
      expect(result).not.toBe(patch);
    });
  });
});
