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

import {
  runGrowthOrganizationTransaction,
} from "../transactionRunner";

import {
  createGrowthDomainCandidate,
  createGrowthCategoryCandidate,
  createGrowthSubcategoryCandidate,
  createGrowthTagCandidate,
} from "../entityConstruction";

import {
  deriveGrowthEntityReservationIdentity,
} from "../entityReservationIdentity";

import {
  deriveGrowthOrganizationNameReservationId,
} from "../nameReservationIdentity";

import type {
  GrowthOrganizationMutationHandler,
} from "../transactionContracts";

import type {
  GrowthOrganizationOperation,
} from "@/types/growth/organizationOperations";

import { handleGrowthArchiveDomain } from "./archiveDomain";
import { handleGrowthArchiveCategory } from "./archiveCategory";
import { handleGrowthArchiveSubcategory } from "./archiveSubcategory";
import { handleGrowthArchiveTag } from "./archiveTag";

import { handleGrowthRestoreDomain } from "./restoreDomain";
import { handleGrowthRestoreCategory } from "./restoreCategory";
import { handleGrowthRestoreSubcategory } from "./restoreSubcategory";
import { handleGrowthRestoreTag } from "./restoreTag";

import { handleGrowthCreateDomain } from "./createDomain";

const ENABLED =
  process.env.GROWTH_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la";
const EMULATOR_HOST = testFirestoreHost;
const USER_PREFIX = "growth-lifecycle-test-";

const CREATED_AT = "2026-12-13T12:00:00.000Z";
const ARCHIVED_AT = "2026-12-14T12:00:00.000Z";
const UPDATED_AT = "2026-12-16T12:00:00.000Z";
const RESTORED_AT = "2026-12-16T13:00:00.000Z";

const KINDS = [
  "domain",
  "category",
  "subcategory",
  "tag",
] as const;

