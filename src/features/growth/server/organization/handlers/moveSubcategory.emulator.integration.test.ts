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
} from "../entityConstruction";

import {
  deriveGrowthEntityReservationIdentity,
} from "../entityReservationIdentity";

import {
  deriveGrowthOrganizationNameReservationId,
} from "../nameReservationIdentity";

import {
  handleGrowthMoveSubcategory,
} from "./moveSubcategory";

const ENABLED =
  process.env.GROWTH_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la";
const EMULATOR_HOST = testFirestoreHost;

const CREATED_AT = "2026-12-13T12:00:00.000Z";
const UPDATED_AT = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.moveSubcategory" as const;

const USER_PREFIX =
  "growth-subcategory-movement-test-";

const describeEmulator =
  ENABLED ? describe : describe.skip;

describeEmulator(
  "Subcategory movement Firestore integration",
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
          "Unsafe Firestore environment. Refusing operation.",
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
        `growth-subcategory-movement-${randomUUID()}`,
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

        for (const collectionName of [
          COLLECTIONS.GROWTH_CATEGORIES,
          COLLECTIONS.GROWTH_DOMAINS,
          COLLECTIONS.GROWTH_UNIQUE_KEYS,
          COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
        ]) {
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

    /* =====================================================
       Authoritative movement fixture
    ===================================================== */

    async function createFixture(
      options: {
        sameDomain?: boolean;
        sameParent?: boolean;
      } = {},
    ) {
      assertSafeEnvironment();

      const userId =
        `${USER_PREFIX}${randomUUID()}`;

      testUsers.add(userId);

      const sourceDomainId = `domain-${randomUUID()}`;

      const destinationDomainId = options.sameDomain
        ? sourceDomainId
        : `domain-${randomUUID()}`;

      const sourceCategoryId =
        `category-${randomUUID()}`;

      const destinationCategoryId =
        `category-${randomUUID()}`;

      const entityId = `subcategory-${randomUUID()}`;
      const operationId = `operation-${randomUUID()}`;

      function context(generatedEntityId: string) {
        return {
          userId,
          generatedEntityId,
          timestamp: CREATED_AT,
        };
      }

      const sourceDomain = createGrowthDomainCandidate(
        context(sourceDomainId),
        {
          name: "Professional development",
          order: 0,
        },
      );

      const destinationDomain = options.sameDomain
        ? sourceDomain
        : createGrowthDomainCandidate(
            context(destinationDomainId),
            {
              name: "Personal development",
              order: 1,
            },
          );

      const sourceCategory =
        createGrowthCategoryCandidate(
          context(sourceCategoryId),
          {
            domainId: sourceDomainId,
            name: "Software development",
            order: 2,
          },
        );

      const destinationCategory =
        createGrowthCategoryCandidate(
          context(destinationCategoryId),
          {
            domainId: destinationDomainId,
            name: "Creative development",
            order: 3,
          },
        );

      const stored = createGrowthSubcategoryCandidate(
        context(entityId),
        {
          categoryId: sourceCategoryId,
          name: "Frontend development",
          description: "Original description",
          color: "#123456",
          icon: "code",
          order: 4,
        },
      );

      const sourceIdentity =
        deriveGrowthEntityReservationIdentity({
          kind: "subcategory",
          entity: stored.entity,
        });

      const destinationIdentity =
        deriveGrowthEntityReservationIdentity({
          kind: "subcategory",
          entity: {
            ...stored.entity,
            categoryId: destinationCategoryId,
          },
        });

      const sourceReservationId =
        deriveGrowthOrganizationNameReservationId(
          sourceIdentity,
        );

      const destinationReservationId =
        deriveGrowthOrganizationNameReservationId(
          destinationIdentity,
        );

      const sourceReservation = {
        id: sourceReservationId,
        userId,
        entityId,
        scope: sourceIdentity.scope,
        normalizedName: sourceIdentity.normalizedName,
        createdAt: CREATED_AT,
      };

      const userReference = database
        .collection(COLLECTIONS.USERS)
        .doc(userId);

      const domains = userReference.collection(
        COLLECTIONS.GROWTH_DOMAINS,
      );

      const categories = userReference.collection(
        COLLECTIONS.GROWTH_CATEGORIES,
      );

      const reservations = userReference.collection(
        COLLECTIONS.GROWTH_UNIQUE_KEYS,
      );

      const receipts = userReference.collection(
        COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
      );

      const sourceDomainReference =
        domains.doc(sourceDomainId);

      const destinationDomainReference =
        domains.doc(destinationDomainId);

      const sourceCategoryReference =
        categories.doc(sourceCategoryId);

      const destinationCategoryReference =
        categories.doc(destinationCategoryId);

      const entityReference =
        categories.doc(entityId);

      const sourceReservationReference =
        reservations.doc(sourceReservationId);

      const destinationReservationReference =
        reservations.doc(destinationReservationId);

      const receiptReference =
        receipts.doc(operationId);

      const batch = database.batch();

      batch.create(
        sourceDomainReference,
        sourceDomain.document,
      );

      if (!options.sameDomain) {
        batch.create(
          destinationDomainReference,
          destinationDomain.document,
        );
      }

      batch.create(
        sourceCategoryReference,
        sourceCategory.document,
      );

      batch.create(
        destinationCategoryReference,
        destinationCategory.document,
      );

      batch.create(
        entityReference,
        stored.document,
      );

      batch.create(
        sourceReservationReference,
        sourceReservation,
      );

      await batch.commit();

      const request = {
        operationId,
        operationType: OPERATION,
        payload: {
          entityId,
          expectedVersion: 1,
          categoryId: options.sameParent
            ? sourceCategoryId
            : destinationCategoryId,
        },
      };

      const handler = vi.fn(
        handleGrowthMoveSubcategory,
      );

      const dependencies = {
        database,
        createTimestamp: vi.fn(() => UPDATED_AT),
        generateEntityId: vi.fn(() => entityId),
      };

      function execute(
        suppliedRequest: unknown = request,
      ) {
        assertSafeEnvironment();

        return runGrowthOrganizationTransaction(
          OPERATION,
          {
            userId,
            request: suppliedRequest,
            handler,
          },
          dependencies,
        );
      }

      async function readDocuments() {
        assertSafeEnvironment();

        const [
          sourceDomainSnapshot,
          destinationDomainSnapshot,
          sourceCategorySnapshot,
          destinationCategorySnapshot,
          entitySnapshot,
          sourceReservationSnapshot,
          destinationReservationSnapshot,
          receiptSnapshot,
        ] = await Promise.all([
          sourceDomainReference.get(),
          destinationDomainReference.get(),
          sourceCategoryReference.get(),
          destinationCategoryReference.get(),
          entityReference.get(),
          sourceReservationReference.get(),
          destinationReservationReference.get(),
          receiptReference.get(),
        ]);

        return {
          sourceDomain: sourceDomainSnapshot.data(),
          destinationDomain:
            destinationDomainSnapshot.data(),
          sourceCategory: sourceCategorySnapshot.data(),
          destinationCategory:
            destinationCategorySnapshot.data(),
          entity: entitySnapshot.data(),
          sourceReservation:
            sourceReservationSnapshot.data(),
          destinationReservation:
            destinationReservationSnapshot.data(),
          receipt: receiptSnapshot.data(),
        };
      }

      async function readState() {
        assertSafeEnvironment();

        const snapshots = await Promise.all([
          domains.get(),
          categories.get(),
          reservations.get(),
          receipts.get(),
        ]);

        return snapshots.map((snapshot) =>
          snapshot.docs
            .map((document) => ({
              path: document.ref.path,
              data: document.data(),
            }))
            .sort((a, b) =>
              a.path.localeCompare(b.path),
            ),
        );
      }

      return {
        userId,
        entityId,
        operationId,
        sourceDomainId,
        destinationDomainId,
        sourceCategoryId,
        destinationCategoryId,
        stored,
        sourceReservation,
        destinationIdentity,
        destinationReservationId,
        sourceDomainReference,
        destinationDomainReference,
        sourceCategoryReference,
        destinationCategoryReference,
        entityReference,
        sourceReservationReference,
        destinationReservationReference,
        receiptReference,
        categories,
        receipts,
        request,
        handler,
        dependencies,
        execute,
        readDocuments,
        readState,
      };
    }

    type Fixture =
      Awaited<ReturnType<typeof createFixture>>;

    async function expectRejectedWithoutWrites(
      fixture: Fixture,
      request: unknown = fixture.request,
    ) {
      const before = await fixture.readState();

      await expect(
        fixture.execute(request),
      ).rejects.toThrow();

      expect(await fixture.readState())
        .toStrictEqual(before);

      expect(
        (await fixture.receiptReference.get()).exists,
      ).toBe(false);
    }

    /* =====================================================
       Successful movement and persistence
    ===================================================== */

    it.each([false, true])(
      "persists canonical movement (same domain: %s)",
      async (sameDomain) => {
        const fixture = await createFixture({
          sameDomain,
        });

        const before = await fixture.readDocuments();

        await expect(fixture.execute())
          .resolves.toStrictEqual({
            entityId: fixture.entityId,
            version: 2,
            changed: true,
          });

        const after = await fixture.readDocuments();

        expect(after).toStrictEqual({
          ...before,
          entity: {
            ...fixture.stored.document,
            categoryId: fixture.destinationCategoryId,
            version: 2,
            updatedAt: UPDATED_AT,
          },
          sourceReservation: undefined,
          destinationReservation: {
            id: fixture.destinationReservationId,
            userId: fixture.userId,
            entityId: fixture.entityId,
            scope: fixture.destinationIdentity.scope,
            normalizedName:
              fixture.destinationIdentity.normalizedName,
            createdAt: UPDATED_AT,
          },
          receipt: after.receipt,
        });

        expect(after.receipt).toBeDefined();

        expect(
          fixture.dependencies.generateEntityId,
        ).not.toHaveBeenCalled();
      },
      30000,
    );

    it.each([false, true])(
      "preserves same-parent movement (same domain: %s)",
      async (sameDomain) => {
        const fixture = await createFixture({
          sameDomain,
          sameParent: true,
        });

        const before = await fixture.readDocuments();

        await expect(fixture.execute())
          .resolves.toStrictEqual({
            entityId: fixture.entityId,
            version: 1,
            changed: false,
          });

        const after = await fixture.readDocuments();

        expect(after).toStrictEqual({
          ...before,
          receipt: after.receipt,
        });

        expect(after.receipt).toBeDefined();
      },
      30000,
    );

    /* =====================================================
       Hierarchy and reservation integrity
    ===================================================== */

    it.each([
      "sourceDomainReference",
      "destinationDomainReference",
      "sourceCategoryReference",
      "destinationCategoryReference",
      "entityReference",
      "sourceReservationReference",
    ] as const)(
      "rejects missing authoritative document: %s",
      async (reference) => {
        const fixture = await createFixture();

        await fixture[reference].delete();

        await expectRejectedWithoutWrites(fixture);
      },
      30000,
    );

    it("rejects a stale expected version", async () => {
      const fixture = await createFixture();

      await expectRejectedWithoutWrites(
        fixture,
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            expectedVersion: 2,
          },
        },
      );
    }, 30000);

    it("rejects an invalid destination entity kind", async () => {
      const fixture = await createFixture();

      await expectRejectedWithoutWrites(
        fixture,
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            categoryId: fixture.entityId,
          },
        },
      );
    }, 30000);

    it("rejects an occupied destination name", async () => {
      const fixture = await createFixture();

      const holderId = `subcategory-${randomUUID()}`;

      const holder = createGrowthSubcategoryCandidate(
        {
          userId: fixture.userId,
          generatedEntityId: holderId,
          timestamp: CREATED_AT,
        },
        {
          categoryId: fixture.destinationCategoryId,
          name: fixture.stored.entity.name,
          order: 5,
        },
      );

      const batch = database.batch();

      batch.create(
        fixture.categories.doc(holderId),
        holder.document,
      );

      batch.create(
        fixture.destinationReservationReference,
        {
          id: fixture.destinationReservationId,
          userId: fixture.userId,
          entityId: holderId,
          scope: fixture.destinationIdentity.scope,
          normalizedName:
            fixture.destinationIdentity.normalizedName,
          createdAt: CREATED_AT,
        },
      );

      await batch.commit();

      await expectRejectedWithoutWrites(fixture);
    }, 30000);

    /* =====================================================
       Receipt replay and operation isolation
    ===================================================== */

    it.each([false, true])(
      "replays successful operations (same parent: %s)",
      async (sameParent) => {
        const fixture = await createFixture({
          sameParent,
        });

        const result = await fixture.execute();
        const before = await fixture.readState();

        fixture.handler.mockClear();

        await expect(fixture.execute())
          .resolves.toStrictEqual(result);

        expect(fixture.handler).not.toHaveBeenCalled();

        expect(await fixture.readState())
          .toStrictEqual(before);
      },
      30000,
    );

    it("rejects conflicting reuse of an operation ID", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const before = await fixture.readState();

      await expect(
        fixture.execute({
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            categoryId: fixture.sourceCategoryId,
          },
        }),
      ).rejects.toThrow();

      expect(await fixture.readState())
        .toStrictEqual(before);
    }, 30000);

    it("isolates independent users", async () => {
      const first = await createFixture();
      const second = await createFixture();

      const before = await second.readState();

      await first.execute();

      expect(await second.readState())
        .toStrictEqual(before);
    }, 30000);

    it("commits only one of two competing versioned movements", async () => {
      const fixture = await createFixture();

      const competingRequest = {
        ...fixture.request,
        operationId: `operation-${randomUUID()}`,
      };

      const results = await Promise.allSettled([
        fixture.execute(),
        fixture.execute(competingRequest),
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

      const documents = await fixture.readDocuments();

      expect(documents.entity).toStrictEqual({
        ...fixture.stored.document,
        categoryId: fixture.destinationCategoryId,
        version: 2,
        updatedAt: UPDATED_AT,
      });

      expect(documents.sourceReservation)
        .toBeUndefined();

      expect(documents.destinationReservation)
        .toBeDefined();

      expect(
        (await fixture.receipts.get()).size,
      ).toBe(1);
    }, 30000);
  },
);
