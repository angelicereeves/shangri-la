import {
  SCHEDULE_COLOR_IDS,
} from "@/types/schedule";

import type {
  ScheduleColorId,
} from "@/types/schedule";

import {
  isHexColor,
} from "@/lib/appearance/accentColor";

export function isScheduleColor(
  value: unknown,
): value is ScheduleColorId {
  return (
    isHexColor(value) ||
    SCHEDULE_COLOR_IDS.some((id) => id === value)
  );
}
