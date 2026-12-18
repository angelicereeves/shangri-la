import { describe, expect, it } from "vitest";

import type {
  GrowthPracticeSession,
  GrowthPracticeTimer,
} from "@/types/growth/practice";

import {
  filterPracticeSessions,
  formatPracticeDuration,
  getPracticeStatistics,
  getPracticeTimerDuration,
  getPracticeWeekStart,
} from "./practicePresentation";

function session(
  overrides: Partial<GrowthPracticeSession> = {},
): GrowthPracticeSession {
  return {
    id: "session-1",
    title: "Guitar practice",
    status: "recorded",
    source: "manual",
    startedAt: new Date(2026, 11, 16, 10).toISOString(),
    durationMs: 1800000,
    ...overrides,
  } as GrowthPracticeSession;
}

describe("formatPracticeDuration", () => {
  it.each([
    [0, "0s"],
    [15000, "15s"],
    [60000, "1m"],
    [1800000, "30m"],
    [3600000, "1h 0m"],
    [5400000, "1h 30m"],
    [-1000, "0s"],
  ])("formats %s milliseconds", (duration, expected) => {
    expect(formatPracticeDuration(duration)).toBe(expected);
  });

  it("formats a running timer with seconds", () => {
    expect(formatPracticeDuration(3661000, true))
      .toBe("01:01:01");
  });
});

describe("getPracticeTimerDuration", () => {
  const runningSince = "2026-12-18T10:00:00.000Z";
  const now = Date.parse("2026-12-18T10:05:00.000Z");

  it("includes the current running interval", () => {
    const timer = {
      status: "running",
      runningSince,
      accumulatedDurationMs: 60000,
    } as GrowthPracticeTimer;

    expect(getPracticeTimerDuration(timer, now))
      .toBe(360000);
  });

  it("does not advance paused timers", () => {
    const timer = {
      status: "paused",
      accumulatedDurationMs: 60000,
    } as GrowthPracticeTimer;

    expect(getPracticeTimerDuration(timer, now))
      .toBe(60000);
  });

  it("handles negative clock differences safely", () => {
    const timer = {
      status: "running",
      runningSince,
      accumulatedDurationMs: 60000,
    } as GrowthPracticeTimer;

    expect(
      getPracticeTimerDuration(
        timer,
        Date.parse(runningSince) - 1000,
      ),
    ).toBe(60000);
  });
});

describe("practice statistics", () => {
  const now = new Date(2026, 11, 18, 12);

  it("starts the week on Monday", () => {
    expect(getPracticeWeekStart(now))
      .toBe(new Date(2026, 11, 14).getTime());
  });

  it("handles an empty library", () => {
    expect(getPracticeStatistics([], now)).toEqual({
      totalSessions: 0,
      totalDurationMs: 0,
      averageDurationMs: 0,
      weeklyDurationMs: 0,
      weeklySessions: 0,
      voidedSessions: 0,
    });
  });

  it("excludes voided sessions from practice totals", () => {
    const sessions = [
      session(),
      session({
        id: "previous-week",
        startedAt: new Date(2026, 11, 10, 10).toISOString(),
        durationMs: 3600000,
      }),
      session({
        id: "voided",
        status: "voided",
      }),
    ];

    expect(getPracticeStatistics(sessions, now)).toEqual({
      totalSessions: 2,
      totalDurationMs: 5400000,
      averageDurationMs: 2700000,
      weeklyDurationMs: 1800000,
      weeklySessions: 1,
      voidedSessions: 1,
    });
  });
});

describe("filterPracticeSessions", () => {
  const sessions = [
    session(),
    session({
      id: "session-2",
      title: "Programming",
      notes: "Worked on React components",
      source: "timer",
    }),
    session({
      id: "session-3",
      status: "voided",
    }),
  ];

  it("searches titles and notes without case sensitivity", () => {
    expect(
      filterPracticeSessions(sessions, {
        search: " REACT ",
        status: "all",
        source: "all",
      }).map((item) => item.id),
    ).toEqual(["session-2"]);
  });

  it("combines status and source filters", () => {
    expect(
      filterPracticeSessions(sessions, {
        search: "",
        status: "recorded",
        source: "manual",
      }).map((item) => item.id),
    ).toEqual(["session-1"]);
  });
});
