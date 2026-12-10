import { randomUUID } from "node:crypto";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc, writeBatch } from "firebase/firestore";

const port = Number(process.env.GOALS_TEST_FIRESTORE_PORT);
if (!Number.isInteger(port) || port < 1 || port === 8085) {
  throw new Error("Set GOALS_TEST_FIRESTORE_PORT to the isolated Firestore emulator port.");
}

const environment = await initializeTestEnvironment({
  projectId: process.env.GOALS_TEST_PROJECT_ID ?? "demo-shangri-la",
  firestore: { host: "127.0.0.1", port },
});

const owner = `goals-rules-${randomUUID()}`;
const goal = `users/${owner}/goals/goal`;
const definition = `users/${owner}/goalRecurringDefinitions/weekly`;
const collections = [
  ["users/" + owner + "/goals", "goal"],
  ...[
    "milestones", "actions", "configurationRevisions", "measurementRevisions",
    "planningRevisions", "structuralRevisions", "progressRecords", "progressRevisions",
    "historyEvents", "progressText", "derivationEvidence", "reflections", "checkIns", "reviews",
  ].map((name) => [`${goal}/${name}`, "fixture"]),
  ["users/" + owner + "/goalRecurringDefinitions", "weekly"],
  [`${definition}/revisions`, "revision-1"],
  [`${definition}/occurrences`, "occurrence-2024-03-04"],
  ...["goalCategories", "goalVisions", "goalValues", "goalAspirations"]
    .map((name) => [`users/${owner}/${name}`, "fixture"]),
];
const orderPath = `users/${owner}/goalOrganizationOrder/goalCategories`;
const fixture = { userId: owner, version: 1 };
let passed = 0;

async function check(promise) {
  await promise;
  passed += 1;
}

try {
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const batch = writeBatch(db);
    for (const [path, id] of collections) batch.set(doc(db, path, id), fixture);
    batch.set(doc(db, orderPath), fixture);
    await batch.commit();
  });

  const ownerDb = environment.authenticatedContext(owner).firestore();
  const outsiderDb = environment.authenticatedContext(`other-${owner}`).firestore();
  const anonymousDb = environment.unauthenticatedContext().firestore();

  for (const [path, id] of collections) {
    const existing = doc(ownerDb, path, id);
    await check(assertSucceeds(getDoc(existing)));
    await check(assertSucceeds(getDocs(collection(ownerDb, path))));
    await check(assertFails(setDoc(doc(ownerDb, path, "new-fixture"), fixture)));
    await check(assertFails(updateDoc(existing, { version: 2 })));
    await check(assertFails(deleteDoc(existing)));
    for (const db of [outsiderDb, anonymousDb]) {
      await check(assertFails(getDoc(doc(db, path, id))));
      await check(assertFails(getDocs(collection(db, path))));
      await check(assertFails(setDoc(doc(db, path, "new-fixture"), fixture)));
      await check(assertFails(updateDoc(doc(db, path, id), { version: 2 })));
      await check(assertFails(deleteDoc(doc(db, path, id))));
    }
  }

  await check(assertFails(getDoc(doc(ownerDb, orderPath))));
  await check(assertFails(updateDoc(doc(ownerDb, orderPath), { version: 2 })));

  const directBatch = writeBatch(ownerDb);
  directBatch.update(doc(ownerDb, goal), { version: 2 });
  directBatch.set(doc(ownerDb, `${goal}/structuralRevisions/revision-2`), fixture);
  directBatch.set(doc(ownerDb, `${goal}/historyEvents/event-2`), fixture);
  await check(assertFails(directBatch.commit()));
  await check(assertSucceeds(getDoc(doc(ownerDb, goal))));

  console.log(`Goals security checks passed: ${passed}`);
} finally {
  try {
    await environment.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      const batch = writeBatch(db);
      for (const [path, id] of collections) batch.delete(doc(db, path, id));
      batch.delete(doc(db, orderPath));
      await batch.commit();
    });
  } finally {
    await environment.cleanup();
  }
}
