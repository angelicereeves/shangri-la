import {
  House,
  CalendarDays,
  Dumbbell,
  Brain,
  BriefcaseBusiness,
  Sprout,
  Repeat2,
  Target,
  BookOpen,
  ChartNoAxesCombined,
  HeartHandshake,
  LibraryBig,
  Settings,
  HeartPulse,
  Menu,
  Palette,
  UserRound,
  SlidersHorizontal,
  LayoutGrid,
  ShieldCheck,
  Bell,
} from "lucide-react";

import { ROUTES } from "./routes";

import type {
  NavigationGroup,
  PageInformation,
} from "@/types/navigation";

export const navigationGroups: NavigationGroup[] = [
  {
    id: "daily-life",

    label: "Daily Life",

    items: [
      {
        id: "today",
        label: "Today",
        description:
          "Make space for what matters today.",
        href: ROUTES.DASHBOARD,
        icon: House,
        exact: true,
      },

      {
        id: "schedule",
        label: "Daily Schedule",
        shortLabel: "Schedule",
        description:
          "Create a routine that supports your life.",
        href: ROUTES.SCHEDULE,
        icon: CalendarDays,
        feature: "schedule",
      },
    ],
  },

  {
    id: "wellness",

    label: "Wellness",

    items: [
      {
        id: "physical-wellness",
        label: "Physical Wellness",
        shortLabel: "Physical",
        description:
          "Build strength, mobility and physical wellbeing.",
        href: ROUTES.WELLNESS.PHYSICAL,
        icon: Dumbbell,
        feature: "physical-wellness",
      },

      {
        id: "mental-wellness",
        label: "Mental Wellness",
        shortLabel: "Mental",
        description:
          "Understand yourself and develop emotional resilience.",
        href: ROUTES.WELLNESS.MENTAL,
        icon: Brain,
        feature: "mental-wellness",
      },
    ],
  },

  {
    id: "growth",

    label: "Personal Growth",

    items: [
      {
        id: "professional-growth",
        label: "Professional Development",
        shortLabel: "Professional",
        description:
          "Develop your skills, career and professional potential.",
        href: ROUTES.GROWTH.PROFESSIONAL,
        icon: BriefcaseBusiness,
        feature: "professional-growth",
      },

      {
        id: "personal-growth",
        label: "Personal Development",
        shortLabel: "Personal",
        description:
          "Explore your interests, creativity and individuality.",
        href: ROUTES.GROWTH.PERSONAL,
        icon: Sprout,
        feature: "personal-growth",
      },

      {
        id: "habits",
        label: "Habits",
        description:
          "Build meaningful habits through consistent action.",
        href: ROUTES.HABITS,
        icon: Repeat2,
        feature: "habits",
      },

      {
        id: "goals",
        label: "Goals",
        description:
          "Turn your intentions into meaningful progress.",
        href: ROUTES.GOALS,
        icon: Target,
        feature: "goals",
      },
    ],
  },

  {
    id: "reflection",

    label: "Reflection",

    items: [
      {
        id: "journal",
        label: "Journal",
        description:
          "Create space for your thoughts, experiences and reflections.",
        href: ROUTES.JOURNAL,
        icon: BookOpen,
        feature: "journal",
      },

      {
        id: "insights",
        label: "Insights",
        description:
          "Understand your patterns and recognize your growth.",
        href: ROUTES.INSIGHTS,
        icon: ChartNoAxesCombined,
        feature: "insights",
      },
    ],
  },

  {
    id: "together",

    label: "Together",

    items: [
      {
        id: "relationship",
        label: "Relationship",
        description:
          "Nurture meaningful connections while growing independently.",
        href: ROUTES.RELATIONSHIP,
        icon: HeartHandshake,
        feature: "relationship",
      },
    ],
  },

  {
    id: "resources",

    label: "Resources",

    items: [
      {
        id: "library",
        label: "Library",
        description:
          "Explore knowledge, guidance and resources for intentional living.",
        href: ROUTES.LIBRARY,
        icon: LibraryBig,
        feature: "library",
      },
    ],
  },

  {
    id: "account",

    label: "Account",

    items: [
      {
        id: "settings",
        label: "Settings",
        description:
          "Personalize your sanctuary and manage your account.",
        href: ROUTES.SETTINGS.ROOT,
        icon: Settings,
      },
    ],
  },
];

export const mobileNavigationIcons = {
  today: House,

  wellness: HeartPulse,

  growth: Sprout,

  journal: BookOpen,

  menu: Menu,
} as const;

export const additionalPageInformation: PageInformation[] = [
  {
    title: "Wellness",
    description:
      "Make time for your physical and mental wellbeing.",
    href: ROUTES.WELLNESS.ROOT,
    icon: HeartPulse,
  },

  {
    title: "Growth",
    description:
      "Make space for learning, curiosity and meaningful development.",
    href: ROUTES.GROWTH.ROOT,
    icon: Sprout,
  },

  {
    title: "Appearance",
    description:
      "Create a sanctuary that feels like you.",
    href: ROUTES.SETTINGS.APPEARANCE,
    icon: Palette,
  },

  {
    title: "Your Profile",
    description:
      "Manage your personal account information.",
    href: ROUTES.SETTINGS.PROFILE,
    icon: UserRound,
  },

  {
    title: "Preferences",
    description:
      "Make Shangri-La work naturally with your everyday life.",
    href: ROUTES.SETTINGS.PREFERENCES,
    icon: SlidersHorizontal,
  },

  {
    title: "Your Features",
    description:
      "Choose the tools that belong in your sanctuary.",
    href: ROUTES.SETTINGS.FEATURES,
    icon: LayoutGrid,
  },

  {
    title: "Privacy",
    description:
      "Manage your privacy and sharing preferences.",
    href: ROUTES.SETTINGS.PRIVACY,
    icon: ShieldCheck,
  },

  {
    title: "Notifications",
    description:
      "Choose when and how Shangri-La reminds you.",
    href: ROUTES.SETTINGS.NOTIFICATIONS,
    icon: Bell,
  },
];