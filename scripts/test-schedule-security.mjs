import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { deleteApp, initializeApp } from "firebase/app";
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
} from "firebase/auth";
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDocFromServer,
  getDocsFromServer,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  terminate,
  Timestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { deleteApp as deleteAdminApp, initializeApp as initializeAdminApp } from "firebase-admin/app";
import { getFirestore as getAdminFirestore } from "firebase-admin/firestore";

const projectId = "demo-shangri-la";
const host = "127.0.0.1";
const authPort = Number(process.env.SCHEDULE_TEST_AUTH_PORT ?? 9099);
const firestorePort = Number(process.env.SCHEDULE_TEST_FIRESTORE_PORT ?? 8085);
const runId = randomUUID();
const api = process.env.SCHEDULE_TEST_API_URL;
if (!api) throw new Error("Set SCHEDULE_TEST_API_URL to the isolated application server.");

async function approve(owner, spec, data) {
  const fields = {
    scheduleTemplates: ["activities"],
    scheduleOverrides: ["addedActivities", "customActivities", "activityOverrides"],
    dailyRecords: ["activities", "removedActivities"],
  }[spec.name];
  if (!fields) return {};
  const lists = Object.fromEntries(fields.map((field) => [field, data[field] ?? []]));
  const response = await fetch(new URL("/api/schedule/library-validation", api), {
    method: "POST",
    headers: { Authorization: `Bearer ${await owner.user.getIdToken()}` },
    body: JSON.stringify({ collection: spec.name, id: spec.id, lists }),
  });
  assert.equal(response.status, 200, await response.clone().text());
  return response.json();
}

process.env.FIREBASE_AUTH_EMULATOR_HOST = `${host}:${authPort}`;
process.env.FIRESTORE_EMULATOR_HOST = `${host}:${firestorePort}`;

const recordDate = "2026-12-07";
const activityTimestamp = "2026-12-07T08:00:00.000Z";

function scheduledActivity(id, title, startTime, endTime, sortOrder) {
  return {
    id, title,
    category: "routine",
    color: "emerald",
    icon: "calendar",
    timing: { mode: "fixed", startTime, endTime },
    priority: "medium",
    optional: false,
    sortOrder,
    createdAt: activityTimestamp,
    updatedAt: activityTimestamp,
  };
}

function dailyActivity(activity) {
  const templateId = "test-template";
  const occurrenceId = encodeURIComponent(JSON.stringify([recordDate, templateId, activity.id]));

  return {
    activity: { ...activity, occurrenceId, sourceActivityId: activity.id, sourceTemplateId: templateId, isOverride: false },
    progress: { occurrenceId, status: "pending", completionPercentage: 0 },
  };
}

const walk = scheduledActivity("walk", "Morning walk", "08:00", "08:30", 0);
const reading = dailyActivity(scheduledActivity("read", "Read", "09:00", "09:20", 1));

const collections = [
  {
    name: "scheduleMetadata",
    id: "state",
    create: () => ({ revision: 1 }),
    update: () => ({ revision: 2 }),
  },
  {
    name: "scheduleTemplates",
    id: "test-template",
    limit: 101,
    structural: true,
    create: () => ({
      name: "Rules test template",
      type: "custom",
      color: "emerald",
      icon: "calendar",
      activities: [walk],
      archived: false,
      version: 1,
    }),
    update: () => ({ name: "Updated rules test template", version: 2 }),
  },
  {
    name: "scheduleAssignments",
    id: "test-assignment",
    limit: 201,
    structural: true,
    create: () => ({
      templateId: "test-template",
      recurrence: { type: "daily", startDate: "2026-12-07" },
      enabled: true,
      priority: 10,
    }),
    update: () => ({ priority: 20 }),
  },
  {
    name: "scheduleOverrides",
    id: recordDate,
    limit: 101,
    structural: true,
    ownerCanDelete: true,
    create: (id) => ({ dateKey: id, mode: "clear", activityOverrides: [], addedActivities: [] }),
    update: () => ({ reason: "Updated rules test override" }),
  },
  {
    name: "dailyRecords",
    id: recordDate,
    limit: 101,
    create: (id) => ({
      dateKey: id,
      dayOfWeek: "monday",
      timezone: "UTC",
      source: "template",
      templateId: "test-template",
      templateName: "Updated rules test template",
      templateVersion: 2,
      assignmentId: "test-assignment",
      activities: [dailyActivity(walk)],
    }),
    update: () => ({ notes: "Updated rules test note" }),
  },
];

