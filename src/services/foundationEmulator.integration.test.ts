import { randomUUID } from "node:crypto";
import { deleteApp, getApp, initializeApp } from "firebase/app";
import {
  connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, getAuth,
} from "firebase/auth";
import {
  connectFirestoreEmulator, deleteDoc, deleteField, getDocFromServer, getDocsFromServer,
  collection, doc, getFirestore, serverTimestamp, setDoc, terminate, updateDoc,
} from "firebase/firestore";
import { deleteApp as deleteAdminApp, initializeApp as initializeAdminApp } from "firebase-admin/app";
import { getFirestore as getAdminFirestore } from "firebase-admin/firestore";
import { expect, it, vi } from "vitest";

const emulator = vi.hoisted(() => ({
  enabled: process.env.FOUNDATION_EMULATOR_TESTS === "1",
  projectId: "demo-shangri-la",
  authPort: Number(process.env.FOUNDATION_TEST_AUTH_PORT ?? 19099),
  firestorePort: Number(process.env.FOUNDATION_TEST_FIRESTORE_PORT ?? 18085),
}));

vi.mock("@/lib/firebase/client", async () => {
  const { initializeApp } = await import("firebase/app");
  const { getFirestore, connectFirestoreEmulator } = await import("firebase/firestore");
  const { getAuth, connectAuthEmulator } = await import("firebase/auth");
  const app = initializeApp({ projectId: emulator.projectId, apiKey: "demo-api-key" }, "foundation-owner");
  const db = getFirestore(app);
  const auth = getAuth(app);
  connectFirestoreEmulator(db, "127.0.0.1", emulator.firestorePort);
  connectAuthEmulator(auth, `http://127.0.0.1:${emulator.authPort}`, { disableWarnings: true });
  return { app, auth, db };
});

import { auth, db } from "@/lib/firebase/client";
import { createDefaultPreferences } from "@/config/defaultPreferences";
import { ONBOARDING_STEP_IDS } from "@/types/onboarding";
import { initializeUser, getUserProfile } from "./userService";
import { getUserPreferences, patchAppearancePreferences, updateUserTheme } from "./preferencesService";
import {
  finishOnboarding, getOnboardingProgress, initializeOnboarding,
  OnboardingConflictError, saveOnboardingProgress,
} from "./onboardingService";

