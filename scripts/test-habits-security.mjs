import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import {
  initializeApp,
  deleteApp,
} from "firebase/app";

import {
  getAuth,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  deleteUser,
} from "firebase/auth";

import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  doc,
  query,
  limit,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocFromServer,
  getDocsFromServer,
  serverTimestamp,
  writeBatch,
  terminate,
} from "firebase/firestore";

import {
  initializeApp as initializeAdminApp,
  deleteApp as deleteAdminApp,
} from "firebase-admin/app";

import {
  getFirestore as getAdminFirestore,
} from "firebase-admin/firestore";

/* =========================================================
   Emulator Configuration
========================================================= */

const PROJECT_ID = "demo-shangri-la";

const AUTH_PORT = Number(
  process.env.HABIT_TEST_AUTH_PORT ?? 9099
);

const AUTH_URL = `http://127.0.0.1:${AUTH_PORT}`;

const FIRESTORE_HOST = "127.0.0.1";

const FIRESTORE_PORT = Number(
  process.env.HABIT_TEST_FIRESTORE_PORT ?? 8085
);

process.env.FIRESTORE_EMULATOR_HOST =
  `${FIRESTORE_HOST}:${FIRESTORE_PORT}`;

process.env.FIREBASE_AUTH_EMULATOR_HOST =
  `127.0.0.1:${AUTH_PORT}`;

const runId = randomUUID();

const adminApp = initializeAdminApp(
  { projectId: PROJECT_ID },
  `habits-security-${runId}`
);

const adminDb = getAdminFirestore(adminApp);

const clients = [];

const testDocuments = new Set();

let passed = 0;
let failed = 0;

/* =========================================================
   Emulator Clients
========================================================= */

function createClient(name) {
  const app = initializeApp(
    {
      apiKey: "demo-api-key",
      projectId: PROJECT_ID,
      authDomain: `${PROJECT_ID}.firebaseapp.com`,
    },
    `${name}-${runId}`
  );

  const auth = getAuth(app);

  connectAuthEmulator(auth, AUTH_URL, {
    disableWarnings: true,
  });

  const db = getFirestore(app);

  connectFirestoreEmulator(
    db,
    FIRESTORE_HOST,
    FIRESTORE_PORT
  );

  const client = {
    app,
    auth,
    db,
    user: null,
  };

  clients.push(client);

  return client;
}

async function createTestUser(name) {
  const client = createClient(name);

  const credentials =
    await createUserWithEmailAndPassword(
      client.auth,
      `${name}-${runId}@example.test`,
      `Test-${randomUUID()}`
    );

  client.user = credentials.user;

  return client;
}

/* =========================================================
   Test Helpers
========================================================= */

async function test(name, callback) {
  try {
    await callback();

    passed += 1;

    console.log(`PASS: ${name}`);
  } catch (error) {
    failed += 1;

    console.error(`FAIL: ${name}`);
    console.error(`      ${error.message}`);
  }
}

async function expectDenied(callback) {
  await assert.rejects(
    callback,
    (error) => {
      assert.equal(
        error.code,
        "permission-denied",
        `Expected permission-denied, received ${error.code}`
      );

      return true;
    }
  );
}

function reference(db, uid, collectionName, id) {
  return doc(
    db,
    "users",
    uid,
    collectionName,
    id
  );
}

function trackDocument(ref) {
  testDocuments.add(ref.path);

  return ref;
}

function habitConfiguration(overrides = {}) {
  return {
    name: "Security Test Habit",
    description: "Temporary automated test habit.",
    category: "personal-growth",
    customCategory: null,
    color: "emerald",
    icon: "target",

    tracking: {
      type: "boolean",
    },

    recurrence: {
      type: "daily",
    },

    startDate: "2026-12-01",
    endDate: null,
    timezone: "UTC",

    ...overrides,
  };
}

/* =========================================================
   Habit Fixtures
========================================================= */

function createFixture(client, uid = client.user.uid) {
  const habitId = randomUUID();

  const revisionId = randomUUID();

  const dateKey = "2026-12-02";

  const recordId = `${habitId}_${dateKey}`;

  return {
    uid,
    habitId,
    revisionId,
    recordId,
    dateKey,

    habitRef: trackDocument(
      reference(client.db, uid, "habits", habitId)
    ),

    revisionRef: trackDocument(
      reference(
        client.db,
        uid,
        "habitRevisions",
        revisionId
      )
    ),

    recordRef: trackDocument(
      reference(
        client.db,
        uid,
        "habitRecords",
        recordId
      )
    ),

    lockRef: trackDocument(
      reference(
        client.db,
        uid,
        "habitDeletionLocks",
        habitId
      )
    ),
  };
}

