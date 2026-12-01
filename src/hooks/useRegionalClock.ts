"use client";

import { useMemo } from "react";

import { useAuth } from "@/hooks/useAuth";

import { useClock } from "@/hooks/useClock";

import {
  resolveTimezone,
  resolveLocale,
  getDateKey,
  getDayOfWeek,
  formatFullDate,
  formatCompactDate,
  formatRegionalTime,
  getGreeting,
  formatTimezoneName,
} from "@/lib/utils/datetime";

export function useRegionalClock(
  intervalMs = 15000
) {
  const { preferences } = useAuth();

  const now = useClock(intervalMs);

  const timezone = resolveTimezone(
    preferences?.regional.timezone
  );

  const locale = resolveLocale(
    preferences?.regional.locale
  );

  const timeFormat =
    preferences?.regional.timeFormat ??
    "24-hour";

  const regionalClock = useMemo(() => {
    if (!now) {
      return null;
    }

    return {
      dateKey: getDateKey(
        now,
        timezone
      ),

      dayOfWeek: getDayOfWeek(
        now,
        timezone
      ),

      fullDate: formatFullDate(
        now,
        timezone,
        locale
      ),

      compactDate: formatCompactDate(
        now,
        timezone,
        locale
      ),

      time: formatRegionalTime(
        now,
        timezone,
        locale,
        timeFormat
      ),

      greeting: getGreeting(
        now,
        timezone
      ),
    };
  }, [
    now,
    timezone,
    locale,
    timeFormat,
  ]);

  return {
    now,

    ready: now !== null,

    timezone,

    timezoneName:
      formatTimezoneName(timezone),

    locale,

    timeFormat,

    dateKey:
      regionalClock?.dateKey ?? null,

    dayOfWeek:
      regionalClock?.dayOfWeek ?? null,

    fullDate:
      regionalClock?.fullDate ?? "",

    compactDate:
      regionalClock?.compactDate ?? "",

    time:
      regionalClock?.time ?? "",

    greeting:
      regionalClock?.greeting ?? "",
  };
}