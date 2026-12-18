import type {
  GrowthPracticeSession,
  GrowthPracticeTimer,
} from "@/types/growth/practice";

import type {
  GrowthPracticeSessionFilter,
} from "../client/practiceSnapshot";

export interface PracticeFilters {
  search: string;
  status: GrowthPracticeSessionFilter;
  source: "all" | "manual" | "timer";
}

export interface PracticeStatistics {
  totalSessions: number;
  totalDurationMs: number;
  averageDurationMs: number;
  weeklyDurationMs: number;
  weeklySessions: number;
  voidedSessions: number;
}

export function formatPracticeDuration(
  durationMs: number,
  includeSeconds = false,
): string {
  const totalSeconds = Math.floor(
    Math.max(0, durationMs) / 1000,
  );

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (includeSeconds) {
    return [
      String(hours).padStart(2, "0"),
      String(minutes).padStart(2, "0"),
      String(seconds).padStart(2, "0"),
    ].join(":");
  }

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  if (minutes > 0) {
    return `${minutes}m`;
  }

  return `${seconds}s`;
}

export function getPracticeTimerDuration(
  timer: GrowthPracticeTimer,
  now = Date.now(),
): number {
  if (
    timer.status !== "running" ||
    timer.runningSince === undefined
  ) {
    return timer.accumulatedDurationMs;
  }

  return (
    timer.accumulatedDurationMs +
    Math.max(0, now - Date.parse(timer.runningSince))
  );
}

export function getPracticeWeekStart(
  now = new Date(),
): number {
  const start = new Date(now);

  const daysSinceMonday = (start.getDay() + 6) % 7;

  start.setDate(start.getDate() - daysSinceMonday);
  start.setHours(0, 0, 0, 0);

  return start.getTime();
}

export function getPracticeStatistics(
  sessions: readonly GrowthPracticeSession[],
  now = new Date(),
): PracticeStatistics {
  const recorded = sessions.filter(
    (session) => session.status === "recorded",
  );

  const weekStart = getPracticeWeekStart(now);

  const weekly = recorded.filter((session) => {
    const startedAt = Date.parse(session.startedAt);

    return (
      startedAt >= weekStart &&
      startedAt <= now.getTime()
    );
  });

  const totalDurationMs = recorded.reduce(
    (total, session) => total + session.durationMs,
    0,
  );

  return {
    totalSessions: recorded.length,
    totalDurationMs,
    averageDurationMs:
      recorded.length > 0
        ? totalDurationMs / recorded.length
        : 0,
    weeklyDurationMs: weekly.reduce(
      (total, session) => total + session.durationMs,
      0,
    ),
    weeklySessions: weekly.length,
    voidedSessions: sessions.length - recorded.length,
  };
}

export function filterPracticeSessions(
  sessions: readonly GrowthPracticeSession[],
  filters: PracticeFilters,
): GrowthPracticeSession[] {
  const search = filters.search.trim().toLowerCase();

  return sessions.filter((session) => {
    if (
      filters.status !== "all" &&
      session.status !== filters.status
    ) {
      return false;
    }

    if (
      filters.source !== "all" &&
      session.source !== filters.source
    ) {
      return false;
    }

    if (!search) {
      return true;
    }

    return [
      session.title,
      session.notes,
      session.reflection,
    ].some(
      (value) => value?.toLowerCase().includes(search),
    );
  });
}
