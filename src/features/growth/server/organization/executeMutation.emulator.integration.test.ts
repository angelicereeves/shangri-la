import { testFirestoreHost } from "@/features/growth/testing/serverEmulators";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { randomUUID } from "node:crypto";

import {
  initializeApp,
  deleteApp,
  type App,
} from "firebase-admin/app";

import {
  getFirestore,
  type Firestore,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";


import type {
  GrowthOrganizationOperation,
} from "@/types/growth/organizationOperations";

import {
  executeGrowthOrganizationMutation,
} from "./executeMutation";

import {
  createGrowthOrganizationTransactionDependencies,
} from "./transactionDependencies";

const adminMock = vi.hoisted(() => ({
  getFirestore: vi.fn(),
}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: adminMock.getFirestore,
}));

const ENABLED =
  process.env.GROWTH_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la";
const EMULATOR_HOST = testFirestoreHost;
const USER_PREFIX = "growth-dispatcher-test-";

const COLLECTION_NAMES = [
  COLLECTIONS.GROWTH_DOMAINS,
  COLLECTIONS.GROWTH_CATEGORIES,
  COLLECTIONS.GROWTH_TAGS,
  COLLECTIONS.GROWTH_UNIQUE_KEYS,
  COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
] as const;

const describeEmulator =
  ENABLED ? describe : describe.skip;

