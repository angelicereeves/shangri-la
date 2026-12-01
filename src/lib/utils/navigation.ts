import {
  navigationGroups,
  additionalPageInformation,
  mobileNavigationIcons,
} from "@/config/navigation";

import { ROUTES } from "@/config/routes";

import type {
  FeaturePreferences,
} from "@/types/features";

import type {
  NavigationGroup,
  NavigationItem,
  MobileNavigationItem,
  PageInformation,
} from "@/types/navigation";

// ========================================
// NORMALIZE PATHS
// ========================================

export function normalizePath(
  pathname: string
): string {
  const cleanPath = pathname
    .split(/[?#]/)[0]
    .replace(/\/+$/, "");

  return cleanPath || "/";
}

// ========================================
// ACTIVE ROUTE DETECTION
// ========================================

export function isPathActive(
  pathname: string,
  href: string,
  exact = false
): boolean {
  const currentPath = normalizePath(pathname);

  const targetPath = normalizePath(href);

  if (exact || targetPath === "/") {
    return currentPath === targetPath;
  }

  return (
    currentPath === targetPath ||
    currentPath.startsWith(`${targetPath}/`)
  );
}

export function isNavigationItemActive(
  pathname: string,
  item: NavigationItem
): boolean {
  return isPathActive(
    pathname,
    item.href,
    item.exact
  );
}

// ========================================
// FILTER NAVIGATION BY USER PREFERENCES
// ========================================

export function getVisibleNavigationGroups(
  preferences: FeaturePreferences
): NavigationGroup[] {
  return navigationGroups
    .map((group) => ({
      ...group,

      items: group.items.filter((item) => {
        if (!item.feature) {
          return true;
        }

        return preferences[item.feature] === true;
      }),
    }))
    .filter((group) => group.items.length > 0);
}

// ========================================
// FLATTEN NAVIGATION GROUPS
// ========================================

export function getNavigationItems(
  groups: NavigationGroup[]
): NavigationItem[] {
  return groups.flatMap(
    (group) => group.items
  );
}

// ========================================
// FIND ACTIVE NAVIGATION ITEM
// ========================================

export function getActiveNavigationItem(
  pathname: string,
  groups: NavigationGroup[]
): NavigationItem | undefined {
  return getNavigationItems(groups)
    .filter((item) =>
      isNavigationItemActive(
        pathname,
        item
      )
    )
    .sort(
      (first, second) =>
        second.href.length - first.href.length
    )[0];
}

// ========================================
// PAGE INFORMATION
// ========================================

export function getPageInformation(
  pathname: string
): PageInformation {
  const primaryPages: PageInformation[] =
    getNavigationItems(navigationGroups).map(
      (item) => ({
        title: item.label,

        description: item.description,

        icon: item.icon,

        href: item.href,
      })
    );

  const allPages = [
    ...primaryPages,
    ...additionalPageInformation,
  ];

  const matchedPage = allPages
    .filter((page) =>
      isPathActive(
        pathname,
        page.href,
        page.href === ROUTES.DASHBOARD
      )
    )
    .sort(
      (first, second) =>
        second.href.length - first.href.length
    )[0];

  return (
    matchedPage ?? {
      title: "Your Sanctuary",

      description:
        "Grow independently. Flourish together.",

      href: normalizePath(pathname),
    }
  );
}

// ========================================
// MOBILE NAVIGATION
// ========================================

export function getMobileNavigation(
  preferences: FeaturePreferences
): MobileNavigationItem[] {
  const items: MobileNavigationItem[] = [
    {
      id: "today",

      label: "Today",

      icon: mobileNavigationIcons.today,

      href: ROUTES.DASHBOARD,

      action: "navigate",

      activePaths: [ROUTES.DASHBOARD],
    },
  ];

  // Wellness navigation

  const wellnessPaths: string[] = [];

  if (preferences["physical-wellness"]) {
    wellnessPaths.push(
      ROUTES.WELLNESS.PHYSICAL
    );
  }

  if (preferences["mental-wellness"]) {
    wellnessPaths.push(
      ROUTES.WELLNESS.MENTAL
    );
  }

  if (wellnessPaths.length > 0) {
    items.push({
      id: "wellness",

      label: "Wellness",

      icon: mobileNavigationIcons.wellness,

      href:
        wellnessPaths.length === 1
          ? wellnessPaths[0]
          : ROUTES.WELLNESS.ROOT,

      action: "navigate",

      activePaths: [
        ROUTES.WELLNESS.ROOT,
        ...wellnessPaths,
      ],
    });
  }

  // Growth navigation

  const growthPaths: string[] = [];

  if (preferences["professional-growth"]) {
    growthPaths.push(
      ROUTES.GROWTH.PROFESSIONAL
    );
  }

  if (preferences["personal-growth"]) {
    growthPaths.push(
      ROUTES.GROWTH.PERSONAL
    );
  }

  if (preferences.habits) {
    growthPaths.push(ROUTES.HABITS);
  }

  if (preferences.goals) {
    growthPaths.push(ROUTES.GOALS);
  }

  if (growthPaths.length > 0) {
    items.push({
      id: "growth",

      label: "Growth",

      icon: mobileNavigationIcons.growth,

      href:
        growthPaths.length === 1
          ? growthPaths[0]
          : ROUTES.GROWTH.ROOT,

      action: "navigate",

      activePaths: [
        ROUTES.GROWTH.ROOT,
        ...growthPaths,
      ],
    });
  }

  // Journal navigation

  if (preferences.journal) {
    items.push({
      id: "journal",

      label: "Journal",

      icon: mobileNavigationIcons.journal,

      href: ROUTES.JOURNAL,

      action: "navigate",

      activePaths: [ROUTES.JOURNAL],
    });
  }

  // Full navigation drawer

  items.push({
    id: "menu",

    label: "Menu",

    icon: mobileNavigationIcons.menu,

    action: "open-menu",
  });

  return items;
}

// ========================================
// MOBILE ACTIVE STATE
// ========================================

export function isMobileNavigationItemActive(
  pathname: string,
  item: MobileNavigationItem
): boolean {
  if (item.action === "open-menu") {
    return false;
  }

  return (
    item.activePaths?.some((path) =>
      isPathActive(
        pathname,
        path,
        item.id === "today"
      )
    ) ?? false
  );
}