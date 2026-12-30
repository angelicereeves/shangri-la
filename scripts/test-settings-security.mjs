import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp } from "firebase/app";
import { connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, getAuth } from "firebase/auth";
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";

const authPort = Number(process.env.GOALS_TEST_AUTH_PORT);
const firestorePort = Number(process.env.GOALS_TEST_FIRESTORE_PORT);
const apiUrl = process.env.SETTINGS_TEST_API_URL;
if (!Number.isInteger(authPort) || authPort <= 0 || authPort === 9099 ||
    !Number.isInteger(firestorePort) || firestorePort <= 0 || firestorePort === 8085 ||
    !apiUrl || new URL(apiUrl).hostname !== "127.0.0.1" || new URL(apiUrl).port === "3000") {
  throw new Error("Specify isolated Auth, Firestore, and Settings API addresses.");
}

const projectId = "demo-shangri-la";
const environment = await initializeTestEnvironment({
  projectId, firestore: { host: "127.0.0.1", port: firestorePort },
});
const app = initializeApp({ projectId, apiKey: "demo-api-key" });
const auth = getAuth(app);
connectAuthEmulator(auth, `http://127.0.0.1:${authPort}`, { disableWarnings: true });
const features = Object.fromEntries([
  "schedule", "physical-wellness", "mental-wellness", "growth",
  "habits", "goals", "journal", "insights", "relationship", "hydration", "sleep", "reading",
  "hobbies", "job-search", "projects", "learning",
].map((feature) => [feature, true]));
const dashboard = Object.fromEntries([
  "showSchedule", "showHydration", "showMoodCheckIn", "showPriorities", "showHabits",
  "showGoals", "showDailyReflection",
].map((field) => [field, true]));
const preferences = {
  appearance: { theme: "emerald", mode: "light", reducedMotion: false },
  regional: { timezone: "UTC", locale: "en-US", timeFormat: "24-hour", measurementSystem: "metric", weekStartsOn: "monday" },
  wellness: { hydrationGoalMl: 2000, sleepGoalMinutes: 480 },
  dashboard,
  notifications: {
    enabled: false, scheduleReminders: false, habitReminders: false,
    hydrationReminders: false, journalReminders: false, weeklyReviewReminders: false,
  },
  privacy: { allowConnectionRequests: false },
  features,
};

let user;
let passed = 0;
async function check(promise) {
  const result = await promise;
  passed += 1;
  return result;
}

