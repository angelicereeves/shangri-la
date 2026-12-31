import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

interface BrowserAccount {
  uid: string;
  email: string;
  password: string;
}

const accountFile = path.resolve(
  process.cwd(),
  "test-results/browser-account.json",
);

export default async function globalSetup() {
  if (process.env.PLAYWRIGHT_USE_EMULATORS !== "1") {
    return;
  }

  process.env.GCLOUD_PROJECT = "demo-shangri-la-relationship";
  process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8185";
  process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9199";

  const { initializeApp } = await import("firebase-admin/app");
  const { getAuth } = await import("firebase-admin/auth");
  const { FieldValue, getFirestore } = await import("firebase-admin/firestore");

  const app = initializeApp({ projectId: "demo-shangri-la-relationship" });
  const adminAuth = getAuth(app);
  const firestore = getFirestore(app);

  const uid = `browser-${randomUUID()}`;
  const email = `${uid}@example.com`;
  const password = "BrowserTest-Password-123!";

  await adminAuth.createUser({
    uid,
    email,
    password,
    emailVerified: true,
    displayName: "Browser Test Account",
  });

  await firestore.collection("users").doc(uid).set({
    uid,
    email,
    displayName: "Browser Test Account",
    firstName: "Browser",
    role: "user",
    onboardingStatus: "completed",
    onboardingVersion: 1,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    lastLoginAt: FieldValue.serverTimestamp(),
  });

  await firestore.collection("users").doc(uid).collection("preferences").doc("general").set({
    appearance: {
      theme: "emerald",
      midnightAccent: null,
      mode: "light",
      reducedMotion: false,
    },
    regional: {
      timezone: "UTC",
      locale: "en-US",
      timeFormat: "24-hour",
      measurementSystem: "metric",
      weekStartsOn: "monday",
    },
    wellness: { hydrationGoalMl: 2000, sleepGoalMinutes: 480 },
    dashboard: {
      showSchedule: true,
      showHydration: true,
      showMoodCheckIn: true,
      showPriorities: true,
      showHabits: true,
      showGoals: true,
      showDailyReflection: true,
      showSanctuaryOverview: true,
      showModuleDirectory: true,
      showAppearanceShortcut: true,
      showClosingMessage: true,
    },
    notifications: {
      enabled: false,
      scheduleReminders: false,
      habitReminders: false,
      hydrationReminders: false,
      journalReminders: false,
      weeklyReviewReminders: false,
      relationshipNotifications: true,
      sharingNotifications: true,
    },
    privacy: { allowConnectionRequests: true },
    features: {
      schedule: true,
      "physical-wellness": true,
      "mental-wellness": true,
      growth: true,
      habits: true,
      goals: true,
      journal: true,
      insights: true,
      relationship: true,
      hydration: true,
      sleep: true,
      reading: true,
      hobbies: true,
      "job-search": false,
      projects: true,
      learning: true,
    },
    updatedAt: FieldValue.serverTimestamp(),
  });

  await mkdir(path.dirname(accountFile), { recursive: true });
  await writeFile(accountFile, JSON.stringify({ uid, email, password } satisfies BrowserAccount));
}
