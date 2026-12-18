import { describe, expect, it } from "vitest";

import {
  createDefaultFeaturePreferences,
} from "@/config/features";

import {
  FEATURE_IDS,
} from "@/types/features";

import {
  featurePreferencesSchema,
  featurePreferencePatchSchema,
} from "@/lib/validation/preferences";

import {
  normalizeFeaturePreferences,
} from "./normalizeFeaturePreferences";

function createLegacyBase() {
  const remaining: Partial<Record<string, boolean>> = { ...createDefaultFeaturePreferences() };
  delete remaining.growth;

  return remaining;
}

describe("Growth feature contracts", () => {
  it("defines one canonical Growth feature", () => {
    expect(FEATURE_IDS).toContain("growth");
    expect(FEATURE_IDS).not.toContain("professional-growth");
    expect(FEATURE_IDS).not.toContain("personal-growth");
    expect(FEATURE_IDS).toHaveLength(16);
  });

  it("creates complete canonical defaults", () => {
    const defaults = createDefaultFeaturePreferences();

    expect(Object.keys(defaults).sort()).toEqual(
      [...FEATURE_IDS].sort()
    );

    expect(defaults.growth).toBe(true);
    expect(featurePreferencesSchema.parse(defaults))
      .toEqual(defaults);
  });
});

describe("Historical Growth preference normalization", () => {
  it.each([
    [true, true, true],
    [true, false, true],
    [false, true, true],
    [false, false, false],
  ])(
    "normalizes professional=%s personal=%s to %s",
    (professional, personal, expected) => {
      const result = featurePreferencesSchema.parse({
        ...createLegacyBase(),
        "professional-growth": professional,
        "personal-growth": personal,
      });

      expect(result.growth).toBe(expected);
      expect(result).not.toHaveProperty("professional-growth");
      expect(result).not.toHaveProperty("personal-growth");
    }
  );

  it.each([
    ["professional-growth", true],
    ["professional-growth", false],
    ["personal-growth", true],
    ["personal-growth", false],
  ] as const)(
    "preserves a single historical preference: %s=%s",
    (key, enabled) => {
      const result = featurePreferencesSchema.parse({
        ...createLegacyBase(),
        [key]: enabled,
      });

      expect(result.growth).toBe(enabled);
    }
  );

  it.each([true, false])(
    "prioritizes canonical Growth=%s",
    (growth) => {
      const result = featurePreferencesSchema.parse({
        ...createLegacyBase(),
        growth,
        "professional-growth": !growth,
        "personal-growth": !growth,
      });

      expect(result.growth).toBe(growth);
    }
  );

  it("uses the default when all Growth fields are absent", () => {
    expect(
      featurePreferencesSchema.parse(createLegacyBase()).growth
    ).toBe(true);
  });

  it("preserves unrelated preferences", () => {
    const input = {
      ...createLegacyBase(),
      schedule: false,
      habits: false,
      "job-search": true,
      "professional-growth": false,
      "personal-growth": true,
    };

    const result = featurePreferencesSchema.parse(input);

    expect(result).toEqual({
      ...createLegacyBase(),
      schedule: false,
      habits: false,
      "job-search": true,
      growth: true,
    });
  });

  it("continues supporting the retired Library preference", () => {
    const result = featurePreferencesSchema.parse({
      ...createLegacyBase(),
      library: false,
      "professional-growth": true,
      "personal-growth": false,
    });

    expect(result.growth).toBe(true);
    expect(result).not.toHaveProperty("library");
  });

  it("does not mutate the supplied input", () => {
    const input = Object.freeze({
      ...createLegacyBase(),
      "professional-growth": true,
      "personal-growth": false,
      library: true,
    });

    const original = { ...input };

    const result = normalizeFeaturePreferences(input);

    expect(input).toEqual(original);
    expect(result).not.toBe(input);
  });

  it("is idempotent", () => {
    const normalized = featurePreferencesSchema.parse({
      ...createLegacyBase(),
      "professional-growth": false,
      "personal-growth": true,
    });

    expect(
      normalizeFeaturePreferences(normalized)
    ).toEqual(normalized);
  });
});

describe("Invalid feature preference documents", () => {
  it.each([
    "growth",
    "professional-growth",
    "personal-growth",
    "library",
  ])("rejects malformed values for %s", (key) => {
    for (const value of [
      "true",
      1,
      null,
      undefined,
      {},
      [],
    ]) {
      expect(
        featurePreferencesSchema.safeParse({
          ...createDefaultFeaturePreferences(),
          [key]: value,
        }).success
      ).toBe(false);
    }
  });

  it("rejects unknown feature identifiers", () => {
    expect(
      featurePreferencesSchema.safeParse({
        ...createDefaultFeaturePreferences(),
        unknownFeature: true,
      }).success
    ).toBe(false);
  });

  it("rejects missing unrelated required preferences", () => {
    const remaining: Partial<Record<string, boolean>> = { ...createDefaultFeaturePreferences() };
    delete remaining.schedule;

    expect(
      featurePreferencesSchema.safeParse(remaining).success
    ).toBe(false);
  });

  it.each([null, undefined, [], true, "growth"])(
    "rejects invalid preference containers",
    (value) => {
      expect(
        featurePreferencesSchema.safeParse(value).success
      ).toBe(false);
    }
  );
});

describe("Canonical Growth preference patches", () => {
  it.each([true, false])(
    "accepts Growth=%s",
    (growth) => {
      expect(
        featurePreferencePatchSchema.parse({ growth })
      ).toEqual({ growth });
    }
  );

  it.each([
    "professional-growth",
    "personal-growth",
    "library",
  ])("rejects new writes to retired feature %s", (key) => {
    expect(
      featurePreferencePatchSchema.safeParse({
        [key]: true,
      }).success
    ).toBe(false);
  });
});
