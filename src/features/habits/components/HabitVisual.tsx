import { getScheduleColor } from "@/config/scheduleColors";
import { getScheduleIcon } from "@/config/scheduleIcons";

import type {
  ScheduleColorId,
  ScheduleIconId,
} from "@/types/schedule";

interface HabitVisualProps {
  color: ScheduleColorId;
  icon: ScheduleIconId;
  size?: "sm" | "md" | "lg";
}

const habitIcons = {
  activity: getScheduleIcon("activity"),
  "alarm-clock": getScheduleIcon("alarm-clock"),
  apple: getScheduleIcon("apple"),
  bed: getScheduleIcon("bed"),
  book: getScheduleIcon("book"),
  brain: getScheduleIcon("brain"),
  briefcase: getScheduleIcon("briefcase"),
  calendar: getScheduleIcon("calendar"),
  "check-circle": getScheduleIcon("check-circle"),
  coffee: getScheduleIcon("coffee"),
  computer: getScheduleIcon("computer"),
  dumbbell: getScheduleIcon("dumbbell"),
  droplets: getScheduleIcon("droplets"),
  footprints: getScheduleIcon("footprints"),
  "graduation-cap": getScheduleIcon("graduation-cap"),
  guitar: getScheduleIcon("guitar"),
  heart: getScheduleIcon("heart"),
  home: getScheduleIcon("home"),
  leaf: getScheduleIcon("leaf"),
  moon: getScheduleIcon("moon"),
  music: getScheduleIcon("music"),
  notebook: getScheduleIcon("notebook"),
  palette: getScheduleIcon("palette"),
  pen: getScheduleIcon("pen"),
  "shopping-bag": getScheduleIcon("shopping-bag"),
  sparkles: getScheduleIcon("sparkles"),
  sun: getScheduleIcon("sun"),
  target: getScheduleIcon("target"),
  timer: getScheduleIcon("timer"),
  users: getScheduleIcon("users"),
  utensils: getScheduleIcon("utensils"),
  wallet: getScheduleIcon("wallet"),
} satisfies Record<
  ScheduleIconId,
  ReturnType<typeof getScheduleIcon>
>;

const sizes = {
  sm: {
    container: "h-9 w-9 rounded-xl",
    icon: "h-4 w-4",
  },
  md: {
    container: "h-12 w-12 rounded-2xl",
    icon: "h-6 w-6",
  },
  lg: {
    container: "h-14 w-14 rounded-2xl",
    icon: "h-7 w-7",
  },
};

export default function HabitVisual({
  color,
  icon,
  size = "md",
}: HabitVisualProps) {
  const palette = getScheduleColor(color);
  const Icon = habitIcons[icon];
  const dimensions = sizes[size];

  return (
    <div
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center ${dimensions.container}`}
      style={{
        backgroundColor: `${palette.hex}20`,
        color: palette.hex,
        border: `1px solid ${palette.hex}30`,
      }}
    >
      <Icon
        className={dimensions.icon}
        strokeWidth={1.8}
      />
    </div>
  );
}