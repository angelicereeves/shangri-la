// @vitest-environment jsdom

import { act, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createTestDailyScheduleRecord,
  createTestScheduleActivity,
  createTestScheduleAssignment,
  createTestScheduleOverride,
  createTestScheduleTemplate,
  TEST_SCHEDULE_DATE,
  TEST_SCHEDULE_TIMEZONE,
  TEST_SCHEDULE_USER_ID,
} from "../testing/fixtures";
import type {
  DailyActivityRecord,
  DailyScheduleRecord,
  ScheduleAssignment,
  ScheduleOverride,
  ScheduleTemplate,
} from "@/types/schedule";
import { getWeeklyDateKeys } from "../utils/recurrence";
import { resolveDailySchedule } from "../utils/scheduleResolver";
import { reconcileDailySchedule } from "../utils/scheduleReconciliation";
import { createInitialScheduleState, setScheduleResourceSuccess } from "../utils/scheduleState";
import { useDailySchedule } from "./useDailySchedule";
import { useWeeklySchedule } from "./useWeeklySchedule";
import { useScheduleHistory } from "./useScheduleHistory";

const mocks = vi.hoisted(() => ({ useSchedule: vi.fn() }));

vi.mock("@/hooks/useSchedule", () => ({ useSchedule: mocks.useSchedule }));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { uid: TEST_SCHEDULE_USER_ID },
    preferences: { regional: { timezone: TEST_SCHEDULE_TIMEZONE, weekStartsOn: "monday" } },
  }),
}));
vi.mock("@/hooks/useRegionalClock", () => ({ useRegionalClock: () => ({ dateKey: "2026-12-08" }) }));

const priorDate = TEST_SCHEDULE_DATE;
const today = "2026-12-08";
const futureDate = "2026-12-09";
const now = "2026-12-08T12:00:00.000Z";
const timezone = TEST_SCHEDULE_TIMEZONE;

const walk = createTestScheduleActivity({ id: "walk" });
const focus = createTestScheduleActivity({
  id: "focus", title: "Focus block", sortOrder: 1,
  timing: { mode: "fixed", startTime: "09:00", endTime: "10:00" },
});
const review = createTestScheduleActivity({
  id: "review", title: "Review plan", sortOrder: 2,
  timing: { mode: "fixed", startTime: "14:00", endTime: "14:20" },
});
const template = createTestScheduleTemplate({ activities: [walk, focus] });
const assignment = createTestScheduleAssignment({
  recurrence: { type: "date-range", startDate: priorDate, endDate: futureDate },
});

function resolve(dateKey: string, override?: ScheduleOverride) {
  return resolveDailySchedule({
    dateKey, timezone, templates: [template], assignments: [assignment], override,
  });
}

function completedWalk(dateKey: string, actualDurationMinutes: number): DailyActivityRecord {
  const [activity] = resolve(dateKey).activities;
  return {
    activity,
    progress: {
      occurrenceId: activity.occurrenceId,
      status: "completed",
      completionPercentage: 100,
      actualDurationMinutes,
    },
  };
}

const finalized = createTestDailyScheduleRecord({
  dateKey: priorDate,
  activities: [completedWalk(priorDate, 24)],
  finalizedAt: "2026-12-07T18:00:00.000Z",
  notes: "Keep the finalized report",
});
const [, focusOccurrence] = resolve(today).activities;
const recorded = createTestDailyScheduleRecord({
  dateKey: today,
  notes: "Keep today's note",
  activities: [
    completedWalk(today, 25),
    {
      activity: focusOccurrence,
      progress: {
        occurrenceId: focusOccurrence.occurrenceId,
        status: "partially-completed",
        completionPercentage: 50,
        actualDurationMinutes: 30,
      },
    },
  ],
});

const loaders = {
  loadTemplates: async () => {},
  loadAssignments: async () => {},
  loadOverride: async () => {},
  loadDailyRecord: async () => {},
  loadDateRange: async () => {},
  loadDailyRecordRange: async () => {},
};

interface ReportData {
  currentRecord?: DailyScheduleRecord;
  templates?: ScheduleTemplate[];
  assignments?: ScheduleAssignment[];
  override?: ScheduleOverride;
}

function useReports() {
  return {
    daily: useDailySchedule(today),
    future: useDailySchedule(futureDate),
    weekly: useWeeklySchedule(today),
    history: useScheduleHistory({ startDate: priorDate, endDate: futureDate }),
  };
}

let root: Root;
let reports: ReturnType<typeof useReports>;

function Harness() {
  const result = useReports();
  useLayoutEffect(() => {
    reports = result;
  }, [result]);
  return null;
}