function createClient(name) {
  const app = initializeApp(
    { apiKey: "demo-api-key", projectId, authDomain: `${projectId}.firebaseapp.com` },
    `schedule-rules-${name}-${runId}`
  );
  const auth = getAuth(app);
  const db = getFirestore(app);
  connectAuthEmulator(auth, `http://${host}:${authPort}`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, firestorePort);

  return { app, auth, db, user: null, revision: 0 };
}

async function signUp(client, name) {
  const result = await createUserWithEmailAndPassword(
    client.auth,
    `schedule-rules-${name}-${runId}@example.test`,
    `Fixture-${randomUUID()}`
  );
  client.user = result.user;
}

function collectionRef(client, owner, name) {
  return collection(client.db, "users", owner.user.uid, name);
}

function documentRef(client, owner, spec) {
  return doc(collectionRef(client, owner, spec.name), spec.id);
}

function expectDenied(action) {
  return assert.rejects(action, { code: "permission-denied" });
}

function write(client, owner, spec, operation, approval = {}) {
  const batch = writeBatch(client.db);
  const ref = documentRef(client, owner, spec);
  const updatedAt = serverTimestamp();

  if (operation === "create") {
    batch.set(ref, {
      ...spec.create(spec.id),
      ...approval,
      ...(spec.name === "scheduleMetadata" ? {} : { id: spec.id }),
      userId: owner.user.uid,
      createdAt: updatedAt,
      updatedAt,
    });
  } else if (operation === "update") {
    batch.update(ref, { ...spec.update(), updatedAt });
  } else {
    batch.delete(ref);
  }

  if (spec.structural) {
    batch.update(documentRef(client, owner, collections[0]), {
      revision: owner.revision + 1,
      updatedAt,
    });
  }

  return batch.commit();
}

async function ownerWrite(owner, spec, operation) {
  const approval = operation === "create" ? await approve(owner, spec, spec.create(spec.id)) : {};
  await write(owner, owner, spec, operation, approval);
  if (spec.name === "scheduleMetadata" || spec.structural) owner.revision += 1;
}

function get(client, owner, spec) {
  return getDocFromServer(documentRef(client, owner, spec));
}

function list(client, owner, spec, maximum = spec.limit ?? 1) {
  return getDocsFromServer(query(collectionRef(client, owner, spec.name), limit(maximum)));
}

async function cleanup(adminDb, adminApp, clients) {
  const batch = adminDb.batch();
  for (const client of clients) {
    if (client.user) {
      for (const ref of await adminDb.collection(`users/${client.user.uid}/scheduleLibraryValidationRecords`).listDocuments()) batch.delete(ref);
      for (const spec of collections) {
        const path = documentRef(client, client, spec).path;
        batch.delete(adminDb.doc(path));

      }
    }
  }

  try {
    await batch.commit();
  } finally {
    const results = await Promise.allSettled([
      ...clients.map(async (client) => {
        try {
          if (client.user) await deleteUser(client.user);
        } finally {
          await terminate(client.db);
          await deleteApp(client.app);
        }
      }),
      (async () => {
        await adminDb.terminate();
        await deleteAdminApp(adminApp);
      })(),
    ]);
    const failures = results.filter((result) => result.status === "rejected");
    if (failures.length > 0) {
      throw new AggregateError(failures.map((result) => result.reason), "Emulator cleanup failed");
    }
  }
}

