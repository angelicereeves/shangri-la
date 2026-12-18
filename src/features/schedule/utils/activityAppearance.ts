import type { CSSProperties } from "react";

import { isHexColor } from "@/lib/appearance/accentColor";
import { createItemColorPalette } from "@/lib/appearance/itemColor";

import {
  Activity,
  AlarmClock,
  Apple,
  Bed,
  BookOpen,
  Brain,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  Coffee,
  Computer,
  Droplets,
  Dumbbell,
  Footprints,
  GraduationCap,
  Guitar,
  Heart,
  House,
  Leaf,
  Moon,
  Music,
  Notebook,
  Palette,
  Pen,
  ShoppingBag,
  Sparkles,
  Sun,
  Target,
  Timer,
  Users,
  Utensils,
  Wallet,
} from "lucide-react";

import type { LucideIcon } from "lucide-react";

import type {
  ScheduleCategoryId,
  ScheduleColorId,
  SchedulePresetColorId,
  ScheduleIconId,
  ScheduleTimingMode,
} from "@/types/schedule";

/* =========================================================
   Appearance types
========================================================= */

export interface ActivityIconAppearance {
  label: string;

  icon: LucideIcon;
}

export interface ActivityColorAppearance {
  label: string;

  hex: string;

  background: string;

  foreground: string;

  border: string;

  swatch: string;

  style?: CSSProperties;
}

export interface ActivityCategoryAppearance {
  label: string;
}

export interface ActivityTimingAppearance {
  label: string;

  description: string;

  icon: LucideIcon;
}

/* =========================================================
   Activity icon configuration
========================================================= */

export const ACTIVITY_ICONS: Record<
  ScheduleIconId,
  ActivityIconAppearance
> = {
  activity: {
    label: "Activity",
    icon: Activity,
  },

  "alarm-clock": {
    label: "Alarm Clock",
    icon: AlarmClock,
  },

  apple: {
    label: "Apple",
    icon: Apple,
  },

  bed: {
    label: "Bed",
    icon: Bed,
  },

  book: {
    label: "Book",
    icon: BookOpen,
  },

  brain: {
    label: "Brain",
    icon: Brain,
  },

  briefcase: {
    label: "Briefcase",
    icon: Briefcase,
  },

  calendar: {
    label: "Calendar",
    icon: CalendarDays,
  },

  "check-circle": {
    label: "Check Circle",
    icon: CheckCircle2,
  },

  coffee: {
    label: "Coffee",
    icon: Coffee,
  },

  computer: {
    label: "Computer",
    icon: Computer,
  },

  dumbbell: {
    label: "Dumbbell",
    icon: Dumbbell,
  },

  droplets: {
    label: "Water",
    icon: Droplets,
  },

  footprints: {
    label: "Footprints",
    icon: Footprints,
  },

  "graduation-cap": {
    label: "Education",
    icon: GraduationCap,
  },

  guitar: {
    label: "Guitar",
    icon: Guitar,
  },

  heart: {
    label: "Heart",
    icon: Heart,
  },

  home: {
    label: "Home",
    icon: House,
  },

  leaf: {
    label: "Leaf",
    icon: Leaf,
  },

  moon: {
    label: "Moon",
    icon: Moon,
  },

  music: {
    label: "Music",
    icon: Music,
  },

  notebook: {
    label: "Notebook",
    icon: Notebook,
  },

  palette: {
    label: "Art Palette",
    icon: Palette,
  },

  pen: {
    label: "Pen",
    icon: Pen,
  },

  "shopping-bag": {
    label: "Shopping",
    icon: ShoppingBag,
  },

  sparkles: {
    label: "Sparkles",
    icon: Sparkles,
  },

  sun: {
    label: "Sun",
    icon: Sun,
  },

  target: {
    label: "Target",
    icon: Target,
  },

  timer: {
    label: "Timer",
    icon: Timer,
  },

  users: {
    label: "People",
    icon: Users,
  },

  utensils: {
    label: "Utensils",
    icon: Utensils,
  },

  wallet: {
    label: "Wallet",
    icon: Wallet,
  },
};

/* =========================================================
   Activity color configuration

   Activity colors are independent of the selected
   application theme.

   Explicit Midnight selectors avoid depending on
   Tailwind's default dark-mode behavior.
========================================================= */

export const ACTIVITY_COLORS: Record<
  SchedulePresetColorId,
  ActivityColorAppearance
