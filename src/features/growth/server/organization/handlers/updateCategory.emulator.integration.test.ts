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
} from "../entityConstruction";

import {
  deriveGrowthEntityReservationIdentity,
} from "../entityReservationIdentity";

import {
  deriveGrowthOrganizationNameReservationId,
} from "../nameReservationIdentity";

import {
  handleGrowthUpdateCategory,
} from "./updateCategory";

/* =========================================================
   Emulator safety configuration
========================================================= */

const ENABLED =
  process.env.GROWTH_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la";
const EMULATOR_HOST = testFirestoreHost;

const CREATED_AT = "2026-12-13T12:00:00.000Z";
const UPDATED_AT = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.updateCategory" as const;

const USER_PREFIX =
  "growth-category-update-test-";

const describeEmulator =
  ENABLED ? describe : describe.skip;

/* =========================================================
   Firestore integration harness
========================================================= */

describeEmulator(
  "Category update Firestore integration",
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
        `growth-category-update-${randomUUID()}`,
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
       Category update fixture
    ===================================================== */

    async function createFixture(
      options: {
        changes?: {
          name?: string;
          description?: string | null;
          color?: string | null;
          icon?: string | null;
        };
      } = {},
    ) {
      assertSafeEnvironment();

      const userId =
        `${USER_PREFIX}${randomUUID()}`;

      testUsers.add(userId);

      const domainId = `domain-${randomUUID()}`;
      const entityId = `category-${randomUUID()}`;
      const operationId = `operation-${randomUUID()}`;

      const parent = createGrowthDomainCandidate(
        {
          userId,
          generatedEntityId: domainId,
          timestamp: CREATED_AT,
        },
        {
          name: "Professional development",
          order: 0,
        },
      );

      const stored = createGrowthCategoryCandidate(
        {
          userId,
          generatedEntityId: entityId,
          timestamp: CREATED_AT,
        },
        {
          domainId,
          name: "Software development",
          description: "Original description",
          color: "#123456",
          icon: "code",
          order: 4,
        },
      );

      const identity =
        deriveGrowthEntityReservationIdentity({
          kind: "category",
          entity: stored.entity,
        });

      const reservationId =
        deriveGrowthOrganizationNameReservationId(
          identity,
        );

      const reservation = {
        id: reservationId,
        userId,
        entityId,
        scope: identity.scope,
        normalizedName: identity.normalizedName,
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

      const parentReference = domains.doc(domainId);
      const categoryReference = categories.doc(entityId);
      const reservationReference =
        reservations.doc(reservationId);
      const receiptReference = receipts.doc(operationId);

      const batch = database.batch();

      batch.create(parentReference, parent.document);
      batch.create(categoryReference, stored.document);
      batch.create(reservationReference, reservation);

      await batch.commit();

      const request = {
        operationId,
        operationType: OPERATION,
        payload: {
          entityId,
          expectedVersion: 1,
          changes: options.changes ?? {
            description: "Updated description",
          },
        },
      };

      const handler = vi.fn(
        handleGrowthUpdateCategory,
      );

      const dependencies = {
        database,
        createTimestamp: vi.fn(() => UPDATED_AT),
        generateEntityId: vi.fn(() => entityId),
      };

      function execute(
        suppliedRequest: unknown = request,
      ) {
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
        const [
          parentSnapshot,
          category,
          sourceReservation,
          receipt,
        ] = await database.getAll(
          parentReference,
          categoryReference,
          reservationReference,
          receiptReference,
        );

        return {
          parent: parentSnapshot.data(),
          category: category.data(),
          reservation: sourceReservation.data(),
          receipt: receipt.data(),
        };
      }

      async function expectCounts(
        expectedDomains: number,
        expectedCategories: number,
        expectedReservations: number,
        expectedReceipts: number,
      ) {
        const snapshots = await Promise.all([
          domains.get(),
          categories.get(),
          reservations.get(),
          receipts.get(),
        ]);

        expect(
          snapshots.map((snapshot) => snapshot.size),
        ).toStrictEqual([
          expectedDomains,
          expectedCategories,
          expectedReservations,
          expectedReceipts,
        ]);
      }

      return {
        userId,
        domainId,
        entityId,
        operationId,
        parent,
        stored,
        identity,
        reservationId,
        reservation,
        domains,
        categories,
        reservations,
        receipts,
        parentReference,
        categoryReference,
        reservationReference,
        receiptReference,
        request,
        handler,
        dependencies,
        execute,
        readDocuments,
        expectCounts,
      };
    }

    /* =====================================================
       Baseline persistence
    ===================================================== */

    it("persists a canonical category update", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const documents = await fixture.readDocuments();

      expect(documents.category).toStrictEqual({
        ...fixture.stored.document,
        description: "Updated description",
        version: 2,
        updatedAt: UPDATED_AT,
      });

      expect(documents.parent).toStrictEqual(
        fixture.parent.document,
      );

      expect(documents.reservation).toStrictEqual(
        fixture.reservation,
      );

      expect(documents.receipt).toBeDefined();

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("persists a receipt without modifying a no-op category", async () => {
      const fixture = await createFixture({
        changes: {
          description: "Original description",
        },
      });

      await fixture.execute();

      const documents = await fixture.readDocuments();

      expect(documents.category).toStrictEqual(
        fixture.stored.document,
      );

      expect(documents.parent).toStrictEqual(
        fixture.parent.document,
      );

      expect(documents.reservation).toStrictEqual(
        fixture.reservation,
      );

      expect(documents.receipt).toBeDefined();

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("atomically transfers a scoped name reservation", async () => {
      const name = "Web development";

      const fixture = await createFixture({
        changes: { name },
      });

      const candidate = createGrowthCategoryCandidate(
        {
          userId: fixture.userId,
          generatedEntityId: fixture.entityId,
          timestamp: CREATED_AT,
        },
        {
          domainId: fixture.domainId,
          name,
          order: 4,
        },
      );

      const identity =
        deriveGrowthEntityReservationIdentity({
          kind: "category",
          entity: candidate.entity,
        });

      const destinationId =
        deriveGrowthOrganizationNameReservationId(
          identity,
        );

      const destinationReference =
        fixture.reservations.doc(destinationId);

      await fixture.execute();

      const documents = await fixture.readDocuments();

      expect(documents.category).toStrictEqual({
        ...fixture.stored.document,
        name,
        normalizedName: identity.normalizedName,
        version: 2,
        updatedAt: UPDATED_AT,
      });

      expect(documents.reservation).toBeUndefined();

      expect(
        (await destinationReference.get()).data(),
      ).toStrictEqual({
        id: destinationId,
        userId: fixture.userId,
        entityId: fixture.entityId,
        scope: identity.scope,
        normalizedName: identity.normalizedName,
        createdAt: UPDATED_AT,
      });

      expect(documents.parent).toStrictEqual(
        fixture.parent.document,
      );

      expect(documents.receipt).toBeDefined();

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("rejects updates beneath an archived domain", async () => {
      const fixture = await createFixture();

      await fixture.parentReference.update({
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
      });

      const original = await fixture.readDocuments();

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1, 0);
    }, 30000);

    it("replays a committed operation without additional writes", async () => {
      const fixture = await createFixture();

      const result = await fixture.execute();

      const original = await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);

      expect(fixture.handler).not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    /* =====================================================
       Editable field persistence
    ===================================================== */

    it.each([
      ["description", "Revised description"],
      ["color", "#654321"],
      ["icon", "book-open"],
    ] as const)(
      "persists an updated %s",
      async (field, value) => {
        const fixture = await createFixture({
          changes: { [field]: value },
        });

        await fixture.execute();

        const documents = await fixture.readDocuments();

        expect(documents.category).toStrictEqual({
          ...fixture.stored.document,
          [field]: value,
          version: 2,
          updatedAt: UPDATED_AT,
        });

        expect(documents.parent).toStrictEqual(
          fixture.parent.document,
        );

        expect(documents.reservation).toStrictEqual(
          fixture.reservation,
        );

        expect(documents.receipt).toBeDefined();

        await fixture.expectCounts(1, 1, 1, 1);
      },
      30000,
    );

    it.each([
      "description",
      "color",
      "icon",
    ] as const)(
      "removes the optional %s field",
      async (field) => {
        const fixture = await createFixture({
          changes: { [field]: null },
        });

        await fixture.execute();

        const expected = {
          ...fixture.stored.document,
          version: 2,
          updatedAt: UPDATED_AT,
        };

        Reflect.deleteProperty(expected, field);

        const documents = await fixture.readDocuments();

        expect(documents.category).toStrictEqual(
          expected,
        );

        expect(documents.category).not.toHaveProperty(
          field,
        );

        expect(documents.reservation).toStrictEqual(
          fixture.reservation,
        );

        expect(documents.parent).toStrictEqual(
          fixture.parent.document,
        );

        await fixture.expectCounts(1, 1, 1, 1);
      },
      30000,
    );

    it("removes all optional editable fields together", async () => {
      const fixture = await createFixture({
        changes: {
          description: null,
          color: null,
          icon: null,
        },
      });

      await fixture.execute();

      const expected = {
        ...fixture.stored.document,
        version: 2,
        updatedAt: UPDATED_AT,
      };

      for (const field of [
        "description",
        "color",
        "icon",
      ]) {
        Reflect.deleteProperty(expected, field);
      }

      const documents = await fixture.readDocuments();

      expect(documents.category).toStrictEqual(
        expected,
      );

      expect(documents.parent).toStrictEqual(
        fixture.parent.document,
      );

      expect(documents.reservation).toStrictEqual(
        fixture.reservation,
      );

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("preserves the reservation for a display-only rename", async () => {
      const fixture = await createFixture({
        changes: {
          name: "SOFTWARE DEVELOPMENT",
        },
      });

      await fixture.execute();

      const documents = await fixture.readDocuments();

      expect(documents.category).toStrictEqual({
        ...fixture.stored.document,
        name: "SOFTWARE DEVELOPMENT",
        version: 2,
        updatedAt: UPDATED_AT,
      });

      expect(documents.reservation).toStrictEqual(
        fixture.reservation,
      );

      expect(documents.parent).toStrictEqual(
        fixture.parent.document,
      );

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    /* =====================================================
       Failure isolation
    ===================================================== */

    type CategoryFixture =
      Awaited<ReturnType<typeof createFixture>>;

    async function expectRejectedWithoutWrites(
      fixture: CategoryFixture,
      code: string,
      request: unknown = fixture.request,
    ) {
      const original = await fixture.readDocuments();

      await expect(
        fixture.execute(request),
      ).rejects.toMatchObject({ code });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      expect(
        (await fixture.receipts.get()).empty,
      ).toBe(true);
    }

    it.each([2, 3, 10, 100])(
      "rejects an incorrect expected version of %i",
      async (expectedVersion) => {
        const fixture = await createFixture();

        await expectRejectedWithoutWrites(
          fixture,
          "VERSION_CONFLICT",
          {
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              expectedVersion,
            },
          },
        );

        await fixture.expectCounts(1, 1, 1, 0);
      },
      30000,
    );

    it("rejects a stale no-op request", async () => {
      const fixture = await createFixture({
        changes: {
          description: "Original description",
        },
      });

      await fixture.categoryReference.update({
        version: 2,
        updatedAt: UPDATED_AT,
      });

      await expectRejectedWithoutWrites(
        fixture,
        "VERSION_CONFLICT",
      );

      await fixture.expectCounts(1, 1, 1, 0);
    }, 30000);

    it("rejects an update to a missing category", async () => {
      const fixture = await createFixture();

      await fixture.categoryReference.delete();

      await expectRejectedWithoutWrites(
        fixture,
        "NOT_FOUND",
      );

      await fixture.expectCounts(1, 0, 1, 0);
    }, 30000);

    it("rejects an update with a missing persisted parent", async () => {
      const fixture = await createFixture();

      await fixture.parentReference.delete();

      await expectRejectedWithoutWrites(
        fixture,
        "INTEGRITY_ERROR",
      );

      await fixture.expectCounts(0, 1, 1, 0);
    }, 30000);

    it("rejects a no-op with a missing persisted parent", async () => {
      const fixture = await createFixture({
        changes: {
          description: "Original description",
        },
      });

      await fixture.parentReference.delete();

      await expectRejectedWithoutWrites(
        fixture,
        "INTEGRITY_ERROR",
      );

      await fixture.expectCounts(0, 1, 1, 0);
    }, 30000);

    it("rejects an archived category", async () => {
      const fixture = await createFixture();

      await fixture.categoryReference.update({
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
      });

      await expectRejectedWithoutWrites(
        fixture,
        "INVALID_TRANSITION",
      );

      await fixture.expectCounts(1, 1, 1, 0);
    }, 30000);

    it("rejects a rename beneath an archived parent", async () => {
      const fixture = await createFixture({
        changes: {
          name: "Web development",
        },
      });

      await fixture.parentReference.update({
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
      });

      await expectRejectedWithoutWrites(
        fixture,
        "REFERENCE_ARCHIVED",
      );

      await fixture.expectCounts(1, 1, 1, 0);
    }, 30000);

    it("rejects a no-op beneath an archived parent", async () => {
      const fixture = await createFixture({
        changes: {
          description: "Original description",
        },
      });

      await fixture.parentReference.update({
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
      });

      await expectRejectedWithoutWrites(
        fixture,
        "REFERENCE_ARCHIVED",
      );

      await fixture.expectCounts(1, 1, 1, 0);
    }, 30000);

    /* =====================================================
       Protected fields
    ===================================================== */

    it.each([
      ["id", "replacement-category"],
      ["userId", "another-user"],
      ["domainId", "another-domain"],
      ["kind", "subcategory"],
      ["order", 99],
      ["version", 99],
      ["normalizedName", "replacement"],
      ["createdAt", UPDATED_AT],
      ["updatedAt", CREATED_AT],
      ["archivedAt", UPDATED_AT],
    ])(
      "rejects attempts to modify protected field %s",
      async (field, value) => {
        const fixture = await createFixture();

        await expectRejectedWithoutWrites(
          fixture,
          "VALIDATION_FAILED",
          {
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              changes: {
                description: "Updated description",
                [field]: value,
              },
            },
          },
        );

        expect(
          fixture.handler,
        ).not.toHaveBeenCalled();

        await fixture.expectCounts(1, 1, 1, 0);
      },
      30000,
    );

    /* =====================================================
       Persisted hierarchy integrity
    ===================================================== */

    it.each([
      ["id", "incorrect-domain-id"],
      ["userId", "incorrect-user-id"],
      ["kind", "category"],
      ["version", 0],
      ["order", -1],
      ["normalizedName", "incorrect-normalized-name"],
    ])(
      "rejects a corrupted parent %s",
      async (field, value) => {
        const fixture = await createFixture();

        await fixture.parentReference.update({
          [field]: value,
        });

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );

        await fixture.expectCounts(1, 1, 1, 0);
      },
      30000,
    );

    it("allows an independently versioned parent", async () => {
      const fixture = await createFixture();

      await fixture.parentReference.update({
        version: 15,
        updatedAt: UPDATED_AT,
      });

      const originalParent =
        (await fixture.parentReference.get()).data();

      await fixture.execute();

      const documents = await fixture.readDocuments();

      expect(documents.parent).toStrictEqual(
        originalParent,
      );

      expect(documents.category).toStrictEqual({
        ...fixture.stored.document,
        description: "Updated description",
        version: 2,
        updatedAt: UPDATED_AT,
      });

      expect(documents.reservation).toStrictEqual(
        fixture.reservation,
      );

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);


    /* =====================================================
       Scoped name reservation fixtures
    ===================================================== */

    const RENAME_TARGET = "Web development";

    async function seedCategory(
      fixture: CategoryFixture,
      options: {
        domainId?: string;
        name?: string;
        archived?: boolean;
      } = {},
    ) {
      const entityId = `category-${randomUUID()}`;

      const constructed = createGrowthCategoryCandidate(
        {
          userId: fixture.userId,
          generatedEntityId: entityId,
          timestamp: CREATED_AT,
        },
        {
          domainId:
            options.domainId ?? fixture.domainId,
          name: options.name ?? RENAME_TARGET,
          order: 5,
        },
      );

      const identity =
        deriveGrowthEntityReservationIdentity({
          kind: "category",
          entity: constructed.entity,
        });

      const reservationId =
        deriveGrowthOrganizationNameReservationId(
          identity,
        );

      const categoryReference =
        fixture.categories.doc(entityId);

      const reservationReference =
        fixture.reservations.doc(reservationId);

      const document = options.archived
        ? {
            ...constructed.document,
            archivedAt: UPDATED_AT,
            updatedAt: UPDATED_AT,
          }
        : constructed.document;

      const reservation = {
        id: reservationId,
        userId: fixture.userId,
        entityId,
        scope: identity.scope,
        normalizedName: identity.normalizedName,
        createdAt: CREATED_AT,
      };

      const batch = database.batch();

      batch.create(categoryReference, document);
      batch.create(reservationReference, reservation);

      await batch.commit();

      return {
        entityId,
        document,
        identity,
        reservationId,
        reservation,
        categoryReference,
        reservationReference,
      };
    }

    async function createRenameFixture() {
      const fixture = await createFixture({
        changes: {
          name: RENAME_TARGET,
        },
      });

      const candidate = createGrowthCategoryCandidate(
        {
          userId: fixture.userId,
          generatedEntityId: fixture.entityId,
          timestamp: CREATED_AT,
        },
        {
          domainId: fixture.domainId,
          name: RENAME_TARGET,
          order: 4,
        },
      );

      const destinationIdentity =
        deriveGrowthEntityReservationIdentity({
          kind: "category",
          entity: candidate.entity,
        });

      const destinationId =
        deriveGrowthOrganizationNameReservationId(
          destinationIdentity,
        );

      const destinationReference =
        fixture.reservations.doc(destinationId);

      return {
        ...fixture,
        destinationIdentity,
        destinationId,
        destinationReference,
      };
    }

    /* =====================================================
       Domain-scoped uniqueness
    ===================================================== */

    it.each([
      "Web development",
      "WEB DEVELOPMENT",
      "web development",
    ])(
      "rejects a normalized name conflict within the same domain: %s",
      async (name) => {
        const fixture = await createRenameFixture();

        const holder = await seedCategory(
          fixture,
          { name },
        );

        await expectRejectedWithoutWrites(
          fixture,
          "VALIDATION_FAILED",
        );

        expect(
          (await holder.categoryReference.get()).data(),
        ).toStrictEqual(holder.document);

        expect(
          (await holder.reservationReference.get()).data(),
        ).toStrictEqual(holder.reservation);

        await fixture.expectCounts(1, 2, 2, 0);
      },
      30000,
    );

    it("preserves names reserved by archived categories", async () => {
      const fixture = await createRenameFixture();

      const holder = await seedCategory(
        fixture,
        { archived: true },
      );

      await expectRejectedWithoutWrites(
        fixture,
        "VALIDATION_FAILED",
      );

      expect(
        (await holder.categoryReference.get()).data(),
      ).toStrictEqual(holder.document);

      expect(
        (await holder.reservationReference.get()).data(),
      ).toStrictEqual(holder.reservation);

      await fixture.expectCounts(1, 2, 2, 0);
    }, 30000);

    it("allows identical normalized names in different domains", async () => {
      const fixture = await createRenameFixture();

      const secondDomainId =
        `domain-${randomUUID()}`;

      const secondDomain = createGrowthDomainCandidate(
        {
          userId: fixture.userId,
          generatedEntityId: secondDomainId,
          timestamp: CREATED_AT,
        },
        {
          name: "Personal development",
          order: 1,
        },
      );

      const secondDomainReference =
        fixture.domains.doc(secondDomainId);

      await secondDomainReference.create(
        secondDomain.document,
      );

      const holder = await seedCategory(
        fixture,
        {
          domainId: secondDomainId,
          name: RENAME_TARGET,
        },
      );

      expect(holder.reservationId)
        .not.toBe(fixture.destinationId);

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      expect(
        (await fixture.reservationReference.get()).exists,
      ).toBe(false);

      expect(
        (await fixture.destinationReference.get()).data(),
      ).toStrictEqual({
        id: fixture.destinationId,
        userId: fixture.userId,
        entityId: fixture.entityId,
        scope: fixture.destinationIdentity.scope,
        normalizedName:
          fixture.destinationIdentity.normalizedName,
        createdAt: UPDATED_AT,
      });

      expect(
        (await holder.categoryReference.get()).data(),
      ).toStrictEqual(holder.document);

      expect(
        (await holder.reservationReference.get()).data(),
      ).toStrictEqual(holder.reservation);

      expect(
        (await secondDomainReference.get()).data(),
      ).toStrictEqual(secondDomain.document);

      await fixture.expectCounts(2, 2, 2, 1);
    }, 30000);

    /* =====================================================
       Source reservation integrity
    ===================================================== */

    it("rejects an update with a missing source reservation", async () => {
      const fixture = await createFixture();

      await fixture.reservationReference.delete();

      await expectRejectedWithoutWrites(
        fixture,
        "INTEGRITY_ERROR",
      );

      await fixture.expectCounts(1, 1, 0, 0);
    }, 30000);

    it("rejects a no-op with a missing source reservation", async () => {
      const fixture = await createFixture({
        changes: {
          description: "Original description",
        },
      });

      await fixture.reservationReference.delete();

      await expectRejectedWithoutWrites(
        fixture,
        "INTEGRITY_ERROR",
      );

      await fixture.expectCounts(1, 1, 0, 0);
    }, 30000);

    it("does not acquire a destination when the source is missing", async () => {
      const fixture = await createRenameFixture();

      await fixture.reservationReference.delete();

      await expectRejectedWithoutWrites(
        fixture,
        "INTEGRITY_ERROR",
      );

      expect(
        (await fixture.destinationReference.get()).exists,
      ).toBe(false);

      await fixture.expectCounts(1, 1, 0, 0);
    }, 30000);

    it.each([
      ["id", "incorrect-reservation"],
      ["userId", "incorrect-user"],
      ["entityId", "incorrect-category"],
      ["normalizedName", "incorrect-name"],
      ["createdAt", "invalid-timestamp"],
    ])(
      "rejects a corrupted source reservation %s",
      async (field, value) => {
        const fixture = await createRenameFixture();

        await fixture.reservationReference.update({
          [field]: value,
        });

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );

        expect(
          (await fixture.destinationReference.get()).exists,
        ).toBe(false);

        await fixture.expectCounts(1, 1, 1, 0);
      },
      30000,
    );

    /* =====================================================
       Destination reservation integrity
    ===================================================== */

    it("rejects a destination reservation with a missing holder", async () => {
      const fixture = await createRenameFixture();

      const holder = await seedCategory(fixture);

      await holder.categoryReference.delete();

      await expectRejectedWithoutWrites(
        fixture,
        "INTEGRITY_ERROR",
      );

      expect(
        (await holder.reservationReference.get()).data(),
      ).toStrictEqual(holder.reservation);

      await fixture.expectCounts(1, 1, 2, 0);
    }, 30000);

    it.each([
      ["id", "incorrect-reservation"],
      ["userId", "incorrect-user"],
      ["normalizedName", "incorrect-name"],
      ["createdAt", "invalid-timestamp"],
    ])(
      "rejects a corrupted destination reservation %s",
      async (field, value) => {
        const fixture = await createRenameFixture();

        const holder = await seedCategory(fixture);

        await holder.reservationReference.update({
          [field]: value,
        });

        const originalDestination =
          (await holder.reservationReference.get()).data();

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );

        expect(
          (await holder.reservationReference.get()).data(),
        ).toStrictEqual(originalDestination);

        expect(
          (await holder.categoryReference.get()).data(),
        ).toStrictEqual(holder.document);

        await fixture.expectCounts(1, 2, 2, 0);
      },
      30000,
    );

    it("rejects a destination incorrectly reserved by the updating category", async () => {
      const fixture = await createRenameFixture();

      const invalidReservation = {
        id: fixture.destinationId,
        userId: fixture.userId,
        entityId: fixture.entityId,
        scope: fixture.destinationIdentity.scope,
        normalizedName:
          fixture.destinationIdentity.normalizedName,
        createdAt: CREATED_AT,
      };

      await fixture.destinationReference.create(
        invalidReservation,
      );

      await expectRejectedWithoutWrites(
        fixture,
        "INTEGRITY_ERROR",
      );

      expect(
        (await fixture.destinationReference.get()).data(),
      ).toStrictEqual(invalidReservation);

      await fixture.expectCounts(1, 1, 2, 0);
    }, 30000);


    /* =====================================================
       Historical operation replay
    ===================================================== */

    it("replays after subsequent category updates", async () => {
      const fixture = await createFixture();

      const result = await fixture.execute();

      const subsequentRequest = {
        ...fixture.request,
        operationId: `operation-${randomUUID()}`,
        payload: {
          entityId: fixture.entityId,
          expectedVersion: 2,
          changes: {
            description: "Subsequent description",
          },
        },
      };

      await expect(
        fixture.execute(subsequentRequest),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 3,
        changed: true,
      });

      const original = await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);

      expect(fixture.handler).not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      expect(original.category).toMatchObject({
        version: 3,
        description: "Subsequent description",
      });

      await fixture.expectCounts(1, 1, 1, 2);
    }, 30000);

    it("replays after the category becomes archived", async () => {
      const fixture = await createFixture();

      const result = await fixture.execute();

      await fixture.categoryReference.update({
        version: 3,
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
      });

      const original = await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);

      expect(fixture.handler).not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("replays after the parent domain becomes archived", async () => {
      const fixture = await createFixture();

      const result = await fixture.execute();

      await fixture.parentReference.update({
        version: 2,
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
      });

      const original = await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);

      expect(fixture.handler).not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("replays without requiring the historical category", async () => {
      const fixture = await createFixture();

      const result = await fixture.execute();

      await fixture.categoryReference.delete();

      const original = await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);

      expect(fixture.handler).not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 0, 1, 1);
    }, 30000);

    it("replays without requiring the historical parent", async () => {
      const fixture = await createFixture();

      const result = await fixture.execute();

      await fixture.parentReference.delete();

      const original = await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);

      expect(fixture.handler).not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(0, 1, 1, 1);
    }, 30000);

    it("replays without requiring the historical reservation", async () => {
      const fixture = await createFixture();

      const result = await fixture.execute();

      await fixture.reservationReference.delete();

      const original = await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);

      expect(fixture.handler).not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 0, 1);
    }, 30000);

    it("replays a committed no-op without incrementing its version", async () => {
      const fixture = await createFixture({
        changes: {
          description: "Original description",
        },
      });

      const result = await fixture.execute();

      expect(result).toStrictEqual({
        entityId: fixture.entityId,
        version: 1,
        changed: false,
      });

      const original = await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);

      expect(fixture.handler).not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("replays a rename without transferring reservations again", async () => {
      const fixture = await createRenameFixture();

      const result = await fixture.execute();

      const original = await fixture.readDocuments();

      const originalDestination =
        (await fixture.destinationReference.get()).data();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);

      expect(fixture.handler).not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      expect(
        (await fixture.destinationReference.get()).data(),
      ).toStrictEqual(originalDestination);

      expect(
        (await fixture.reservationReference.get()).exists,
      ).toBe(false);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("supports repeated committed replay", async () => {
      const fixture = await createFixture();

      const result = await fixture.execute();

      const original = await fixture.readDocuments();

      fixture.handler.mockClear();

      for (let attempt = 0; attempt < 5; attempt++) {
        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual(result);
      }

      expect(fixture.handler).not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    /* =====================================================
       Operation identifier conflicts
    ===================================================== */

    it.each([
      { description: "Different description" },
      { name: "Web development" },
      { color: "#654321" },
      { icon: "book-open" },
      { description: null },
    ])(
      "rejects a conflicting operation payload: %j",
      async (changes) => {
        const fixture = await createFixture();

        const result = await fixture.execute();

        const original = await fixture.readDocuments();

        fixture.handler.mockClear();

        await expect(
          fixture.execute({
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              changes,
            },
          }),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(fixture.handler).not.toHaveBeenCalled();

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual(result);

        expect(fixture.handler).not.toHaveBeenCalled();

        await fixture.expectCounts(1, 1, 1, 1);
      },
      30000,
    );

    it("rejects operation identifier reuse with a different version", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const original = await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute({
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            expectedVersion: 2,
          },
        }),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(fixture.handler).not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("rejects operation identifier reuse for another category", async () => {
      const fixture = await createFixture();

      const second = await seedCategory(fixture);

      await fixture.execute();

      const original = await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute({
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            entityId: second.entityId,
          },
        }),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(fixture.handler).not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      expect(
        (await second.categoryReference.get()).data(),
      ).toStrictEqual(second.document);

      expect(
        (await second.reservationReference.get()).data(),
      ).toStrictEqual(second.reservation);

      await fixture.expectCounts(1, 2, 2, 1);
    }, 30000);

    /* =====================================================
       Persisted receipt integrity
    ===================================================== */

    it.each([
      {},
      { invalid: true },
      { requestFingerprint: "invalid" },
    ])(
      "rejects malformed replacement receipts: %j",
      async (replacement) => {
        const fixture = await createFixture();

        await fixture.execute();

        await fixture.receiptReference.set(replacement);

        const original = await fixture.readDocuments();

        fixture.handler.mockClear();

        await expect(
          fixture.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(fixture.handler).not.toHaveBeenCalled();

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(1, 1, 1, 1);
      },
      30000,
    );

    it("rejects a corrupted request fingerprint", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      await fixture.receiptReference.update({
        requestFingerprint: "invalid",
      });

      const original = await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(fixture.handler).not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("restores replay behavior after repairing a corrupted receipt", async () => {
      const fixture = await createFixture();

      const result = await fixture.execute();

      const original = await fixture.readDocuments();

      if (!original.receipt) {
        throw new Error(
          "Expected original operation receipt.",
        );
      }

      await fixture.receiptReference.update({
        requestFingerprint: "invalid",
      });

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(fixture.handler).not.toHaveBeenCalled();

      await fixture.receiptReference.set(
        original.receipt,
      );

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);

      expect(fixture.handler).not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);


    /* =====================================================
       Concurrent category updates
    ===================================================== */

    it("allows only one competing update at the same version", async () => {
      const fixture = await createFixture();

      const secondRequest = {
        ...fixture.request,
        operationId: `operation-${randomUUID()}`,
        payload: {
          ...fixture.request.payload,
          changes: {
            description: "Competing description",
          },
        },
      };

      const results = await Promise.allSettled([
        fixture.execute(),
        fixture.execute(secondRequest),
      ]);

      const successful = results.filter(
        (result) => result.status === "fulfilled",
      );

      const rejected = results.filter(
        (result) => result.status === "rejected",
      );

      expect(successful).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      expect(rejected[0].reason).toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(successful[0].value).toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      const documents = await fixture.readDocuments();

      const winningDescription =
        results[0].status === "fulfilled"
          ? "Updated description"
          : "Competing description";

      expect(documents.category).toStrictEqual({
        ...fixture.stored.document,
        description: winningDescription,
        version: 2,
        updatedAt: UPDATED_AT,
      });

      expect(documents.parent).toStrictEqual(
        fixture.parent.document,
      );

      expect(documents.reservation).toStrictEqual(
        fixture.reservation,
      );

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("commits concurrent identical requests only once", async () => {
      const fixture = await createFixture();

      const results = await Promise.all([
        fixture.execute(),
        fixture.execute(),
        fixture.execute(),
      ]);

      for (const result of results) {
        expect(result).toStrictEqual({
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        });
      }

      const documents = await fixture.readDocuments();

      expect(documents.category).toStrictEqual({
        ...fixture.stored.document,
        description: "Updated description",
        version: 2,
        updatedAt: UPDATED_AT,
      });

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("commits concurrent identical no-ops only once", async () => {
      const fixture = await createFixture({
        changes: {
          description: "Original description",
        },
      });

      const results = await Promise.all([
        fixture.execute(),
        fixture.execute(),
        fixture.execute(),
      ]);

      for (const result of results) {
        expect(result).toStrictEqual({
          entityId: fixture.entityId,
          version: 1,
          changed: false,
        });
      }

      const documents = await fixture.readDocuments();

      expect(documents.category).toStrictEqual(
        fixture.stored.document,
      );

      expect(documents.reservation).toStrictEqual(
        fixture.reservation,
      );

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("rejects competing payloads sharing an operation identifier", async () => {
      const fixture = await createFixture();

      const competingRequest = {
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          changes: {
            description: "Competing description",
          },
        },
      };

      const results = await Promise.allSettled([
        fixture.execute(),
        fixture.execute(competingRequest),
      ]);

      const successful = results.filter(
        (result) => result.status === "fulfilled",
      );

      const rejected = results.filter(
        (result) => result.status === "rejected",
      );

      expect(successful).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      expect(rejected[0].reason).toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      const winningRequest =
        results[0].status === "fulfilled"
          ? fixture.request
          : competingRequest;

      const losingRequest =
        results[0].status === "fulfilled"
          ? competingRequest
          : fixture.request;

      const original = await fixture.readDocuments();

      await expect(
        fixture.execute(winningRequest),
      ).resolves.toStrictEqual(successful[0].value);

      await expect(
        fixture.execute(losingRequest),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    /* =====================================================
       Concurrent reservation transfers
    ===================================================== */

    it("commits concurrent identical renames only once", async () => {
      const fixture = await createRenameFixture();

      const results = await Promise.all([
        fixture.execute(),
        fixture.execute(),
        fixture.execute(),
      ]);

      for (const result of results) {
        expect(result).toStrictEqual({
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        });
      }

      expect(
        (await fixture.reservationReference.get()).exists,
      ).toBe(false);

      expect(
        (await fixture.destinationReference.get()).data(),
      ).toStrictEqual({
        id: fixture.destinationId,
        userId: fixture.userId,
        entityId: fixture.entityId,
        scope: fixture.destinationIdentity.scope,
        normalizedName:
          fixture.destinationIdentity.normalizedName,
        createdAt: UPDATED_AT,
      });

      expect(
        (await fixture.categoryReference.get()).data(),
      ).toStrictEqual({
        ...fixture.stored.document,
        name: RENAME_TARGET,
        normalizedName:
          fixture.destinationIdentity.normalizedName,
        version: 2,
        updatedAt: UPDATED_AT,
      });

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("allows only one category to acquire a competing name", async () => {
      const fixture = await createRenameFixture();

      const second = await seedCategory(
        fixture,
        { name: "Database development" },
      );

      const secondOperationId =
        `operation-${randomUUID()}`;

      const secondRequest = {
        ...fixture.request,
        operationId: secondOperationId,
        payload: {
          entityId: second.entityId,
          expectedVersion: 1,
          changes: {
            name: RENAME_TARGET,
          },
        },
      };

      const results = await Promise.allSettled([
        fixture.execute(),
        fixture.execute(secondRequest),
      ]);

      const successful = results.filter(
        (result) => result.status === "fulfilled",
      );

      const rejected = results.filter(
        (result) => result.status === "rejected",
      );

      expect(successful).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      expect(rejected[0].reason).toMatchObject({
        code: "VALIDATION_FAILED",
      });

      const firstWon =
        results[0].status === "fulfilled";

      const winnerId = firstWon
        ? fixture.entityId
        : second.entityId;

      const winnerReference = firstWon
        ? fixture.categoryReference
        : second.categoryReference;

      const loserReference = firstWon
        ? second.categoryReference
        : fixture.categoryReference;

      const loserDocument = firstWon
        ? second.document
        : fixture.stored.document;

      const winnerSource = firstWon
        ? fixture.reservationReference
        : second.reservationReference;

      const loserSource = firstWon
        ? second.reservationReference
        : fixture.reservationReference;

      const loserReservation = firstWon
        ? second.reservation
        : fixture.reservation;

      expect(
        (await winnerReference.get()).data(),
      ).toMatchObject({
        id: winnerId,
        name: RENAME_TARGET,
        version: 2,
      });

      expect(
        (await loserReference.get()).data(),
      ).toStrictEqual(loserDocument);

      expect(
        (await winnerSource.get()).exists,
      ).toBe(false);

      expect(
        (await loserSource.get()).data(),
      ).toStrictEqual(loserReservation);

      expect(
        (await fixture.destinationReference.get()).data(),
      ).toMatchObject({
        entityId: winnerId,
        userId: fixture.userId,
        normalizedName:
          fixture.destinationIdentity.normalizedName,
      });

      await fixture.expectCounts(1, 2, 2, 1);
    }, 30000);

    it("supports independent concurrent updates within one domain", async () => {
      const fixture = await createFixture();

      const second = await seedCategory(fixture);

      const secondRequest = {
        ...fixture.request,
        operationId: `operation-${randomUUID()}`,
        payload: {
          entityId: second.entityId,
          expectedVersion: 1,
          changes: {
            description: "Independent update",
          },
        },
      };

      const results = await Promise.all([
        fixture.execute(),
        fixture.execute(secondRequest),
      ]);

      expect(results).toStrictEqual([
        {
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        },
        {
          entityId: second.entityId,
          version: 2,
          changed: true,
        },
      ]);

      expect(
        (await fixture.categoryReference.get()).data(),
      ).toStrictEqual({
        ...fixture.stored.document,
        description: "Updated description",
        version: 2,
        updatedAt: UPDATED_AT,
      });

      expect(
        (await second.categoryReference.get()).data(),
      ).toStrictEqual({
        ...second.document,
        description: "Independent update",
        version: 2,
        updatedAt: UPDATED_AT,
      });

      expect(
        (await second.reservationReference.get()).data(),
      ).toStrictEqual(second.reservation);

      await fixture.expectCounts(1, 2, 2, 2);
    }, 30000);

    /* =====================================================
       Atomic transaction rollback
    ===================================================== */

    it("rolls back a staged category update when the handler fails", async () => {
      const fixture = await createFixture();

      const original = await fixture.readDocuments();

      const failure = new Error(
        "Injected failure after category update.",
      );

      fixture.handler.mockImplementationOnce(
        async (context) => {
          await handleGrowthUpdateCategory(context);
          throw failure;
        },
      );

      await expect(
        fixture.execute(),
      ).rejects.toThrow(failure.message);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1, 0);

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("rolls back both reservation writes and the category rename", async () => {
      const fixture = await createRenameFixture();

      const original = await fixture.readDocuments();

      const failure = new Error(
        "Injected failure after reservation transfer.",
      );

      fixture.handler.mockImplementationOnce(
        async (context) => {
          await handleGrowthUpdateCategory(context);
          throw failure;
        },
      );

      await expect(
        fixture.execute(),
      ).rejects.toThrow(failure.message);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      expect(
        (await fixture.destinationReference.get()).exists,
      ).toBe(false);

      await fixture.expectCounts(1, 1, 1, 0);

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      expect(
        (await fixture.reservationReference.get()).exists,
      ).toBe(false);

      expect(
        (await fixture.destinationReference.get()).exists,
      ).toBe(true);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    /* =====================================================
       Cross-user isolation
    ===================================================== */

    it("cannot update another user's category", async () => {
      const first = await createFixture();
      const second = await createFixture();

      const originalFirst = await first.readDocuments();
      const originalSecond = await second.readDocuments();

      await expect(
        first.execute({
          ...first.request,
          payload: {
            ...first.request.payload,
            entityId: second.entityId,
          },
        }),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(
        await first.readDocuments(),
      ).toStrictEqual(originalFirst);

      expect(
        await second.readDocuments(),
      ).toStrictEqual(originalSecond);

      await first.expectCounts(1, 1, 1, 0);
      await second.expectCounts(1, 1, 1, 0);
    }, 30000);

    it("does not resolve a parent from another user's hierarchy", async () => {
      const first = await createFixture();
      const second = await createFixture();

      await first.categoryReference.update({
        domainId: second.domainId,
      });

      const originalFirst = await first.readDocuments();
      const originalSecond = await second.readDocuments();

      await expect(
        first.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        await first.readDocuments(),
      ).toStrictEqual(originalFirst);

      expect(
        await second.readDocuments(),
      ).toStrictEqual(originalSecond);

      await first.expectCounts(1, 1, 1, 0);
      await second.expectCounts(1, 1, 1, 0);
    }, 30000);

    it("isolates identical operation identifiers across users", async () => {
      const first = await createFixture();
      const second = await createFixture();

      const secondRequest = {
        ...second.request,
        operationId: first.operationId,
      };

      const results = await Promise.all([
        first.execute(),
        second.execute(secondRequest),
      ]);

      expect(results).toStrictEqual([
        {
          entityId: first.entityId,
          version: 2,
          changed: true,
        },
        {
          entityId: second.entityId,
          version: 2,
          changed: true,
        },
      ]);

      expect(
        (await first.receiptReference.get()).exists,
      ).toBe(true);

      expect(
        (await second.receipts.doc(first.operationId).get())
          .exists,
      ).toBe(true);

      await first.expectCounts(1, 1, 1, 1);
      await second.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("isolates concurrent name transfers across users", async () => {
      const first = await createRenameFixture();
      const second = await createRenameFixture();

      const results = await Promise.all([
        first.execute(),
        second.execute(),
      ]);

      expect(results).toStrictEqual([
        {
          entityId: first.entityId,
          version: 2,
          changed: true,
        },
        {
          entityId: second.entityId,
          version: 2,
          changed: true,
        },
      ]);

      for (const fixture of [first, second]) {
        expect(
          (await fixture.destinationReference.get()).data(),
        ).toMatchObject({
          userId: fixture.userId,
          entityId: fixture.entityId,
          normalizedName:
            fixture.destinationIdentity.normalizedName,
        });

        expect(
          (await fixture.reservationReference.get()).exists,
        ).toBe(false);

        await fixture.expectCounts(1, 1, 1, 1);
      }
    }, 30000);

  },
);
