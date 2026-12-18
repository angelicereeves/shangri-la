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
  orderBy,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocFromServer,
  getDocsFromServer,
  serverTimestamp,
  Timestamp,
  terminate,
} from "firebase/firestore";

/* =========================================================
   Isolated emulator configuration
========================================================= */

const PROJECT_ID = "demo-shangri-la";

const AUTH_PORT = Number(process.env.JOURNAL_TEST_AUTH_PORT);
const AUTH_URL = `http://127.0.0.1:${AUTH_PORT}`;

const FIRESTORE_HOST = "127.0.0.1";

const FIRESTORE_PORT = Number(process.env.JOURNAL_TEST_FIRESTORE_PORT);
for (const port of [AUTH_PORT, FIRESTORE_PORT]) {
  assert(Number.isInteger(port) && port > 0 && port <= 65535 &&
    ![8085, 9099].includes(port), "Specify isolated Journal emulator ports.");
}
assert.notEqual(AUTH_PORT, FIRESTORE_PORT);

const runId = randomUUID();

const clients = [];

const testDocuments = [];

let passed = 0;
let failed = 0;

/* =========================================================
   Emulator clients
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
   Test helpers
========================================================= */

async function test(name, callback) {
  try {
    await callback();

    passed += 1;

    console.log(`PASS: ${name}`);
  } catch (error) {
    failed += 1;

    console.error(`FAIL: ${name}`);

    console.error(
      `      ${error.message}`
    );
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

function journalCollection(db, uid) {
  return collection(
    db,
    "users",
    uid,
    "journalEntries"
  );
}

function journalDocument(db, uid, id) {
  return doc(
    journalCollection(db, uid),
    id
  );
}

function journalData(uid, id, overrides = {}) {
  return {
    id,
    userId: uid,

    dateKey: "2026-12-03",
    timezone: "UTC",

    title: "Security test",
    content: "Temporary automated test content.",

    category: "daily-reflection",
    mood: "calm",

    tags: ["security", "test"],

    favorite: false,
    status: "draft",

    promptId: null,
    promptText: null,

    version: 1,

    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),

    ...overrides,
  };
}

function trackDocument(reference) {
  testDocuments.push(reference);

  return reference;
}

/* =========================================================
   Security tests
========================================================= */

async function runTests() {
  console.log("\nSHANGRI-LA JOURNAL SECURITY TESTS");
  console.log("================================");
  console.log(`Project: ${PROJECT_ID}`);
  console.log(`Run ID: ${runId}\n`);

  const owner = await createTestUser("journal-owner");

  const outsider = await createTestUser("journal-outsider");

  const guest = createClient("journal-guest");

  const ownerId = owner.user.uid;

  const outsiderId = outsider.user.uid;

  const entryId = randomUUID();

  const ownerEntry = trackDocument(
    journalDocument(
      owner.db,
      ownerId,
      entryId
    )
  );

  const outsiderEntry = journalDocument(
    outsider.db,
    ownerId,
    entryId
  );

  const guestEntry = journalDocument(
    guest.db,
    ownerId,
    entryId
  );

  /* -------------------------------------------------------
     Owner permissions
  ------------------------------------------------------- */

  await test("Owner can create an entry", async () => {
    await setDoc(
      ownerEntry,
      journalData(ownerId, entryId)
    );
  });

  // Establish that the test fixture actually exists.
  // Negative tests must not run against a missing fixture.

  const fixture = await getDocFromServer(ownerEntry);

  assert.equal(fixture.exists(), true);

  await test("Owner can read an entry", async () => {
    const snapshot =
      await getDocFromServer(ownerEntry);

    assert.equal(snapshot.exists(), true);

    assert.equal(
      snapshot.data().userId,
      ownerId
    );

    assert.equal(
      snapshot.data().version,
      1
    );
  });

  await test("Owner can list journal entries", async () => {
    const snapshot = await getDocsFromServer(
      query(
        journalCollection(owner.db, ownerId),
        orderBy("dateKey", "desc"),
        orderBy("createdAt", "desc"),
        limit(21)
      )
    );

    assert.equal(snapshot.size, 1);
  });

  await test("Owner can update an entry", async () => {
    await updateDoc(ownerEntry, {
      content: "Updated test content.",
      version: 2,
      updatedAt: serverTimestamp(),
    });

    const snapshot =
      await getDocFromServer(ownerEntry);

    assert.equal(
      snapshot.data().version,
      2
    );

    assert.equal(
      snapshot.data().content,
      "Updated test content."
    );
  });

  /* -------------------------------------------------------
     Cross-account isolation
  ------------------------------------------------------- */

  await test("Another user cannot read an entry", async () => {
    await expectDenied(() =>
      getDocFromServer(outsiderEntry)
    );
  });

  await test("Another user cannot list entries", async () => {
    await expectDenied(() =>
      getDocsFromServer(
        query(
          journalCollection(
            outsider.db,
            ownerId
          ),
          limit(21)
        )
      )
    );
  });

  await test("Another user cannot create an entry", async () => {
    const id = randomUUID();

    trackDocument(
      journalDocument(owner.db, ownerId, id)
    );

    await expectDenied(() =>
      setDoc(
        journalDocument(
          outsider.db,
          ownerId,
          id
        ),
        journalData(ownerId, id)
      )
    );
  });

  await test("Another user cannot update an entry", async () => {
    await expectDenied(() =>
      updateDoc(outsiderEntry, {
        content: "Unauthorized update.",
        version: 3,
        updatedAt: serverTimestamp(),
      })
    );
  });

  await test("Another user cannot delete an entry", async () => {
    await expectDenied(() =>
      deleteDoc(outsiderEntry)
    );
  });

  await test("Second user can create their own entry", async () => {
    const id = randomUUID();

    const reference = trackDocument(
      journalDocument(
        outsider.db,
        outsiderId,
        id
      )
    );

    await setDoc(
      reference,
      journalData(outsiderId, id)
    );

    const snapshot =
      await getDocFromServer(reference);

    assert.equal(snapshot.exists(), true);

    await expectDenied(() =>
      getDocFromServer(
        journalDocument(
          owner.db,
          outsiderId,
          id
        )
      )
    );
  });

  /* -------------------------------------------------------
     Unauthenticated access
  ------------------------------------------------------- */

  await test("Guest cannot read an entry", async () => {
    await expectDenied(() =>
      getDocFromServer(guestEntry)
    );
  });

  await test("Guest cannot list entries", async () => {
    await expectDenied(() =>
      getDocsFromServer(
        query(
          journalCollection(guest.db, ownerId),
          limit(21)
        )
      )
    );
  });

  await test("Guest cannot create an entry", async () => {
    const id = randomUUID();

    trackDocument(
      journalDocument(owner.db, ownerId, id)
    );

    await expectDenied(() =>
      setDoc(
        journalDocument(guest.db, ownerId, id),
        journalData(ownerId, id)
      )
    );
  });

  await test("Guest cannot update an entry", async () => {
    await expectDenied(() =>
      updateDoc(guestEntry, {
        title: "Unauthorized",
        version: 3,
        updatedAt: serverTimestamp(),
      })
    );
  });

  await test("Guest cannot delete an entry", async () => {
    await expectDenied(() =>
      deleteDoc(guestEntry)
    );
  });

  /* -------------------------------------------------------
     Invalid document validation
  ------------------------------------------------------- */

  async function rejectInvalidEntry(overrides) {
    const id = randomUUID();

    const reference = trackDocument(
      journalDocument(owner.db, ownerId, id)
    );

    await expectDenied(() =>
      setDoc(
        reference,
        journalData(ownerId, id, overrides)
      )
    );
  }

  await test("Invalid category is rejected", async () => {
    await rejectInvalidEntry({
      category: "invalid-category",
    });
  });

  await test("Invalid mood is rejected", async () => {
    await rejectInvalidEntry({
      mood: "invalid-mood",
    });
  });

  await test("Invalid status is rejected", async () => {
    await rejectInvalidEntry({
      status: "public",
    });
  });

  await test("Invalid date format is rejected", async () => {
    await rejectInvalidEntry({
      dateKey: "03/12/2026",
    });
  });

  await test("Oversized title is rejected", async () => {
    await rejectInvalidEntry({
      title: "x".repeat(151),
    });
  });

  await test("Oversized content is rejected", async () => {
    await rejectInvalidEntry({
      content: "x".repeat(50001),
    });
  });

  await test("Too many tags are rejected", async () => {
    await rejectInvalidEntry({
      tags: Array.from(
        { length: 11 },
        (_, index) => `tag-${index}`
      ),
    });
  });

  await test("Oversized tag is rejected", async () => {
    await rejectInvalidEntry({
      tags: ["x".repeat(31)],
    });
  });

  await test("Duplicate tags are rejected", async () => {
    await rejectInvalidEntry({
      tags: ["duplicate", "duplicate"],
    });
  });

  await test("Non-string tag is rejected", async () => {
    await rejectInvalidEntry({
      tags: [123],
    });
  });

  await test("Empty completed entry is rejected", async () => {
    await rejectInvalidEntry({
      status: "published",
      content: "",
    });
  });

  await test("Whitespace-only completed entry is rejected", async () => {
    await rejectInvalidEntry({
      status: "published",
      content: " \n\t ",
    });
  });

  await test("Incomplete prompt is rejected", async () => {
    await rejectInvalidEntry({
      promptId: "test-prompt",
      promptText: null,
    });
  });

  await test("Unknown document field is rejected", async () => {
    await rejectInvalidEntry({
      unexpectedField: true,
    });
  });

  await test("Incorrect initial version is rejected", async () => {
    await rejectInvalidEntry({
      version: 5,
    });
  });

  await test("Forged owner identity is rejected", async () => {
    await rejectInvalidEntry({
      userId: outsiderId,
    });
  });

  await test("Forged document identity is rejected", async () => {
    await rejectInvalidEntry({
      id: randomUUID(),
    });
  });

  await test("Forged creation timestamp is rejected", async () => {
    await rejectInvalidEntry({
      createdAt: Timestamp.fromMillis(0),
    });
  });

  /* -------------------------------------------------------
     Immutable fields
  ------------------------------------------------------- */

  await test("Entry ID cannot be changed", async () => {
    await expectDenied(() =>
      updateDoc(ownerEntry, {
        id: randomUUID(),
        version: 3,
        updatedAt: serverTimestamp(),
      })
    );
  });

  await test("Entry owner cannot be changed", async () => {
    await expectDenied(() =>
      updateDoc(ownerEntry, {
        userId: outsiderId,
        version: 3,
        updatedAt: serverTimestamp(),
      })
    );
  });

  await test("Creation timestamp cannot be changed", async () => {
    await expectDenied(() =>
      updateDoc(ownerEntry, {
        createdAt: Timestamp.fromMillis(0),
        version: 3,
        updatedAt: serverTimestamp(),
      })
    );
  });

  await test("Update timestamp cannot be forged", async () => {
    await expectDenied(() =>
      updateDoc(ownerEntry, {
        title: "Invalid timestamp",
        version: 3,
        updatedAt: Timestamp.fromMillis(0),
      })
    );
  });

  /* -------------------------------------------------------
     Version protection
  ------------------------------------------------------- */

  await test("Stale version update is rejected", async () => {
    await expectDenied(() =>
      updateDoc(ownerEntry, {
        content: "Stale editor content.",
        version: 2,
        updatedAt: serverTimestamp(),
      })
    );
  });

  await test("Skipped version is rejected", async () => {
    await expectDenied(() =>
      updateDoc(ownerEntry, {
        version: 10,
        updatedAt: serverTimestamp(),
      })
    );
  });

  await test("Missing version increment is rejected", async () => {
    await expectDenied(() =>
      updateDoc(ownerEntry, {
        title: "No version increment",
        updatedAt: serverTimestamp(),
      })
    );
  });

  /* -------------------------------------------------------
     Query limits
  ------------------------------------------------------- */

  await test("Maximum permitted query limit works", async () => {
    await getDocsFromServer(
      query(
        journalCollection(owner.db, ownerId),
        limit(51)
      )
    );
  });

  await test("Excessive query limit is rejected", async () => {
    await expectDenied(() =>
      getDocsFromServer(
        query(
          journalCollection(owner.db, ownerId),
          limit(52)
        )
      )
    );
  });

  await test("Unbounded query is rejected", async () => {
    await expectDenied(() =>
      getDocsFromServer(
        journalCollection(owner.db, ownerId)
      )
    );
  });

  /* -------------------------------------------------------
     Valid completed entry
  ------------------------------------------------------- */

  await test("Owner can complete an entry", async () => {
    await updateDoc(ownerEntry, {
      status: "published",
      version: 3,
      updatedAt: serverTimestamp(),
    });

    const snapshot =
      await getDocFromServer(ownerEntry);

    assert.equal(
      snapshot.data().status,
      "published"
    );
  });

  await test("Completed entries remain private", async () => {
    await expectDenied(() =>
      getDocFromServer(outsiderEntry)
    );
  });

  /* -------------------------------------------------------
     Data integrity and deletion
  ------------------------------------------------------- */

  await test("Unauthorized writes did not alter content", async () => {
    const snapshot =
      await getDocFromServer(ownerEntry);

    assert.equal(
      snapshot.data().content,
      "Updated test content."
    );

    assert.equal(
      snapshot.data().version,
      3
    );

    assert.equal(
      snapshot.data().userId,
      ownerId
    );
  });

  await test("Owner can permanently delete an entry", async () => {
    await deleteDoc(ownerEntry);

    const snapshot =
      await getDocFromServer(ownerEntry);

    assert.equal(snapshot.exists(), false);
  });
}

/* =========================================================
   Cleanup
========================================================= */

async function cleanup() {
  console.log("\nCleaning up temporary test data...");

  // Remove test documents before deleting their owners.

  for (const reference of testDocuments) {
    try {
      await deleteDoc(reference);
    } catch (error) {
      failed += 1;

      console.error(
        "Document cleanup failed:",
        reference.path,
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
          "Test account cleanup failed:",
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
  console.log("JOURNAL SECURITY TEST RESULTS");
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