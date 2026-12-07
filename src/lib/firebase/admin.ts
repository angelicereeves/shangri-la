import "server-only";

import {
  applicationDefault,
  getApp,
  getApps,
  initializeApp,
} from "firebase-admin/app";

import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

function initializeFirebaseAdmin() {
  if (getApps().length > 0) {
    return getApp();
  }

  const usingEmulators = Boolean(
    process.env.FIRESTORE_EMULATOR_HOST ||
      process.env.FIREBASE_AUTH_EMULATOR_HOST
  );

  if (usingEmulators) {
    if (
      !process.env.FIRESTORE_EMULATOR_HOST ||
      !process.env.FIREBASE_AUTH_EMULATOR_HOST
    ) {
      throw new Error(
        "Both Firebase emulators must be configured."
      );
    }

    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "Firebase emulators cannot be used in production."
      );
    }

    return initializeApp({
      projectId: "demo-shangri-la",
    });
  }

  if (process.env.NODE_ENV === "development") {
    throw new Error("Development requires both Firebase emulators for server operations.");
  }

  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;

  if (!projectId) {
    throw new Error(
      "Firebase Admin project ID is not configured."
    );
  }

  return initializeApp({
    credential: applicationDefault(),
    projectId,
  });
}

export function getFirebaseAdminAuth() {
  return getAuth(initializeFirebaseAdmin());
}

export function getFirebaseAdminFirestore() {
  return getFirestore(initializeFirebaseAdmin());
}