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
  setDoc,
  updateDoc,
  deleteDoc,
  getDocFromServer,
  getDocsFromServer,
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
   Emulator configuration
========================================================= */

const PROJECT_ID = "demo-shangri-la";
const FIRESTORE_HOST = "127.0.0.1";
const AUTH_PORT = Number(process.env.GOALS_TEST_AUTH_PORT ?? 9099);
const FIRESTORE_PORT = Number(process.env.GOALS_TEST_FIRESTORE_PORT ?? 8085);
const AUTH_URL = `http://${FIRESTORE_HOST}:${AUTH_PORT}`;

process.env.FIRESTORE_EMULATOR_HOST =
  `${FIRESTORE_HOST}:${FIRESTORE_PORT}`;

process.env.FIREBASE_AUTH_EMULATOR_HOST =
  `${FIRESTORE_HOST}:${AUTH_PORT}`;

const runId = randomUUID();

const adminApp = initializeAdminApp(
  { projectId: PROJECT_ID },
  `goals-security-${runId}`,
);

const adminDb = getAdminFirestore(adminApp);

const clients = [];
const testDocuments = new Set();

let passed = 0;
let failed = 0;

/* =========================================================
   Clients and test helpers
========================================================= */

function createClient(name) {
  const app = initializeApp(
    {
      apiKey: "demo-api-key",
      projectId: PROJECT_ID,
      authDomain: `${PROJECT_ID}.firebaseapp.com`,
    },
    `${name}-${runId}`,
  );

  const auth = getAuth(app);

  connectAuthEmulator(auth, AUTH_URL, {
    disableWarnings: true,
  });

  const db = getFirestore(app);

  connectFirestoreEmulator(
    db,
    FIRESTORE_HOST,
    FIRESTORE_PORT,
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
      `Test-${randomUUID()}`,
    );

  client.user = credentials.user;

  return client;
}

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
  await assert.rejects(callback, (error) => {
    assert.equal(
      error.code,
      "permission-denied",
      `Expected permission-denied, received ${error.code}`,
    );

    return true;
  });
}

function track(ref) {
  testDocuments.add(ref.path);
  return ref;
}

function goalRef(db, uid, id) {
  return track(
    doc(db, "users", uid, "goals", id),
  );
}

function childRef(
  db,
  uid,
  goalId,
  collectionName,
  id,
) {
  return track(
    doc(
      db,
      "users",
      uid,
      "goals",
      goalId,
      collectionName,
      id,
    ),
  );
}

function now() {
  return new Date().toISOString();
}

function dateKey() {
  return now().slice(0, 10);
}

async function read(ref) {
  const snapshot = await getDocFromServer(ref);

  assert.equal(snapshot.exists(), true);

  return snapshot.data();
}

async function seed(ref, data) {
  await adminDb.doc(ref.path).set(data);
}

async function atomicWrite(db, writes) {
  const batch = writeBatch(db);

  for (const [ref, data] of writes) {
    batch.set(ref, data);
  }

  await batch.commit();
}

/* =========================================================
   Security rule fixtures
========================================================= */

function makeGoal(uid, id, overrides = {}) {
  const timestamp = now();
  const dateKey = timestamp.slice(0, 10);

  return {
    id,
    userId: uid,
    title: "Security test goal",
    status: "active",
    lifecycleDates: {
      firstActivatedAt: timestamp,
      firstActivationDateKey: dateKey,
      statusChangedAt: timestamp,
      statusChangedDateKey: dateKey,
      activeSince: timestamp,
    },
    associations: {
      visionIds: [],
      valueIds: [],
      aspirationIds: [],
      tags: [],
    },
    isFavorite: false,
    isPinned: false,
    order: 0,

    measurement: {
      type: "completion",
    },

    planning: {
      type: "open_ended",
      linearPacingEnabled: false,
    },

    measurementProjection: {
      status: "ready",
      goalId: id,
      measurementRevision: 1,
      historyVersion: 1,
      state: { type: "completion", isComplete: false },
      latestEffectiveRecordId: null,
      calculatedAt: timestamp,
    },

    version: 1,
    configurationRevision: 1,
    measurementRevision: 1,
    planningRevision: 1,
    structuralVersion: 1,
    historyVersion: 1,

    createdAt: timestamp,
    updatedAt: timestamp,

    ...overrides,
  };
}

function advanceGoal(goal, overrides = {}) {
  return {
    ...goal,
    version: goal.version + 1,
    updatedAt: now(),
    ...overrides,
  };
}

