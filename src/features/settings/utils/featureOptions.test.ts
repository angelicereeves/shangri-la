import { describe, expect, it } from "vitest";

import {
  FEATURE_SETTING_GROUPS,
  MAIN_MODULE_IDS,
} from "./featureOptions";

import { FEATURE_IDS } from "@/types/features";

describe("Settings feature groups", () => {
  const mainModules = FEATURE_SETTING_GROUPS.find(
    (group) => group.id === "modules"
  )!;

  const additionalTools = FEATURE_SETTING_GROUPS.find(
    (group) => group.id === "tools"
  )!;

  it("recognizes Growth as a main module", () => {
    expect(MAIN_MODULE_IDS).toContain("growth");
  });

  it("displays exactly one Growth module", () => {
    const growthModules = mainModules.features.filter(
      (feature) => feature.id === "growth"
    );

    expect(growthModules).toHaveLength(1);
    expect(growthModules[0].name).toBe("Growth");
  });

  it("does not display retired Growth modules", () => {
    const ids = FEATURE_SETTING_GROUPS.flatMap(
      (group) => group.features.map(
        (feature) => feature.id
      )
    );

    expect(ids).not.toContain("professional-growth");
    expect(ids).not.toContain("personal-growth");
  });

  it("does not classify Growth as an additional tool", () => {
    expect(
      additionalTools.features.some(
        (feature) => feature.id === "growth"
      )
    ).toBe(false);
  });

  it("represents every active feature exactly once", () => {
    const ids = FEATURE_SETTING_GROUPS.flatMap(
      (group) => group.features.map(
        (feature) => feature.id
      )
    );

    expect(ids.sort()).toEqual([...FEATURE_IDS].sort());
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("preserves additional capability preferences", () => {
    const ids = additionalTools.features.map(
      (feature) => feature.id
    );

    expect(ids).toEqual(
      expect.arrayContaining([
        "reading",
        "hobbies",
        "job-search",
        "projects",
        "learning",
      ])
    );
  });

  it("contains nine main modules", () => {
    expect(mainModules.features).toHaveLength(9);
  });

  it("contains seven additional tools", () => {
    expect(additionalTools.features).toHaveLength(7);
  });
});
