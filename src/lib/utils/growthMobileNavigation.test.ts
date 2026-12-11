import { describe, expect, it } from "vitest";

import {
  createDefaultFeaturePreferences,
} from "@/config/features";

import {
  getMobileNavigation,
  isMobileNavigationItemActive,
} from "./navigation";

function getGrowthItem(
  growth: boolean,
  habits: boolean,
  goals: boolean
) {
  return getMobileNavigation({
    ...createDefaultFeaturePreferences(),
    growth,
    habits,
    goals,
  }).find((item) => item.id === "growth");
}

describe("Growth mobile navigation", () => {
  it.each([
    [true, true, true, "Growth", "/growth"],
    [true, true, false, "Growth", "/growth"],
    [true, false, true, "Growth", "/growth"],
    [true, false, false, "Growth", "/growth"],
    [false, true, true, "Development", "/habits"],
    [false, true, false, "Habits", "/habits"],
    [false, false, true, "Goals", "/goals"],
  ] as const)(
    "supports growth=%s habits=%s goals=%s",
    (growth, habits, goals, label, href) => {
      expect(
        getGrowthItem(growth, habits, goals)
      ).toMatchObject({
        label,
        href,
        action: "navigate",
      });
    }
  );

  it("hides the item when all three modules are disabled", () => {
    expect(
      getGrowthItem(false, false, false)
    ).toBeUndefined();
  });

  it.each([
    "/growth",
    "/growth/skills",
    "/growth/learning",
    "/habits",
    "/goals",
  ])("recognizes enabled path %s", (pathname) => {
    const item = getGrowthItem(true, true, true)!;

    expect(
      isMobileNavigationItemActive(pathname, item)
    ).toBe(true);
  });

  it("does not highlight disabled Growth routes", () => {
    const item = getGrowthItem(false, true, true)!;

    expect(
      isMobileNavigationItemActive("/growth", item)
    ).toBe(false);
  });

  it("does not highlight disabled Habits routes", () => {
    const item = getGrowthItem(true, false, true)!;

    expect(
      isMobileNavigationItemActive("/habits", item)
    ).toBe(false);
  });

  it("does not highlight disabled Goals routes", () => {
    const item = getGrowthItem(true, true, false)!;

    expect(
      isMobileNavigationItemActive("/goals", item)
    ).toBe(false);
  });

  it("does not highlight unrelated routes", () => {
    const item = getGrowthItem(true, true, true)!;

    expect(
      isMobileNavigationItemActive("/journal", item)
    ).toBe(false);
  });

  it("preserves access to the full navigation drawer", () => {
    const items = getMobileNavigation({
      ...createDefaultFeaturePreferences(),
      growth: false,
      habits: false,
      goals: false,
    });

    expect(
      items.find((item) => item.id === "menu")
    ).toMatchObject({
      action: "open-menu",
    });
  });
});
