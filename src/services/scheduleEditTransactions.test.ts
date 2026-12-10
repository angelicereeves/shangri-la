import { Timestamp, type DocumentData, type DocumentReference } from "firebase/firestore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createTestDailyScheduleRecord,
  createTestScheduleAssignment,
  createTestScheduleTemplate,
  TEST_SCHEDULE_DATE,
  TEST_SCHEDULE_TIMEZONE,
  TEST_SCHEDULE_USER_ID,
} from "@/features/schedule/testing/fixtures";
import { resolveDailySchedule } from "@/features/schedule/utils/scheduleResolver";
import { scheduleRevisionDocument } from "@/lib/firebase/scheduleRevisionReference";
import {
  dailyRecordDocument,
  scheduleAssignmentDocument,
  scheduleOverrideDocument,
  scheduleTemplateDocument,
} from "@/lib/firebase/scheduleReferences";
import type {
  DateSpecificScheduleEditRequest,
  ScheduleEditingContext,
} from "@/types/scheduleEditing";
import type { RecurringScheduleEditRequest } from "@/types/recurringScheduleEditing";
import {
  applyRecurringScheduleEdit,
  getRecurringScheduleEditPreview,
} from "./recurringScheduleEditingService";
import { getDateSpecificScheduleEditPreview } from "./scheduleEditPreviewService";
import { applyDateSpecificScheduleEdit } from "./scheduleEditingService";

const mocks = vi.hoisted(() => ({
  getScheduleEditingContext: vi.fn(),
  runTransaction: vi.fn(),
}));

vi.mock("@/services/scheduleLibraryApproval", () => ({ approveScheduleLibraryWrite: vi.fn() }));

vi.mock("@/lib/firebase/client", async () => {
  const { initializeApp } = await import("firebase/app");
  const { getFirestore } = await import("firebase/firestore");
  const app = initializeApp({ projectId: "demo-schedule-edit-tests" }, "schedule-edit-tests");

  return { db: getFirestore(app) };
});

vi.mock("firebase/firestore", async (importOriginal) => {
  const firestore = await importOriginal<typeof import("firebase/firestore")>();

  return {
    ...firestore,
    runTransaction: mocks.runTransaction,
    serverTimestamp: () => firestore.Timestamp.now(),
  };
});

vi.mock("./scheduleEditingContextService", async (importOriginal) => {
  const context = await importOriginal<typeof import("./scheduleEditingContextService")>();

  return { ...context, getScheduleEditingContext: mocks.getScheduleEditingContext };
});

const uid = TEST_SCHEDULE_USER_ID;
const dateKey = TEST_SCHEDULE_DATE;
const timezone = TEST_SCHEDULE_TIMEZONE;
const priorDate = "2026-12-06";
const nextDate = "2026-12-08";
const now = new Date("2026-12-07T12:00:00.000Z");
const template = createTestScheduleTemplate();
const assignment = createTestScheduleAssignment();
const record = createTestDailyScheduleRecord({ notes: "Keep the saved note" });
const [activity] = record.activities;
const recorded = {
  ...record,
  activities: [{
    ...activity,
    progress: {
      ...activity.progress,
      status: "completed" as const,
      completionPercentage: 100,
      actualDurationMinutes: 27,
      notes: "Keep the activity note",
    },
  }],
};
const earlierRecord = createTestDailyScheduleRecord({
  dateKey: priorDate,
  finalizedAt: "2026-12-06T18:00:00.000Z",
  notes: "Keep finalized history",
});

const recordPath = dailyRecordDocument(uid, dateKey).path;
const earlierPath = dailyRecordDocument(uid, priorDate).path;
const templatePath = scheduleTemplateDocument(uid, template.id).path;
const assignmentPath = scheduleAssignmentDocument(uid, assignment.id).path;
const revisionPath = scheduleRevisionDocument(uid).path;
const overridePath = scheduleOverrideDocument(uid, dateKey).path;

const operation = {
  type: "update-activity",
  occurrenceId: activity.activity.occurrenceId,
  changes: { title: "Revised morning walk" },
} as const;
const oneDay: DateSpecificScheduleEditRequest = {
  dateKey, timezone, operation, scope: "this-day",
};
const recurring: RecurringScheduleEditRequest = {
  dateKey, timezone, operation, scope: "this-and-future",
};

const documents = new Map<string, DocumentData>();
const stageWrite = vi.fn();
const beforeTransaction = vi.fn();
let editingContext: ScheduleEditingContext;