> = {
  emerald: {
    label: "Emerald",
    hex: "#10b981",
    background: "bg-emerald-500/15",
    foreground:
      "text-emerald-700 [[data-mode=dark]_&]:text-emerald-300",
    border: "border-l-emerald-500",
    swatch: "bg-emerald-500",
  },

  teal: {
    label: "Teal",
    hex: "#14b8a6",
    background: "bg-teal-500/15",
    foreground:
      "text-teal-700 [[data-mode=dark]_&]:text-teal-300",
    border: "border-l-teal-500",
    swatch: "bg-teal-500",
  },

  cyan: {
    label: "Cyan",
    hex: "#06b6d4",
    background: "bg-cyan-500/15",
    foreground:
      "text-cyan-700 [[data-mode=dark]_&]:text-cyan-300",
    border: "border-l-cyan-500",
    swatch: "bg-cyan-500",
  },

  sky: {
    label: "Sky",
    hex: "#0ea5e9",
    background: "bg-sky-500/15",
    foreground:
      "text-sky-700 [[data-mode=dark]_&]:text-sky-300",
    border: "border-l-sky-500",
    swatch: "bg-sky-500",
  },

  blue: {
    label: "Blue",
    hex: "#3b82f6",
    background: "bg-blue-500/15",
    foreground:
      "text-blue-700 [[data-mode=dark]_&]:text-blue-300",
    border: "border-l-blue-500",
    swatch: "bg-blue-500",
  },

  indigo: {
    label: "Indigo",
    hex: "#6366f1",
    background: "bg-indigo-500/15",
    foreground:
      "text-indigo-700 [[data-mode=dark]_&]:text-indigo-300",
    border: "border-l-indigo-500",
    swatch: "bg-indigo-500",
  },

  violet: {
    label: "Violet",
    hex: "#8b5cf6",
    background: "bg-violet-500/15",
    foreground:
      "text-violet-700 [[data-mode=dark]_&]:text-violet-300",
    border: "border-l-violet-500",
    swatch: "bg-violet-500",
  },

  purple: {
    label: "Purple",
    hex: "#a855f7",
    background: "bg-purple-500/15",
    foreground:
      "text-purple-700 [[data-mode=dark]_&]:text-purple-300",
    border: "border-l-purple-500",
    swatch: "bg-purple-500",
  },

  fuchsia: {
    label: "Fuchsia",
    hex: "#d946ef",
    background: "bg-fuchsia-500/15",
    foreground:
      "text-fuchsia-700 [[data-mode=dark]_&]:text-fuchsia-300",
    border: "border-l-fuchsia-500",
    swatch: "bg-fuchsia-500",
  },

  pink: {
    label: "Pink",
    hex: "#ec4899",
    background: "bg-pink-500/15",
    foreground:
      "text-pink-700 [[data-mode=dark]_&]:text-pink-300",
    border: "border-l-pink-500",
    swatch: "bg-pink-500",
  },

  rose: {
    label: "Rose",
    hex: "#f43f5e",
    background: "bg-rose-500/15",
    foreground:
      "text-rose-700 [[data-mode=dark]_&]:text-rose-300",
    border: "border-l-rose-500",
    swatch: "bg-rose-500",
  },

  red: {
    label: "Red",
    hex: "#ef4444",
    background: "bg-red-500/15",
    foreground:
      "text-red-700 [[data-mode=dark]_&]:text-red-300",
    border: "border-l-red-500",
    swatch: "bg-red-500",
  },

  amber: {
    label: "Amber",
    hex: "#f59e0b",
    background: "bg-amber-500/15",
    foreground:
      "text-amber-800 [[data-mode=dark]_&]:text-amber-300",
    border: "border-l-amber-500",
    swatch: "bg-amber-500",
  },

  yellow: {
    label: "Yellow",
    hex: "#eab308",
    background: "bg-yellow-500/15",
    foreground:
      "text-yellow-800 [[data-mode=dark]_&]:text-yellow-300",
    border: "border-l-yellow-500",
    swatch: "bg-yellow-500",
  },

  lime: {
    label: "Lime",
    hex: "#84cc16",
    background: "bg-lime-500/15",
    foreground:
      "text-lime-800 [[data-mode=dark]_&]:text-lime-300",
    border: "border-l-lime-500",
    swatch: "bg-lime-500",
  },

  green: {
    label: "Green",
    hex: "#22c55e",
    background: "bg-green-500/15",
    foreground:
      "text-green-700 [[data-mode=dark]_&]:text-green-300",
    border: "border-l-green-500",
    swatch: "bg-green-500",
  },

  slate: {
    label: "Slate",
    hex: "#64748b",
    background: "bg-slate-500/15",
    foreground:
      "text-slate-700 [[data-mode=dark]_&]:text-slate-300",
    border: "border-l-slate-500",
    swatch: "bg-slate-500",
  },
};

/* =========================================================
   Activity category appearance
========================================================= */

export const ACTIVITY_CATEGORIES: Record<
  ScheduleCategoryId,
  ActivityCategoryAppearance
