import {
  initializeApp,
  getApps,
  getApp,
} from "firebase/app";

import {
  getAuth,
  connectAuthEmulator,
} from "firebase/auth";

import {
  getFirestore,
  connectFirestoreEmulator,
} from "firebase/firestore";

import firebaseConfig, {
  useFirebaseEmulators,
} from "./config";

const app = getApps().some(
  (existingApp) => existingApp.name === "[DEFAULT]"
)
  ? getApp()
  : initializeApp(firebaseConfig);

const auth = getAuth(app);

const db = getFirestore(app);

/* =========================================================
   Firebase emulator connections
========================================================= */

function localEmulatorPort(value: string | undefined, fallback: number): number {
  const port = Number(value ?? fallback);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Invalid Firebase emulator port.");
  }
  return port;
}

const emulatorState = globalThis as typeof globalThis & {
  __shangriLaEmulatorsConnected?: boolean;
};

if (
  useFirebaseEmulators &&
  !emulatorState.__shangriLaEmulatorsConnected
) {
  if (app.options.projectId !== "demo-shangri-la") {
    throw new Error(
      "Firebase emulator mode requires the isolated demo project."
    );
  }

  connectAuthEmulator(
    auth,
    `http://127.0.0.1:${localEmulatorPort(process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_PORT, 9099)}`,
    {
      disableWarnings: false,
    }
  );

  connectFirestoreEmulator(
    db,
    "127.0.0.1",
    localEmulatorPort(process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_PORT, 8085)
  );

  emulatorState.__shangriLaEmulatorsConnected = true;
}

export { app, auth, db };