import type { LucideIcon } from "lucide-react";

import type { FeatureId } from "./features";

export type NavigationGroupId =
  | "daily-life"
  | "wellness"
  | "growth"
  | "reflection"
  | "together"
  | "resources"
  | "account";

export type NavigationItemId =
  | "today"
  | "schedule"
  | "physical-wellness"
  | "mental-wellness"
  | "professional-growth"
  | "personal-growth"
  | "habits"
  | "goals"
  | "journal"
  | "insights"
  | "relationship"
  | "library"
  | "settings";

export type MobileNavigationId =
  | "today"
  | "wellness"
  | "growth"
  | "journal"
  | "menu";

export interface NavigationItem {
  id: NavigationItemId;

  label: string;

  shortLabel?: string;

  description: string;

  href: string;

  icon: LucideIcon;

  feature?: FeatureId;

  exact?: boolean;
}

export interface NavigationGroup {
  id: NavigationGroupId;

  label: string;

  items: NavigationItem[];
}

export interface MobileNavigationItem {
  id: MobileNavigationId;

  label: string;

  icon: LucideIcon;

  href?: string;

  action: "navigate" | "open-menu";

  activePaths?: string[];
}

export interface PageInformation {
  title: string;

  description: string;

  icon?: LucideIcon;

  href: string;
}