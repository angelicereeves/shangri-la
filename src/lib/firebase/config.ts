import type { FirebaseOptions } from "firebase/app";

export const useFirebaseEmulators =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";

if (process.env.NODE_ENV === "development" && !useFirebaseEmulators) {
  throw new Error("Development requires NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true.");
}

const firebaseConfig = (
  useFirebaseEmulators
    ? {
        apiKey: "demo-api-key",
        authDomain: "demo-shangri-la.firebaseapp.com",
        projectId: "demo-shangri-la",
        storageBucket: "demo-shangri-la.appspot.com",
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