function habitData(fixture, overrides = {}) {
  return {
    ...habitConfiguration(),

    id: fixture.habitId,
    userId: fixture.uid,

    status: "active",

    currentRevisionId: fixture.revisionId,

    version: 1,

    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),

    ...overrides,
  };
}

function revisionData(fixture, overrides = {}) {
  return {
    ...habitConfiguration(),

    id: fixture.revisionId,
    userId: fixture.uid,
    habitId: fixture.habitId,

    status: "active",

    effectiveFrom: "2026-12-01",

    revisionNumber: 1,

    createdAt: serverTimestamp(),

    ...overrides,
  };
}

function recordData(fixture, overrides = {}) {
  return {
    id: fixture.recordId,
    userId: fixture.uid,
    habitId: fixture.habitId,
    habitRevisionId: fixture.revisionId,

    dateKey: fixture.dateKey,
    timezone: "UTC",

    value: 1,
    notes: "",
    source: "manual",

    version: 1,

    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),

    ...overrides,
  };
}

async function createHabitPair(
  client,
  fixture,
  habitOverrides = {},
  revisionOverrides = {}
) {
  const batch = writeBatch(client.db);

  batch.set(
    fixture.habitRef,
    habitData(fixture, habitOverrides)
  );

  batch.set(
    fixture.revisionRef,
    revisionData(fixture, revisionOverrides)
  );

  await batch.commit();
}

async function updateHabitPair(
  client,
  fixture,
  habitOverrides = {},
  revisionOverrides = {}
) {
  const snapshot = await getDocFromServer(
    fixture.habitRef
  );

  assert.equal(snapshot.exists(), true);

  const previous = snapshot.data();

  const nextRevisionId = randomUUID();

  const nextRevisionRef = trackDocument(
    reference(
      client.db,
      fixture.uid,
      "habitRevisions",
      nextRevisionId
    )
  );

  const version = previous.version + 1;

  const next = {
    ...previous,
    name: "Updated Security Test Habit",
    currentRevisionId: nextRevisionId,
    version,
    updatedAt: serverTimestamp(),
    ...habitOverrides,
  };

  const {
    currentRevisionId,
    version: parentVersion,
    updatedAt,
    ...configuration
  } = next;

  const revision = {
    ...configuration,

    id: nextRevisionId,
    habitId: fixture.habitId,

    revisionNumber: version,
    effectiveFrom: "2026-12-02",

    createdAt: serverTimestamp(),

    ...revisionOverrides,
  };

  const batch = writeBatch(client.db);

  batch.set(fixture.habitRef, next);

  batch.set(nextRevisionRef, revision);

  await batch.commit();

  return {
    nextRevisionId,
    nextRevisionRef,
    parentVersion,
    currentRevisionId,
    updatedAt,
  };
}

/* =========================================================
   API Helpers
========================================================= */

async function deletionRequest(client, body) {
  const headers = {
    "Content-Type": "application/json",
  };

  if (client?.user) {
    headers.Authorization =
      `Bearer ${await client.user.getIdToken()}`;
  }

  const response = await fetch(
    new URL(
      "/api/habits/deletion",
      process.env.HABIT_TEST_API_URL ?? "http://localhost:3000"
    ),
    {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    }
  );

  return {
    status: response.status,
    body: await response.json(),
  };
}

function assertApiSuccess(response) {
  assert.equal(
    response.status,
    200,
    JSON.stringify(response.body)
  );

  assert.equal(response.body.success, true);

  return response.body.data;
}

/* =========================================================
   Security Tests
========================================================= */