it.skipIf(!emulator.enabled)("initializes accounts idempotently, isolates account data, and enforces onboarding transitions", async () => {
  vi.stubEnv("FIRESTORE_EMULATOR_HOST", `127.0.0.1:${emulator.firestorePort}`);
  const runId = randomUUID();
  const admin = initializeAdminApp({ projectId: emulator.projectId }, runId);
  const outsiderApp = initializeApp({ projectId: emulator.projectId, apiKey: "demo-api-key" }, runId);
  const outsiderAuth = getAuth(outsiderApp);
  const outsiderDb = getFirestore(outsiderApp);
  connectFirestoreEmulator(outsiderDb, "127.0.0.1", emulator.firestorePort);
  connectAuthEmulator(outsiderAuth, `http://127.0.0.1:${emulator.authPort}`, { disableWarnings: true });

  try {
    const { user } = await createUserWithEmailAndPassword(auth, `owner-${runId}@example.test`, randomUUID());
    const userPath = `users/${user.uid}`;
    const profileRef = doc(db, userPath);
    const onboardingRef = doc(db, `${userPath}/onboarding/current`);
    const denied = { code: "permission-denied" };

    await expect(getDocFromServer(doc(outsiderDb, userPath))).rejects.toMatchObject(denied);
    await Promise.all([initializeUser(user, "Member"), initializeUser(user, "Member")]);
    const profile = await getUserProfile(user.uid);
    const preferences = await getUserPreferences(user.uid);
    expect(profile?.displayName).toBe("Member");
    expect(preferences?.appearance.theme).toBe(createDefaultPreferences().appearance.theme);
    if (!profile || !preferences) throw new Error("Account initialization failed");

    await Promise.all([
      updateUserTheme(user.uid, "orchid"),
      patchAppearancePreferences(user.uid, { reducedMotion: true }),
    ]);
    expect((await getUserPreferences(user.uid))?.appearance).toEqual({
      ...preferences.appearance, theme: "orchid", reducedMotion: true,
    });
    const preferencesRef = doc(db, `${userPath}/preferences/general`);
    await updateDoc(preferencesRef, {
      "appearance.midnightAccent": deleteField(),
      updatedAt: serverTimestamp(),
    });
    const legacyPreferences = await getUserPreferences(user.uid);
    expect(legacyPreferences?.appearance.midnightAccent).toBeUndefined();

    await Promise.all([
      patchAppearancePreferences(user.uid, { theme: "midnight", midnightAccent: "#f472b6" }),
      patchAppearancePreferences(user.uid, { mode: "light" }),
    ]);
    expect((await getUserPreferences(user.uid))?.appearance).toMatchObject({
      theme: "midnight", mode: "light", midnightAccent: "#F472B6", reducedMotion: true,
    });
    await updateUserTheme(user.uid, "orchid");
    expect((await getUserPreferences(user.uid))?.appearance.midnightAccent).toBe("#F472B6");
    await patchAppearancePreferences(user.uid, { midnightAccent: null });
    expect((await getUserPreferences(user.uid))?.appearance.midnightAccent).toBeNull();

    await initializeUser(user, "Replacement");
    expect((await getUserProfile(user.uid))?.displayName).toBe("Member");

    await createUserWithEmailAndPassword(outsiderAuth, `outsider-${runId}@example.test`, randomUUID());
    const foreignProfile = doc(outsiderDb, userPath);
    for (const ref of [
      foreignProfile,
      doc(outsiderDb, `${userPath}/preferences/general`),
      doc(outsiderDb, `${userPath}/onboarding/current`),
      doc(outsiderDb, `${userPath}/personalization/general`),
    ]) {
      await expect(getDocFromServer(ref)).rejects.toMatchObject(denied);
      await expect(deleteDoc(ref)).rejects.toMatchObject(denied);
    }
    await expect(updateDoc(foreignProfile, { displayName: "Wrong user" })).rejects.toMatchObject(denied);
    await expect(getDocsFromServer(collection(db, "users"))).rejects.toMatchObject(denied);
    await expect(updateDoc(profileRef, { role: "admin", updatedAt: serverTimestamp() })).rejects.toMatchObject(denied);
    await expect(updateDoc(profileRef, {
      onboardingStatus: "completed", onboardingVersion: 1, updatedAt: serverTimestamp(),
    })).rejects.toMatchObject(denied);
    await expect(setDoc(doc(db, `${userPath}/preferences/unexpected`), {})).rejects.toMatchObject(denied);

    let saved = await initializeOnboarding(profile, preferences);
    const advanced = { ...saved, currentStep: "theme" as const, completedSteps: ["welcome" as const] };
    const competing = await Promise.allSettled([
      saveOnboardingProgress(user.uid, advanced, saved),
      saveOnboardingProgress(user.uid, { ...advanced, data: { ...advanced.data, displayName: "Other tab" } }, saved),
    ]);
    expect(competing.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(competing.find((result) => result.status === "rejected")).toMatchObject({
      reason: expect.any(OnboardingConflictError),
    });

    const afterCompetition = await getOnboardingProgress(user.uid);
    expect(afterCompetition?.currentStep).toBe("theme");
    if (!afterCompetition) throw new Error("Onboarding progress was lost");
    saved = afterCompetition;
    await expect(updateDoc(onboardingRef, {
      currentStep: "completion", completedSteps: ["welcome"], updatedAt: serverTimestamp(),
    })).rejects.toMatchObject(denied);
    await expect(updateDoc(onboardingRef, {
      extra: true, updatedAt: serverTimestamp(),
    })).rejects.toMatchObject(denied);
    await expect(updateDoc(doc(db, `${userPath}/preferences/general`), {
      "appearance.theme": "invalid-theme", updatedAt: serverTimestamp(),
    })).rejects.toMatchObject(denied);

    for (const patch of [
      { "appearance.mode": "sepia" },
      { "appearance.midnightAccent": "#123" },
      { "appearance.midnightAccent": true },
      { "appearance.unexpected": "#112233" },
      { "privacy.allowConnectionRequests": "yes" },
      { "notifications.unexpected": true },
      { "dashboard.showGoals": 123 },
    ]) {
      await expect(updateDoc(doc(db, `${userPath}/preferences/general`), {
        ...patch, updatedAt: serverTimestamp(),
      })).rejects.toMatchObject(denied);
    }

    await expect(updateDoc(onboardingRef, {
      "data.midnightAccent": "invalid", updatedAt: serverTimestamp(),
    })).rejects.toMatchObject(denied);

    for (const next of ONBOARDING_STEP_IDS.slice(2)) {
      const progress = {
        ...saved, currentStep: next, completedSteps: [...saved.completedSteps, saved.currentStep],
        data: { ...saved.data, theme: "midnight" as const, appearanceMode: "dark" as const, midnightAccent: "#0088FF" as const },
      };
      await saveOnboardingProgress(user.uid, progress, saved);
      saved = progress;
    }
    await expect(updateDoc(onboardingRef, {
      completedAt: serverTimestamp(), updatedAt: serverTimestamp(),
      completedSteps: [...saved.completedSteps, "completion"],
    })).rejects.toMatchObject(denied);

    await getAdminFirestore(admin).doc(onboardingRef.path).update({
      currentStep: "schedule",
      completedSteps: [...saved.completedSteps, "schedule"],
    });
    const legacy = await getOnboardingProgress(user.uid);
    expect(legacy?.currentStep).toBe("completion");
    expect(legacy?.completedSteps).toEqual(saved.completedSteps);
    if (!legacy) throw new Error("Legacy onboarding progress was lost");

    await Promise.all([finishOnboarding(user.uid, legacy, legacy), finishOnboarding(user.uid, legacy, legacy)]);
    expect((await getUserProfile(user.uid))?.onboardingStatus).toBe("completed");
    expect((await getOnboardingProgress(user.uid))?.completedAt).toBeDefined();
    expect((await getUserPreferences(user.uid))?.appearance).toMatchObject({
      theme: "midnight", mode: "dark", midnightAccent: "#0088FF", reducedMotion: true,
    });
    await expect(saveOnboardingProgress(user.uid, saved, saved)).rejects.toBeInstanceOf(OnboardingConflictError);
    await expect(updateDoc(profileRef, {
      onboardingStatus: "not-started", updatedAt: serverTimestamp(),
    })).rejects.toMatchObject(denied);
  } finally {
    const user = auth.currentUser;
    if (user) {
      const adminDb = getAdminFirestore(admin);
      const profile = adminDb.collection("users").doc(user.uid);
      await adminDb.recursiveDelete(profile);
      await deleteUser(user);
    }
    if (outsiderAuth.currentUser) await deleteUser(outsiderAuth.currentUser);
    await Promise.all([terminate(db), terminate(outsiderDb)]);
    await Promise.all([deleteApp(outsiderApp), deleteApp(getApp("foundation-owner"))]);
    await deleteAdminApp(admin);
    vi.unstubAllEnvs();
  }
}, 60_000);