type Kind = typeof KINDS[number];
type Action = "archive" | "restore";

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
  "Growth lifecycle Firestore integration",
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
        `growth-lifecycle-${randomUUID()}`,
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

    async function createFixture(
      kind: Kind,
      options: {
        archived?: boolean;
        archivedDomain?: boolean;
        archivedCategory?: boolean;
        missingReservation?: boolean;
      } = {},
    ) {
      assertSafeEnvironment();

      const userId =
        `${USER_PREFIX}${randomUUID()}`;

      testUsers.add(userId);

      function context(generatedEntityId: string) {
        return {
          userId,
          generatedEntityId,
          timestamp: CREATED_AT,
        };
      }

      const domain = createGrowthDomainCandidate(
        context("domain-001"),
        {
          name: "Professional development",
          order: 0,
        },
      );

      const category = createGrowthCategoryCandidate(
        context("category-001"),
        {
          domainId: domain.entity.id,
          name: "Software development",
          order: 1,
        },
      );

      const subcategory =
        createGrowthSubcategoryCandidate(
          context("subcategory-001"),
          {
            categoryId: category.entity.id,
            name: "Frontend development",
            order: 2,
          },
        );

      const tag = createGrowthTagCandidate(
        context("tag-001"),
        {
          name: "Practice",
        },
      );

      const fixtures = {
        domain: {
          candidate: domain,
          collection: COLLECTIONS.GROWTH_DOMAINS,
          identity: deriveGrowthEntityReservationIdentity({
            kind: "domain",
            entity: domain.entity,
          }),
        },
        category: {
          candidate: category,
          collection: COLLECTIONS.GROWTH_CATEGORIES,
          identity: deriveGrowthEntityReservationIdentity({
            kind: "category",
            entity: category.entity,
          }),
        },
        subcategory: {
          candidate: subcategory,
          collection: COLLECTIONS.GROWTH_CATEGORIES,
          identity: deriveGrowthEntityReservationIdentity({
            kind: "subcategory",
            entity: subcategory.entity,
          }),
        },
        tag: {
          candidate: tag,
          collection: COLLECTIONS.GROWTH_TAGS,
          identity: deriveGrowthEntityReservationIdentity({
            kind: "tag",
            entity: tag.entity,
          }),
        },
      };

      const user = database
        .collection(COLLECTIONS.USERS)
        .doc(userId);

      const batch = database.batch();

      for (const fixtureKind of KINDS) {
        const fixture = fixtures[fixtureKind];

        const archived =
          (fixtureKind === kind && options.archived) ||
          (fixtureKind === "domain" &&
            options.archivedDomain) ||
          (fixtureKind === "category" &&
            options.archivedCategory);

        const document = {
          ...fixture.candidate.document,
          ...(archived
            ? {
                archivedAt: ARCHIVED_AT,
                updatedAt: ARCHIVED_AT,
                version: 2,
              }
            : {}),
        };

        batch.set(
          user
            .collection(fixture.collection)
            .doc(fixture.candidate.entity.id),
          document,
        );

        if (
          fixtureKind === kind &&
          options.missingReservation
        ) {
          continue;
        }

        const reservationId =
          deriveGrowthOrganizationNameReservationId(
            fixture.identity,
          );

        batch.set(
          user
            .collection(COLLECTIONS.GROWTH_UNIQUE_KEYS)
            .doc(reservationId),
          {
            id: reservationId,
            userId,
            entityId: fixture.candidate.entity.id,
            scope: fixture.identity.scope,
            normalizedName:
              fixture.identity.normalizedName,
            createdAt: CREATED_AT,
          },
        );
      }

      await batch.commit();

      const target = fixtures[kind];
      const entityId = target.candidate.entity.id;

      const entityRef = user
        .collection(target.collection)
        .doc(entityId);

      const receiptCollection = user.collection(
        COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
      );

      async function readEntity() {
        return (await entityRef.get()).data()!;
      }

      function execute<
        Operation extends GrowthOrganizationOperation,
      >(
        operationType: Operation,
        handler: GrowthOrganizationMutationHandler<Operation>,
        expectedVersion: number,
        operationId: string,
        timestamp: string,
      ) {
        assertSafeEnvironment();

        return runGrowthOrganizationTransaction(
          operationType,
          {
            userId,
            request: {
              operationId,
              operationType,
              payload: {
                entityId,
                expectedVersion,
              },
            } as Parameters<
              GrowthOrganizationMutationHandler<Operation>
            >[0]["request"],
            handler,
          },
          {
            database,
            createTimestamp: () => timestamp,
            generateEntityId: () => randomUUID(),
          },
        );
      }

      function run(
        action: Action,
        expectedVersion: number,
        operationId = randomUUID(),
        timestamp = UPDATED_AT,
      ) {
        switch (kind) {
          case "domain":
            return action === "archive"
              ? execute(
                  "organization.archiveDomain",
                  handleGrowthArchiveDomain,
                  expectedVersion,
                  operationId,
                  timestamp,
                )
              : execute(
                  "organization.restoreDomain",
                  handleGrowthRestoreDomain,
                  expectedVersion,
                  operationId,
                  timestamp,
                );

          case "category":
            return action === "archive"
              ? execute(
                  "organization.archiveCategory",
                  handleGrowthArchiveCategory,
                  expectedVersion,
                  operationId,
                  timestamp,
                )
              : execute(
                  "organization.restoreCategory",
                  handleGrowthRestoreCategory,
                  expectedVersion,
                  operationId,
                  timestamp,
                );

          case "subcategory":
            return action === "archive"
              ? execute(
                  "organization.archiveSubcategory",
                  handleGrowthArchiveSubcategory,
                  expectedVersion,
                  operationId,
                  timestamp,
                )
              : execute(
                  "organization.restoreSubcategory",
                  handleGrowthRestoreSubcategory,
                  expectedVersion,
                  operationId,
                  timestamp,
                );

          case "tag":
            return action === "archive"
              ? execute(
                  "organization.archiveTag",
                  handleGrowthArchiveTag,
                  expectedVersion,
                  operationId,
                  timestamp,
                )
              : execute(
                  "organization.restoreTag",
                  handleGrowthRestoreTag,
                  expectedVersion,
                  operationId,
                  timestamp,
                );
        }
      }

      return {
        userId,
        entityId,
        entityRef,
        receiptCollection,
        readEntity,
        readState: () => readState(userId),
        run,
      };
    }

    type Fixture = Awaited<
      ReturnType<typeof createFixture>
    >;

    async function expectRejectedWithoutWrites(
      fixture: Fixture,
      action: Action,
      expectedVersion: number,
    ) {
      const before = await fixture.readState();

      await expect(
        fixture.run(action, expectedVersion),
      ).rejects.toThrow();

      expect(await fixture.readState())
        .toStrictEqual(before);
    }

    function withoutReceipts(
      state: Awaited<ReturnType<typeof readState>>,
    ) {
      return state.filter(
        (entry) =>
          !entry.path.includes(
            `/${COLLECTIONS.GROWTH_OPERATION_RECEIPTS}/`,
          ),
      );
    }

    describe.each(KINDS)(
      "%s lifecycle",
      (kind) => {
        it("archives and restores without changing other documents", async () => {
          const fixture = await createFixture(kind);

          const original = await fixture.readEntity();
          const before = withoutReceipts(
            await fixture.readState(),
          );

          await fixture.run("archive", 1);

          const archived = {
            ...original,
            archivedAt: UPDATED_AT,
            updatedAt: UPDATED_AT,
            version: 2,
          };

          expect(await fixture.readEntity())
            .toStrictEqual(archived);

          expect(
            withoutReceipts(await fixture.readState()),
          ).toStrictEqual(
            before.map((entry) =>
              entry.path === fixture.entityRef.path
                ? { ...entry, data: archived }
                : entry,
            ),
          );

          await fixture.run(
            "restore",
            2,
            randomUUID(),
            RESTORED_AT,
          );

          const restored = {
            ...original,
            updatedAt: RESTORED_AT,
            version: 3,
          };

          expect(await fixture.readEntity())
            .toStrictEqual(restored);

          expect(await fixture.readEntity())
            .not.toHaveProperty("archivedAt");

          expect(
            withoutReceipts(await fixture.readState()),
          ).toStrictEqual(
            before.map((entry) =>
              entry.path === fixture.entityRef.path
                ? { ...entry, data: restored }
                : entry,
            ),
          );

          expect(
            (await fixture.receiptCollection.get()).size,
          ).toBe(2);
        }, 30000);

        it("rejects archiving an archived entity", async () => {
          const fixture = await createFixture(kind, {
            archived: true,
          });

          await expectRejectedWithoutWrites(
            fixture,
            "archive",
            2,
          );
        });

        it("rejects restoring an active entity", async () => {
          const fixture = await createFixture(kind);

          await expectRejectedWithoutWrites(
            fixture,
            "restore",
            1,
          );
        });
      },
    );

    it.each(["archive", "restore"] as const)(
      "rejects a stale version during %s",
      async (action) => {
        const fixture = await createFixture("domain", {
          archived: action === "restore",
        });

        await expectRejectedWithoutWrites(
          fixture,
          action,
          99,
        );
      },
    );

    it.each(["archive", "restore"] as const)(
      "rejects a missing reservation during %s",
      async (action) => {
        const fixture = await createFixture("tag", {
          archived: action === "restore",
          missingReservation: true,
        });

        await expectRejectedWithoutWrites(
          fixture,
          action,
          action === "archive" ? 1 : 2,
        );
      },
    );

    const ancestorCases = [
      {
        kind: "category",
        options: { archivedDomain: true },
      },
      {
        kind: "subcategory",
        options: { archivedDomain: true },
      },
      {
        kind: "subcategory",
        options: { archivedCategory: true },
      },
    ] as const;

    it.each(ancestorCases)(
      "rejects restoration beneath an archived ancestor: $kind $options",
      async ({ kind, options }) => {
        const fixture = await createFixture(kind, {
          ...options,
          archived: true,
        });

        await expectRejectedWithoutWrites(
          fixture,
          "restore",
          2,
        );
      },
    );

    it.each(ancestorCases)(
      "allows independent archival beneath an archived ancestor: $kind $options",
      async ({ kind, options }) => {
        const fixture = await createFixture(
          kind,
          options,
        );

        const original = await fixture.readEntity();
        const before = withoutReceipts(
          await fixture.readState(),
        );

        await fixture.run("archive", 1);

        const archived = {
          ...original,
          archivedAt: UPDATED_AT,
          updatedAt: UPDATED_AT,
          version: 2,
        };

        expect(
          withoutReceipts(await fixture.readState()),
        ).toStrictEqual(
          before.map((entry) =>
            entry.path === fixture.entityRef.path
              ? { ...entry, data: archived }
              : entry,
          ),
        );

        expect(
          (await fixture.receiptCollection.get()).size,
        ).toBe(1);
      },
    );

    it.each(["archive", "restore"] as const)(
      "replays a historical %s receipt without new writes",
      async (action) => {
        const fixture = await createFixture("domain", {
          archived: action === "restore",
        });

        const operationId = randomUUID();

        const version =
          action === "archive" ? 1 : 2;

        const first = await fixture.run(
          action,
          version,
          operationId,
        );

        await fixture.run(
          action === "archive" ? "restore" : "archive",
          version + 1,
          randomUUID(),
          RESTORED_AT,
        );

        const before = await fixture.readState();

        const replay = await fixture.run(
          action,
          version,
          operationId,
          RESTORED_AT,
        );

        expect(replay).toStrictEqual(first);

        expect(await fixture.readState())
          .toStrictEqual(before);
      },
    );

    it("prevents reuse of an archived domain name", async () => {
      const fixture = await createFixture("domain");

      await fixture.run("archive", 1);

      const before = await fixture.readState();

      await expect(
        runGrowthOrganizationTransaction(
          "organization.createDomain",
          {
            userId: fixture.userId,
            request: {
              operationId: randomUUID(),
              operationType: "organization.createDomain",
              payload: {
                name: "Professional development",
                order: 1,
              },
            },
            handler: handleGrowthCreateDomain,
          },
          {
            database,
            createTimestamp: () => RESTORED_AT,
            generateEntityId: () => randomUUID(),
          },
        ),
      ).rejects.toThrow();

      expect(await fixture.readState())
        .toStrictEqual(before);
    });

    it("commits only one concurrent archival", async () => {
      const fixture = await createFixture("category");

      const original = await fixture.readEntity();
      const before = withoutReceipts(
        await fixture.readState(),
      );

      const results = await Promise.allSettled([
        fixture.run("archive", 1),
        fixture.run("archive", 1),
      ]);

      expect(
        results.filter(
          (result) => result.status === "fulfilled",
        ),
      ).toHaveLength(1);

      expect(
        results.filter(
          (result) => result.status === "rejected",
        ),
      ).toHaveLength(1);

      const archived = {
        ...original,
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
        version: 2,
      };

      expect(await fixture.readEntity())
        .toStrictEqual(archived);

      expect(
        withoutReceipts(await fixture.readState()),
      ).toStrictEqual(
        before.map((entry) =>
          entry.path === fixture.entityRef.path
            ? { ...entry, data: archived }
            : entry,
        ),
      );

      expect(
        (await fixture.receiptCollection.get()).size,
      ).toBe(1);
    }, 30000);

    it("isolates lifecycle mutations between users", async () => {
      const first = await createFixture("tag");
      const second = await createFixture("tag");

      expect(first.entityId).toBe(second.entityId);

      const secondBefore = await second.readState();

      const operationId = randomUUID();

      await first.run(
        "archive",
        1,
        operationId,
      );

      expect(await second.readState())
        .toStrictEqual(secondBefore);

      const firstBefore = await first.readState();

      await second.run(
        "archive",
        1,
        operationId,
      );

      expect(await first.readState())
        .toStrictEqual(firstBefore);

      expect(
        (await first.receiptCollection.get()).size,
      ).toBe(1);

      expect(
        (await second.receiptCollection.get()).size,
      ).toBe(1);
    });
  },
);