describeEmulator(
  "Growth production dispatcher Firestore integration",
  () => {
    let app: App | undefined;
    let database: Firestore;
    let originalEmulatorHost: string | undefined;
    let emulatorConfigured = false;

    const testUsers = new Set<string>();

    function assertSafeEnvironment() {
      if (
        !emulatorConfigured ||
        app?.options.projectId !== PROJECT_ID ||
        process.env.FIRESTORE_EMULATOR_HOST !==
          EMULATOR_HOST
      ) {
        throw new Error(
          "Unsafe Firestore environment.",
        );
      }
    }

    beforeAll(() => {
      originalEmulatorHost =
        process.env.FIRESTORE_EMULATOR_HOST;

      if (
        originalEmulatorHost !== undefined &&
        originalEmulatorHost !== EMULATOR_HOST
      ) {
        throw new Error(
          "Unexpected Firestore emulator host.",
        );
      }

      process.env.FIRESTORE_EMULATOR_HOST =
        EMULATOR_HOST;

      emulatorConfigured = true;

      app = initializeApp(
        { projectId: PROJECT_ID },
        `growth-dispatcher-${randomUUID()}`,
      );

      database = getFirestore(app);

      assertSafeEnvironment();
    });

    afterEach(async () => {
      if (!database || !emulatorConfigured) {
        return;
      }

      assertSafeEnvironment();

      for (const userId of testUsers) {
        if (!userId.startsWith(USER_PREFIX)) {
          throw new Error(
            "Unsafe test user identifier.",
          );
        }

        for (const collectionName of COLLECTION_NAMES) {
          const snapshot = await database
            .collection(COLLECTIONS.USERS)
            .doc(userId)
            .collection(collectionName)
            .get();

          if (snapshot.empty) {
            continue;
          }

          const batch = database.batch();

          for (const document of snapshot.docs) {
            batch.delete(document.ref);
          }

          await batch.commit();
        }

        testUsers.delete(userId);
      }
    }, 30000);

    afterAll(async () => {
      try {
        if (app) {
          await deleteApp(app);
        }
      } finally {
        if (emulatorConfigured) {
          if (originalEmulatorHost === undefined) {
            delete process.env.FIRESTORE_EMULATOR_HOST;
          } else {
            process.env.FIRESTORE_EMULATOR_HOST =
              originalEmulatorHost;
          }
        }
      }
    });

    async function readState(userId: string) {
      assertSafeEnvironment();

      const snapshots = await Promise.all(
        COLLECTION_NAMES.map((collectionName) =>
          database
            .collection(COLLECTIONS.USERS)
            .doc(userId)
            .collection(collectionName)
            .get(),
        ),
      );

      return snapshots
        .flatMap((snapshot) =>
          snapshot.docs.map((document) => ({
            path: document.ref.path,
            data: document.data(),
          })),
        )
        .sort((a, b) =>
          a.path.localeCompare(b.path),
        );
    }


    function createUser() {
      assertSafeEnvironment();

      const userId =
        `${USER_PREFIX}${randomUUID()}`;

      testUsers.add(userId);

      return userId;
    }

    function collection(
      userId: string,
      collectionName: typeof COLLECTION_NAMES[number],
    ) {
      assertSafeEnvironment();

      return database
        .collection(COLLECTIONS.USERS)
        .doc(userId)
        .collection(collectionName);
    }

    async function readEntity(
      userId: string,
      collectionName: typeof COLLECTION_NAMES[number],
      entityId: string,
    ) {
      const snapshot = await collection(
        userId,
        collectionName,
      ).doc(entityId).get();

      expect(snapshot.exists).toBe(true);

      return snapshot.data()!;
    }

    function execute(
      userId: string,
      operationType: GrowthOrganizationOperation,
      payload: unknown,
      operationId = randomUUID(),
    ) {
      assertSafeEnvironment();

      adminMock.getFirestore.mockReturnValue(
        database,
      );

      const dependencies =
        createGrowthOrganizationTransactionDependencies();

      return executeGrowthOrganizationMutation(
        {
          userId,
          request: {
            operationId,
            operationType,
            payload,
          },
        },
        dependencies,
      );
    }

    function createDomain(
      userId: string,
      name = "Professional development",
      operationId = randomUUID(),
    ) {
      return execute(
        userId,
        "organization.createDomain",
        {
          name,
          order: 0,
        },
        operationId,
      );
    }

    async function expectReceiptCount(
      userId: string,
      count: number,
    ) {
      const snapshot = await collection(
        userId,
        COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
      ).get();

      expect(snapshot.size).toBe(count);
    }

    it("creates a canonical domain using production dependencies", async () => {
      const userId = createUser();

      const result = await createDomain(userId);

      expect(result).toStrictEqual({
        entityId: expect.any(String),
        version: 1,
        changed: true,
      });

      const entity = await readEntity(
        userId,
        COLLECTIONS.GROWTH_DOMAINS,
        result.entityId,
      );

      expect(entity).toMatchObject({
        id: result.entityId,
        userId,
        kind: "domain",
        name: "Professional development",
        normalizedName: "professional development",
        order: 0,
        version: 1,
      });

      expect(entity.createdAt)
        .toBe(entity.updatedAt);

      expect(
        new Date(entity.createdAt).toISOString(),
      ).toBe(entity.createdAt);

      const reservations = await collection(
        userId,
        COLLECTIONS.GROWTH_UNIQUE_KEYS,
      ).get();

      expect(reservations.size).toBe(1);

      expect(reservations.docs[0].data())
        .toMatchObject({
          userId,
          entityId: result.entityId,
          normalizedName: "professional development",
        });

      await expectReceiptCount(userId, 1);
    });

    it("creates a complete hierarchy and independent tag through production dispatch", async () => {
      const userId = createUser();

      const domain = await createDomain(userId);

      const category = await execute(
        userId,
        "organization.createCategory",
        {
          name: "Software development",
          domainId: domain.entityId,
          order: 0,
        },
      );

      const subcategory = await execute(
        userId,
        "organization.createSubcategory",
        {
          name: "Frontend development",
          categoryId: category.entityId,
          order: 0,
        },
      );

      const tag = await execute(
        userId,
        "organization.createTag",
        {
          name: "Practice",
        },
      );

      expect(
        await readEntity(
          userId,
          COLLECTIONS.GROWTH_CATEGORIES,
          category.entityId,
        ),
      ).toMatchObject({
        id: category.entityId,
        userId,
        kind: "category",
        domainId: domain.entityId,
        version: 1,
      });

      expect(
        await readEntity(
          userId,
          COLLECTIONS.GROWTH_CATEGORIES,
          subcategory.entityId,
        ),
      ).toMatchObject({
        id: subcategory.entityId,
        userId,
        kind: "subcategory",
        categoryId: category.entityId,
        version: 1,
      });

      expect(
        await readEntity(
          userId,
          COLLECTIONS.GROWTH_TAGS,
          tag.entityId,
        ),
      ).toMatchObject({
        id: tag.entityId,
        userId,
        name: "Practice",
        version: 1,
      });

      const reservations = await collection(
        userId,
        COLLECTIONS.GROWTH_UNIQUE_KEYS,
      ).get();

      expect(reservations.size).toBe(4);

      await expectReceiptCount(userId, 4);
    });

    it("executes update, reorder, archive and restore through production dispatch", async () => {
      const userId = createUser();

      const created = await createDomain(userId);

      const entityId = created.entityId;

      const updated = await execute(
        userId,
        "organization.updateDomain",
        {
          entityId,
          expectedVersion: 1,
          changes: {
            name: "Personal development",
          },
        },
      );

      expect(updated).toStrictEqual({
        entityId,
        version: 2,
        changed: true,
      });

      const reordered = await execute(
        userId,
        "organization.reorderDomain",
        {
          entityId,
          expectedVersion: 2,
          order: 50,
        },
      );

      expect(reordered).toStrictEqual({
        entityId,
        version: 3,
        changed: true,
      });

      const archived = await execute(
        userId,
        "organization.archiveDomain",
        {
          entityId,
          expectedVersion: 3,
        },
      );

      expect(archived).toStrictEqual({
        entityId,
        version: 4,
        changed: true,
      });

      const archivedEntity = await readEntity(
        userId,
        COLLECTIONS.GROWTH_DOMAINS,
        entityId,
      );

      expect(archivedEntity).toMatchObject({
        name: "Personal development",
        order: 50,
        version: 4,
        archivedAt: expect.any(String),
      });

      const restored = await execute(
        userId,
        "organization.restoreDomain",
        {
          entityId,
          expectedVersion: 4,
        },
      );

      expect(restored).toStrictEqual({
        entityId,
        version: 5,
        changed: true,
      });

      const entity = await readEntity(
        userId,
        COLLECTIONS.GROWTH_DOMAINS,
        entityId,
      );

      expect(entity).toMatchObject({
        id: entityId,
        userId,
        name: "Personal development",
        normalizedName: "personal development",
        order: 50,
        version: 5,
      });

      expect(entity)
        .not.toHaveProperty("archivedAt");

      const reservations = await collection(
        userId,
        COLLECTIONS.GROWTH_UNIQUE_KEYS,
      ).get();

      expect(reservations.size).toBe(1);

      expect(reservations.docs[0].data())
        .toMatchObject({
          entityId,
          normalizedName: "personal development",
        });

      await expectReceiptCount(userId, 5);
    });

    it("replays committed receipts and rejects conflicting operation IDs without writes", async () => {
      const userId = createUser();

      const operationId = randomUUID();

      const first = await createDomain(
        userId,
        "Professional development",
        operationId,
      );

      const committed = await readState(userId);

      const replay = await createDomain(
        userId,
        "Professional development",
        operationId,
      );

      expect(replay).toStrictEqual(first);

      expect(await readState(userId))
        .toStrictEqual(committed);

      await expect(
        createDomain(
          userId,
          "Different domain",
          operationId,
        ),
      ).rejects.toThrow();

      expect(await readState(userId))
        .toStrictEqual(committed);

      await expectReceiptCount(userId, 1);
    });

    it("isolates user mutations, reservations and operation receipts", async () => {
      const firstUser = createUser();
      const secondUser = createUser();

      const operationId = randomUUID();

      const first = await createDomain(
        firstUser,
        "Professional development",
        operationId,
      );

      const firstBefore = await readState(
        firstUser,
      );

      const second = await createDomain(
        secondUser,
        "Professional development",
        operationId,
      );

      expect(second.entityId)
        .not.toBe(first.entityId);

      expect(await readState(firstUser))
        .toStrictEqual(firstBefore);

      const secondBefore = await readState(
        secondUser,
      );

      await expect(
        execute(
          secondUser,
          "organization.updateDomain",
          {
            entityId: first.entityId,
            expectedVersion: 1,
            changes: {
              name: "Unauthorized update",
            },
          },
        ),
      ).rejects.toThrow();

      expect(await readState(firstUser))
        .toStrictEqual(firstBefore);

      expect(await readState(secondUser))
        .toStrictEqual(secondBefore);

      await expectReceiptCount(firstUser, 1);
      await expectReceiptCount(secondUser, 1);
    });
  },
);
