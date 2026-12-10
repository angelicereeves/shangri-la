import type {
  DashboardPreferences,
} from "@/types/user";

interface DashboardOption {
  id: keyof DashboardPreferences;
  label: string;
  description: string;
}

export const DASHBOARD_LAYOUT_OPTIONS = [
  {
    id: "showSanctuaryOverview",
    label: "Sanctuary overview",
    description:
      "Display your current theme and enabled module count.",
  },
  {
    id: "showModuleDirectory",
    label: "Module directory",
    description:
      "Display shortcuts to your enabled modules.",
  },
  {
    id: "showAppearanceShortcut",
    label: "Personalization shortcut",
    description:
      "Display the shortcut to your appearance settings.",
  },
  {
    id: "showClosingMessage",
    label: "Inspirational message",
    description:
      "Display the closing reminder at the bottom of your dashboard.",
  },
] as const satisfies readonly DashboardOption[];

export const DASHBOARD_WIDGET_OPTIONS = [
  {
    id: "showSchedule",
    label: "Today's schedule",
    description:
      "Your daily activities and schedule progress.",
  },
  {
    id: "showHydration",
    label: "Hydration",
    description:
      "Your daily water intake and hydration target.",
  },
  {
    id: "showMoodCheckIn",
    label: "Mood check-in",
    description:
      "Your emotional wellbeing and daily check-ins.",
  },
  {
    id: "showPriorities",
    label: "Daily priorities",
    description:
      "Important actions and personal priorities.",
  },
  {
    id: "showHabits",
    label: "Habits",
    description:
      "Your daily habits and completion progress.",
  },
  {
    id: "showGoals",
    label: "Goals",
    description:
      "Your active goals and meaningful progress.",
  },
  {
    id: "showDailyReflection",
    label: "Daily reflection",
    description:
      "Your journaling and reflection activity.",
  },
] as const satisfies readonly DashboardOption[];
