import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";

import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
} from "firebase/firestore";

import {
  createGrowthClientEmulatorHarness,
  GROWTH_CLIENT_EMULATOR_ENABLED,
  type GrowthClientEmulatorHarness,
} from "./clientEmulatorHarness";

import { COLLECTIONS } from "@/config/database";

const describeEmulator =
  GROWTH_CLIENT_EMULATOR_ENABLED
    ? describe
    : describe.skip;

describeEmulator(
  "Growth authenticated client emulator harness",
  () => {
    let harness: GrowthClientEmulatorHarness;

    beforeAll(async () => {
      harness =
        await createGrowthClientEmulatorHarness();
    }, 30000);

    afterEach(async () => {
      if (harness) {
        await harness.cleanup();
      }
    }, 30000);

    afterAll(async () => {
      if (harness) {
        await harness.close();
      }
    }, 30000);

    function path(userId: string): string {
      return [
        COLLECTIONS.USERS,
        userId,
        COLLECTIONS.GROWTH_LEARNING_ITEMS,
        "smoke-item",
      ].join("/");
    }

    async function seed(userId: string) {
      const data = {
        id: "smoke-item",
        userId,
        title: "Harness smoke test",
        version: 1,
      };

      await harness.database
        .doc(path(userId))
        .set(data);

      return data;
    }

    it("reads Admin-created data as its authenticated owner", async () => {
      const owner = harness.createUser();

      const expected = await seed(owner);

      const database =
        harness.authenticatedDatabase(owner);

      const snapshot = await getDocFromServer(
        doc(database, path(owner)),
      );

      expect(snapshot.exists()).toBe(true);
      expect(snapshot.data()).toEqual(expected);
    });

    it("lists owner-readable documents", async () => {
      const owner = harness.createUser();

      await seed(owner);

      const database =
        harness.authenticatedDatabase(owner);

      const snapshot = await getDocsFromServer(
        collection(
          database,
          COLLECTIONS.USERS,
          owner,
          COLLECTIONS.GROWTH_LEARNING_ITEMS,
        ),
      );

      expect(snapshot.size).toBe(1);

      expect(snapshot.docs[0].id)
        .toBe("smoke-item");
    });

    it("denies authenticated cross-user reads", async () => {
      const owner = harness.createUser();
      const outsider = harness.createUser();

      await seed(owner);

      const database =
        harness.authenticatedDatabase(outsider);

      await expect(
        getDocFromServer(
          doc(database, path(owner)),
        ),
      ).rejects.toMatchObject({
        code: "permission-denied",
      });
    });

    it("denies authenticated cross-user collection reads", async () => {
      const owner = harness.createUser();
      const outsider = harness.createUser();

      await seed(owner);

      const database =
        harness.authenticatedDatabase(outsider);

      await expect(
        getDocsFromServer(
          collection(
            database,
            COLLECTIONS.USERS,
            owner,
            COLLECTIONS.GROWTH_LEARNING_ITEMS,
          ),
        ),
      ).rejects.toMatchObject({
        code: "permission-denied",
      });
    });

    it("denies unauthenticated document reads", async () => {
      const owner = harness.createUser();

      await seed(owner);

      const database =
        harness.unauthenticatedDatabase();

      await expect(
        getDocFromServer(
          doc(database, path(owner)),
        ),
      ).rejects.toMatchObject({
        code: "permission-denied",
      });
    });

    it("denies unauthenticated collection reads", async () => {
      const owner = harness.createUser();

      await seed(owner);

      const database =
        harness.unauthenticatedDatabase();

      await expect(
        getDocsFromServer(
          collection(
            database,
            COLLECTIONS.USERS,
            owner,
            COLLECTIONS.GROWTH_LEARNING_ITEMS,
          ),
        ),
      ).rejects.toMatchObject({
        code: "permission-denied",
      });
    });

    it("preserves separate authenticated user contexts", async () => {
      const first = harness.createUser();
      const second = harness.createUser();

      const firstData = await seed(first);
      const secondData = await seed(second);

      const firstDatabase =
        harness.authenticatedDatabase(first);

      const secondDatabase =
        harness.authenticatedDatabase(second);

      expect(
        (
          await getDocFromServer(
            doc(firstDatabase, path(first)),
          )
        ).data(),
      ).toEqual(firstData);

      expect(
        (
          await getDocFromServer(
            doc(secondDatabase, path(second)),
          )
        ).data(),
      ).toEqual(secondData);

      await expect(
        getDocFromServer(
          doc(firstDatabase, path(second)),
        ),
      ).rejects.toMatchObject({
        code: "permission-denied",
      });

      await expect(
        getDocFromServer(
          doc(secondDatabase, path(first)),
        ),
      ).rejects.toMatchObject({
        code: "permission-denied",
      });
    });

    it("returns a missing snapshot for an authorized missing document", async () => {
      const owner = harness.createUser();

      const database =
        harness.authenticatedDatabase(owner);

      const snapshot = await getDocFromServer(
        doc(database, path(owner)),
      );

      expect(snapshot.exists()).toBe(false);
    });

    it("denies direct owner creation", async () => {
      const owner = harness.createUser();

      const database =
        harness.authenticatedDatabase(owner);

      await expect(
        setDoc(
          doc(database, path(owner)),
          {
            id: "smoke-item",
            userId: owner,
          },
        ),
      ).rejects.toMatchObject({
        code: "permission-denied",
      });

      expect(
        (
          await harness.database
            .doc(path(owner))
            .get()
        ).exists,
      ).toBe(false);
    });

    it("denies direct owner updates and preserves stored data", async () => {
      const owner = harness.createUser();

      const expected = await seed(owner);

      const database =
        harness.authenticatedDatabase(owner);

      await expect(
        updateDoc(
          doc(database, path(owner)),
          { title: "Unauthorized update" },
        ),
      ).rejects.toMatchObject({
        code: "permission-denied",
      });

      expect(
        (
          await harness.database
            .doc(path(owner))
            .get()
        ).data(),
      ).toEqual(expected);
    });

    it("denies direct owner deletion", async () => {
      const owner = harness.createUser();

      const expected = await seed(owner);

      const database =
        harness.authenticatedDatabase(owner);

      await expect(
        deleteDoc(
          doc(database, path(owner)),
        ),
      ).rejects.toMatchObject({
        code: "permission-denied",
      });

      expect(
        (
          await harness.database
            .doc(path(owner))
            .get()
        ).data(),
      ).toEqual(expected);
    });

    it("rejects unregistered authenticated test users", () => {
      expect(() =>
        harness.authenticatedDatabase(
          "growth-client-test-unregistered",
        ),
      ).toThrow(
        "Unregistered Growth client test user.",
      );
    });

    it("rejects users outside the test namespace", () => {
      expect(() =>
        harness.authenticatedDatabase(
          "ordinary-user",
        ),
      ).toThrow(
        "Unsafe Growth client test user.",
      );
    });

    it("removes registered test data during cleanup", async () => {
      const owner = harness.createUser();

      await seed(owner);

      await harness.cleanup();

      expect(
        (
          await harness.database
            .doc(path(owner))
            .get()
        ).exists,
      ).toBe(false);

      expect(() =>
        harness.authenticatedDatabase(owner),
      ).toThrow(
        "Unregistered Growth client test user.",
      );
    });
  },
);
