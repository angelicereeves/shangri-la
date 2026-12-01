"use client";

import {
  useCallback,
  useMemo,
} from "react";

import {
  usePathname,
} from "next/navigation";

import {
  useAuth,
} from "@/hooks/useAuth";

import {
  createDefaultFeaturePreferences,
} from "@/config/features";

import {
  getVisibleNavigationGroups,
  getNavigationItems,
  getActiveNavigationItem,
  getPageInformation,
  getMobileNavigation,
  isNavigationItemActive,
  isMobileNavigationItemActive,
} from "@/lib/utils/navigation";

import type {
  NavigationItem,
  MobileNavigationItem,
} from "@/types/navigation";

import type {
  FeatureId,
} from "@/types/features";

const defaultFeatures =
  createDefaultFeaturePreferences();

export function useNavigation() {
  const pathname = usePathname();

  const { preferences } = useAuth();

  const featurePreferences =
    preferences?.features ?? defaultFeatures;

  // ========================================
  // DESKTOP NAVIGATION
  // ========================================

  const groups = useMemo(
    () =>
      getVisibleNavigationGroups(
        featurePreferences
      ),
    [featurePreferences]
  );

  const items = useMemo(
    () => getNavigationItems(groups),
    [groups]
  );

  // ========================================
  // ACTIVE PAGE
  // ========================================

  const activeItem = useMemo(
    () =>
      getActiveNavigationItem(
        pathname,
        groups
      ),
    [pathname, groups]
  );

  const page = useMemo(
    () => getPageInformation(pathname),
    [pathname]
  );

  // ========================================
  // MOBILE NAVIGATION
  // ========================================

  const mobileItems = useMemo(
    () =>
      getMobileNavigation(
        featurePreferences
      ),
    [featurePreferences]
  );

  const activeMobileItem = useMemo(
    () =>
      mobileItems.find((item) =>
        isMobileNavigationItemActive(
          pathname,
          item
        )
      ),
    [pathname, mobileItems]
  );

  // ========================================
  // HELPERS
  // ========================================

  const isActive = useCallback(
    (item: NavigationItem) =>
      isNavigationItemActive(
        pathname,
        item
      ),
    [pathname]
  );

  const isMobileActive = useCallback(
    (item: MobileNavigationItem) =>
      isMobileNavigationItemActive(
        pathname,
        item
      ),
    [pathname]
  );

  const isFeatureEnabled = useCallback(
    (feature: FeatureId) =>
      featurePreferences[feature] === true,
    [featurePreferences]
  );

  return {
    pathname,

    groups,

    items,

    activeItem,

    page,

    mobileItems,

    activeMobileItem,

    featurePreferences,

    isActive,

    isMobileActive,

    isFeatureEnabled,
  };
}