function snapshot(ref: DocumentReference) {
  const data = documents.get(ref.path);

  return { ref, id: ref.id, exists: () => data !== undefined, data: () => data };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);

  const updatedAt = Timestamp.fromDate(new Date(recorded.updatedAt));
  documents.clear();
  documents.set(recordPath, { ...recorded, updatedAt });
  documents.set(earlierPath, earlierRecord);
  documents.set(templatePath, template);
  documents.set(assignmentPath, assignment);
  documents.set(revisionPath, {
    userId: uid,
    revision: 5,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
  });

  editingContext = {
    userId: uid,
    dateKey,
    timezone,
    templates: [template],
    assignments: [assignment],
    override: null,
    record: recorded,
    revision: { exists: true, revision: 5 },
    recordVersion: {
      exists: true,
      updatedAt: recorded.updatedAt,
      updatedAtSeconds: updatedAt.seconds,
      updatedAtNanoseconds: updatedAt.nanoseconds,
      reconciliationRevision: 0,
    },
    currentSchedule: resolveDailySchedule({
      dateKey,
      timezone,
      templates: [template],
      assignments: [assignment],
      record: recorded,
    }),
    retrievedAt: now.toISOString(),
  };
  mocks.getScheduleEditingContext.mockResolvedValue(editingContext);
  mocks.runTransaction.mockImplementation(async (_db, run) => {
    beforeTransaction();
    const writes = new Map<string, DocumentData | null>();
    const stage = (ref: DocumentReference, data: DocumentData | null) => {
      stageWrite(ref.path);
      writes.set(ref.path, data);
    };
    const result = await run({
      get: async (ref: DocumentReference) => {
        if (writes.size > 0) throw new Error("Transaction read after a write");
        return snapshot(ref);
      },
      set: stage,
      update: (ref: DocumentReference, data: DocumentData) => {
        stage(ref, { ...documents.get(ref.path), ...data });
      },
      delete: (ref: DocumentReference) => stage(ref, null),
    });

    for (const [path, data] of writes) {
      if (data === null) documents.delete(path);
      else documents.set(path, data);
    }
    return result;
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("date-specific edit transactions", () => {
  it("rejects a preview if saved progress changes after preflight, before queuing writes", async () => {
    const preview = await getDateSpecificScheduleEditPreview(uid, oneDay);
    const laterRecord = {
      ...documents.get(recordPath),
      notes: "Saved in another tab",
      updatedAt: Timestamp.fromDate(now),
    };
    beforeTransaction.mockImplementationOnce(() => {
      documents.set(recordPath, laterRecord);
    });
    const expected = new Map(documents).set(recordPath, laterRecord);

    await expect(applyDateSpecificScheduleEdit(uid, { preview, confirmedRemovalIds: [] }))
      .rejects.toMatchObject({ code: "daily-record-changed", requiresNewPreview: true });

    expect(mocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(stageWrite).not.toHaveBeenCalled();
    expect(documents).toEqual(expected);
  });

  it("reclassifies a denied commit when a fresh read confirms a competing edit", async () => {
    const preview = await getDateSpecificScheduleEditPreview(uid, oneDay);
    const denied = Object.assign(new Error("Commit denied"), { code: "permission-denied" });
    mocks.runTransaction.mockImplementationOnce(async () => {
      mocks.getScheduleEditingContext.mockResolvedValueOnce({
        ...editingContext,
        revision: { exists: true, revision: 6 },
      });
      throw denied;
    });

    await expect(applyDateSpecificScheduleEdit(uid, { preview, confirmedRemovalIds: [] }))
      .rejects.toMatchObject({ code: "schedule-revision-changed", requiresNewPreview: true });
    expect(mocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(stageWrite).not.toHaveBeenCalled();
  });

  it("keeps a genuine permission error when the preview still matches", async () => {
    const preview = await getDateSpecificScheduleEditPreview(uid, oneDay);
    const denied = Object.assign(new Error("Commit denied"), { code: "permission-denied" });
    mocks.runTransaction.mockRejectedValueOnce(denied);

    await expect(applyDateSpecificScheduleEdit(uid, { preview, confirmedRemovalIds: [] }))
      .rejects.toBe(denied);
    expect(mocks.getScheduleEditingContext).toHaveBeenCalledTimes(3);
    expect(mocks.runTransaction).toHaveBeenCalledTimes(1);
  });

  it("applies an override and reconciles only the selected day while keeping its progress", async () => {
    const preview = await getDateSpecificScheduleEditPreview(uid, oneDay);
    expect(stageWrite).not.toHaveBeenCalled();

    const result = await applyDateSpecificScheduleEdit(uid, { preview, confirmedRemovalIds: [] });

    expect(result.changed).toBe(true);
    expect(result.schedule.activities[0].title).toBe(operation.changes.title);
    expect(documents.get(recordPath)?.notes).toBe(recorded.notes);
    expect(documents.get(recordPath)?.activities[0].progress).toEqual(recorded.activities[0].progress);
    expect(documents.get(earlierPath)).toEqual(earlierRecord);
    expect(stageWrite.mock.calls).toEqual([[overridePath], [recordPath], [revisionPath]]);
    expect(documents.get(revisionPath)?.revision).toBe(6);
    expect(resolveDailySchedule({
      dateKey: nextDate,
      timezone,
      templates: [template],
      assignments: [assignment],
    }).activities[0].title).toBe(activity.activity.title);
  });
});

describe("this-and-future edit transactions", () => {
  it("rejects a preview if the structural revision changes after preflight, without partial writes", async () => {
    const preview = await getRecurringScheduleEditPreview(uid, recurring);
    const advancedRevision = { ...documents.get(revisionPath), revision: 6 };
    beforeTransaction.mockImplementationOnce(() => {
      documents.set(revisionPath, advancedRevision);
    });
    const expected = new Map(documents).set(revisionPath, advancedRevision);

    await expect(applyRecurringScheduleEdit(uid, { preview, confirmedRemovalIds: [] }))
      .rejects.toMatchObject({ code: "schedule-revision-changed", requiresNewPreview: true });

    expect(mocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(stageWrite).not.toHaveBeenCalled();
    expect(documents).toEqual(expected);
  });

  it("rechecks a denied recurring commit and reports the verified structural conflict", async () => {
    const preview = await getRecurringScheduleEditPreview(uid, recurring);
    const denied = Object.assign(new Error("Commit denied"), { code: "firestore/permission-denied" });
    mocks.runTransaction.mockImplementationOnce(async () => {
      mocks.getScheduleEditingContext.mockResolvedValueOnce({
        ...editingContext,
        revision: { exists: true, revision: 6 },
      });
      throw denied;
    });

    await expect(applyRecurringScheduleEdit(uid, { preview, confirmedRemovalIds: [] }))
      .rejects.toMatchObject({ code: "schedule-revision-changed", requiresNewPreview: true });
    expect(mocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(stageWrite).not.toHaveBeenCalled();
  });

  it("splits the assignment at the edit date and preserves earlier schedules and finalized history", async () => {
    const preview = await getRecurringScheduleEditPreview(uid, recurring);
    expect(stageWrite).not.toHaveBeenCalled();

    const result = await applyRecurringScheduleEdit(uid, { preview, confirmedRemovalIds: [] });

    expect(result.changed).toBe(true);
    expect(result.previousAssignment.recurrence.endDate).toBe(priorDate);
    expect(result.futureAssignment.recurrence.startDate).toBe(dateKey);
    expect(documents.get(assignmentPath)?.recurrence.endDate).toBe(priorDate);
    expect(documents.get(templatePath)).toEqual(template);
    expect(documents.get(earlierPath)).toEqual(earlierRecord);
    expect(documents.get(recordPath)?.notes).toBe(recorded.notes);
    const revisedOccurrence = result.schedule.activities[0];
    expect(documents.get(recordPath)?.activities[0].progress).toEqual({
      ...recorded.activities[0].progress,
      occurrenceId: revisedOccurrence.occurrenceId,
    });
    expect(revisedOccurrence.title).toBe(operation.changes.title);
    expect(revisedOccurrence.occurrenceId).not.toBe(activity.activity.occurrenceId);
    expect(stageWrite.mock.calls).toEqual([
      [scheduleTemplateDocument(uid, result.revisedTemplate.id).path],
      [assignmentPath],
      [scheduleAssignmentDocument(uid, result.futureAssignment.id).path],
      [recordPath],
      [revisionPath],
    ]);
    expect(documents.get(revisionPath)?.revision).toBe(6);

    const split = {
      timezone,
      templates: [template, result.revisedTemplate],
      assignments: [result.previousAssignment, result.futureAssignment],
    };
    const earlier = resolveDailySchedule({ ...split, dateKey: priorDate });
    const future = resolveDailySchedule({ ...split, dateKey: nextDate });
    expect(earlier.assignmentId).toBe(assignment.id);
    expect(earlier.activities[0].title).toBe(activity.activity.title);
    expect(future.assignmentId).toBe(result.futureAssignment.id);
    expect(future.activities[0].title).toBe(operation.changes.title);
  });
});
