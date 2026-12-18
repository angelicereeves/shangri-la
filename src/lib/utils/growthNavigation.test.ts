import { describe, expect, it } from "vitest";

import {
  createDefaultFeaturePreferences,
} from "@/config/features";

import {
  getVisibleNavigationGroups,
  getNavigationItems,
  getActiveNavigationItem,
  getPageInformation,
} from "./navigation";

describe("Unified Growth navigation", () => {
  it("displays exactly one Growth navigation entry", () => {
    const groups = getVisibleNavigationGroups(
      createDefaultFeaturePreferences()
    );

    const items = getNavigationItems(groups);

    expect(
      items.filter((item) => item.id === "growth")
    ).toHaveLength(1);

    expect(
      items.map((item) => item.id)
    ).not.toContain("professional-growth");

    expect(
      items.map((item) => item.id)
    ).not.toContain("personal-growth");
  });

  it("uses the canonical Growth route", () => {
    const items = getNavigationItems(
      getVisibleNavigationGroups(
        createDefaultFeaturePreferences()
      )
    );

    expect(
      items.find((item) => item.id === "growth")
    ).toMatchObject({
      label: "Growth",
      href: "/growth",
      feature: "growth",
    });
  });

  it("preserves the development group", () => {
    const groups = getVisibleNavigationGroups(
      createDefaultFeaturePreferences()
    );

    const development = groups.find(
      (group) => group.id === "growth"
    );

    expect(development?.label).toBe("Development");

    expect(
      development?.items.map((item) => item.id)
    ).toEqual(["growth", "habits", "goals"]);
  });

  it("hides Growth independently of Habits and Goals", () => {
    const items = getNavigationItems(
      getVisibleNavigationGroups({
        ...createDefaultFeaturePreferences(),
        growth: false,
        habits: true,
        goals: true,
      })
    );

    const ids = items.map((item) => item.id);

    expect(ids).not.toContain("growth");
    expect(ids).toContain("habits");
    expect(ids).toContain("goals");
  });

  it("allows Growth without Habits or Goals", () => {
    const groups = getVisibleNavigationGroups({
      ...createDefaultFeaturePreferences(),
      growth: true,
      habits: false,
      goals: false,
    });

    expect(
      groups.find((group) => group.id === "growth")
        ?.items.map((item) => item.id)
    ).toEqual(["growth"]);
  });

  it("removes the development group when all its modules are disabled", () => {
    const groups = getVisibleNavigationGroups({
      ...createDefaultFeaturePreferences(),
      growth: false,
      habits: false,
      goals: false,
    });

    expect(
      groups.some((group) => group.id === "growth")
    ).toBe(false);
  });

  it.each([
    "/growth",
    "/growth/skills",
    "/growth/learning",
    "/growth/career",
    "/growth/personal",
    "/growth/professional",
  ])("recognizes %s as a Growth route", (pathname) => {
    const groups = getVisibleNavigationGroups(
      createDefaultFeaturePreferences()
    );

    expect(
      getActiveNavigationItem(pathname, groups)?.id
    ).toBe("growth");
  });

  it("provides canonical Growth page information", () => {
    expect(
      getPageInformation("/growth")
    ).toMatchObject({
      title: "Growth",
      href: "/growth",
    });
  });
});
