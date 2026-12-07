// @vitest-environment jsdom

import { act, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSchedule } from "@/hooks/useSchedule";
import { ScheduleProvider } from "@/providers/ScheduleProvider";
import type { DailyScheduleRecord } from "@/types/schedule";
import {
  createTestDailyScheduleRecord,
  createTestScheduleActivity,
  createTestScheduleAssignment,
  createTestScheduleTemplate,
  TEST_SCHEDULE_DATE,
  TEST_SCHEDULE_TIMEZONE,
} from "../testing/fixtures";
import { resolveDailySchedule } from "../utils/scheduleResolver";
import { useDailyRecordActions } from "./useDailyRecordActions";
import { useDailySchedule } from "./useDailySchedule";
import { useScheduleHistory } from "./useScheduleHistory";
import { useWeeklySchedule } from "./useWeeklySchedule";

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  getScheduleTemplates: vi.fn(),
  getScheduleAssignments: vi.fn(),
  getDailyRecord: vi.fn(),
  getDailyRecords: vi.fn(),
  updateDailyNotes: vi.fn(),
}));

vi.mock("@/lib/firebase/client", () => ({ db: {} }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: mocks.useAuth }));
vi.mock("@/hooks/useRegionalClock", () => ({
  useRegionalClock: () => ({ dateKey: TEST_SCHEDULE_DATE }),
}));
vi.mock("@/services/scheduleTemplateService", () => ({ getScheduleTemplates: mocks.getScheduleTemplates }));
vi.mock("@/services/scheduleAssignmentService", () => ({ getScheduleAssignments: mocks.getScheduleAssignments }));
vi.mock("@/services/scheduleOverrideService", () => ({
  getScheduleOverride: async () => null,
  getScheduleOverrides: async () => [],
}));
vi.mock("@/services/dailyRecordService", () => ({
  getDailyRecord: mocks.getDailyRecord,
  getDailyRecords: mocks.getDailyRecords,
  updateDailyNotes: mocks.updateDailyNotes,
}));

const date = TEST_SCHEDULE_DATE;
const timezone = TEST_SCHEDULE_TIMEZONE;
const range = { startDate: date, endDate: date };

function makeAccount(uid: string, title: string, notes: string, complete: boolean) {
  const template = createTestScheduleTemplate({
    userId: uid,
    name: title,
    activities: [createTestScheduleActivity({ title })],
  });
  const assignment = createTestScheduleAssignment({ userId: uid });
  const [activity] = resolveDailySchedule({
    dateKey: date, timezone, templates: [template], assignments: [assignment],
  }).activities;
  const completion = complete ? 100 : 0;
  const record = createTestDailyScheduleRecord({
    userId: uid,
    templateName: template.name,
    notes,
    activities: [{
      activity,
      progress: {
        occurrenceId: activity.occurrenceId,
        status: complete ? "completed" : "pending",
        completionPercentage: completion,
      },
    }],
  });
  return { uid, title, template, assignment, record, completion };
}

const accountA = makeAccount("schedule-account-a", "A private activity", "A private notes", true);
const accountB = makeAccount("schedule-account-b", "B private activity", "B private notes", false);
const accounts = new Map([accountA, accountB].map((account) => [account.uid, account]));
type Account = typeof accountA;

function getAccount(uid: string) {
  const account = accounts.get(uid);
  if (!account) throw new Error(`Unexpected test account: ${uid}`);
  return account;
}