async function runTests() {
  console.log("\nSHANGRI-LA HABITS SECURITY TESTS");
  console.log("================================");
  console.log(`Project: ${PROJECT_ID}`);
  console.log(`Run ID: ${runId}\n`);

  const owner = await createTestUser("habits-owner");

  const outsider = await createTestUser(
    "habits-outsider"
  );

  const guest = createClient("habits-guest");

  const fixture = createFixture(owner);

  /* -------------------------------------------------------
     Atomic Creation
  ------------------------------------------------------- */

  await test(
    "Owner can atomically create habit and revision",
    async () => {
      await createHabitPair(owner, fixture);
    }
  );

  // Stop if the foundational fixture failed.

  const parent = await getDocFromServer(
    fixture.habitRef
  );

  assert.equal(
    parent.exists(),
    true,
    "Foundational habit fixture was not created."
  );

  const revision = await getDocFromServer(
    fixture.revisionRef
  );

  assert.equal(revision.exists(), true);

  await test(
    "Standalone habit creation is denied",
    async () => {
      const invalid = createFixture(owner);

      await expectDenied(() =>
        setDoc(
          invalid.habitRef,
          habitData(invalid)
        )
      );
    }
  );

  await test(
    "Standalone revision creation is denied",
    async () => {
      const invalid = createFixture(owner);

      await expectDenied(() =>
        setDoc(
          invalid.revisionRef,
          revisionData(invalid)
        )
      );
    }
  );

  await test(
    "Mismatched revision configuration is denied",
    async () => {
      const invalid = createFixture(owner);

      await expectDenied(() =>
        createHabitPair(
          owner,
          invalid,
          {},
          { name: "Mismatched name" }
        )
      );
    }
  );

  /* -------------------------------------------------------
     Invalid Habit Configuration
  ------------------------------------------------------- */

  for (const color of [
    "#123ABC",
    "#abcdef",
    "#FFFFFF",
    "#000000",
  ]) {
    await test(
      `Valid custom habit color ${color} is accepted`,
      async () => {
        const custom = createFixture(owner);

        await createHabitPair(
          owner,
          custom,
          { color },
          { color }
        );

        const habit = await getDocFromServer(custom.habitRef);
        const revision = await getDocFromServer(custom.revisionRef);

        assert.equal(habit.data().color, color);
        assert.equal(revision.data().color, color);
      }
    );
  }

  const invalidConfigurations = [
    ["Empty name", { name: "" }],

    ["Oversized name", { name: "x".repeat(101) }],

    ["Invalid category", { category: "invalid" }],

    ["Invalid color", { color: "invalid" }],
    ["Short hexadecimal color", { color: "#123" }],
    ["Hexadecimal color with alpha", { color: "#12345678" }],
    ["Non-hexadecimal characters", { color: "#GGGGGG" }],
    ["Missing hexadecimal prefix", { color: "123456" }],
    ["Empty color", { color: "" }],
    ["Null color", { color: null }],
    ["Numeric color", { color: 123456 }],


    ["Invalid icon", { icon: "invalid" }],

    ["Invalid tracking", {
      tracking: {
        type: "quantity",
        target: -1,
        unit: "pages",
      },
    }],

    ["Duplicate weekdays", {
      recurrence: {
        type: "selected-days",
        days: ["monday", "monday"],
      },
    }],

    ["Invalid weekly frequency", {
      recurrence: {
        type: "weekly-frequency",
        targetDays: 8,
        weekStartsOn: "monday",
      },
    }],

    ["Invalid lifespan", {
      endDate: "2026-11-01",
    }],

    ["Unexpected field", {
      unexpectedField: true,
    }],
  ];

  for (const [name, overrides] of invalidConfigurations) {
    await test(`${name} is denied`, async () => {
      const invalid = createFixture(owner);

      await expectDenied(() =>
        createHabitPair(
          owner,
          invalid,
          overrides,
          overrides
        )
      );
    });
  }

  /* -------------------------------------------------------
     Read Permissions
  ------------------------------------------------------- */

  for (const collectionName of [
    "habits",
    "habitRevisions",
    "habitRecords",
    "habitDeletionLocks",
  ]) {
    const id =
      collectionName === "habitRevisions"
        ? fixture.revisionId
        : collectionName === "habitRecords"
          ? fixture.recordId
          : fixture.habitId;

    await test(
      `Outsider cannot read ${collectionName}`,
      async () => {
        await expectDenied(() =>
          getDocFromServer(
            reference(
              outsider.db,
              fixture.uid,
              collectionName,
              id
            )
          )
        );
      }
    );

    await test(
      `Guest cannot read ${collectionName}`,
      async () => {
        await expectDenied(() =>
          getDocFromServer(
            reference(
              guest.db,
              fixture.uid,
              collectionName,
              id
            )
          )
        );
      }
    );
  }

  await test(
    "Outsider cannot update owner's habit",
    async () => {
      await expectDenied(() =>
        updateDoc(
          reference(
            outsider.db,
            fixture.uid,
            "habits",
            fixture.habitId
          ),
          {
            name: "Unauthorized",
            version: 2,
            updatedAt: serverTimestamp(),
          }
        )
      );
    }
  );

  /* -------------------------------------------------------
     Query Limits
  ------------------------------------------------------- */

  for (const collectionName of [
    "habits",
    "habitRevisions",
    "habitRecords",
  ]) {
    const ownerCollection = collection(
      owner.db,
      "users",
      fixture.uid,
      collectionName
    );

    await test(
      `${collectionName}: limit 101 is allowed`,
      async () => {
        await getDocsFromServer(
          query(ownerCollection, limit(101))
        );
      }
    );

    await test(
      `${collectionName}: limit 102 is denied`,
      async () => {
        await expectDenied(() =>
          getDocsFromServer(
            query(ownerCollection, limit(102))
          )
        );
      }
    );

    await test(
      `${collectionName}: unbounded query is denied`,
      async () => {
        await expectDenied(() =>
          getDocsFromServer(ownerCollection)
        );
      }
    );

    await test(
      `${collectionName}: outsider query is denied`,
      async () => {
        await expectDenied(() =>
          getDocsFromServer(
            query(
              collection(
                outsider.db,
                "users",
                fixture.uid,
                collectionName
              ),
              limit(101)
            )
          )
        );
      }
    );
  }

  /* -------------------------------------------------------
     Habit Updates and Revision Integrity
  ------------------------------------------------------- */

  await test(
    "Standalone habit update is denied",
    async () => {
      await expectDenied(() =>
        updateDoc(fixture.habitRef, {
          name: "Standalone update",
          version: 2,
          updatedAt: serverTimestamp(),
        })
      );
    }
  );

  await test(
    "Existing revision cannot be updated",
    async () => {
      await expectDenied(() =>
        updateDoc(fixture.revisionRef, {
          name: "Modified history",
        })
      );
    }
  );

  await test(
    "Existing revision cannot be deleted",
    async () => {
      await expectDenied(() =>
        deleteDoc(fixture.revisionRef)
      );
    }
  );

  await test(
    "Habit cannot be directly deleted",
    async () => {
      await expectDenied(() =>
        deleteDoc(fixture.habitRef)
      );
    }
  );

  await test(
    "Owner can atomically update habit and revision",
    async () => {
      await updateHabitPair(owner, fixture);

      const snapshot = await getDocFromServer(
        fixture.habitRef
      );

      assert.equal(snapshot.data().version, 2);
    }
  );

  await test(
    "Changing original start date is denied",
    async () => {
      await expectDenied(() =>
        updateHabitPair(
          owner,
          fixture,
          { startDate: "2026-11-01" }
        )
      );
    }
  );

  /* -------------------------------------------------------
     Record Permissions
  ------------------------------------------------------- */

  await test(
    "Owner can create a valid daily record",
    async () => {
      await setDoc(
        fixture.recordRef,
        recordData(fixture)
      );
    }
  );

  const savedRecord = await getDocFromServer(
    fixture.recordRef
  );

  assert.equal(
    savedRecord.exists(),
    true,
    "Foundational record fixture was not created."
  );

  await test(
    "Owner can update a daily record",
    async () => {
      await updateDoc(fixture.recordRef, {
        value: 0,
        notes: "Updated record",
        version: 2,
        updatedAt: serverTimestamp(),
      });

      const snapshot = await getDocFromServer(
        fixture.recordRef
      );

      assert.equal(snapshot.data().version, 2);
      assert.equal(snapshot.data().value, 0);
    }
  );

  await test(
    "Invalid boolean record value is denied",
    async () => {
      await expectDenied(() =>
        updateDoc(fixture.recordRef, {
          value: 2,
          version: 3,
          updatedAt: serverTimestamp(),
        })
      );
    }
  );

  await test(
    "Stale record version is denied",
    async () => {
      await expectDenied(() =>
        updateDoc(fixture.recordRef, {
          notes: "Stale update",
          version: 2,
          updatedAt: serverTimestamp(),
        })
      );
    }
  );

  await test(
    "Record date cannot be changed",
    async () => {
      await expectDenied(() =>
        updateDoc(fixture.recordRef, {
          dateKey: "2026-12-03",
          version: 3,
          updatedAt: serverTimestamp(),
        })
      );
    }
  );

  await test(
    "Record revision identity cannot be changed",
    async () => {
      await expectDenied(() =>
        updateDoc(fixture.recordRef, {
          habitRevisionId: randomUUID(),
          version: 3,
          updatedAt: serverTimestamp(),
        })
      );
    }
  );

  await test(
    "Non-deterministic record ID is denied",
    async () => {
      const id = randomUUID();

      const ref = trackDocument(
        reference(
          owner.db,
          fixture.uid,
          "habitRecords",
          id
        )
      );

      await expectDenied(() =>
        setDoc(
          ref,
          recordData(fixture, { id })
        )
      );
    }
  );

  await test(
    "Outsider cannot delete owner's record",
    async () => {
      await expectDenied(() =>
        deleteDoc(
          reference(
            outsider.db,
            fixture.uid,
            "habitRecords",
            fixture.recordId
          )
        )
      );
    }
  );

  await test(
    "Owner can delete and recreate an unlocked record",
    async () => {
      await deleteDoc(fixture.recordRef);

      const snapshot = await getDocFromServer(
        fixture.recordRef
      );

      assert.equal(snapshot.exists(), false);

      await setDoc(
        fixture.recordRef,
        recordData(fixture)
      );
    }
  );

  /* -------------------------------------------------------
     Deletion Lock Permissions
  ------------------------------------------------------- */

  await test(
    "Client cannot create a deletion lock",
    async () => {
      const parentSnapshot =
        await getDocFromServer(fixture.habitRef);

      const data = parentSnapshot.data();

      await expectDenied(() =>
        setDoc(fixture.lockRef, {
          id: fixture.habitId,
          userId: fixture.uid,
          habitId: fixture.habitId,
          operationId: randomUUID(),
          habitVersion: data.version,
          habitCreatedAt: data.createdAt,
          phase: "records",
          deletedRecords: 0,
          deletedRevisions: 0,
          version: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
  );

  /* -------------------------------------------------------
     Authenticated Deletion Initiation
  ------------------------------------------------------- */

  const deletionParent = await getDocFromServer(
    fixture.habitRef
  );

  assert.equal(deletionParent.exists(), true);

  const deletionParentData = deletionParent.data();

  const deletionExpectation = {
    version: deletionParentData.version,

    createdAt: deletionParentData.createdAt
      .toDate()
      .toISOString(),
  };

  const beginRequest = {
    action: "begin",

    habitId: fixture.habitId,

    expectation: deletionExpectation,
  };

  async function assertLockMissing() {
    const snapshot = await adminDb
      .doc(fixture.lockRef.path)
      .get();

    assert.equal(
      snapshot.exists,
      false,
      "A rejected request must not create a deletion lock."
    );
  }

  await test(
    "Owner can retrieve not-started deletion status",
    async () => {
      const response = await deletionRequest(
        owner,
        {
          action: "status",
          habitId: fixture.habitId,
        }
      );

      const data = assertApiSuccess(response);

      assert.equal(data.status, "not-started");

      await assertLockMissing();
    }
  );

  await test(
    "Unauthenticated deletion initiation is denied",
    async () => {
      const response = await deletionRequest(
        null,
        beginRequest
      );

      assert.equal(response.status, 401);
      assert.equal(response.body.success, false);

      await assertLockMissing();
    }
  );

  await test(
    "Outsider cannot initiate owner's deletion",
    async () => {
      const response = await deletionRequest(
        outsider,
        beginRequest
      );

      assert.equal(response.status, 409);
      assert.equal(response.body.success, false);

      await assertLockMissing();

      const outsiderLock = await adminDb
        .doc(
          "users/" +
          outsider.user.uid +
          "/habitDeletionLocks/" +
          fixture.habitId
        )
        .get();

      assert.equal(outsiderLock.exists, false);
    }
  );

  await test(
    "Deletion initiation rejects caller-supplied user ID",
    async () => {
      const response = await deletionRequest(
        outsider,
        {
          ...beginRequest,
          uid: fixture.uid,
        }
      );

      assert.equal(response.status, 400);
      assert.equal(response.body.success, false);

      await assertLockMissing();
    }
  );

  await test(
    "Deletion initiation rejects a stale habit version",
    async () => {
      const response = await deletionRequest(
        owner,
        {
          ...beginRequest,

          expectation: {
            ...deletionExpectation,
            version: deletionExpectation.version - 1,
          },
        }
      );

      assert.equal(response.status, 409);
      assert.equal(response.body.success, false);

      await assertLockMissing();
    }
  );

  await test(
    "Deletion initiation rejects a stale creation timestamp",
    async () => {
      const response = await deletionRequest(
        owner,
        {
          ...beginRequest,

          expectation: {
            ...deletionExpectation,

            createdAt: new Date(
              Date.parse(deletionExpectation.createdAt) - 1000
            ).toISOString(),
          },
        }
      );

      assert.equal(response.status, 409);
      assert.equal(response.body.success, false);

      await assertLockMissing();
    }
  );

  await test(
    "Deletion initiation rejects malformed expectations",
    async () => {
      const response = await deletionRequest(
        owner,
        {
          ...beginRequest,

          expectation: {
            version: 0,
            createdAt: "invalid-date",
          },
        }
      );

      assert.equal(response.status, 400);
      assert.equal(response.body.success, false);

      await assertLockMissing();
    }
  );

  let operationId = null;

  await test(
    "Owner can initiate permanent deletion through authenticated API",
    async () => {
      const response = await deletionRequest(
        owner,
        beginRequest
      );

      const result = assertApiSuccess(response);

      assert.equal(result.status, "in-progress");
      assert.equal(result.habitId, fixture.habitId);
      assert.equal(result.lockVersion, 1);

      assert.equal(result.progress.phase, "records");
      assert.equal(result.progress.deletedRecords, 0);
      assert.equal(result.progress.deletedRevisions, 0);
      assert.equal(result.progress.totalDeletedDocuments, 0);

      assert.equal(
        typeof result.progress.operationId,
        "string"
      );

      assert.ok(result.progress.operationId.length > 0);

      operationId = result.progress.operationId;
    }
  );

  // Stop if the authenticated lock was not created.

  assert.ok(
    operationId,
    "Authenticated deletion initiation failed."
  );

  await test(
    "Server-created lock preserves the original habit identity",
    async () => {
      const parentSnapshot = await adminDb
        .doc(fixture.habitRef.path)
        .get();

      const lockSnapshot = await adminDb
        .doc(fixture.lockRef.path)
        .get();

      assert.equal(parentSnapshot.exists, true);
      assert.equal(lockSnapshot.exists, true);

      const parentData = parentSnapshot.data();
      const lockData = lockSnapshot.data();

      assert.equal(lockData.id, fixture.habitId);
      assert.equal(lockData.habitId, fixture.habitId);
      assert.equal(lockData.userId, fixture.uid);
      assert.equal(lockData.operationId, operationId);

      assert.equal(
        lockData.habitVersion,
        parentData.version
      );

      assert.ok(
        lockData.habitCreatedAt.isEqual(
          parentData.createdAt
        )
      );

      assert.ok(
        lockData.createdAt.isEqual(
          lockData.updatedAt
        )
      );

      assert.equal(lockData.phase, "records");
      assert.equal(lockData.version, 1);
      assert.equal(lockData.deletedRecords, 0);
      assert.equal(lockData.deletedRevisions, 0);
    }
  );

  await test(
    "Deletion initiation does not remove existing habit data",
    async () => {
      const parentSnapshot = await getDocFromServer(
        fixture.habitRef
      );

      const recordSnapshot = await getDocFromServer(
        fixture.recordRef
      );

      const revisionSnapshot = await getDocFromServer(
        fixture.revisionRef
      );

      assert.equal(parentSnapshot.exists(), true);
      assert.equal(recordSnapshot.exists(), true);
      assert.equal(revisionSnapshot.exists(), true);

      assert.deepEqual(
        parentSnapshot.data(),
        deletionParentData
      );
    }
  );

  await test(
    "Competing initiation cannot replace an existing deletion operation",
    async () => {
      const response = await deletionRequest(
        owner,
        beginRequest
      );

      assert.equal(response.status, 409);
      assert.equal(response.body.success, false);

      const snapshot = await getDocFromServer(
        fixture.lockRef
      );

      assert.equal(snapshot.exists(), true);

      assert.equal(
        snapshot.data().operationId,
        operationId
      );

      assert.equal(snapshot.data().version, 1);
    }
  );

  await test(
    "Outsider cannot read the server-created deletion lock",
    async () => {
      await expectDenied(() =>
        getDocFromServer(
          reference(
            outsider.db,
            fixture.uid,
            "habitDeletionLocks",
            fixture.habitId
          )
        )
      );
    }
  );

  await test(
    "Guest cannot read the server-created deletion lock",
    async () => {
      await expectDenied(() =>
        getDocFromServer(
          reference(
            guest.db,
            fixture.uid,
            "habitDeletionLocks",
            fixture.habitId
          )
        )
      );
    }
  );

  await test(
    "Owner can read existing deletion lock",
    async () => {
      const snapshot = await getDocFromServer(
        fixture.lockRef
      );

      assert.equal(snapshot.exists(), true);

      assert.equal(
        snapshot.data().operationId,
        operationId
      );
    }
  );

  await test(
    "Client cannot advance deletion lock",
    async () => {
      await expectDenied(() =>
        updateDoc(fixture.lockRef, {
          phase: "revisions",
          version: 2,
          updatedAt: serverTimestamp(),
        })
      );
    }
  );

  await test(
    "Client cannot remove deletion lock",
    async () => {
      await expectDenied(() =>
        deleteDoc(fixture.lockRef)
      );
    }
  );

  await test(
    "Owner can list existing deletion locks",
    async () => {
      const snapshot = await getDocsFromServer(
        collection(
          owner.db,
          "users",
          fixture.uid,
          "habitDeletionLocks"
        )
      );

      assert.equal(snapshot.size, 1);

      const lock = snapshot.docs.find(
        (document) => document.id === fixture.habitId
      );

      assert.ok(lock);
      assert.equal(lock.data().userId, fixture.uid);
      assert.equal(lock.data().habitId, fixture.habitId);
      assert.equal(lock.data().operationId, operationId);
    }
  );

  await test(
    "Owner can list deletion locks with a query limit",
    async () => {
      const snapshot = await getDocsFromServer(
        query(
          collection(
            owner.db,
            "users",
            fixture.uid,
            "habitDeletionLocks"
          ),
          limit(10)
        )
      );

      assert.equal(snapshot.size, 1);
      assert.equal(snapshot.docs[0].id, fixture.habitId);
    }
  );

  await test(
    "Outsider can list their own empty deletion lock collection",
    async () => {
      const snapshot = await getDocsFromServer(
        collection(
          outsider.db,
          "users",
          outsider.user.uid,
          "habitDeletionLocks"
        )
      );

      assert.equal(snapshot.empty, true);
    }
  );

  await test(
    "Outsider cannot list owner's deletion locks",
    async () => {
      await expectDenied(() =>
        getDocsFromServer(
          collection(
            outsider.db,
            "users",
            fixture.uid,
            "habitDeletionLocks"
          )
        )
      );
    }
  );

  await test(
    "Outsider cannot query owner's deletion locks with a limit",
    async () => {
      await expectDenied(() =>
        getDocsFromServer(
          query(
            collection(
              outsider.db,
              "users",
              fixture.uid,
              "habitDeletionLocks"
            ),
            limit(10)
          )
        )
      );
    }
  );

  await test(
    "Guest cannot list deletion locks",
    async () => {
      await expectDenied(() =>
        getDocsFromServer(
          collection(
            guest.db,
            "users",
            fixture.uid,
            "habitDeletionLocks"
          )
        )
      );
    }
  );

  await test(
    "Guest cannot query deletion locks with a limit",
    async () => {
      await expectDenied(() =>
        getDocsFromServer(
          query(
            collection(
              guest.db,
              "users",
              fixture.uid,
              "habitDeletionLocks"
            ),
            limit(10)
          )
        )
      );
    }
  );

  /* -------------------------------------------------------
     Locked Habit Mutation Protection
  ------------------------------------------------------- */

  await test(
    "Locked habit cannot be updated",
    async () => {
      await expectDenied(() =>
        updateHabitPair(owner, fixture)
      );
    }
  );

  await test(
    "Locked habit cannot receive a new record",
    async () => {
      const dateKey = "2026-12-03";

      const id = `${fixture.habitId}_${dateKey}`;

      const ref = trackDocument(
        reference(
          owner.db,
          fixture.uid,
          "habitRecords",
          id
        )
      );

      await expectDenied(() =>
        setDoc(
          ref,
          recordData(fixture, {
            id,
            dateKey,
          })
        )
      );
    }
  );

  await test(
    "Locked habit record cannot be updated",
    async () => {
      await expectDenied(() =>
        updateDoc(fixture.recordRef, {
          value: 0,
          version: 2,
          updatedAt: serverTimestamp(),
        })
      );
    }
  );

  await test(
    "Locked habit record cannot be deleted",
    async () => {
      await expectDenied(() =>
        deleteDoc(fixture.recordRef)
      );
    }
  );

  /* -------------------------------------------------------
     Authenticated Deletion API
  ------------------------------------------------------- */

  await test(
    "Unauthenticated deletion API request is denied",
    async () => {
      const response = await deletionRequest(
        null,
        {
          action: "status",
          habitId: fixture.habitId,
        }
      );

      assert.equal(response.status, 401);
    }
  );

  await test(
    "Caller-supplied user ID is rejected",
    async () => {
      const response = await deletionRequest(
        outsider,
        {
          action: "status",
          habitId: fixture.habitId,
          uid: fixture.uid,
        }
      );

      assert.equal(response.status, 400);
    }
  );

  await test(
    "Outsider cannot discover owner's deletion operation",
    async () => {
      const response = await deletionRequest(
        outsider,
        {
          action: "status",
          habitId: fixture.habitId,
        }
      );

      const data = assertApiSuccess(response);

      assert.equal(data.status, "not-found");
    }
  );

  await test(
    "Outsider cannot process owner's deletion",
    async () => {
      const response = await deletionRequest(
        outsider,
        {
          action: "process",
          habitId: fixture.habitId,
          operationId,
          expectedVersion: 1,
        }
      );

      assert.equal(response.body.success, false);
    }
  );

  await test(
    "Owner can retrieve deletion progress",
    async () => {
      const response = await deletionRequest(
        owner,
        {
          action: "status",
          habitId: fixture.habitId,
        }
      );

      const data = assertApiSuccess(response);

      assert.equal(data.status, "in-progress");
      assert.equal(data.lockVersion, 1);

      assert.equal(
        data.progress.operationId,
        operationId
      );
    }
  );

  await test(
    "Premature finalization is rejected",
    async () => {
      const response = await deletionRequest(
        owner,
        {
          action: "finalize",
          habitId: fixture.habitId,
          operationId,
          expectedVersion: 1,
        }
      );

      assert.equal(response.status, 409);
    }
  );

  await test(
    "Incorrect operation ID is rejected",
    async () => {
      const response = await deletionRequest(
        owner,
        {
          action: "process",
          habitId: fixture.habitId,
          operationId: randomUUID(),
          expectedVersion: 1,
        }
      );

      assert.equal(response.status, 409);
    }
  );

  /* -------------------------------------------------------
     Complete Permanent Deletion
  ------------------------------------------------------- */

  await test(
    "Owner can complete bounded permanent deletion",
    async () => {
      let finalized = false;

      for (let step = 0; step < 20; step += 1) {
        const statusResponse =
          await deletionRequest(owner, {
            action: "status",
            habitId: fixture.habitId,
          });

        const status = assertApiSuccess(
          statusResponse
        );

        assert.equal(
          status.status,
          "in-progress"
        );

        if (
          status.progress.phase === "finalizing"
        ) {
          const response =
            await deletionRequest(owner, {
              action: "finalize",
              habitId: fixture.habitId,
              operationId,
              expectedVersion: status.lockVersion,
            });

          const result =
            assertApiSuccess(response);

          assert.equal(
            result.operation,
            "permanent-delete"
          );

          assert.equal(result.deletedRecords, 1);

          assert.equal(result.deletedRevisions, 2);

          assert.equal(
            result.totalDeletedDocuments,
            4
          );

          finalized = true;

          break;
        }

        const response =
          await deletionRequest(owner, {
            action: "process",
            habitId: fixture.habitId,
            operationId,
            expectedVersion: status.lockVersion,
            batchSize: 1,
          });

        assertApiSuccess(response);
      }

      assert.equal(
        finalized,
        true,
        "Deletion did not finalize within 20 steps."
      );
    }
  );

  await test(
    "Permanent deletion leaves no associated documents",
    async () => {
      const habit = await adminDb
        .doc(fixture.habitRef.path)
        .get();

      const lock = await adminDb
        .doc(fixture.lockRef.path)
        .get();

      const records = await adminDb
        .collection(
          `users/${fixture.uid}/habitRecords`
        )
        .where("habitId", "==", fixture.habitId)
        .get();

      const revisions = await adminDb
        .collection(
          `users/${fixture.uid}/habitRevisions`
        )
        .where("habitId", "==", fixture.habitId)
        .get();

      assert.equal(habit.exists, false);
      assert.equal(lock.exists, false);
      assert.equal(records.empty, true);
      assert.equal(revisions.empty, true);
    }
  );

  await test(
    "Deleted habit returns not-found status",
    async () => {
      const response = await deletionRequest(
        owner,
        {
          action: "status",
          habitId: fixture.habitId,
        }
      );

      const data = assertApiSuccess(response);

      assert.equal(data.status, "not-found");
    }
  );
}

/* =========================================================
   Cleanup
========================================================= */

async function cleanup() {
  console.log("\nCleaning up temporary test data...");

  for (const path of testDocuments) {
    try {
      await adminDb.doc(path).delete();
    } catch (error) {
      failed += 1;

      console.error(
        "Document cleanup failed:",
        path,
        error.message
      );
    }
  }

  for (const client of clients) {
    if (client.user) {
      try {
        await deleteUser(client.user);
      } catch (error) {
        failed += 1;

        console.error(
          "Account cleanup failed:",
          error.message
        );
      }
    }

    try {
      await terminate(client.db);
      await deleteApp(client.app);
    } catch (error) {
      failed += 1;

      console.error(
        "Client cleanup failed:",
        error.message
      );
    }
  }

  try {
    await adminDb.terminate();
    await deleteAdminApp(adminApp);
  } catch (error) {
    failed += 1;

    console.error(
      "Admin cleanup failed:",
      error.message
    );
  }
}

/* =========================================================
   Execute
========================================================= */

try {
  await runTests();
} catch (error) {
  failed += 1;

  console.error(
    "\nSecurity test execution failed:",
    error
  );
} finally {
  await cleanup();

  console.log("\n================================");
  console.log("HABITS SECURITY TEST RESULTS");
  console.log("================================");

  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);

  if (failed > 0) {
    console.error("\nSECURITY VERIFICATION FAILED");

    process.exitCode = 1;
  } else {
    console.log("\nALL SECURITY TESTS PASSED");
  }
}