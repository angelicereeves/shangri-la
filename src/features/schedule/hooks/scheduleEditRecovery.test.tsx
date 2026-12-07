// @vitest-environment jsdom

import { act, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useSchedule } from "@/hooks/useSchedule";
import { ScheduleProvider } from "@/providers/ScheduleProvider";
import { buildScheduleEditPreview } from "@/services/scheduleEditPreviewService";
import type { DateSpecificScheduleEditResult, ScheduleEditingContext } from "@/types/scheduleEditing";
import type { DailyScheduleRecord, ScheduleOverride } from "@/types/schedule";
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
import { useAssignmentActions } from "./useAssignmentActions";
import { useDailySchedule } from "./useDailySchedule";
import { useScheduleHistory } from "./useScheduleHistory";
import { useWeeklySchedule } from "./useWeeklySchedule";
import { ScheduleEditConflictError } from "../utils/scheduleEditConflicts";
import { resolveDailySchedule } from "../utils/scheduleResolver";
import { reconcileDailySchedule } from "../utils/scheduleReconciliation";

const mocks = vi.hoisted(() => ({
  getScheduleTemplates: vi.fn(),
  getScheduleAssignments: vi.fn(),
  saveScheduleAssignmentEdit: vi.fn(),
  getScheduleOverride: vi.fn(),
  getScheduleOverrides: vi.fn(),
  getDailyRecord: vi.fn(),
  getDailyRecords: vi.fn(),
  getDateSpecificScheduleEditPreview: vi.fn(),
  applyDateSpecificScheduleEdit: vi.fn(),
}));

vi.mock("@/lib/firebase/client", () => ({ db: {} }));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { uid: TEST_SCHEDULE_USER_ID },
    preferences: { features: { schedule: true }, regional: { timezone: TEST_SCHEDULE_TIMEZONE } },
  }),
}));
vi.mock("@/hooks/useRegionalClock", () => ({ useRegionalClock: () => ({ dateKey: TEST_SCHEDULE_DATE }) }));
vi.mock("@/services/scheduleTemplateService", () => ({ getScheduleTemplates: mocks.getScheduleTemplates }));
vi.mock("@/services/scheduleAssignmentService", () => ({ getScheduleAssignments: mocks.getScheduleAssignments }));
vi.mock("@/services/scheduleAssignmentEditingService", () => ({
  saveScheduleAssignmentEdit: mocks.saveScheduleAssignmentEdit,
}));
vi.mock("@/services/scheduleOverrideService", () => ({
  getScheduleOverride: mocks.getScheduleOverride,
  getScheduleOverrides: mocks.getScheduleOverrides,
}));
vi.mock("@/services/dailyRecordService", () => ({
  getDailyRecord: mocks.getDailyRecord,
  getDailyRecords: mocks.getDailyRecords,
}));
vi.mock("@/services/scheduleEditPreviewService", async (importOriginal) => {
  const previews = await importOriginal<typeof import("@/services/scheduleEditPreviewService")>();
  return { ...previews, getDateSpecificScheduleEditPreview: mocks.getDateSpecificScheduleEditPreview };
});
vi.mock("@/services/scheduleEditingService", () => ({
  applyDateSpecificScheduleEdit: mocks.applyDateSpecificScheduleEdit,
}));

const today = TEST_SCHEDULE_DATE;
const otherDate = "2026-12-08";
const timezone = TEST_SCHEDULE_TIMEZONE;
const uid = TEST_SCHEDULE_USER_ID;
const now = new Date("2026-12-07T12:00:00.000Z");
const original = createTestDailyScheduleRecord({ notes: "Saved day note" });
const unrelated = createTestDailyScheduleRecord({ dateKey: otherDate, notes: "Unrelated date" });
const [activity] = original.activities;
const template = createTestScheduleTemplate();
const assignment = createTestScheduleAssignment();
const scheduleInput = { dateKey: today, timezone, templates: [template], assignments: [assignment] };
const revision = { exists: true, revision: 4 };

