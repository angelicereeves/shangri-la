const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export function formatNotificationTime(
  createdAt: string,
  now: number = Date.now(),
  locale?: string,
): string {
  const timestamp = Date.parse(createdAt);

  if (
    !Number.isFinite(timestamp) ||
    !Number.isFinite(now)
  ) {
    return "Unknown time";
  }

  const elapsed = now - timestamp;

  if (elapsed < -MINUTE_MS) {
    return formatNotificationExactTime(
      createdAt,
      locale,
    );
  }

  if (elapsed < MINUTE_MS) {
    return "Just now";
  }

  const relative =
    new Intl.RelativeTimeFormat(locale, {
      numeric: "always",
      style: "short",
    });

  if (elapsed < HOUR_MS) {
    return relative.format(
      -Math.floor(elapsed / MINUTE_MS),
      "minute",
    );
  }

  if (elapsed < DAY_MS) {
    return relative.format(
      -Math.floor(elapsed / HOUR_MS),
      "hour",
    );
  }

  if (elapsed < 7 * DAY_MS) {
    return relative.format(
      -Math.floor(elapsed / DAY_MS),
      "day",
    );
  }

  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(timestamp);
}

export function formatNotificationExactTime(
  createdAt: string,
  locale?: string,
): string {
  const timestamp = Date.parse(createdAt);

  if (!Number.isFinite(timestamp)) {
    return "Unknown time";
  }

  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(timestamp);
}