async function testScheduleRecordProtections(t, ownerA, ownerB) {
  const [metadata, templates, assignments, overrides, dailyRecords] = collections;
  const revisionRef = documentRef(ownerA, ownerA, metadata);
  const recordRef = documentRef(ownerA, ownerA, dailyRecords);
  const getOwnerData = async (owner, spec) => (await get(owner, owner, spec)).data();
  const update = (ref, changes) => updateDoc(ref, { ...changes, updatedAt: serverTimestamp() });
  const reconciliation = (revision) => ({
    revision,
    lastReconciledAt: "2026-12-07T12:00:00.000Z",
    lastEditScope: "this-day",
  });

  await t.test("structural updates require an atomic one-step schedule revision increment", async () => {
    const baselineRevision = await getOwnerData(ownerA, metadata);
    const baselineTemplate = await getOwnerData(ownerA, templates);
    const baselineAssignment = await getOwnerData(ownerA, assignments);
    const templateRef = documentRef(ownerA, ownerA, templates);
    const assignmentRef = documentRef(ownerA, ownerA, assignments);
    const changes = { name: "Revised template", version: baselineTemplate.version + 1 };

    await expectDenied(() => update(templateRef, changes));
    await expectDenied(() => update(assignmentRef, { priority: 30 }));
    for (const revision of [baselineRevision.revision, baselineRevision.revision + 2]) {
      const batch = writeBatch(ownerA.db);
      batch.update(templateRef, { ...changes, updatedAt: serverTimestamp() });
      batch.update(revisionRef, { revision, updatedAt: serverTimestamp() });
      await expectDenied(() => batch.commit());
    }

    assert.deepEqual(await getOwnerData(ownerA, metadata), baselineRevision);
    assert.deepEqual(await getOwnerData(ownerA, templates), baselineTemplate);
    assert.deepEqual(await getOwnerData(ownerA, assignments), baselineAssignment);

    const batch = writeBatch(ownerA.db);
    batch.update(templateRef, { ...changes, updatedAt: serverTimestamp() });
    batch.update(revisionRef, { revision: baselineRevision.revision + 1, updatedAt: serverTimestamp() });
    await batch.commit();
    ownerA.revision += 1;
    assert.equal((await getOwnerData(ownerA, metadata)).revision, baselineRevision.revision + 1);
    assert.equal((await getOwnerData(ownerA, templates)).version, changes.version);
  });

  await t.test("template colors accept presets and valid hexadecimal colors only", async () => {
    const templateRef = documentRef(ownerA, ownerA, templates);

    async function colorBatch(color) {
      const current = await getOwnerData(ownerA, templates);
      const metadataBefore = await getOwnerData(ownerA, metadata);

      const batch = writeBatch(ownerA.db);

      batch.update(templateRef, {
        color,
        version: current.version + 1,
        updatedAt: serverTimestamp(),
      });

      batch.update(revisionRef, {
        revision: metadataBefore.revision + 1,
        updatedAt: serverTimestamp(),
      });

      return batch;
    }

    for (const color of [
      "#123ABC",
      "#abcdef",
      "#FFFFFF",
      "#000000",
      "emerald",
    ]) {
      const batch = await colorBatch(color);
      await batch.commit();
      ownerA.revision += 1;

      assert.equal(
        (await getOwnerData(ownerA, templates)).color,
        color
      );
    }

    const templateBefore = await getOwnerData(ownerA, templates);
    const metadataBefore = await getOwnerData(ownerA, metadata);

    for (const color of [
      "#123",
      "#12345678",
      "#GGGGGG",
      "123456",
      "invalid",
      "",
      null,
      123456,
    ]) {
      const batch = await colorBatch(color);
      await expectDenied(() => batch.commit());
    }

    assert.deepEqual(
      await getOwnerData(ownerA, templates),
      templateBefore
    );

    assert.deepEqual(
      await getOwnerData(ownerA, metadata),
      metadataBefore
    );
  });

  await t.test("schedule library validation accepts custom activity colors and rejects malformed colors", async () => {
    const current = await getOwnerData(ownerA, templates);

    const activities = current.activities.map((activity) => ({
      ...activity,
      color: "#A1b2C3",
    }));

    assert(activities.length > 0);

    const approval = await approve(ownerA, templates, {
      ...current,
      activities,
    });

    const metadataBefore = await getOwnerData(ownerA, metadata);
    const batch = writeBatch(ownerA.db);

    batch.update(documentRef(ownerA, ownerA, templates), {
      activities,
      ...approval,
      version: current.version + 1,
      updatedAt: serverTimestamp(),
    });

    batch.update(revisionRef, {
      revision: metadataBefore.revision + 1,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    ownerA.revision += 1;

    assert.deepEqual(
      (await getOwnerData(ownerA, templates)).activities,
      activities
    );

    for (const color of ["#123", "#GGGGGG", "#12345678"]) {
      const response = await fetch(
        new URL("/api/schedule/library-validation", api),
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${await ownerA.user.getIdToken()}`,
          },
          body: JSON.stringify({
            collection: templates.name,
            id: templates.id,
            lists: {
              activities: activities.map((activity) => ({
                ...activity,
                color,
              })),
            },
          }),
        }
      );

      assert(
        response.status >= 400 && response.status < 500,
        `Expected malformed color ${color} to be rejected; received ${response.status}`
      );
    }
  });

  await t.test("ordinary activity progress and notes leave both revision domains unchanged", async () => {
    const before = await getOwnerData(ownerA, dailyRecords);
    const beforeRevision = await getOwnerData(ownerA, metadata);
    const [walkRecord] = before.activities;
    const activities = [{
      ...walkRecord,
      progress: {
        ...walkRecord.progress,
        status: "completed",
        completionPercentage: 100,
        actualDurationMinutes: 25,
      },
    }];

    await update(recordRef, { activities, notes: "Saved progress" });

    const after = await getOwnerData(ownerA, dailyRecords);
    assert.deepEqual(after.activities, activities);
    assert.deepEqual(after.activities[0].activity, walkRecord.activity);
    assert.equal(after.notes, "Saved progress");
    assert.equal(after.reconciliation, before.reconciliation);
    assert.deepEqual(await getOwnerData(ownerA, metadata), beforeRevision);
  });

  await t.test("daily-record identity is immutable even with a valid reconciliation revision", async () => {
    const before = await getOwnerData(ownerA, dailyRecords);
    const invalidIdentity = {
      id: "2026-12-08",
      userId: ownerB.user.uid,
      dateKey: "2026-12-08",
      dayOfWeek: "tuesday",
      timezone: "Europe/Berlin",
      createdAt: Timestamp.fromMillis(0),
    };

    for (const [field, value] of Object.entries(invalidIdentity)) {
      await assert.rejects(
        () => update(recordRef, { [field]: value, reconciliation: reconciliation(1) }),
        { code: "permission-denied" },
        `${field} must be immutable`
      );
    }
    assert.deepEqual(await getOwnerData(ownerA, dailyRecords), before);
  });

  await t.test("structural reconciliation advances its own revision exactly once", async () => {
    const before = await getOwnerData(ownerA, dailyRecords);
    const scheduleRevision = await getOwnerData(ownerA, metadata);
    const changes = { source: "custom", activities: [...before.activities, reading] };

    await expectDenied(() => update(recordRef, { activities: changes.activities }));
    await expectDenied(() => update(recordRef, { source: changes.source }));
    await expectDenied(() => update(recordRef, { ...changes, reconciliation: reconciliation(2) }));
    await expectDenied(() => update(recordRef, {
      ...changes,
      reconciliation: reconciliation(1),
      notes: "A structural write cannot change the daily note",
    }));
    assert.deepEqual(await getOwnerData(ownerA, dailyRecords), before);

    const approval = await approve(ownerA, dailyRecords, { ...before, ...changes });
    await update(recordRef, { ...changes, ...approval, reconciliation: reconciliation(1) });
    const reconciled = await getOwnerData(ownerA, dailyRecords);
    assert.deepEqual(reconciled.activities, changes.activities);
    assert.equal(reconciled.source, changes.source);
    assert.equal(reconciled.notes, before.notes);
    assert.equal(reconciled.reconciliation.revision, 1);

    const secondChange = { activities: before.activities };
    for (const revision of [1, 3]) {
      await expectDenied(() => update(recordRef, { ...secondChange, reconciliation: reconciliation(revision) }));
    }
    assert.deepEqual(await getOwnerData(ownerA, dailyRecords), reconciled);

    const nextApproval = await approve(ownerA, dailyRecords, { ...reconciled, ...secondChange });
    await update(recordRef, { ...secondChange, ...nextApproval, reconciliation: reconciliation(2) });
    const second = await getOwnerData(ownerA, dailyRecords);
    assert.deepEqual(second.activities, before.activities);
    assert.equal(second.reconciliation.revision, 2);
    assert.deepEqual(await getOwnerData(ownerA, metadata), scheduleRevision);
  });

  await t.test("ordinary progress preserves every scheduled activity and its occurrence identity", async () => {
    const ref = documentRef(ownerB, ownerB, dailyRecords);
    const activities = Array.from({ length: 50 }, (_, index) =>
      dailyActivity(scheduledActivity(
        `activity-${index}`, `Scheduled activity ${index}`, "08:00", "08:30", index
      ))
    );
    const approval = await approve(ownerB, dailyRecords, { activities });
    await update(ref, { activities, ...approval, reconciliation: reconciliation(1) });

    const edited = activities.map((entry, index) => index === activities.length - 1
      ? { ...entry, progress: { ...entry.progress, status: "completed", completionPercentage: 100 } }
      : entry
    );
    await update(ref, { activities: edited });

    for (const index of [0, 24]) {
      edited[index] = {
        ...edited[index],
        progress: { ...edited[index].progress, status: "in-progress", completionPercentage: 25 },
      };
      await update(ref, { activities: edited });
    }

    const saved = await getOwnerData(ownerB, dailyRecords);
    assert.deepEqual(saved.activities, edited);
    assert.equal(saved.reconciliation.revision, 1);
    const last = edited.at(-1);
    const prefix = edited.slice(0, -1);

    await expectDenied(() => update(ref, {
      activities: [...prefix, { ...last, activity: { ...last.activity, title: "Different activity title" } }],
    }));
    await expectDenied(() => update(ref, {
      activities: [...prefix, { ...last, progress: { ...last.progress, occurrenceId: "different-occurrence" } }],
    }));
    await expectDenied(() => update(ref, {
      activities: [last, ...prefix],
    }));
    assert.deepEqual(await getOwnerData(ownerB, dailyRecords), saved);

    const reconciled = [...prefix, {
      ...last,
      activity: { ...last.activity, title: "Reconciled activity title" },
    }];
    const nextApproval = await approve(ownerB, dailyRecords, { activities: reconciled });
    await update(ref, { activities: reconciled, ...nextApproval, reconciliation: reconciliation(2) });
    const after = await getOwnerData(ownerB, dailyRecords);
    assert.deepEqual(after.activities, reconciled);
    assert.equal(after.reconciliation.revision, 2);
  });

  await t.test("a finalized day rejects further progress and structural edits", async () => {
    const before = await getOwnerData(ownerA, dailyRecords);
    await update(recordRef, { finalizedAt: serverTimestamp() });
    const finalized = await getOwnerData(ownerA, dailyRecords);

    assert(finalized.finalizedAt instanceof Timestamp);
    assert.deepEqual(finalized.activities, before.activities);
    assert.equal(finalized.notes, before.notes);

    await expectDenied(() => update(recordRef, { notes: "Edit after finalization" }));
    await expectDenied(() => update(recordRef, {
      activities: [{
        ...finalized.activities[0],
        progress: { ...finalized.activities[0].progress, status: "pending", completionPercentage: 0 },
      }],
    }));
    await expectDenied(() => update(recordRef, { source: "override", reconciliation: reconciliation(3) }));
    assert.deepEqual(await getOwnerData(ownerA, dailyRecords), finalized);
  });

  await t.test("a finalized day blocks override creation, updates, and deletion without advancing the revision", async () => {
    const overrideBefore = await getOwnerData(ownerB, overrides);
    assert.equal(await getOwnerData(ownerA, overrides), undefined);
    assert(overrideBefore);
    const aRevision = await getOwnerData(ownerA, metadata);
    const bRevision = await getOwnerData(ownerB, metadata);

    await update(documentRef(ownerB, ownerB, dailyRecords), { finalizedAt: serverTimestamp() });
    await expectDenied(() => write(ownerA, ownerA, overrides, "create"));
    await expectDenied(() => write(ownerB, ownerB, overrides, "update"));
    await expectDenied(() => write(ownerB, ownerB, overrides, "delete"));

    assert.equal(await getOwnerData(ownerA, overrides), undefined);
    assert.deepEqual(await getOwnerData(ownerB, overrides), overrideBefore);
    assert.deepEqual(await getOwnerData(ownerA, metadata), aRevision);
    assert.deepEqual(await getOwnerData(ownerB, metadata), bRevision);
  });
}

test("Schedule Firestore permissions", async (t) => {
  const ownerA = createClient("a");
  const ownerB = createClient("b");
  const signedOut = createClient("signed-out");
  const clients = [ownerA, ownerB, signedOut];
  const adminApp = initializeAdminApp({ projectId }, `schedule-rules-admin-${runId}`);
  const adminDb = getAdminFirestore(adminApp);

  try {
    const signups = await Promise.allSettled([signUp(ownerA, "a"), signUp(ownerB, "b")]);
    for (const result of signups) {
      if (result.status === "rejected") throw result.reason;
    }
    assert.notEqual(ownerA.user.uid, ownerB.user.uid);
    assert.equal(signedOut.auth.currentUser, null);

    for (const spec of collections) {
      await t.test(`${spec.name}: signed-out and cross-account creates are denied`, async () => {
        await expectDenied(() => write(signedOut, ownerA, spec, "create"));
        await expectDenied(() => write(ownerB, ownerA, spec, "create"));
        await expectDenied(() => write(ownerA, ownerB, spec, "create"));
      });

      await t.test(`${spec.name}: each owner can create and get their own document`, async () => {
        for (const owner of [ownerA, ownerB]) {
          await ownerWrite(owner, spec, "create");
          const snapshot = await get(owner, owner, spec);
          assert.equal(snapshot.exists(), true);
          assert.equal(snapshot.data().userId, owner.user.uid);
          for (const [key, value] of Object.entries(spec.create(spec.id))) {
            assert.deepEqual(snapshot.data()[key], value);
          }
        }
      });

      await t.test(`${spec.name}: signed-out and cross-account gets and lists are denied`, async () => {
        for (const [client, owner] of [[signedOut, ownerA], [ownerB, ownerA], [ownerA, ownerB]]) {
          await expectDenied(() => get(client, owner, spec));
          await expectDenied(() => list(client, owner, spec));
        }
      });

      await t.test(`${spec.name}: owner queries follow the collection list policy`, async () => {
        if (spec.limit === undefined) {
          await expectDenied(() => list(ownerA, ownerA, spec));
        } else {
          for (const owner of [ownerA, ownerB]) {
            const result = await list(owner, owner, spec);
            assert.deepEqual(result.docs.map((item) => item.id), [spec.id]);
          }
          await expectDenied(() => getDocsFromServer(collectionRef(ownerA, ownerA, spec.name)));
          await expectDenied(() => list(ownerA, ownerA, spec, spec.limit + 1));
        }
      });

      await t.test(`${spec.name}: signed-out and cross-account updates and deletes are denied`, async () => {
        for (const [client, owner] of [[signedOut, ownerA], [ownerB, ownerA], [ownerA, ownerB]]) {
          await expectDenied(() => write(client, owner, spec, "update"));
          await expectDenied(() => write(client, owner, spec, "delete"));
        }
      });

      await t.test(`${spec.name}: each owner can update their document`, async () => {
        for (const owner of [ownerA, ownerB]) {
          await ownerWrite(owner, spec, "update");
          const snapshot = await get(owner, owner, spec);
          for (const [key, value] of Object.entries(spec.update())) {
            assert.deepEqual(snapshot.data()[key], value);
          }
        }
      });

      await t.test(`${spec.name}: owner deletes follow the collection policy`, async () => {
        if (spec.ownerCanDelete) {
          await ownerWrite(ownerA, spec, "delete");
        } else {
          await expectDenied(() => write(ownerA, ownerA, spec, "delete"));
        }
        assert.equal((await get(ownerA, ownerA, spec)).exists(), !spec.ownerCanDelete);
        assert.equal((await get(ownerB, ownerB, spec)).exists(), true);
      });
    }

    await testScheduleRecordProtections(t, ownerA, ownerB);
  } finally {
    await cleanup(adminDb, adminApp, clients);
  }
});
