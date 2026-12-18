import { readFileSync } from "node:fs";
import {
  collection, deleteDoc, doc, getDocFromServer, getDocsFromServer, setDoc, updateDoc,
} from "firebase/firestore";
import { expect, it } from "vitest";
import { COLLECTIONS } from "@/config/database";
import {
  createGrowthClientEmulatorHarness,
  GROWTH_CLIENT_EMULATOR_ENABLED,
} from "../testing/clientEmulatorHarness";

const privateCollections = [
  COLLECTIONS.GROWTH_UNIQUE_KEYS,
  COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
];

// A catch-all denial alone would also pass the runtime checks.
it("declares explicit server-only rules for keys and receipts", () => {
  const rules = readFileSync("firestore.rules", "utf8")
    .replace(/\/\/.*$/gm, "").replace(/\s+/g, " ");
  for (const name of privateCollections) {
    expect(rules).toContain(
      `match /users/{uid}/${name}/{id} { allow read, write: if false; }`,
    );
  }
});

it.runIf(GROWTH_CLIENT_EMULATOR_ENABLED)(
  "denies private documents to owners, other users and anonymous clients",
  async () => {
    const harness = await createGrowthClientEmulatorHarness();
    try {
      const owner = harness.createUser();
      const clients = [
        harness.authenticatedDatabase(owner),
        harness.authenticatedDatabase(harness.createUser()),
        harness.unauthenticatedDatabase(),
      ];
      for (const name of privateCollections) {
        const path = `users/${owner}/${name}`;
        const stored = harness.database.doc(`${path}/existing`);
        await stored.create({ protected: true });
        for (const db of clients) {
          const ref = doc(db, stored.path);
          const denied = { code: "permission-denied" };
          await expect(getDocFromServer(ref)).rejects.toMatchObject(denied);
          await expect(getDocsFromServer(collection(db, path))).rejects.toMatchObject(denied);
          await expect(setDoc(doc(db, path, "new"), {})).rejects.toMatchObject(denied);
          await expect(updateDoc(ref, { protected: false })).rejects.toMatchObject(denied);
          await expect(setDoc(ref, {})).rejects.toMatchObject(denied);
          await expect(deleteDoc(ref)).rejects.toMatchObject(denied);
        }
        expect((await stored.get()).data()).toEqual({ protected: true });
      }
    } finally {
      await harness.close();
    }
  }, 30000,
);

// The other client suites exercise learning, practice, paths, personal and Career.
it.runIf(GROWTH_CLIENT_EMULATOR_ENABLED)(
  "keeps organization and skill data owner-readable and server-written",
  async () => {
    const harness = await createGrowthClientEmulatorHarness();
    try {
      const owner = harness.createUser();
      const db = harness.authenticatedDatabase(owner);
      const other = harness.authenticatedDatabase(harness.createUser());
      const denied = { code: "permission-denied" };
      for (const name of [
        COLLECTIONS.GROWTH_DOMAINS, COLLECTIONS.GROWTH_CATEGORIES,
        COLLECTIONS.GROWTH_TAGS, COLLECTIONS.GROWTH_SKILLS,
        COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
      ]) {
        const path = ["users", owner, name, "existing"] as const;
        await harness.database.doc(path.join("/")).create({ userId: owner });
        const ref = doc(db, ...path);
        expect((await getDocFromServer(ref)).data()).toEqual({ userId: owner });
        await expect(getDocFromServer(doc(other, ...path))).rejects.toMatchObject(denied);
        await expect(getDocsFromServer(collection(other, "users", owner, name)))
          .rejects.toMatchObject(denied);
        await expect(setDoc(doc(db, "users", owner, name, "new"), { userId: owner }))
          .rejects.toMatchObject(denied);
        await expect(updateDoc(ref, { changed: true })).rejects.toMatchObject(denied);
        await expect(deleteDoc(ref)).rejects.toMatchObject(denied);
      }
    } finally {
      await harness.close();
    }
  }, 30000,
);