function makeMilestone(uid, goalId, id) {
  const timestamp = now();

  return {
    id,
    userId: uid,
    goalId,
    title: "Test milestone",
    status: "not_started",
    dependencyIds: [],
    version: 1,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function makeAction(uid, goalId, id) {
  const timestamp = now();

  return {
    id,
    userId: uid,
    goalId,
    title: "Test action",
    status: "pending",
    isRequired: true,
    version: 1,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function makeRecord(uid, goalId, id) {
  const timestamp = now();

  return {
    id,
    userId: uid,
    goalId,
    operationId: randomUUID(),
    sequence: 1,
    version: 1,
    measurementRevision: 1,
    currentRevision: 1,
    effectiveDateKey: dateKey(),

    operation: {
      type: "set_value",
      value: 100,
    },

    status: "effective",
    recordedAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function makeProgressRevision(
  record,
  id,
  revisionType = "original",
) {
  return {
    id,
    userId: record.userId,
    goalId: record.goalId,
    recordId: record.id,

    operationId:
      revisionType === "original"
        ? record.operationId
        : randomUUID(),

    revision: record.currentRevision,
    revisionType,
    measurementRevision: record.measurementRevision,
    effectiveDateKey: record.effectiveDateKey,
    operation: record.operation,
    status: record.status,
    createdAt: record.updatedAt,
  };
}

function makeHistoryEvent(goal, id) {
  return {
    id,
    userId: goal.userId,
    goalId: goal.id,
    operationId: randomUUID(),
    sequence: goal.version,
    effectiveDateKey: dateKey(),
    recordedAt: goal.updatedAt,
    type: "goal_created",
    category: "creation",
    configurationRevision: goal.configurationRevision,
    measurementRevision: goal.measurementRevision,
    planningRevision: goal.planningRevision,
    structuralVersion: goal.structuralVersion,
    historyVersion: goal.historyVersion,
  };
}

const revisionCollections = {
  configurationRevisions: "configurationRevision",
  measurementRevisions: "measurementRevision",
  planningRevisions: "planningRevision",
  structuralRevisions: "structuralVersion",
};

function makeCommitRevision(goal, collection) {
  const snapshot = {
    configurationRevisions: {
      type: "configuration",
      title: goal.title,
      associations: goal.associations,
      measurementRevision: goal.measurementRevision,
      planningRevision: goal.planningRevision,
      structuralVersion: goal.structuralVersion,
    },
    measurementRevisions: { type: "measurement", configuration: goal.measurement },
    planningRevisions: { type: "planning", configuration: goal.planning },
    structuralRevisions: {
      type: "structure", structuralVersion: goal.structuralVersion, milestones: [], actions: [],
    },
  };
  return {
    id: `revision-${goal.version}`,
    userId: goal.userId,
    goalId: goal.id,
    revision: goal[revisionCollections[collection]],
    createdAt: goal.updatedAt,
    ...snapshot[collection],
  };
}

function historyWrite(db, next) {
  const id = `event-${next.version}`;
  return [
    childRef(db, next.userId, next.id, "historyEvents", id),
    makeHistoryEvent(next, id),
  ];
}

const childCollections = [
  "reflections",
  "checkIns",
  "reviews",
  "milestones",
  "actions",
  "configurationRevisions",
  "measurementRevisions",
  "planningRevisions",
  "structuralRevisions",
  "progressRecords",
  "progressRevisions",
  "historyEvents",
  "derivationEvidence",
  "progressText",
];

const immutableCollections = [
  ...Object.keys(revisionCollections),
  "progressRevisions",
  "historyEvents",
  "derivationEvidence",
  "progressText",
];

/* =========================================================
   Security tests
========================================================= */

async function runTests() {
  const owner = await createTestUser("goals-owner");
  const outsider = await createTestUser("goals-outsider");
  const anonymous = createClient("goals-anonymous");

  const uid = owner.user.uid;
  const goalId = randomUUID();

  const root = goalRef(owner.db, uid, goalId);
  const originalGoal = makeGoal(uid, goalId);

  /* -----------------------------------------------------
     Root creation and access
  ----------------------------------------------------- */

  await test("Owner can create goal and initial history", async () => {
    const writes = [[root, originalGoal]];

    for (const name of Object.keys(revisionCollections)) {
      const revision = makeCommitRevision(originalGoal, name);
      writes.push([childRef(owner.db, uid, goalId, name, revision.id), revision]);
    }
    writes.push(historyWrite(owner.db, originalGoal));

    await atomicWrite(owner.db, writes);

    assert.equal((await read(root)).version, 1);
  });

  await test("Owner can read goal", async () => {
    assert.equal((await read(root)).userId, uid);
  });

  await test("Owner can list goals", async () => {
    const result = await getDocsFromServer(
      collection(owner.db, "users", uid, "goals"),
    );

    assert.equal(
      result.docs.some((item) => item.id === goalId),
      true,
    );
  });

  await test("Anonymous goal read denied", async () => {
    await expectDenied(() =>
      getDocFromServer(
        goalRef(anonymous.db, uid, goalId),
      ),
    );
  });

  await test("Cross-account goal read denied", async () => {
    await expectDenied(() =>
      getDocFromServer(
        goalRef(outsider.db, uid, goalId),
      ),
    );
  });

  await test("Cross-account goal list denied", async () => {
    await expectDenied(() =>
      getDocsFromServer(
        collection(
          outsider.db,
          "users",
          uid,
          "goals",
        ),
      ),
    );
  });

  await test("Cross-account goal creation denied", async () => {
    const id = randomUUID();

    await expectDenied(() =>
      setDoc(
        goalRef(outsider.db, uid, id),
        makeGoal(uid, id),
      ),
    );
  });

  await test("Forged goal ownership denied", async () => {
    const id = randomUUID();

    await expectDenied(() =>
      setDoc(
        goalRef(owner.db, uid, id),
        makeGoal(outsider.user.uid, id),
      ),
    );
  });

  await test("Invalid initial version denied", async () => {
    const id = randomUUID();

    await expectDenied(() =>
      setDoc(
        goalRef(owner.db, uid, id),
        makeGoal(uid, id, { version: 2 }),
      ),
    );
  });

  await test("Unknown goal fields are denied", async () => {
    const id = randomUUID();
    await expectDenied(() =>
      setDoc(
        goalRef(owner.db, uid, id),
        makeGoal(uid, id, { unexpectedField: true }),
      ),
    );
  });

  await test("Malformed goal associations are denied", async () => {
    const id = randomUUID();
    const goal = makeGoal(uid, id);
    await expectDenied(() =>
      setDoc(goalRef(owner.db, uid, id), {
        ...goal,
        associations: { ...goal.associations, visionIds: {} },
      }),
    );
  });

  await test("A new category link must resolve in the owner's collection", async () => {
    const id = randomUUID();
    const goal = makeGoal(uid, id);
    await expectDenied(() =>
      setDoc(goalRef(owner.db, uid, id), {
        ...goal,
        associations: { ...goal.associations, categoryId: randomUUID() },
      }),
    );
  });

  /* -----------------------------------------------------
     Root updates
  ----------------------------------------------------- */

  await test("Sequential goal update accepted", async () => {
    const goal = await read(root);
    const next = advanceGoal(goal, { isFavorite: true });
    await setDoc(root, next);
  });

  await test("A goal cannot transition back to not started", async () => {
    const goal = await read(root);
    const next = advanceGoal(goal, { status: "not_started" });
    const lifecycleDates = { ...goal.lifecycleDates };
    delete lifecycleDates.activeSince;
    await expectDenied(() =>
      setDoc(root, {
        ...next,
        historyVersion: goal.historyVersion + 1,
        lifecycleDates: {
          ...lifecycleDates,
          statusChangedAt: next.updatedAt,
          statusChangedDateKey: next.updatedAt.slice(0, 10),
        },
      }),
    );
  });

  await test("A lifecycle update without its matching history event is denied", async () => {
    const goal = await read(root);
    const next = advanceGoal(goal, { status: "paused", historyVersion: goal.historyVersion + 1 });
    const lifecycleDates = {
      ...goal.lifecycleDates,
      statusChangedAt: next.updatedAt,
      statusChangedDateKey: next.updatedAt.slice(0, 10),
      pausedSince: next.updatedAt,
    };
    delete lifecycleDates.activeSince;

    await expectDenied(() => setDoc(root, { ...next, lifecycleDates }));
    assert.equal((await read(root)).version, goal.version);
  });

  await test("Stale goal version denied", async () => {
    const goal = await read(root);

    await expectDenied(() =>
      setDoc(root, {
        ...goal,
        title: "Stale update",
        updatedAt: now(),
      }),
    );
  });

  await test("Skipped goal version denied", async () => {
    const goal = await read(root);

    await expectDenied(() =>
      setDoc(root, {
        ...goal,
        version: goal.version + 2,
        updatedAt: now(),
      }),
    );
  });

  await test("Goal ownership mutation denied", async () => {
    const goal = await read(root);

    await expectDenied(() =>
      setDoc(
        root,
        advanceGoal(goal, {
          userId: outsider.user.uid,
        }),
      ),
    );
  });

  await test("Goal creation timestamp mutation denied", async () => {
    const goal = await read(root);

    await expectDenied(() =>
      setDoc(
        root,
        advanceGoal(goal, {
          createdAt: "2000-01-01T00:00:00.000Z",
        }),
      ),
    );
  });

  await test("History counter regression denied", async () => {
    const goal = await read(root);

    await expectDenied(() =>
      setDoc(
        root,
        advanceGoal(goal, {
          historyVersion: goal.historyVersion - 1,
        }),
      ),
    );
  });

  await test("History counter jump denied", async () => {
    const goal = await read(root);

    await expectDenied(() =>
      setDoc(
        root,
        advanceGoal(goal, {
          historyVersion: goal.historyVersion + 2,
        }),
      ),
    );
  });

  await test("Cross-account goal update denied", async () => {
    const goal = await read(root);

    await expectDenied(() =>
      setDoc(
        goalRef(outsider.db, uid, goalId),
        advanceGoal(goal),
      ),
    );
  });

  /* -----------------------------------------------------
     Milestones and actions
  ----------------------------------------------------- */

  const milestoneId = randomUUID();
  const actionId = randomUUID();

  const milestone = childRef(
    owner.db,
    uid,
    goalId,
    "milestones",
    milestoneId,
  );

  const action = childRef(
    owner.db,
    uid,
    goalId,
    "actions",
    actionId,
  );

  await test("Independent milestone creation denied", async () => {
    await expectDenied(() =>
      setDoc(
        milestone,
        makeMilestone(uid, goalId, milestoneId),
      ),
    );
  });

  await test("Atomic milestone creation accepted", async () => {
    const goal = await read(root);

    await atomicWrite(owner.db, [
      [root, advanceGoal(goal)],
      [
        milestone,
        makeMilestone(uid, goalId, milestoneId),
      ],
    ]);
  });

  await test("Independent action creation denied", async () => {
    await expectDenied(() =>
      setDoc(
        action,
        makeAction(uid, goalId, actionId),
      ),
    );
  });

  await test("Atomic action creation accepted", async () => {
    const goal = await read(root);

    await atomicWrite(owner.db, [
      [root, advanceGoal(goal)],
      [action, makeAction(uid, goalId, actionId)],
    ]);
  });

  await test("Atomic action creation rejects a missing milestone link", async () => {
    const goal = await read(root);
    const id = randomUUID();
    const linkedAction = childRef(owner.db, uid, goalId, "actions", id);

    await expectDenied(() => atomicWrite(owner.db, [
      [root, advanceGoal(goal)],
      [linkedAction, { ...makeAction(uid, goalId, id), milestoneId: randomUUID() }],
    ]));
    assert.equal((await read(root)).version, goal.version);
  });

  await test("Atomic milestone update accepted", async () => {
    const goal = await read(root);
    const previous = await read(milestone);

    await atomicWrite(owner.db, [
      [root, advanceGoal(goal)],
      [
        milestone,
        {
          ...previous,
          title: "Updated milestone",
          version: previous.version + 1,
          updatedAt: now(),
        },
      ],
    ]);
  });

  await test("Independent action update denied", async () => {
    const previous = await read(action);

    await expectDenied(() =>
      updateDoc(action, {
        status: "completed",
        version: previous.version + 1,
        updatedAt: now(),
      }),
    );
  });

  await test("Stale milestone update denied atomically", async () => {
    const goal = await read(root);
    const previous = await read(milestone);

    await expectDenied(() =>
      atomicWrite(owner.db, [
        [root, advanceGoal(goal)],
        [
          milestone,
          {
            ...previous,
            title: "Stale milestone",
            updatedAt: now(),
          },
        ],
      ]),
    );

    assert.equal(
      (await read(root)).version,
      goal.version,
    );
  });

  await test("Forged child goal identity denied", async () => {
    const goal = await read(root);
    const id = randomUUID();

    await expectDenied(() =>
      atomicWrite(owner.db, [
        [root, advanceGoal(goal)],
        [
          childRef(
            owner.db,
            uid,
            goalId,
            "actions",
            id,
          ),
          makeAction(uid, "different-goal", id),
        ],
      ]),
    );
  });

  await test("Orphan milestone creation denied", async () => {
    const missingGoalId = randomUUID();
    const id = randomUUID();

    await expectDenied(() =>
      setDoc(
        childRef(
          owner.db,
          uid,
          missingGoalId,
          "milestones",
          id,
        ),
        makeMilestone(uid, missingGoalId, id),
      ),
    );
  });

  /* -----------------------------------------------------
     Progress records and revisions
  ----------------------------------------------------- */

  const recordId = randomUUID();

  const recordReference = childRef(
    owner.db,
    uid,
    goalId,
    "progressRecords",
    recordId,
  );

  const initialRecord = makeRecord(
    uid,
    goalId,
    recordId,
  );

  await test("Independent progress creation denied", async () => {
    await expectDenied(() =>
      setDoc(recordReference, initialRecord),
    );
  });

  await test("Atomic progress and revision creation accepted", async () => {
    const goal = await read(root);
    const revisionId = randomUUID();

    const nextGoal = advanceGoal(goal, { historyVersion: goal.historyVersion + 1 });
    await atomicWrite(owner.db, [
      [root, nextGoal],
      historyWrite(owner.db, nextGoal),
      [recordReference, initialRecord],
      [
        childRef(
          owner.db,
          uid,
          goalId,
          "progressRevisions",
          revisionId,
        ),
        makeProgressRevision(
          initialRecord,
          revisionId,
        ),
      ],
    ]);
  });

  await test("Check-in links must point to a progress record from the same goal", async () => {
    const goal = await read(root);
    const next = advanceGoal(goal);
    const id = randomUUID();
    const reference = childRef(owner.db, uid, goalId, "checkIns", id);
    const entry = {
      id, userId: uid, goalId, version: 1, dateKey: dateKey(), progressRating: 4,
      createdAt: next.updatedAt, updatedAt: next.updatedAt,
    };
    await expectDenied(() => atomicWrite(owner.db, [
      [root, next],
      [reference, { ...entry, progressRecordId: randomUUID() }],
    ]));
    await atomicWrite(owner.db, [
      [root, next],
      [reference, { ...entry, progressRecordId: recordId }],
    ]);
    assert.equal((await read(reference)).progressRecordId, recordId);
  });

  await test("Independent progress correction denied", async () => {
    const record = await read(recordReference);

    await expectDenied(() =>
      updateDoc(recordReference, {
        version: record.version + 1,
        currentRevision: record.currentRevision + 1,
        updatedAt: now(),
        operation: {
          type: "set_value",
          value: 200,
        },
      }),
    );
  });

  async function mutateProgress(
    revisionType,
    changes,
  ) {
    const goal = await read(root);
    const record = await read(recordReference);
    const timestamp = now();

    const next = {
      ...record,
      ...changes,
      version: record.version + 1,
      currentRevision: record.currentRevision + 1,
      updatedAt: timestamp,
    };

    if (revisionType === "void") {
      next.voidedAt = timestamp;
    }

    if (revisionType === "restore") {
      delete next.voidedAt;
    }

    const revisionId = randomUUID();

    const nextGoal = advanceGoal(goal, { historyVersion: goal.historyVersion + 1 });
    await atomicWrite(owner.db, [
      [root, nextGoal],
      historyWrite(owner.db, nextGoal),
      [recordReference, next],
      [
        childRef(
          owner.db,
          uid,
          goalId,
          "progressRevisions",
          revisionId,
        ),
        makeProgressRevision(
          next,
          revisionId,
          revisionType,
        ),
      ],
    ]);

    return next;
  }

  await test("Atomic progress correction accepted", async () => {
    const record = await mutateProgress(
      "correction",
      {
        operation: {
          type: "set_value",
          value: 200,
        },
      },
    );

    assert.equal(record.operation.value, 200);
  });

  await test("Atomic progress void accepted", async () => {
    const record = await mutateProgress(
      "void",
      { status: "voided" },
    );

    assert.equal(record.status, "voided");
  });

  await test("Atomic progress restore accepted", async () => {
    const record = await mutateProgress(
      "restore",
      { status: "effective" },
    );

    assert.equal(record.status, "effective");
    assert.equal("voidedAt" in record, false);
  });

  await test("Progress measurement identity mutation denied", async () => {
    const goal = await read(root);
    const record = await read(recordReference);

    await expectDenied(() =>
      atomicWrite(owner.db, [
        [
          root,
          advanceGoal(goal, {
            historyVersion: goal.historyVersion + 1,
          }),
        ],
        [
          recordReference,
          {
            ...record,
            version: record.version + 1,
            currentRevision: record.currentRevision + 1,
            measurementRevision:
              record.measurementRevision + 1,
            updatedAt: now(),
          },
        ],
      ]),
    );
  });

  await test("Orphan progress revision denied", async () => {
    const goal = await read(root);
    const revisionId = randomUUID();

    const missingRecord = makeRecord(
      uid,
      goalId,
      randomUUID(),
    );

    await expectDenied(() =>
      atomicWrite(owner.db, [
        [
          root,
          advanceGoal(goal, {
            historyVersion: goal.historyVersion + 1,
          }),
        ],
        [
          childRef(
            owner.db,
            uid,
            goalId,
            "progressRevisions",
            revisionId,
          ),
          makeProgressRevision(
            missingRecord,
            revisionId,
          ),
        ],
      ]),
    );
  });

  /* -----------------------------------------------------
     Historical revisions and text
  ----------------------------------------------------- */

  for (const [name, field] of Object.entries(revisionCollections)) {
    await test(`${name}: counter advance requires matching history`, async () => {
      const goal = await read(root);
      const next = advanceGoal(goal, {
        configurationRevision: goal.configurationRevision + 1,
        [field]: goal[field] + 1,
      });
      const config = makeCommitRevision(next, "configurationRevisions");
      const writes = [[root, next]];
      if (field !== "configurationRevision") {
        writes.push([
          childRef(owner.db, uid, goalId, "configurationRevisions", config.id),
          config,
        ]);
      }
      await expectDenied(() => atomicWrite(owner.db, writes));

      const revision = makeCommitRevision(next, name);
      const reference = childRef(owner.db, uid, goalId, name, revision.id);
      await expectDenied(() => atomicWrite(owner.db, [
        ...writes, [reference, { ...revision, revision: goal[field] }],
      ]));

      await atomicWrite(owner.db, [...writes, [reference, revision]]);
      assert.equal((await read(root))[field], next[field]);
    });
  }

  await test("Configuration edits require a revision even if the counter is unchanged", async () => {
    const goal = await read(root);
    await expectDenied(() => setDoc(root, advanceGoal(goal, { title: "Untracked title" })));
  });

  await test("Changed projections must match goal identity, counters, and measurement type", async () => {
    const goal = await read(root);
    const projection = {
      ...goal.measurementProjection,
      measurementRevision: goal.measurementRevision,
      historyVersion: goal.historyVersion,
    };
    for (const invalid of [
      { goalId: "another-goal" },
      { historyVersion: goal.historyVersion + 1 },
      { state: { type: "percentage", currentPercentage: 0 } },
    ]) {
      await expectDenied(() => setDoc(root, advanceGoal(goal, {
        measurementProjection: { ...projection, ...invalid },
      })));
    }
    assert.deepEqual((await read(root)).measurementProjection, goal.measurementProjection);
  });

  await test("Root creation requires initial history", async () => {
    const id = randomUUID();
    await expectDenied(() => setDoc(goalRef(owner.db, uid, id), makeGoal(uid, id)));
  });

  await test("Malformed measurement and planning configurations are rejected", async () => {
    const goal = await read(root);
    for (const changes of [
      {
        measurement: { type: "percentage", startingPercentage: 10_001 },
        measurementRevision: goal.measurementRevision + 1,
      },
      {
        measurement: { type: "milestone", weightingMode: "unsupported" },
        measurementRevision: goal.measurementRevision + 1,
      },
      {
        planning: {
          type: "daily", linearPacingEnabled: false,
          periodStartDate: "2026-01-01", periodEndDate: "2026-01-02",
        },
        planningRevision: goal.planningRevision + 1,
      },
    ]) {
      const next = advanceGoal(goal, {
        ...changes, configurationRevision: goal.configurationRevision + 1,
      });
      const names = [
        "configurationRevisions",
        changes.measurement ? "measurementRevisions" : "planningRevisions",
      ];
      await expectDenied(() => atomicWrite(owner.db, [
        [root, next],
        ...names.map((name) => {
          const revision = makeCommitRevision(next, name);
          return [childRef(owner.db, uid, goalId, name, revision.id), revision];
        }),
      ]));
    }
    assert.equal((await read(root)).version, goal.version);
  });

  await test("History messages reject inconsistent event categories", async () => {
    const goal = await read(root);
    const next = advanceGoal(goal, { historyVersion: goal.historyVersion + 1 });
    const [reference, event] = historyWrite(owner.db, next);
    await expectDenied(() => atomicWrite(owner.db, [
      [root, next],
      [reference, { ...event, type: "progress_recorded", category: "reflection" }],
    ]));
    assert.equal((await read(root)).version, goal.version);
  });

  await test("History version advance without an event is denied", async () => {
    const goal = await read(root);
    await expectDenied(() =>
      setDoc(root, advanceGoal(goal, { historyVersion: goal.historyVersion + 1 })),
    );
  });

  await test("Independent historical event creation denied", async () => {
    const goal = await read(root);
    const id = randomUUID();

    await expectDenied(() =>
      setDoc(
        childRef(
          owner.db,
          uid,
          goalId,
          "historyEvents",
          id,
        ),
        makeHistoryEvent(goal, id),
      ),
    );
  });

  await test("Atomic historical event creation accepted", async () => {
    const goal = await read(root);
    const next = advanceGoal(goal);
    const id = randomUUID();

    await atomicWrite(owner.db, [
      [root, next],
      [
        childRef(
          owner.db,
          uid,
          goalId,
          "historyEvents",
          id,
        ),
        makeHistoryEvent(next, id),
      ],
    ]);
  });

  await test("Atomic derivation evidence creation accepted", async () => {
    const goal = await read(root);
    const id = randomUUID();

    const next = advanceGoal(goal, {
      historyVersion: goal.historyVersion + 1,
    });

    await atomicWrite(owner.db, [
      [root, next],
      historyWrite(owner.db, next),
      [
        childRef(
          owner.db,
          uid,
          goalId,
          "derivationEvidence",
          id,
        ),
        {
          id,
          userId: uid,
          goalId,
          measurementRevision:
            next.measurementRevision,
          structuralRevision: {},
          completionEvidence: [],
        },
      ],
    ]);
  });

  await test("Atomic progress text creation accepted", async () => {
    const goal = await read(root);
    const id = randomUUID();

    const nextGoal = advanceGoal(goal, { historyVersion: goal.historyVersion + 1 });
    await atomicWrite(owner.db, [
      [root, nextGoal],
      historyWrite(owner.db, nextGoal),
      [
        childRef(
          owner.db,
          uid,
          goalId,
          "progressText",
          id,
        ),
        {
          id,
          userId: uid,
          goalId,
          recordId,
          operationId: randomUUID(),
          type: "notes",
          text: "Security test note",
          createdAt: now(),
        },
      ],
    ]);
  });

  /* -----------------------------------------------------
     Collection-wide access isolation
  ----------------------------------------------------- */

  for (const name of childCollections) {
    const id = `isolation-${randomUUID()}`;

    const ref = childRef(
      owner.db,
      uid,
      goalId,
      name,
      id,
    );

    // Admin-seeded fixture isolates access-control testing
    // from the collection's document validation rules.
    await seed(ref, {
      id,
      userId: uid,
      goalId,
      testFixture: true,
    });

    await test(`${name}: owner read accepted`, async () => {
      assert.equal((await read(ref)).userId, uid);
    });

    await test(`${name}: owner list accepted`, async () => {
      const result = await getDocsFromServer(
        collection(
          owner.db,
          "users",
          uid,
          "goals",
          goalId,
          name,
        ),
      );

      assert.equal(
        result.docs.some((item) => item.id === id),
        true,
      );
    });

    await test(`${name}: anonymous read denied`, async () => {
      await expectDenied(() =>
        getDocFromServer(
          childRef(
            anonymous.db,
            uid,
            goalId,
            name,
            id,
          ),
        ),
      );
    });

    await test(`${name}: cross-account read denied`, async () => {
      await expectDenied(() =>
        getDocFromServer(
          childRef(
            outsider.db,
            uid,
            goalId,
            name,
            id,
          ),
        ),
      );
    });

    await test(`${name}: cross-account list denied`, async () => {
      await expectDenied(() =>
        getDocsFromServer(
          collection(
            outsider.db,
            "users",
            uid,
            "goals",
            goalId,
            name,
          ),
        ),
      );
    });

    await test(`${name}: cross-account write denied`, async () => {
      const forgedId = randomUUID();

      await expectDenied(() =>
        setDoc(
          childRef(
            outsider.db,
            uid,
            goalId,
            name,
            forgedId,
          ),
          {
            id: forgedId,
            userId: uid,
            goalId,
          },
        ),
      );
    });

    await test(`${name}: permanent deletion denied`, async () => {
      await expectDenied(() => deleteDoc(ref));
    });

    if (immutableCollections.includes(name)) {
      await test(`${name}: immutable update denied`, async () => {
        await expectDenied(() =>
          updateDoc(ref, {
            testFixture: false,
          }),
        );
      });
    }
  }

  /* -----------------------------------------------------
     Archival and unsupported collections
  ----------------------------------------------------- */

  await test("Goal archival accepted", async () => {
    const goal = await read(root);

    await setDoc(
      root,
      advanceGoal(goal, {
        archivedAt: now(),
      }),
    );
  });

  await test("Archived goal child mutation denied", async () => {
    const goal = await read(root);
    const previous = await read(action);

    await expectDenied(() =>
      atomicWrite(owner.db, [
        [root, advanceGoal(goal)],
        [
          action,
          {
            ...previous,
            status: "completed",
            version: previous.version + 1,
            updatedAt: now(),
          },
        ],
      ]),
    );
  });

  await test("Archived goal content cannot be edited", async () => {
    const goal = await read(root);
    await expectDenied(() =>
      setDoc(root, advanceGoal(goal, { title: "Changed while archived" })),
    );
  });

  await test("Archived goal restoration accepted", async () => {
    const goal = await read(root);
    const next = advanceGoal(goal);

    delete next.archivedAt;

    await setDoc(root, next);

    assert.equal(
      "archivedAt" in (await read(root)),
      false,
    );
  });

  await test("Unknown child collection write denied", async () => {
    const id = randomUUID();

    await expectDenied(() =>
      setDoc(
        childRef(
          owner.db,
          uid,
          goalId,
          "unsupportedCollection",
          id,
        ),
        {
          id,
          userId: uid,
          goalId,
        },
      ),
    );
  });

  await test("Unknown child collection read denied", async () => {
    await expectDenied(() =>
      getDocFromServer(
        childRef(
          owner.db,
          uid,
          goalId,
          "unsupportedCollection",
          randomUUID(),
        ),
      ),
    );
  });

  await test("Permanent goal deletion denied", async () => {
    await expectDenied(() => deleteDoc(root));
  });

  const organizationExamples = {
    goalCategories: { name: "Health" },
    goalVisions: { title: "Future", statement: "Build a steady routine." },
    goalValues: { name: "Care", meaning: "Make time for wellbeing." },
    goalAspirations: { title: "Outdoor time" },
  };

  for (const [kind, fields] of Object.entries(organizationExamples)) {
    const id = randomUUID();
    const timestamp = now();
    const organizationRef = (db) => track(doc(db, "users", uid, kind, id));
    const item = {
      ...fields, userId: uid, id, order: 0, version: 1,
      createdAt: timestamp, updatedAt: timestamp,
    };

    await test(`${kind}: owner creation and read accepted`, async () => {
      const orderRef = track(doc(owner.db, "users", uid, "goalOrganizationOrder", kind));
      await expectDenied(() => setDoc(organizationRef(owner.db), item));
      await atomicWrite(owner.db, [
        [organizationRef(owner.db), item],
        [orderRef, { version: 1, nextOrder: 1 }],
      ]);
      assert.equal((await read(organizationRef(owner.db))).id, id);
    });

    await test(`${kind}: anonymous and cross-account access denied`, async () => {
      await expectDenied(() => getDocFromServer(organizationRef(anonymous.db)));
      await expectDenied(() => getDocFromServer(organizationRef(outsider.db)));
      await expectDenied(() => setDoc(organizationRef(outsider.db), {
        ...item, version: 2, order: 1, updatedAt: now(),
      }));
    });

    await test(`${kind}: invalid organization updates denied`, async () => {
      await expectDenied(() => setDoc(organizationRef(owner.db), {
        ...item, version: 3, updatedAt: now(),
      }));
      await expectDenied(() => setDoc(organizationRef(owner.db), {
        ...item, version: 2, updatedAt: now(), unexpectedField: true,
      }));
      assert.equal((await read(organizationRef(owner.db))).version, 1);
    });
  }

  const definitionId = randomUUID();
  const definitionRef = (db) => track(doc(db, "users", uid, "goalRecurringDefinitions", definitionId));
  const revisionRef = track(doc(definitionRef(owner.db), "revisions", "revision-1"));
  const recordedAt = now();
  const fixture = makeGoal(uid, goalId);
  const recurringDefinition = {
    id: definitionId,
    userId: uid,
    version: 1,
    definitionRevision: 1,
    createdAt: recordedAt,
    updatedAt: recordedAt,
    configuration: { frequency: "daily", startDateKey: dateKey(), enabled: true },
    template: {
      title: "Recurring activity",
      measurement: fixture.measurement,
      planning: fixture.planning,
      associations: fixture.associations,
      isFavorite: false,
      isPinned: false,
      startImmediately: false,
    },
  };

  await test("Recurring definition and initial revision must be created together", async () => {
    await expectDenied(() => setDoc(definitionRef(owner.db), recurringDefinition));
    await atomicWrite(owner.db, [
      [definitionRef(owner.db), recurringDefinition],
      [revisionRef, {
        id: "revision-1",
        userId: uid,
        definitionId,
        definitionRevision: 1,
        recordedAt,
        configuration: recurringDefinition.configuration,
        template: recurringDefinition.template,
      }],
    ]);
    assert.equal((await read(definitionRef(owner.db))).definitionRevision, 1);
  });

  await test("Recurring occurrence and goal planning must describe the same period", async () => {
    const period = recurringDefinition.configuration.startDateKey;
    const generationId = randomUUID();
    const generated = makeGoal(uid, generationId, {
      title: recurringDefinition.template.title,
      planning: {
        type: "custom", linearPacingEnabled: false,
        periodStartDate: "2020-01-01", periodEndDate: "2020-01-01",
        plannedStartDate: "2020-01-01", targetDate: "2020-01-01",
      },
    });
    const target = goalRef(owner.db, uid, generationId);
    const occurrenceId = `occurrence-${period}`;
    const occurrence = track(doc(definitionRef(owner.db), "occurrences", occurrenceId));
    await expectDenied(() => atomicWrite(owner.db, [
      [target, generated],
      ...Object.keys(revisionCollections).map((name) => {
        const revision = makeCommitRevision(generated, name);
        return [childRef(owner.db, uid, generationId, name, revision.id), revision];
      }),
      historyWrite(owner.db, generated),
      [occurrence, {
        id: occurrenceId, userId: uid, goalId: generationId, generatedAt: generated.createdAt,
        provenance: {
          definitionId, definitionRevision: 1,
          periodStartDateKey: period, periodEndDateKey: period,
        },
      }],
    ]));
    assert.equal((await getDocFromServer(target)).exists(), false);
  });

  await test("Recurring definitions are isolated by account", async () => {
    await expectDenied(() => getDocFromServer(definitionRef(anonymous.db)));
    await expectDenied(() => getDocFromServer(definitionRef(outsider.db)));
    await expectDenied(() => deleteDoc(definitionRef(outsider.db)));
  });

  await test("Recurring definition revisions are immutable", async () => {
    await expectDenied(() => updateDoc(revisionRef, { recordedAt: now() }));
    await expectDenied(() => deleteDoc(revisionRef));
  });
}

/* =========================================================
   Cleanup
========================================================= */

async function cleanup() {
  console.log("\nCleaning up temporary test data...");

  const paths = [...testDocuments].sort(
    (a, b) => b.split("/").length - a.split("/").length,
  );

  for (const path of paths) {
    try {
      await adminDb.doc(path).delete();
    } catch (error) {
      failed += 1;
      console.error(
        "Document cleanup failed:",
        path,
        error.message,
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
          error.message,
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
        error.message,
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
      error.message,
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
    error,
  );
} finally {
  await cleanup();

  console.log("\n================================");
  console.log("GOALS SECURITY TEST RESULTS");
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
