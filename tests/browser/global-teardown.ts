import { readFile } from "node:fs/promises";
import path from "node:path";

export default async function globalTeardown() {
  if (process.env.PLAYWRIGHT_USE_EMULATORS !== "1") return;

  const accountFile = path.resolve(process.cwd(), "test-results/browser-accounts.json");

  try {
    const accounts = JSON.parse(await readFile(accountFile, "utf8")) as { uid: string }[];
    process.env.GCLOUD_PROJECT = "demo-shangri-la-relationship";
    process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8185";
    process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9199";

    const { initializeApp } = await import("firebase-admin/app");
    const { getAuth } = await import("firebase-admin/auth");
    const { getFirestore } = await import("firebase-admin/firestore");

    const app = initializeApp({ projectId: "demo-shangri-la-relationship" }, "browser-teardown");
    for (const account of accounts) {
      await getAuth(app).deleteUser(account.uid);
      await getFirestore(app).recursiveDelete(
        getFirestore(app).collection("users").doc(account.uid),
      );
    }
  } catch {
    // The emulator is disposable; teardown must not mask browser failures.
  }
}
