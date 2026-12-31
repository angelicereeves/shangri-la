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
const accountsFile = path.resolve(
  process.cwd(),
  "test-results/browser-accounts.json",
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

  const accounts = ["owner", "recipient", "sharing-owner", "sharing-recipient"].map((role) => {
    const uid = `browser-${role}-${randomUUID()}`;
    return {
      role,
      uid,
      email: `${uid}@example.com`,
      password: "BrowserTest-Password-123!",
    } satisfies BrowserAccount & { role: string };
  });

  for (const account of accounts) {
    await adminAuth.createUser({
      uid: account.uid,
      email: account.email,
      password: account.password,
      emailVerified: true,
      displayName: `Browser ${account.role} account`,
    });

    await firestore.collection("users").doc(account.uid).set({
      uid: account.uid,
      email: account.email,
      displayName: `Browser ${account.role} account`,
      firstName: "Browser",
      role: "user",
      onboardingStatus: "completed",
      onboardingVersion: 1,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      lastLoginAt: FieldValue.serverTimestamp(),
    });

    await firestore.collection("users").doc(account.uid).collection("preferences").doc("general").set({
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
      enabled: true,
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

    if (account.role === "owner") {
      const now = FieldValue.serverTimestamp();
      await firestore.doc(`users/${account.uid}/scheduleTemplates/browser-template`).set({
        id: "browser-template",
        userId: account.uid,
        name: "Browser smoke routine",
        type: "custom",
        color: "emerald",
        icon: "calendar",
        activities: [{
          id: "browser-morning-activity",
          title: "Browser morning activity",
          category: "routine",
          color: "emerald",
          icon: "calendar",
          timing: { mode: "fixed", startTime: "08:00", endTime: "08:30" },
          priority: "medium",
          optional: false,
          sortOrder: 0,
          createdAt: "2026-12-01T08:00:00.000Z",
          updatedAt: "2026-12-01T08:00:00.000Z",
        }],
        archived: false,
        version: 1,
        createdAt: now,
        updatedAt: now,
      });
      await firestore.doc(`users/${account.uid}/scheduleAssignments/browser-assignment`).set({
        id: "browser-assignment",
        userId: account.uid,
        templateId: "browser-template",
        recurrence: { type: "daily", startDate: "2026-12-01" },
        enabled: true,
        priority: 10,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
  }

  await mkdir(path.dirname(accountFile), { recursive: true });
  await writeFile(accountFile, JSON.stringify(accounts[0]));
  await writeFile(accountsFile, JSON.stringify(accounts));
}