function changeTitle(title: string) {
  return {
    dateKey: today,
    timezone,
    scope: "this-day",
    operation: {
      type: "update-activity",
      occurrenceId: activity.activity.occurrenceId,
      changes: { title },
    },
  } as const;
}

const request = changeTitle("Edited in this tab");

function makeChange(title: string) {
  const override = createTestScheduleOverride({
    addedActivities: [],
    activityOverrides: [{ activityId: activity.activity.id, action: "update", changes: { title } }],
  });
  const schedule = resolveDailySchedule({ ...scheduleInput, override });
  const { record } = reconcileDailySchedule({
    record: original,
    schedule,
    options: { scope: "this-day", now: now.toISOString() },
  });
  return { record, override, schedule };
}

let useScheduleEditing: typeof import("@/hooks/useScheduleEditing")["useScheduleEditing"];
let root: Root;
let serverRecord: DailyScheduleRecord;
let serverOverride: ScheduleOverride | null;

function useView() {
  return {
    schedule: useSchedule(),
    editing: useScheduleEditing(),
    assignments: useAssignmentActions(),
    daily: useDailySchedule(today),
    weekly: useWeeklySchedule(today),
    history: useScheduleHistory({ startDate: today, endDate: today }),
  };
}

let view: ReturnType<typeof useView>;

function Harness() {
  const result = useView();
  useLayoutEffect(() => {
    view = result;
  }, [result]);
  return null;
}

async function openSchedule() {
  await act(async () => {
    root.render(<ScheduleProvider><Harness /></ScheduleProvider>);
  });
  expect(view.schedule.ready).toBe(true);
  expect(view.editing.applyEnabled).toBe(true);
  expectDisplayedTitle(activity.activity.title);
}

function expectDisplayedTitle(title: string) {
  const weeklyDay = view.weekly.schedule?.days.find((day) => day.dateKey === today);
  expect(view.daily.schedule?.activities[0].title).toBe(title);
  expect(weeklyDay?.schedule.activities[0].title).toBe(title);
  expect(view.history.getDay(today)?.record.activities[0].activity.title).toBe(title);
}

async function openPreview() {
  await act(async () => {
    await view.editing.createPreview(request);
  });
  const preview = view.editing.preview;
  if (!preview || preview.scope !== "this-day") throw new Error("One-day preview was not created");
  return preview;
}

function mockSuccessfulWrite(change: ReturnType<typeof makeChange>) {
  mocks.applyDateSpecificScheduleEdit.mockImplementationOnce(async (_uid, { preview }) => {
    serverRecord = change.record;
    serverOverride = change.override;
    return {
      ...change,
      previewId: preview.previewId,
      dateKey: today,
      revision: { ...revision, revision: revision.revision + 1 },
      changed: true,
    } satisfies DateSpecificScheduleEditResult;
  });
}

