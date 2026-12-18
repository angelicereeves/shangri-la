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
  handleGrowthUpdateSubcategory,
} from "./updateSubcategory";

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
  "organization.updateSubcategory" as const;

const USER_PREFIX =
  "growth-subcategory-update-test-";

const describeEmulator =
  ENABLED ? describe : describe.skip;

/* =========================================================
   Firestore integration harness
========================================================= */

describeEmulator(
  "Subcategory update Firestore integration",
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
        `growth-subcategory-update-${randomUUID()}`,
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
       Subcategory update fixture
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
      const categoryId = `category-${randomUUID()}`;
      const entityId = `subcategory-${randomUUID()}`;
      const operationId = `operation-${randomUUID()}`;

      const domain = createGrowthDomainCandidate(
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

      const parent = createGrowthCategoryCandidate(
        {
          userId,
          generatedEntityId: categoryId,
          timestamp: CREATED_AT,
        },
        {
          domainId,
          name: "Software development",
          order: 2,
        },
      );

      const stored = createGrowthSubcategoryCandidate(
        {
          userId,
          generatedEntityId: entityId,
          timestamp: CREATED_AT,
        },
        {
          categoryId,
          name: "Frontend development",
          description: "Original description",
          color: "#123456",
          icon: "code",
          order: 4,
        },
      );

      const identity =
        deriveGrowthEntityReservationIdentity({
          kind: "subcategory",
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

      const domainReference = domains.doc(domainId);
      const parentReference = categories.doc(categoryId);
      const subcategoryReference = categories.doc(entityId);

      const reservationReference =
        reservations.doc(reservationId);

      const receiptReference =
        receipts.doc(operationId);

      const batch = database.batch();

      batch.create(domainReference, domain.document);
      batch.create(parentReference, parent.document);
      batch.create(subcategoryReference, stored.document);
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
        handleGrowthUpdateSubcategory,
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
          domainSnapshot,
          parentSnapshot,
          subcategory,
          sourceReservation,
          receipt,
        ] = await database.getAll(
          domainReference,
          parentReference,
          subcategoryReference,
          reservationReference,
          receiptReference,
        );

        return {
          domain: domainSnapshot.data(),
          parent: parentSnapshot.data(),
          subcategory: subcategory.data(),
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
        categoryId,
        entityId,
        operationId,
        domain,
        parent,
        stored,
        identity,
        reservationId,
        reservation,
        domains,
        categories,
        reservations,
        receipts,
        domainReference,
        parentReference,
        subcategoryReference,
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
       Baseline transactions
    ===================================================== */

    it("persists a canonical subcategory update", async () => {
      const fixture = await createFixture();

      const result = await fixture.execute();

      expect(result).toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      const documents = await fixture.readDocuments();

      expect(documents.subcategory).toStrictEqual({
        ...fixture.stored.document,
        description: "Updated description",
        version: 2,
        updatedAt: UPDATED_AT,
      });

      expect(documents.domain).toStrictEqual(
        fixture.domain.document,
      );

      expect(documents.parent).toStrictEqual(
        fixture.parent.document,
      );

      expect(documents.reservation).toStrictEqual(
        fixture.reservation,
      );

      expect(documents.receipt).toBeDefined();

      expect(fixture.handler).toHaveBeenCalledTimes(1);

      expect(
        fixture.dependencies.generateEntityId,
      ).not.toHaveBeenCalled();

      await fixture.expectCounts(1, 2, 1, 1);
    });

    it("persists a no-op receipt without modifying the entity", async () => {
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

      const documents = await fixture.readDocuments();

      expect(documents.subcategory).toStrictEqual(
        fixture.stored.document,
      );

      expect(documents.domain).toStrictEqual(
        fixture.domain.document,
      );

      expect(documents.parent).toStrictEqual(
        fixture.parent.document,
      );

      expect(documents.reservation).toStrictEqual(
        fixture.reservation,
      );

      expect(documents.receipt).toBeDefined();

      await fixture.expectCounts(1, 2, 1, 1);
    });

    it("atomically transfers the category-scoped name reservation", async () => {
      const name = "Web development";

      const fixture = await createFixture({
        changes: { name },
      });

      const candidate = createGrowthSubcategoryCandidate(
        {
          userId: fixture.userId,
          generatedEntityId: fixture.entityId,
          timestamp: CREATED_AT,
        },
        {
          categoryId: fixture.categoryId,
          name,
          order: 4,
        },
      );

      const destinationIdentity =
        deriveGrowthEntityReservationIdentity({
          kind: "subcategory",
          entity: candidate.entity,
        });

      const destinationId =
        deriveGrowthOrganizationNameReservationId(
          destinationIdentity,
        );

      const destinationReference =
        fixture.reservations.doc(destinationId);

      expect(destinationId).not.toBe(
        fixture.reservationId,
      );

      expect(
        (await destinationReference.get()).exists,
      ).toBe(false);

      expect(await fixture.execute()).toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      const documents = await fixture.readDocuments();

      expect(documents.subcategory).toStrictEqual({
        ...fixture.stored.document,
        name,
        normalizedName: destinationIdentity.normalizedName,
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
        scope: destinationIdentity.scope,
        normalizedName: destinationIdentity.normalizedName,
        createdAt: UPDATED_AT,
      });

      expect(documents.domain).toStrictEqual(
        fixture.domain.document,
      );

      expect(documents.parent).toStrictEqual(
        fixture.parent.document,
      );

      expect(documents.receipt).toBeDefined();

      await fixture.expectCounts(1, 2, 1, 1);
    });

    it.each(["category", "domain"] as const)(
      "rejects updates beneath an archived %s",
      async (ancestor) => {
        const fixture = await createFixture();

        const reference =
          ancestor === "category"
            ? fixture.parentReference
            : fixture.domainReference;

        await reference.update({
          archivedAt: UPDATED_AT,
          updatedAt: UPDATED_AT,
          version: 2,
        });

        const before = await fixture.readDocuments();

        await expect(
          fixture.execute(),
        ).rejects.toMatchObject({
          code: "REFERENCE_ARCHIVED",
        });

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(before);

        await fixture.expectCounts(1, 2, 1, 0);
      },
    );

    it("replays an identical request without executing the handler again", async () => {
      const fixture = await createFixture();

      const first = await fixture.execute();
      const documents = await fixture.readDocuments();

      const second = await fixture.execute();

      expect(second).toStrictEqual(first);

      expect(fixture.handler).toHaveBeenCalledTimes(1);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(documents);

      await fixture.expectCounts(1, 2, 1, 1);
    });

    /* =====================================================
       Shared rejection assertion
    ===================================================== */

    type SubcategoryFixture =
      Awaited<ReturnType<typeof createFixture>>;

    async function expectRejectedWithoutWrites(
      fixture: SubcategoryFixture,
      code: string,
      request: unknown = fixture.request,
    ) {
      const before = await fixture.readDocuments();

      await expect(
        fixture.execute(request),
      ).rejects.toMatchObject({ code });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(before);

      expect(
        (await fixture.receipts.get()).empty,
      ).toBe(true);
    }

    /* =====================================================
       Editable field persistence
    ===================================================== */

    describe("Editable field persistence", () => {
      it.each([
        ["description", "A new description"],
        ["color", "#abcdef"],
        ["icon", "book-open"],
      ] as const)(
        "persists a changed %s",
        async (field, value) => {
          const fixture = await createFixture({
            changes: { [field]: value },
          });

          expect(await fixture.execute()).toStrictEqual({
            entityId: fixture.entityId,
            version: 2,
            changed: true,
          });

          const documents = await fixture.readDocuments();

          expect(documents.subcategory).toStrictEqual({
            ...fixture.stored.document,
            [field]: value,
            version: 2,
            updatedAt: UPDATED_AT,
          });

          expect(documents.reservation).toStrictEqual(
            fixture.reservation,
          );

          expect(documents.parent).toStrictEqual(
            fixture.parent.document,
          );

          expect(documents.domain).toStrictEqual(
            fixture.domain.document,
          );

          await fixture.expectCounts(1, 2, 1, 1);
        },
      );

      it.each([
        "description",
        "color",
        "icon",
      ] as const)(
        "removes optional %s from the persisted document",
        async (field) => {
          const fixture = await createFixture({
            changes: { [field]: null },
          });

          expect(await fixture.execute()).toStrictEqual({
            entityId: fixture.entityId,
            version: 2,
            changed: true,
          });

          const expected = {
            ...fixture.stored.document,
            version: 2,
            updatedAt: UPDATED_AT,
          };

          Reflect.deleteProperty(expected, field);

          const documents = await fixture.readDocuments();

          expect(documents.subcategory).toStrictEqual(
            expected,
          );

          expect(documents.subcategory).not.toHaveProperty(
            field,
          );

          expect(documents.reservation).toStrictEqual(
            fixture.reservation,
          );

          await fixture.expectCounts(1, 2, 1, 1);
        },
      );

      it("removes all optional fields atomically", async () => {
        const fixture = await createFixture({
          changes: {
            description: null,
            color: null,
            icon: null,
          },
        });

        expect(await fixture.execute()).toStrictEqual({
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        });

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

        expect(documents.subcategory).toStrictEqual(
          expected,
        );

        expect(documents.reservation).toStrictEqual(
          fixture.reservation,
        );

        await fixture.expectCounts(1, 2, 1, 1);
      });

      it.each([
        "description",
        "color",
        "icon",
      ] as const)(
        "treats removal of absent %s as a no-op",
        async (field) => {
          const fixture = await createFixture({
            changes: { [field]: null },
          });

          const document = {
            ...fixture.stored.document,
          };

          Reflect.deleteProperty(document, field);

          await fixture.subcategoryReference.set(
            document,
          );

          expect(await fixture.execute()).toStrictEqual({
            entityId: fixture.entityId,
            version: 1,
            changed: false,
          });

          const documents = await fixture.readDocuments();

          expect(documents.subcategory).toStrictEqual(
            document,
          );

          expect(documents.reservation).toStrictEqual(
            fixture.reservation,
          );

          expect(documents.receipt).toBeDefined();

          await fixture.expectCounts(1, 2, 1, 1);
        },
      );

      it("persists mixed changes with one version increment", async () => {
        const fixture = await createFixture({
          changes: {
            description: null,
            color: "#abcdef",
            icon: "book-open",
          },
        });

        expect(await fixture.execute()).toStrictEqual({
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        });

        const expected = {
          ...fixture.stored.document,
          color: "#abcdef",
          icon: "book-open",
          version: 2,
          updatedAt: UPDATED_AT,
        };

        Reflect.deleteProperty(expected, "description");

        const documents = await fixture.readDocuments();

        expect(documents.subcategory).toStrictEqual(
          expected,
        );

        await fixture.expectCounts(1, 2, 1, 1);
      });

      it("preserves the reservation for a display-only rename", async () => {
        const fixture = await createFixture({
          changes: {
            name: "FRONTEND DEVELOPMENT",
          },
        });

        expect(await fixture.execute()).toStrictEqual({
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        });

        const documents = await fixture.readDocuments();

        expect(documents.subcategory).toStrictEqual({
          ...fixture.stored.document,
          name: "FRONTEND DEVELOPMENT",
          version: 2,
          updatedAt: UPDATED_AT,
        });

        expect(documents.reservation).toStrictEqual(
          fixture.reservation,
        );

        await fixture.expectCounts(1, 2, 1, 1);
      });
    });

    /* =====================================================
       Immutable and unsupported fields
    ===================================================== */

    describe("Immutable and unsupported fields", () => {
      it.each([
        ["id", "replacement-id"],
        ["userId", "another-user"],
        ["kind", "category"],
        ["categoryId", "another-category"],
        ["domainId", "another-domain"],
        ["order", 99],
        ["version", 10],
        ["createdAt", UPDATED_AT],
        ["updatedAt", UPDATED_AT],
        ["archivedAt", UPDATED_AT],
        ["normalizedName", "replacement-name"],
      ] as const)(
        "rejects attempts to modify %s",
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

          await fixture.expectCounts(1, 2, 1, 0);
        },
      );
    });

    /* =====================================================
       Version enforcement
    ===================================================== */

    describe("Version enforcement", () => {
      it.each([2, 3, 10, 100])(
        "rejects incorrect expected version %i",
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
        },
      );

      it("rejects a stale no-op request", async () => {
        const fixture = await createFixture({
          changes: {
            description: "Original description",
          },
        });

        await fixture.subcategoryReference.update({
          version: 2,
          updatedAt: UPDATED_AT,
        });

        await expectRejectedWithoutWrites(
          fixture,
          "VERSION_CONFLICT",
        );
      });

      it("rejects a stale rename request", async () => {
        const fixture = await createFixture({
          changes: {
            name: "Web development",
          },
        });

        await fixture.subcategoryReference.update({
          version: 2,
          updatedAt: UPDATED_AT,
        });

        await expectRejectedWithoutWrites(
          fixture,
          "VERSION_CONFLICT",
        );

        await fixture.expectCounts(1, 2, 1, 0);
      });

      it("increments an arbitrary valid current version", async () => {
        const fixture = await createFixture();

        await fixture.subcategoryReference.update({
          version: 17,
        });

        expect(
          await fixture.execute({
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              expectedVersion: 17,
            },
          }),
        ).toStrictEqual({
          entityId: fixture.entityId,
          version: 18,
          changed: true,
        });

        const documents = await fixture.readDocuments();

        expect(documents.subcategory?.version).toBe(18);
      });

      it("preserves an arbitrary version for a no-op", async () => {
        const fixture = await createFixture({
          changes: {
            description: "Original description",
          },
        });

        await fixture.subcategoryReference.update({
          version: 17,
        });

        const before = await fixture.readDocuments();

        expect(
          await fixture.execute({
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              expectedVersion: 17,
            },
          }),
        ).toStrictEqual({
          entityId: fixture.entityId,
          version: 17,
          changed: false,
        });

        const after = await fixture.readDocuments();

        expect(after.subcategory).toStrictEqual(
          before.subcategory,
        );

        expect(after.receipt).toBeDefined();
      });
    });

    /* =====================================================
       Hierarchy integrity
    ===================================================== */

    describe("Hierarchy integrity", () => {
      it("rejects a missing target subcategory", async () => {
        const fixture = await createFixture();

        await fixture.subcategoryReference.delete();

        await expectRejectedWithoutWrites(
          fixture,
          "NOT_FOUND",
        );

        await fixture.expectCounts(1, 1, 1, 0);
      });

      it("rejects a missing persisted parent category", async () => {
        const fixture = await createFixture();

        await fixture.parentReference.delete();

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );

        await fixture.expectCounts(1, 1, 1, 0);
      });

      it("rejects a missing persisted grandparent domain", async () => {
        const fixture = await createFixture();

        await fixture.domainReference.delete();

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );

        await fixture.expectCounts(0, 2, 1, 0);
      });

      it.each([
        ["id", "incorrect-id"],
        ["userId", "incorrect-user"],
        ["version", 0],
      ] as const)(
        "rejects a corrupt target %s",
        async (field, value) => {
          const fixture = await createFixture();

          await fixture.subcategoryReference.update({
            [field]: value,
          });

          await expectRejectedWithoutWrites(
            fixture,
            "INTEGRITY_ERROR",
          );
        },
      );

      it.each([
        ["id", "incorrect-id"],
        ["userId", "incorrect-user"],
        ["version", 0],
      ] as const)(
        "rejects a corrupt parent category %s",
        async (field, value) => {
          const fixture = await createFixture();

          await fixture.parentReference.update({
            [field]: value,
          });

          await expectRejectedWithoutWrites(
            fixture,
            "INTEGRITY_ERROR",
          );
        },
      );

      it.each([
        ["id", "incorrect-id"],
        ["userId", "incorrect-user"],
        ["version", 0],
      ] as const)(
        "rejects a corrupt grandparent domain %s",
        async (field, value) => {
          const fixture = await createFixture();

          await fixture.domainReference.update({
            [field]: value,
          });

          await expectRejectedWithoutWrites(
            fixture,
            "INTEGRITY_ERROR",
          );
        },
      );

      it("rejects a subcategory masquerading as its parent category", async () => {
        const fixture = await createFixture();

        const invalidParent =
          createGrowthSubcategoryCandidate(
            {
              userId: fixture.userId,
              generatedEntityId: fixture.categoryId,
              timestamp: CREATED_AT,
            },
            {
              categoryId: "another-category",
              name: "Invalid parent",
              order: 2,
            },
          );

        await fixture.parentReference.set(
          invalidParent.document,
        );

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );
      });

      it("rejects a category referencing a nonexistent domain", async () => {
        const fixture = await createFixture();

        await fixture.parentReference.update({
          domainId: "nonexistent-domain",
        });

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );
      });

      it("allows independent ancestor versions", async () => {
        const fixture = await createFixture();

        await fixture.parentReference.update({
          version: 12,
        });

        await fixture.domainReference.update({
          version: 25,
        });

        const before = await fixture.readDocuments();

        expect(await fixture.execute()).toStrictEqual({
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        });

        const after = await fixture.readDocuments();

        expect(after.parent).toStrictEqual(before.parent);
        expect(after.domain).toStrictEqual(before.domain);

        await fixture.expectCounts(1, 2, 1, 1);
      });

      it.each(["category", "domain"] as const)(
        "rejects a no-op beneath a missing %s",
        async (ancestor) => {
          const fixture = await createFixture({
            changes: {
              description: "Original description",
            },
          });

          const reference =
            ancestor === "category"
              ? fixture.parentReference
              : fixture.domainReference;

          await reference.delete();

          await expectRejectedWithoutWrites(
            fixture,
            "INTEGRITY_ERROR",
          );
        },
      );
    });

    /* =====================================================
       Archive enforcement
    ===================================================== */

    describe("Archive enforcement", () => {
      it("rejects an archived target", async () => {
        const fixture = await createFixture();

        await fixture.subcategoryReference.update({
          archivedAt: UPDATED_AT,
          updatedAt: UPDATED_AT,
          version: 2,
        });

        await expectRejectedWithoutWrites(
          fixture,
          "INVALID_TRANSITION",
          {
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              expectedVersion: 2,
            },
          },
        );
      });

      it.each(["category", "domain"] as const)(
        "rejects a no-op beneath an archived %s",
        async (ancestor) => {
          const fixture = await createFixture({
            changes: {
              description: "Original description",
            },
          });

          const reference =
            ancestor === "category"
              ? fixture.parentReference
              : fixture.domainReference;

          await reference.update({
            archivedAt: UPDATED_AT,
            updatedAt: UPDATED_AT,
            version: 2,
          });

          await expectRejectedWithoutWrites(
            fixture,
            "REFERENCE_ARCHIVED",
          );
        },
      );

      it.each(["category", "domain"] as const)(
        "rejects a rename beneath an archived %s",
        async (ancestor) => {
          const fixture = await createFixture({
            changes: {
              name: "Web development",
            },
          });

          const reference =
            ancestor === "category"
              ? fixture.parentReference
              : fixture.domainReference;

          await reference.update({
            archivedAt: UPDATED_AT,
            updatedAt: UPDATED_AT,
            version: 2,
          });

          await expectRejectedWithoutWrites(
            fixture,
            "REFERENCE_ARCHIVED",
          );

          await fixture.expectCounts(1, 2, 1, 0);
        },
      );

      it("rejects updates when both ancestors are archived", async () => {
        const fixture = await createFixture();

        const batch = database.batch();

        const archive = {
          archivedAt: UPDATED_AT,
          updatedAt: UPDATED_AT,
          version: 2,
        };

        batch.update(fixture.parentReference, archive);
        batch.update(fixture.domainReference, archive);

        await batch.commit();

        await expectRejectedWithoutWrites(
          fixture,
          "REFERENCE_ARCHIVED",
        );
      });

      it("enforces version conflicts before target archive restrictions", async () => {
        const fixture = await createFixture();

        await fixture.subcategoryReference.update({
          archivedAt: UPDATED_AT,
          updatedAt: UPDATED_AT,
          version: 2,
        });

        await expectRejectedWithoutWrites(
          fixture,
          "VERSION_CONFLICT",
        );
      });
    });

    /* =====================================================
       Reservation integration fixtures
    ===================================================== */

    const RENAME_TARGET = "Web development";

    async function createRenameFixture() {
      const fixture = await createFixture({
        changes: {
          name: RENAME_TARGET,
        },
      });

      const candidate = createGrowthSubcategoryCandidate(
        {
          userId: fixture.userId,
          generatedEntityId: fixture.entityId,
          timestamp: CREATED_AT,
        },
        {
          categoryId: fixture.categoryId,
          name: RENAME_TARGET,
          order: 4,
        },
      );

      const destinationIdentity =
        deriveGrowthEntityReservationIdentity({
          kind: "subcategory",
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

    async function seedSubcategory(
      fixture: SubcategoryFixture,
      options: {
        categoryId?: string;
        name?: string;
        archived?: boolean;
      } = {},
    ) {
      const entityId = `subcategory-${randomUUID()}`;

      const candidate = createGrowthSubcategoryCandidate(
        {
          userId: fixture.userId,
          generatedEntityId: entityId,
          timestamp: CREATED_AT,
        },
        {
          categoryId:
            options.categoryId ?? fixture.categoryId,
          name: options.name ?? RENAME_TARGET,
          order: 5,
        },
      );

      const document = options.archived
        ? {
            ...candidate.document,
            archivedAt: UPDATED_AT,
            updatedAt: UPDATED_AT,
            version: 2,
          }
        : candidate.document;

      const identity =
        deriveGrowthEntityReservationIdentity({
          kind: "subcategory",
          entity: candidate.entity,
        });

      const reservationId =
        deriveGrowthOrganizationNameReservationId(
          identity,
        );

      const reservation = {
        id: reservationId,
        userId: fixture.userId,
        entityId,
        scope: identity.scope,
        normalizedName: identity.normalizedName,
        createdAt: CREATED_AT,
      };

      const subcategoryReference =
        fixture.categories.doc(entityId);

      const reservationReference =
        fixture.reservations.doc(reservationId);

      const batch = database.batch();

      batch.create(subcategoryReference, document);
      batch.create(reservationReference, reservation);

      await batch.commit();

      return {
        entityId,
        document,
        identity,
        reservationId,
        reservation,
        subcategoryReference,
        reservationReference,
      };
    }

    async function seedAdditionalCategory(
      fixture: SubcategoryFixture,
      domainId = fixture.domainId,
    ) {
      const categoryId = `category-${randomUUID()}`;

      const candidate = createGrowthCategoryCandidate(
        {
          userId: fixture.userId,
          generatedEntityId: categoryId,
          timestamp: CREATED_AT,
        },
        {
          domainId,
          name: "Additional category",
          order: 8,
        },
      );

      const reference =
        fixture.categories.doc(categoryId);

      await reference.create(candidate.document);

      return {
        categoryId,
        reference,
        document: candidate.document,
      };
    }

    async function expectRenameRejected(
      fixture: Awaited<
        ReturnType<typeof createRenameFixture>
      >,
      code: string,
    ) {
      const before = await fixture.readDocuments();

      const destinationBefore =
        (await fixture.destinationReference.get()).data();

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({ code });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(before);

      expect(
        (await fixture.destinationReference.get()).data(),
      ).toStrictEqual(destinationBefore);

      expect(
        (await fixture.receipts.get()).empty,
      ).toBe(true);
    }

    /* =====================================================
       Scoped name reservation integrity
    ===================================================== */

    describe("Scoped name reservation integrity", () => {
      it("rejects a name already owned by a sibling subcategory", async () => {
        const fixture = await createRenameFixture();

        const holder = await seedSubcategory(fixture);

        expect(holder.reservationId).toBe(
          fixture.destinationId,
        );

        await expectRenameRejected(
          fixture,
          "VALIDATION_FAILED",
        );

        expect(
          (await holder.subcategoryReference.get()).data(),
        ).toStrictEqual(holder.document);

        expect(
          (await holder.reservationReference.get()).data(),
        ).toStrictEqual(holder.reservation);

        await fixture.expectCounts(1, 3, 2, 0);
      });

      it("rejects normalized duplicate names with different display casing", async () => {
        const fixture = await createRenameFixture();

        const holder = await seedSubcategory(
          fixture,
          {
            name: "WEB DEVELOPMENT",
          },
        );

        expect(holder.reservationId).toBe(
          fixture.destinationId,
        );

        await expectRenameRejected(
          fixture,
          "VALIDATION_FAILED",
        );

        await fixture.expectCounts(1, 3, 2, 0);
      });

      it("preserves uniqueness when the destination holder is archived", async () => {
        const fixture = await createRenameFixture();

        const holder = await seedSubcategory(
          fixture,
          {
            archived: true,
          },
        );

        await expectRenameRejected(
          fixture,
          "VALIDATION_FAILED",
        );

        expect(
          (await holder.subcategoryReference.get()).data(),
        ).toStrictEqual(holder.document);

        expect(
          (await holder.reservationReference.get()).data(),
        ).toStrictEqual(holder.reservation);

        await fixture.expectCounts(1, 3, 2, 0);
      });

      it("allows identical names in different categories within the same domain", async () => {
        const fixture = await createRenameFixture();

        const additional =
          await seedAdditionalCategory(fixture);

        const holder = await seedSubcategory(
          fixture,
          {
            categoryId: additional.categoryId,
          },
        );

        expect(holder.reservationId).not.toBe(
          fixture.destinationId,
        );

        expect(await fixture.execute()).toStrictEqual({
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        });

        expect(
          (await holder.subcategoryReference.get()).data(),
        ).toStrictEqual(holder.document);

        expect(
          (await holder.reservationReference.get()).data(),
        ).toStrictEqual(holder.reservation);

        expect(
          (await fixture.destinationReference.get()).data(),
        ).toMatchObject({
          entityId: fixture.entityId,
          scope: fixture.destinationIdentity.scope,
        });

        expect(
          (await fixture.reservationReference.get()).exists,
        ).toBe(false);

        await fixture.expectCounts(1, 4, 2, 1);
      });

      it("allows identical names in categories belonging to different domains", async () => {
        const fixture = await createRenameFixture();

        const domainId = `domain-${randomUUID()}`;

        const domain = createGrowthDomainCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: domainId,
            timestamp: CREATED_AT,
          },
          {
            name: "Additional domain",
            order: 9,
          },
        );

        await fixture.domains.doc(domainId).create(
          domain.document,
        );

        const additional =
          await seedAdditionalCategory(
            fixture,
            domainId,
          );

        const holder = await seedSubcategory(
          fixture,
          {
            categoryId: additional.categoryId,
          },
        );

        expect(holder.reservationId).not.toBe(
          fixture.destinationId,
        );

        expect(await fixture.execute()).toStrictEqual({
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        });

        expect(
          (await holder.reservationReference.get()).data(),
        ).toStrictEqual(holder.reservation);

        expect(
          (await fixture.destinationReference.get()).exists,
        ).toBe(true);

        await fixture.expectCounts(2, 4, 2, 1);
      });

      it("allows a sibling to acquire a name released by a successful rename", async () => {
        const fixture = await createRenameFixture();

        const sibling = await seedSubcategory(
          fixture,
          {
            name: "Backend development",
          },
        );

        await fixture.execute();

        expect(
          (await fixture.reservationReference.get()).exists,
        ).toBe(false);

        const siblingRequest = {
          operationId: `operation-${randomUUID()}`,
          operationType: OPERATION,
          payload: {
            entityId: sibling.entityId,
            expectedVersion: 1,
            changes: {
              name: fixture.stored.entity.name,
            },
          },
        };

        expect(
          await fixture.execute(siblingRequest),
        ).toStrictEqual({
          entityId: sibling.entityId,
          version: 2,
          changed: true,
        });

        expect(
          (await fixture.reservationReference.get()).data(),
        ).toStrictEqual({
          ...fixture.reservation,
          entityId: sibling.entityId,
          createdAt: UPDATED_AT,
        });

        expect(
          (await sibling.reservationReference.get()).exists,
        ).toBe(false);

        expect(
          (await fixture.destinationReference.get()).data(),
        ).toMatchObject({
          entityId: fixture.entityId,
        });

        await fixture.expectCounts(1, 3, 2, 2);
      });
    });

    /* =====================================================
       Source reservation integrity
    ===================================================== */

    describe("Source reservation integrity", () => {
      it("rejects an ordinary update when the source reservation is missing", async () => {
        const fixture = await createFixture();

        await fixture.reservationReference.delete();

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );

        await fixture.expectCounts(1, 2, 0, 0);
      });

      it("rejects a no-op when the source reservation is missing", async () => {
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
      });

      it("rejects a rename when the source reservation is missing", async () => {
        const fixture = await createRenameFixture();

        await fixture.reservationReference.delete();

        await expectRenameRejected(
          fixture,
          "INTEGRITY_ERROR",
        );

        await fixture.expectCounts(1, 2, 0, 0);
      });

      it.each([
        ["id", "incorrect-id"],
        ["userId", "incorrect-user"],
        ["entityId", "incorrect-owner"],
        ["normalizedName", "incorrect-name"],
        ["createdAt", "invalid-timestamp"],
      ] as const)(
        "rejects a corrupted source reservation %s",
        async (field, value) => {
          const fixture = await createFixture();

          await fixture.reservationReference.update({
            [field]: value,
          });

          await expectRejectedWithoutWrites(
            fixture,
            "INTEGRITY_ERROR",
          );
        },
      );

      it("rejects a source reservation scoped to the wrong category", async () => {
        const fixture = await createFixture();

        await fixture.reservationReference.update({
          scope: {
            kind: "subcategory",
            categoryId: "incorrect-category",
          },
        });

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );
      });

      it("rejects a source reservation with the wrong organization kind", async () => {
        const fixture = await createFixture();

        await fixture.reservationReference.set({
          ...fixture.reservation,
          scope: {
            kind: "category",
            domainId: fixture.domainId,
          },
        });

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );
      });

      it.each([
        "scope",
        "entityId",
      ] as const)(
        "rejects a source reservation missing %s",
        async (field) => {
          const fixture = await createFixture();

          const document = {
            ...fixture.reservation,
          };

          Reflect.deleteProperty(document, field);

          await fixture.reservationReference.set(
            document,
          );

          await expectRejectedWithoutWrites(
            fixture,
            "INTEGRITY_ERROR",
          );
        },
      );

      it("rejects a no-op with a corrupted source owner", async () => {
        const fixture = await createFixture({
          changes: {
            description: "Original description",
          },
        });

        await fixture.reservationReference.update({
          entityId: "incorrect-owner",
        });

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );
      });
    });

    /* =====================================================
       Destination reservation integrity
    ===================================================== */

    describe("Destination reservation integrity", () => {
      it("rejects a destination reservation with a missing holder", async () => {
        const fixture = await createRenameFixture();

        const holder = await seedSubcategory(fixture);

        await holder.subcategoryReference.delete();

        await expectRenameRejected(
          fixture,
          "INTEGRITY_ERROR",
        );

        await fixture.expectCounts(1, 2, 2, 0);
      });

      it.each([
        ["id", "incorrect-id"],
        ["userId", "incorrect-user"],
        ["normalizedName", "incorrect-name"],
        ["createdAt", "invalid-timestamp"],
      ] as const)(
        "rejects a corrupted destination reservation %s",
        async (field, value) => {
          const fixture = await createRenameFixture();

          const holder = await seedSubcategory(fixture);

          await fixture.destinationReference.update({
            [field]: value,
          });

          await expectRenameRejected(
            fixture,
            "INTEGRITY_ERROR",
          );

          expect(
            (await holder.subcategoryReference.get()).data(),
          ).toStrictEqual(holder.document);

          await fixture.expectCounts(1, 3, 2, 0);
        },
      );

      it("rejects a destination reservation scoped to another category", async () => {
        const fixture = await createRenameFixture();

        await seedSubcategory(fixture);

        await fixture.destinationReference.update({
          scope: {
            kind: "subcategory",
            categoryId: "incorrect-category",
          },
        });

        await expectRenameRejected(
          fixture,
          "INTEGRITY_ERROR",
        );
      });

      it("rejects a destination reservation with an incorrect organization kind", async () => {
        const fixture = await createRenameFixture();

        const holder = await seedSubcategory(fixture);

        await fixture.destinationReference.set({
          ...holder.reservation,
          scope: {
            kind: "category",
            domainId: fixture.domainId,
          },
        });

        await expectRenameRejected(
          fixture,
          "INTEGRITY_ERROR",
        );
      });

      it("rejects a destination reservation missing its owner", async () => {
        const fixture = await createRenameFixture();

        const holder = await seedSubcategory(fixture);

        const document = {
          ...holder.reservation,
        };

        Reflect.deleteProperty(document, "entityId");

        await fixture.destinationReference.set(
          document,
        );

        await expectRenameRejected(
          fixture,
          "INTEGRITY_ERROR",
        );
      });

      it("rejects an unexpected self-owned destination reservation", async () => {
        const fixture = await createRenameFixture();

        await fixture.destinationReference.create({
          id: fixture.destinationId,
          userId: fixture.userId,
          entityId: fixture.entityId,
          scope: fixture.destinationIdentity.scope,
          normalizedName:
            fixture.destinationIdentity.normalizedName,
          createdAt: CREATED_AT,
        });

        await expectRenameRejected(
          fixture,
          "INTEGRITY_ERROR",
        );

        await fixture.expectCounts(1, 2, 2, 0);
      });
    });

    /* =====================================================
       Destination holder integrity
    ===================================================== */

    describe("Destination holder integrity", () => {
      it.each([
        ["id", "incorrect-id"],
        ["userId", "incorrect-user"],
        ["version", 0],
        ["order", -1],
        ["normalizedName", "incorrect-name"],
      ] as const)(
        "rejects a destination holder with corrupted %s",
        async (field, value) => {
          const fixture = await createRenameFixture();

          const holder = await seedSubcategory(fixture);

          await holder.subcategoryReference.update({
            [field]: value,
          });

          const before =
            (await holder.subcategoryReference.get()).data();

          await expectRenameRejected(
            fixture,
            "INTEGRITY_ERROR",
          );

          expect(
            (await holder.subcategoryReference.get()).data(),
          ).toStrictEqual(before);
        },
      );

      it("rejects a destination holder belonging to a different valid category", async () => {
        const fixture = await createRenameFixture();

        const holder = await seedSubcategory(fixture);

        const additional =
          await seedAdditionalCategory(fixture);

        await holder.subcategoryReference.update({
          categoryId: additional.categoryId,
        });

        await expectRenameRejected(
          fixture,
          "INTEGRITY_ERROR",
        );

        await fixture.expectCounts(1, 4, 2, 0);
      });

      it("rejects a destination holder with a different valid name", async () => {
        const fixture = await createRenameFixture();

        const holder = await seedSubcategory(fixture);

        const replacement =
          createGrowthSubcategoryCandidate(
            {
              userId: fixture.userId,
              generatedEntityId: holder.entityId,
              timestamp: CREATED_AT,
            },
            {
              categoryId: fixture.categoryId,
              name: "Different valid name",
              order: 5,
            },
          );

        await holder.subcategoryReference.set(
          replacement.document,
        );

        await expectRenameRejected(
          fixture,
          "INTEGRITY_ERROR",
        );
      });

      it("rejects a category masquerading as a destination subcategory holder", async () => {
        const fixture = await createRenameFixture();

        const holder = await seedSubcategory(fixture);

        const replacement =
          createGrowthCategoryCandidate(
            {
              userId: fixture.userId,
              generatedEntityId: holder.entityId,
              timestamp: CREATED_AT,
            },
            {
              domainId: fixture.domainId,
              name: RENAME_TARGET,
              order: 5,
            },
          );

        await holder.subcategoryReference.set(
          replacement.document,
        );

        await expectRenameRejected(
          fixture,
          "INTEGRITY_ERROR",
        );
      });
    });

    /* =====================================================
       Receipt replay assertion
    ===================================================== */

    async function expectPersistedReplay(
      fixture: SubcategoryFixture,
      result: Awaited<
        ReturnType<SubcategoryFixture["execute"]>
      >,
    ) {
      const before = await fixture.readDocuments();

      const handlerCalls =
        fixture.handler.mock.calls.length;

      expect(await fixture.execute()).toStrictEqual(
        result,
      );

      expect(fixture.handler).toHaveBeenCalledTimes(
        handlerCalls,
      );

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(before);

      expect(
        (await fixture.receipts.get()).size,
      ).toBe(1);
    }

    /* =====================================================
       Persisted receipt replay
    ===================================================== */

    describe("Persisted receipt replay", () => {
      it("preserves the original result after a subsequent successful update", async () => {
        const fixture = await createFixture();

        const originalResult =
          await fixture.execute();

        const originalReceipt =
          (await fixture.receiptReference.get()).data();

        const subsequentRequest = {
          operationId: `operation-${randomUUID()}`,
          operationType: OPERATION,
          payload: {
            entityId: fixture.entityId,
            expectedVersion: 2,
            changes: {
              description: "Subsequent description",
            },
          },
        };

        expect(
          await fixture.execute(subsequentRequest),
        ).toStrictEqual({
          entityId: fixture.entityId,
          version: 3,
          changed: true,
        });

        const before = await fixture.readDocuments();

        expect(await fixture.execute()).toStrictEqual(
          originalResult,
        );

        expect(fixture.handler)
          .toHaveBeenCalledTimes(2);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(before);

        expect(before.subcategory?.version).toBe(3);

        expect(before.subcategory?.description).toBe(
          "Subsequent description",
        );

        expect(before.receipt).toStrictEqual(
          originalReceipt,
        );

        await fixture.expectCounts(1, 2, 1, 2);
      });

      it.each([
        "subcategoryReference",
        "parentReference",
        "domainReference",
      ] as const)(
        "replays after archival of %s",
        async (reference) => {
          const fixture = await createFixture();

          const result = await fixture.execute();

          const snapshot =
            await fixture[reference].get();

          const version = snapshot.data()!.version;

          await fixture[reference].update({
            archivedAt: UPDATED_AT,
            updatedAt: UPDATED_AT,
            version: version + 1,
          });

          await expectPersistedReplay(
            fixture,
            result,
          );
        },
      );

      it.each([
        "subcategoryReference",
        "parentReference",
        "domainReference",
        "reservationReference",
      ] as const)(
        "replays when %s is no longer present",
        async (reference) => {
          const fixture = await createFixture();

          const result = await fixture.execute();

          await fixture[reference].delete();

          await expectPersistedReplay(
            fixture,
            result,
          );
        },
      );

      it("replays the original no-op without incrementing the version", async () => {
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

        await expectPersistedReplay(
          fixture,
          result,
        );

        const documents =
          await fixture.readDocuments();

        expect(documents.subcategory).toStrictEqual(
          fixture.stored.document,
        );

        await fixture.expectCounts(1, 2, 1, 1);
      });

      it("replays a no-op after the target version advances", async () => {
        const fixture = await createFixture({
          changes: {
            description: "Original description",
          },
        });

        const result = await fixture.execute();

        await fixture.subcategoryReference.update({
          version: 5,
          description: "Later description",
          updatedAt: UPDATED_AT,
        });

        await expectPersistedReplay(
          fixture,
          result,
        );

        expect(result).toStrictEqual({
          entityId: fixture.entityId,
          version: 1,
          changed: false,
        });

        const documents =
          await fixture.readDocuments();

        expect(documents.subcategory?.version).toBe(5);

        expect(documents.subcategory?.description).toBe(
          "Later description",
        );
      });

      it("replays a rename without repeating the reservation transfer", async () => {
        const fixture = await createRenameFixture();

        const result = await fixture.execute();

        const destinationBefore =
          (await fixture.destinationReference.get()).data();

        expect(destinationBefore).toBeDefined();

        await expectPersistedReplay(
          fixture,
          result,
        );

        expect(
          (await fixture.destinationReference.get()).data(),
        ).toStrictEqual(destinationBefore);

        expect(
          (await fixture.reservationReference.get()).exists,
        ).toBe(false);

        await fixture.expectCounts(1, 2, 1, 1);
      });

      it("replays a rename after its released name is acquired by a sibling", async () => {
        const fixture = await createRenameFixture();

        const result = await fixture.execute();

        const sibling = await seedSubcategory(
          fixture,
          {
            name: fixture.stored.entity.name,
          },
        );

        expect(sibling.reservationId).toBe(
          fixture.reservationId,
        );

        const destinationBefore =
          (await fixture.destinationReference.get()).data();

        await expectPersistedReplay(
          fixture,
          result,
        );

        expect(
          (await fixture.reservationReference.get()).data(),
        ).toStrictEqual(sibling.reservation);

        expect(
          (await sibling.subcategoryReference.get()).data(),
        ).toStrictEqual(sibling.document);

        expect(
          (await fixture.destinationReference.get()).data(),
        ).toStrictEqual(destinationBefore);

        await fixture.expectCounts(1, 3, 2, 1);
      });

      it("returns identical results across repeated persisted replays", async () => {
        const fixture = await createFixture();

        const result = await fixture.execute();

        const before = await fixture.readDocuments();

        for (let index = 0; index < 5; index++) {
          expect(await fixture.execute()).toStrictEqual(
            result,
          );
        }

        expect(fixture.handler)
          .toHaveBeenCalledTimes(1);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(before);

        await fixture.expectCounts(1, 2, 1, 1);
      });
    });

    /* =====================================================
       Persisted operation identifier conflicts
    ===================================================== */

    describe("Persisted operation identifier conflicts", () => {
      it.each([
        { description: "Conflicting description" },
        { description: null },
        { name: "Conflicting name" },
        { color: "#abcdef" },
        { color: null },
        { icon: "book-open" },
        { icon: null },
      ])(
        "rejects reuse with different changes %j",
        async (changes) => {
          const fixture = await createFixture();

          await fixture.execute();

          const before =
            await fixture.readDocuments();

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

          expect(fixture.handler)
            .toHaveBeenCalledTimes(1);

          expect(
            await fixture.readDocuments(),
          ).toStrictEqual(before);

          await fixture.expectCounts(1, 2, 1, 1);
        },
      );

      it("rejects operation identifier reuse with a different expected version", async () => {
        const fixture = await createFixture();

        await fixture.execute();

        const before =
          await fixture.readDocuments();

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

        expect(fixture.handler)
          .toHaveBeenCalledTimes(1);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(before);

        await fixture.expectCounts(1, 2, 1, 1);
      });

      it("rejects operation identifier reuse for a different existing subcategory", async () => {
        const fixture = await createFixture();

        const sibling = await seedSubcategory(
          fixture,
          {
            name: "Backend development",
          },
        );

        await fixture.execute();

        const before =
          await fixture.readDocuments();

        await expect(
          fixture.execute({
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              entityId: sibling.entityId,
            },
          }),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(fixture.handler)
          .toHaveBeenCalledTimes(1);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(before);

        expect(
          (await sibling.subcategoryReference.get()).data(),
        ).toStrictEqual(sibling.document);

        expect(
          (await sibling.reservationReference.get()).data(),
        ).toStrictEqual(sibling.reservation);

        await fixture.expectCounts(1, 3, 2, 1);
      });

      it("rejects a conflicting request after the original target is removed", async () => {
        const fixture = await createFixture();

        await fixture.execute();

        await fixture.subcategoryReference.delete();

        const before =
          await fixture.readDocuments();

        await expect(
          fixture.execute({
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              changes: {
                description: "Conflicting description",
              },
            },
          }),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(fixture.handler)
          .toHaveBeenCalledTimes(1);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(before);

        await fixture.expectCounts(1, 1, 1, 1);
      });

      it("preserves the original receipt and permits replay following a conflict", async () => {
        const fixture = await createFixture();

        const result = await fixture.execute();

        const before =
          await fixture.readDocuments();

        await expect(
          fixture.execute({
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              changes: {
                name: "Conflicting rename",
              },
            },
          }),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(before);

        await expectPersistedReplay(
          fixture,
          result,
        );

        expect(fixture.handler)
          .toHaveBeenCalledTimes(1);

        await fixture.expectCounts(1, 2, 1, 1);
      });

      it("rejects conflicting reuse of a completed no-op operation", async () => {
        const fixture = await createFixture({
          changes: {
            description: "Original description",
          },
        });

        const result = await fixture.execute();

        expect(result.changed).toBe(false);

        const before =
          await fixture.readDocuments();

        await expect(
          fixture.execute({
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              changes: {
                description: "Conflicting description",
              },
            },
          }),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(fixture.handler)
          .toHaveBeenCalledTimes(1);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(before);

        await expectPersistedReplay(
          fixture,
          result,
        );
      });
    });

    /* =====================================================
       Persisted receipt corruption
    ===================================================== */

    describe("Persisted receipt corruption", () => {
      it.each([
        {},
        { invalid: true },
        { requestFingerprint: "invalid" },
      ])(
        "rejects a malformed persisted receipt %j",
        async (receipt) => {
          const fixture = await createFixture();

          await fixture.execute();

          await fixture.receiptReference.set(receipt);

          const before =
            await fixture.readDocuments();

          await expect(
            fixture.execute(),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(fixture.handler)
            .toHaveBeenCalledTimes(1);

          expect(
            await fixture.readDocuments(),
          ).toStrictEqual(before);

          await fixture.expectCounts(1, 2, 1, 1);
        },
      );

      it("rejects corruption of an existing request fingerprint", async () => {
        const fixture = await createFixture();

        await fixture.execute();

        await fixture.receiptReference.update({
          requestFingerprint: "invalid",
        });

        const before =
          await fixture.readDocuments();

        await expect(
          fixture.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(fixture.handler)
          .toHaveBeenCalledTimes(1);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(before);

        await fixture.expectCounts(1, 2, 1, 1);
      });

      it("does not repeat a rename when its persisted receipt is corrupted", async () => {
        const fixture = await createRenameFixture();

        await fixture.execute();

        await fixture.receiptReference.set({
          invalid: true,
        });

        const before =
          await fixture.readDocuments();

        const destinationBefore =
          (await fixture.destinationReference.get()).data();

        await expect(
          fixture.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(fixture.handler)
          .toHaveBeenCalledTimes(1);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(before);

        expect(
          (await fixture.destinationReference.get()).data(),
        ).toStrictEqual(destinationBefore);

        expect(
          (await fixture.reservationReference.get()).exists,
        ).toBe(false);

        await fixture.expectCounts(1, 2, 1, 1);
      });

      it("permits replay after the original valid receipt is restored", async () => {
        const fixture = await createFixture();

        const result = await fixture.execute();

        const originalReceipt =
          (await fixture.receiptReference.get()).data()!;

        await fixture.receiptReference.set({});

        await expect(
          fixture.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        await fixture.receiptReference.set(
          originalReceipt,
        );

        await expectPersistedReplay(
          fixture,
          result,
        );

        expect(fixture.handler)
          .toHaveBeenCalledTimes(1);

        await fixture.expectCounts(1, 2, 1, 1);
      });
    });

    /* =====================================================
       Concurrent transaction assertions
    ===================================================== */

    function expectOneConcurrentSuccess(
      results: PromiseSettledResult<unknown>[],
      rejectionCode: string,
    ) {
      const fulfilled = results.filter(
        (result) => result.status === "fulfilled",
      );

      const rejected = results.filter(
        (result) => result.status === "rejected",
      );

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      expect(rejected[0].reason).toMatchObject({
        code: rejectionCode,
      });
    }

    /* =====================================================
       Concurrent subcategory transactions
    ===================================================== */

    describe("Concurrent subcategory transactions", () => {
      it("allows only one competing update against the same entity version", async () => {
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

        expectOneConcurrentSuccess(
          results,
          "VERSION_CONFLICT",
        );

        const documents = await fixture.readDocuments();

        expect(documents.subcategory?.version).toBe(2);

        const winningDescription =
          results[0].status === "fulfilled"
            ? "Updated description"
            : "Competing description";

        expect(documents.subcategory).toStrictEqual({
          ...fixture.stored.document,
          description: winningDescription,
          version: 2,
          updatedAt: UPDATED_AT,
        });

        expect(documents.reservation).toStrictEqual(
          fixture.reservation,
        );

        expect(documents.parent).toStrictEqual(
          fixture.parent.document,
        );

        expect(documents.domain).toStrictEqual(
          fixture.domain.document,
        );

        await fixture.expectCounts(1, 2, 1, 1);
      }, 30_000);

      it("commits concurrent identical updates only once", async () => {
        const fixture = await createFixture();

        const results = await Promise.all([
          fixture.execute(),
          fixture.execute(),
        ]);

        const expected = {
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        };

        expect(results).toStrictEqual([
          expected,
          expected,
        ]);

        const documents = await fixture.readDocuments();

        expect(documents.subcategory).toStrictEqual({
          ...fixture.stored.document,
          description: "Updated description",
          version: 2,
          updatedAt: UPDATED_AT,
        });

        expect(documents.receipt).toBeDefined();

        await fixture.expectCounts(1, 2, 1, 1);
      }, 30_000);

      it("commits concurrent identical no-op requests only once", async () => {
        const fixture = await createFixture({
          changes: {
            description: "Original description",
          },
        });

        const results = await Promise.all([
          fixture.execute(),
          fixture.execute(),
        ]);

        const expected = {
          entityId: fixture.entityId,
          version: 1,
          changed: false,
        };

        expect(results).toStrictEqual([
          expected,
          expected,
        ]);

        const documents = await fixture.readDocuments();

        expect(documents.subcategory).toStrictEqual(
          fixture.stored.document,
        );

        expect(documents.reservation).toStrictEqual(
          fixture.reservation,
        );

        await fixture.expectCounts(1, 2, 1, 1);
      }, 30_000);

      it("rejects concurrent conflicting requests sharing an operation identifier", async () => {
        const fixture = await createFixture();

        const conflictingRequest = {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            changes: {
              description: "Conflicting description",
            },
          },
        };

        const results = await Promise.allSettled([
          fixture.execute(),
          fixture.execute(conflictingRequest),
        ]);

        expectOneConcurrentSuccess(
          results,
          "OPERATION_ID_CONFLICT",
        );

        const winningRequest =
          results[0].status === "fulfilled"
            ? fixture.request
            : conflictingRequest;

        const winningResult =
          results[0].status === "fulfilled"
            ? results[0].value
            : results[1].status === "fulfilled"
              ? results[1].value
              : undefined;

        const before = await fixture.readDocuments();

        expect(before.subcategory?.version).toBe(2);

        expect(before.subcategory?.description).toBe(
          results[0].status === "fulfilled"
            ? "Updated description"
            : "Conflicting description",
        );

        expect(
          await fixture.execute(winningRequest),
        ).toStrictEqual(winningResult);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(before);

        await fixture.expectCounts(1, 2, 1, 1);
      }, 30_000);

      it("commits concurrent identical renames with one reservation transfer", async () => {
        const fixture = await createRenameFixture();

        const results = await Promise.all([
          fixture.execute(),
          fixture.execute(),
        ]);

        const expected = {
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        };

        expect(results).toStrictEqual([
          expected,
          expected,
        ]);

        const documents = await fixture.readDocuments();

        expect(documents.subcategory).toStrictEqual({
          ...fixture.stored.document,
          name: RENAME_TARGET,
          normalizedName:
            fixture.destinationIdentity.normalizedName,
          version: 2,
          updatedAt: UPDATED_AT,
        });

        expect(documents.reservation).toBeUndefined();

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

        await fixture.expectCounts(1, 2, 1, 1);
      }, 30_000);

      it("allows only one sibling to acquire a contested category-scoped name", async () => {
        const fixture = await createRenameFixture();

        const sibling = await seedSubcategory(
          fixture,
          {
            name: "Backend development",
          },
        );

        const siblingRequest = {
          operationId: `operation-${randomUUID()}`,
          operationType: OPERATION,
          payload: {
            entityId: sibling.entityId,
            expectedVersion: 1,
            changes: {
              name: RENAME_TARGET,
            },
          },
        };

        const results = await Promise.allSettled([
          fixture.execute(),
          fixture.execute(siblingRequest),
        ]);

        expectOneConcurrentSuccess(
          results,
          "VALIDATION_FAILED",
        );

        const firstWon =
          results[0].status === "fulfilled";

        const winnerId = firstWon
          ? fixture.entityId
          : sibling.entityId;

        const winnerReference = firstWon
          ? fixture.subcategoryReference
          : sibling.subcategoryReference;

        const loserReference = firstWon
          ? sibling.subcategoryReference
          : fixture.subcategoryReference;

        const winnerSource = firstWon
          ? fixture.reservationReference
          : sibling.reservationReference;

        const loserSource = firstWon
          ? sibling.reservationReference
          : fixture.reservationReference;

        const loserDocument = firstWon
          ? sibling.document
          : fixture.stored.document;

        const loserReservation = firstWon
          ? sibling.reservation
          : fixture.reservation;

        expect(
          (await winnerReference.get()).data(),
        ).toMatchObject({
          id: winnerId,
          name: RENAME_TARGET,
          version: 2,
          updatedAt: UPDATED_AT,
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
        ).toStrictEqual({
          id: fixture.destinationId,
          userId: fixture.userId,
          entityId: winnerId,
          scope: fixture.destinationIdentity.scope,
          normalizedName:
            fixture.destinationIdentity.normalizedName,
          createdAt: UPDATED_AT,
        });

        await fixture.expectCounts(1, 3, 2, 1);
      }, 30_000);

      it("allows independent concurrent updates within the same category", async () => {
        const fixture = await createFixture();

        const sibling = await seedSubcategory(
          fixture,
          {
            name: "Backend development",
          },
        );

        const siblingRequest = {
          operationId: `operation-${randomUUID()}`,
          operationType: OPERATION,
          payload: {
            entityId: sibling.entityId,
            expectedVersion: 1,
            changes: {
              description: "Sibling description",
            },
          },
        };

        const results = await Promise.all([
          fixture.execute(),
          fixture.execute(siblingRequest),
        ]);

        expect(results).toStrictEqual([
          {
            entityId: fixture.entityId,
            version: 2,
            changed: true,
          },
          {
            entityId: sibling.entityId,
            version: 2,
            changed: true,
          },
        ]);

        expect(
          (await fixture.subcategoryReference.get()).data(),
        ).toStrictEqual({
          ...fixture.stored.document,
          description: "Updated description",
          version: 2,
          updatedAt: UPDATED_AT,
        });

        expect(
          (await sibling.subcategoryReference.get()).data(),
        ).toStrictEqual({
          ...sibling.document,
          description: "Sibling description",
          version: 2,
          updatedAt: UPDATED_AT,
        });

        expect(
          (await fixture.parentReference.get()).data(),
        ).toStrictEqual(fixture.parent.document);

        expect(
          (await fixture.domainReference.get()).data(),
        ).toStrictEqual(fixture.domain.document);

        await fixture.expectCounts(1, 3, 2, 2);
      }, 30_000);

      it("allows concurrent acquisition of identical names in different categories", async () => {
        const fixture = await createRenameFixture();

        const additional =
          await seedAdditionalCategory(fixture);

        const sibling = await seedSubcategory(
          fixture,
          {
            categoryId: additional.categoryId,
            name: "Backend development",
          },
        );

        const siblingRequest = {
          operationId: `operation-${randomUUID()}`,
          operationType: OPERATION,
          payload: {
            entityId: sibling.entityId,
            expectedVersion: 1,
            changes: {
              name: RENAME_TARGET,
            },
          },
        };

        const candidate =
          createGrowthSubcategoryCandidate(
            {
              userId: fixture.userId,
              generatedEntityId: sibling.entityId,
              timestamp: CREATED_AT,
            },
            {
              categoryId: additional.categoryId,
              name: RENAME_TARGET,
              order: 5,
            },
          );

        const identity =
          deriveGrowthEntityReservationIdentity({
            kind: "subcategory",
            entity: candidate.entity,
          });

        const destinationId =
          deriveGrowthOrganizationNameReservationId(
            identity,
          );

        expect(destinationId).not.toBe(
          fixture.destinationId,
        );

        const results = await Promise.all([
          fixture.execute(),
          fixture.execute(siblingRequest),
        ]);

        expect(results).toStrictEqual([
          {
            entityId: fixture.entityId,
            version: 2,
            changed: true,
          },
          {
            entityId: sibling.entityId,
            version: 2,
            changed: true,
          },
        ]);

        expect(
          (await fixture.destinationReference.get()).data(),
        ).toMatchObject({
          entityId: fixture.entityId,
          scope: fixture.destinationIdentity.scope,
        });

        expect(
          (await fixture.reservations.doc(destinationId).get()).data(),
        ).toMatchObject({
          entityId: sibling.entityId,
          scope: identity.scope,
        });

        expect(
          (await fixture.reservationReference.get()).exists,
        ).toBe(false);

        expect(
          (await sibling.reservationReference.get()).exists,
        ).toBe(false);

        await fixture.expectCounts(1, 4, 2, 2);
      }, 30_000);
    });

    /* =====================================================
       Atomic transaction rollback
    ===================================================== */

    describe("Atomic transaction rollback", () => {
      it("rolls back a staged entity update when the handler subsequently fails", async () => {
        const fixture = await createFixture();

        const before = await fixture.readDocuments();

        const failure = new Error(
          "Injected failure after staging entity update.",
        );

        fixture.handler.mockImplementationOnce(
          async (context) => {
            await handleGrowthUpdateSubcategory(context);
            throw failure;
          },
        );

        await expect(
          fixture.execute(),
        ).rejects.toThrow(failure.message);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(before);

        await fixture.expectCounts(1, 2, 1, 0);

        expect(await fixture.execute()).toStrictEqual({
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        });

        await fixture.expectCounts(1, 2, 1, 1);
      });

      it("rolls back a staged rename and complete reservation transfer", async () => {
        const fixture = await createRenameFixture();

        const before = await fixture.readDocuments();

        const failure = new Error(
          "Injected failure after staging reservation transfer.",
        );

        fixture.handler.mockImplementationOnce(
          async (context) => {
            await handleGrowthUpdateSubcategory(context);
            throw failure;
          },
        );

        await expect(
          fixture.execute(),
        ).rejects.toThrow(failure.message);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(before);

        expect(
          (await fixture.destinationReference.get()).exists,
        ).toBe(false);

        expect(
          (await fixture.reservationReference.get()).data(),
        ).toStrictEqual(fixture.reservation);

        await fixture.expectCounts(1, 2, 1, 0);

        expect(await fixture.execute()).toStrictEqual({
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        });

        expect(
          (await fixture.destinationReference.get()).exists,
        ).toBe(true);

        expect(
          (await fixture.reservationReference.get()).exists,
        ).toBe(false);

        await fixture.expectCounts(1, 2, 1, 1);
      });

      it("does not persist a receipt when a no-op handler subsequently fails", async () => {
        const fixture = await createFixture({
          changes: {
            description: "Original description",
          },
        });

        const before = await fixture.readDocuments();

        const failure = new Error(
          "Injected failure after no-op preparation.",
        );

        fixture.handler.mockImplementationOnce(
          async (context) => {
            await handleGrowthUpdateSubcategory(context);
            throw failure;
          },
        );

        await expect(
          fixture.execute(),
        ).rejects.toThrow(failure.message);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(before);

        await fixture.expectCounts(1, 2, 1, 0);

        expect(await fixture.execute()).toStrictEqual({
          entityId: fixture.entityId,
          version: 1,
          changed: false,
        });

        await fixture.expectCounts(1, 2, 1, 1);
      });
    });

    /* =====================================================
       Cross-user isolation
    ===================================================== */

    describe("Cross-user isolation", () => {
      it("cannot update another user's subcategory", async () => {
        const first = await createFixture();
        const second = await createFixture();

        const firstBefore = await first.readDocuments();
        const secondBefore = await second.readDocuments();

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
        ).toStrictEqual(firstBefore);

        expect(
          await second.readDocuments(),
        ).toStrictEqual(secondBefore);

        await first.expectCounts(1, 2, 1, 0);
        await second.expectCounts(1, 2, 1, 0);
      });

      it("cannot resolve a parent category belonging to another user", async () => {
        const first = await createFixture();
        const second = await createFixture();

        await first.subcategoryReference.update({
          categoryId: second.categoryId,
        });

        const firstBefore = await first.readDocuments();
        const secondBefore = await second.readDocuments();

        await expect(
          first.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(
          await first.readDocuments(),
        ).toStrictEqual(firstBefore);

        expect(
          await second.readDocuments(),
        ).toStrictEqual(secondBefore);

        await first.expectCounts(1, 2, 1, 0);
        await second.expectCounts(1, 2, 1, 0);
      });

      it("cannot resolve a grandparent domain belonging to another user", async () => {
        const first = await createFixture();
        const second = await createFixture();

        await first.parentReference.update({
          domainId: second.domainId,
        });

        const firstBefore = await first.readDocuments();
        const secondBefore = await second.readDocuments();

        await expect(
          first.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(
          await first.readDocuments(),
        ).toStrictEqual(firstBefore);

        expect(
          await second.readDocuments(),
        ).toStrictEqual(secondBefore);

        await first.expectCounts(1, 2, 1, 0);
        await second.expectCounts(1, 2, 1, 0);
      });

      it("rejects a target document containing another user's ownership identifier", async () => {
        const first = await createFixture();
        const second = await createFixture();

        await first.subcategoryReference.update({
          userId: second.userId,
        });

        const firstBefore = await first.readDocuments();
        const secondBefore = await second.readDocuments();

        await expect(
          first.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(
          await first.readDocuments(),
        ).toStrictEqual(firstBefore);

        expect(
          await second.readDocuments(),
        ).toStrictEqual(secondBefore);

        await first.expectCounts(1, 2, 1, 0);
        await second.expectCounts(1, 2, 1, 0);
      });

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

        const firstReceipt =
          (await first.receiptReference.get()).data();

        const secondReceipt =
          (
            await second.receipts.doc(
              first.operationId,
            ).get()
          ).data();

        expect(firstReceipt).toBeDefined();
        expect(secondReceipt).toBeDefined();

        expect(firstReceipt).not.toStrictEqual(
          secondReceipt,
        );

        expect(
          await first.execute(),
        ).toStrictEqual(results[0]);

        expect(
          await second.execute(secondRequest),
        ).toStrictEqual(results[1]);

        await first.expectCounts(1, 2, 1, 1);
        await second.expectCounts(1, 2, 1, 1);
      });

      it("isolates concurrent name reservation transfers across users", async () => {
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

        expect(
          (await first.destinationReference.get()).data(),
        ).toMatchObject({
          userId: first.userId,
          entityId: first.entityId,
          scope: first.destinationIdentity.scope,
        });

        expect(
          (await second.destinationReference.get()).data(),
        ).toMatchObject({
          userId: second.userId,
          entityId: second.entityId,
          scope: second.destinationIdentity.scope,
        });

        expect(
          (await first.reservationReference.get()).exists,
        ).toBe(false);

        expect(
          (await second.reservationReference.get()).exists,
        ).toBe(false);

        await first.expectCounts(1, 2, 1, 1);
        await second.expectCounts(1, 2, 1, 1);
      });
    });
  },
);
