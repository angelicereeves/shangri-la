import type { FirebaseOptions } from "firebase/app";

export const useFirebaseEmulators =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";

if (process.env.NODE_ENV === "development" && !useFirebaseEmulators) {
  throw new Error("Development requires NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true.");
}

function resolveEmulatorPort(
  value: string | undefined,
  fallback: number
): number {
  if (value === undefined) {
    return fallback;
  }

  if (!/^\d+$/.test(value)) {
    throw new Error("Invalid Firebase emulator port.");
  }

  const port = Number(value);

  if (
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error("Invalid Firebase emulator port.");
  }

  return port;
}

export const emulatorProjectId =
  process.env.NEXT_PUBLIC_FIREBASE_EMULATOR_PROJECT_ID ??
  "demo-shangri-la";

if (
  useFirebaseEmulators &&
  !/^demo-[a-z0-9-]+$/.test(emulatorProjectId)
) {
  throw new Error(
    "Firebase emulator mode requires a demo project ID."
  );
}

export const authEmulatorPort =
  useFirebaseEmulators
    ? resolveEmulatorPort(
        process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_PORT,
        9099
      )
    : 9099;

export const firestoreEmulatorPort =
  useFirebaseEmulators
    ? resolveEmulatorPort(
        process.env.NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT,
        8085
      )
    : 8085;

if (
  useFirebaseEmulators &&
  authEmulatorPort === firestoreEmulatorPort
) {
  throw new Error(
    "Firebase emulator ports must be different."
  );
}

const firebaseConfig = (
  useFirebaseEmulators
    ? {
        apiKey: "demo-api-key",
        authDomain: `${emulatorProjectId}.firebaseapp.com`,
        projectId: emulatorProjectId,
        storageBucket: `${emulatorProjectId}.appspot.com`,
        messagingSenderId: "000000000000",
        appId: "1:000000000000:web:demo",
      }
    : {
        apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,

        authDomain:
          process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,

        projectId:
          process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,

        storageBucket:
          process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,

        messagingSenderId:
          process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,

        appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
      }
) satisfies FirebaseOptions;

const requiredFields = [
  "apiKey",
  "authDomain",
  "projectId",
  "appId",
] as const;

for (const field of requiredFields) {
  if (!firebaseConfig[field]?.trim()) {
    throw new Error(
      `Missing Firebase configuration: ${field}. Check your .env.local file.`
    );
  }
}

export default firebaseConfig;