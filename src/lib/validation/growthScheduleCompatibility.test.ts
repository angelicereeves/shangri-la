import { describe, expect, it } from "vitest";

import {
  FEATURE_IDS,
  SCHEDULE_LINKED_FEATURE_IDS,
} from "@/types/features";

import {
  scheduleActivityLinkSchema,
} from "./schedule";

describe("Growth schedule compatibility", () => {
  it.each(FEATURE_IDS)(
    "accepts active feature %s",
    (feature) => {
      const link = {
        feature,
        autoComplete: false,
      };

      expect(
        scheduleActivityLinkSchema.parse(link)
      ).toEqual(link);
    }
  );

  it.each([
    "professional-growth",
    "personal-growth",
    "library",
  ])(
    "preserves historical feature %s",
    (feature) => {
      const link = {
        feature,
        autoComplete: false,
      };

      expect(
        scheduleActivityLinkSchema.parse(link)
      ).toEqual(link);
    }
  );

  it.each([
    "unknown",
    "professional-development",
    "personal-development",
    "",
    null,
    undefined,
    123,
  ])(
    "rejects invalid feature %s",
    (feature) => {
      expect(
        scheduleActivityLinkSchema.safeParse({
          feature,
          autoComplete: false,
        }).success
      ).toBe(false);
    }
  );

  it("does not duplicate linked feature identifiers", () => {
    expect(
      new Set(SCHEDULE_LINKED_FEATURE_IDS).size
    ).toBe(SCHEDULE_LINKED_FEATURE_IDS.length);
  });

  it("keeps historical identifiers out of active features", () => {
    expect(FEATURE_IDS).not.toContain("professional-growth");
    expect(FEATURE_IDS).not.toContain("personal-growth");
    expect(FEATURE_IDS).not.toContain("library");
  });
});
