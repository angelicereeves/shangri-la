import {
  Activity,
  AlarmClock,
  Apple,
  Bed,
  BookOpen,
  Brain,
  BriefcaseBusiness,
  CalendarDays,
  CircleCheck,
  Coffee,
  Laptop,
  Dumbbell,
  Droplets,
  Footprints,
  GraduationCap,
  Guitar,
  Heart,
  House,
  Leaf,
  Moon,
  Music,
  NotebookPen,
  Palette,
  PenLine,
  ShoppingBag,
  Sparkles,
  Sun,
  Target,
  Timer,
  Users,
  Utensils,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import type {
  ScheduleIconId,
} from "@/types/schedule";

export interface ScheduleIconDefinition {
  id: ScheduleIconId;
  name: string;
  icon: LucideIcon;
}

export const scheduleIcons: Record<
  ScheduleIconId,
  ScheduleIconDefinition
> = {
  activity: {
    id: "activity",
    name: "Activity",
    icon: Activity,
  },
  "alarm-clock": {
    id: "alarm-clock",
    name: "Alarm clock",
    icon: AlarmClock,
  },
  apple: {
    id: "apple",
    name: "Apple",
    icon: Apple,
  },
  bed: {
    id: "bed",
    name: "Bed",
    icon: Bed,
  },
  book: {
    id: "book",
    name: "Book",
    icon: BookOpen,
  },
  brain: {
    id: "brain",
    name: "Brain",
    icon: Brain,
  },
  briefcase: {
    id: "briefcase",
    name: "Briefcase",
    icon: BriefcaseBusiness,
  },
  calendar: {
    id: "calendar",
    name: "Calendar",
    icon: CalendarDays,
  },
  "check-circle": {
    id: "check-circle",
    name: "Check circle",
    icon: CircleCheck,
  },
  coffee: {
    id: "coffee",
    name: "Coffee",
    icon: Coffee,
  },
  computer: {
    id: "computer",
    name: "Computer",
    icon: Laptop,
  },
  dumbbell: {
    id: "dumbbell",
    name: "Dumbbell",
    icon: Dumbbell,
  },
  droplets: {
    id: "droplets",
    name: "Water",
    icon: Droplets,
  },
  footprints: {
    id: "footprints",
    name: "Walking",
    icon: Footprints,
  },
  "graduation-cap": {
    id: "graduation-cap",
    name: "Education",
    icon: GraduationCap,
  },
  guitar: {
    id: "guitar",
    name: "Guitar",
    icon: Guitar,
  },
  heart: {
    id: "heart",
    name: "Heart",
    icon: Heart,
  },
  home: {
    id: "home",
    name: "Home",
    icon: House,
  },
  leaf: {
    id: "leaf",
    name: "Leaf",
    icon: Leaf,
  },
  moon: {
    id: "moon",
    name: "Moon",
    icon: Moon,
  },
  music: {
    id: "music",
    name: "Music",
    icon: Music,
  },
  notebook: {
    id: "notebook",
    name: "Notebook",
    icon: NotebookPen,
  },
  palette: {
    id: "palette",
    name: "Art",
    icon: Palette,
  },
  pen: {
    id: "pen",
    name: "Writing",
    icon: PenLine,
  },
  "shopping-bag": {
    id: "shopping-bag",
    name: "Shopping",
    icon: ShoppingBag,
  },
  sparkles: {
    id: "sparkles",
    name: "Sparkles",
    icon: Sparkles,
  },
  sun: {
    id: "sun",
    name: "Sun",
    icon: Sun,
  },
  target: {
    id: "target",
    name: "Goal",
    icon: Target,
  },
  timer: {
    id: "timer",
    name: "Timer",
    icon: Timer,
  },
  users: {
    id: "users",
    name: "People",
    icon: Users,
  },
  utensils: {
    id: "utensils",
    name: "Meals",
    icon: Utensils,
  },
  wallet: {
    id: "wallet",
    name: "Finances",
    icon: Wallet,
  },
};

export const scheduleIconOptions =
  Object.values(scheduleIcons);

export function getScheduleIcon(
  iconId: ScheduleIconId
): LucideIcon {
  return (
    scheduleIcons[iconId]?.icon ??
    scheduleIcons.activity.icon
  );
}