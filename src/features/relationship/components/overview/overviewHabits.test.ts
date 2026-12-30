import { describe, expect, it } from "vitest";

import {
  getOverviewHabits,
  summarizeOverviewHabits,
  type OverviewHabit,
} from "./overviewHabits";

function habit(
  overrides: Partial<OverviewHabit> = {},
): OverviewHabit {
  return {
    grantId: "grant-1",
    connectionId: "connection-1",
    ownerUserId: "owner-1",
    title: "Read",
    color: "#22c55e",
    dateKey: "2026-12-30",
    timezone: "Europe/Tirane",
    eligible: true,
    status: "pending",
    percentage: null,
    weeklyPercentage: null,
    streak: 0,
    streakUnit: "days",
    historyStart: "2026-12-01",
    historyEnd: "2026-12-30",
    ...overrides,
  };
}

describe("Overview Habit summaries", () => {
  it("counts eligible habits by actual status", () => {
    expect(
      summarizeOverviewHabits([
        habit({ status: "completed", percentage: 100 }),
        habit({ status: "in-progress", percentage: 50 }),
        habit({ status: "pending" }),
      ], "2026-12-30"),
    ).toEqual({
      total: 3,
      completed: 1,
      inProgress: 1,
      pending: 1,
    });
  });

  it("excludes unscheduled habits", () => {
    expect(
      summarizeOverviewHabits([
        habit({
          eligible: false,
          status: "not-scheduled",
        }),
      ], "2026-12-30").total,
    ).toBe(0);
  });

  it("excludes paused habits", () => {
    expect(
      summarizeOverviewHabits([
        habit({
          eligible: false,
          status: "paused",
        }),
      ], "2026-12-30").total,
    ).toBe(0);
  });

  it("does not combine different local calendar dates", () => {
    expect(
      summarizeOverviewHabits([
        habit({ dateKey: "2026-12-29" }),
        habit({ dateKey: "2026-12-31" }),
        habit({ dateKey: "2026-12-30" }),
      ], "2026-12-30").total,
    ).toBe(1);
  });

  it("does not fabricate progress for missing details", () => {
    expect(getOverviewHabits([])).toEqual([]);
  });

  it("handles an empty summary", () => {
    expect(
      summarizeOverviewHabits([], "2026-12-30"),
    ).toEqual({
      total: 0,
      completed: 0,
      inProgress: 0,
      pending: 0,
    });
  });
});