async function showReports({
  currentRecord = recorded,
  templates = [template],
  assignments = [assignment],
  override,
}: ReportData = {}) {
  const dates = getWeeklyDateKeys(today);
  const records = new Map([[priorDate, finalized], [today, currentRecord]]);
  const state = createInitialScheduleState(TEST_SCHEDULE_USER_ID, today);
  mocks.useSchedule.mockReturnValue({
    enabled: true,
    availability: "enabled",
    ...loaders,
    state: {
      ...state,
      initialized: true,
      cache: {
        ...state.cache,
        templates: setScheduleResourceSuccess(templates),
        assignments: setScheduleResourceSuccess(assignments),
        overrides: Object.fromEntries(dates.map((date) => [
          date, setScheduleResourceSuccess(override?.dateKey === date ? override : null),
        ])),
        dailyRecords: Object.fromEntries(dates.map((date) => [
          date, setScheduleResourceSuccess(records.get(date) ?? null),
        ])),
      },
    },
  });
  await act(async () => root.render(<Harness />));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(now));
  root = createRoot(document.createElement("div"));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Schedule reporting", () => {
  it("shows the same reconciled activities and statistics after a one-day edit", async () => {
    await showReports();
    expect(reports.daily.statistics).toMatchObject({
      totalActivities: 2, plannedMinutes: 90, completedMinutes: 60,
      recordedActualMinutes: 55, completionPercentage: 75,
    });
    expect(reports.weekly.summary).toMatchObject({
      plannedMinutes: 210, recordedDays: 2, recordedActualMinutes: 79, completionPercentage: 83,
    });

    const override = createTestScheduleOverride({
      dateKey: today,
      activityOverrides: [
        {
          activityId: walk.id,
          action: "update",
          changes: { timing: { mode: "fixed", startTime: "08:00", endTime: "08:45" } },
        },
        { activityId: focus.id, action: "remove" },
      ],
      addedActivities: [review],
    });
    const { record: edited } = reconcileDailySchedule({
      record: recorded,
      schedule: resolve(today, override),
      options: { scope: "this-day", now },
    });

    await showReports({ currentRecord: edited, override });

    const daily = reports.daily;
    const weeklyDay = reports.weekly.schedule?.days.find((day) => day.dateKey === today);
    const historyDay = reports.history.getDay(today);
    expect(daily.schedule?.activities.map(({ title }) => title)).toEqual([walk.title, review.title]);
    expect(weeklyDay?.schedule.activities).toEqual(daily.schedule?.activities);
    expect(historyDay?.record.activities.map(({ activity }) => activity)).toEqual(daily.schedule?.activities);
    expect(historyDay?.record.removedActivities?.[0].record.progress).toEqual(recorded.activities[1].progress);
    expect(daily.record?.notes).toBe(recorded.notes);
    expect(daily.statistics).toMatchObject({
      totalActivities: 2, completedActivities: 1, pendingActivities: 1,
      plannedMinutes: 65, completedMinutes: 45, recordedActualMinutes: 25, completionPercentage: 50,
    });
    expect(weeklyDay?.statistics).toEqual(daily.statistics);
    expect(historyDay?.statistics).toEqual(daily.statistics);
    expect(reports.weekly.summary).toMatchObject({
      totalActivities: 5, plannedMinutes: 185, recordedDays: 2,
      completedActivities: 2, recordedActualMinutes: 49, completionPercentage: 67,
    });
    expect(reports.history.summary).toMatchObject({
      totalActivities: 3, plannedMinutes: 95, recordedDays: 2, finalizedDays: 1,
      completedActivities: 2, recordedActualMinutes: 49, completionPercentage: 67,
    });
  });

  it("recalculates future projections without changing finished or recorded historical results", async () => {
    await showReports();
    const before = reports;
    expect(before.future.schedule?.activities.map(({ title }) => title)).toEqual([walk.title, focus.title]);
    expect(before.history.summary).toMatchObject({
      totalActivities: 3, plannedMinutes: 120, recordedDays: 2, finalizedDays: 1,
      recordedActualMinutes: 79, completionPercentage: 83,
    });

    const replacement = createTestScheduleTemplate({
      id: "future-template", name: "Future routine", activities: [review],
    });
    const previousRule = { ...assignment, recurrence: { ...assignment.recurrence, endDate: today } };
    const futureRule = createTestScheduleAssignment({
      id: "future-assignment",
      templateId: replacement.id,
      recurrence: { type: "date-range", startDate: futureDate, endDate: futureDate },
    });

    await showReports({
      templates: [template, replacement],
      assignments: [previousRule, futureRule],
    });

    expect(reports.future.isProjection).toBe(true);
    expect(reports.future.schedule?.activities.map(({ title }) => title)).toEqual([review.title]);
    expect(reports.weekly.schedule?.days.find((day) => day.dateKey === futureDate)?.schedule.activities)
      .toEqual(reports.future.schedule?.activities);
    expect(reports.weekly.summary).toMatchObject({
      totalActivities: 4, plannedMinutes: 140, recordedDays: 2,
      recordedActualMinutes: 79, completionPercentage: 83,
    });
    expect(reports.daily.schedule).toEqual(before.daily.schedule);
    expect(reports.daily.statistics).toEqual(before.daily.statistics);
    expect(reports.history.days).toEqual(before.history.days);
    expect(reports.history.summary).toEqual(before.history.summary);
    expect(reports.history.getDay(futureDate)).toBeNull();
    expect(reports.history.getDay(priorDate)).toMatchObject({
      isFinalized: true,
      record: finalized,
      statistics: { completionPercentage: 100, plannedMinutes: 30, recordedActualMinutes: 24 },
    });
  });
});
