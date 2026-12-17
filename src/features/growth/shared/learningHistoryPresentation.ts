import type {
  GrowthLearningProgressEvent,
} from "@/types/growth/learning";

export function getLearningEventLabel(
  type: GrowthLearningProgressEvent["type"],
): string {
  const label = type.replace(/[-_]/g, " ");

  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function getLearningProgressChange(
  event: GrowthLearningProgressEvent,
): number | null {
  if (!event.previous) {
    return null;
  }

  return (
    event.resulting.progressBasisPoints -
    event.previous.progressBasisPoints
  );
}

export function formatLearningProgressChange(
  basisPoints: number,
): string {
  const sign = basisPoints > 0 ? "+" : "";

  return `${sign}${basisPoints / 100} pp`;
}

export function getLearningHistoryStatistics(
  events: readonly GrowthLearningProgressEvent[],
) {
  let highestBasisPoints: number | null = null;
  let increases = 0;
  let decreases = 0;
  let statusChanges = 0;
  let modeChanges = 0;

  for (const event of events) {
    highestBasisPoints = Math.max(
      highestBasisPoints ?? 0,
      event.resulting.progressBasisPoints,
      event.previous?.progressBasisPoints ?? 0,
    );

    const change = getLearningProgressChange(event);

    if (change !== null && change > 0) {
      increases += 1;
    }

    if (change !== null && change < 0) {
      decreases += 1;
    }

    if (
      event.previous &&
      event.previous.status !== event.resulting.status
    ) {
      statusChanges += 1;
    }

    if (
      event.previous &&
      event.previous.progressMode !==
        event.resulting.progressMode
    ) {
      modeChanges += 1;
    }
  }

  return {
    eventCount: events.length,
    highestBasisPoints,
    increases,
    decreases,
    statusChanges,
    modeChanges,
  };
}


export function formatLearningEventTimestamp(
  timestamp: string,
  locale?: string,
  timeZone?: string,
): string {
  const date = new Date(timestamp);

  if (!Number.isFinite(date.getTime())) {
    return "Date unavailable";
  }

  return date.toLocaleString(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  });
}

export function formatLearningEventChartDate(
  timestamp: string,
  locale?: string,
  timeZone?: string,
): string {
  const date = new Date(timestamp);

  if (!Number.isFinite(date.getTime())) {
    return "—";
  }

  return date.toLocaleDateString(locale, {
    month: "short",
    day: "numeric",
    timeZone,
  });
}

export function describeLearningProgressChange(
  basisPoints: number | null,
): string {
  if (basisPoints === null) {
    return "Initial recorded progress";
  }

  if (basisPoints === 0) {
    return "No percentage change";
  }

  const magnitude = Math.abs(basisPoints) / 100;
  const direction =
    basisPoints > 0 ? "Increased" : "Decreased";

  return `${direction} by ${magnitude} percentage ${
    magnitude === 1 ? "point" : "points"
  }`;
}