> = {
  routine: {
    label: "Daily Routine",
  },

  physical: {
    label: "Physical Wellness",
  },

  mental: {
    label: "Mental Wellness",
  },

  career: {
    label: "Career",
  },

  business: {
    label: "Business",
  },

  learning: {
    label: "Learning",
  },

  creativity: {
    label: "Creativity",
  },

  reading: {
    label: "Reading",
  },

  personal: {
    label: "Personal Development",
  },

  relationship: {
    label: "Relationship",
  },

  journal: {
    label: "Journaling",
  },

  hydration: {
    label: "Hydration",
  },

  nutrition: {
    label: "Nutrition",
  },

  household: {
    label: "Household",
  },

  social: {
    label: "Social",
  },

  errands: {
    label: "Errands",
  },

  rest: {
    label: "Rest & Recovery",
  },

  other: {
    label: "Other",
  },
};

/* =========================================================
   Activity timing appearance
========================================================= */

export const ACTIVITY_TIMING_MODES: Record<
  ScheduleTimingMode,
  ActivityTimingAppearance
> = {
  fixed: {
    label: "Fixed Time",

    description:
      "An activity scheduled for a specific time of day.",

    icon: AlarmClock,
  },

  flexible: {
    label: "Flexible",

    description:
      "An activity that can be completed whenever convenient.",

    icon: Sparkles,
  },

  "all-day": {
    label: "All Day",

    description:
      "An ongoing goal or responsibility throughout the day.",

    icon: Sun,
  },
};

/* =========================================================
   Appearance lookup helpers
========================================================= */

export function getActivityIconAppearance(
  iconId: ScheduleIconId
): ActivityIconAppearance {
  return (
    ACTIVITY_ICONS[iconId] ??
    ACTIVITY_ICONS.activity
  );
}

export function getActivityIcon(
  iconId: ScheduleIconId
): LucideIcon {
  return getActivityIconAppearance(
    iconId
  ).icon;
}

export function getActivityColorAppearance(
  colorId: ScheduleColorId
): ActivityColorAppearance {
  if (isHexColor(colorId)) {
    const light = createItemColorPalette(colorId, "light");
    const dark = createItemColorPalette(colorId, "dark");

    return {
      label: `Custom color · ${colorId.toUpperCase()}`,
      hex: colorId,
      background:
        "bg-[var(--activity-bg-light)] [[data-mode=dark]_&]:bg-[var(--activity-bg-dark)]",
      foreground:
        "text-[color:var(--activity-fg-light)] [[data-mode=dark]_&]:text-[color:var(--activity-fg-dark)]",
      border:
        "border-l-[color:var(--activity-color)]",
      swatch:
        "bg-[var(--activity-color)]",
      style: {
        "--activity-color": colorId,
        "--activity-bg-light": light.background,
        "--activity-bg-dark": dark.background,
        "--activity-fg-light": light.foreground,
        "--activity-fg-dark": dark.foreground,
      } as CSSProperties,
    };
  }

  return Object.prototype.hasOwnProperty.call(
    ACTIVITY_COLORS,
    colorId
  )
    ? ACTIVITY_COLORS[colorId as SchedulePresetColorId]
    : ACTIVITY_COLORS.slate;
}

export function getActivityCategoryAppearance(
  categoryId: ScheduleCategoryId
): ActivityCategoryAppearance {
  return (
    ACTIVITY_CATEGORIES[categoryId] ??
    ACTIVITY_CATEGORIES.other
  );
}

export function getActivityCategoryLabel(
  categoryId: ScheduleCategoryId
): string {
  return getActivityCategoryAppearance(
    categoryId
  ).label;
}

export function getActivityTimingAppearance(
  timingMode: ScheduleTimingMode
): ActivityTimingAppearance {
  return ACTIVITY_TIMING_MODES[timingMode];
}

/* =========================================================
   Priority presentation
========================================================= */

export function formatActivityPriority(
  priority: string
): string {
  const normalizedPriority =
    priority.trim();

  if (!normalizedPriority) {
    return "";
  }

  return normalizedPriority
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map(
      (word) =>
        word.charAt(0).toUpperCase() +
        word.slice(1).toLowerCase()
    )
    .join(" ");
}

/* =========================================================
   Activity selector options

   These collections can be consumed directly by future
   activity editors and appearance selectors.
========================================================= */

export const ACTIVITY_ICON_OPTIONS =
  Object.entries(ACTIVITY_ICONS).map(
    ([id, appearance]) => ({
      id: id as ScheduleIconId,

      ...appearance,
    })
  );

export const ACTIVITY_COLOR_OPTIONS =
  Object.entries(ACTIVITY_COLORS).map(
    ([id, appearance]) => ({
      id: id as ScheduleColorId,

      ...appearance,
    })
  );

export const ACTIVITY_CATEGORY_OPTIONS =
  Object.entries(ACTIVITY_CATEGORIES).map(
    ([id, appearance]) => ({
      id: id as ScheduleCategoryId,

      ...appearance,
    })
  );

export const ACTIVITY_TIMING_OPTIONS =
  Object.entries(ACTIVITY_TIMING_MODES).map(
    ([id, appearance]) => ({
      id: id as ScheduleTimingMode,

      ...appearance,
    })
  );