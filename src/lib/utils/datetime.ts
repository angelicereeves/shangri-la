import type {
  DateKey,
  DayOfWeek,
  TimeFormat,
} from "@/types/common";

const weekdays: DayOfWeek[] = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

// ========================================
// TIMEZONE VALIDATION
// ========================================

export function resolveTimezone(
  timezone?: string
): string {
  if (timezone) {
    try {
      new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
      });

      return timezone;
    } catch {
      // Fall back to the device timezone.
    }
  }

  return (
    Intl.DateTimeFormat()
      .resolvedOptions()
      .timeZone || "UTC"
  );
}

export function resolveLocale(
  locale?: string
): string {
  if (locale) {
    try {
      return (
        Intl.getCanonicalLocales(locale)[0] ||
        "en-US"
      );
    } catch {
      // Fall back to English.
    }
  }

  return "en-US";
}

// ========================================
// REGIONAL DATE KEY
// ========================================

export function getDateKey(
  date: Date = new Date(),
  timezone?: string
): DateKey {
  const formatter = new Intl.DateTimeFormat(
    "en-US",
    {
      timeZone: resolveTimezone(timezone),
      calendar: "gregory",
      numberingSystem: "latn",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }
  );

  const parts = formatter.formatToParts(date);

  const year = parts.find(
    (part) => part.type === "year"
  )?.value;

  const month = parts.find(
    (part) => part.type === "month"
  )?.value;

  const day = parts.find(
    (part) => part.type === "day"
  )?.value;

  return `${year}-${month}-${day}`;
}

// ========================================
// DAY OF WEEK
// ========================================

export function getDayOfWeek(
  date: Date = new Date(),
  timezone?: string
): DayOfWeek {
  const dateKey = getDateKey(
    date,
    timezone
  );

  const [year, month, day] = dateKey
    .split("-")
    .map(Number);

  const calendarDate = new Date(
    Date.UTC(year, month - 1, day)
  );

  return weekdays[
    calendarDate.getUTCDay()
  ];
}

// ========================================
// FULL DATE
// ========================================

export function formatFullDate(
  date: Date = new Date(),
  timezone?: string,
  locale?: string
): string {
  return new Intl.DateTimeFormat(
    resolveLocale(locale),
    {
      timeZone: resolveTimezone(timezone),
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    }
  ).format(date);
}

// ========================================
// COMPACT DATE
// ========================================

export function formatCompactDate(
  date: Date = new Date(),
  timezone?: string,
  locale?: string
): string {
  return new Intl.DateTimeFormat(
    resolveLocale(locale),
    {
      timeZone: resolveTimezone(timezone),
      weekday: "short",
      month: "short",
      day: "numeric",
    }
  ).format(date);
}

// ========================================
// TIME DISPLAY
// ========================================

export function formatRegionalTime(
  date: Date = new Date(),
  timezone?: string,
  locale?: string,
  timeFormat: TimeFormat = "24-hour"
): string {
  return new Intl.DateTimeFormat(
    resolveLocale(locale),
    {
      timeZone: resolveTimezone(timezone),
      hour: "2-digit",
      minute: "2-digit",
      hourCycle:
        timeFormat === "12-hour"
          ? "h12"
          : "h23",
    }
  ).format(date);
}

// ========================================
// REGIONAL HOUR
// ========================================

export function getRegionalHour(
  date: Date = new Date(),
  timezone?: string
): number {
  const parts = new Intl.DateTimeFormat(
    "en-US",
    {
      timeZone: resolveTimezone(timezone),
      hour: "2-digit",
      hourCycle: "h23",
      numberingSystem: "latn",
    }
  ).formatToParts(date);

  return Number(
    parts.find(
      (part) => part.type === "hour"
    )?.value ?? 0
  );
}

// ========================================
// TIME-BASED GREETING
// ========================================

export function getGreeting(
  date: Date = new Date(),
  timezone?: string
): string {
  const hour = getRegionalHour(
    date,
    timezone
  );

  if (hour < 5) {
    return "Good evening";
  }

  if (hour < 12) {
    return "Good morning";
  }

  if (hour < 18) {
    return "Good afternoon";
  }

  return "Good evening";
}

// ========================================
// READABLE TIMEZONE
// ========================================

export function formatTimezoneName(
  timezone?: string
): string {
  return resolveTimezone(timezone)
    .replaceAll("_", " ")
    .replaceAll("/", " / ");
}