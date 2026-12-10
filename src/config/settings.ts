import {
  UserRound,
  Palette,
  Globe,
  LayoutGrid,
  ShieldCheck,
  Bell,
  KeyRound,
  PanelsTopLeft,
  HeartPulse,
  Database,
  Info,
  type LucideIcon,
} from "lucide-react";

import { ROUTES } from "@/config/routes";

/* =========================================================
   Settings Groups
========================================================= */

export const SETTINGS_GROUPS = [
  {
    id: "personal",
    title: "Personal and account",
    description:
      "Manage your identity, account and regional preferences.",
  },
  {
    id: "experience",
    title: "Your experience",
    description:
      "Shape Shangri-La around your needs and daily routines.",
  },
  {
    id: "privacy",
    title: "Privacy and information",
    description:
      "Manage your personal information, privacy and application details.",
  },
] as const;

export type SettingsGroupId =
  (typeof SETTINGS_GROUPS)[number]["id"];

/* =========================================================
   Settings Sections
========================================================= */

export interface SettingsSectionDefinition {
  id: string;
  group: SettingsGroupId;
  title: string;
  description: string;
  icon: LucideIcon;
  href: string;
  available: boolean;
}

export const SETTINGS_SECTIONS = [
  {
    id: "profile",
    group: "personal",
    title: "Your profile",
    description:
      "Manage your display name and preferred name.",
    icon: UserRound,
    href: ROUTES.SETTINGS.PROFILE,
    available: true,
  },
  {
    id: "account",
    group: "personal",
    title: "Account",
    description:
      "Manage your email address and password.",
    icon: KeyRound,
    href: ROUTES.SETTINGS.ACCOUNT,
    available: true,
  },
  {
    id: "regional",
    group: "personal",
    title: "Language and region",
    description:
      "Customize your regional formats, timezone and measurement preferences.",
    icon: Globe,
    href: ROUTES.SETTINGS.PREFERENCES,
    available: true,
  },
  {
    id: "appearance",
    group: "experience",
    title: "Appearance",
    description:
      "Explore themes, light and dark modes, and accessibility preferences.",
    icon: Palette,
    href: ROUTES.SETTINGS.APPEARANCE,
    available: true,
  },
  {
    id: "features",
    group: "experience",
    title: "Modules and features",
    description:
      "Choose which areas of Shangri-La are available in your experience.",
    icon: LayoutGrid,
    href: ROUTES.SETTINGS.FEATURES,
    available: true,
  },
  {
    id: "dashboard",
    group: "experience",
    title: "Dashboard",
    description:
      "Personalize the information displayed in your daily overview.",
    icon: PanelsTopLeft,
    href: ROUTES.SETTINGS.DASHBOARD,
    available: true,
  },
  {
    id: "wellness",
    group: "experience",
    title: "Wellness",
    description:
      "Set personal hydration and sleep targets.",
    icon: HeartPulse,
    href: ROUTES.SETTINGS.WELLNESS,
    available: true,
  },
  {
    id: "notifications",
    group: "experience",
    title: "Notifications",
    description:
      "Manage your reminder preferences.",
    icon: Bell,
    href: ROUTES.SETTINGS.NOTIFICATIONS,
    available: true,
  },
  {
    id: "privacy",
    group: "privacy",
    title: "Privacy and security",
    description:
      "Manage your privacy and connection preferences.",
    icon: ShieldCheck,
    href: ROUTES.SETTINGS.PRIVACY,
    available: true,
  },
  {
    id: "data",
    group: "privacy",
    title: "Data management",
    description:
      "Download a copy of your supported personal data.",
    icon: Database,
    href: ROUTES.SETTINGS.DATA,
    available: true,
  },
  {
    id: "about",
    group: "privacy",
    title: "About",
    description:
      "Learn more about Shangri-La and your personal sanctuary.",
    icon: Info,
    href: ROUTES.SETTINGS.ABOUT,
    available: true,
  },
] as const satisfies readonly SettingsSectionDefinition[];

export type SettingsSectionId =
  (typeof SETTINGS_SECTIONS)[number]["id"];

export function getSettingsSection(
  id: SettingsSectionId
): SettingsSectionDefinition {
  const section = SETTINGS_SECTIONS.find(
    (entry) => entry.id === id
  );

  if (!section) {
    throw new Error(
      `Unknown settings section: ${id}`
    );
  }

  return section;
}