beforeAll(async () => {
  // Load the real editor with the same opt-in flag as the local dev app.
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("NEXT_PUBLIC_ENABLE_SCHEDULE_WRITES", "true");
  try {
    ({ useScheduleEditing } = await import("@/hooks/useScheduleEditing"));
  } finally {
    vi.unstubAllEnvs();
  }
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  root = createRoot(document.createElement("div"));
  serverRecord = original;
  serverOverride = null;
  mocks.getScheduleTemplates.mockResolvedValue([template]);
  mocks.getScheduleAssignments.mockResolvedValue([assignment]);
  mocks.getScheduleOverride.mockImplementation(async (_uid, date) => date === today ? serverOverride : null);
  mocks.getScheduleOverrides.mockImplementation(async (_uid, start, end) =>
    serverOverride && start <= today && today <= end ? [serverOverride] : []
  );
  mocks.getDailyRecord.mockImplementation(async (_uid, date) => {
    if (date === today) return serverRecord;
    return date === otherDate ? unrelated : null;
  });
  mocks.getDailyRecords.mockImplementation(async (_uid, start, end) =>
    [serverRecord, unrelated].filter((record) => start <= record.dateKey && record.dateKey <= end)
  );

  const { updatedAt } = original;
  const ms = new Date(updatedAt).getTime();
  const context: ScheduleEditingContext = {
    ...scheduleInput,
    userId: uid,
    record: original,
    override: null,
    revision,
    recordVersion: {
      exists: true,
      updatedAt,
      updatedAtSeconds: Math.floor(ms / 1000),
      updatedAtNanoseconds: (ms % 1000) * 1_000_000,
      reconciliationRevision: 0,
    },
    currentSchedule: resolveDailySchedule({ ...scheduleInput, record: original }),
    retrievedAt: now.toISOString(),
  };
  mocks.getDateSpecificScheduleEditPreview.mockImplementation(async (_uid, input) =>
    buildScheduleEditPreview(context, input, now)
  );
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Schedule edit cache recovery", () => {
  it("refreshes the edited date and ignores an older read that finishes afterward", async () => {
    await openSchedule();
    const preview = await openPreview();
    const otherDateCache = view.schedule.state.cache.dailyRecords[otherDate];
    expect(otherDateCache?.data).toEqual(unrelated);

    let finishOldRead!: (record: DailyScheduleRecord) => void;
    mocks.getDailyRecord.mockReturnValueOnce(new Promise<DailyScheduleRecord>((resolve) => {
      finishOldRead = resolve;
    }));
    let oldRead!: Promise<unknown>;
    await act(async () => {
      oldRead = view.schedule.loadDailyRecord(today, { force: true }).catch((error: unknown) => error);
    });
    expect(mocks.getDailyRecord).toHaveBeenLastCalledWith(uid, today);
    mocks.getDailyRecord.mockClear();
    mocks.getScheduleOverride.mockClear();
    const changed = makeChange(request.operation.changes.title);
    mockSuccessfulWrite(changed);

    await act(async () => {
      await expect(view.editing.applyPreview(preview)).resolves.toMatchObject({
        scope: "this-day",
        result: { changed: true },
      });
    });

    expect(mocks.getDailyRecord).toHaveBeenCalledExactlyOnceWith(uid, today);
    expect(mocks.getScheduleOverride).toHaveBeenCalledExactlyOnceWith(uid, today);
    expect(view.schedule.state.cache.dailyRecords[otherDate]).toBe(otherDateCache);
    expect(view.schedule.state.cache.overrides[today]?.data).toEqual(changed.override);
    expectDisplayedTitle(request.operation.changes.title);

    await act(async () => {
      finishOldRead(original);
      await expect(oldRead).resolves.toMatchObject({ code: "request-cancelled" });
    });
    expectDisplayedTitle(request.operation.changes.title);
    expect(view.editing.preview).toBeNull();
    expect(view.editing.synchronizationWarning).toBeNull();
  });

  it("updates future projections after a recurring split while keeping existing records", async () => {
    const replacement = createTestScheduleTemplate({
      id: "replacement-template",
      activities: [createTestScheduleActivity({ id: "future-walk", title: "Future routine activity" })],
    });
    mocks.getScheduleTemplates.mockResolvedValue([template, replacement]);
    await openSchedule();
    const date = "2026-12-09";
    const day = (dateKey: string) => view.weekly.schedule?.days.find((item) => item.dateKey === dateKey);
    expect(day(date)?.schedule.activities[0].title).toBe(activity.activity.title);
    const savedNextDay = day(otherDate)?.record;

    const previousAssignment = createTestScheduleAssignment({
      ...assignment,
      recurrence: { ...assignment.recurrence, endDate: today },
    });
    const futureAssignment = createTestScheduleAssignment({
      id: "replacement-assignment",
      templateId: replacement.id,
      recurrence: { type: "daily", startDate: otherDate },
    });
    mocks.saveScheduleAssignmentEdit.mockResolvedValueOnce({
      mode: "split",
      previousAssignment,
      futureAssignment,
    });

    await act(async () => {
      await view.assignments.saveAssignmentEdit({
        originalAssignment: assignment,
        effectiveDate: otherDate,
        referenceDate: today,
        input: {
          templateId: futureAssignment.templateId,
          recurrence: futureAssignment.recurrence,
          priority: futureAssignment.priority,
          enabled: true,
        },
      });
    });

    expect(day(date)?.schedule.templateId).toBe(replacement.id);
    expect(day(date)?.schedule.activities[0].title).toBe("Future routine activity");
    expect(day(otherDate)?.record).toEqual(savedNextDay);
    expectDisplayedTitle(activity.activity.title);
  });

  it("clears a rejected preview and automatically shows the latest server version", async () => {
    await openSchedule();
    const preview = await openPreview();

    const remote = makeChange("Saved in another tab");
    serverRecord = remote.record;
    serverOverride = remote.override;
    const conflict = new ScheduleEditConflictError({
      code: "schedule-revision-changed",
      message: "The schedule changed. Generate a new preview.",
      requiresNewPreview: true,
    });
    mocks.applyDateSpecificScheduleEdit.mockRejectedValueOnce(conflict);

    await act(async () => {
      await expect(view.editing.applyPreview(preview)).rejects.toBe(conflict);
    });
    expect(view.editing.preview).toBeNull();
    expect(view.editing.error?.code).toBe("schedule-revision-changed");
    expectDisplayedTitle("Saved in another tab");
    expect(view.schedule.state.cache.dailyRecords[today]?.invalidated).toBe(false);
    expect(view.schedule.state.cache.overrides[today]?.data).toEqual(remote.override);
    expect(mocks.applyDateSpecificScheduleEdit).toHaveBeenCalledTimes(1);
  });

  it("keeps the conflict error and warns if automatic recovery is unavailable", async () => {
    await openSchedule();
    const preview = await openPreview();
    const remote = makeChange("Saved before the connection failed");
    serverRecord = remote.record;
    serverOverride = remote.override;
    const conflict = new ScheduleEditConflictError({
      code: "schedule-revision-changed",
      message: "The schedule changed. Generate a new preview.",
      requiresNewPreview: true,
    });
    mocks.applyDateSpecificScheduleEdit.mockRejectedValueOnce(conflict);
    mocks.getDailyRecord.mockRejectedValueOnce(Object.assign(new Error("Read denied"), { code: "permission-denied" }));

    await act(async () => {
      await expect(view.editing.applyPreview(preview)).rejects.toBe(conflict);
    });

    expect(view.editing.preview).toBeNull();
    expect(view.editing.error?.code).toBe("schedule-revision-changed");
    expect(view.editing.synchronizationWarning?.message).toContain("could not be refreshed");
    expect(view.daily.schedule?.activities[0].title).not.toBe(request.operation.changes.title);

    await act(async () => {
      await view.schedule.refresh();
    });
    expectDisplayedTitle("Saved before the connection failed");
    expect(mocks.applyDateSpecificScheduleEdit).toHaveBeenCalledTimes(1);
  });

  it("reports a refresh failure as a warning and does not replay a committed write", async () => {
    await openSchedule();
    const preview = await openPreview();
    mockSuccessfulWrite(makeChange(request.operation.changes.title));
    mocks.getDailyRecord.mockRejectedValueOnce(Object.assign(new Error("Read denied"), { code: "permission-denied" }));

    await act(async () => {
      await expect(view.editing.applyPreview(preview)).resolves.toMatchObject({ result: { changed: true } });
    });

    expect(view.editing.error).toBeNull();
    expect(view.editing.preview).toBeNull();
    expect(view.editing.synchronizationWarning?.message).toBe(
      "Your schedule was saved, but the updated data could not be refreshed."
    );
    expect(mocks.applyDateSpecificScheduleEdit).toHaveBeenCalledTimes(1);

    await act(async () => {
      await view.schedule.refresh();
    });
    expectDisplayedTitle(request.operation.changes.title);
    expect(mocks.applyDateSpecificScheduleEdit).toHaveBeenCalledTimes(1);
  });
});