try {
  const { user: account } = await createUserWithEmailAndPassword(
    auth, `settings-${randomUUID()}@example.test`, randomUUID(),
  );
  user = account;
  const uid = user.uid;
  const prefsPath = `users/${uid}/preferences/general`;
  const profilePath = `users/${uid}`;
  const ownerDb = environment.authenticatedContext(uid, { email: user.email }).firestore();
  const otherDb = environment.authenticatedContext(`other-${uid}`).firestore();
  const ownerPrefs = doc(ownerDb, prefsPath);

  await check(assertSucceeds(setDoc(doc(ownerDb, profilePath), {
    uid, email: user.email, role: "user", displayName: "Settings QA", firstName: "QA",
    onboardingStatus: "not-started", createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  })));
  await check(assertFails(setDoc(ownerPrefs, {
    ...preferences, features: { ...features, library: true }, updatedAt: serverTimestamp(),
  })));
  await check(assertSucceeds(setDoc(ownerPrefs, { ...preferences, updatedAt: serverTimestamp() })));
  await check(assertFails(updateDoc(ownerPrefs, { "privacy.allowConnectionRequests": "true", updatedAt: serverTimestamp() })));
  await check(assertFails(updateDoc(ownerPrefs, { "notifications.unrecognized": true, updatedAt: serverTimestamp() })));

  // Notification preference compatibility and ownership.
  await check(assertSucceeds(updateDoc(ownerPrefs, {
    "notifications.relationshipNotifications": false,
    updatedAt: serverTimestamp(),
  })));

  await check(assertSucceeds(updateDoc(ownerPrefs, {
    "notifications.sharingNotifications": true,
    updatedAt: serverTimestamp(),
  })));

  await check(assertSucceeds(updateDoc(ownerPrefs, {
    "notifications.enabled": true,
    updatedAt: serverTimestamp(),
  })));

  await check(assertSucceeds(updateDoc(ownerPrefs, {
    "notifications.enabled": false,
    updatedAt: serverTimestamp(),
  })));

  const savedNotifications =
    (await getDoc(ownerPrefs)).data().notifications;

  assert.deepEqual(savedNotifications, {
    ...preferences.notifications,
    relationshipNotifications: false,
    sharingNotifications: true,
  });

  passed += 1;

  for (const field of [
    "relationshipNotifications",
    "sharingNotifications",
  ]) {
    for (const invalidValue of ["true", 1, null]) {
      await check(assertFails(updateDoc(ownerPrefs, {
        [`notifications.${field}`]: invalidValue,
        updatedAt: serverTimestamp(),
      })));
    }

    await check(assertFails(updateDoc(doc(otherDb, prefsPath), {
      [`notifications.${field}`]: false,
      updatedAt: serverTimestamp(),
    })));
  }

  await check(assertFails(updateDoc(ownerPrefs, {
    "notifications.mandatoryNotifications": false,
    updatedAt: serverTimestamp(),
  })));

  await check(assertFails(updateDoc(ownerPrefs, {
    "notifications.collaborativeChangeNotifications": false,
    updatedAt: serverTimestamp(),
  })));

  await check(assertFails(updateDoc(ownerPrefs, { "features.library": true, updatedAt: serverTimestamp() })));
  await check(assertFails(getDoc(doc(otherDb, prefsPath))));
  await check(assertFails(updateDoc(doc(otherDb, prefsPath), { "appearance.mode": "dark", updatedAt: serverTimestamp() })));

  const writes = [
    updateDoc(ownerPrefs, { "appearance.mode": "dark", updatedAt: serverTimestamp() }),
    updateDoc(ownerPrefs, { "wellness.hydrationGoalMl": 2300, updatedAt: serverTimestamp() }),
  ];
  await check(assertSucceeds(Promise.all(writes)));
  let saved = (await getDoc(ownerPrefs)).data();
  assert.equal(saved.appearance.mode, "dark");
  assert.equal(saved.wellness.hydrationGoalMl, 2300);
  assert.deepEqual(saved.dashboard, dashboard);
  passed += 1;

  await environment.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), prefsPath), { "features.library": true });
  });
  await check(assertSucceeds(updateDoc(ownerPrefs, { "privacy.allowConnectionRequests": true, updatedAt: serverTimestamp() })));
  saved = (await getDoc(ownerPrefs)).data();
  assert.equal(saved.features.library, true);
  assert.equal(saved.privacy.allowConnectionRequests, true);
  passed += 1;

  const bearer = await user.getIdToken();
  const exportRequest = (payload, token) => fetch(new URL("/api/account/data/export", apiUrl), {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: JSON.stringify(payload),
  });
  assert.equal((await exportRequest({ scope: "all" })).status, 401);
  assert.equal((await exportRequest({ scope: "all" }, "not-a-token")).status, 401);
  assert.equal((await exportRequest({ scope: "all", uid: "another-user" }, bearer)).status, 400);
  assert.equal((await exportRequest({ scope: "selected", categories: ["goals"] }, bearer)).status, 400);
  const response = await exportRequest({ scope: "all" }, bearer);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.match(response.headers.get("content-disposition"), /attachment/);
  assert.ok(!(await response.text()).includes("another-user"));
  passed += 8;
  console.log(`Settings emulator assertions passed: ${passed}`);
} finally {
  try {
    if (user) {
      const uid = user.uid;
      await environment.withSecurityRulesDisabled(async (context) => {
        await deleteDoc(doc(context.firestore(), `users/${uid}/preferences/general`));
        await deleteDoc(doc(context.firestore(), `users/${uid}`));
      });
      await deleteUser(user);
    }
  } finally {
    await Promise.all([environment.cleanup(), deleteApp(app)]);
  }
}
