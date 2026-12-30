import { describe, expect, it } from "vitest";

import { GROWTH_VALIDATION_LIMITS } from "@/config/growth";

import {
  canEditGrowthConfiguration,
  getGrowthConfigurationFingerprint,
  isGrowthConfigurationResourceType,
} from "./growthConfigurationEligibility";

const content = {
  title: "Programming",
  description: null,
  version: 5,
};

const permissions = {
  canCollaborate: true,
  capabilities: ["configuration.edit"],
};

const supportedTypes = [
  "skill",
  "interest",
  "development-area",
  "career-direction",
  "career-role",
  "learning-item",
  "path",
];

describe("Growth configuration collaboration eligibility", () => {
  it.each(supportedTypes)(
    "allows authorized configuration editing for %s",
    (resourceType) => {
      expect(
        isGrowthConfigurationResourceType(resourceType),
      ).toBe(true);

      expect(
        canEditGrowthConfiguration(
          resourceType,
          permissions,
          content,
        ),
      ).toBe(true);
    },
  );

  it.each([
    "learning-unit",
    "path-step",
    "unknown",
  ])(
    "rejects unsupported resource type %s",
    (resourceType) => {
      expect(
        canEditGrowthConfiguration(
          resourceType,
          permissions,
          content,
        ),
      ).toBe(false);
    },
  );

  it.each(supportedTypes)(
    "rejects read-only access for %s",
    (resourceType) => {
      expect(
        canEditGrowthConfiguration(
          resourceType,
          {
            ...permissions,
            canCollaborate: false,
          },
          content,
        ),
      ).toBe(false);
    },
  );

  it.each(supportedTypes)(
    "requires the configuration capability for %s",
    (resourceType) => {
      expect(
        canEditGrowthConfiguration(
          resourceType,
          {
            canCollaborate: true,
            capabilities: ["progress.edit"],
          },
          content,
        ),
      ).toBe(false);
    },
  );

  it.each([
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    GROWTH_VALIDATION_LIMITS.maximumVersion,
    GROWTH_VALIDATION_LIMITS.maximumVersion + 1,
  ])(
    "rejects non-advanceable version %s",
    (version) => {
      expect(
        canEditGrowthConfiguration(
          "skill",
          permissions,
          {
            ...content,
            version,
          },
        ),
      ).toBe(false);
    },
  );

  it("allows the last advanceable version", () => {
    expect(
      canEditGrowthConfiguration(
        "skill",
        permissions,
        {
          ...content,
          version:
            GROWTH_VALIDATION_LIMITS.maximumVersion - 1,
        },
      ),
    ).toBe(true);
  });

  it("detects changes to resource type", () => {
    expect(
      getGrowthConfigurationFingerprint("skill", content),
    ).not.toBe(
      getGrowthConfigurationFingerprint("interest", content),
    );
  });

  it.each([
    { title: "Changed title" },
    { description: "Changed description" },
    { version: 6 },
  ])(
    "detects stale presentation data: %j",
    (changes) => {
      expect(
        getGrowthConfigurationFingerprint("skill", content),
      ).not.toBe(
        getGrowthConfigurationFingerprint("skill", {
          ...content,
          ...changes,
        }),
      );
    },
  );
});