function deferredRecord() {
  let resolve!: (record: DailyScheduleRecord) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<DailyScheduleRecord>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function useViews() {
  return {
    schedule: useSchedule(),
    daily: useDailySchedule(date),
    weekly: useWeeklySchedule(date),
    history: useScheduleHistory(range),
    actions: useDailyRecordActions(),
  };
}

let root: Root;
let view: ReturnType<typeof useViews>;
const commits: ReturnType<typeof useViews>[] = [];

function Harness() {
  const result = useViews();
  useLayoutEffect(() => {
    view = result;
    commits.push(result);
  }, [result]);
  return null;
}

async function renderAs(account: Account | null) {
  mocks.useAuth.mockReturnValue({
    user: account ? { uid: account.uid } : null,
    preferences: account ? { features: { schedule: true }, regional: { timezone } } : null,
    loading: false,
    initializing: false,
  });
  await act(async () => {
    root.render(<ScheduleProvider><Harness /></ScheduleProvider>);
  });
}

function expectCurrentAccount(account: Account) {
  const weeklyDay = view.weekly.schedule?.days.find((day) => day.dateKey === date);
  expect(view.schedule.state.userId).toBe(account.uid);
  expect(view.schedule.state.cache.templates.data).toEqual([account.template]);
  expect(view.schedule.state.cache.assignments.data).toEqual([account.assignment]);
  expect(view.daily.record).toEqual(account.record);
  expect(view.daily.schedule?.activities[0].title).toBe(account.title);
  expect(view.daily.statistics?.completionPercentage).toBe(account.completion);
  expect(weeklyDay?.record).toEqual(account.record);
  expect(view.weekly.summary?.completionPercentage).toBe(account.completion);
  expect(view.history.records).toEqual([account.record]);
  expect(view.history.summary?.completionPercentage).toBe(account.completion);
}

function expectNoPriorAccountPaints(since: number) {
  const later = commits.slice(since);
  expect(later.length).toBeGreaterThan(0);
  for (const rendered of later) {
    expect(rendered.schedule.state.userId).not.toBe(accountA.uid);
    expect(rendered.schedule.state.cache.templates.data).not.toContainEqual(accountA.template);
    expect(rendered.schedule.state.cache.assignments.data).not.toContainEqual(accountA.assignment);
    expect(rendered.daily.record?.userId).not.toBe(accountA.uid);
    expect(rendered.weekly.schedule?.days.some((day) => day.record?.userId === accountA.uid)).not.toBe(true);
    expect(rendered.history.records.some((record) => record.userId === accountA.uid)).toBe(false);
  }
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${date}T12:00:00.000Z`));
  commits.length = 0;
  root = createRoot(document.createElement("div"));
  mocks.getScheduleTemplates.mockImplementation(async (uid) => [getAccount(uid).template]);
  mocks.getScheduleAssignments.mockImplementation(async (uid) => [getAccount(uid).assignment]);
  mocks.getDailyRecord.mockImplementation(async (uid, selectedDate) => (
    selectedDate === date ? getAccount(uid).record : null
  ));
  mocks.getDailyRecords.mockImplementation(async (uid, start, end) => (
    start <= date && date <= end ? [getAccount(uid).record] : []
  ));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Schedule account isolation", () => {
  it.each(["daily", "range"] as const)(
    "drops a late %s read from the previous account while the new account loads",
    async (kind) => {
      await renderAs(accountA);
      expectCurrentAccount(accountA);

      const pendingA = deferredRecord();
      let oldRead!: Promise<unknown>;
      if (kind === "daily") {
        mocks.getDailyRecord.mockReturnValueOnce(pendingA.promise);
        await act(async () => {
          oldRead = view.schedule.loadDailyRecord(date, { force: true }).catch((error: unknown) => error);
        });
        expect(mocks.getDailyRecord).toHaveBeenLastCalledWith(accountA.uid, date);
      } else {
        mocks.getDailyRecords.mockReturnValueOnce(pendingA.promise.then((record) => [record]));
        await act(async () => {
          oldRead = view.schedule.loadDailyRecordRange(range, { force: true }).catch((error: unknown) => error);
        });
        expect(mocks.getDailyRecords).toHaveBeenLastCalledWith(accountA.uid, date, date);
      }

      const pendingB = deferredRecord();
      mocks.getDailyRecord.mockImplementation(async (uid, selectedDate) => {
        expect(uid).toBe(accountB.uid);
        return selectedDate === date ? pendingB.promise : null;
      });
      mocks.getDailyRecords.mockImplementation(async (uid, start, end) => {
        expect(uid).toBe(accountB.uid);
        return start <= date && date <= end ? [await pendingB.promise] : [];
      });
      const switchPoint = commits.length;
      await renderAs(accountB);

      expect(view.daily.record).toBeNull();
      expect(view.history.records).toEqual([]);
      await act(async () => {
        pendingA.resolve({ ...accountA.record, notes: "A late server response" });
        await expect(oldRead).resolves.toMatchObject({ code: "request-cancelled" });
      });
      expect(view.daily.record).toBeNull();
      expect(view.history.records).toEqual([]);

      await act(async () => pendingB.resolve(accountB.record));
      expectCurrentAccount(accountB);
      expectNoPriorAccountPaints(switchPoint);
    }
  );

  it.each(["succeeds", "fails"] as const)(
    "isolates the new session when an old notes write %s after sign-out",
    async (outcome) => {
      await renderAs(accountA);
      expectCurrentAccount(accountA);

      const pending = deferredRecord();
      const newNote = "A pending private edit";
      mocks.updateDailyNotes.mockReturnValueOnce(pending.promise);
      let oldWrite!: Promise<unknown>;
      await act(async () => {
        oldWrite = view.actions.updateNotes(date, newNote).catch((error: unknown) => error);
      });
      expect(mocks.updateDailyNotes).toHaveBeenCalledExactlyOnceWith(accountA.uid, date, newNote, undefined);
      expect(view.schedule.saving).toBe(true);

      const switchPoint = commits.length;
      await renderAs(null);
      expect(view.schedule.enabled).toBe(false);
      expect(view.daily.record).toBeNull();
      expect(view.history.records).toEqual([]);
      await renderAs(accountB);
      expectCurrentAccount(accountB);
      const currentRecordResource = view.schedule.state.cache.dailyRecords[date];

      await act(async () => {
        if (outcome === "succeeds") {
          pending.resolve({ ...accountA.record, notes: newNote });
          await expect(oldWrite).resolves.toMatchObject({ code: "session-changed" });
        } else {
          const error = Object.assign(new Error("Old write failed"), { code: "failed-precondition" });
          pending.reject(error);
          await expect(oldWrite).resolves.toBe(error);
        }
      });

      expectCurrentAccount(accountB);
      expect(view.schedule.state.cache.dailyRecords[date]).toBe(currentRecordResource);
      expect(view.schedule.state.cache.dailyRecords[date]?.invalidated).toBe(false);
      expect(view.schedule.state.mutations).toEqual({});
      expect(view.schedule.error).toBeNull();
      expect(view.schedule.saving).toBe(false);
      expectNoPriorAccountPaints(switchPoint);
    }
  );
});
