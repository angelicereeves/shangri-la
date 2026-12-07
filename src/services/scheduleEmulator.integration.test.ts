import { randomUUID } from "node:crypto";
import { deleteApp } from "firebase/app";
import { createUserWithEmailAndPassword, deleteUser, type User } from "firebase/auth";
import { getDocFromServer, getDocsFromServer, limit, query, terminate } from "firebase/firestore";
import { deleteApp as deleteAdminApp, initializeApp as initializeAdminApp } from "firebase-admin/app";
import { getFirestore as getAdminFirestore } from "firebase-admin/firestore";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecurringScheduleEditRequest } from "@/types/recurringScheduleEditing";
import type { DateSpecificScheduleEditRequest } from "@/types/scheduleEditing";
import { createTestScheduleActivity } from "@/features/schedule/testing/fixtures";
import { addCalendarDays } from "@/features/schedule/utils/recurrence";
import { getDateKey } from "@/lib/utils/datetime";
import { app, auth, db } from "@/lib/firebase/client";
import {
  dailyRecordDocument,
  dailyRecordsCollection,
  scheduleAssignmentsCollection,
  scheduleTemplatesCollection,
} from "@/lib/firebase/scheduleReferences";
import {
  finalizeDailyRecord,
  getDailyRecord,
  initializeDailyRecord,
  updateActivityProgress,
  updateDailyNotes,
} from "./dailyRecordService";
import {
  applyRecurringScheduleEdit,
  getRecurringScheduleEditPreview,
} from "./recurringScheduleEditingService";
import { createScheduleAssignment } from "./scheduleAssignmentService";
import { getDateSpecificScheduleEditPreview } from "./scheduleEditPreviewService";
import { applyDateSpecificScheduleEdit } from "./scheduleEditingService";
import { getScheduleEditingContext } from "./scheduleEditingContextService";
import { getScheduleOverride } from "./scheduleOverrideService";
import { getScheduleRevisionSnapshot } from "./scheduleRevisionService";
import { createScheduleTemplate } from "./scheduleTemplateService";

const emulator = vi.hoisted(() => ({
  enabled: process.env.SCHEDULE_EMULATOR_TESTS === "1",
  projectId: "demo-shangri-la",
  host: "127.0.0.1",
  authPort: Number(process.env.SCHEDULE_TEST_AUTH_PORT ?? 9099),
  firestorePort: Number(process.env.SCHEDULE_TEST_FIRESTORE_PORT ?? 8085),
}));

vi.mock("@/lib/firebase/client", async () => {
  if (!emulator.enabled) return { app: null, auth: null, db: null };

  const { initializeApp } = await import("firebase/app");
  const { connectAuthEmulator, getAuth } = await import("firebase/auth");
  const { connectFirestoreEmulator, getFirestore } = await import("firebase/firestore");
  const testApp = initializeApp(
    { projectId: emulator.projectId, apiKey: "demo-api-key" },
    "schedule-service-integration"
  );
  const testAuth = getAuth(testApp);
  connectAuthEmulator(testAuth, `http://${emulator.host}:${emulator.authPort}`, { disableWarnings: true });
  const testDb = getFirestore(testApp);
  connectFirestoreEmulator(testDb, emulator.host, emulator.firestorePort);

  return { app: testApp, auth: testAuth, db: testDb };
});

const timezone = "UTC";
const activity = createTestScheduleActivity({ id: "morning-walk" });
const scheduleCollections = [
  "scheduleMetadata", "scheduleTemplates", "scheduleAssignments", "scheduleOverrides", "dailyRecords",
];

