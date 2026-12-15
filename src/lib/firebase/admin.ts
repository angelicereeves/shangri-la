import "server-only";

import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
} from "firebase-admin/app";

import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

function getExistingAdminApp(projectId: string) {
  const app = getApps().find((candidate) => candidate.name === "[DEFAULT]");
  if (app && app.options.projectId !== projectId) {
    throw new Error("The existing Firebase Admin app is configured for another project.");
  }
  return app;
}

function initializeFirebaseAdmin() {
  const clientEmulatorModeRequested =
    process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";

  const usingEmulators = Boolean(
    clientEmulatorModeRequested ||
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

    const projectId =
      process.env.NEXT_PUBLIC_FIREBASE_EMULATOR_PROJECT_ID ??
      "demo-shangri-la";

    if (!/^demo-[a-z0-9-]+$/.test(projectId)) {
      throw new Error(
        "Firebase Admin emulator mode requires a demo project ID."
      );
    }

    const hosts = [
      process.env.FIRESTORE_EMULATOR_HOST,
      process.env.FIREBASE_AUTH_EMULATOR_HOST,
    ];

    for (const host of hosts) {
      const match = /^(127\.0\.0\.1|localhost):(\d+)$/.exec(
        host ?? ""
      );

      const port = match ? Number(match[2]) : 0;

      if (
        !match ||
        !Number.isInteger(port) ||
        port < 1 ||
        port > 65535
      ) {
        throw new Error(
          "Firebase Admin emulators require valid localhost addresses."
        );
      }
    }

    if (
      process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true"
    ) {
      const expectedAuthPort = Number(
        process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_PORT ??
        "9099"
      );

      const expectedFirestorePort = Number(
        process.env.NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT ??
        "8085"
      );

      if (
        Number(hosts[0]?.split(":")[1]) !== expectedFirestorePort ||
        Number(hosts[1]?.split(":")[1]) !== expectedAuthPort ||
        expectedAuthPort === expectedFirestorePort
      ) {
        throw new Error(
          "Firebase client and Admin emulator ports must match."
        );
      }
    }

    return getExistingAdminApp(projectId) ?? initializeApp({
      projectId,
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

  const existingApp = getExistingAdminApp(projectId);

  if (existingApp) {
    return existingApp;
  }

  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY;

  if (Boolean(clientEmail) !== Boolean(privateKey)) {
    throw new Error(
      "Firebase Admin credentials are incomplete."
    );
  }

  if (
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== projectId
  ) {
    throw new Error(
      "Firebase client and Admin project IDs must match."
    );
  }

  if (process.env.VERCEL === "1" && (!clientEmail || !privateKey)) {
    throw new Error(
      "Firebase Admin credentials are required on Vercel."
    );
  }

  return initializeApp({
    credential:
      clientEmail && privateKey
        ? cert({
            projectId,
            clientEmail,
            privateKey: privateKey.replace(/\\n/g, "\n"),
          })
        : applicationDefault(),
    projectId,
  });
}

export function getFirebaseAdminAuth() {
  return getAuth(initializeFirebaseAdmin());
}

export function getFirebaseAdminFirestore() {
  return getFirestore(initializeFirebaseAdmin());
}