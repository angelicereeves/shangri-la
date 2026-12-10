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
  emulatorProjectId,
  authEmulatorPort,
  firestoreEmulatorPort,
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

const emulatorState = globalThis as typeof globalThis & {
  __shangriLaEmulatorsConnected?: boolean;
};

if (
  useFirebaseEmulators &&
  !emulatorState.__shangriLaEmulatorsConnected
) {
  if (app.options.projectId !== emulatorProjectId) {
    throw new Error(
      "Firebase emulator mode requires the isolated demo project."
    );
  }

  connectAuthEmulator(
    auth,
    `http://127.0.0.1:${authEmulatorPort}`,
    {
      disableWarnings: false,
    }
  );

  connectFirestoreEmulator(
    db,
    "127.0.0.1",
    firestoreEmulatorPort
  );

  emulatorState.__shangriLaEmulatorsConnected = true;
}

export { app, auth, db };