describe.skipIf(!emulator.enabled)("Schedule services against the Firebase emulator", () => {
  let adminApp: ReturnType<typeof initializeAdminApp>;
  let adminDb: ReturnType<typeof getAdminFirestore>;
  let user: User | undefined;
  let uid: string;
  let today: string;
  let priorDate: string;

  beforeAll(() => {
    vi.stubEnv("FIREBASE_AUTH_EMULATOR_HOST", `${emulator.host}:${emulator.authPort}`);
    vi.stubEnv("FIRESTORE_EMULATOR_HOST", `${emulator.host}:${emulator.firestorePort}`);
    adminApp = initializeAdminApp({ projectId: emulator.projectId }, "schedule-service-cleanup");
    adminDb = getAdminFirestore(adminApp);
  });

  beforeEach(async () => {
    user = (await createUserWithEmailAndPassword(
      auth, `schedule-service-${randomUUID()}@example.test`, `Fixture-${randomUUID()}`
    )).user;
    uid = user.uid;
    today = getDateKey(new Date(), timezone);
    priorDate = addCalendarDays(today, -1);

    const template = await createScheduleTemplate(uid, {
      name: "Emulator test routine",
      type: "custom",
      color: "emerald",
      icon: "calendar",
      activities: [activity],
      archived: false,
    });
    await createScheduleAssignment(uid, {
      templateId: template.id,
      recurrence: { type: "daily", startDate: priorDate },
      enabled: true,
      priority: 10,
    });
  }, 30_000);

  afterEach(async () => {
    if (!user) return;

    try {
      const root = adminDb.collection("users").doc(user.uid);
      const documents = (await Promise.all(scheduleCollections.map(
        (name) => root.collection(name).listDocuments()
      ))).flat();
      const batch = adminDb.batch();
      for (const document of documents) batch.delete(document);
      if (documents.length) await batch.commit();
    } finally {
      await deleteUser(user);
      user = undefined;
    }
  }, 30_000);

  afterAll(async () => {
    const results = await Promise.allSettled([
      (async () => {
        await terminate(db);
        await deleteApp(app);
      })(),
      (async () => {
        await adminDb.terminate();
        await deleteAdminApp(adminApp);
      })(),
    ]);
    vi.unstubAllEnvs();
    for (const result of results) {
      if (result.status === "rejected") throw result.reason;
    }
  }, 30_000);

  function context(dateKey = today) {
    return getScheduleEditingContext(uid, dateKey, timezone);
  }

  async function initialize(dateKey = today) {
    return initializeDailyRecord(uid, (await context(dateKey)).currentSchedule);
  }

  function oneDay(occurrenceId: string, title: string): DateSpecificScheduleEditRequest {
    return {
      dateKey: today,
      timezone,
      scope: "this-day",
      operation: { type: "update-activity", occurrenceId, changes: { title } },
    };
  }

  it("creates one daily record when initialization overlaps and keeps the committed creation timestamp", async () => {
    const before = await getScheduleRevisionSnapshot(uid);
    const { currentSchedule } = await context();

    const records = await Promise.all([
      initializeDailyRecord(uid, currentSchedule),
      initializeDailyRecord(uid, currentSchedule),
    ]);

    const stored = await getDocsFromServer(query(dailyRecordsCollection(uid), limit(10)));
    expect(stored.docs.map(({ id }) => id)).toEqual([today]);
    expect(records[0]).toEqual(records[1]);
    expect(records[0]).toEqual(await getDailyRecord(uid, today));
    expect(records[0].activities).toHaveLength(1);
    expect(await getScheduleRevisionSnapshot(uid)).toEqual(before);
  }, 30_000);

  it("commits one competing one-day preview with its override, record, and revision together", async () => {
    const record = await initialize();
    const occurrenceId = record.activities[0].activity.occurrenceId;
    const withProgress = await updateActivityProgress(uid, today, occurrenceId, {
      status: "completed", actualDurationMinutes: 25,
    });
    const before = await getScheduleRevisionSnapshot(uid);
    const previews = await Promise.all([
      getDateSpecificScheduleEditPreview(uid, oneDay(occurrenceId, "First preview")),
      getDateSpecificScheduleEditPreview(uid, oneDay(occurrenceId, "Second preview")),
    ]);
    expect(previews[0].version).toEqual(previews[1].version);

    const outcomes = await Promise.allSettled(previews.map(
      (preview) => applyDateSpecificScheduleEdit(uid, { preview, confirmedRemovalIds: [] })
    ));
    const [winner] = outcomes.filter((outcome) => outcome.status === "fulfilled");
    const losers = outcomes.filter((outcome) => outcome.status === "rejected");
    expect(losers).toHaveLength(1);
    expect(losers[0].reason).toMatchObject({
      code: "schedule-revision-changed",
      requiresNewPreview: true,
    });
    if (!winner) throw new Error("Neither schedule edit committed");
    expect(winner.value.changed).toBe(true);

    const stored = await getDailyRecord(uid, today);
    const override = await getScheduleOverride(uid, today);
    expect(override).toMatchObject({
      id: today,
      mode: "modify",
      activityOverrides: [{
        activityId: activity.id,
        changes: { title: winner.value.schedule.activities[0].title },
      }],
    });
    expect(stored?.activities[0].activity.title).toBe(winner.value.schedule.activities[0].title);
    expect(stored?.activities[0].progress).toEqual(withProgress.activities[0].progress);
    expect(stored?.reconciliation?.revision).toBe(1);
    const committedRevision = { ...before, revision: before.revision + 1 };
    expect(await getScheduleRevisionSnapshot(uid)).toEqual(committedRevision);
    expect((await context(addCalendarDays(today, 1))).currentSchedule.activities[0].title).toBe(activity.title);

    const losingPreview = previews.find((preview) => preview.previewId !== winner.value.previewId);
    if (!losingPreview) throw new Error("The losing preview was not found");
    await expect(applyDateSpecificScheduleEdit(uid, {
      preview: losingPreview,
      confirmedRemovalIds: [],
    })).rejects.toMatchObject({ code: "schedule-revision-changed", requiresNewPreview: true });
    expect(await getDailyRecord(uid, today)).toEqual(stored);
    expect(await getScheduleOverride(uid, today)).toEqual(override);
    expect(await getScheduleRevisionSnapshot(uid)).toEqual(committedRevision);
  }, 30_000);

  it("rejects a stale preview after a notes save and leaves the override and revision untouched", async () => {
    const record = await initialize();
    const preview = await getDateSpecificScheduleEditPreview(
      uid, oneDay(record.activities[0].activity.occurrenceId, "Stale title")
    );
    const newer = await updateDailyNotes(uid, today, "Keep the newer note");
    const before = await getScheduleRevisionSnapshot(uid);

    await expect(applyDateSpecificScheduleEdit(uid, { preview, confirmedRemovalIds: [] }))
      .rejects.toMatchObject({ code: "daily-record-changed", requiresNewPreview: true });

    expect(await getDailyRecord(uid, today)).toEqual(newer);
    expect(await getScheduleOverride(uid, today)).toBeNull();
    expect(await getScheduleRevisionSnapshot(uid)).toEqual(before);
  }, 30_000);

  it("commits a recurring split, progress migration, and revision while preserving finalized history", async () => {
    await initialize(priorDate);
    await updateDailyNotes(uid, priorDate, "Keep finalized history");
    await finalizeDailyRecord(uid, priorDate);
    const priorRef = dailyRecordDocument(uid, priorDate);
    const priorSnapshot = (await getDocFromServer(priorRef)).data();
    const todayRecord = await initialize();
    const oldOccurrence = todayRecord.activities[0].activity.occurrenceId;
    const withProgress = await updateActivityProgress(uid, today, oldOccurrence, {
      status: "in-progress", actualDurationMinutes: 12, notes: "Keep today's progress",
    });
    const before = await getScheduleRevisionSnapshot(uid);
    const request: RecurringScheduleEditRequest = {
      dateKey: today,
      timezone,
      scope: "this-and-future",
      operation: {
        type: "update-activity",
        occurrenceId: oldOccurrence,
        changes: { title: "Future morning walk" },
      },
    };
    const preview = await getRecurringScheduleEditPreview(uid, request);

    const result = await applyRecurringScheduleEdit(uid, { preview, confirmedRemovalIds: [] });

    const [templates, assignments, stored, after, earlier] = await Promise.all([
      getDocsFromServer(query(scheduleTemplatesCollection(uid), limit(10))),
      getDocsFromServer(query(scheduleAssignmentsCollection(uid), limit(10))),
      getDailyRecord(uid, today),
      getScheduleRevisionSnapshot(uid),
      getDocFromServer(priorRef),
    ]);
    expect(templates.docs.map(({ id }) => id).sort()).toEqual(
      [todayRecord.templateId, result.revisedTemplate.id].sort()
    );
    expect(assignments.docs.map(({ id }) => id).sort()).toEqual(
      [result.previousAssignment.id, result.futureAssignment.id].sort()
    );
    expect(assignments.docs.find(({ id }) => id === result.previousAssignment.id)?.data().recurrence.endDate)
      .toBe(priorDate);
    expect(assignments.docs.find(({ id }) => id === result.futureAssignment.id)?.data().recurrence.startDate)
      .toBe(today);
    expect(stored?.activities[0].activity.title).toBe("Future morning walk");
    const newOccurrence = stored?.activities[0].activity.occurrenceId;
    expect(newOccurrence).toBeDefined();
    expect(newOccurrence).not.toBe(oldOccurrence);
    expect(stored?.activities[0].progress).toEqual({
      ...withProgress.activities[0].progress,
      occurrenceId: newOccurrence,
    });
    expect(after).toEqual({ ...before, revision: before.revision + 1 });
    expect(earlier.data()).toEqual(priorSnapshot);
    expect((await context(addCalendarDays(today, 1))).currentSchedule.activities[0].title)
      .toBe("Future morning walk");
  }, 30_000);
});
