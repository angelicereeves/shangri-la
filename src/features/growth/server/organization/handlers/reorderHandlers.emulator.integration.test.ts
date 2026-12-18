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

import { handleGrowthReorderDomain } from "./reorderDomain";
import { handleGrowthReorderCategory } from "./reorderCategory";
import { handleGrowthReorderSubcategory } from "./reorderSubcategory";
import { handleGrowthCreateDomain } from "./createDomain";

const ENABLED =
  process.env.GROWTH_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la";
const EMULATOR_HOST = testFirestoreHost;
const USER_PREFIX = "growth-reorder-test-";

const CREATED_AT = "2026-12-13T12:00:00.000Z";
const ARCHIVED_AT = "2026-12-14T12:00:00.000Z";
const UPDATED_AT = "2026-12-16T12:00:00.000Z";
const LATER_AT = "2026-12-16T13:00:00.000Z";

const KINDS = [
  "domain",
  "category",
  "subcategory",
  "tag",
] as const;

const REORDER_KINDS = [
  "domain",
  "category",
  "subcategory",
] as const;

type Kind = typeof REORDER_KINDS[number];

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
  "Growth reorder Firestore integration",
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
        `growth-reorder-${randomUUID()}`,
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
        order: number,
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
                order,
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
        order: number,
        expectedVersion: number,
        operationId = randomUUID(),
        timestamp = UPDATED_AT,
      ) {
        switch (kind) {
          case "domain":
            return execute(
              "organization.reorderDomain",
              handleGrowthReorderDomain,
              order,
              expectedVersion,
              operationId,
              timestamp,
            );

          case "category":
            return execute(
              "organization.reorderCategory",
              handleGrowthReorderCategory,
              order,
              expectedVersion,
              operationId,
              timestamp,
            );

          case "subcategory":
            return execute(
              "organization.reorderSubcategory",
              handleGrowthReorderSubcategory,
              order,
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
      order: number,
      expectedVersion: number,
    ) {
      const before = await fixture.readState();

      await expect(
        fixture.run(order, expectedVersion),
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


    describe.each(REORDER_KINDS)(
      "%s reordering",
      (kind) => {
        it("changes only target order and controlled metadata", async () => {
          const fixture = await createFixture(kind);

          const original = await fixture.readEntity();
          const before = withoutReceipts(
            await fixture.readState(),
          );

          await fixture.run(50, 1);

          const expected = {
            ...original,
            order: 50,
            updatedAt: UPDATED_AT,
            version: 2,
          };

          expect(await fixture.readEntity())
            .toStrictEqual(expected);

          expect(
            withoutReceipts(await fixture.readState()),
          ).toStrictEqual(
            before.map((entry) =>
              entry.path === fixture.entityRef.path
                ? { ...entry, data: expected }
                : entry,
            ),
          );

          expect(
            (await fixture.receiptCollection.get()).size,
          ).toBe(1);
        });

        it("records a successful no-op without rewriting entity documents", async () => {
          const fixture = await createFixture(kind);

          const original = await fixture.readEntity();
          const before = withoutReceipts(
            await fixture.readState(),
          );

          const operationId = randomUUID();

          const first = await fixture.run(
            original.order,
            1,
            operationId,
          );

          expect(await fixture.readEntity())
            .toStrictEqual(original);

          expect(
            withoutReceipts(await fixture.readState()),
          ).toStrictEqual(before);

          expect(
            (await fixture.receiptCollection.get()).size,
          ).toBe(1);

          const committed = await fixture.readState();

          const replay = await fixture.run(
            original.order,
            1,
            operationId,
            LATER_AT,
          );

          expect(replay).toStrictEqual(first);

          expect(await fixture.readState())
            .toStrictEqual(committed);
        });

        it("rejects an archived target without writes", async () => {
          const fixture = await createFixture(kind, {
            archived: true,
          });

          await expectRejectedWithoutWrites(
            fixture,
            50,
            2,
          );
        });
      },
    );

    it("permits duplicate sibling order values", async () => {
      const fixture = await createFixture("domain");

      const siblingId = "domain-002";

      await runGrowthOrganizationTransaction(
        "organization.createDomain",
        {
          userId: fixture.userId,
          request: {
            operationId: randomUUID(),
            operationType: "organization.createDomain",
            payload: {
              name: "Personal development",
              order: 50,
            },
          },
          handler: handleGrowthCreateDomain,
        },
        {
          database,
          createTimestamp: () => UPDATED_AT,
          generateEntityId: () => siblingId,
        },
      );

      const siblingRef = database
        .collection(COLLECTIONS.USERS)
        .doc(fixture.userId)
        .collection(COLLECTIONS.GROWTH_DOMAINS)
        .doc(siblingId);

      const siblingBefore =
        (await siblingRef.get()).data();

      expect(siblingBefore?.order).toBe(50);

      const before = withoutReceipts(
        await fixture.readState(),
      );

      const original = await fixture.readEntity();

      await fixture.run(50, 1);

      expect((await fixture.readEntity()).order)
        .toBe(50);

      expect((await siblingRef.get()).data())
        .toStrictEqual(siblingBefore);

      expect(
        withoutReceipts(await fixture.readState()),
      ).toStrictEqual(
        before.map((entry) =>
          entry.path === fixture.entityRef.path
            ? {
                ...entry,
                data: {
                  ...original,
                  order: 50,
                  version: 2,
                  updatedAt: UPDATED_AT,
                },
              }
            : entry,
        ),
      );
    });

    it("rejects stale versions without writes", async () => {
      const fixture = await createFixture("domain");

      await expectRejectedWithoutWrites(
        fixture,
        50,
        99,
      );
    });

    it("rejects reordering beneath an archived ancestor", async () => {
      const fixture = await createFixture("subcategory", {
        archivedCategory: true,
      });

      await expectRejectedWithoutWrites(
        fixture,
        50,
        1,
      );
    });

    it("replays a historical reorder receipt without new writes", async () => {
      const fixture = await createFixture("domain");

      const operationId = randomUUID();

      const first = await fixture.run(
        50,
        1,
        operationId,
      );

      await fixture.run(
        100,
        2,
        randomUUID(),
        LATER_AT,
      );

      const before = await fixture.readState();

      const replay = await fixture.run(
        50,
        1,
        operationId,
        LATER_AT,
      );

      expect(replay).toStrictEqual(first);

      expect(await fixture.readState())
        .toStrictEqual(before);

      expect((await fixture.readEntity()).order)
        .toBe(100);
    });

    it("commits only one conflicting concurrent reorder", async () => {
      const fixture = await createFixture("category");

      const original = await fixture.readEntity();

      const before = withoutReceipts(
        await fixture.readState(),
      );

      const results = await Promise.allSettled([
        fixture.run(50, 1),
        fixture.run(100, 1),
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

      const entity = await fixture.readEntity();

      expect(entity.order).toBe(
        results[0].status === "fulfilled" ? 50 : 100,
      );

      const expected = {
        ...original,
        order: entity.order,
        updatedAt: UPDATED_AT,
        version: 2,
      };

      expect(entity).toStrictEqual(expected);

      expect(
        withoutReceipts(await fixture.readState()),
      ).toStrictEqual(
        before.map((entry) =>
          entry.path === fixture.entityRef.path
            ? { ...entry, data: expected }
            : entry,
        ),
      );

      expect(
        (await fixture.receiptCollection.get()).size,
      ).toBe(1);
    }, 30000);

    it("isolates reorder mutations and receipts between users", async () => {
      const first = await createFixture("category");
      const second = await createFixture("category");

      expect(first.entityId).toBe(second.entityId);

      const secondBefore = await second.readState();
      const operationId = randomUUID();

      await first.run(50, 1, operationId);

      expect(await second.readState())
        .toStrictEqual(secondBefore);

      const firstBefore = await first.readState();

      await second.run(100, 1, operationId);

      expect(await first.readState())
        .toStrictEqual(firstBefore);

      expect((await first.readEntity()).order)
        .toBe(50);

      expect((await second.readEntity()).order)
        .toBe(100);

      expect(
        (await first.receiptCollection.get()).size,
      ).toBe(1);

      expect(
        (await second.receiptCollection.get()).size,
      ).toBe(1);
    });
  },
);
