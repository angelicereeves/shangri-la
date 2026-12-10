import { Timestamp, type DocumentData } from "firebase/firestore";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createTestScheduleActivity,
  createTestScheduleAssignment,
  createTestScheduleTemplate,
  TEST_SCHEDULE_DATE,
  TEST_SCHEDULE_TIMEZONE,
  TEST_SCHEDULE_USER_ID,
} from "@/features/schedule/testing/fixtures";
import { resolveDailySchedule } from "@/features/schedule/utils/scheduleResolver";
import {
  completeActivity,
  finalizeDailyRecord,
  initializeDailyRecord,
  resetDailyActivity,
  updateActivityProgress,
  updateDailyNotes,
} from "./dailyRecordService";

const mocks = vi.hoisted(() => ({
  getDocFromServer: vi.fn(),
  runTransaction: vi.fn(),
  readScheduleRevisionInTransaction: vi.fn(),
  verifyDailyScheduleInitialization: vi.fn(),
}));

vi.mock("@/services/scheduleLibraryApproval", () => ({ approveScheduleLibraryWrite: vi.fn() }));

vi.mock("@/lib/firebase/client", () => ({ db: {} }));

vi.mock("firebase/firestore", async (importOriginal) => {
  const firestore = await importOriginal<typeof import("firebase/firestore")>();

  return {
    ...firestore,
    getDocFromServer: mocks.getDocFromServer,
    runTransaction: mocks.runTransaction,
    serverTimestamp: () => firestore.Timestamp.fromDate(new Date("2026-12-07T12:00:00.000Z")),
  };
});

vi.mock("@/lib/firebase/scheduleReferences", () => ({
  dailyRecordDocument: (uid: string, dateKey: string) => ({
    id: dateKey,
    path: `users/${uid}/dailyRecords/${dateKey}`,
  }),
}));

vi.mock("./scheduleSafeguardService", async (importOriginal) => {
  const safeguards = await importOriginal<typeof import("./scheduleSafeguardService")>();

  return {
    ...safeguards,
    verifyDailyScheduleInitialization: mocks.verifyDailyScheduleInitialization,
  };
});

vi.mock("./scheduleRevisionService", async (importOriginal) => {
  const revisions = await importOriginal<typeof import("./scheduleRevisionService")>();

  return {
    ...revisions,
    readScheduleRevisionInTransaction: mocks.readScheduleRevisionInTransaction,
  };
});

type RecordReference = { id: string; path: string };

const userId = TEST_SCHEDULE_USER_ID;
const dateKey = TEST_SCHEDULE_DATE;
const recordPath = `users/${userId}/dailyRecords/${dateKey}`;
const schedule = resolveDailySchedule({
  dateKey,
  timezone: TEST_SCHEDULE_TIMEZONE,
  templates: [
    createTestScheduleTemplate({
      activities: [
        createTestScheduleActivity({ id: "walk" }),
        createTestScheduleActivity({
          id: "focus",
          title: "Focus block",
          timing: { mode: "fixed", startTime: "09:00", endTime: "10:00" },
          sortOrder: 1,
        }),
      ],
    }),
  ],
  assignments: [createTestScheduleAssignment()],
});

const [walk, focus] = schedule.activities;
const revision = { exists: true, revision: 3 };
const documents = new Map<string, DocumentData>();
const writeRecord = vi.fn((reference: RecordReference, data: DocumentData) => {
  documents.set(reference.path, data);
});

function readRecord(reference: RecordReference) {
  const data = documents.get(reference.path);
  return {
    id: reference.id,
    exists: () => data !== undefined,
    data: () => data,
  };
}

beforeEach(() => {
  documents.clear();
  mocks.getDocFromServer.mockImplementation(async (reference: RecordReference) => (
    readRecord(reference)
  ));
  mocks.runTransaction.mockImplementation(async (_db, run) => {
    const writes: [RecordReference, DocumentData][] = [];
    const result = await run({
      get: async (reference: RecordReference) => readRecord(reference),
      set: (reference: RecordReference, data: DocumentData) => {
        writes.push([reference, data]);
      },
    });
    for (const [reference, data] of writes) {
      writeRecord(reference, data);
    }
    return result;
  });
  mocks.verifyDailyScheduleInitialization.mockResolvedValue({ schedule, revision });
  mocks.readScheduleRevisionInTransaction.mockResolvedValue({ current: revision });
});

describe("daily schedule records", () => {
  it("creates one date-keyed record and returns it on repeated initialization", async () => {
    const first = await initializeDailyRecord(userId, schedule);
    const repeated = await initializeDailyRecord(userId, {
      ...schedule,
      activities: [walk],
    });

    expect(writeRecord).toHaveBeenCalledTimes(1);
    expect([...documents.keys()]).toEqual([recordPath]);
    expect(mocks.verifyDailyScheduleInitialization).toHaveBeenCalledTimes(1);
    expect(first.id).toBe(dateKey);
    expect(first.activities.map(({ activity }) => activity.occurrenceId)).toEqual([
      walk.occurrenceId,
      focus.occurrenceId,
    ]);
    expect(repeated).toEqual(first);
  });

  it("updates one activity without changing previously saved progress on another", async () => {
    await initializeDailyRecord(userId, schedule);
    const prior = await updateActivityProgress(userId, dateKey, walk.occurrenceId, {
      status: "completed",
      actualDurationMinutes: 25,
      notes: "Walked outside",
    });
    const updated = await updateActivityProgress(userId, dateKey, focus.occurrenceId, {
      status: "in-progress",
    });

    expect(updated.activities[0]).toEqual(prior.activities[0]);
    expect(updated.activities[0].progress).toMatchObject({
      status: "completed",
      completionPercentage: 100,
      actualDurationMinutes: 25,
      notes: "Walked outside",
    });
    expect(updated.activities[1]).toMatchObject({
      activity: focus,
      progress: { occurrenceId: focus.occurrenceId, status: "in-progress" },
    });
    expect(await initializeDailyRecord(userId, schedule)).toEqual(updated);
    expect(writeRecord).toHaveBeenCalledTimes(3);
    expect([...documents.keys()]).toEqual([recordPath]);
  });

  it("rejects progress changes, resets, and notes edits after finalization without writing", async () => {
    await initializeDailyRecord(userId, schedule);
    await completeActivity(userId, dateKey, walk.occurrenceId);
    await updateDailyNotes(userId, dateKey, "Keep this daily note");
    const finalized = await finalizeDailyRecord(userId, dateKey);
    const savedDocument = documents.get(recordPath);

    expect(finalized.finalizedAt).toBe("2026-12-07T12:00:00.000Z");
    expect(savedDocument?.finalizedAt).toBeInstanceOf(Timestamp);
    expect(finalized.notes).toBe("Keep this daily note");
    expect(finalized.activities[0].progress.status).toBe("completed");
    writeRecord.mockClear();

    const message = "This day has been finalized and cannot be modified.";
    await expect(completeActivity(userId, dateKey, focus.occurrenceId)).rejects.toThrow(message);
    await expect(resetDailyActivity(userId, dateKey, walk.occurrenceId)).rejects.toThrow(message);
    await expect(updateDailyNotes(userId, dateKey, "Replacement note")).rejects.toThrow(message);

    expect(writeRecord).not.toHaveBeenCalled();
    expect(documents.get(recordPath)).toEqual(savedDocument);
    expect(await initializeDailyRecord(userId, schedule)).toEqual(finalized);
  });
});
