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
  handleGrowthMoveCategory,
} from "./moveCategory";

import {
  handleGrowthCreateCategory,
} from "./createCategory";

import {
  handleGrowthCreateSubcategory,
} from "./createSubcategory";

import {
  createGrowthSubcategoryCandidate,
} from "../entityConstruction";

import {
  resolveGrowthSubcategoryHierarchy,
} from "../hierarchyResolution";

import {
  evaluateGrowthHierarchyAvailability,
} from "../hierarchyAvailability";

import {
  growthInternalReferenceSchema,
  growthHistoricalAssociationSchema,
} from "@/lib/validation/growth/associations";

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
  "organization.moveCategory" as const;

const USER_PREFIX =
  "growth-category-movement-test-";

const describeEmulator =
  ENABLED ? describe : describe.skip;

/* =========================================================
   Firestore integration harness
========================================================= */

describeEmulator(
  "Category movement Firestore integration",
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
        `growth-category-movement-${randomUUID()}`,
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
       Category movement fixture
    ===================================================== */

    async function createFixture(
      options: {
        sameParent?: boolean;
        domainId?: string;
        destinationDomainId?: string;
        entityId?: string;
        operationId?: string;
      } = {},
    ) {
      assertSafeEnvironment();

      const userId =
        `${USER_PREFIX}${randomUUID()}`;

      testUsers.add(userId);

      const domainId =
        options.domainId ??
        `domain-${randomUUID()}`;

      const destinationDomainId =
        options.destinationDomainId ??
        `domain-${randomUUID()}`;

      const entityId =
        options.entityId ??
        `category-${randomUUID()}`;

      const operationId =
        options.operationId ??
        `operation-${randomUUID()}`;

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

      const destinationParent =
        createGrowthDomainCandidate(
          {
            userId,
            generatedEntityId: destinationDomainId,
            timestamp: CREATED_AT,
          },
          {
            name: "Personal development",
            order: 1,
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

      const destinationIdentity =
        deriveGrowthEntityReservationIdentity({
          kind: "category",
          entity: {
            ...stored.entity,
            domainId: destinationDomainId,
          },
        });

      const reservationId =
        deriveGrowthOrganizationNameReservationId(
          identity,
        );

      const destinationReservationId =
        deriveGrowthOrganizationNameReservationId(
          destinationIdentity,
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

      const destinationParentReference =
        domains.doc(destinationDomainId);

      const categoryReference =
        categories.doc(entityId);

      const reservationReference =
        reservations.doc(reservationId);

      const destinationReservationReference =
        reservations.doc(destinationReservationId);

      const receiptReference =
        receipts.doc(operationId);

      const batch = database.batch();

      batch.create(
        parentReference,
        parent.document,
      );

      batch.create(
        destinationParentReference,
        destinationParent.document,
      );

      batch.create(
        categoryReference,
        stored.document,
      );

      batch.create(
        reservationReference,
        reservation,
      );

      await batch.commit();

      const request = {
        operationId,
        operationType: OPERATION,
        payload: {
          entityId,
          expectedVersion: 1,
          domainId: options.sameParent
            ? domainId
            : destinationDomainId,
        },
      };

      const handler = vi.fn(
        handleGrowthMoveCategory,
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
          sourceParent,
          targetParent,
          category,
          sourceReservation,
          targetReservation,
          receipt,
        ] = await database.getAll(
          parentReference,
          destinationParentReference,
          categoryReference,
          reservationReference,
          destinationReservationReference,
          receiptReference,
        );

        return {
          parent: sourceParent.data(),
          destinationParent: targetParent.data(),
          category: category.data(),
          reservation: sourceReservation.data(),
          destinationReservation:
            targetReservation.data(),
          receipt: receipt.data(),
        };
      }

      async function expectCounts(
        expectedDomains: number,
        expectedCategories: number,
        expectedReservations: number,
        expectedReceipts: number,
      ) {
        assertSafeEnvironment();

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
        destinationDomainId,
        entityId,
        operationId,
        parent,
        destinationParent,
        stored,
        identity,
        destinationIdentity,
        reservationId,
        destinationReservationId,
        reservation,
        domains,
        categories,
        reservations,
        receipts,
        parentReference,
        destinationParentReference,
        categoryReference,
        reservationReference,
        destinationReservationReference,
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
       Baseline movement persistence
    ===================================================== */

    it("establishes an isolated canonical movement fixture", async () => {
      const fixture = await createFixture();

      const documents =
        await fixture.readDocuments();

      expect(documents).toStrictEqual({
        parent: fixture.parent.document,
        destinationParent:
          fixture.destinationParent.document,
        category: fixture.stored.document,
        reservation: fixture.reservation,
        destinationReservation: undefined,
        receipt: undefined,
      });

      expect(fixture.reservationId)
        .not.toBe(fixture.destinationReservationId);

      expect(fixture.identity.normalizedName)
        .toBe(fixture.destinationIdentity.normalizedName);

      expect(fixture.identity.scope)
        .not.toStrictEqual(
          fixture.destinationIdentity.scope,
        );

      await fixture.expectCounts(2, 1, 1, 0);
    }, 30000);

    it("persists a canonical category movement", async () => {
      const fixture = await createFixture();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      const documents =
        await fixture.readDocuments();

      expect(documents.category).toStrictEqual({
        ...fixture.stored.document,
        domainId: fixture.destinationDomainId,
        version: 2,
        updatedAt: UPDATED_AT,
      });

      expect(documents.parent).toStrictEqual(
        fixture.parent.document,
      );

      expect(documents.destinationParent)
        .toStrictEqual(
          fixture.destinationParent.document,
        );

      expect(documents.reservation)
        .toBeUndefined();

      expect(documents.destinationReservation)
        .toStrictEqual({
          id: fixture.destinationReservationId,
          userId: fixture.userId,
          entityId: fixture.entityId,
          scope: fixture.destinationIdentity.scope,
          normalizedName:
            fixture.destinationIdentity.normalizedName,
          createdAt: UPDATED_AT,
        });

      expect(documents.receipt).toBeDefined();

      expect(fixture.dependencies.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(fixture.dependencies.generateEntityId)
        .not.toHaveBeenCalled();

      await fixture.expectCounts(2, 1, 1, 1);
    }, 30000);

    it("persists a same-parent receipt without changing the category or reservations", async () => {
      const fixture = await createFixture({
        sameParent: true,
      });

      const before =
        await fixture.readDocuments();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 1,
        changed: false,
      });

      const after =
        await fixture.readDocuments();

      expect(after).toStrictEqual({
        ...before,
        receipt: after.receipt,
      });

      expect(after.receipt).toBeDefined();

      expect(after.destinationReservation)
        .toBeUndefined();

      expect(fixture.dependencies.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(fixture.dependencies.generateEntityId)
        .not.toHaveBeenCalled();

      await fixture.expectCounts(2, 1, 1, 1);
    }, 30000);


    /* =====================================================
       Category movement hierarchy validation
    ===================================================== */

    type CategoryMovementFixture =
      Awaited<ReturnType<typeof createFixture>>;

    async function expectRejectedWithoutWrites(
      fixture: CategoryMovementFixture,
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

      expect(fixture.dependencies.generateEntityId)
        .not.toHaveBeenCalled();
    }

    describe.each([false, true])(
      "Hierarchy validation with sameParent=%s",
      (sameParent) => {
        it("rejects a missing category", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          await fixture.categoryReference.delete();

          await expectRejectedWithoutWrites(
            fixture,
            "NOT_FOUND",
          );

          await fixture.expectCounts(2, 0, 1, 0);
        }, 30000);

        it("rejects an archived category", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          await fixture.categoryReference.update({
            archivedAt: CREATED_AT,
          });

          await expectRejectedWithoutWrites(
            fixture,
            "INVALID_TRANSITION",
          );

          await fixture.expectCounts(2, 1, 1, 0);
        }, 30000);

        it.each([2, 3, 10, 100])(
          "rejects incorrect expected version %i",
          async (expectedVersion) => {
            const fixture = await createFixture({
              sameParent,
            });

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

            await fixture.expectCounts(2, 1, 1, 0);
          },
          30000,
        );

        it("rejects a missing persisted source domain", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          await fixture.parentReference.delete();

          await expectRejectedWithoutWrites(
            fixture,
            "INTEGRITY_ERROR",
          );

          await fixture.expectCounts(1, 1, 1, 0);
        }, 30000);

        it("rejects an archived source domain", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          await fixture.parentReference.update({
            archivedAt: CREATED_AT,
          });

          await expectRejectedWithoutWrites(
            fixture,
            "REFERENCE_ARCHIVED",
          );

          await fixture.expectCounts(2, 1, 1, 0);
        }, 30000);
      },
    );

    describe("Destination hierarchy validation", () => {
      it("rejects a missing destination domain", async () => {
        const fixture = await createFixture();

        await fixture.destinationParentReference.delete();

        await expectRejectedWithoutWrites(
          fixture,
          "REFERENCE_NOT_FOUND",
        );

        await fixture.expectCounts(1, 1, 1, 0);
      }, 30000);

      it("rejects an archived destination domain", async () => {
        const fixture = await createFixture();

        await fixture.destinationParentReference.update({
          archivedAt: CREATED_AT,
        });

        await expectRejectedWithoutWrites(
          fixture,
          "REFERENCE_ARCHIVED",
        );

        await fixture.expectCounts(2, 1, 1, 0);
      }, 30000);

      it("does not require an unrelated destination for a same-parent operation", async () => {
        const fixture = await createFixture({
          sameParent: true,
        });

        await fixture.destinationParentReference.delete();

        const before = await fixture.readDocuments();

        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual({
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

        await fixture.expectCounts(1, 1, 1, 1);
      }, 30000);

      it("ignores an unrelated archived destination for a same-parent operation", async () => {
        const fixture = await createFixture({
          sameParent: true,
        });

        await fixture.destinationParentReference.update({
          archivedAt: CREATED_AT,
        });

        const before = await fixture.readDocuments();

        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual({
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

        await fixture.expectCounts(2, 1, 1, 1);
      }, 30000);
    });

    describe.each([false, true])(
      "Independent parent versions with sameParent=%s",
      (sameParent) => {
        it.each([
          [2, 3],
          [10, 20],
          [100, 200],
        ])(
          "supports source version %i and destination version %i",
          async (sourceVersion, destinationVersion) => {
            const fixture = await createFixture({
              sameParent,
            });

            await fixture.parentReference.update({
              version: sourceVersion,
              updatedAt: UPDATED_AT,
            });

            await fixture.destinationParentReference.update({
              version: destinationVersion,
              updatedAt: UPDATED_AT,
            });

            const before = await fixture.readDocuments();

            await expect(
              fixture.execute(),
            ).resolves.toStrictEqual({
              entityId: fixture.entityId,
              version: sameParent ? 1 : 2,
              changed: !sameParent,
            });

            const after = await fixture.readDocuments();

            expect(after.parent)
              .toStrictEqual(before.parent);

            expect(after.destinationParent)
              .toStrictEqual(before.destinationParent);

            expect(after.category).toStrictEqual(
              sameParent
                ? before.category
                : {
                    ...fixture.stored.document,
                    domainId: fixture.destinationDomainId,
                    version: 2,
                    updatedAt: UPDATED_AT,
                  },
            );

            expect(after.receipt).toBeDefined();

            await fixture.expectCounts(2, 1, 1, 1);
          },
          30000,
        );
      },
    );


    /* =====================================================
       Category movement reservation integrity
    ===================================================== */

    async function seedDestinationHolder(
      fixture: CategoryMovementFixture,
      options: {
        archived?: boolean;
      } = {},
    ) {
      assertSafeEnvironment();

      const holderId = `category-${randomUUID()}`;

      const holder = createGrowthCategoryCandidate(
        {
          userId: fixture.userId,
          generatedEntityId: holderId,
          timestamp: CREATED_AT,
        },
        {
          domainId: fixture.destinationDomainId,
          name: fixture.stored.entity.name,
          order: 0,
        },
      );

      const holderReference =
        fixture.categories.doc(holderId);

      const holderDocument = {
        ...holder.document,
        ...(options.archived
          ? { archivedAt: CREATED_AT }
          : {}),
      };

      const reservation = {
        id: fixture.destinationReservationId,
        userId: fixture.userId,
        entityId: holderId,
        scope: fixture.destinationIdentity.scope,
        normalizedName:
          fixture.destinationIdentity.normalizedName,
        createdAt: CREATED_AT,
      };

      const batch = database.batch();

      batch.create(
        holderReference,
        holderDocument,
      );

      batch.create(
        fixture.destinationReservationReference,
        reservation,
      );

      await batch.commit();

      return {
        holderId,
        holderReference,
        holderDocument,
        reservation,
      };
    }

    describe.each([false, true])(
      "Source reservation integrity with sameParent=%s",
      (sameParent) => {
        it("rejects a missing source reservation", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          await fixture.reservationReference.delete();

          await expectRejectedWithoutWrites(
            fixture,
            "INTEGRITY_ERROR",
          );

          await fixture.expectCounts(2, 1, 0, 0);
        }, 30000);

        it("rejects a source reservation owned by another entity", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          await fixture.reservationReference.update({
            entityId: `category-${randomUUID()}`,
          });

          await expectRejectedWithoutWrites(
            fixture,
            "INTEGRITY_ERROR",
          );

          await fixture.expectCounts(2, 1, 1, 0);
        }, 30000);

        it("rejects a source reservation belonging to another user", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          await fixture.reservationReference.update({
            userId: `other-user-${randomUUID()}`,
          });

          await expectRejectedWithoutWrites(
            fixture,
            "INTEGRITY_ERROR",
          );

          await fixture.expectCounts(2, 1, 1, 0);
        }, 30000);

        it("rejects a source reservation with an incorrect normalized name", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          await fixture.reservationReference.update({
            normalizedName: "incorrect name",
          });

          await expectRejectedWithoutWrites(
            fixture,
            "INTEGRITY_ERROR",
          );

          await fixture.expectCounts(2, 1, 1, 0);
        }, 30000);

        it("rejects a source reservation with an incorrect identifier", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          await fixture.reservationReference.update({
            id: fixture.destinationReservationId,
          });

          await expectRejectedWithoutWrites(
            fixture,
            "INTEGRITY_ERROR",
          );

          await fixture.expectCounts(2, 1, 1, 0);
        }, 30000);
      },
    );

    describe("Destination reservation integrity", () => {
      it.each([false, true])(
        "rejects a name held by a destination category with archived=%s",
        async (archived) => {
          const fixture = await createFixture();

          const holder = await seedDestinationHolder(
            fixture,
            { archived },
          );

          await expectRejectedWithoutWrites(
            fixture,
            "VALIDATION_FAILED",
          );

          expect(
            (await holder.holderReference.get()).data(),
          ).toStrictEqual(holder.holderDocument);

          await fixture.expectCounts(2, 2, 2, 0);
        },
        30000,
      );

      it("rejects an orphaned destination reservation", async () => {
        const fixture = await createFixture();

        const holder =
          await seedDestinationHolder(fixture);

        await holder.holderReference.delete();

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );

        await fixture.expectCounts(2, 1, 2, 0);
      }, 30000);

      it("rejects a destination reservation incorrectly owned by the moving category", async () => {
        const fixture = await createFixture();

        await fixture.destinationReservationReference.create({
          id: fixture.destinationReservationId,
          userId: fixture.userId,
          entityId: fixture.entityId,
          scope: fixture.destinationIdentity.scope,
          normalizedName:
            fixture.destinationIdentity.normalizedName,
          createdAt: CREATED_AT,
        });

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );

        await fixture.expectCounts(2, 1, 2, 0);
      }, 30000);

      it("rejects a destination reservation with an incorrect owner", async () => {
        const fixture = await createFixture();

        const holder =
          await seedDestinationHolder(fixture);

        await fixture.destinationReservationReference.update({
          userId: `other-user-${randomUUID()}`,
        });

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );

        expect(
          (await holder.holderReference.get()).data(),
        ).toStrictEqual(holder.holderDocument);

        await fixture.expectCounts(2, 2, 2, 0);
      }, 30000);

      it("rejects a destination reservation with an incorrect normalized name", async () => {
        const fixture = await createFixture();

        const holder =
          await seedDestinationHolder(fixture);

        await fixture.destinationReservationReference.update({
          normalizedName: "incorrect name",
        });

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );

        expect(
          (await holder.holderReference.get()).data(),
        ).toStrictEqual(holder.holderDocument);

        await fixture.expectCounts(2, 2, 2, 0);
      }, 30000);

      it("rejects a destination holder whose name no longer matches its reservation", async () => {
        const fixture = await createFixture();

        const holder =
          await seedDestinationHolder(fixture);

        await holder.holderReference.update({
          name: "Different name",
          normalizedName: "different name",
        });

        const before =
          (await holder.holderReference.get()).data();

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );

        expect(
          (await holder.holderReference.get()).data(),
        ).toStrictEqual(before);

        await fixture.expectCounts(2, 2, 2, 0);
      }, 30000);

      it("does not acquire an available destination when the source reservation is missing", async () => {
        const fixture = await createFixture();

        await fixture.reservationReference.delete();

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );

        expect(
          (await fixture.destinationReservationReference.get())
            .exists,
        ).toBe(false);

        await fixture.expectCounts(2, 1, 0, 0);
      }, 30000);

      it("validates the source reservation before reporting destination contention", async () => {
        const fixture = await createFixture();

        const holder =
          await seedDestinationHolder(fixture);

        await fixture.reservationReference.delete();

        await expectRejectedWithoutWrites(
          fixture,
          "INTEGRITY_ERROR",
        );

        expect(
          (await holder.holderReference.get()).data(),
        ).toStrictEqual(holder.holderDocument);

        await fixture.expectCounts(2, 2, 1, 0);
      }, 30000);
    });

    describe("Same-parent reservation isolation", () => {
      it.each([false, true])(
        "ignores an unrelated destination holder with archived=%s",
        async (archived) => {
          const fixture = await createFixture({
            sameParent: true,
          });

          const holder = await seedDestinationHolder(
            fixture,
            { archived },
          );

          const before =
            await fixture.readDocuments();

          await expect(
            fixture.execute(),
          ).resolves.toStrictEqual({
            entityId: fixture.entityId,
            version: 1,
            changed: false,
          });

          const after =
            await fixture.readDocuments();

          expect(after).toStrictEqual({
            ...before,
            receipt: after.receipt,
          });

          expect(after.receipt).toBeDefined();

          expect(
            (await holder.holderReference.get()).data(),
          ).toStrictEqual(holder.holderDocument);

          await fixture.expectCounts(2, 2, 2, 1);
        },
        30000,
      );

      it("ignores an unrelated orphaned destination reservation", async () => {
        const fixture = await createFixture({
          sameParent: true,
        });

        const holder =
          await seedDestinationHolder(fixture);

        await holder.holderReference.delete();

        const before =
          await fixture.readDocuments();

        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual({
          entityId: fixture.entityId,
          version: 1,
          changed: false,
        });

        const after =
          await fixture.readDocuments();

        expect(after).toStrictEqual({
          ...before,
          receipt: after.receipt,
        });

        expect(after.receipt).toBeDefined();

        await fixture.expectCounts(2, 1, 2, 1);
      }, 30000);
    });


    /* =====================================================
       Category movement reservation lifecycle
    ===================================================== */

    const LIFECYCLE_AT =
      "2026-12-15T13:00:00.000Z";

    async function createCategoryThroughRunner(
      fixture: CategoryMovementFixture,
      domainId: string,
      name = fixture.stored.entity.name,
      timestamp = LIFECYCLE_AT,
    ) {
      assertSafeEnvironment();

      const entityId = `category-${randomUUID()}`;
      const operationId = `operation-${randomUUID()}`;

      const operationType =
        "organization.createCategory" as const;

      const payload = {
        domainId,
        name,
        order: 0,
      };

      const constructed =
        createGrowthCategoryCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: entityId,
            timestamp,
          },
          payload,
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

      const request = {
        operationId,
        operationType,
        payload,
      };

      const result =
        await runGrowthOrganizationTransaction(
          operationType,
          {
            userId: fixture.userId,
            request,
            handler: handleGrowthCreateCategory,
          },
          {
            database,
            createTimestamp: () => timestamp,
            generateEntityId: () => entityId,
          },
        );

      expect(result).toStrictEqual({
        entityId,
        version: 1,
        changed: true,
      });

      const categoryReference =
        fixture.categories.doc(entityId);

      const reservationReference =
        fixture.reservations.doc(reservationId);

      const receiptReference =
        fixture.receipts.doc(operationId);

      const reservation = {
        id: reservationId,
        userId: fixture.userId,
        entityId,
        scope: identity.scope,
        normalizedName: identity.normalizedName,
        createdAt: timestamp,
      };

      expect(
        (await categoryReference.get()).data(),
      ).toStrictEqual(constructed.document);

      expect(
        (await reservationReference.get()).data(),
      ).toStrictEqual(reservation);

      expect(
        (await receiptReference.get()).exists,
      ).toBe(true);

      return {
        entityId,
        operationId,
        constructed,
        reservation,
        reservationId,
        categoryReference,
        reservationReference,
        receiptReference,
      };
    }

    function createMovementRequest(
      fixture: CategoryMovementFixture,
      domainId: string,
      expectedVersion: number,
    ) {
      return {
        operationId: `operation-${randomUUID()}`,
        operationType: OPERATION,
        payload: {
          entityId: fixture.entityId,
          expectedVersion,
          domainId,
        },
      };
    }

    async function expectMovementReservation(
      fixture: CategoryMovementFixture,
      domainId: string,
      version: number,
    ) {
      const inSourceDomain =
        domainId === fixture.domainId;

      const identity = inSourceDomain
        ? fixture.identity
        : fixture.destinationIdentity;

      const reservationId = inSourceDomain
        ? fixture.reservationId
        : fixture.destinationReservationId;

      const documents =
        await fixture.readDocuments();

      expect(documents.category).toStrictEqual({
        ...fixture.stored.document,
        domainId,
        version,
        updatedAt: UPDATED_AT,
      });

      const expectedReservation = {
        id: reservationId,
        userId: fixture.userId,
        entityId: fixture.entityId,
        scope: identity.scope,
        normalizedName: identity.normalizedName,
        createdAt: UPDATED_AT,
      };

      expect(
        inSourceDomain
          ? documents.reservation
          : documents.destinationReservation,
      ).toStrictEqual(expectedReservation);

      expect(
        inSourceDomain
          ? documents.destinationReservation
          : documents.reservation,
      ).toBeUndefined();

      expect(documents.parent).toStrictEqual(
        fixture.parent.document,
      );

      expect(documents.destinationParent)
        .toStrictEqual(
          fixture.destinationParent.document,
        );
    }

    it("allows category creation to acquire a released source name", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const moved =
        await fixture.readDocuments();

      expect(moved.reservation).toBeUndefined();

      const replacement =
        await createCategoryThroughRunner(
          fixture,
          fixture.domainId,
        );

      expect(replacement.reservationId)
        .toBe(fixture.reservationId);

      expect(replacement.entityId)
        .not.toBe(fixture.entityId);

      const after =
        await fixture.readDocuments();

      expect(after).toStrictEqual({
        ...moved,
        reservation: replacement.reservation,
      });

      await fixture.expectCounts(2, 2, 2, 2);
    }, 30000);

    it("allows movement back into an available original scope", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const returnRequest =
        createMovementRequest(
          fixture,
          fixture.domainId,
          2,
        );

      await expect(
        fixture.execute(returnRequest),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 3,
        changed: true,
      });

      await expectMovementReservation(
        fixture,
        fixture.domainId,
        3,
      );

      expect(
        (await fixture.receipts
          .doc(returnRequest.operationId)
          .get()).exists,
      ).toBe(true);

      await fixture.expectCounts(2, 1, 1, 2);
    }, 30000);

    it("rejects returning to a scope whose name has been reacquired", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const replacement =
        await createCategoryThroughRunner(
          fixture,
          fixture.domainId,
        );

      const before =
        await fixture.readDocuments();

      const returnRequest =
        createMovementRequest(
          fixture,
          fixture.domainId,
          2,
        );

      await expect(
        fixture.execute(returnRequest),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(before);

      expect(
        (await replacement.categoryReference.get())
          .data(),
      ).toStrictEqual(
        replacement.constructed.document,
      );

      expect(
        (await replacement.reservationReference.get())
          .data(),
      ).toStrictEqual(replacement.reservation);

      expect(
        (await fixture.receipts
          .doc(returnRequest.operationId)
          .get()).exists,
      ).toBe(false);

      await fixture.expectCounts(2, 2, 2, 2);
    }, 30000);

    it("preserves exactly one reservation across repeated movements", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      await expectMovementReservation(
        fixture,
        fixture.destinationDomainId,
        2,
      );

      await fixture.expectCounts(2, 1, 1, 1);

      let version = 2;

      for (const domainId of [
        fixture.domainId,
        fixture.destinationDomainId,
        fixture.domainId,
        fixture.destinationDomainId,
        fixture.domainId,
      ]) {
        const request =
          createMovementRequest(
            fixture,
            domainId,
            version,
          );

        await expect(
          fixture.execute(request),
        ).resolves.toStrictEqual({
          entityId: fixture.entityId,
          version: version + 1,
          changed: true,
        });

        version += 1;

        await expectMovementReservation(
          fixture,
          domainId,
          version,
        );

        await fixture.expectCounts(
          2,
          1,
          1,
          version - 1,
        );
      }

      expect(version).toBe(7);
    }, 30000);

    it("replays historical movement without disturbing a reacquired source reservation", async () => {
      const fixture = await createFixture();

      const originalResult =
        await fixture.execute();

      const replacement =
        await createCategoryThroughRunner(
          fixture,
          fixture.domainId,
        );

      const before =
        await fixture.readDocuments();

      const handlerCalls =
        fixture.handler.mock.calls.length;

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(originalResult);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(before);

      expect(
        fixture.handler.mock.calls.length,
      ).toBe(handlerCalls);

      expect(
        (await replacement.categoryReference.get())
          .data(),
      ).toStrictEqual(
        replacement.constructed.document,
      );

      expect(
        (await replacement.reservationReference.get())
          .data(),
      ).toStrictEqual(replacement.reservation);

      await fixture.expectCounts(2, 2, 2, 2);
    }, 30000);

    it("does not reacquire a released destination during historical replay", async () => {
      const fixture = await createFixture();

      const originalResult =
        await fixture.execute();

      const returnRequest =
        createMovementRequest(
          fixture,
          fixture.domainId,
          2,
        );

      await fixture.execute(returnRequest);

      const replacement =
        await createCategoryThroughRunner(
          fixture,
          fixture.destinationDomainId,
        );

      expect(replacement.reservationId)
        .toBe(fixture.destinationReservationId);

      const before =
        await fixture.readDocuments();

      const handlerCalls =
        fixture.handler.mock.calls.length;

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(originalResult);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(before);

      expect(
        fixture.handler.mock.calls.length,
      ).toBe(handlerCalls);

      expect(before.category).toStrictEqual({
        ...fixture.stored.document,
        domainId: fixture.domainId,
        version: 3,
        updatedAt: UPDATED_AT,
      });

      expect(
        (await replacement.categoryReference.get())
          .data(),
      ).toStrictEqual(
        replacement.constructed.document,
      );

      expect(
        (await replacement.reservationReference.get())
          .data(),
      ).toStrictEqual(replacement.reservation);

      await fixture.expectCounts(2, 2, 2, 3);
    }, 30000);


    /* =====================================================
       Category movement descendant preservation
    ===================================================== */

    async function createSubcategoryThroughRunner(
      fixture: CategoryMovementFixture,
      options: {
        categoryId?: string;
        name?: string;
        order?: number;
        archived?: boolean;
      } = {},
    ) {
      assertSafeEnvironment();

      const entityId =
        `subcategory-${randomUUID()}`;

      const operationId =
        `operation-${randomUUID()}`;

      const operationType =
        "organization.createSubcategory" as const;

      const payload = {
        categoryId:
          options.categoryId ?? fixture.entityId,
        name: options.name ?? "Frontend development",
        description: "Descendant description",
        color: "#654321",
        icon: "code",
        order: options.order ?? 0,
      };

      const constructed =
        createGrowthSubcategoryCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: entityId,
            timestamp: CREATED_AT,
          },
          payload,
        );

      const identity =
        deriveGrowthEntityReservationIdentity({
          kind: "subcategory",
          entity: constructed.entity,
        });

      const reservationId =
        deriveGrowthOrganizationNameReservationId(
          identity,
        );

      const request = {
        operationId,
        operationType,
        payload,
      };

      await expect(
        runGrowthOrganizationTransaction(
          operationType,
          {
            userId: fixture.userId,
            request,
            handler: handleGrowthCreateSubcategory,
          },
          {
            database,
            createTimestamp: () => CREATED_AT,
            generateEntityId: () => entityId,
          },
        ),
      ).resolves.toStrictEqual({
        entityId,
        version: 1,
        changed: true,
      });

      const subcategoryReference =
        fixture.categories.doc(entityId);

      const reservationReference =
        fixture.reservations.doc(reservationId);

      const receiptReference =
        fixture.receipts.doc(operationId);

      const reservation = {
        id: reservationId,
        userId: fixture.userId,
        entityId,
        scope: identity.scope,
        normalizedName: identity.normalizedName,
        createdAt: CREATED_AT,
      };

      expect(
        (await subcategoryReference.get()).data(),
      ).toStrictEqual(constructed.document);

      expect(
        (await reservationReference.get()).data(),
      ).toStrictEqual(reservation);

      expect(
        (await receiptReference.get()).exists,
      ).toBe(true);

      if (options.archived) {
        await subcategoryReference.update({
          archivedAt: CREATED_AT,
        });
      }

      return {
        entityId,
        operationId,
        constructed,
        identity,
        reservationId,
        reservation,
        subcategoryReference,
        reservationReference,
        receiptReference,
      };
    }

    type DescendantFixture =
      Awaited<
        ReturnType<typeof createSubcategoryThroughRunner>
      >;

    async function readDescendantDocuments(
      descendant: DescendantFixture,
    ) {
      assertSafeEnvironment();

      const [
        subcategory,
        reservation,
        receipt,
      ] = await database.getAll(
        descendant.subcategoryReference,
        descendant.reservationReference,
        descendant.receiptReference,
      );

      return {
        subcategory: subcategory.data(),
        reservation: reservation.data(),
        receipt: receipt.data(),
      };
    }

    async function resolveDescendantHierarchy(
      fixture: CategoryMovementFixture,
      descendant: DescendantFixture,
    ) {
      assertSafeEnvironment();

      return database.runTransaction(
        (transaction) =>
          resolveGrowthSubcategoryHierarchy(
            {
              userId: fixture.userId,
              database,
              transaction,
            },
            {
              entityId: descendant.entityId,
              policy: {
                purpose: "reference",
                archive: "any",
              },
            },
          ),
      );
    }

    it("creates a canonical descendant in the shared category collection", async () => {
      const fixture = await createFixture();

      const descendant =
        await createSubcategoryThroughRunner(
          fixture,
        );

      const documents =
        await readDescendantDocuments(descendant);

      expect(documents.subcategory)
        .toStrictEqual(
          descendant.constructed.document,
        );

      expect(documents.subcategory)
        .not.toHaveProperty("domainId");

      expect(documents.reservation)
        .toStrictEqual(descendant.reservation);

      expect(descendant.identity.scope)
        .toStrictEqual({
          kind: "subcategory",
          categoryId: fixture.entityId,
        });

      const hierarchy =
        await resolveDescendantHierarchy(
          fixture,
          descendant,
        );

      expect(hierarchy.kind).toBe("subcategory");

      expect(hierarchy.domain.entity.id)
        .toBe(fixture.domainId);

      expect(hierarchy.category.entity.id)
        .toBe(fixture.entityId);

      expect(hierarchy.subcategory.entity.id)
        .toBe(descendant.entityId);

      await fixture.expectCounts(2, 2, 2, 1);
    }, 30000);

    describe.each([false, true])(
      "Descendant preservation with sameParent=%s",
      (sameParent) => {
        it.each([false, true])(
          "preserves a descendant with archived=%s",
          async (archived) => {
            const fixture = await createFixture({
              sameParent,
            });

            const descendant =
              await createSubcategoryThroughRunner(
                fixture,
                { archived },
              );

            const before =
              await readDescendantDocuments(
                descendant,
              );

            await expect(
              fixture.execute(),
            ).resolves.toStrictEqual({
              entityId: fixture.entityId,
              version: sameParent ? 1 : 2,
              changed: !sameParent,
            });

            expect(
              await readDescendantDocuments(
                descendant,
              ),
            ).toStrictEqual(before);

            await fixture.expectCounts(
              2, 2, 2, 2,
            );
          },
          30000,
        );

        it("preserves multiple active and archived descendants", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const descendants = [];

          for (const [index, archived] of [
            false,
            true,
            false,
            true,
          ].entries()) {
            descendants.push(
              await createSubcategoryThroughRunner(
                fixture,
                {
                  name: `Development area ${index}`,
                  order: index,
                  archived,
                },
              ),
            );
          }

          const before = await Promise.all(
            descendants.map(
              readDescendantDocuments,
            ),
          );

          await fixture.execute();

          const after = await Promise.all(
            descendants.map(
              readDescendantDocuments,
            ),
          );

          expect(after).toStrictEqual(before);

          await fixture.expectCounts(
            2, 5, 5, 5,
          );
        }, 30000);

        it("preserves independently versioned descendant metadata", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const descendant =
            await createSubcategoryThroughRunner(
              fixture,
            );

          await descendant.subcategoryReference.update({
            version: 12,
            updatedAt: UPDATED_AT,
            order: 9,
          });

          const before =
            await readDescendantDocuments(
              descendant,
            );

          await fixture.execute();

          expect(
            await readDescendantDocuments(
              descendant,
            ),
          ).toStrictEqual(before);

          await fixture.expectCounts(
            2, 2, 2, 2,
          );
        }, 30000);
      },
    );

    describe.each([false, true])(
      "Dynamic descendant hierarchy with sameParent=%s",
      (sameParent) => {
        it.each([false, true])(
          "resolves the authoritative domain with archived=%s",
          async (archived) => {
            const fixture = await createFixture({
              sameParent,
            });

            const descendant =
              await createSubcategoryThroughRunner(
                fixture,
                { archived },
              );

            const before =
              await resolveDescendantHierarchy(
                fixture,
                descendant,
              );

            expect(before.domain.entity.id)
              .toBe(fixture.domainId);

            const beforeAvailability =
              evaluateGrowthHierarchyAvailability(
                before,
              );

            await fixture.execute();

            const after =
              await resolveDescendantHierarchy(
                fixture,
                descendant,
              );

            expect(after.domain.entity.id)
              .toBe(
                sameParent
                  ? fixture.domainId
                  : fixture.destinationDomainId,
              );

            expect(after.category.entity.id)
              .toBe(fixture.entityId);

            expect(after.category.entity.version)
              .toBe(sameParent ? 1 : 2);

            expect(after.subcategory.entity)
              .toStrictEqual(
                before.subcategory.entity,
              );

            expect(
              evaluateGrowthHierarchyAvailability(
                after,
              ),
            ).toStrictEqual(beforeAvailability);

            expect(beforeAvailability)
              .toStrictEqual({
                available: !archived,
                ownState:
                  archived ? "archived" : "active",
                effectiveState:
                  archived ? "archived" : "active",
                ancestorsAvailable: true,
                archivedAncestors: [],
              });

            await fixture.expectCounts(
              2, 2, 2, 2,
            );
          },
          30000,
        );
      },
    );

    it("resolves descendants correctly after moving their category back", async () => {
      const fixture = await createFixture();

      const descendant =
        await createSubcategoryThroughRunner(
          fixture,
        );

      const original =
        await readDescendantDocuments(
          descendant,
        );

      await fixture.execute();

      const moved =
        await resolveDescendantHierarchy(
          fixture,
          descendant,
        );

      expect(moved.domain.entity.id)
        .toBe(fixture.destinationDomainId);

      const returnRequest =
        createMovementRequest(
          fixture,
          fixture.domainId,
          2,
        );

      await fixture.execute(returnRequest);

      const returned =
        await resolveDescendantHierarchy(
          fixture,
          descendant,
        );

      expect(returned.domain.entity.id)
        .toBe(fixture.domainId);

      expect(returned.category.entity.version)
        .toBe(3);

      expect(returned.subcategory.entity)
        .toStrictEqual(
          moved.subcategory.entity,
        );

      expect(
        await readDescendantDocuments(
          descendant,
        ),
      ).toStrictEqual(original);

      await fixture.expectCounts(2, 2, 2, 3);
    }, 30000);


    /* =====================================================
       Category movement descendant interoperability
    ===================================================== */

    it("allows subcategory creation after category movement", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const descendant =
        await createSubcategoryThroughRunner(
          fixture,
        );

      const hierarchy =
        await resolveDescendantHierarchy(
          fixture,
          descendant,
        );

      expect(hierarchy.domain.entity.id)
        .toBe(fixture.destinationDomainId);

      expect(hierarchy.category.entity.id)
        .toBe(fixture.entityId);

      expect(hierarchy.category.entity.version)
        .toBe(2);

      expect(hierarchy.subcategory.entity.categoryId)
        .toBe(fixture.entityId);

      expect(descendant.identity.scope)
        .toStrictEqual({
          kind: "subcategory",
          categoryId: fixture.entityId,
        });

      await expectMovementReservation(
        fixture,
        fixture.destinationDomainId,
        2,
      );

      await fixture.expectCounts(2, 2, 2, 2);
    }, 30000);

    it("preserves existing descendants when creating additional descendants after movement", async () => {
      const fixture = await createFixture();

      const original =
        await createSubcategoryThroughRunner(
          fixture,
          {
            name: "Frontend development",
            order: 0,
          },
        );

      const before =
        await readDescendantDocuments(original);

      await fixture.execute();

      const additional =
        await createSubcategoryThroughRunner(
          fixture,
          {
            name: "Backend development",
            order: 1,
          },
        );

      expect(
        await readDescendantDocuments(original),
      ).toStrictEqual(before);

      for (const descendant of [
        original,
        additional,
      ]) {
        const hierarchy =
          await resolveDescendantHierarchy(
            fixture,
            descendant,
          );

        expect(hierarchy.domain.entity.id)
          .toBe(fixture.destinationDomainId);

        expect(hierarchy.category.entity.id)
          .toBe(fixture.entityId);
      }

      await fixture.expectCounts(2, 3, 3, 3);
    }, 30000);

    it.each([false, true])(
      "preserves descendant name uniqueness after movement with archived=%s",
      async (archived) => {
        const fixture = await createFixture();

        const original =
          await createSubcategoryThroughRunner(
            fixture,
            { archived },
          );

        await fixture.execute();

        const before =
          await fixture.readDocuments();

        const descendantBefore =
          await readDescendantDocuments(original);

        const entityId =
          `subcategory-${randomUUID()}`;

        const operationId =
          `operation-${randomUUID()}`;

        const operationType =
          "organization.createSubcategory" as const;

        const request = {
          operationId,
          operationType,
          payload: {
            categoryId: fixture.entityId,
            name: original.constructed.entity.name,
            order: 1,
          },
        };

        await expect(
          runGrowthOrganizationTransaction(
            operationType,
            {
              userId: fixture.userId,
              request,
              handler: handleGrowthCreateSubcategory,
            },
            {
              database,
              createTimestamp: () => LIFECYCLE_AT,
              generateEntityId: () => entityId,
            },
          ),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(before);

        expect(
          await readDescendantDocuments(original),
        ).toStrictEqual(descendantBefore);

        expect(
          (await fixture.categories.doc(entityId).get())
            .exists,
        ).toBe(false);

        expect(
          (await fixture.receipts.doc(operationId).get())
            .exists,
        ).toBe(false);

        await fixture.expectCounts(2, 2, 2, 2);
      },
      30000,
    );

    it("allows identical descendant names under distinct categories after movement", async () => {
      const fixture = await createFixture();

      const original =
        await createSubcategoryThroughRunner(
          fixture,
        );

      await fixture.execute();

      const replacement =
        await createCategoryThroughRunner(
          fixture,
          fixture.domainId,
        );

      const additional =
        await createSubcategoryThroughRunner(
          fixture,
          {
            categoryId: replacement.entityId,
            name: original.constructed.entity.name,
          },
        );

      expect(additional.identity.normalizedName)
        .toBe(original.identity.normalizedName);

      expect(additional.reservationId)
        .not.toBe(original.reservationId);

      const originalHierarchy =
        await resolveDescendantHierarchy(
          fixture,
          original,
        );

      const additionalHierarchy =
        await resolveDescendantHierarchy(
          fixture,
          additional,
        );

      expect(originalHierarchy.domain.entity.id)
        .toBe(fixture.destinationDomainId);

      expect(additionalHierarchy.domain.entity.id)
        .toBe(fixture.domainId);

      expect(originalHierarchy.category.entity.id)
        .toBe(fixture.entityId);

      expect(additionalHierarchy.category.entity.id)
        .toBe(replacement.entityId);

      await fixture.expectCounts(2, 4, 4, 4);
    }, 30000);

    describe.each([false, true])(
      "Association identity with sameParent=%s",
      (sameParent) => {
        it.each([false, true])(
          "preserves stable references with archived descendant=%s",
          async (archived) => {
            const fixture = await createFixture({
              sameParent,
            });

            const descendant =
              await createSubcategoryThroughRunner(
                fixture,
                { archived },
              );

            const categoryReference =
              growthInternalReferenceSchema.parse({
                module: "growth",
                entityType: "category",
                entityId: fixture.entityId,
              });

            const descendantReference =
              growthInternalReferenceSchema.parse({
                module: "growth",
                entityType: "subcategory",
                entityId: descendant.entityId,
              });

            const historicalAssociation =
              growthHistoricalAssociationSchema.parse({
                reference: descendantReference,
                titleAtRecording:
                  descendant.constructed.entity.name,
              });

            const before =
              await resolveDescendantHierarchy(
                fixture,
                descendant,
              );

            await fixture.execute();

            const after =
              await resolveDescendantHierarchy(
                fixture,
                descendant,
              );

            expect(
              growthInternalReferenceSchema.parse({
                module: "growth",
                entityType: "category",
                entityId: after.category.entity.id,
              }),
            ).toStrictEqual(categoryReference);

            expect(
              growthInternalReferenceSchema.parse({
                module: "growth",
                entityType: "subcategory",
                entityId: after.subcategory.entity.id,
              }),
            ).toStrictEqual(descendantReference);

            expect(
              growthHistoricalAssociationSchema.parse(
                historicalAssociation,
              ),
            ).toStrictEqual(historicalAssociation);

            expect(after.subcategory.entity.id)
              .toBe(
                historicalAssociation.reference.entityId,
              );

            expect(after.subcategory.entity)
              .toStrictEqual(before.subcategory.entity);

            expect(after.domain.entity.id)
              .toBe(
                sameParent
                  ? fixture.domainId
                  : fixture.destinationDomainId,
              );

            await fixture.expectCounts(2, 2, 2, 2);
          },
          30000,
        );
      },
    );

    describe.each([false, true])(
      "Unrelated hierarchy isolation with sameParent=%s",
      (sameParent) => {
        it("preserves unrelated categories and descendants in both domains", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const sourceSibling =
            await createCategoryThroughRunner(
              fixture,
              fixture.domainId,
              "Source sibling",
            );

          const destinationSibling =
            await createCategoryThroughRunner(
              fixture,
              fixture.destinationDomainId,
              "Destination sibling",
            );

          const descendants = [
            await createSubcategoryThroughRunner(
              fixture,
              {
                categoryId: sourceSibling.entityId,
                name: "Shared descendant name",
              },
            ),
            await createSubcategoryThroughRunner(
              fixture,
              {
                categoryId:
                  destinationSibling.entityId,
                name: "Shared descendant name",
                archived: true,
              },
            ),
          ];

          const movingDescendant =
            await createSubcategoryThroughRunner(
              fixture,
              {
                name: "Shared descendant name",
              },
            );

          const before = await Promise.all(
            [
              ...descendants,
              movingDescendant,
            ].map(readDescendantDocuments),
          );

          const siblings = [
            sourceSibling,
            destinationSibling,
          ];

          const readSiblingDocuments = async () =>
            Promise.all(
              siblings.map(async (sibling) => {
                const [
                  category,
                  reservation,
                  receipt,
                ] = await database.getAll(
                  sibling.categoryReference,
                  sibling.reservationReference,
                  sibling.receiptReference,
                );

                return {
                  category: category.data(),
                  reservation: reservation.data(),
                  receipt: receipt.data(),
                };
              }),
            );

          const siblingBefore =
            await readSiblingDocuments();

          await expect(
            fixture.execute(),
          ).resolves.toStrictEqual({
            entityId: fixture.entityId,
            version: sameParent ? 1 : 2,
            changed: !sameParent,
          });

          expect(
            await readSiblingDocuments(),
          ).toStrictEqual(siblingBefore);

          expect(
            await Promise.all(
              [
                ...descendants,
                movingDescendant,
              ].map(readDescendantDocuments),
            ),
          ).toStrictEqual(before);

          const sourceHierarchy =
            await resolveDescendantHierarchy(
              fixture,
              descendants[0],
            );

          const destinationHierarchy =
            await resolveDescendantHierarchy(
              fixture,
              descendants[1],
            );

          const movingHierarchy =
            await resolveDescendantHierarchy(
              fixture,
              movingDescendant,
            );

          expect(sourceHierarchy.domain.entity.id)
            .toBe(fixture.domainId);

          expect(destinationHierarchy.domain.entity.id)
            .toBe(fixture.destinationDomainId);

          expect(movingHierarchy.domain.entity.id)
            .toBe(
              sameParent
                ? fixture.domainId
                : fixture.destinationDomainId,
            );

          await fixture.expectCounts(2, 6, 6, 6);
        }, 30000);
      },
    );


    /* =====================================================
       Category movement historical receipt replay
    ===================================================== */

    async function readMovementCollections(
      fixture: CategoryMovementFixture,
    ) {
      assertSafeEnvironment();

      const snapshots = await Promise.all([
        fixture.domains.get(),
        fixture.categories.get(),
        fixture.reservations.get(),
        fixture.receipts.get(),
      ]);

      return snapshots.map((snapshot) =>
        snapshot.docs
          .map((document) => ({
            id: document.id,
            data: document.data(),
          }))
          .sort((left, right) =>
            left.id.localeCompare(right.id),
          ),
      );
    }

    async function expectHistoricalMovementReplay(
      fixture: CategoryMovementFixture,
      result: {
        entityId: string;
        version: number;
        changed: boolean;
      },
      attempts = 1,
    ) {
      const before =
        await readMovementCollections(fixture);

      fixture.handler.mockClear();

      for (
        let attempt = 0;
        attempt < attempts;
        attempt++
      ) {
        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual(result);
      }

      expect(fixture.handler)
        .not.toHaveBeenCalled();

      expect(
        fixture.dependencies.generateEntityId,
      ).not.toHaveBeenCalled();

      expect(
        await readMovementCollections(fixture),
      ).toStrictEqual(before);
    }

    describe.each([false, true])(
      "Historical movement replay with sameParent=%s",
      (sameParent) => {
        it("persists the original successful receipt", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          expect(result).toStrictEqual({
            entityId: fixture.entityId,
            version: sameParent ? 1 : 2,
            changed: !sameParent,
          });

          const receipt =
            (await fixture.receiptReference.get())
              .data();

          expect(receipt).toStrictEqual({
            id: fixture.operationId,
            userId: fixture.userId,
            schemaVersion:
              fixture.stored.document.schemaVersion,
            operationType: OPERATION,
            requestFingerprint:
              expect.stringMatching(
                /^[a-f0-9]{64}$/,
              ),
            result,
            completedAt: UPDATED_AT,
          });

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 30000);

        it("replays the committed result without additional writes", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          await expectHistoricalMovementReplay(
            fixture,
            result,
          );

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 30000);

        it("supports repeated committed replay", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          await expectHistoricalMovementReplay(
            fixture,
            result,
            5,
          );

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 30000);

        it("replays after subsequent category metadata changes", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          await fixture.categoryReference.update({
            description:
              "Subsequent category description",
            version: result.version + 1,
            updatedAt: LIFECYCLE_AT,
          });

          await expectHistoricalMovementReplay(
            fixture,
            result,
          );

          expect(
            (await fixture.categoryReference.get())
              .data(),
          ).toMatchObject({
            description:
              "Subsequent category description",
            version: result.version + 1,
            updatedAt: LIFECYCLE_AT,
          });

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 30000);

        it("replays after a subsequent category movement", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          const nextDomainId = sameParent
            ? fixture.destinationDomainId
            : fixture.domainId;

          const subsequentRequest =
            createMovementRequest(
              fixture,
              nextDomainId,
              result.version,
            );

          await expect(
            fixture.execute(subsequentRequest),
          ).resolves.toStrictEqual({
            entityId: fixture.entityId,
            version: result.version + 1,
            changed: true,
          });

          await expectHistoricalMovementReplay(
            fixture,
            result,
          );

          await expectMovementReservation(
            fixture,
            nextDomainId,
            result.version + 1,
          );

          await fixture.expectCounts(
            2, 1, 1, 2,
          );
        }, 30000);

        it("replays after the category becomes archived", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          await fixture.categoryReference.update({
            archivedAt: LIFECYCLE_AT,
            updatedAt: LIFECYCLE_AT,
            version: result.version + 1,
          });

          await expectHistoricalMovementReplay(
            fixture,
            result,
          );

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 30000);

        it("replays without requiring the historical category", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          await fixture.categoryReference.delete();

          await expectHistoricalMovementReplay(
            fixture,
            result,
          );

          await fixture.expectCounts(
            2, 0, 1, 1,
          );
        }, 30000);

        it.each(["source", "destination"] as const)(
          "replays after the %s domain becomes archived",
          async (parent) => {
            const fixture = await createFixture({
              sameParent,
            });

            const result = await fixture.execute();

            const reference =
              parent === "source"
                ? fixture.parentReference
                : fixture.destinationParentReference;

            await reference.update({
              archivedAt: LIFECYCLE_AT,
              updatedAt: LIFECYCLE_AT,
              version: 2,
            });

            await expectHistoricalMovementReplay(
              fixture,
              result,
            );

            await fixture.expectCounts(
              2, 1, 1, 1,
            );
          },
          30000,
        );

        it.each(["source", "destination"] as const)(
          "replays without requiring the %s domain",
          async (parent) => {
            const fixture = await createFixture({
              sameParent,
            });

            const result = await fixture.execute();

            const reference =
              parent === "source"
                ? fixture.parentReference
                : fixture.destinationParentReference;

            await reference.delete();

            await expectHistoricalMovementReplay(
              fixture,
              result,
            );

            await fixture.expectCounts(
              1, 1, 1, 1,
            );
          },
          30000,
        );

        it("replays without requiring the current name reservation", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          const reference = sameParent
            ? fixture.reservationReference
            : fixture.destinationReservationReference;

          await reference.delete();

          await expectHistoricalMovementReplay(
            fixture,
            result,
          );

          await fixture.expectCounts(
            2, 1, 0, 1,
          );
        }, 30000);

        it("replays when only the historical receipt remains", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          const batch = database.batch();

          batch.delete(
            fixture.parentReference,
          );

          batch.delete(
            fixture.destinationParentReference,
          );

          batch.delete(
            fixture.categoryReference,
          );

          batch.delete(
            fixture.reservationReference,
          );

          batch.delete(
            fixture.destinationReservationReference,
          );

          await batch.commit();

          await fixture.expectCounts(
            0, 0, 0, 1,
          );

          await expectHistoricalMovementReplay(
            fixture,
            result,
            3,
          );

          await fixture.expectCounts(
            0, 0, 0, 1,
          );
        }, 30000);
      },
    );


    /* =====================================================
       Category movement operation identifier conflicts
    ===================================================== */

    async function expectMovementReceiptConflict(
      fixture: CategoryMovementFixture,
      request: unknown,
    ) {
      const before =
        await readMovementCollections(fixture);

      fixture.handler.mockClear();

      await expect(
        fixture.execute(request),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(fixture.handler)
        .not.toHaveBeenCalled();

      expect(
        fixture.dependencies.generateEntityId,
      ).not.toHaveBeenCalled();

      expect(
        await readMovementCollections(fixture),
      ).toStrictEqual(before);
    }

    describe.each([false, true])(
      "Movement receipt conflicts with sameParent=%s",
      (sameParent) => {
        it("rejects operation identifier reuse with a different destination", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          const conflictingRequest = {
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              domainId: sameParent
                ? fixture.destinationDomainId
                : fixture.domainId,
            },
          };

          await expectMovementReceiptConflict(
            fixture,
            conflictingRequest,
          );

          await expectHistoricalMovementReplay(
            fixture,
            result,
          );

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 30000);

        it.each([2, 3, 10, 100])(
          "rejects operation identifier reuse with expectedVersion=%s",
          async (expectedVersion) => {
            const fixture = await createFixture({
              sameParent,
            });

            const result = await fixture.execute();

            const conflictingRequest = {
              ...fixture.request,
              payload: {
                ...fixture.request.payload,
                expectedVersion,
              },
            };

            await expectMovementReceiptConflict(
              fixture,
              conflictingRequest,
            );

            await expectHistoricalMovementReplay(
              fixture,
              result,
            );

            await fixture.expectCounts(
              2, 1, 1, 1,
            );
          },
          30000,
        );

        it("rejects operation identifier reuse for another existing category", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const second =
            await createCategoryThroughRunner(
              fixture,
              fixture.domainId,
              "Independent category",
            );

          const result = await fixture.execute();

          const conflictingRequest = {
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              entityId: second.entityId,
            },
          };

          await expectMovementReceiptConflict(
            fixture,
            conflictingRequest,
          );

          await expectHistoricalMovementReplay(
            fixture,
            result,
          );

          await fixture.expectCounts(
            2, 2, 2, 2,
          );
        }, 30000);

        it("rejects operation identifier reuse for a missing category", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          await expectMovementReceiptConflict(
            fixture,
            {
              ...fixture.request,
              payload: {
                ...fixture.request.payload,
                entityId:
                  `category-${randomUUID()}`,
              },
            },
          );

          await expectHistoricalMovementReplay(
            fixture,
            result,
          );

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 30000);

        it("rejects operation identifier reuse for a missing destination", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          await expectMovementReceiptConflict(
            fixture,
            {
              ...fixture.request,
              payload: {
                ...fixture.request.payload,
                domainId:
                  `domain-${randomUUID()}`,
              },
            },
          );

          await expectHistoricalMovementReplay(
            fixture,
            result,
          );

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 30000);

        it("rejects conflicts before loading missing historical entities", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          const batch = database.batch();

          batch.delete(
            fixture.categoryReference,
          );

          batch.delete(
            fixture.parentReference,
          );

          batch.delete(
            fixture.destinationParentReference,
          );

          batch.delete(
            fixture.reservationReference,
          );

          batch.delete(
            fixture.destinationReservationReference,
          );

          await batch.commit();

          await expectMovementReceiptConflict(
            fixture,
            {
              ...fixture.request,
              payload: {
                ...fixture.request.payload,
                expectedVersion: 10,
              },
            },
          );

          await expectHistoricalMovementReplay(
            fixture,
            result,
          );

          await fixture.expectCounts(
            0, 0, 0, 1,
          );
        }, 30000);

        it("rejects category creation using a committed movement operation identifier", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          const before =
            await readMovementCollections(
              fixture,
            );

          const entityId =
            `category-${randomUUID()}`;

          const operationType =
            "organization.createCategory" as const;

          const handler =
            vi.fn(handleGrowthCreateCategory);

          const request = {
            operationId: fixture.operationId,
            operationType,
            payload: {
              domainId: fixture.domainId,
              name: "Conflicting creation",
              order: 0,
            },
          };

          await expect(
            runGrowthOrganizationTransaction(
              operationType,
              {
                userId: fixture.userId,
                request,
                handler,
              },
              {
                database,
                createTimestamp: () => LIFECYCLE_AT,
                generateEntityId: () => entityId,
              },
            ),
          ).rejects.toMatchObject({
            code: "OPERATION_ID_CONFLICT",
          });

          expect(handler)
            .not.toHaveBeenCalled();

          expect(
            (await fixture.categories.doc(entityId).get())
              .exists,
          ).toBe(false);

          expect(
            await readMovementCollections(
              fixture,
            ),
          ).toStrictEqual(before);

          await expectHistoricalMovementReplay(
            fixture,
            result,
          );

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 30000);

        it("rejects movement using a committed creation operation identifier", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const created =
            await createCategoryThroughRunner(
              fixture,
              fixture.domainId,
              "Independent category",
            );

          const originalCreationReceipt =
            (await created.receiptReference.get())
              .data();

          await expectMovementReceiptConflict(
            fixture,
            {
              ...fixture.request,
              operationId: created.operationId,
            },
          );

          expect(
            (await created.receiptReference.get())
              .data(),
          ).toStrictEqual(
            originalCreationReceipt,
          );

          await expect(
            fixture.execute(),
          ).resolves.toStrictEqual({
            entityId: fixture.entityId,
            version: sameParent ? 1 : 2,
            changed: !sameParent,
          });

          expect(
            (await created.receiptReference.get())
              .data(),
          ).toStrictEqual(
            originalCreationReceipt,
          );

          await fixture.expectCounts(
            2, 2, 2, 2,
          );
        }, 30000);
      },
    );


    /* =====================================================
       Category movement persisted receipt integrity
    ===================================================== */

    async function expectMovementReceiptIntegrityFailure(
      fixture: CategoryMovementFixture,
    ) {
      const before =
        await readMovementCollections(fixture);

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(fixture.handler)
        .not.toHaveBeenCalled();

      expect(
        fixture.dependencies.generateEntityId,
      ).not.toHaveBeenCalled();

      expect(
        await readMovementCollections(fixture),
      ).toStrictEqual(before);
    }

    describe.each([false, true])(
      "Movement receipt integrity with sameParent=%s",
      (sameParent) => {
        it.each([
          {},
          { invalid: true },
          { requestFingerprint: "invalid" },
        ])(
          "rejects malformed replacement receipts: %j",
          async (replacement) => {
            const fixture = await createFixture({
              sameParent,
            });

            await fixture.execute();

            await fixture.receiptReference.set(
              replacement,
            );

            await expectMovementReceiptIntegrityFailure(
              fixture,
            );

            await fixture.expectCounts(
              2, 1, 1, 1,
            );
          },
          30000,
        );

        it.each([
          {
            requestFingerprint: "invalid",
          },
          {
            requestFingerprint: "A".repeat(64),
          },
          {
            requestFingerprint: "a".repeat(63),
          },
          {
            requestFingerprint: "a".repeat(65),
          },
          {
            completedAt: "invalid",
          },
          {
            completedAt: null,
          },
          {
            schemaVersion: -1,
          },
          {
            schemaVersion: "invalid",
          },
          {
            operationType: "organization.invalid",
          },
          {
            unexpectedField: true,
          },
        ])(
          "rejects invalid receipt metadata: %j",
          async (changes) => {
            const fixture = await createFixture({
              sameParent,
            });

            await fixture.execute();

            await fixture.receiptReference.update(
              changes,
            );

            await expectMovementReceiptIntegrityFailure(
              fixture,
            );

            await fixture.expectCounts(
              2, 1, 1, 1,
            );
          },
          30000,
        );

        it("rejects a receipt belonging to another user", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          await fixture.execute();

          await fixture.receiptReference.update({
            userId: `${USER_PREFIX}${randomUUID()}`,
          });

          await expectMovementReceiptIntegrityFailure(
            fixture,
          );

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 30000);

        it("rejects a receipt with a mismatched operation identifier", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          await fixture.execute();

          await fixture.receiptReference.update({
            id: `operation-${randomUUID()}`,
          });

          await expectMovementReceiptIntegrityFailure(
            fixture,
          );

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 30000);

        it.each([
          null,
          {},
          { changed: true },
          { version: 1 },
          { entityId: "category-invalid" },
        ])(
          "rejects malformed receipt results: %j",
          async (result) => {
            const fixture = await createFixture({
              sameParent,
            });

            await fixture.execute();

            await fixture.receiptReference.update({
              result,
            });

            await expectMovementReceiptIntegrityFailure(
              fixture,
            );

            await fixture.expectCounts(
              2, 1, 1, 1,
            );
          },
          30000,
        );

        it("rejects a result referencing another entity", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          await fixture.receiptReference.update({
            result: {
              ...result,
              entityId: `category-${randomUUID()}`,
            },
          });

          await expectMovementReceiptIntegrityFailure(
            fixture,
          );

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 30000);

        it.each([0, -1, 1.5, 100, "2", null])(
          "rejects an inconsistent result version: %j",
          async (version) => {
            const fixture = await createFixture({
              sameParent,
            });

            const result = await fixture.execute();

            await fixture.receiptReference.update({
              result: {
                ...result,
                version,
              },
            });

            await expectMovementReceiptIntegrityFailure(
              fixture,
            );

            await fixture.expectCounts(
              2, 1, 1, 1,
            );
          },
          30000,
        );

        it("rejects an inconsistent changed flag", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          await fixture.receiptReference.update({
            result: {
              ...result,
              changed: !result.changed,
            },
          });

          await expectMovementReceiptIntegrityFailure(
            fixture,
          );

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 30000);

        it("rejects unexpected result fields", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          await fixture.receiptReference.update({
            result: {
              ...result,
              unexpectedField: true,
            },
          });

          await expectMovementReceiptIntegrityFailure(
            fixture,
          );

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 30000);

        it("rejects a valid but different request fingerprint as a conflict", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          await fixture.execute();

          const receipt =
            (await fixture.receiptReference.get())
              .data();

          if (!receipt) {
            throw new Error(
              "Expected committed movement receipt.",
            );
          }

          const replacementFingerprint =
            receipt.requestFingerprint === "a".repeat(64)
              ? "b".repeat(64)
              : "a".repeat(64);

          await fixture.receiptReference.update({
            requestFingerprint:
              replacementFingerprint,
          });

          await expectMovementReceiptConflict(
            fixture,
            fixture.request,
          );

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 30000);

        it("restores historical replay after repairing a corrupted receipt", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          const original =
            await readMovementCollections(fixture);

          const receipt =
            (await fixture.receiptReference.get())
              .data();

          if (!receipt) {
            throw new Error(
              "Expected committed movement receipt.",
            );
          }

          await fixture.receiptReference.update({
            requestFingerprint: "invalid",
          });

          await expectMovementReceiptIntegrityFailure(
            fixture,
          );

          await fixture.receiptReference.set(
            receipt,
          );

          await expectHistoricalMovementReplay(
            fixture,
            result,
            3,
          );

          expect(
            await readMovementCollections(fixture),
          ).toStrictEqual(original);

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 30000);

        it("rejects corrupted receipts even when historical entities no longer exist", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const result = await fixture.execute();

          const receipt =
            (await fixture.receiptReference.get())
              .data();

          if (!receipt) {
            throw new Error(
              "Expected committed movement receipt.",
            );
          }

          const batch = database.batch();

          batch.delete(
            fixture.categoryReference,
          );

          batch.delete(
            fixture.parentReference,
          );

          batch.delete(
            fixture.destinationParentReference,
          );

          batch.delete(
            fixture.reservationReference,
          );

          batch.delete(
            fixture.destinationReservationReference,
          );

          batch.update(
            fixture.receiptReference,
            {
              result: {
                ...result,
                entityId: `category-${randomUUID()}`,
              },
            },
          );

          await batch.commit();

          await expectMovementReceiptIntegrityFailure(
            fixture,
          );

          await fixture.expectCounts(
            0, 0, 0, 1,
          );

          await fixture.receiptReference.set(
            receipt,
          );

          await expectHistoricalMovementReplay(
            fixture,
            result,
          );

          await fixture.expectCounts(
            0, 0, 0, 1,
          );
        }, 30000);
      },
    );


    /* =====================================================
       Category movement concurrent receipt resolution
    ===================================================== */

    describe.each([false, true])(
      "Concurrent identical movement requests with sameParent=%s",
      (sameParent) => {
        it.each([2, 3, 5])(
          "commits exactly one historical result across %i concurrent requests",
          async (requestCount) => {
            const fixture = await createFixture({
              sameParent,
            });

            const before =
              await fixture.readDocuments();

            const outcomes =
              await Promise.allSettled(
                Array.from(
                  { length: requestCount },
                  () => fixture.execute(),
                ),
              );

            const expectedResult = {
              entityId: fixture.entityId,
              version: sameParent ? 1 : 2,
              changed: !sameParent,
            };

            for (const outcome of outcomes) {
              expect(outcome).toStrictEqual({
                status: "fulfilled",
                value: expectedResult,
              });
            }

            const after =
              await fixture.readDocuments();

            expect(after.parent)
              .toStrictEqual(before.parent);

            expect(after.destinationParent)
              .toStrictEqual(
                before.destinationParent,
              );

            if (sameParent) {
              expect(after.category)
                .toStrictEqual(before.category);

              expect(after.reservation)
                .toStrictEqual(before.reservation);

              expect(after.destinationReservation)
                .toBeUndefined();
            } else {
              await expectMovementReservation(
                fixture,
                fixture.destinationDomainId,
                2,
              );
            }

            expect(after.receipt).toStrictEqual({
              id: fixture.operationId,
              userId: fixture.userId,
              schemaVersion:
                fixture.stored.document.schemaVersion,
              operationType: OPERATION,
              requestFingerprint:
                expect.stringMatching(
                  /^[a-f0-9]{64}$/,
                ),
              result: expectedResult,
              completedAt: UPDATED_AT,
            });

            expect(
              fixture.dependencies.createTimestamp,
            ).toHaveBeenCalledTimes(requestCount);

            expect(
              fixture.dependencies.generateEntityId,
            ).not.toHaveBeenCalled();

            await fixture.expectCounts(
              2, 1, 1, 1,
            );

            await expectHistoricalMovementReplay(
              fixture,
              expectedResult,
              3,
            );
          },
          60000,
        );
      },
    );

    describe.each([false, true])(
      "Concurrent conflicting operation identifiers with sameParent=%s",
      (sameParent) => {
        it("commits one request when changed and unchanged movements share an operation identifier", async () => {
          const fixture = await createFixture({
            sameParent,
          });

          const competingRequest = {
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              domainId: sameParent
                ? fixture.destinationDomainId
                : fixture.domainId,
            },
          };

          const requests = [
            fixture.request,
            competingRequest,
          ];

          const outcomes =
            await Promise.allSettled(
              requests.map((request) =>
                fixture.execute(request),
              ),
            );

          const successful = outcomes.filter(
            (outcome) =>
              outcome.status === "fulfilled",
          );

          const rejected = outcomes.filter(
            (outcome) =>
              outcome.status === "rejected",
          );

          expect(successful).toHaveLength(1);
          expect(rejected).toHaveLength(1);

          expect(rejected[0].reason)
            .toMatchObject({
              code: "OPERATION_ID_CONFLICT",
            });

          const winningIndex =
            outcomes.findIndex(
              (outcome) =>
                outcome.status === "fulfilled",
            );

          const winningRequest =
            requests[winningIndex];

          const losingRequest =
            requests[1 - winningIndex];

          const changed =
            winningRequest.payload.domainId !==
            fixture.domainId;

          const expectedResult = {
            entityId: fixture.entityId,
            version: changed ? 2 : 1,
            changed,
          };

          expect(successful[0].value)
            .toStrictEqual(expectedResult);

          const documents =
            await fixture.readDocuments();

          if (changed) {
            await expectMovementReservation(
              fixture,
              fixture.destinationDomainId,
              2,
            );
          } else {
            expect(documents.category)
              .toStrictEqual(
                fixture.stored.document,
              );

            expect(documents.reservation)
              .toStrictEqual(
                fixture.reservation,
              );

            expect(documents.destinationReservation)
              .toBeUndefined();
          }

          expect(documents.parent)
            .toStrictEqual(
              fixture.parent.document,
            );

          expect(documents.destinationParent)
            .toStrictEqual(
              fixture.destinationParent.document,
            );

          expect(documents.receipt)
            .toMatchObject({
              id: fixture.operationId,
              userId: fixture.userId,
              operationType: OPERATION,
              result: expectedResult,
              completedAt: UPDATED_AT,
            });

          const committed =
            await readMovementCollections(
              fixture,
            );

          fixture.handler.mockClear();

          await expect(
            fixture.execute(winningRequest),
          ).resolves.toStrictEqual(
            expectedResult,
          );

          await expect(
            fixture.execute(losingRequest),
          ).rejects.toMatchObject({
            code: "OPERATION_ID_CONFLICT",
          });

          expect(fixture.handler)
            .not.toHaveBeenCalled();

          expect(
            await readMovementCollections(
              fixture,
            ),
          ).toStrictEqual(committed);

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 60000);

        it.each([2, 3])(
          "isolates two competing payload groups with %i requests per group",
          async (requestsPerGroup) => {
            const fixture = await createFixture({
              sameParent,
            });

            const competingRequest = {
              ...fixture.request,
              payload: {
                ...fixture.request.payload,
                domainId: sameParent
                  ? fixture.destinationDomainId
                  : fixture.domainId,
              },
            };

            const requests = Array.from(
              { length: requestsPerGroup },
              () => [
                fixture.request,
                competingRequest,
              ],
            ).flat();

            const outcomes =
              await Promise.allSettled(
                requests.map((request) =>
                  fixture.execute(request),
                ),
              );

            const successful = outcomes.filter(
              (outcome) =>
                outcome.status === "fulfilled",
            );

            const rejected = outcomes.filter(
              (outcome) =>
                outcome.status === "rejected",
            );

            expect(successful)
              .toHaveLength(requestsPerGroup);

            expect(rejected)
              .toHaveLength(requestsPerGroup);

            const winningIndex =
              outcomes.findIndex(
                (outcome) =>
                  outcome.status === "fulfilled",
              );

            const winningRequest =
              requests[winningIndex];

            const changed =
              winningRequest.payload.domainId !==
              fixture.domainId;

            const expectedResult = {
              entityId: fixture.entityId,
              version: changed ? 2 : 1,
              changed,
            };

            for (
              let index = 0;
              index < outcomes.length;
              index++
            ) {
              const outcome = outcomes[index];

              const matchesWinner =
                requests[index].payload.domainId ===
                winningRequest.payload.domainId;

              if (matchesWinner) {
                expect(outcome).toStrictEqual({
                  status: "fulfilled",
                  value: expectedResult,
                });
              } else {
                expect(outcome.status)
                  .toBe("rejected");

                if (outcome.status === "rejected") {
                  expect(outcome.reason)
                    .toMatchObject({
                      code: "OPERATION_ID_CONFLICT",
                    });
                }
              }
            }

            const documents =
              await fixture.readDocuments();

            if (changed) {
              await expectMovementReservation(
                fixture,
                fixture.destinationDomainId,
                2,
              );
            } else {
              expect(documents.category)
                .toStrictEqual(
                  fixture.stored.document,
                );

              expect(documents.reservation)
                .toStrictEqual(
                  fixture.reservation,
                );

              expect(documents.destinationReservation)
                .toBeUndefined();
            }

            expect(documents.parent)
              .toStrictEqual(
                fixture.parent.document,
              );

            expect(documents.destinationParent)
              .toStrictEqual(
                fixture.destinationParent.document,
              );

            expect(documents.receipt)
              .toMatchObject({
                id: fixture.operationId,
                userId: fixture.userId,
                operationType: OPERATION,
                result: expectedResult,
                completedAt: UPDATED_AT,
              });

            const committed =
              await readMovementCollections(
                fixture,
              );

            fixture.handler.mockClear();

            const replayOutcomes =
              await Promise.allSettled(
                requests.map((request) =>
                  fixture.execute(request),
                ),
              );

            for (
              let index = 0;
              index < replayOutcomes.length;
              index++
            ) {
              const outcome =
                replayOutcomes[index];

              const matchesWinner =
                requests[index].payload.domainId ===
                winningRequest.payload.domainId;

              if (matchesWinner) {
                expect(outcome).toStrictEqual({
                  status: "fulfilled",
                  value: expectedResult,
                });
              } else {
                expect(outcome.status)
                  .toBe("rejected");

                if (outcome.status === "rejected") {
                  expect(outcome.reason)
                    .toMatchObject({
                      code: "OPERATION_ID_CONFLICT",
                    });
                }
              }
            }

            expect(fixture.handler)
              .not.toHaveBeenCalled();

            expect(
              fixture.dependencies.generateEntityId,
            ).not.toHaveBeenCalled();

            expect(
              await readMovementCollections(
                fixture,
              ),
            ).toStrictEqual(committed);

            await fixture.expectCounts(
              2, 1, 1, 1,
            );
          },
          60000,
        );
      },
    );


    /* =====================================================
       Category movement concurrent version conflicts
    ===================================================== */

    async function seedMovementDomain(
      fixture: CategoryMovementFixture,
      name: string,
      order: number,
    ) {
      assertSafeEnvironment();

      const domainId = `domain-${randomUUID()}`;

      const constructed =
        createGrowthDomainCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: domainId,
            timestamp: CREATED_AT,
          },
          {
            name,
            order,
          },
        );

      const reference =
        fixture.domains.doc(domainId);

      await reference.create(
        constructed.document,
      );

      return {
        domainId,
        constructed,
        reference,
      };
    }

    async function expectConcurrentMovementWinner(
      fixture: CategoryMovementFixture,
      destinationDomainId: string,
      operationId: string,
      version = 2,
    ) {
      const expectedCategory = {
        ...fixture.stored.document,
        domainId: destinationDomainId,
        version,
        updatedAt: UPDATED_AT,
      };

      expect(
        (await fixture.categoryReference.get())
          .data(),
      ).toStrictEqual(expectedCategory);

      const identity =
        deriveGrowthEntityReservationIdentity({
          kind: "category",
          entity: {
            ...fixture.stored.entity,
            domainId: destinationDomainId,
          },
        });

      const reservationId =
        deriveGrowthOrganizationNameReservationId(
          identity,
        );

      const reservations =
        await fixture.reservations.get();

      expect(reservations.size).toBe(1);

      expect(
        reservations.docs[0].id,
      ).toBe(reservationId);

      expect(
        reservations.docs[0].data(),
      ).toStrictEqual({
        id: reservationId,
        userId: fixture.userId,
        entityId: fixture.entityId,
        scope: identity.scope,
        normalizedName: identity.normalizedName,
        createdAt: UPDATED_AT,
      });

      expect(
        (await fixture.receipts.doc(operationId).get())
          .data(),
      ).toMatchObject({
        id: operationId,
        userId: fixture.userId,
        operationType: OPERATION,
        result: {
          entityId: fixture.entityId,
          version,
          changed: true,
        },
        completedAt: UPDATED_AT,
      });

      expect(
        (await fixture.parentReference.get())
          .data(),
      ).toStrictEqual(
        fixture.parent.document,
      );

      expect(
        (await fixture.destinationParentReference.get())
          .data(),
      ).toStrictEqual(
        fixture.destinationParent.document,
      );
    }

    describe.each([2, 3, 5])(
      "Competing movements with %i distinct operation identifiers",
      (requestCount) => {
        it("allows exactly one movement to the same destination", async () => {
          const fixture = await createFixture();

          const requests = [
            fixture.request,
            ...Array.from(
              { length: requestCount - 1 },
              () =>
                createMovementRequest(
                  fixture,
                  fixture.destinationDomainId,
                  1,
                ),
            ),
          ];

          const outcomes =
            await Promise.allSettled(
              requests.map((request) =>
                fixture.execute(request),
              ),
            );

          const successful = outcomes.filter(
            (outcome) =>
              outcome.status === "fulfilled",
          );

          const rejected = outcomes.filter(
            (outcome) =>
              outcome.status === "rejected",
          );

          expect(successful).toHaveLength(1);

          expect(rejected)
            .toHaveLength(requestCount - 1);

          const expectedResult = {
            entityId: fixture.entityId,
            version: 2,
            changed: true,
          };

          expect(successful[0].value)
            .toStrictEqual(expectedResult);

          for (const outcome of rejected) {
            expect(outcome.reason)
              .toMatchObject({
                code: "VERSION_CONFLICT",
              });
          }

          const winningIndex =
            outcomes.findIndex(
              (outcome) =>
                outcome.status === "fulfilled",
            );

          const winningRequest =
            requests[winningIndex];

          await expectConcurrentMovementWinner(
            fixture,
            fixture.destinationDomainId,
            winningRequest.operationId,
          );

          for (
            let index = 0;
            index < requests.length;
            index++
          ) {
            if (index === winningIndex) {
              continue;
            }

            expect(
              (
                await fixture.receipts
                  .doc(requests[index].operationId)
                  .get()
              ).exists,
            ).toBe(false);
          }

          const committed =
            await readMovementCollections(
              fixture,
            );

          fixture.handler.mockClear();

          await expect(
            fixture.execute(winningRequest),
          ).resolves.toStrictEqual(
            expectedResult,
          );

          expect(fixture.handler)
            .not.toHaveBeenCalled();

          for (
            let index = 0;
            index < requests.length;
            index++
          ) {
            if (index === winningIndex) {
              continue;
            }

            await expect(
              fixture.execute(requests[index]),
            ).rejects.toMatchObject({
              code: "VERSION_CONFLICT",
            });
          }

          expect(
            await readMovementCollections(
              fixture,
            ),
          ).toStrictEqual(committed);

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        }, 60000);

        it("allows exactly one movement among different destinations", async () => {
          const fixture = await createFixture();

          const additionalDomains = [];

          for (
            let index = 1;
            index < requestCount;
            index++
          ) {
            additionalDomains.push(
              await seedMovementDomain(
                fixture,
                `Concurrent destination ${index}`,
                index + 1,
              ),
            );
          }

          const requests = [
            fixture.request,
            ...additionalDomains.map(
              (domain) =>
                createMovementRequest(
                  fixture,
                  domain.domainId,
                  1,
                ),
            ),
          ];

          const outcomes =
            await Promise.allSettled(
              requests.map((request) =>
                fixture.execute(request),
              ),
            );

          const successful = outcomes.filter(
            (outcome) =>
              outcome.status === "fulfilled",
          );

          const rejected = outcomes.filter(
            (outcome) =>
              outcome.status === "rejected",
          );

          expect(successful).toHaveLength(1);

          expect(rejected)
            .toHaveLength(requestCount - 1);

          for (const outcome of rejected) {
            expect(outcome.reason)
              .toMatchObject({
                code: "VERSION_CONFLICT",
              });
          }

          const winningIndex =
            outcomes.findIndex(
              (outcome) =>
                outcome.status === "fulfilled",
            );

          const winningRequest =
            requests[winningIndex];

          const expectedResult = {
            entityId: fixture.entityId,
            version: 2,
            changed: true,
          };

          expect(successful[0].value)
            .toStrictEqual(expectedResult);

          await expectConcurrentMovementWinner(
            fixture,
            winningRequest.payload.domainId,
            winningRequest.operationId,
          );

          for (const domain of additionalDomains) {
            expect(
              (await domain.reference.get()).data(),
            ).toStrictEqual(
              domain.constructed.document,
            );
          }

          for (
            let index = 0;
            index < requests.length;
            index++
          ) {
            if (index === winningIndex) {
              continue;
            }

            const losingRequest =
              requests[index];

            expect(
              (
                await fixture.receipts
                  .doc(losingRequest.operationId)
                  .get()
              ).exists,
            ).toBe(false);

            const losingIdentity =
              deriveGrowthEntityReservationIdentity({
                kind: "category",
                entity: {
                  ...fixture.stored.entity,
                  domainId:
                    losingRequest.payload.domainId,
                },
              });

            const losingReservationId =
              deriveGrowthOrganizationNameReservationId(
                losingIdentity,
              );

            expect(
              (
                await fixture.reservations
                  .doc(losingReservationId)
                  .get()
              ).exists,
            ).toBe(false);
          }

          const committed =
            await readMovementCollections(
              fixture,
            );

          fixture.handler.mockClear();

          await expect(
            fixture.execute(winningRequest),
          ).resolves.toStrictEqual(
            expectedResult,
          );

          expect(fixture.handler)
            .not.toHaveBeenCalled();

          expect(
            await readMovementCollections(
              fixture,
            ),
          ).toStrictEqual(committed);

          await fixture.expectCounts(
            requestCount + 1,
            1,
            1,
            1,
          );
        }, 60000);
      },
    );

    describe("Recovery following concurrent movement conflicts", () => {
      it.each([false, true])(
        "supports a refreshed losing request with reuseOperationId=%s",
        async (reuseOperationId) => {
          const fixture = await createFixture();

          const thirdDomain =
            await seedMovementDomain(
              fixture,
              "Independent destination",
              2,
            );

          const requests = [
            fixture.request,
            createMovementRequest(
              fixture,
              thirdDomain.domainId,
              1,
            ),
          ];

          const outcomes =
            await Promise.allSettled(
              requests.map((request) =>
                fixture.execute(request),
              ),
            );

          const winningIndex =
            outcomes.findIndex(
              (outcome) =>
                outcome.status === "fulfilled",
            );

          expect(winningIndex)
            .toBeGreaterThanOrEqual(0);

          const losingIndex = 1 - winningIndex;

          const winningRequest =
            requests[winningIndex];

          const losingRequest =
            requests[losingIndex];

          const winner =
            outcomes[winningIndex];

          const loser =
            outcomes[losingIndex];

          expect(winner).toStrictEqual({
            status: "fulfilled",
            value: {
              entityId: fixture.entityId,
              version: 2,
              changed: true,
            },
          });

          expect(loser).toMatchObject({
            status: "rejected",
            reason: {
              code: "VERSION_CONFLICT",
            },
          });

          expect(
            (
              await fixture.receipts
                .doc(losingRequest.operationId)
                .get()
            ).exists,
          ).toBe(false);

          const refreshedRequest = {
            ...losingRequest,
            operationId: reuseOperationId
              ? losingRequest.operationId
              : `operation-${randomUUID()}`,
            payload: {
              ...losingRequest.payload,
              expectedVersion: 2,
            },
          };

          const refreshedResult = {
            entityId: fixture.entityId,
            version: 3,
            changed: true,
          };

          await expect(
            fixture.execute(refreshedRequest),
          ).resolves.toStrictEqual(
            refreshedResult,
          );

          await expectConcurrentMovementWinner(
            fixture,
            refreshedRequest.payload.domainId,
            refreshedRequest.operationId,
            3,
          );

          const committed =
            await readMovementCollections(
              fixture,
            );

          fixture.handler.mockClear();

          await expect(
            fixture.execute(winningRequest),
          ).resolves.toStrictEqual({
            entityId: fixture.entityId,
            version: 2,
            changed: true,
          });

          await expect(
            fixture.execute(refreshedRequest),
          ).resolves.toStrictEqual(
            refreshedResult,
          );

          expect(fixture.handler)
            .not.toHaveBeenCalled();

          await expect(
            fixture.execute(losingRequest),
          ).rejects.toMatchObject({
            code: reuseOperationId
              ? "OPERATION_ID_CONFLICT"
              : "VERSION_CONFLICT",
          });

          expect(
            await readMovementCollections(
              fixture,
            ),
          ).toStrictEqual(committed);

          expect(
            (await thirdDomain.reference.get())
              .data(),
          ).toStrictEqual(
            thirdDomain.constructed.document,
          );

          await fixture.expectCounts(
            3, 1, 1, 2,
          );
        },
        60000,
      );
    });


    /* =====================================================
       Category movement concurrent reservation acquisition
    ===================================================== */

    describe("Competing destination name reservations", () => {
      it.each([2, 3, 5])(
        "allows exactly one destination acquisition among %i categories",
        async (categoryCount) => {
          const fixture = await createFixture();

          const competitors = [
            {
              entityId: fixture.entityId,
              domainId: fixture.domainId,
              entity: fixture.stored.entity,
              document: fixture.stored.document,
              reservation: fixture.reservation,
              categoryReference:
                fixture.categoryReference,
              reservationReference:
                fixture.reservationReference,
            },
          ];

          for (
            let index = 1;
            index < categoryCount;
            index++
          ) {
            const domain =
              await seedMovementDomain(
                fixture,
                `Competing source ${index}`,
                index + 1,
              );

            const category =
              await createCategoryThroughRunner(
                fixture,
                domain.domainId,
                fixture.stored.entity.name,
                CREATED_AT,
              );

            competitors.push({
              entityId: category.entityId,
              domainId: domain.domainId,
              entity: category.constructed.entity,
              document: category.constructed.document,
              reservation: category.reservation,
              categoryReference:
                category.categoryReference,
              reservationReference:
                category.reservationReference,
            });
          }

          const requests = competitors.map(
            (competitor, index) => ({
              operationId: index === 0
                ? fixture.operationId
                : `operation-${randomUUID()}`,
              operationType: OPERATION,
              payload: {
                entityId: competitor.entityId,
                expectedVersion: 1,
                domainId:
                  fixture.destinationDomainId,
              },
            }),
          );

          const domainsBefore =
            (await readMovementCollections(
              fixture,
            ))[0];

          const outcomes =
            await Promise.allSettled(
              requests.map((request) =>
                fixture.execute(request),
              ),
            );

          const successful = outcomes.filter(
            (outcome) =>
              outcome.status === "fulfilled",
          );

          const rejected = outcomes.filter(
            (outcome) =>
              outcome.status === "rejected",
          );

          expect(successful).toHaveLength(1);

          expect(rejected)
            .toHaveLength(categoryCount - 1);

          for (const outcome of rejected) {
            expect(outcome.reason)
              .toMatchObject({
                code: "VALIDATION_FAILED",
              });
          }

          const winningIndex =
            outcomes.findIndex(
              (outcome) =>
                outcome.status === "fulfilled",
            );

          const winner =
            competitors[winningIndex];

          const winningRequest =
            requests[winningIndex];

          const expectedResult = {
            entityId: winner.entityId,
            version: 2,
            changed: true,
          };

          expect(successful[0].value)
            .toStrictEqual(expectedResult);

          for (
            let index = 0;
            index < competitors.length;
            index++
          ) {
            const competitor =
              competitors[index];

            const request = requests[index];

            const category =
              (
                await competitor
                  .categoryReference.get()
              ).data();

            const sourceReservation =
              (
                await competitor
                  .reservationReference.get()
              ).data();

            const receipt =
              (
                await fixture.receipts
                  .doc(request.operationId)
                  .get()
              ).data();

            if (index === winningIndex) {
              expect(category).toStrictEqual({
                ...competitor.document,
                domainId:
                  fixture.destinationDomainId,
                version: 2,
                updatedAt: UPDATED_AT,
              });

              expect(sourceReservation)
                .toBeUndefined();

              expect(receipt).toMatchObject({
                id: request.operationId,
                userId: fixture.userId,
                operationType: OPERATION,
                result: expectedResult,
                completedAt: UPDATED_AT,
              });
            } else {
              expect(category)
                .toStrictEqual(
                  competitor.document,
                );

              expect(sourceReservation)
                .toStrictEqual(
                  competitor.reservation,
                );

              expect(receipt)
                .toBeUndefined();
            }
          }

          expect(
            (
              await fixture
                .destinationReservationReference
                .get()
            ).data(),
          ).toStrictEqual({
            id: fixture.destinationReservationId,
            userId: fixture.userId,
            entityId: winner.entityId,
            scope: fixture.destinationIdentity.scope,
            normalizedName:
              fixture.destinationIdentity.normalizedName,
            createdAt: UPDATED_AT,
          });

          expect(
            (await readMovementCollections(
              fixture,
            ))[0],
          ).toStrictEqual(domainsBefore);

          await fixture.expectCounts(
            categoryCount + 1,
            categoryCount,
            categoryCount,
            categoryCount,
          );

          const committed =
            await readMovementCollections(
              fixture,
            );

          fixture.handler.mockClear();

          await expect(
            fixture.execute(winningRequest),
          ).resolves.toStrictEqual(
            expectedResult,
          );

          expect(fixture.handler)
            .not.toHaveBeenCalled();

          for (
            let index = 0;
            index < requests.length;
            index++
          ) {
            if (index === winningIndex) {
              continue;
            }

            await expect(
              fixture.execute(requests[index]),
            ).rejects.toMatchObject({
              code: "VALIDATION_FAILED",
            });
          }

          expect(
            await readMovementCollections(
              fixture,
            ),
          ).toStrictEqual(committed);
        },
        60000,
      );

      it("allows a losing category to acquire the destination after the winner releases it", async () => {
        const fixture = await createFixture();

        const secondDomain =
          await seedMovementDomain(
            fixture,
            "Competing source",
            2,
          );

        const second =
          await createCategoryThroughRunner(
            fixture,
            secondDomain.domainId,
            fixture.stored.entity.name,
            CREATED_AT,
          );

        const competitors = [
          {
            entityId: fixture.entityId,
            domainId: fixture.domainId,
            document: fixture.stored.document,
            categoryReference:
              fixture.categoryReference,
            reservationReference:
              fixture.reservationReference,
            reservation: fixture.reservation,
          },
          {
            entityId: second.entityId,
            domainId: secondDomain.domainId,
            document: second.constructed.document,
            categoryReference:
              second.categoryReference,
            reservationReference:
              second.reservationReference,
            reservation: second.reservation,
          },
        ];

        const requests = competitors.map(
          (competitor, index) => ({
            operationId: index === 0
              ? fixture.operationId
              : `operation-${randomUUID()}`,
            operationType: OPERATION,
            payload: {
              entityId: competitor.entityId,
              expectedVersion: 1,
              domainId:
                fixture.destinationDomainId,
            },
          }),
        );

        const outcomes =
          await Promise.allSettled(
            requests.map((request) =>
              fixture.execute(request),
            ),
          );

        const winningIndex =
          outcomes.findIndex(
            (outcome) =>
              outcome.status === "fulfilled",
          );

        expect(winningIndex)
          .toBeGreaterThanOrEqual(0);

        const losingIndex = 1 - winningIndex;

        const winner =
          competitors[winningIndex];

        const loser =
          competitors[losingIndex];

        const winningRequest =
          requests[winningIndex];

        const losingRequest =
          requests[losingIndex];

        const winningResult = {
          entityId: winner.entityId,
          version: 2,
          changed: true,
        };

        expect(outcomes[winningIndex])
          .toStrictEqual({
            status: "fulfilled",
            value: winningResult,
          });

        expect(outcomes[losingIndex])
          .toMatchObject({
            status: "rejected",
            reason: {
              code: "VALIDATION_FAILED",
            },
          });

        expect(
          (await loser.categoryReference.get())
            .data(),
        ).toStrictEqual(loser.document);

        expect(
          (await loser.reservationReference.get())
            .data(),
        ).toStrictEqual(loser.reservation);

        expect(
          (
            await fixture.receipts
              .doc(losingRequest.operationId)
              .get()
          ).exists,
        ).toBe(false);

        const releaseRequest = {
          operationId:
            `operation-${randomUUID()}`,
          operationType: OPERATION,
          payload: {
            entityId: winner.entityId,
            expectedVersion: 2,
            domainId: winner.domainId,
          },
        };

        await expect(
          fixture.execute(releaseRequest),
        ).resolves.toStrictEqual({
          entityId: winner.entityId,
          version: 3,
          changed: true,
        });

        expect(
          (
            await fixture
              .destinationReservationReference
              .get()
          ).exists,
        ).toBe(false);

        const recoveredResult = {
          entityId: loser.entityId,
          version: 2,
          changed: true,
        };

        await expect(
          fixture.execute(losingRequest),
        ).resolves.toStrictEqual(
          recoveredResult,
        );

        expect(
          (await winner.categoryReference.get())
            .data(),
        ).toStrictEqual({
          ...winner.document,
          version: 3,
          updatedAt: UPDATED_AT,
        });

        expect(
          (await winner.reservationReference.get())
            .data(),
        ).toStrictEqual({
          ...winner.reservation,
          createdAt: UPDATED_AT,
        });

        expect(
          (await loser.categoryReference.get())
            .data(),
        ).toStrictEqual({
          ...loser.document,
          domainId:
            fixture.destinationDomainId,
          version: 2,
          updatedAt: UPDATED_AT,
        });

        expect(
          (await loser.reservationReference.get())
            .exists,
        ).toBe(false);

        expect(
          (
            await fixture
              .destinationReservationReference
              .get()
          ).data(),
        ).toStrictEqual({
          id: fixture.destinationReservationId,
          userId: fixture.userId,
          entityId: loser.entityId,
          scope: fixture.destinationIdentity.scope,
          normalizedName:
            fixture.destinationIdentity.normalizedName,
          createdAt: UPDATED_AT,
        });

        const committed =
          await readMovementCollections(
            fixture,
          );

        fixture.handler.mockClear();

        await expect(
          fixture.execute(winningRequest),
        ).resolves.toStrictEqual(
          winningResult,
        );

        await expect(
          fixture.execute(releaseRequest),
        ).resolves.toStrictEqual({
          entityId: winner.entityId,
          version: 3,
          changed: true,
        });

        await expect(
          fixture.execute(losingRequest),
        ).resolves.toStrictEqual(
          recoveredResult,
        );

        expect(fixture.handler)
          .not.toHaveBeenCalled();

        expect(
          await readMovementCollections(
            fixture,
          ),
        ).toStrictEqual(committed);

        await fixture.expectCounts(
          3, 2, 2, 4,
        );
      }, 60000);
    });


    /* =====================================================
       Category movement versus creation concurrency
    ===================================================== */

    function prepareConcurrentCategoryCreation(
      fixture: CategoryMovementFixture,
      name = fixture.stored.entity.name,
      domainId = fixture.destinationDomainId,
      timestamp = UPDATED_AT,
    ) {
      assertSafeEnvironment();

      const entityId = `category-${randomUUID()}`;
      const operationId = `operation-${randomUUID()}`;

      const operationType =
        "organization.createCategory" as const;

      const payload = {
        domainId,
        name,
        order: 0,
      };

      const constructed =
        createGrowthCategoryCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: entityId,
            timestamp,
          },
          payload,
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

      const request = {
        operationId,
        operationType,
        payload,
      };

      const handler =
        vi.fn(handleGrowthCreateCategory);

      const dependencies = {
        database,
        createTimestamp: vi.fn(() => timestamp),
        generateEntityId: vi.fn(() => entityId),
      };

      function execute() {
        assertSafeEnvironment();

        return runGrowthOrganizationTransaction(
          operationType,
          {
            userId: fixture.userId,
            request,
            handler,
          },
          dependencies,
        );
      }

      const categoryReference =
        fixture.categories.doc(entityId);

      const reservationReference =
        fixture.reservations.doc(reservationId);

      const receiptReference =
        fixture.receipts.doc(operationId);

      const reservation = {
        id: reservationId,
        userId: fixture.userId,
        entityId,
        scope: identity.scope,
        normalizedName: identity.normalizedName,
        createdAt: timestamp,
      };

      const result = {
        entityId,
        version: 1,
        changed: true,
      };

      return {
        entityId,
        operationId,
        operationType,
        constructed,
        identity,
        reservationId,
        reservation,
        request,
        handler,
        dependencies,
        categoryReference,
        reservationReference,
        receiptReference,
        result,
        execute,
      };
    }

    describe("Concurrent category movement and creation", () => {
      describe.each([false, true])(
        "Creation invocation first=%s",
        (creationFirst) => {
          it.each([
            "Software development",
            "SOFTWARE DEVELOPMENT",
            "software development",
            "Software Development",
            "sOfTwArE dEvElOpMeNt",
          ])(
            "allows exactly one acquisition against creation name %s",
            async (name) => {
              const fixture = await createFixture();

              const creation =
                prepareConcurrentCategoryCreation(
                  fixture,
                  name,
                );

              expect(creation.reservationId)
                .toBe(
                  fixture.destinationReservationId,
                );

              expect(creation.identity)
                .toStrictEqual(
                  fixture.destinationIdentity,
                );

              const executions = creationFirst
                ? [
                    creation.execute,
                    fixture.execute,
                  ]
                : [
                    fixture.execute,
                    creation.execute,
                  ];

              const outcomes =
                await Promise.allSettled(
                  executions.map(
                    (execute) => execute(),
                  ),
                );

              const movementOutcome =
                outcomes[creationFirst ? 1 : 0];

              const creationOutcome =
                outcomes[creationFirst ? 0 : 1];

              expect(
                outcomes.filter(
                  (outcome) =>
                    outcome.status === "fulfilled",
                ),
              ).toHaveLength(1);

              expect(
                outcomes.filter(
                  (outcome) =>
                    outcome.status === "rejected",
                ),
              ).toHaveLength(1);

              const movementResult = {
                entityId: fixture.entityId,
                version: 2,
                changed: true,
              };

              const movementWon =
                movementOutcome.status === "fulfilled";

              const documents =
                await fixture.readDocuments();

              expect(documents.parent)
                .toStrictEqual(
                  fixture.parent.document,
                );

              expect(documents.destinationParent)
                .toStrictEqual(
                  fixture.destinationParent.document,
                );

              if (movementWon) {
                expect(movementOutcome)
                  .toStrictEqual({
                    status: "fulfilled",
                    value: movementResult,
                  });

                expect(creationOutcome)
                  .toMatchObject({
                    status: "rejected",
                    reason: {
                      code: "VALIDATION_FAILED",
                    },
                  });

                await expectConcurrentMovementWinner(
                  fixture,
                  fixture.destinationDomainId,
                  fixture.operationId,
                );

                expect(documents.reservation)
                  .toBeUndefined();

                expect(
                  (
                    await creation
                      .categoryReference.get()
                  ).exists,
                ).toBe(false);

                expect(
                  (
                    await creation
                      .receiptReference.get()
                  ).exists,
                ).toBe(false);

                await fixture.expectCounts(
                  2, 1, 1, 1,
                );
              } else {
                expect(movementOutcome)
                  .toMatchObject({
                    status: "rejected",
                    reason: {
                      code: "VALIDATION_FAILED",
                    },
                  });

                expect(creationOutcome)
                  .toStrictEqual({
                    status: "fulfilled",
                    value: creation.result,
                  });

                expect(documents.category)
                  .toStrictEqual(
                    fixture.stored.document,
                  );

                expect(documents.reservation)
                  .toStrictEqual(
                    fixture.reservation,
                  );

                expect(documents.receipt)
                  .toBeUndefined();

                expect(
                  documents.destinationReservation,
                ).toStrictEqual(
                  creation.reservation,
                );

                expect(
                  (
                    await creation
                      .categoryReference.get()
                  ).data(),
                ).toStrictEqual(
                  creation.constructed.document,
                );

                expect(
                  (
                    await creation
                      .receiptReference.get()
                  ).data(),
                ).toMatchObject({
                  id: creation.operationId,
                  userId: fixture.userId,
                  operationType:
                    creation.operationType,
                  result: creation.result,
                  completedAt: UPDATED_AT,
                });

                await fixture.expectCounts(
                  2, 2, 2, 1,
                );
              }

              const committed =
                await readMovementCollections(
                  fixture,
                );

              fixture.handler.mockClear();
              creation.handler.mockClear();

              if (movementWon) {
                await expect(
                  fixture.execute(),
                ).resolves.toStrictEqual(
                  movementResult,
                );

                expect(fixture.handler)
                  .not.toHaveBeenCalled();

                await expect(
                  creation.execute(),
                ).rejects.toMatchObject({
                  code: "VALIDATION_FAILED",
                });

                expect(creation.handler)
                  .toHaveBeenCalled();
              } else {
                await expect(
                  creation.execute(),
                ).resolves.toStrictEqual(
                  creation.result,
                );

                expect(creation.handler)
                  .not.toHaveBeenCalled();

                await expect(
                  fixture.execute(),
                ).rejects.toMatchObject({
                  code: "VALIDATION_FAILED",
                });

                expect(fixture.handler)
                  .toHaveBeenCalled();
              }

              expect(
                fixture.dependencies.generateEntityId,
              ).not.toHaveBeenCalled();

              expect(
                await readMovementCollections(
                  fixture,
                ),
              ).toStrictEqual(committed);
            },
            60000,
          );
        },
      );
    });


    /* =====================================================
       Category movement mixed operation contention
    ===================================================== */

    describe("Mixed category movement and creation contention", () => {
      it.each([
        [1, 2],
        [2, 1],
        [2, 2],
        [2, 3],
        [3, 2],
        [3, 3],
      ])(
        "allows one acquisition among %i movements and %i creations",
        async (movementCount, creationCount) => {
          const fixture = await createFixture();

          const movements = [
            {
              entityId: fixture.entityId,
              document: fixture.stored.document,
              reservation: fixture.reservation,
              categoryReference:
                fixture.categoryReference,
              reservationReference:
                fixture.reservationReference,
              request: fixture.request,
            },
          ];

          for (
            let index = 1;
            index < movementCount;
            index++
          ) {
            const domain =
              await seedMovementDomain(
                fixture,
                `Mixed contention source ${index}`,
                index + 1,
              );

            const category =
              await createCategoryThroughRunner(
                fixture,
                domain.domainId,
                fixture.stored.entity.name,
                CREATED_AT,
              );

            movements.push({
              entityId: category.entityId,
              document:
                category.constructed.document,
              reservation:
                category.reservation,
              categoryReference:
                category.categoryReference,
              reservationReference:
                category.reservationReference,
              request: {
                operationId:
                  `operation-${randomUUID()}`,
                operationType: OPERATION,
                payload: {
                  entityId: category.entityId,
                  expectedVersion: 1,
                  domainId:
                    fixture.destinationDomainId,
                },
              },
            });
          }

          const names = [
            "Software development",
            "SOFTWARE DEVELOPMENT",
            "software development",
          ];

          const creations = Array.from(
            { length: creationCount },
            (_, index) =>
              prepareConcurrentCategoryCreation(
                fixture,
                names[index],
              ),
          );

          for (const creation of creations) {
            expect(creation.reservationId)
              .toBe(
                fixture.destinationReservationId,
              );
          }

          const before =
            await readMovementCollections(
              fixture,
            );

          const executions = [
            ...movements.map((movement) => ({
              kind: "movement" as const,
              entityId: movement.entityId,
              operationId:
                movement.request.operationId,
              execute: () =>
                fixture.execute(
                  movement.request,
                ),
              result: {
                entityId: movement.entityId,
                version: 2,
                changed: true,
              },
            })),
            ...creations.map((creation) => ({
              kind: "creation" as const,
              entityId: creation.entityId,
              operationId:
                creation.operationId,
              execute: creation.execute,
              result: creation.result,
            })),
          ];

          const outcomes =
            await Promise.allSettled(
              executions.map(
                (execution) =>
                  execution.execute(),
              ),
            );

          expect(
            outcomes.filter(
              (outcome) =>
                outcome.status === "fulfilled",
            ),
          ).toHaveLength(1);

          expect(
            outcomes.filter(
              (outcome) =>
                outcome.status === "rejected",
            ),
          ).toHaveLength(
            executions.length - 1,
          );

          const winningIndex =
            outcomes.findIndex(
              (outcome) =>
                outcome.status === "fulfilled",
            );

          const winner =
            executions[winningIndex];

          expect(outcomes[winningIndex])
            .toStrictEqual({
              status: "fulfilled",
              value: winner.result,
            });

          for (
            let index = 0;
            index < executions.length;
            index++
          ) {
            const execution =
              executions[index];

            const receipt =
              (
                await fixture.receipts
                  .doc(execution.operationId)
                  .get()
              ).data();

            if (index === winningIndex) {
              expect(receipt)
                .toMatchObject({
                  id: execution.operationId,
                  userId: fixture.userId,
                  operationType:
                    execution.kind === "movement"
                      ? OPERATION
                      : "organization.createCategory",
                  result: execution.result,
                  completedAt: UPDATED_AT,
                });

              continue;
            }

            expect(outcomes[index])
              .toMatchObject({
                status: "rejected",
                reason: {
                  code: "VALIDATION_FAILED",
                },
              });

            expect(receipt)
              .toBeUndefined();
          }

          for (const movement of movements) {
            const category =
              (
                await movement
                  .categoryReference.get()
              ).data();

            const reservation =
              (
                await movement
                  .reservationReference.get()
              ).data();

            const movementWon =
              winner.kind === "movement" &&
              winner.entityId ===
                movement.entityId;

            if (movementWon) {
              expect(category)
                .toStrictEqual({
                  ...movement.document,
                  domainId:
                    fixture.destinationDomainId,
                  version: 2,
                  updatedAt: UPDATED_AT,
                });

              expect(reservation)
                .toBeUndefined();
            } else {
              expect(category)
                .toStrictEqual(
                  movement.document,
                );

              expect(reservation)
                .toStrictEqual(
                  movement.reservation,
                );
            }
          }

          for (const creation of creations) {
            const category =
              (
                await creation
                  .categoryReference.get()
              ).data();

            const creationWon =
              winner.kind === "creation" &&
              winner.entityId ===
                creation.entityId;

            if (creationWon) {
              expect(category)
                .toStrictEqual(
                  creation.constructed.document,
                );
            } else {
              expect(category)
                .toBeUndefined();
            }
          }

          expect(
            (
              await fixture
                .destinationReservationReference
                .get()
            ).data(),
          ).toStrictEqual({
            id: fixture.destinationReservationId,
            userId: fixture.userId,
            entityId: winner.entityId,
            scope:
              fixture.destinationIdentity.scope,
            normalizedName:
              fixture.destinationIdentity.normalizedName,
            createdAt: UPDATED_AT,
          });

          const committed =
            await readMovementCollections(
              fixture,
            );

          expect(committed[0])
            .toStrictEqual(before[0]);

          // Preserve all previously committed receipts.
          for (const receipt of before[3]) {
            expect(committed[3])
              .toContainEqual(receipt);
          }

          const expectedEntityCount =
            movementCount +
            (winner.kind === "creation" ? 1 : 0);

          await fixture.expectCounts(
            movementCount + 1,
            expectedEntityCount,
            expectedEntityCount,
            movementCount,
          );

          fixture.handler.mockClear();

          for (const creation of creations) {
            creation.handler.mockClear();
          }

          await expect(
            winner.execute(),
          ).resolves.toStrictEqual(
            winner.result,
          );

          expect(fixture.handler)
            .not.toHaveBeenCalled();

          for (const creation of creations) {
            expect(creation.handler)
              .not.toHaveBeenCalled();
          }

          for (
            let index = 0;
            index < executions.length;
            index++
          ) {
            if (index === winningIndex) {
              continue;
            }

            await expect(
              executions[index].execute(),
            ).rejects.toMatchObject({
              code: "VALIDATION_FAILED",
            });
          }

          expect(
            fixture.dependencies.generateEntityId,
          ).not.toHaveBeenCalled();

          expect(
            await readMovementCollections(
              fixture,
            ),
          ).toStrictEqual(committed);
        },
        90000,
      );
    });


    /* =====================================================
       Category movement cross-operation recovery
    ===================================================== */

    describe("Category movement and creation recovery", () => {
      it.each([false, true])(
        "recovers rejected creation after movement releases the destination; reuse operation=%s",
        async (reuseOperation) => {
          const fixture = await createFixture();

          const creation =
            prepareConcurrentCategoryCreation(
              fixture,
            );

          const movementResult = {
            entityId: fixture.entityId,
            version: 2,
            changed: true,
          };

          await expect(
            fixture.execute(),
          ).resolves.toStrictEqual(
            movementResult,
          );

          await expectMovementReservation(
            fixture,
            fixture.destinationDomainId,
            2,
          );

          const occupied =
            await readMovementCollections(
              fixture,
            );

          await expect(
            creation.execute(),
          ).rejects.toMatchObject({
            code: "VALIDATION_FAILED",
          });

          expect(
            (
              await creation
                .categoryReference.get()
            ).exists,
          ).toBe(false);

          expect(
            (
              await creation
                .receiptReference.get()
            ).exists,
          ).toBe(false);

          expect(
            await readMovementCollections(
              fixture,
            ),
          ).toStrictEqual(occupied);

          const returnRequest =
            createMovementRequest(
              fixture,
              fixture.domainId,
              2,
            );

          const returnResult = {
            entityId: fixture.entityId,
            version: 3,
            changed: true,
          };

          await expect(
            fixture.execute(returnRequest),
          ).resolves.toStrictEqual(
            returnResult,
          );

          await expectMovementReservation(
            fixture,
            fixture.domainId,
            3,
          );

          const recovery = reuseOperation
            ? creation
            : prepareConcurrentCategoryCreation(
                fixture,
              );

          await expect(
            recovery.execute(),
          ).resolves.toStrictEqual(
            recovery.result,
          );

          expect(
            (
              await recovery
                .categoryReference.get()
            ).data(),
          ).toStrictEqual(
            recovery.constructed.document,
          );

          expect(
            (
              await recovery
                .reservationReference.get()
            ).data(),
          ).toStrictEqual(
            recovery.reservation,
          );

          expect(
            (
              await recovery
                .receiptReference.get()
            ).data(),
          ).toMatchObject({
            id: recovery.operationId,
            userId: fixture.userId,
            operationType:
              recovery.operationType,
            result: recovery.result,
            completedAt: UPDATED_AT,
          });

          const documents =
            await fixture.readDocuments();

          expect(documents.category)
            .toStrictEqual({
              ...fixture.stored.document,
              domainId: fixture.domainId,
              version: 3,
              updatedAt: UPDATED_AT,
            });

          expect(documents.reservation)
            .toStrictEqual({
              ...fixture.reservation,
              createdAt: UPDATED_AT,
            });

          expect(documents.parent)
            .toStrictEqual(
              fixture.parent.document,
            );

          expect(documents.destinationParent)
            .toStrictEqual(
              fixture.destinationParent.document,
            );

          await fixture.expectCounts(
            2, 2, 2, 3,
          );

          const committed =
            await readMovementCollections(
              fixture,
            );

          fixture.handler.mockClear();
          recovery.handler.mockClear();

          await expect(
            fixture.execute(),
          ).resolves.toStrictEqual(
            movementResult,
          );

          await expect(
            fixture.execute(returnRequest),
          ).resolves.toStrictEqual(
            returnResult,
          );

          await expect(
            recovery.execute(),
          ).resolves.toStrictEqual(
            recovery.result,
          );

          expect(fixture.handler)
            .not.toHaveBeenCalled();

          expect(recovery.handler)
            .not.toHaveBeenCalled();

          if (!reuseOperation) {
            await expect(
              creation.execute(),
            ).rejects.toMatchObject({
              code: "VALIDATION_FAILED",
            });

            expect(
              (
                await creation
                  .categoryReference.get()
              ).exists,
            ).toBe(false);

            expect(
              (
                await creation
                  .receiptReference.get()
              ).exists,
            ).toBe(false);
          }

          expect(
            await readMovementCollections(
              fixture,
            ),
          ).toStrictEqual(committed);
        },
        60000,
      );

      it.each([false, true])(
        "recovers rejected movement after creation releases the destination; reuse operation=%s",
        async (reuseOperation) => {
          const fixture = await createFixture();

          const thirdDomain =
            await seedMovementDomain(
              fixture,
              "Recovery destination",
              2,
            );

          const creation =
            prepareConcurrentCategoryCreation(
              fixture,
            );

          await expect(
            creation.execute(),
          ).resolves.toStrictEqual(
            creation.result,
          );

          const occupied =
            await readMovementCollections(
              fixture,
            );

          await expect(
            fixture.execute(),
          ).rejects.toMatchObject({
            code: "VALIDATION_FAILED",
          });

          expect(
            await readMovementCollections(
              fixture,
            ),
          ).toStrictEqual(occupied);

          expect(
            (
              await fixture.receiptReference.get()
            ).exists,
          ).toBe(false);

          const releaseRequest = {
            operationId:
              `operation-${randomUUID()}`,
            operationType: OPERATION,
            payload: {
              entityId: creation.entityId,
              expectedVersion: 1,
              domainId: thirdDomain.domainId,
            },
          };

          const releaseResult = {
            entityId: creation.entityId,
            version: 2,
            changed: true,
          };

          await expect(
            fixture.execute(releaseRequest),
          ).resolves.toStrictEqual(
            releaseResult,
          );

          expect(
            (
              await fixture
                .destinationReservationReference
                .get()
            ).exists,
          ).toBe(false);

          const releasedIdentity =
            deriveGrowthEntityReservationIdentity({
              kind: "category",
              entity: {
                ...creation.constructed.entity,
                domainId: thirdDomain.domainId,
              },
            });

          const releasedReservationId =
            deriveGrowthOrganizationNameReservationId(
              releasedIdentity,
            );

          const releasedReservationReference =
            fixture.reservations.doc(
              releasedReservationId,
            );

          const expectedReleasedDocument = {
            ...creation.constructed.document,
            domainId: thirdDomain.domainId,
            version: 2,
            updatedAt: UPDATED_AT,
          };

          const expectedReleasedReservation = {
            id: releasedReservationId,
            userId: fixture.userId,
            entityId: creation.entityId,
            scope: releasedIdentity.scope,
            normalizedName:
              releasedIdentity.normalizedName,
            createdAt: UPDATED_AT,
          };

          expect(
            (
              await creation
                .categoryReference.get()
            ).data(),
          ).toStrictEqual(
            expectedReleasedDocument,
          );

          expect(
            (
              await releasedReservationReference
                .get()
            ).data(),
          ).toStrictEqual(
            expectedReleasedReservation,
          );

          const recoveryRequest =
            reuseOperation
              ? fixture.request
              : createMovementRequest(
                  fixture,
                  fixture.destinationDomainId,
                  1,
                );

          const recoveryResult = {
            entityId: fixture.entityId,
            version: 2,
            changed: true,
          };

          await expect(
            fixture.execute(recoveryRequest),
          ).resolves.toStrictEqual(
            recoveryResult,
          );

          await expectMovementReservation(
            fixture,
            fixture.destinationDomainId,
            2,
          );

          expect(
            (
              await creation
                .categoryReference.get()
            ).data(),
          ).toStrictEqual(
            expectedReleasedDocument,
          );

          expect(
            (
              await releasedReservationReference
                .get()
            ).data(),
          ).toStrictEqual(
            expectedReleasedReservation,
          );

          expect(
            (
              await thirdDomain.reference.get()
            ).data(),
          ).toStrictEqual(
            thirdDomain.constructed.document,
          );

          expect(
            (
              await fixture.receipts
                .doc(recoveryRequest.operationId)
                .get()
            ).data(),
          ).toMatchObject({
            id: recoveryRequest.operationId,
            userId: fixture.userId,
            operationType: OPERATION,
            result: recoveryResult,
            completedAt: UPDATED_AT,
          });

          await fixture.expectCounts(
            3, 2, 2, 3,
          );

          const committed =
            await readMovementCollections(
              fixture,
            );

          fixture.handler.mockClear();
          creation.handler.mockClear();

          await expect(
            creation.execute(),
          ).resolves.toStrictEqual(
            creation.result,
          );

          await expect(
            fixture.execute(releaseRequest),
          ).resolves.toStrictEqual(
            releaseResult,
          );

          await expect(
            fixture.execute(recoveryRequest),
          ).resolves.toStrictEqual(
            recoveryResult,
          );

          expect(fixture.handler)
            .not.toHaveBeenCalled();

          expect(creation.handler)
            .not.toHaveBeenCalled();

          if (!reuseOperation) {
            await expect(
              fixture.execute(),
            ).rejects.toMatchObject({
              code: "VERSION_CONFLICT",
            });

            expect(
              (
                await fixture
                  .receiptReference.get()
              ).exists,
            ).toBe(false);
          }

          expect(
            fixture.dependencies.generateEntityId,
          ).not.toHaveBeenCalled();

          expect(
            await readMovementCollections(
              fixture,
            ),
          ).toStrictEqual(committed);
        },
        60000,
      );
    });


    /* =====================================================
       Independent category movement execution helpers
    ===================================================== */

    function prepareIndependentCategoryMovement(
      fixture: CategoryMovementFixture,
      category: {
        entityId: string;
        constructed: typeof fixture.stored;
        reservationReference:
          typeof fixture.reservationReference;
        categoryReference:
          typeof fixture.categoryReference;
      },
      destinationDomainId: string,
    ) {
      assertSafeEnvironment();

      const operationId =
        `operation-${randomUUID()}`;

      const request = {
        operationId,
        operationType: OPERATION,
        payload: {
          entityId: category.entityId,
          expectedVersion: 1,
          domainId: destinationDomainId,
        },
      };

      const identity =
        deriveGrowthEntityReservationIdentity({
          kind: "category",
          entity: {
            ...category.constructed.entity,
            domainId: destinationDomainId,
          },
        });

      const reservationId =
        deriveGrowthOrganizationNameReservationId(
          identity,
        );

      const destinationReference =
        fixture.reservations.doc(reservationId);

      const receiptReference =
        fixture.receipts.doc(operationId);

      const expectedDocument = {
        ...category.constructed.document,
        domainId: destinationDomainId,
        version: 2,
        updatedAt: UPDATED_AT,
      };

      const expectedReservation = {
        id: reservationId,
        userId: fixture.userId,
        entityId: category.entityId,
        scope: identity.scope,
        normalizedName: identity.normalizedName,
        createdAt: UPDATED_AT,
      };

      const result = {
        entityId: category.entityId,
        version: 2,
        changed: true,
      };

      function execute() {
        return fixture.execute(request);
      }

      async function expectCommitted() {
        expect(
          (
            await category.categoryReference.get()
          ).data(),
        ).toStrictEqual(expectedDocument);

        expect(
          (
            await category.reservationReference.get()
          ).exists,
        ).toBe(false);

        expect(
          (
            await destinationReference.get()
          ).data(),
        ).toStrictEqual(expectedReservation);

        expect(
          (
            await receiptReference.get()
          ).data(),
        ).toMatchObject({
          id: operationId,
          userId: fixture.userId,
          operationType: OPERATION,
          result,
          completedAt: UPDATED_AT,
        });
      }

      return {
        entityId: category.entityId,
        operationId,
        request,
        identity,
        reservationId,
        destinationReference,
        receiptReference,
        expectedDocument,
        expectedReservation,
        result,
        execute,
        expectCommitted,
      };
    }

    /* =====================================================
       Independent movements into separate domains
    ===================================================== */

    describe("Independent movements into separate domains", () => {
      it.each([2, 3, 5])(
        "commits all %i independent category movements",
        async (count) => {
          const fixture = await createFixture();

          const movements = [
            prepareIndependentCategoryMovement(
              fixture,
              {
                entityId: fixture.entityId,
                constructed: fixture.stored,
                reservationReference:
                  fixture.reservationReference,
                categoryReference:
                  fixture.categoryReference,
              },
              fixture.destinationDomainId,
            ),
          ];

          for (
            let index = 1;
            index < count;
            index++
          ) {
            const sourceDomain =
              await seedMovementDomain(
                fixture,
                `Independent source ${index}`,
                index * 2,
              );

            const destinationDomain =
              await seedMovementDomain(
                fixture,
                `Independent destination ${index}`,
                index * 2 + 1,
              );

            const category =
              await createCategoryThroughRunner(
                fixture,
                sourceDomain.domainId,
                `Independent category ${index}`,
                CREATED_AT,
              );

            movements.push(
              prepareIndependentCategoryMovement(
                fixture,
                category,
                destinationDomain.domainId,
              ),
            );
          }

          expect(
            new Set(
              movements.map(
                (movement) => movement.entityId,
              ),
            ).size,
          ).toBe(count);

          expect(
            new Set(
              movements.map(
                (movement) =>
                  movement.operationId,
              ),
            ).size,
          ).toBe(count);

          expect(
            new Set(
              movements.map(
                (movement) =>
                  movement.reservationId,
              ),
            ).size,
          ).toBe(count);

          for (const movement of movements) {
            expect(
              (
                await movement
                  .destinationReference.get()
              ).exists,
            ).toBe(false);

            expect(
              (
                await movement
                  .receiptReference.get()
              ).exists,
            ).toBe(false);
          }

          await fixture.expectCounts(
            count * 2,
            count,
            count,
            count - 1,
          );

          const before =
            await readMovementCollections(
              fixture,
            );

          const results = await Promise.all(
            movements.map(
              (movement) =>
                movement.execute(),
            ),
          );

          expect(results).toStrictEqual(
            movements.map(
              (movement) => movement.result,
            ),
          );

          for (const movement of movements) {
            await movement.expectCommitted();
          }

          await fixture.expectCounts(
            count * 2,
            count,
            count,
            count * 2 - 1,
          );

          const committed =
            await readMovementCollections(
              fixture,
            );

          expect(committed[0])
            .toStrictEqual(before[0]);

          for (const receipt of before[3]) {
            expect(committed[3])
              .toContainEqual(receipt);
          }

          const reservations =
            await fixture.reservations.get();

          expect(
            reservations.docs
              .map((document) => document.id)
              .sort(),
          ).toStrictEqual(
            movements
              .map(
                (movement) =>
                  movement.reservationId,
              )
              .sort(),
          );

          fixture.handler.mockClear();

          const replayed = await Promise.all(
            movements.map(
              (movement) =>
                movement.execute(),
            ),
          );

          expect(replayed)
            .toStrictEqual(results);

          expect(fixture.handler)
            .not.toHaveBeenCalled();

          expect(
            fixture.dependencies.generateEntityId,
          ).not.toHaveBeenCalled();

          expect(
            await readMovementCollections(
              fixture,
            ),
          ).toStrictEqual(committed);
        },
        90000,
      );
    });


    /* =====================================================
       Independent movements into a shared destination
    ===================================================== */

    describe("Independent movements into a shared destination", () => {
      describe.each([false, true])(
        "Shared source domain=%s",
        (sharedSource) => {
          it.each([2, 3, 5])(
            "commits all %i movements with distinct names",
            async (count) => {
              const fixture = await createFixture();

              const movements = [
                prepareIndependentCategoryMovement(
                  fixture,
                  {
                    entityId: fixture.entityId,
                    constructed: fixture.stored,
                    reservationReference:
                      fixture.reservationReference,
                    categoryReference:
                      fixture.categoryReference,
                  },
                  fixture.destinationDomainId,
                ),
              ];

              for (
                let index = 1;
                index < count;
                index++
              ) {
                const sourceDomainId = sharedSource
                  ? fixture.domainId
                  : (
                      await seedMovementDomain(
                        fixture,
                        `Shared destination source ${index}`,
                        index + 1,
                      )
                    ).domainId;

                const category =
                  await createCategoryThroughRunner(
                    fixture,
                    sourceDomainId,
                    `Independent category ${index}`,
                    CREATED_AT,
                  );

                movements.push(
                  prepareIndependentCategoryMovement(
                    fixture,
                    category,
                    fixture.destinationDomainId,
                  ),
                );
              }

              const expectedDomainCount =
                sharedSource ? 2 : count + 1;

              expect(
                new Set(
                  movements.map(
                    (movement) => movement.entityId,
                  ),
                ).size,
              ).toBe(count);

              expect(
                new Set(
                  movements.map(
                    (movement) =>
                      movement.operationId,
                  ),
                ).size,
              ).toBe(count);

              expect(
                new Set(
                  movements.map(
                    (movement) =>
                      movement.identity.normalizedName,
                  ),
                ).size,
              ).toBe(count);

              expect(
                new Set(
                  movements.map(
                    (movement) =>
                      movement.reservationId,
                  ),
                ).size,
              ).toBe(count);

              for (const movement of movements) {
                expect(movement.identity.scope)
                  .toStrictEqual({
                    kind: "category",
                    domainId:
                      fixture.destinationDomainId,
                  });

                expect(
                  (
                    await movement
                      .destinationReference.get()
                  ).exists,
                ).toBe(false);

                expect(
                  (
                    await movement
                      .receiptReference.get()
                  ).exists,
                ).toBe(false);
              }

              await fixture.expectCounts(
                expectedDomainCount,
                count,
                count,
                count - 1,
              );

              const before =
                await readMovementCollections(
                  fixture,
                );

              const parentSnapshots =
                await fixture.domains.get();

              const results = await Promise.all(
                movements.map(
                  (movement) =>
                    movement.execute(),
                ),
              );

              expect(results).toStrictEqual(
                movements.map(
                  (movement) => movement.result,
                ),
              );

              for (const movement of movements) {
                await movement.expectCommitted();
              }

              await fixture.expectCounts(
                expectedDomainCount,
                count,
                count,
                count * 2 - 1,
              );

              const committed =
                await readMovementCollections(
                  fixture,
                );

              expect(committed[0])
                .toStrictEqual(before[0]);

              for (
                const parentSnapshot of
                parentSnapshots.docs
              ) {
                const current =
                  await parentSnapshot.ref.get();

                expect(current.data())
                  .toStrictEqual(
                    parentSnapshot.data(),
                  );

                expect(current.updateTime)
                  .toEqual(
                    parentSnapshot.updateTime,
                  );
              }

              for (const receipt of before[3]) {
                expect(committed[3])
                  .toContainEqual(receipt);
              }

              const reservations =
                await fixture.reservations.get();

              expect(
                reservations.docs
                  .map((document) => document.id)
                  .sort(),
              ).toStrictEqual(
                movements
                  .map(
                    (movement) =>
                      movement.reservationId,
                  )
                  .sort(),
              );

              fixture.handler.mockClear();

              const replayed = await Promise.all(
                movements.map(
                  (movement) =>
                    movement.execute(),
                ),
              );

              expect(replayed)
                .toStrictEqual(results);

              expect(fixture.handler)
                .not.toHaveBeenCalled();

              expect(
                fixture.dependencies.generateEntityId,
              ).not.toHaveBeenCalled();

              expect(
                await readMovementCollections(
                  fixture,
                ),
              ).toStrictEqual(committed);
            },
            90000,
          );
        },
      );
    });


    /* =====================================================
       Equivalent names in independent destination scopes
    ===================================================== */

    describe("Equivalent names in independent destination scopes", () => {
      it.each([2, 3, 5])(
        "commits %i movements with equivalent normalized names",
        async (count) => {
          const fixture = await createFixture();

          const movements = [
            prepareIndependentCategoryMovement(
              fixture,
              {
                entityId: fixture.entityId,
                constructed: fixture.stored,
                reservationReference:
                  fixture.reservationReference,
                categoryReference:
                  fixture.categoryReference,
              },
              fixture.destinationDomainId,
            ),
          ];

          const names = [
            "Software development",
            "SOFTWARE DEVELOPMENT",
            "software development",
            "Software Development",
            "sOfTwArE dEvElOpMeNt",
          ];

          for (
            let index = 1;
            index < count;
            index++
          ) {
            const sourceDomain =
              await seedMovementDomain(
                fixture,
                `Equivalent name source ${index}`,
                index * 2,
              );

            const destinationDomain =
              await seedMovementDomain(
                fixture,
                `Equivalent name destination ${index}`,
                index * 2 + 1,
              );

            const category =
              await createCategoryThroughRunner(
                fixture,
                sourceDomain.domainId,
                names[index],
                CREATED_AT,
              );

            movements.push(
              prepareIndependentCategoryMovement(
                fixture,
                category,
                destinationDomain.domainId,
              ),
            );
          }

          expect(
            new Set(
              movements.map(
                (movement) => movement.entityId,
              ),
            ).size,
          ).toBe(count);

          expect(
            new Set(
              movements.map(
                (movement) =>
                  movement.operationId,
              ),
            ).size,
          ).toBe(count);

          expect(
            new Set(
              movements.map(
                (movement) =>
                  movement.identity.normalizedName,
              ),
            ).size,
          ).toBe(1);

          expect(
            new Set(
              movements.map(
                (movement) =>
                  movement.request.payload.domainId,
              ),
            ).size,
          ).toBe(count);

          expect(
            new Set(
              movements.map(
                (movement) =>
                  movement.reservationId,
              ),
            ).size,
          ).toBe(count);

          for (const movement of movements) {
            expect(
              movement.identity.normalizedName,
            ).toBe(
              fixture.identity.normalizedName,
            );

            expect(movement.identity.scope)
              .toStrictEqual({
                kind: "category",
                domainId:
                  movement.request.payload.domainId,
              });

            expect(
              (
                await movement
                  .destinationReference.get()
              ).exists,
            ).toBe(false);

            expect(
              (
                await movement
                  .receiptReference.get()
              ).exists,
            ).toBe(false);
          }

          await fixture.expectCounts(
            count * 2,
            count,
            count,
            count - 1,
          );

          const before =
            await readMovementCollections(
              fixture,
            );

          const parentSnapshots =
            await fixture.domains.get();

          const results = await Promise.all(
            movements.map(
              (movement) =>
                movement.execute(),
            ),
          );

          expect(results).toStrictEqual(
            movements.map(
              (movement) => movement.result,
            ),
          );

          for (const movement of movements) {
            await movement.expectCommitted();
          }

          await fixture.expectCounts(
            count * 2,
            count,
            count,
            count * 2 - 1,
          );

          const committed =
            await readMovementCollections(
              fixture,
            );

          expect(committed[0])
            .toStrictEqual(before[0]);

          for (
            const parentSnapshot of
            parentSnapshots.docs
          ) {
            const current =
              await parentSnapshot.ref.get();

            expect(current.data())
              .toStrictEqual(
                parentSnapshot.data(),
              );

            expect(current.updateTime)
              .toEqual(
                parentSnapshot.updateTime,
              );
          }

          for (const receipt of before[3]) {
            expect(committed[3])
              .toContainEqual(receipt);
          }

          const reservations =
            await fixture.reservations.get();

          expect(
            reservations.docs
              .map((document) => document.id)
              .sort(),
          ).toStrictEqual(
            movements
              .map(
                (movement) =>
                  movement.reservationId,
              )
              .sort(),
          );

          expect(
            new Set(
              reservations.docs.map(
                (document) =>
                  document.data().normalizedName,
              ),
            ).size,
          ).toBe(1);

          fixture.handler.mockClear();

          const replayed = await Promise.all(
            movements.map(
              (movement) =>
                movement.execute(),
            ),
          );

          expect(replayed)
            .toStrictEqual(results);

          expect(fixture.handler)
            .not.toHaveBeenCalled();

          expect(
            fixture.dependencies.generateEntityId,
          ).not.toHaveBeenCalled();

          expect(
            await readMovementCollections(
              fixture,
            ),
          ).toStrictEqual(committed);
        },
        90000,
      );
    });


    /* =====================================================
       Independent opposite-direction category movements
    ===================================================== */

    describe("Independent opposite-direction category movements", () => {
      it.each([
        [1, 1],
        [1, 2],
        [2, 1],
        [2, 2],
        [2, 3],
        [3, 3],
      ])(
        "commits %i forward and %i reverse movements",
        async (forwardCount, reverseCount) => {
          const fixture = await createFixture();

          const totalCount =
            forwardCount + reverseCount;

          const movements = [
            prepareIndependentCategoryMovement(
              fixture,
              {
                entityId: fixture.entityId,
                constructed: fixture.stored,
                reservationReference:
                  fixture.reservationReference,
                categoryReference:
                  fixture.categoryReference,
              },
              fixture.destinationDomainId,
            ),
          ];

          for (
            let index = 1;
            index < forwardCount;
            index++
          ) {
            const category =
              await createCategoryThroughRunner(
                fixture,
                fixture.domainId,
                `Forward category ${index}`,
                CREATED_AT,
              );

            movements.push(
              prepareIndependentCategoryMovement(
                fixture,
                category,
                fixture.destinationDomainId,
              ),
            );
          }

          for (
            let index = 0;
            index < reverseCount;
            index++
          ) {
            const category =
              await createCategoryThroughRunner(
                fixture,
                fixture.destinationDomainId,
                `Reverse category ${index}`,
                CREATED_AT,
              );

            movements.push(
              prepareIndependentCategoryMovement(
                fixture,
                category,
                fixture.domainId,
              ),
            );
          }

          expect(movements)
            .toHaveLength(totalCount);

          expect(
            new Set(
              movements.map(
                (movement) => movement.entityId,
              ),
            ).size,
          ).toBe(totalCount);

          expect(
            new Set(
              movements.map(
                (movement) =>
                  movement.operationId,
              ),
            ).size,
          ).toBe(totalCount);

          expect(
            new Set(
              movements.map(
                (movement) =>
                  movement.identity.normalizedName,
              ),
            ).size,
          ).toBe(totalCount);

          expect(
            new Set(
              movements.map(
                (movement) =>
                  movement.reservationId,
              ),
            ).size,
          ).toBe(totalCount);

          expect(
            movements.filter(
              (movement) =>
                movement.request.payload.domainId ===
                fixture.destinationDomainId,
            ),
          ).toHaveLength(forwardCount);

          expect(
            movements.filter(
              (movement) =>
                movement.request.payload.domainId ===
                fixture.domainId,
            ),
          ).toHaveLength(reverseCount);

          for (const movement of movements) {
            expect(
              (
                await movement
                  .destinationReference.get()
              ).exists,
            ).toBe(false);

            expect(
              (
                await movement
                  .receiptReference.get()
              ).exists,
            ).toBe(false);
          }

          await fixture.expectCounts(
            2,
            totalCount,
            totalCount,
            totalCount - 1,
          );

          const before =
            await readMovementCollections(
              fixture,
            );

          const parentSnapshots =
            await fixture.domains.get();

          const executionOrder = [];

          for (
            let index = 0;
            index < Math.max(
              forwardCount,
              reverseCount,
            );
            index++
          ) {
            if (index < forwardCount) {
              executionOrder.push(
                movements[index],
              );
            }

            if (index < reverseCount) {
              executionOrder.push(
                movements[forwardCount + index],
              );
            }
          }

          expect(executionOrder)
            .toHaveLength(totalCount);

          const results = await Promise.all(
            executionOrder.map(
              (movement) =>
                movement.execute(),
            ),
          );

          expect(results).toStrictEqual(
            executionOrder.map(
              (movement) => movement.result,
            ),
          );

          for (const movement of movements) {
            await movement.expectCommitted();
          }

          await fixture.expectCounts(
            2,
            totalCount,
            totalCount,
            totalCount * 2 - 1,
          );

          const committed =
            await readMovementCollections(
              fixture,
            );

          expect(committed[0])
            .toStrictEqual(before[0]);

          for (
            const parentSnapshot of
            parentSnapshots.docs
          ) {
            const current =
              await parentSnapshot.ref.get();

            expect(current.data())
              .toStrictEqual(
                parentSnapshot.data(),
              );

            expect(current.updateTime)
              .toEqual(
                parentSnapshot.updateTime,
              );
          }

          const categories =
            await fixture.categories.get();

          expect(
            categories.docs.filter(
              (document) =>
                document.data().domainId ===
                fixture.domainId,
            ),
          ).toHaveLength(reverseCount);

          expect(
            categories.docs.filter(
              (document) =>
                document.data().domainId ===
                fixture.destinationDomainId,
            ),
          ).toHaveLength(forwardCount);

          const reservations =
            await fixture.reservations.get();

          expect(
            reservations.docs
              .map((document) => document.id)
              .sort(),
          ).toStrictEqual(
            movements
              .map(
                (movement) =>
                  movement.reservationId,
              )
              .sort(),
          );

          for (const receipt of before[3]) {
            expect(committed[3])
              .toContainEqual(receipt);
          }

          fixture.handler.mockClear();

          const replayed = await Promise.all(
            executionOrder.map(
              (movement) =>
                movement.execute(),
            ),
          );

          expect(replayed)
            .toStrictEqual(results);

          expect(fixture.handler)
            .not.toHaveBeenCalled();

          expect(
            fixture.dependencies.generateEntityId,
          ).not.toHaveBeenCalled();

          expect(
            await readMovementCollections(
              fixture,
            ),
          ).toStrictEqual(committed);
        },
        90000,
      );
    });


    /* =====================================================
       Concurrent no-op movements with distinct operation identifiers
    ===================================================== */

    describe("Concurrent no-op movements with distinct operation identifiers", () => {
      it.each([2, 3, 5, 10])(
        "commits %i independent no-op receipts without rewriting entities",
        async (requestCount) => {
          const fixture = await createFixture({
            sameParent: true,
          });

          const requests = [
            fixture.request,
            ...Array.from(
              { length: requestCount - 1 },
              () =>
                createMovementRequest(
                  fixture,
                  fixture.domainId,
                  1,
                ),
            ),
          ];

          expect(
            new Set(
              requests.map(
                (request) => request.operationId,
              ),
            ).size,
          ).toBe(requestCount);

          const expectedResult = {
            entityId: fixture.entityId,
            version: 1,
            changed: false,
          };

          const protectedReferences = [
            fixture.parentReference,
            fixture.destinationParentReference,
            fixture.categoryReference,
            fixture.reservationReference,
          ];

          const originalSnapshots =
            await database.getAll(
              ...protectedReferences,
            );

          for (const snapshot of originalSnapshots) {
            expect(snapshot.exists).toBe(true);
            expect(snapshot.updateTime).toBeDefined();
          }

          const before =
            await readMovementCollections(
              fixture,
            );

          await fixture.expectCounts(
            2, 1, 1, 0,
          );

          const results = await Promise.all(
            requests.map(
              (request) =>
                fixture.execute(request),
            ),
          );

          expect(results).toStrictEqual(
            requests.map(
              () => expectedResult,
            ),
          );

          const committed =
            await readMovementCollections(
              fixture,
            );

          expect(committed.slice(0, 3))
            .toStrictEqual(
              before.slice(0, 3),
            );

          const committedSnapshots =
            await database.getAll(
              ...protectedReferences,
            );

          for (
            let index = 0;
            index < originalSnapshots.length;
            index++
          ) {
            expect(
              committedSnapshots[index].data(),
            ).toStrictEqual(
              originalSnapshots[index].data(),
            );

            expect(
              committedSnapshots[index].updateTime,
            ).toEqual(
              originalSnapshots[index].updateTime,
            );

            expect(
              committedSnapshots[index].createTime,
            ).toEqual(
              originalSnapshots[index].createTime,
            );
          }

          expect(
            (
              await fixture
                .destinationReservationReference
                .get()
            ).exists,
          ).toBe(false);

          const receiptReferences =
            requests.map(
              (request) =>
                fixture.receipts.doc(
                  request.operationId,
                ),
            );

          const receiptSnapshots =
            await database.getAll(
              ...receiptReferences,
            );

          for (
            let index = 0;
            index < requests.length;
            index++
          ) {
            expect(
              receiptSnapshots[index].data(),
            ).toStrictEqual({
              id: requests[index].operationId,
              userId: fixture.userId,
              schemaVersion:
                fixture.stored.document.schemaVersion,
              operationType: OPERATION,
              requestFingerprint:
                expect.stringMatching(
                  /^[a-f0-9]{64}$/,
                ),
              result: expectedResult,
              completedAt: UPDATED_AT,
            });

            expect(
              receiptSnapshots[index].updateTime,
            ).toBeDefined();
          }

          await fixture.expectCounts(
            2, 1, 1, requestCount,
          );

          expect(
            fixture.dependencies.createTimestamp,
          ).toHaveBeenCalledTimes(
            requestCount,
          );

          expect(
            fixture.dependencies.generateEntityId,
          ).not.toHaveBeenCalled();

          fixture.handler.mockClear();

          const replayed = await Promise.all(
            requests.map(
              (request) =>
                fixture.execute(request),
            ),
          );

          expect(replayed)
            .toStrictEqual(results);

          expect(fixture.handler)
            .not.toHaveBeenCalled();

          const replayedReceiptSnapshots =
            await database.getAll(
              ...receiptReferences,
            );

          for (
            let index = 0;
            index < receiptSnapshots.length;
            index++
          ) {
            expect(
              replayedReceiptSnapshots[index].data(),
            ).toStrictEqual(
              receiptSnapshots[index].data(),
            );

            expect(
              replayedReceiptSnapshots[index].updateTime,
            ).toEqual(
              receiptSnapshots[index].updateTime,
            );

            expect(
              replayedReceiptSnapshots[index].createTime,
            ).toEqual(
              receiptSnapshots[index].createTime,
            );
          }

          const replayedEntitySnapshots =
            await database.getAll(
              ...protectedReferences,
            );

          for (
            let index = 0;
            index < originalSnapshots.length;
            index++
          ) {
            expect(
              replayedEntitySnapshots[index].data(),
            ).toStrictEqual(
              originalSnapshots[index].data(),
            );

            expect(
              replayedEntitySnapshots[index].updateTime,
            ).toEqual(
              originalSnapshots[index].updateTime,
            );
          }

          expect(
            await readMovementCollections(
              fixture,
            ),
          ).toStrictEqual(committed);

          expect(
            fixture.dependencies.generateEntityId,
          ).not.toHaveBeenCalled();

          await fixture.expectCounts(
            2, 1, 1, requestCount,
          );
        },
        90000,
      );
    });


    /* =====================================================
       Concurrent no-op versus changed category movement
    ===================================================== */

    describe("Concurrent no-op versus changed category movement", () => {
      it.each([false, true])(
        "preserves valid version semantics with no-op launched first=%s",
        async (noopFirst) => {
          const fixture = await createFixture();

          const changedRequest =
            fixture.request;

          const noopRequest =
            createMovementRequest(
              fixture,
              fixture.domainId,
              1,
            );

          expect(noopRequest.operationId)
            .not.toBe(
              changedRequest.operationId,
            );

          const changedResult = {
            entityId: fixture.entityId,
            version: 2,
            changed: true,
          };

          const noopResult = {
            entityId: fixture.entityId,
            version: 1,
            changed: false,
          };

          const requests = noopFirst
            ? [noopRequest, changedRequest]
            : [changedRequest, noopRequest];

          const before =
            await readMovementCollections(
              fixture,
            );

          const parentSnapshots =
            await fixture.domains.get();

          const outcomes =
            await Promise.allSettled(
              requests.map(
                (request) =>
                  fixture.execute(request),
              ),
            );

          const changedOutcome =
            outcomes[noopFirst ? 1 : 0];

          const noopOutcome =
            outcomes[noopFirst ? 0 : 1];

          expect(changedOutcome)
            .toStrictEqual({
              status: "fulfilled",
              value: changedResult,
            });

          const noopReceiptReference =
            fixture.receipts.doc(
              noopRequest.operationId,
            );

          const noopSucceeded =
            noopOutcome.status === "fulfilled";

          if (noopSucceeded) {
            expect(noopOutcome)
              .toStrictEqual({
                status: "fulfilled",
                value: noopResult,
              });

            expect(
              (
                await noopReceiptReference.get()
              ).data(),
            ).toStrictEqual({
              id: noopRequest.operationId,
              userId: fixture.userId,
              schemaVersion:
                fixture.stored.document.schemaVersion,
              operationType: OPERATION,
              requestFingerprint:
                expect.stringMatching(
                  /^[a-f0-9]{64}$/,
                ),
              result: noopResult,
              completedAt: UPDATED_AT,
            });
          } else {
            expect(noopOutcome.reason)
              .toMatchObject({
                code: "VERSION_CONFLICT",
              });

            expect(
              (
                await noopReceiptReference.get()
              ).exists,
            ).toBe(false);
          }

          await expectConcurrentMovementWinner(
            fixture,
            fixture.destinationDomainId,
            changedRequest.operationId,
          );

          await fixture.expectCounts(
            2,
            1,
            1,
            noopSucceeded ? 2 : 1,
          );

          const committed =
            await readMovementCollections(
              fixture,
            );

          expect(committed[0])
            .toStrictEqual(before[0]);

          for (
            const parentSnapshot of
            parentSnapshots.docs
          ) {
            const current =
              await parentSnapshot.ref.get();

            expect(current.data())
              .toStrictEqual(
                parentSnapshot.data(),
              );

            expect(current.updateTime)
              .toEqual(
                parentSnapshot.updateTime,
              );
          }

          const committedCategory =
            await fixture.categoryReference.get();

          const committedReservation =
            await fixture
              .destinationReservationReference
              .get();

          const committedReceipts =
            await fixture.receipts.get();

          fixture.handler.mockClear();

          await expect(
            fixture.execute(changedRequest),
          ).resolves.toStrictEqual(
            changedResult,
          );

          expect(fixture.handler)
            .not.toHaveBeenCalled();

          if (noopSucceeded) {
            await expect(
              fixture.execute(noopRequest),
            ).resolves.toStrictEqual(
              noopResult,
            );

            expect(fixture.handler)
              .not.toHaveBeenCalled();
          } else {
            await expect(
              fixture.execute(noopRequest),
            ).rejects.toMatchObject({
              code: "VERSION_CONFLICT",
            });

            expect(fixture.handler)
              .toHaveBeenCalled();

            expect(
              (
                await noopReceiptReference.get()
              ).exists,
            ).toBe(false);
          }

          const currentCategory =
            await fixture.categoryReference.get();

          const currentReservation =
            await fixture
              .destinationReservationReference
              .get();

          expect(currentCategory.updateTime)
            .toEqual(
              committedCategory.updateTime,
            );

          expect(currentReservation.updateTime)
            .toEqual(
              committedReservation.updateTime,
            );

          for (
            const receipt of
            committedReceipts.docs
          ) {
            const current =
              await receipt.ref.get();

            expect(current.data())
              .toStrictEqual(receipt.data());

            expect(current.updateTime)
              .toEqual(receipt.updateTime);
          }

          expect(
            await readMovementCollections(
              fixture,
            ),
          ).toStrictEqual(committed);

          expect(
            fixture.dependencies.generateEntityId,
          ).not.toHaveBeenCalled();
        },
        90000,
      );
    });


    /* =====================================================
       Multiple concurrent no-ops competing with category movement
    ===================================================== */

    describe("Multiple concurrent no-ops competing with category movement", () => {
      describe.each([2, 3, 5])(
        "with %i independent no-op requests",
        (noopCount) => {
          it.each([
            "first",
            "middle",
            "last",
          ] as const)(
            "preserves transaction semantics with changed movement launched %s",
            async (placement) => {
              const fixture = await createFixture();

              const changedRequest =
                fixture.request;

              const noopRequests = Array.from(
                { length: noopCount },
                () =>
                  createMovementRequest(
                    fixture,
                    fixture.domainId,
                    1,
                  ),
              );

              const changedResult = {
                entityId: fixture.entityId,
                version: 2,
                changed: true,
              };

              const noopResult = {
                entityId: fixture.entityId,
                version: 1,
                changed: false,
              };

              const requests = [
                ...noopRequests,
              ];

              const changedIndex =
                placement === "first"
                  ? 0
                  : placement === "middle"
                    ? Math.floor(noopCount / 2)
                    : noopCount;

              requests.splice(
                changedIndex,
                0,
                changedRequest,
              );

              expect(
                new Set(
                  requests.map(
                    (request) =>
                      request.operationId,
                  ),
                ).size,
              ).toBe(noopCount + 1);

              const before =
                await readMovementCollections(
                  fixture,
                );

              const parentSnapshots =
                await fixture.domains.get();

              await fixture.expectCounts(
                2, 1, 1, 0,
              );

              const outcomes =
                await Promise.allSettled(
                  requests.map(
                    (request) =>
                      fixture.execute(request),
                  ),
                );

              expect(outcomes[changedIndex])
                .toStrictEqual({
                  status: "fulfilled",
                  value: changedResult,
                });

              const successfulRequests = [
                {
                  request: changedRequest,
                  result: changedResult,
                },
              ];

              const rejectedRequests:
                typeof noopRequests = [];

              for (
                let index = 0;
                index < requests.length;
                index++
              ) {
                if (index === changedIndex) {
                  continue;
                }

                const request =
                  requests[index];

                const outcome =
                  outcomes[index];

                const receiptReference =
                  fixture.receipts.doc(
                    request.operationId,
                  );

                if (
                  outcome.status ===
                  "fulfilled"
                ) {
                  expect(outcome.value)
                    .toStrictEqual(
                      noopResult,
                    );

                  expect(
                    (
                      await receiptReference.get()
                    ).data(),
                  ).toStrictEqual({
                    id: request.operationId,
                    userId: fixture.userId,
                    schemaVersion:
                      fixture.stored.document
                        .schemaVersion,
                    operationType: OPERATION,
                    requestFingerprint:
                      expect.stringMatching(
                        /^[a-f0-9]{64}$/,
                      ),
                    result: noopResult,
                    completedAt: UPDATED_AT,
                  });

                  successfulRequests.push({
                    request,
                    result: noopResult,
                  });
                } else {
                  expect(outcome.reason)
                    .toMatchObject({
                      code: "VERSION_CONFLICT",
                    });

                  expect(
                    (
                      await receiptReference.get()
                    ).exists,
                  ).toBe(false);

                  rejectedRequests.push(
                    request,
                  );
                }
              }

              expect(
                successfulRequests.length +
                  rejectedRequests.length,
              ).toBe(noopCount + 1);

              await expectConcurrentMovementWinner(
                fixture,
                fixture.destinationDomainId,
                changedRequest.operationId,
              );

              expect(
                (
                  await fixture
                    .reservationReference.get()
                ).exists,
              ).toBe(false);

              await fixture.expectCounts(
                2,
                1,
                1,
                successfulRequests.length,
              );

              const committed =
                await readMovementCollections(
                  fixture,
                );

              expect(committed[0])
                .toStrictEqual(before[0]);

              for (
                const parentSnapshot of
                parentSnapshots.docs
              ) {
                const current =
                  await parentSnapshot.ref.get();

                expect(current.data())
                  .toStrictEqual(
                    parentSnapshot.data(),
                  );

                expect(current.updateTime)
                  .toEqual(
                    parentSnapshot.updateTime,
                  );
              }

              const committedReceipts =
                await fixture.receipts.get();

              expect(
                committedReceipts.docs
                  .map(
                    (document) =>
                      document.id,
                  )
                  .sort(),
              ).toStrictEqual(
                successfulRequests
                  .map(
                    ({ request }) =>
                      request.operationId,
                  )
                  .sort(),
              );

              const protectedReferences = [
                fixture.parentReference,
                fixture.destinationParentReference,
                fixture.categoryReference,
                fixture.destinationReservationReference,
                ...committedReceipts.docs.map(
                  (document) =>
                    document.ref,
                ),
              ];

              const protectedSnapshots =
                await database.getAll(
                  ...protectedReferences,
                );

              fixture.handler.mockClear();

              const replayed =
                await Promise.all(
                  successfulRequests.map(
                    ({ request }) =>
                      fixture.execute(request),
                  ),
                );

              expect(replayed)
                .toStrictEqual(
                  successfulRequests.map(
                    ({ result }) =>
                      result,
                  ),
                );

              expect(fixture.handler)
                .not.toHaveBeenCalled();

              const retried =
                await Promise.allSettled(
                  rejectedRequests.map(
                    (request) =>
                      fixture.execute(request),
                  ),
                );

              for (const outcome of retried) {
                expect(outcome.status)
                  .toBe("rejected");

                if (
                  outcome.status ===
                  "rejected"
                ) {
                  expect(outcome.reason)
                    .toMatchObject({
                      code: "VERSION_CONFLICT",
                    });
                }
              }

              if (
                rejectedRequests.length > 0
              ) {
                expect(fixture.handler)
                  .toHaveBeenCalled();
              }

              for (
                const request of
                rejectedRequests
              ) {
                expect(
                  (
                    await fixture.receipts
                      .doc(request.operationId)
                      .get()
                  ).exists,
                ).toBe(false);
              }

              const finalSnapshots =
                await database.getAll(
                  ...protectedReferences,
                );

              for (
                let index = 0;
                index < protectedSnapshots.length;
                index++
              ) {
                expect(
                  finalSnapshots[index].data(),
                ).toStrictEqual(
                  protectedSnapshots[index].data(),
                );

                expect(
                  finalSnapshots[index].updateTime,
                ).toEqual(
                  protectedSnapshots[index].updateTime,
                );

                expect(
                  finalSnapshots[index].createTime,
                ).toEqual(
                  protectedSnapshots[index].createTime,
                );
              }

              expect(
                await readMovementCollections(
                  fixture,
                ),
              ).toStrictEqual(committed);

              expect(
                fixture.dependencies.generateEntityId,
              ).not.toHaveBeenCalled();

              await fixture.expectCounts(
                2,
                1,
                1,
                successfulRequests.length,
              );
            },
            90000,
          );
        },
      );
    });


    /* =====================================================
       Independent concurrent no-op and changed category movements
    ===================================================== */

    describe("Independent concurrent no-op and changed category movements", () => {
      describe.each([false, true])(
        "with shared source domain=%s",
        (sharedSource) => {
          it.each([
            [1, 1],
            [2, 2],
            [3, 2],
            [2, 3],
          ])(
            "commits %i changed movements and %i no-ops",
            async (changedCount, noopCount) => {
              const fixture = await createFixture();

              const totalCount =
                changedCount + noopCount;

              const movements = [
                prepareIndependentCategoryMovement(
                  fixture,
                  {
                    entityId: fixture.entityId,
                    constructed: fixture.stored,
                    reservationReference:
                      fixture.reservationReference,
                    categoryReference:
                      fixture.categoryReference,
                  },
                  fixture.destinationDomainId,
                ),
              ];

              for (
                let index = 1;
                index < changedCount;
                index++
              ) {
                const domainId = sharedSource
                  ? fixture.domainId
                  : (
                      await seedMovementDomain(
                        fixture,
                        `Mixed movement source ${index}`,
                        index + 1,
                      )
                    ).domainId;

                const category =
                  await createCategoryThroughRunner(
                    fixture,
                    domainId,
                    `Changed category ${index}`,
                    CREATED_AT,
                  );

                movements.push(
                  prepareIndependentCategoryMovement(
                    fixture,
                    category,
                    fixture.destinationDomainId,
                  ),
                );
              }

              const noops = [];

              for (
                let index = 0;
                index < noopCount;
                index++
              ) {
                const domainId = sharedSource
                  ? fixture.domainId
                  : (
                      await seedMovementDomain(
                        fixture,
                        `Mixed no-op source ${index}`,
                        changedCount + index + 1,
                      )
                    ).domainId;

                const category =
                  await createCategoryThroughRunner(
                    fixture,
                    domainId,
                    `Unchanged category ${index}`,
                    CREATED_AT,
                  );

                const operationId =
                  `operation-${randomUUID()}`;

                const request = {
                  operationId,
                  operationType: OPERATION,
                  payload: {
                    entityId: category.entityId,
                    expectedVersion: 1,
                    domainId,
                  },
                };

                const result = {
                  entityId: category.entityId,
                  version: 1,
                  changed: false,
                };

                const receiptReference =
                  fixture.receipts.doc(
                    operationId,
                  );

                noops.push({
                  category,
                  operationId,
                  request,
                  result,
                  receiptReference,
                  execute: () =>
                    fixture.execute(request),
                });
              }

              const operations = [
                ...movements,
                ...noops,
              ];

              expect(operations)
                .toHaveLength(totalCount);

              expect(
                new Set(
                  operations.map(
                    (operation) =>
                      operation.operationId,
                  ),
                ).size,
              ).toBe(totalCount);

              expect(
                new Set(
                  operations.map(
                    (operation) =>
                      operation.request.payload
                        .entityId,
                  ),
                ).size,
              ).toBe(totalCount);

              const expectedDomainCount =
                sharedSource
                  ? 2
                  : totalCount + 1;

              await fixture.expectCounts(
                expectedDomainCount,
                totalCount,
                totalCount,
                totalCount - 1,
              );

              const parentSnapshots =
                await fixture.domains.get();

              const unchangedReferences =
                noops.flatMap(
                  ({ category }) => [
                    category.categoryReference,
                    category.reservationReference,
                  ],
                );

              const unchangedSnapshots =
                await database.getAll(
                  ...unchangedReferences,
                );

              for (
                const snapshot of
                unchangedSnapshots
              ) {
                expect(snapshot.exists)
                  .toBe(true);

                expect(snapshot.updateTime)
                  .toBeDefined();
              }

              const before =
                await readMovementCollections(
                  fixture,
                );

              for (
                const operation of
                operations
              ) {
                expect(
                  (
                    await operation
                      .receiptReference.get()
                  ).exists,
                ).toBe(false);
              }

              const executionOrder = [];

              for (
                let index = 0;
                index < Math.max(
                  changedCount,
                  noopCount,
                );
                index++
              ) {
                if (index < changedCount) {
                  executionOrder.push(
                    movements[index],
                  );
                }

                if (index < noopCount) {
                  executionOrder.push(
                    noops[index],
                  );
                }
              }

              const results =
                await Promise.all(
                  executionOrder.map(
                    (operation) =>
                      operation.execute(),
                  ),
                );

              expect(results)
                .toStrictEqual(
                  executionOrder.map(
                    (operation) =>
                      operation.result,
                  ),
                );

              for (
                const movement of
                movements
              ) {
                await movement.expectCommitted();
              }

              for (const noop of noops) {
                expect(
                  (
                    await noop.category
                      .categoryReference.get()
                  ).data(),
                ).toStrictEqual(
                  noop.category.constructed
                    .document,
                );

                expect(
                  (
                    await noop.category
                      .reservationReference.get()
                  ).data(),
                ).toStrictEqual(
                  noop.category.reservation,
                );

                expect(
                  (
                    await noop.receiptReference
                      .get()
                  ).data(),
                ).toStrictEqual({
                  id: noop.operationId,
                  userId: fixture.userId,
                  schemaVersion:
                    fixture.stored.document
                      .schemaVersion,
                  operationType: OPERATION,
                  requestFingerprint:
                    expect.stringMatching(
                      /^[a-f0-9]{64}$/,
                    ),
                  result: noop.result,
                  completedAt: UPDATED_AT,
                });
              }

              const currentUnchangedSnapshots =
                await database.getAll(
                  ...unchangedReferences,
                );

              for (
                let index = 0;
                index < unchangedSnapshots.length;
                index++
              ) {
                expect(
                  currentUnchangedSnapshots[index]
                    .data(),
                ).toStrictEqual(
                  unchangedSnapshots[index]
                    .data(),
                );

                expect(
                  currentUnchangedSnapshots[index]
                    .updateTime,
                ).toEqual(
                  unchangedSnapshots[index]
                    .updateTime,
                );

                expect(
                  currentUnchangedSnapshots[index]
                    .createTime,
                ).toEqual(
                  unchangedSnapshots[index]
                    .createTime,
                );
              }

              for (
                const parentSnapshot of
                parentSnapshots.docs
              ) {
                const current =
                  await parentSnapshot.ref.get();

                expect(current.data())
                  .toStrictEqual(
                    parentSnapshot.data(),
                  );

                expect(current.updateTime)
                  .toEqual(
                    parentSnapshot.updateTime,
                  );
              }

              const reservations =
                await fixture.reservations.get();

              expect(
                reservations.docs
                  .map(
                    (document) =>
                      document.id,
                  )
                  .sort(),
              ).toStrictEqual(
                [
                  ...movements.map(
                    (movement) =>
                      movement.reservationId,
                  ),
                  ...noops.map(
                    ({ category }) =>
                      category.reservationId,
                  ),
                ].sort(),
              );

              await fixture.expectCounts(
                expectedDomainCount,
                totalCount,
                totalCount,
                totalCount * 2 - 1,
              );

              const committed =
                await readMovementCollections(
                  fixture,
                );

              expect(committed[0])
                .toStrictEqual(before[0]);

              for (
                const receipt of before[3]
              ) {
                expect(committed[3])
                  .toContainEqual(receipt);
              }

              const protectedReferences = [
                ...parentSnapshots.docs.map(
                  (document) =>
                    document.ref,
                ),
                ...unchangedReferences,
                ...movements.map(
                  (movement) =>
                    fixture.categories.doc(
                      movement.entityId,
                    ),
                ),
                ...movements.map(
                  (movement) =>
                    movement.destinationReference,
                ),
                ...(
                  await fixture.receipts.get()
                ).docs.map(
                  (document) =>
                    document.ref,
                ),
              ];

              const committedSnapshots =
                await database.getAll(
                  ...protectedReferences,
                );

              fixture.handler.mockClear();

              const replayed =
                await Promise.all(
                  executionOrder.map(
                    (operation) =>
                      operation.execute(),
                  ),
                );

              expect(replayed)
                .toStrictEqual(results);

              expect(fixture.handler)
                .not.toHaveBeenCalled();

              expect(
                fixture.dependencies.generateEntityId,
              ).not.toHaveBeenCalled();

              const finalSnapshots =
                await database.getAll(
                  ...protectedReferences,
                );

              for (
                let index = 0;
                index < committedSnapshots.length;
                index++
              ) {
                expect(
                  finalSnapshots[index].data(),
                ).toStrictEqual(
                  committedSnapshots[index].data(),
                );

                expect(
                  finalSnapshots[index].updateTime,
                ).toEqual(
                  committedSnapshots[index].updateTime,
                );

                expect(
                  finalSnapshots[index].createTime,
                ).toEqual(
                  committedSnapshots[index].createTime,
                );
              }

              expect(
                await readMovementCollections(
                  fixture,
                ),
              ).toStrictEqual(committed);
            },
            90000,
          );
        },
      );
    });


    /* =====================================================
       Deterministic mixed movement replay and recovery
    ===================================================== */

    describe("Deterministic mixed movement replay and recovery", () => {
      it.each([1, 3, 5])(
        "preserves %i committed no-op receipts after a changed movement",
        async (noopCount) => {
          const fixture = await createFixture();

          const noopRequests = Array.from(
            { length: noopCount },
            () =>
              createMovementRequest(
                fixture,
                fixture.domainId,
                1,
              ),
          );

          const noopResult = {
            entityId: fixture.entityId,
            version: 1,
            changed: false,
          };

          const changedResult = {
            entityId: fixture.entityId,
            version: 2,
            changed: true,
          };

          const originalCategory =
            await fixture.categoryReference.get();

          const originalReservation =
            await fixture.reservationReference.get();

          const results = await Promise.all(
            noopRequests.map(
              (request) =>
                fixture.execute(request),
            ),
          );

          expect(results).toStrictEqual(
            noopRequests.map(
              () => noopResult,
            ),
          );

          expect(
            (
              await fixture.categoryReference.get()
            ).updateTime,
          ).toEqual(
            originalCategory.updateTime,
          );

          expect(
            (
              await fixture.reservationReference.get()
            ).updateTime,
          ).toEqual(
            originalReservation.updateTime,
          );

          await fixture.expectCounts(
            2, 1, 1, noopCount,
          );

          const historicalReceipts =
            await fixture.receipts.get();

          await expect(
            fixture.execute(),
          ).resolves.toStrictEqual(
            changedResult,
          );

          await expectConcurrentMovementWinner(
            fixture,
            fixture.destinationDomainId,
            fixture.operationId,
          );

          await fixture.expectCounts(
            2, 1, 1, noopCount + 1,
          );

          const committed =
            await readMovementCollections(
              fixture,
            );

          fixture.handler.mockClear();

          const replayed = await Promise.all(
            noopRequests.map(
              (request) =>
                fixture.execute(request),
            ),
          );

          expect(replayed)
            .toStrictEqual(results);

          await expect(
            fixture.execute(),
          ).resolves.toStrictEqual(
            changedResult,
          );

          for (const request of noopRequests) {
            const conflictingRequest = {
              ...request,
              payload: {
                ...request.payload,
                expectedVersion: 2,
                domainId:
                  fixture.destinationDomainId,
              },
            };

            await expect(
              fixture.execute(
                conflictingRequest,
              ),
            ).rejects.toMatchObject({
              code: "OPERATION_ID_CONFLICT",
            });
          }

          expect(fixture.handler)
            .not.toHaveBeenCalled();

          for (
            const historicalReceipt of
            historicalReceipts.docs
          ) {
            const current =
              await historicalReceipt.ref.get();

            expect(current.data())
              .toStrictEqual(
                historicalReceipt.data(),
              );

            expect(current.updateTime)
              .toEqual(
                historicalReceipt.updateTime,
              );

            expect(current.createTime)
              .toEqual(
                historicalReceipt.createTime,
              );
          }

          expect(
            await readMovementCollections(
              fixture,
            ),
          ).toStrictEqual(committed);

          expect(
            fixture.dependencies.generateEntityId,
          ).not.toHaveBeenCalled();
        },
        90000,
      );

      describe.each([false, true])(
        "with failed operation identifier reuse=%s",
        (reuseOperationId) => {
          it.each([1, 3, 5])(
            "recovers %i stale no-op requests after a committed movement",
            async (noopCount) => {
              const fixture = await createFixture();

              const staleRequests = Array.from(
                { length: noopCount },
                () =>
                  createMovementRequest(
                    fixture,
                    fixture.domainId,
                    1,
                  ),
              );

              const changedResult = {
                entityId: fixture.entityId,
                version: 2,
                changed: true,
              };

              const recoveredResult = {
                entityId: fixture.entityId,
                version: 2,
                changed: false,
              };

              await expect(
                fixture.execute(),
              ).resolves.toStrictEqual(
                changedResult,
              );

              const afterMovement =
                await readMovementCollections(
                  fixture,
                );

              const rejected =
                await Promise.allSettled(
                  staleRequests.map(
                    (request) =>
                      fixture.execute(request),
                  ),
                );

              for (const outcome of rejected) {
                expect(outcome.status)
                  .toBe("rejected");

                if (
                  outcome.status ===
                  "rejected"
                ) {
                  expect(outcome.reason)
                    .toMatchObject({
                      code: "VERSION_CONFLICT",
                    });
                }
              }

              for (
                const request of staleRequests
              ) {
                expect(
                  (
                    await fixture.receipts
                      .doc(request.operationId)
                      .get()
                  ).exists,
                ).toBe(false);
              }

              expect(
                await readMovementCollections(
                  fixture,
                ),
              ).toStrictEqual(
                afterMovement,
              );

              await fixture.expectCounts(
                2, 1, 1, 1,
              );

              const protectedReferences = [
                fixture.parentReference,
                fixture.destinationParentReference,
                fixture.categoryReference,
                fixture.destinationReservationReference,
                fixture.receiptReference,
              ];

              const protectedSnapshots =
                await database.getAll(
                  ...protectedReferences,
                );

              const recoveredRequests =
                staleRequests.map(
                  (request) => ({
                    ...request,
                    operationId:
                      reuseOperationId
                        ? request.operationId
                        : `operation-${randomUUID()}`,
                    payload: {
                      ...request.payload,
                      expectedVersion: 2,
                      domainId:
                        fixture.destinationDomainId,
                    },
                  }),
                );

              const recovered =
                await Promise.all(
                  recoveredRequests.map(
                    (request) =>
                      fixture.execute(request),
                  ),
                );

              expect(recovered)
                .toStrictEqual(
                  recoveredRequests.map(
                    () => recoveredResult,
                  ),
                );

              for (
                const request of
                recoveredRequests
              ) {
                expect(
                  (
                    await fixture.receipts
                      .doc(request.operationId)
                      .get()
                  ).data(),
                ).toStrictEqual({
                  id: request.operationId,
                  userId: fixture.userId,
                  schemaVersion:
                    fixture.stored.document
                      .schemaVersion,
                  operationType: OPERATION,
                  requestFingerprint:
                    expect.stringMatching(
                      /^[a-f0-9]{64}$/,
                    ),
                  result: recoveredResult,
                  completedAt: UPDATED_AT,
                });
              }

              await fixture.expectCounts(
                2, 1, 1, noopCount + 1,
              );

              const committed =
                await readMovementCollections(
                  fixture,
                );

              expect(committed.slice(0, 3))
                .toStrictEqual(
                  afterMovement.slice(0, 3),
                );

              const committedReceipts =
                await fixture.receipts.get();

              fixture.handler.mockClear();

              await expect(
                fixture.execute(),
              ).resolves.toStrictEqual(
                changedResult,
              );

              const replayed =
                await Promise.all(
                  recoveredRequests.map(
                    (request) =>
                      fixture.execute(request),
                  ),
                );

              expect(replayed)
                .toStrictEqual(recovered);

              expect(fixture.handler)
                .not.toHaveBeenCalled();

              for (
                const request of staleRequests
              ) {
                await expect(
                  fixture.execute(request),
                ).rejects.toMatchObject({
                  code: reuseOperationId
                    ? "OPERATION_ID_CONFLICT"
                    : "VERSION_CONFLICT",
                });

                if (!reuseOperationId) {
                  expect(
                    (
                      await fixture.receipts
                        .doc(request.operationId)
                        .get()
                    ).exists,
                  ).toBe(false);
                }
              }

              if (reuseOperationId) {
                expect(fixture.handler)
                  .not.toHaveBeenCalled();
              } else {
                expect(fixture.handler)
                  .toHaveBeenCalled();
              }

              const finalSnapshots =
                await database.getAll(
                  ...protectedReferences,
                );

              for (
                let index = 0;
                index < protectedSnapshots.length;
                index++
              ) {
                expect(
                  finalSnapshots[index].data(),
                ).toStrictEqual(
                  protectedSnapshots[index].data(),
                );

                expect(
                  finalSnapshots[index].updateTime,
                ).toEqual(
                  protectedSnapshots[index].updateTime,
                );

                expect(
                  finalSnapshots[index].createTime,
                ).toEqual(
                  protectedSnapshots[index].createTime,
                );
              }

              for (
                const receipt of
                committedReceipts.docs
              ) {
                const current =
                  await receipt.ref.get();

                expect(current.data())
                  .toStrictEqual(
                    receipt.data(),
                  );

                expect(current.updateTime)
                  .toEqual(
                    receipt.updateTime,
                  );
              }

              expect(
                await readMovementCollections(
                  fixture,
                ),
              ).toStrictEqual(committed);

              expect(
                fixture.dependencies.generateEntityId,
              ).not.toHaveBeenCalled();

              await fixture.expectCounts(
                2, 1, 1, noopCount + 1,
              );
            },
            90000,
          );
        },
      );
    });


    /* =====================================================
       Category movement rollback verification helpers
    ===================================================== */

    async function captureMovementPersistenceState(
      fixture: CategoryMovementFixture,
    ) {
      assertSafeEnvironment();

      const collections = [
        fixture.domains,
        fixture.categories,
        fixture.reservations,
        fixture.receipts,
      ];

      const snapshots = await Promise.all(
        collections.map(
          (collection) =>
            collection.get(),
        ),
      );

      return snapshots.map(
        (snapshot) =>
          snapshot.docs
            .map((document) => ({
              id: document.id,
              path: document.ref.path,
              data: document.data(),
              createTime:
                document.createTime,
              updateTime:
                document.updateTime,
            }))
            .sort(
              (left, right) =>
                left.path.localeCompare(
                  right.path,
                ),
            ),
      );
    }

    async function expectMovementPersistenceUnchanged(
      fixture: CategoryMovementFixture,
      original: Awaited<
        ReturnType<
          typeof captureMovementPersistenceState
        >
      >,
    ) {
      expect(
        await captureMovementPersistenceState(
          fixture,
        ),
      ).toStrictEqual(original);
    }

    describe("Category movement rollback infrastructure", () => {
      it.each([false, true])(
        "captures complete persistence state with same-parent movement=%s",
        async (sameParent) => {
          const fixture =
            await createFixture({
              sameParent,
            });

          const original =
            await captureMovementPersistenceState(
              fixture,
            );

          expect(
            original.map(
              (collection) =>
                collection.length,
            ),
          ).toStrictEqual([
            2, 1, 1, 0,
          ]);

          expect(
            original[1][0].data,
          ).toStrictEqual(
            fixture.stored.document,
          );

          expect(
            original[2][0].data,
          ).toStrictEqual(
            fixture.reservation,
          );

          for (
            const collection of original
          ) {
            for (
              const document of collection
            ) {
              expect(document.createTime)
                .toBeDefined();

              expect(document.updateTime)
                .toBeDefined();

              expect(document.path)
                .toContain(fixture.userId);
            }
          }

          await expectMovementPersistenceUnchanged(
            fixture,
            original,
          );

          const result =
            await fixture.execute();

          expect(result).toStrictEqual({
            entityId: fixture.entityId,
            version: sameParent ? 1 : 2,
            changed: !sameParent,
          });

          const committed =
            await captureMovementPersistenceState(
              fixture,
            );

          expect(committed)
            .not.toStrictEqual(original);

          expect(committed[0])
            .toStrictEqual(original[0]);

          expect(committed[3])
            .toHaveLength(1);

          expect(committed[3][0].id)
            .toBe(fixture.operationId);

          if (sameParent) {
            expect(
              committed.slice(0, 3),
            ).toStrictEqual(
              original.slice(0, 3),
            );
          } else {
            expect(committed[1])
              .not.toStrictEqual(
                original[1],
              );

            expect(committed[2])
              .not.toStrictEqual(
                original[2],
              );

            expect(
              committed[1][0].createTime,
            ).toEqual(
              original[1][0].createTime,
            );

            expect(
              committed[1][0].data,
            ).toStrictEqual({
              ...fixture.stored.document,
              domainId:
                fixture.destinationDomainId,
              version: 2,
              updatedAt: UPDATED_AT,
            });

            expect(
              committed[2][0].id,
            ).toBe(
              fixture.destinationReservationId,
            );
          }

          await expectMovementPersistenceUnchanged(
            fixture,
            committed,
          );

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        },
        30000,
      );
    });


    /* =====================================================
       Changed category movement atomic rollback
    ===================================================== */

    describe("Changed category movement atomic rollback", () => {
      it.each([1, 2, 5])(
        "preserves original persistence after %i injected handler failures",
        async (failureCount) => {
          const fixture =
            await createFixture();

          const original =
            await captureMovementPersistenceState(
              fixture,
            );

          const expectedResult = {
            entityId: fixture.entityId,
            version: 2,
            changed: true,
          };

          await fixture.expectCounts(
            2, 1, 1, 0,
          );

          for (
            let attempt = 0;
            attempt < failureCount;
            attempt++
          ) {
            const failure = new Error(
              `Injected movement failure ${attempt + 1}`,
            );

            fixture.handler.mockImplementationOnce(
              async (context) => {
                const result =
                  await handleGrowthMoveCategory(
                    context,
                  );

                expect(result)
                  .toStrictEqual(
                    expectedResult,
                  );

                throw failure;
              },
            );

            await expect(
              fixture.execute(),
            ).rejects.toBe(failure);

            await expectMovementPersistenceUnchanged(
              fixture,
              original,
            );

            const documents =
              await fixture.readDocuments();

            expect(documents.category)
              .toStrictEqual(
                fixture.stored.document,
              );

            expect(documents.reservation)
              .toStrictEqual(
                fixture.reservation,
              );

            expect(documents.destinationReservation)
              .toBeUndefined();

            expect(documents.receipt)
              .toBeUndefined();

            expect(documents.parent)
              .toStrictEqual(
                fixture.parent.document,
              );

            expect(documents.destinationParent)
              .toStrictEqual(
                fixture.destinationParent.document,
              );

            await fixture.expectCounts(
              2, 1, 1, 0,
            );
          }

          expect(
            fixture.handler,
          ).toHaveBeenCalledTimes(
            failureCount,
          );

          expect(
            fixture.dependencies.generateEntityId,
          ).not.toHaveBeenCalled();

          await expect(
            fixture.execute(),
          ).resolves.toStrictEqual(
            expectedResult,
          );

          await expectConcurrentMovementWinner(
            fixture,
            fixture.destinationDomainId,
            fixture.operationId,
          );

          expect(
            (
              await fixture.reservationReference.get()
            ).exists,
          ).toBe(false);

          await fixture.expectCounts(
            2, 1, 1, 1,
          );

          expect(
            fixture.handler,
          ).toHaveBeenCalledTimes(
            failureCount + 1,
          );

          expect(
            (
              await fixture.receiptReference.get()
            ).data(),
          ).toStrictEqual({
            id: fixture.operationId,
            userId: fixture.userId,
            schemaVersion:
              fixture.stored.document.schemaVersion,
            operationType: OPERATION,
            requestFingerprint:
              expect.stringMatching(
                /^[a-f0-9]{64}$/,
              ),
            result: expectedResult,
            completedAt: UPDATED_AT,
          });

          const committed =
            await captureMovementPersistenceState(
              fixture,
            );

          expect(committed[0])
            .toStrictEqual(original[0]);

          expect(committed[1][0].createTime)
            .toEqual(
              original[1][0].createTime,
            );

          expect(committed[1][0].data)
            .toStrictEqual({
              ...fixture.stored.document,
              domainId:
                fixture.destinationDomainId,
              version: 2,
              updatedAt: UPDATED_AT,
            });

          fixture.handler.mockClear();

          for (
            let attempt = 0;
            attempt < 3;
            attempt++
          ) {
            await expect(
              fixture.execute(),
            ).resolves.toStrictEqual(
              expectedResult,
            );
          }

          expect(fixture.handler)
            .not.toHaveBeenCalled();

          expect(
            fixture.dependencies.generateEntityId,
          ).not.toHaveBeenCalled();

          await expectMovementPersistenceUnchanged(
            fixture,
            committed,
          );

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        },
        90000,
      );
    });


    /* =====================================================
       Unchanged category movement atomic rollback
    ===================================================== */

    describe("Unchanged category movement atomic rollback", () => {
      it.each([1, 2, 5])(
        "preserves original persistence after %i injected no-op failures",
        async (failureCount) => {
          const fixture =
            await createFixture({
              sameParent: true,
            });

          const original =
            await captureMovementPersistenceState(
              fixture,
            );

          const expectedResult = {
            entityId: fixture.entityId,
            version: 1,
            changed: false,
          };

          await fixture.expectCounts(
            2, 1, 1, 0,
          );

          for (
            let attempt = 0;
            attempt < failureCount;
            attempt++
          ) {
            const failure = new Error(
              `Injected no-op failure ${attempt + 1}`,
            );

            fixture.handler.mockImplementationOnce(
              async (context) => {
                const result =
                  await handleGrowthMoveCategory(
                    context,
                  );

                expect(result)
                  .toStrictEqual(
                    expectedResult,
                  );

                throw failure;
              },
            );

            await expect(
              fixture.execute(),
            ).rejects.toBe(failure);

            await expectMovementPersistenceUnchanged(
              fixture,
              original,
            );

            const documents =
              await fixture.readDocuments();

            expect(documents.category)
              .toStrictEqual(
                fixture.stored.document,
              );

            expect(documents.reservation)
              .toStrictEqual(
                fixture.reservation,
              );

            expect(documents.destinationReservation)
              .toBeUndefined();

            expect(documents.receipt)
              .toBeUndefined();

            expect(documents.parent)
              .toStrictEqual(
                fixture.parent.document,
              );

            expect(documents.destinationParent)
              .toStrictEqual(
                fixture.destinationParent.document,
              );

            await fixture.expectCounts(
              2, 1, 1, 0,
            );
          }

          expect(fixture.handler)
            .toHaveBeenCalledTimes(
              failureCount,
            );

          expect(
            fixture.dependencies.generateEntityId,
          ).not.toHaveBeenCalled();

          await expect(
            fixture.execute(),
          ).resolves.toStrictEqual(
            expectedResult,
          );

          expect(fixture.handler)
            .toHaveBeenCalledTimes(
              failureCount + 1,
            );

          await fixture.expectCounts(
            2, 1, 1, 1,
          );

          expect(
            (
              await fixture.receiptReference.get()
            ).data(),
          ).toStrictEqual({
            id: fixture.operationId,
            userId: fixture.userId,
            schemaVersion:
              fixture.stored.document.schemaVersion,
            operationType: OPERATION,
            requestFingerprint:
              expect.stringMatching(
                /^[a-f0-9]{64}$/,
              ),
            result: expectedResult,
            completedAt: UPDATED_AT,
          });

          const committed =
            await captureMovementPersistenceState(
              fixture,
            );

          expect(
            committed.slice(0, 3),
          ).toStrictEqual(
            original.slice(0, 3),
          );

          expect(committed[3])
            .toHaveLength(1);

          expect(committed[3][0].id)
            .toBe(fixture.operationId);

          fixture.handler.mockClear();

          for (
            let attempt = 0;
            attempt < 3;
            attempt++
          ) {
            await expect(
              fixture.execute(),
            ).resolves.toStrictEqual(
              expectedResult,
            );
          }

          expect(fixture.handler)
            .not.toHaveBeenCalled();

          await expectMovementPersistenceUnchanged(
            fixture,
            committed,
          );

          expect(
            fixture.dependencies.generateEntityId,
          ).not.toHaveBeenCalled();

          await fixture.expectCounts(
            2, 1, 1, 1,
          );
        },
        90000,
      );
    });


    /* =====================================================
       Granular category movement write rollback
    ===================================================== */

    describe("Granular category movement write rollback", () => {
      describe.each([
        "destination-create",
        "source-delete",
        "category-set",
      ] as const)(
        "after staging %s",
        (boundary) => {
          it.each([1, 2, 5])(
            "preserves persistence after %i failures",
            async (failureCount) => {
              const fixture =
                await createFixture();

              const original =
                await captureMovementPersistenceState(
                  fixture,
                );

              const expectedResult = {
                entityId: fixture.entityId,
                version: 2,
                changed: true,
              };

              const expectedWrites = [
                {
                  method: "create",
                  path:
                    fixture
                      .destinationReservationReference
                      .path,
                },
                {
                  method: "delete",
                  path:
                    fixture
                      .reservationReference.path,
                },
                {
                  method: "set",
                  path:
                    fixture
                      .categoryReference.path,
                },
              ];

              const expectedWriteCount =
                boundary === "destination-create"
                  ? 1
                  : boundary === "source-delete"
                    ? 2
                    : 3;

              await fixture.expectCounts(
                2, 1, 1, 0,
              );

              for (
                let attempt = 0;
                attempt < failureCount;
                attempt++
              ) {
                const failure = new Error(
                  `Injected failure after ${boundary}, attempt ${attempt + 1}`,
                );

                const stagedWrites: {
                  method: string;
                  path: string;
                }[] = [];

                fixture.handler.mockImplementationOnce(
                  async (context) => {
                    const transaction =
                      context.transaction;

                    const originalCreate =
                      transaction.create.bind(
                        transaction,
                      );

                    const originalDelete =
                      transaction.delete.bind(
                        transaction,
                      );

                    const originalSet =
                      transaction.set.bind(
                        transaction,
                      );

                    const createSpy =
                      vi.spyOn(
                        transaction,
                        "create",
                      ).mockImplementation(
                        (reference, data) => {
                          const result =
                            originalCreate(
                              reference,
                              data,
                            );

                          stagedWrites.push({
                            method: "create",
                            path: reference.path,
                          });

                          if (
                            boundary ===
                              "destination-create" &&
                            reference.path ===
                              fixture
                                .destinationReservationReference
                                .path
                          ) {
                            throw failure;
                          }

                          return result;
                        },
                      );

                    const deleteSpy =
                      vi.spyOn(
                        transaction,
                        "delete",
                      ).mockImplementation(
                        (
                          reference,
                          precondition,
                        ) => {
                          const result =
                            originalDelete(
                              reference,
                              precondition,
                            );

                          stagedWrites.push({
                            method: "delete",
                            path: reference.path,
                          });

                          if (
                            boundary ===
                              "source-delete" &&
                            reference.path ===
                              fixture
                                .reservationReference
                                .path
                          ) {
                            throw failure;
                          }

                          return result;
                        },
                      );

                    const setSpy =
                      vi.spyOn(
                        transaction,
                        "set",
                      ).mockImplementation(
                        (reference, data) => {
                          const result =
                            originalSet(
                              reference,
                              data,
                            );

                          stagedWrites.push({
                            method: "set",
                            path: reference.path,
                          });

                          if (
                            boundary ===
                              "category-set" &&
                            reference.path ===
                              fixture
                                .categoryReference
                                .path
                          ) {
                            throw failure;
                          }

                          return result;
                        },
                      );

                    try {
                      return await handleGrowthMoveCategory(
                        context,
                      );
                    } finally {
                      setSpy.mockRestore();
                      deleteSpy.mockRestore();
                      createSpy.mockRestore();
                    }
                  },
                );

                await expect(
                  fixture.execute(),
                ).rejects.toBe(failure);

                expect(stagedWrites)
                  .toStrictEqual(
                    expectedWrites.slice(
                      0,
                      expectedWriteCount,
                    ),
                  );

                await expectMovementPersistenceUnchanged(
                  fixture,
                  original,
                );

                expect(
                  (
                    await fixture
                      .destinationReservationReference
                      .get()
                  ).exists,
                ).toBe(false);

                expect(
                  (
                    await fixture
                      .reservationReference
                      .get()
                  ).data(),
                ).toStrictEqual(
                  fixture.reservation,
                );

                expect(
                  (
                    await fixture
                      .categoryReference
                      .get()
                  ).data(),
                ).toStrictEqual(
                  fixture.stored.document,
                );

                expect(
                  (
                    await fixture
                      .receiptReference
                      .get()
                  ).exists,
                ).toBe(false);

                await fixture.expectCounts(
                  2, 1, 1, 0,
                );
              }

              expect(fixture.handler)
                .toHaveBeenCalledTimes(
                  failureCount,
                );

              await expect(
                fixture.execute(),
              ).resolves.toStrictEqual(
                expectedResult,
              );

              await expectConcurrentMovementWinner(
                fixture,
                fixture.destinationDomainId,
                fixture.operationId,
              );

              expect(
                (
                  await fixture
                    .reservationReference
                    .get()
                ).exists,
              ).toBe(false);

              expect(
                (
                  await fixture
                    .receiptReference
                    .get()
                ).data(),
              ).toStrictEqual({
                id: fixture.operationId,
                userId: fixture.userId,
                schemaVersion:
                  fixture.stored.document
                    .schemaVersion,
                operationType: OPERATION,
                requestFingerprint:
                  expect.stringMatching(
                    /^[a-f0-9]{64}$/,
                  ),
                result: expectedResult,
                completedAt: UPDATED_AT,
              });

              await fixture.expectCounts(
                2, 1, 1, 1,
              );

              expect(fixture.handler)
                .toHaveBeenCalledTimes(
                  failureCount + 1,
                );

              const committed =
                await captureMovementPersistenceState(
                  fixture,
                );

              expect(committed[0])
                .toStrictEqual(original[0]);

              expect(
                committed[1][0].createTime,
              ).toEqual(
                original[1][0].createTime,
              );

              fixture.handler.mockClear();

              for (
                let attempt = 0;
                attempt < 3;
                attempt++
              ) {
                await expect(
                  fixture.execute(),
                ).resolves.toStrictEqual(
                  expectedResult,
                );
              }

              expect(fixture.handler)
                .not.toHaveBeenCalled();

              expect(
                fixture.dependencies
                  .generateEntityId,
              ).not.toHaveBeenCalled();

              await expectMovementPersistenceUnchanged(
                fixture,
                committed,
              );

              await fixture.expectCounts(
                2, 1, 1, 1,
              );
            },
            90000,
          );
        },
      );
    });


    /* =====================================================
       Category movement receipt creation rollback
    ===================================================== */

    describe("Category movement receipt creation rollback", () => {
      describe.each([false, true])(
        "with same-parent movement=%s",
        (sameParent) => {
          describe.each([
            "before-receipt-create",
            "after-receipt-create",
          ] as const)(
            "at boundary %s",
            (boundary) => {
              it.each([1, 2, 5])(
                "preserves persistence after %i receipt failures",
                async (failureCount) => {
                  const fixture =
                    await createFixture({
                      sameParent,
                    });

                  const original =
                    await captureMovementPersistenceState(
                      fixture,
                    );

                  const expectedResult = {
                    entityId: fixture.entityId,
                    version: sameParent ? 1 : 2,
                    changed: !sameParent,
                  };

                  const expectedReceipt = {
                    id: fixture.operationId,
                    userId: fixture.userId,
                    schemaVersion:
                      fixture.stored.document
                        .schemaVersion,
                    operationType: OPERATION,
                    requestFingerprint:
                      expect.stringMatching(
                        /^[a-f0-9]{64}$/,
                      ),
                    result: expectedResult,
                    completedAt: UPDATED_AT,
                  };

                  await fixture.expectCounts(
                    2, 1, 1, 0,
                  );

                  for (
                    let attempt = 0;
                    attempt < failureCount;
                    attempt++
                  ) {
                    const failure = new Error(
                      `Injected receipt failure at ${boundary}, attempt ${attempt + 1}`,
                    );

                    const stagedWrites: {
                      method: string;
                      path: string;
                    }[] = [];

                    const restorations:
                      (() => void)[] = [];

                    let receiptAttempts = 0;

                    let handlerCompleted = false;

                    let attemptedReceipt:
                      unknown;

                    fixture.handler.mockImplementationOnce(
                      async (context) => {
                        const transaction =
                          context.transaction;

                        const originalCreate =
                          transaction.create.bind(
                            transaction,
                          );

                        const originalDelete =
                          transaction.delete.bind(
                            transaction,
                          );

                        const originalSet =
                          transaction.set.bind(
                            transaction,
                          );

                        const createSpy =
                          vi.spyOn(
                            transaction,
                            "create",
                          ).mockImplementation(
                            (reference, data) => {
                              const isReceipt =
                                reference.path ===
                                fixture
                                  .receiptReference
                                  .path;

                              if (isReceipt) {
                                receiptAttempts++;

                                attemptedReceipt =
                                  data;

                                expect(
                                  handlerCompleted,
                                ).toBe(true);

                                if (
                                  boundary ===
                                  "before-receipt-create"
                                ) {
                                  throw failure;
                                }
                              }

                              const result =
                                originalCreate(
                                  reference,
                                  data,
                                );

                              stagedWrites.push({
                                method: "create",
                                path: reference.path,
                              });

                              if (
                                isReceipt &&
                                boundary ===
                                  "after-receipt-create"
                              ) {
                                throw failure;
                              }

                              return result;
                            },
                          );

                        restorations.push(
                          () =>
                            createSpy.mockRestore(),
                        );

                        const deleteSpy =
                          vi.spyOn(
                            transaction,
                            "delete",
                          ).mockImplementation(
                            (
                              reference,
                              precondition,
                            ) => {
                              const result =
                                originalDelete(
                                  reference,
                                  precondition,
                                );

                              stagedWrites.push({
                                method: "delete",
                                path: reference.path,
                              });

                              return result;
                            },
                          );

                        restorations.push(
                          () =>
                            deleteSpy.mockRestore(),
                        );

                        const setSpy =
                          vi.spyOn(
                            transaction,
                            "set",
                          ).mockImplementation(
                            (reference, data) => {
                              const result =
                                originalSet(
                                  reference,
                                  data,
                                );

                              stagedWrites.push({
                                method: "set",
                                path: reference.path,
                              });

                              return result;
                            },
                          );

                        restorations.push(
                          () =>
                            setSpy.mockRestore(),
                        );

                        const result =
                          await handleGrowthMoveCategory(
                            context,
                          );

                        expect(result)
                          .toStrictEqual(
                            expectedResult,
                          );

                        handlerCompleted = true;

                        return result;
                      },
                    );

                    try {
                      await expect(
                        fixture.execute(),
                      ).rejects.toBe(failure);
                    } finally {
                      for (
                        const restore of
                        restorations.reverse()
                      ) {
                        restore();
                      }
                    }

                    expect(handlerCompleted)
                      .toBe(true);

                    expect(receiptAttempts)
                      .toBe(1);

                    expect(attemptedReceipt)
                      .toStrictEqual(
                        expectedReceipt,
                      );

                    const expectedWrites =
                      sameParent
                        ? []
                        : [
                            {
                              method: "create",
                              path:
                                fixture
                                  .destinationReservationReference
                                  .path,
                            },
                            {
                              method: "delete",
                              path:
                                fixture
                                  .reservationReference
                                  .path,
                            },
                            {
                              method: "set",
                              path:
                                fixture
                                  .categoryReference
                                  .path,
                            },
                          ];

                    if (
                      boundary ===
                      "after-receipt-create"
                    ) {
                      expectedWrites.push({
                        method: "create",
                        path:
                          fixture
                            .receiptReference.path,
                      });
                    }

                    expect(stagedWrites)
                      .toStrictEqual(
                        expectedWrites,
                      );

                    await expectMovementPersistenceUnchanged(
                      fixture,
                      original,
                    );

                    const documents =
                      await fixture.readDocuments();

                    expect(documents.category)
                      .toStrictEqual(
                        fixture.stored.document,
                      );

                    expect(documents.reservation)
                      .toStrictEqual(
                        fixture.reservation,
                      );

                    expect(
                      documents.destinationReservation,
                    ).toBeUndefined();

                    expect(documents.receipt)
                      .toBeUndefined();

                    await fixture.expectCounts(
                      2, 1, 1, 0,
                    );
                  }

                  expect(fixture.handler)
                    .toHaveBeenCalledTimes(
                      failureCount,
                    );

                  expect(
                    fixture.dependencies
                      .generateEntityId,
                  ).not.toHaveBeenCalled();

                  await expect(
                    fixture.execute(),
                  ).resolves.toStrictEqual(
                    expectedResult,
                  );

                  expect(fixture.handler)
                    .toHaveBeenCalledTimes(
                      failureCount + 1,
                    );

                  expect(
                    (
                      await fixture
                        .receiptReference.get()
                    ).data(),
                  ).toStrictEqual(
                    expectedReceipt,
                  );

                  await fixture.expectCounts(
                    2, 1, 1, 1,
                  );

                  const committed =
                    await captureMovementPersistenceState(
                      fixture,
                    );

                  expect(committed[0])
                    .toStrictEqual(original[0]);

                  if (sameParent) {
                    expect(
                      committed.slice(0, 3),
                    ).toStrictEqual(
                      original.slice(0, 3),
                    );
                  } else {
                    await expectConcurrentMovementWinner(
                      fixture,
                      fixture.destinationDomainId,
                      fixture.operationId,
                    );

                    expect(
                      (
                        await fixture
                          .reservationReference
                          .get()
                      ).exists,
                    ).toBe(false);

                    expect(
                      committed[1][0].createTime,
                    ).toEqual(
                      original[1][0].createTime,
                    );
                  }

                  expect(committed[3])
                    .toHaveLength(1);

                  expect(committed[3][0].id)
                    .toBe(fixture.operationId);

                  fixture.handler.mockClear();

                  for (
                    let attempt = 0;
                    attempt < 3;
                    attempt++
                  ) {
                    await expect(
                      fixture.execute(),
                    ).resolves.toStrictEqual(
                      expectedResult,
                    );
                  }

                  expect(fixture.handler)
                    .not.toHaveBeenCalled();

                  expect(
                    fixture.dependencies
                      .generateEntityId,
                  ).not.toHaveBeenCalled();

                  await expectMovementPersistenceUnchanged(
                    fixture,
                    committed,
                  );

                  await fixture.expectCounts(
                    2, 1, 1, 1,
                  );
                },
                90000,
              );
            },
          );
        },
      );
    });


    /* =====================================================
       Category movement invalid result rollback
    ===================================================== */

    describe("Category movement invalid result rollback", () => {
      describe.each([false, true])(
        "with same-parent movement=%s",
        (sameParent) => {
          it.each([
            "unrelated-entity",
            "empty-entity",
            "numeric-entity",
            "inconsistent-version",
            "skipped-version",
            "zero-version",
            "fractional-version",
            "string-version",
            "inverted-changed",
            "string-changed",
            "numeric-changed",
            "missing-entity",
            "missing-version",
            "missing-changed",
            "null-result",
            "array-result",
            "unexpected-property",
            "unexpected-parent",
            "unexpected-metadata",
            "unexpected-undefined-property",
            "whitespace-entity",
            "slash-entity",
            "reserved-entity",
            "dot-entity",
            "negative-version",
            "infinite-version",
            "nan-version",
            "undefined-result",
          ] as const)(
            "rolls back after returning %s",
            async (corruption) => {
              const fixture =
                await createFixture({
                  sameParent,
                });

              const original =
                await captureMovementPersistenceState(
                  fixture,
                );

              const expectedResult = {
                entityId: fixture.entityId,
                version: sameParent ? 1 : 2,
                changed: !sameParent,
              };

              const {
                entityId,
                version,
                changed,
              } = expectedResult;

              const invalidResults: Record<
                typeof corruption,
                unknown
              > = {
                "unrelated-entity": {
                  ...expectedResult,
                  entityId:
                    `category-${randomUUID()}`,
                },

                "empty-entity": {
                  ...expectedResult,
                  entityId: "",
                },

                "numeric-entity": {
                  ...expectedResult,
                  entityId: 123,
                },

                "inconsistent-version": {
                  ...expectedResult,
                  version: sameParent ? 2 : 1,
                },

                "skipped-version": {
                  ...expectedResult,
                  version: version + 2,
                },

                "zero-version": {
                  ...expectedResult,
                  version: 0,
                },

                "fractional-version": {
                  ...expectedResult,
                  version: 1.5,
                },

                "string-version": {
                  ...expectedResult,
                  version: String(version),
                },

                "inverted-changed": {
                  ...expectedResult,
                  changed: !changed,
                },

                "string-changed": {
                  ...expectedResult,
                  changed: String(changed),
                },

                "numeric-changed": {
                  ...expectedResult,
                  changed: changed ? 1 : 0,
                },

                "missing-entity": {
                  version,
                  changed,
                },

                "missing-version": {
                  entityId,
                  changed,
                },

                "missing-changed": {
                  entityId,
                  version,
                },

                "null-result": null,

                "array-result": [
                  expectedResult,
                ],

                "unexpected-property": {
                  ...expectedResult,
                  unexpected: true,
                },

                "unexpected-parent": {
                  ...expectedResult,
                  domainId:
                    fixture.destinationDomainId,
                },

                "unexpected-metadata": {
                  ...expectedResult,
                  updatedAt: UPDATED_AT,
                  userId: fixture.userId,
                },

                "unexpected-undefined-property": {
                  ...expectedResult,
                  unexpected: undefined,
                },

                "whitespace-entity": {
                  ...expectedResult,
                  entityId: ` ${entityId} `,
                },

                "slash-entity": {
                  ...expectedResult,
                  entityId: "invalid/entity",
                },

                "reserved-entity": {
                  ...expectedResult,
                  entityId: "__reserved__",
                },

                "dot-entity": {
                  ...expectedResult,
                  entityId: "..",
                },

                "negative-version": {
                  ...expectedResult,
                  version: -1,
                },

                "infinite-version": {
                  ...expectedResult,
                  version: Infinity,
                },

                "nan-version": {
                  ...expectedResult,
                  version: NaN,
                },

                "undefined-result": undefined,
              };

              const stagedWrites: {
                method: string;
                path: string;
              }[] = [];

              const restorations:
                (() => void)[] = [];

              let handlerCompleted = false;

              let receiptAttempts = 0;

              fixture.handler.mockImplementationOnce(
                async (context) => {
                  const transaction =
                    context.transaction;

                  const originalCreate =
                    transaction.create.bind(
                      transaction,
                    );

                  const originalDelete =
                    transaction.delete.bind(
                      transaction,
                    );

                  const originalSet =
                    transaction.set.bind(
                      transaction,
                    );

                  const createSpy =
                    vi.spyOn(
                      transaction,
                      "create",
                    ).mockImplementation(
                      (reference, data) => {
                        if (
                          reference.path ===
                          fixture.receiptReference.path
                        ) {
                          receiptAttempts++;
                        }

                        const result =
                          originalCreate(
                            reference,
                            data,
                          );

                        stagedWrites.push({
                          method: "create",
                          path: reference.path,
                        });

                        return result;
                      },
                    );

                  restorations.push(
                    () => createSpy.mockRestore(),
                  );

                  const deleteSpy =
                    vi.spyOn(
                      transaction,
                      "delete",
                    ).mockImplementation(
                      (reference, precondition) => {
                        const result =
                          originalDelete(
                            reference,
                            precondition,
                          );

                        stagedWrites.push({
                          method: "delete",
                          path: reference.path,
                        });

                        return result;
                      },
                    );

                  restorations.push(
                    () => deleteSpy.mockRestore(),
                  );

                  const setSpy =
                    vi.spyOn(
                      transaction,
                      "set",
                    ).mockImplementation(
                      (reference, data) => {
                        const result =
                          originalSet(
                            reference,
                            data,
                          );

                        stagedWrites.push({
                          method: "set",
                          path: reference.path,
                        });

                        return result;
                      },
                    );

                  restorations.push(
                    () => setSpy.mockRestore(),
                  );

                  const result =
                    await handleGrowthMoveCategory(
                      context,
                    );

                  expect(result)
                    .toStrictEqual(
                      expectedResult,
                    );

                  handlerCompleted = true;

                  return invalidResults[
                    corruption
                  ] as typeof result;
                },
              );

              try {
                await expect(
                  fixture.execute(),
                ).rejects.toMatchObject({
                  code: "INTEGRITY_ERROR",
                });
              } finally {
                for (
                  const restore of
                  restorations.reverse()
                ) {
                  restore();
                }
              }

              expect(handlerCompleted)
                .toBe(true);

              expect(receiptAttempts)
                .toBe(0);

              expect(stagedWrites)
                .toStrictEqual(
                  sameParent
                    ? []
                    : [
                        {
                          method: "create",
                          path:
                            fixture
                              .destinationReservationReference
                              .path,
                        },
                        {
                          method: "delete",
                          path:
                            fixture
                              .reservationReference
                              .path,
                        },
                        {
                          method: "set",
                          path:
                            fixture
                              .categoryReference
                              .path,
                        },
                      ],
                );

              await expectMovementPersistenceUnchanged(
                fixture,
                original,
              );

              const documents =
                await fixture.readDocuments();

              expect(documents.category)
                .toStrictEqual(
                  fixture.stored.document,
                );

              expect(documents.reservation)
                .toStrictEqual(
                  fixture.reservation,
                );

              expect(
                documents.destinationReservation,
              ).toBeUndefined();

              expect(documents.receipt)
                .toBeUndefined();

              await fixture.expectCounts(
                2, 1, 1, 0,
              );

              expect(fixture.handler)
                .toHaveBeenCalledTimes(1);

              await expect(
                fixture.execute(),
              ).resolves.toStrictEqual(
                expectedResult,
              );

              expect(fixture.handler)
                .toHaveBeenCalledTimes(2);

              expect(
                (
                  await fixture.receiptReference.get()
                ).data(),
              ).toStrictEqual({
                id: fixture.operationId,
                userId: fixture.userId,
                schemaVersion:
                  fixture.stored.document
                    .schemaVersion,
                operationType: OPERATION,
                requestFingerprint:
                  expect.stringMatching(
                    /^[a-f0-9]{64}$/,
                  ),
                result: expectedResult,
                completedAt: UPDATED_AT,
              });

              const committed =
                await captureMovementPersistenceState(
                  fixture,
                );

              expect(committed[0])
                .toStrictEqual(original[0]);

              if (sameParent) {
                expect(
                  committed.slice(0, 3),
                ).toStrictEqual(
                  original.slice(0, 3),
                );
              } else {
                await expectConcurrentMovementWinner(
                  fixture,
                  fixture.destinationDomainId,
                  fixture.operationId,
                );

                expect(
                  committed[1][0].createTime,
                ).toEqual(
                  original[1][0].createTime,
                );
              }

              await fixture.expectCounts(
                2, 1, 1, 1,
              );

              fixture.handler.mockClear();

              for (
                let attempt = 0;
                attempt < 3;
                attempt++
              ) {
                await expect(
                  fixture.execute(),
                ).resolves.toStrictEqual(
                  expectedResult,
                );
              }

              expect(fixture.handler)
                .not.toHaveBeenCalled();

              expect(
                fixture.dependencies.generateEntityId,
              ).not.toHaveBeenCalled();

              await expectMovementPersistenceUnchanged(
                fixture,
                committed,
              );

              await fixture.expectCounts(
                2, 1, 1, 1,
              );
            },
            90000,
          );
        },
      );
    });


    /* =====================================================
       Populated category hierarchy atomic rollback
    ===================================================== */

    describe("Populated category hierarchy atomic rollback", () => {
      describe.each([false, true])(
        "with same-parent movement=%s",
        (sameParent) => {
          describe.each([
            "handler-completion",
            "receipt-staging",
            "invalid-result",
          ] as const)(
            "at failure boundary %s",
            (boundary) => {
              it.each([1, 3])(
                "preserves the populated hierarchy after %i failures",
                async (failureCount) => {
                  const fixture =
                    await createFixture({
                      sameParent,
                    });

                  const independentDomain =
                    await seedMovementDomain(
                      fixture,
                      "Independent development",
                      2,
                    );

                  const sourceCategory =
                    await createCategoryThroughRunner(
                      fixture,
                      fixture.domainId,
                      "Unrelated source category",
                      CREATED_AT,
                    );

                  const destinationCategory =
                    await createCategoryThroughRunner(
                      fixture,
                      fixture.destinationDomainId,
                      "Unrelated destination category",
                      CREATED_AT,
                    );

                  const independentCategory =
                    await createCategoryThroughRunner(
                      fixture,
                      independentDomain.domainId,
                      "Unrelated independent category",
                      CREATED_AT,
                    );

                  const movingDescendants = [
                    await createSubcategoryThroughRunner(
                      fixture,
                      {
                        name: "Active descendant A",
                        order: 0,
                      },
                    ),

                    await createSubcategoryThroughRunner(
                      fixture,
                      {
                        name: "Active descendant B",
                        order: 1,
                      },
                    ),

                    await createSubcategoryThroughRunner(
                      fixture,
                      {
                        name: "Archived descendant C",
                        order: 2,
                        archived: true,
                      },
                    ),
                  ];

                  const unrelatedDescendants = [
                    await createSubcategoryThroughRunner(
                      fixture,
                      {
                        categoryId:
                          sourceCategory.entityId,
                        name: "Unrelated descendant",
                      },
                    ),

                    await createSubcategoryThroughRunner(
                      fixture,
                      {
                        categoryId:
                          destinationCategory.entityId,
                        name: "Unrelated descendant",
                        archived: true,
                      },
                    ),

                    await createSubcategoryThroughRunner(
                      fixture,
                      {
                        categoryId:
                          independentCategory.entityId,
                        name: "Unrelated descendant",
                      },
                    ),
                  ];

                  const allDescendants = [
                    ...movingDescendants,
                    ...unrelatedDescendants,
                  ];

                  await fixture.expectCounts(
                    3, 10, 10, 9,
                  );

                  const original =
                    await captureMovementPersistenceState(
                      fixture,
                    );

                  const originalDescendants =
                    await Promise.all(
                      allDescendants.map(
                        readDescendantDocuments,
                      ),
                    );

                  const expectedResult = {
                    entityId: fixture.entityId,
                    version: sameParent ? 1 : 2,
                    changed: !sameParent,
                  };

                  async function expectHierarchies(
                    moved: boolean,
                  ) {
                    const expectedDomainId =
                      moved && !sameParent
                        ? fixture.destinationDomainId
                        : fixture.domainId;

                    const expectedVersion =
                      moved && !sameParent
                        ? 2
                        : 1;

                    for (
                      const descendant of
                      movingDescendants
                    ) {
                      const hierarchy =
                        await resolveDescendantHierarchy(
                          fixture,
                          descendant,
                        );

                      expect(
                        hierarchy.domain.entity.id,
                      ).toBe(expectedDomainId);

                      expect(
                        hierarchy.category.entity.id,
                      ).toBe(fixture.entityId);

                      expect(
                        hierarchy.category.entity.version,
                      ).toBe(expectedVersion);

                      expect(
                        hierarchy.subcategory.entity.id,
                      ).toBe(descendant.entityId);

                      expect(
                        hierarchy.subcategory.entity
                          .categoryId,
                      ).toBe(fixture.entityId);
                    }

                    const expectedUnrelatedDomains = [
                      fixture.domainId,
                      fixture.destinationDomainId,
                      independentDomain.domainId,
                    ];

                    const expectedUnrelatedCategories = [
                      sourceCategory.entityId,
                      destinationCategory.entityId,
                      independentCategory.entityId,
                    ];

                    for (
                      let index = 0;
                      index < unrelatedDescendants.length;
                      index++
                    ) {
                      const hierarchy =
                        await resolveDescendantHierarchy(
                          fixture,
                          unrelatedDescendants[index],
                        );

                      expect(
                        hierarchy.domain.entity.id,
                      ).toBe(
                        expectedUnrelatedDomains[index],
                      );

                      expect(
                        hierarchy.category.entity.id,
                      ).toBe(
                        expectedUnrelatedCategories[index],
                      );

                      expect(
                        hierarchy.category.entity.version,
                      ).toBe(1);

                      expect(
                        hierarchy.subcategory.entity.id,
                      ).toBe(
                        unrelatedDescendants[index]
                          .entityId,
                      );
                    }
                  }

                  await expectHierarchies(false);

                  for (
                    let attempt = 0;
                    attempt < failureCount;
                    attempt++
                  ) {
                    const failure = new Error(
                      `Populated hierarchy failure at ${boundary}, attempt ${attempt + 1}`,
                    );

                    const restorations:
                      (() => void)[] = [];

                    let handlerCompleted = false;

                    let receiptAttempts = 0;

                    let receiptStaged = false;

                    fixture.handler.mockImplementationOnce(
                      async (context) => {
                        const transaction =
                          context.transaction;

                        const originalCreate =
                          transaction.create.bind(
                            transaction,
                          );

                        const createSpy =
                          vi.spyOn(
                            transaction,
                            "create",
                          ).mockImplementation(
                            (reference, data) => {
                              const isReceipt =
                                reference.path ===
                                fixture.receiptReference
                                  .path;

                              if (isReceipt) {
                                receiptAttempts++;

                                expect(
                                  handlerCompleted,
                                ).toBe(true);
                              }

                              const result =
                                originalCreate(
                                  reference,
                                  data,
                                );

                              if (isReceipt) {
                                receiptStaged = true;

                                if (
                                  boundary ===
                                  "receipt-staging"
                                ) {
                                  throw failure;
                                }
                              }

                              return result;
                            },
                          );

                        restorations.push(
                          () =>
                            createSpy.mockRestore(),
                        );

                        const result =
                          await handleGrowthMoveCategory(
                            context,
                          );

                        expect(result)
                          .toStrictEqual(
                            expectedResult,
                          );

                        handlerCompleted = true;

                        if (
                          boundary ===
                          "handler-completion"
                        ) {
                          throw failure;
                        }

                        if (
                          boundary ===
                          "invalid-result"
                        ) {
                          return {
                            ...result,
                            version:
                              result.version + 10,
                          };
                        }

                        return result;
                      },
                    );

                    try {
                      if (
                        boundary ===
                        "invalid-result"
                      ) {
                        await expect(
                          fixture.execute(),
                        ).rejects.toMatchObject({
                          code: "INTEGRITY_ERROR",
                        });
                      } else {
                        await expect(
                          fixture.execute(),
                        ).rejects.toBe(failure);
                      }
                    } finally {
                      for (
                        const restore of
                        restorations.reverse()
                      ) {
                        restore();
                      }
                    }

                    expect(handlerCompleted)
                      .toBe(true);

                    expect(receiptAttempts)
                      .toBe(
                        boundary === "receipt-staging"
                          ? 1
                          : 0,
                      );

                    expect(receiptStaged)
                      .toBe(
                        boundary === "receipt-staging",
                      );

                    await expectMovementPersistenceUnchanged(
                      fixture,
                      original,
                    );

                    expect(
                      await Promise.all(
                        allDescendants.map(
                          readDescendantDocuments,
                        ),
                      ),
                    ).toStrictEqual(
                      originalDescendants,
                    );

                    expect(
                      (
                        await fixture
                          .receiptReference.get()
                      ).exists,
                    ).toBe(false);

                    expect(
                      (
                        await fixture
                          .destinationReservationReference
                          .get()
                      ).exists,
                    ).toBe(false);

                    await fixture.expectCounts(
                      3, 10, 10, 9,
                    );

                    await expectHierarchies(false);
                  }

                  expect(fixture.handler)
                    .toHaveBeenCalledTimes(
                      failureCount,
                    );

                  await expect(
                    fixture.execute(),
                  ).resolves.toStrictEqual(
                    expectedResult,
                  );

                  expect(fixture.handler)
                    .toHaveBeenCalledTimes(
                      failureCount + 1,
                    );

                  const committed =
                    await captureMovementPersistenceState(
                      fixture,
                    );

                  expect(committed[0])
                    .toStrictEqual(original[0]);

                  if (sameParent) {
                    expect(
                      committed.slice(0, 3),
                    ).toStrictEqual(
                      original.slice(0, 3),
                    );
                  } else {
                    expect(
                      committed[1].filter(
                        (document) =>
                          document.id !==
                          fixture.entityId,
                      ),
                    ).toStrictEqual(
                      original[1].filter(
                        (document) =>
                          document.id !==
                          fixture.entityId,
                      ),
                    );

                    expect(
                      committed[2].filter(
                        (document) =>
                          document.id !==
                          fixture.destinationReservationId,
                      ),
                    ).toStrictEqual(
                      original[2].filter(
                        (document) =>
                          document.id !==
                          fixture.reservationId,
                      ),
                    );

                    const originalCategory =
                      original[1].find(
                        (document) =>
                          document.id ===
                          fixture.entityId,
                      );

                    const committedCategory =
                      committed[1].find(
                        (document) =>
                          document.id ===
                          fixture.entityId,
                      );

                    expect(originalCategory)
                      .toBeDefined();

                    expect(committedCategory)
                      .toBeDefined();

                    expect(
                      committedCategory?.createTime,
                    ).toEqual(
                      originalCategory?.createTime,
                    );

                    await expectMovementReservation(
                      fixture,
                      fixture.destinationDomainId,
                      2,
                    );
                  }

                  expect(
                    committed[3].filter(
                      (document) =>
                        document.id !==
                        fixture.operationId,
                    ),
                  ).toStrictEqual(original[3]);

                  expect(
                    (
                      await fixture.receiptReference.get()
                    ).data(),
                  ).toStrictEqual({
                    id: fixture.operationId,
                    userId: fixture.userId,
                    schemaVersion:
                      fixture.stored.document
                        .schemaVersion,
                    operationType: OPERATION,
                    requestFingerprint:
                      expect.stringMatching(
                        /^[a-f0-9]{64}$/,
                      ),
                    result: expectedResult,
                    completedAt: UPDATED_AT,
                  });

                  expect(
                    await Promise.all(
                      allDescendants.map(
                        readDescendantDocuments,
                      ),
                    ),
                  ).toStrictEqual(
                    originalDescendants,
                  );

                  await fixture.expectCounts(
                    3, 10, 10, 10,
                  );

                  await expectHierarchies(true);

                  fixture.handler.mockClear();

                  for (
                    let attempt = 0;
                    attempt < 3;
                    attempt++
                  ) {
                    await expect(
                      fixture.execute(),
                    ).resolves.toStrictEqual(
                      expectedResult,
                    );
                  }

                  expect(fixture.handler)
                    .not.toHaveBeenCalled();

                  expect(
                    fixture.dependencies.generateEntityId,
                  ).not.toHaveBeenCalled();

                  await expectMovementPersistenceUnchanged(
                    fixture,
                    committed,
                  );

                  await expectHierarchies(true);

                  await fixture.expectCounts(
                    3, 10, 10, 10,
                  );
                },
                90000,
              );
            },
          );
        },
      );
    });


    /* =====================================================
       Cross-user category movement reference isolation
    ===================================================== */

    describe("Cross-user category movement reference isolation", () => {
      describe.each([false, true])(
        "with same-parent fixture=%s",
        (sameParent) => {
          describe.each([false, true])(
            "with reversed execution identity=%s",
            (reverseUsers) => {
              it.each([
                "foreign-target",
                "foreign-destination",
                "foreign-persisted-parent",
              ] as const)(
                "rejects %s without modifying either user",
                async (scenario) => {
                  const first =
                    await createFixture({
                      sameParent,
                    });

                  const second =
                    await createFixture({
                      sameParent,
                    });

                  const actor =
                    reverseUsers ? second : first;

                  const foreign =
                    reverseUsers ? first : second;

                  expect(actor.userId)
                    .not.toBe(foreign.userId);

                  expect(actor.entityId)
                    .not.toBe(foreign.entityId);

                  expect(actor.domainId)
                    .not.toBe(foreign.domainId);

                  expect(actor.destinationDomainId)
                    .not.toBe(
                      foreign.destinationDomainId,
                    );

                  let request = {
                    ...actor.request,
                    payload: {
                      ...actor.request.payload,
                    },
                  };

                  let expectedCode: string;

                  switch (scenario) {
                    case "foreign-target": {
                      request = {
                        ...request,
                        payload: {
                          ...request.payload,
                          entityId: foreign.entityId,
                        },
                      };

                      expectedCode = "NOT_FOUND";

                      expect(
                        (
                          await actor.categories
                            .doc(foreign.entityId)
                            .get()
                        ).exists,
                      ).toBe(false);

                      expect(
                        (
                          await foreign.categoryReference
                            .get()
                        ).exists,
                      ).toBe(true);

                      break;
                    }

                    case "foreign-destination": {
                      request = {
                        ...request,
                        payload: {
                          ...request.payload,
                          domainId:
                            foreign.destinationDomainId,
                        },
                      };

                      expectedCode =
                        "REFERENCE_NOT_FOUND";

                      expect(
                        (
                          await actor.domains
                            .doc(
                              foreign.destinationDomainId,
                            )
                            .get()
                        ).exists,
                      ).toBe(false);

                      expect(
                        (
                          await foreign
                            .destinationParentReference
                            .get()
                        ).exists,
                      ).toBe(true);

                      break;
                    }

                    case "foreign-persisted-parent": {
                      await actor.categoryReference
                        .update({
                          domainId: foreign.domainId,
                        });

                      expectedCode = "INTEGRITY_ERROR";

                      expect(
                        (
                          await actor.domains
                            .doc(foreign.domainId)
                            .get()
                        ).exists,
                      ).toBe(false);

                      expect(
                        (
                          await foreign.parentReference
                            .get()
                        ).exists,
                      ).toBe(true);

                      break;
                    }
                  }

                  const originalActor =
                    await captureMovementPersistenceState(
                      actor,
                    );

                  const originalForeign =
                    await captureMovementPersistenceState(
                      foreign,
                    );

                  await actor.expectCounts(
                    2, 1, 1, 0,
                  );

                  await foreign.expectCounts(
                    2, 1, 1, 0,
                  );

                  for (
                    let attempt = 0;
                    attempt < 3;
                    attempt++
                  ) {
                    await expect(
                      actor.execute(request),
                    ).rejects.toMatchObject({
                      code: expectedCode,
                    });

                    await expectMovementPersistenceUnchanged(
                      actor,
                      originalActor,
                    );

                    await expectMovementPersistenceUnchanged(
                      foreign,
                      originalForeign,
                    );

                    expect(
                      (
                        await actor.receiptReference
                          .get()
                      ).exists,
                    ).toBe(false);

                    expect(
                      (
                        await foreign.receiptReference
                          .get()
                      ).exists,
                    ).toBe(false);

                    await actor.expectCounts(
                      2, 1, 1, 0,
                    );

                    await foreign.expectCounts(
                      2, 1, 1, 0,
                    );
                  }

                  expect(actor.handler)
                    .toHaveBeenCalledTimes(3);

                  expect(foreign.handler)
                    .not.toHaveBeenCalled();

                  expect(
                    actor.dependencies.generateEntityId,
                  ).not.toHaveBeenCalled();

                  expect(
                    foreign.dependencies.generateEntityId,
                  ).not.toHaveBeenCalled();

                  const foreignResult = {
                    entityId: foreign.entityId,
                    version: sameParent ? 1 : 2,
                    changed: !sameParent,
                  };

                  await expect(
                    foreign.execute(),
                  ).resolves.toStrictEqual(
                    foreignResult,
                  );

                  expect(foreign.handler)
                    .toHaveBeenCalledTimes(1);

                  await expectMovementPersistenceUnchanged(
                    actor,
                    originalActor,
                  );

                  if (sameParent) {
                    const committedForeign =
                      await captureMovementPersistenceState(
                        foreign,
                      );

                    expect(
                      committedForeign.slice(0, 3),
                    ).toStrictEqual(
                      originalForeign.slice(0, 3),
                    );
                  } else {
                    await expectConcurrentMovementWinner(
                      foreign,
                      foreign.destinationDomainId,
                      foreign.operationId,
                    );
                  }

                  expect(
                    (
                      await foreign.receiptReference
                        .get()
                    ).data(),
                  ).toStrictEqual({
                    id: foreign.operationId,
                    userId: foreign.userId,
                    schemaVersion:
                      foreign.stored.document
                        .schemaVersion,
                    operationType: OPERATION,
                    requestFingerprint:
                      expect.stringMatching(
                        /^[a-f0-9]{64}$/,
                      ),
                    result: foreignResult,
                    completedAt: UPDATED_AT,
                  });

                  const committedForeign =
                    await captureMovementPersistenceState(
                      foreign,
                    );

                  await expect(
                    actor.execute(request),
                  ).rejects.toMatchObject({
                    code: expectedCode,
                  });

                  expect(actor.handler)
                    .toHaveBeenCalledTimes(4);

                  await expectMovementPersistenceUnchanged(
                    actor,
                    originalActor,
                  );

                  await expectMovementPersistenceUnchanged(
                    foreign,
                    committedForeign,
                  );

                  foreign.handler.mockClear();

                  for (
                    let attempt = 0;
                    attempt < 3;
                    attempt++
                  ) {
                    await expect(
                      foreign.execute(),
                    ).resolves.toStrictEqual(
                      foreignResult,
                    );
                  }

                  expect(foreign.handler)
                    .not.toHaveBeenCalled();

                  await expectMovementPersistenceUnchanged(
                    actor,
                    originalActor,
                  );

                  await expectMovementPersistenceUnchanged(
                    foreign,
                    committedForeign,
                  );

                  await actor.expectCounts(
                    2, 1, 1, 0,
                  );

                  await foreign.expectCounts(
                    2, 1, 1, 1,
                  );
                },
                90000,
              );
            },
          );
        },
      );
    });


    /* =====================================================
       Identical identifier movement fixtures
    ===================================================== */

    async function createSharedIdentifierFixtures(
      options: {
        firstSameParent?: boolean;
        secondSameParent?: boolean;
      } = {},
    ) {
      assertSafeEnvironment();

      const first = await createFixture({
        sameParent: options.firstSameParent,
      });

      const second = await createFixture({
        sameParent: options.secondSameParent,
        domainId: first.domainId,
        destinationDomainId:
          first.destinationDomainId,
        entityId: first.entityId,
        operationId: first.operationId,
      });

      expect(first.userId)
        .not.toBe(second.userId);

      expect(first.domainId)
        .toBe(second.domainId);

      expect(first.destinationDomainId)
        .toBe(second.destinationDomainId);

      expect(first.entityId)
        .toBe(second.entityId);

      expect(first.operationId)
        .toBe(second.operationId);

      expect(first.identity)
        .toStrictEqual(second.identity);

      expect(first.destinationIdentity)
        .toStrictEqual(
          second.destinationIdentity,
        );

      expect(first.reservationId)
        .toBe(second.reservationId);

      expect(first.destinationReservationId)
        .toBe(second.destinationReservationId);

      const referencePairs = [
        [
          first.parentReference,
          second.parentReference,
        ],
        [
          first.destinationParentReference,
          second.destinationParentReference,
        ],
        [
          first.categoryReference,
          second.categoryReference,
        ],
        [
          first.reservationReference,
          second.reservationReference,
        ],
        [
          first.destinationReservationReference,
          second.destinationReservationReference,
        ],
        [
          first.receiptReference,
          second.receiptReference,
        ],
      ];

      for (
        const [firstReference, secondReference]
        of referencePairs
      ) {
        expect(firstReference.id)
          .toBe(secondReference.id);

        expect(firstReference.path)
          .not.toBe(secondReference.path);

        expect(firstReference.path)
          .toContain(
            `/${first.userId}/`,
          );

        expect(secondReference.path)
          .toContain(
            `/${second.userId}/`,
          );
      }

      return {
        first,
        second,
      };
    }

    describe("Identical identifier movement fixtures", () => {
      describe.each([false, true])(
        "with first same-parent movement=%s",
        (firstSameParent) => {
          it.each([false, true])(
            "establishes independent persistence with second same-parent movement=%s",
            async (secondSameParent) => {
              const { first, second } =
                await createSharedIdentifierFixtures({
                  firstSameParent,
                  secondSameParent,
                });

              for (const fixture of [first, second]) {
                expect(
                  await fixture.readDocuments(),
                ).toStrictEqual({
                  parent:
                    fixture.parent.document,

                  destinationParent:
                    fixture.destinationParent
                      .document,

                  category:
                    fixture.stored.document,

                  reservation:
                    fixture.reservation,

                  destinationReservation:
                    undefined,

                  receipt:
                    undefined,
                });

                expect(
                  fixture.parent.document.userId,
                ).toBe(fixture.userId);

                expect(
                  fixture.destinationParent
                    .document.userId,
                ).toBe(fixture.userId);

                expect(
                  fixture.stored.document.userId,
                ).toBe(fixture.userId);

                expect(
                  fixture.reservation.userId,
                ).toBe(fixture.userId);

                await fixture.expectCounts(
                  2, 1, 1, 0,
                );

                expect(fixture.handler)
                  .not.toHaveBeenCalled();

                expect(
                  fixture.dependencies
                    .generateEntityId,
                ).not.toHaveBeenCalled();
              }

              expect(first.request).toStrictEqual({
                operationId: first.operationId,
                operationType: OPERATION,
                payload: {
                  entityId: first.entityId,
                  expectedVersion: 1,
                  domainId: firstSameParent
                    ? first.domainId
                    : first.destinationDomainId,
                },
              });

              expect(second.request).toStrictEqual({
                operationId: second.operationId,
                operationType: OPERATION,
                payload: {
                  entityId: second.entityId,
                  expectedVersion: 1,
                  domainId: secondSameParent
                    ? second.domainId
                    : second.destinationDomainId,
                },
              });

              if (
                firstSameParent === secondSameParent
              ) {
                expect(first.request)
                  .toStrictEqual(second.request);
              } else {
                expect(first.request)
                  .not.toStrictEqual(second.request);
              }

              const firstState =
                await captureMovementPersistenceState(
                  first,
                );

              const secondState =
                await captureMovementPersistenceState(
                  second,
                );

              expect(
                firstState.map(
                  (collection) =>
                    collection.length,
                ),
              ).toStrictEqual([2, 1, 1, 0]);

              expect(
                secondState.map(
                  (collection) =>
                    collection.length,
                ),
              ).toStrictEqual([2, 1, 1, 0]);

              for (
                let index = 0;
                index < firstState.length;
                index++
              ) {
                const firstCollection =
                  firstState[index];

                const secondCollection =
                  secondState[index];

                expect(
                  firstCollection.map(
                    (document) => document.id,
                  ),
                ).toStrictEqual(
                  secondCollection.map(
                    (document) => document.id,
                  ),
                );

                for (
                  let documentIndex = 0;
                  documentIndex <
                    firstCollection.length;
                  documentIndex++
                ) {
                  const firstDocument =
                    firstCollection[documentIndex];

                  const secondDocument =
                    secondCollection[documentIndex];

                  expect(firstDocument.path)
                    .not.toBe(secondDocument.path);

                  expect(firstDocument.data)
                    .toMatchObject({
                      userId: first.userId,
                    });

                  expect(secondDocument.data)
                    .toMatchObject({
                      userId: second.userId,
                    });

                  expect(firstDocument.createTime)
                    .toBeDefined();

                  expect(secondDocument.createTime)
                    .toBeDefined();

                  expect(firstDocument.updateTime)
                    .toBeDefined();

                  expect(secondDocument.updateTime)
                    .toBeDefined();
                }
              }

              await expectMovementPersistenceUnchanged(
                first,
                firstState,
              );

              await expectMovementPersistenceUnchanged(
                second,
                secondState,
              );
            },
            30000,
          );
        },
      );
    });


    /* =====================================================
       Sequential identical identifier movement isolation
    ===================================================== */

    async function expectIsolatedMovementCommit(
      fixture: CategoryMovementFixture,
      original: Awaited<
        ReturnType<typeof captureMovementPersistenceState>
      >,
      sameParent: boolean,
    ) {
      const expectedResult = {
        entityId: fixture.entityId,
        version: sameParent ? 1 : 2,
        changed: !sameParent,
      };

      const committed =
        await captureMovementPersistenceState(
          fixture,
        );

      expect(committed[0])
        .toStrictEqual(original[0]);

      if (sameParent) {
        expect(committed.slice(0, 3))
          .toStrictEqual(original.slice(0, 3));

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual({
          parent: fixture.parent.document,

          destinationParent:
            fixture.destinationParent.document,

          category: fixture.stored.document,

          reservation: fixture.reservation,

          destinationReservation: undefined,

          receipt: {
            id: fixture.operationId,
            userId: fixture.userId,
            schemaVersion:
              fixture.stored.document.schemaVersion,
            operationType: OPERATION,
            requestFingerprint:
              expect.stringMatching(
                /^[a-f0-9]{64}$/,
              ),
            result: expectedResult,
            completedAt: UPDATED_AT,
          },
        });
      } else {
        await expectConcurrentMovementWinner(
          fixture,
          fixture.destinationDomainId,
          fixture.operationId,
        );

        await expectMovementReservation(
          fixture,
          fixture.destinationDomainId,
          2,
        );

        expect(
          committed[1][0].createTime,
        ).toEqual(
          original[1][0].createTime,
        );

        expect(
          committed[1][0].data,
        ).toStrictEqual({
          ...fixture.stored.document,
          domainId: fixture.destinationDomainId,
          version: 2,
          updatedAt: UPDATED_AT,
        });

        expect(
          committed[2][0].id,
        ).toBe(
          fixture.destinationReservationId,
        );

        expect(
          committed[2][0].data,
        ).toStrictEqual({
          id: fixture.destinationReservationId,
          userId: fixture.userId,
          entityId: fixture.entityId,
          scope: fixture.destinationIdentity.scope,
          normalizedName:
            fixture.destinationIdentity.normalizedName,
          createdAt: UPDATED_AT,
        });

        expect(
          (
            await fixture.reservationReference.get()
          ).exists,
        ).toBe(false);
      }

      expect(committed[3])
        .toHaveLength(1);

      expect(committed[3][0].id)
        .toBe(fixture.operationId);

      expect(committed[3][0].data)
        .toStrictEqual({
          id: fixture.operationId,
          userId: fixture.userId,
          schemaVersion:
            fixture.stored.document.schemaVersion,
          operationType: OPERATION,
          requestFingerprint:
            expect.stringMatching(
              /^[a-f0-9]{64}$/,
            ),
          result: expectedResult,
          completedAt: UPDATED_AT,
        });

      expect(committed[3][0].createTime)
        .toBeDefined();

      expect(committed[3][0].updateTime)
        .toBeDefined();

      for (const collection of committed) {
        for (const document of collection) {
          expect(document.path)
            .toContain(
              `/${fixture.userId}/`,
            );

          expect(document.data)
            .toMatchObject({
              userId: fixture.userId,
            });
        }
      }

      await fixture.expectCounts(
        2, 1, 1, 1,
      );

      return {
        result: expectedResult,
        committed,
      };
    }

    describe("Sequential identical identifier movement isolation", () => {
      describe.each([false, true])(
        "with first same-parent movement=%s",
        (firstSameParent) => {
          describe.each([false, true])(
            "with second same-parent movement=%s",
            (secondSameParent) => {
              it.each([false, true])(
                "preserves independent persistence with reversed execution order=%s",
                async (reverseOrder) => {
                  const { first, second } =
                    await createSharedIdentifierFixtures({
                      firstSameParent,
                      secondSameParent,
                    });

                  const firstOriginal =
                    await captureMovementPersistenceState(
                      first,
                    );

                  const secondOriginal =
                    await captureMovementPersistenceState(
                      second,
                    );

                  const executions = [
                    {
                      fixture: first,
                      original: firstOriginal,
                      sameParent: firstSameParent,
                    },
                    {
                      fixture: second,
                      original: secondOriginal,
                      sameParent: secondSameParent,
                    },
                  ];

                  if (reverseOrder) {
                    executions.reverse();
                  }

                  const initial = executions[0];
                  const subsequent = executions[1];

                  const initialResult = {
                    entityId:
                      initial.fixture.entityId,
                    version:
                      initial.sameParent ? 1 : 2,
                    changed:
                      !initial.sameParent,
                  };

                  const subsequentResult = {
                    entityId:
                      subsequent.fixture.entityId,
                    version:
                      subsequent.sameParent ? 1 : 2,
                    changed:
                      !subsequent.sameParent,
                  };

                  await expect(
                    initial.fixture.execute(),
                  ).resolves.toStrictEqual(
                    initialResult,
                  );

                  expect(initial.fixture.handler)
                    .toHaveBeenCalledTimes(1);

                  expect(subsequent.fixture.handler)
                    .not.toHaveBeenCalled();

                  const initialCommit =
                    await expectIsolatedMovementCommit(
                      initial.fixture,
                      initial.original,
                      initial.sameParent,
                    );

                  await expectMovementPersistenceUnchanged(
                    subsequent.fixture,
                    subsequent.original,
                  );

                  await subsequent.fixture.expectCounts(
                    2, 1, 1, 0,
                  );

                  expect(
                    (
                      await subsequent.fixture
                        .receiptReference.get()
                    ).exists,
                  ).toBe(false);

                  expect(
                    (
                      await subsequent.fixture
                        .destinationReservationReference
                        .get()
                    ).exists,
                  ).toBe(false);

                  await expect(
                    subsequent.fixture.execute(),
                  ).resolves.toStrictEqual(
                    subsequentResult,
                  );

                  expect(subsequent.fixture.handler)
                    .toHaveBeenCalledTimes(1);

                  expect(initial.fixture.handler)
                    .toHaveBeenCalledTimes(1);

                  const subsequentCommit =
                    await expectIsolatedMovementCommit(
                      subsequent.fixture,
                      subsequent.original,
                      subsequent.sameParent,
                    );

                  await expectMovementPersistenceUnchanged(
                    initial.fixture,
                    initialCommit.committed,
                  );

                  expect(
                    initialCommit.committed[3][0].id,
                  ).toBe(
                    subsequentCommit.committed[3][0].id,
                  );

                  expect(
                    initialCommit.committed[3][0].path,
                  ).not.toBe(
                    subsequentCommit.committed[3][0].path,
                  );

                  const firstDocuments =
                    await first.readDocuments();

                  const secondDocuments =
                    await second.readDocuments();

                  expect(firstDocuments.category)
                    .toMatchObject({
                      id: first.entityId,
                      userId: first.userId,
                      domainId: firstSameParent
                        ? first.domainId
                        : first.destinationDomainId,
                      version: firstSameParent ? 1 : 2,
                    });

                  expect(secondDocuments.category)
                    .toMatchObject({
                      id: second.entityId,
                      userId: second.userId,
                      domainId: secondSameParent
                        ? second.domainId
                        : second.destinationDomainId,
                      version: secondSameParent ? 1 : 2,
                    });

                  for (
                    const execution of executions
                  ) {
                    const { fixture } = execution;

                    expect(
                      fixture.dependencies
                        .generateEntityId,
                    ).not.toHaveBeenCalled();

                    await fixture.expectCounts(
                      2, 1, 1, 1,
                    );
                  }

                  await expectMovementPersistenceUnchanged(
                    initial.fixture,
                    initialCommit.committed,
                  );

                  await expectMovementPersistenceUnchanged(
                    subsequent.fixture,
                    subsequentCommit.committed,
                  );
                },
                60000,
              );
            },
          );
        },
      );
    });


    /* =====================================================
       Cross-user destination reservation conflict isolation
    ===================================================== */

    describe("Cross-user destination reservation conflict isolation", () => {
      describe.each([false, true])(
        "with archived destination holder=%s",
        (archived) => {
          describe.each([false, true])(
            "with reversed blocked user=%s",
            (reverseUsers) => {
              it.each([false, true])(
                "isolates destination conflicts with successful movement first=%s",
                async (successFirst) => {
                  const { first, second } =
                    await createSharedIdentifierFixtures();

                  const blocked =
                    reverseUsers ? second : first;

                  const available =
                    reverseUsers ? first : second;

                  await seedDestinationHolder(
                    blocked,
                    {
                      archived,
                    },
                  );

                  expect(
                    blocked.destinationReservationId,
                  ).toBe(
                    available.destinationReservationId,
                  );

                  expect(
                    blocked.destinationReservationReference
                      .path,
                  ).not.toBe(
                    available.destinationReservationReference
                      .path,
                  );

                  const occupiedReservation =
                    await blocked
                      .destinationReservationReference
                      .get();

                  expect(
                    occupiedReservation.exists,
                  ).toBe(true);

                  expect(
                    occupiedReservation.data(),
                  ).toMatchObject({
                    id:
                      blocked.destinationReservationId,
                    userId: blocked.userId,
                    scope:
                      blocked.destinationIdentity.scope,
                    normalizedName:
                      blocked.destinationIdentity
                        .normalizedName,
                  });

                  expect(
                    (
                      await available
                        .destinationReservationReference
                        .get()
                    ).exists,
                  ).toBe(false);

                  const blockedOriginal =
                    await captureMovementPersistenceState(
                      blocked,
                    );

                  const availableOriginal =
                    await captureMovementPersistenceState(
                      available,
                    );

                  await blocked.expectCounts(
                    2, 2, 2, 0,
                  );

                  await available.expectCounts(
                    2, 1, 1, 0,
                  );

                  const expectedResult = {
                    entityId: available.entityId,
                    version: 2,
                    changed: true,
                  };

                  async function expectBlockedMovement() {
                    await expect(
                      blocked.execute(),
                    ).rejects.toMatchObject({
                      code: "VALIDATION_FAILED",
                    });

                    await expectMovementPersistenceUnchanged(
                      blocked,
                      blockedOriginal,
                    );

                    expect(
                      (
                        await blocked.receiptReference
                          .get()
                      ).exists,
                    ).toBe(false);

                    await blocked.expectCounts(
                      2, 2, 2, 0,
                    );
                  }

                  if (!successFirst) {
                    await expectBlockedMovement();

                    await expectMovementPersistenceUnchanged(
                      available,
                      availableOriginal,
                    );

                    expect(available.handler)
                      .not.toHaveBeenCalled();
                  }

                  await expect(
                    available.execute(),
                  ).resolves.toStrictEqual(
                    expectedResult,
                  );

                  expect(available.handler)
                    .toHaveBeenCalledTimes(1);

                  const availableCommit =
                    await expectIsolatedMovementCommit(
                      available,
                      availableOriginal,
                      false,
                    );

                  await expectMovementPersistenceUnchanged(
                    blocked,
                    blockedOriginal,
                  );

                  for (
                    let attempt = 0;
                    attempt < 3;
                    attempt++
                  ) {
                    await expectBlockedMovement();

                    await expectMovementPersistenceUnchanged(
                      available,
                      availableCommit.committed,
                    );
                  }

                  expect(blocked.handler)
                    .toHaveBeenCalledTimes(
                      successFirst ? 3 : 4,
                    );

                  const blockedDestination =
                    await blocked
                      .destinationReservationReference
                      .get();

                  const availableDestination =
                    await available
                      .destinationReservationReference
                      .get();

                  expect(blockedDestination.exists)
                    .toBe(true);

                  expect(availableDestination.exists)
                    .toBe(true);

                  expect(blockedDestination.id)
                    .toBe(availableDestination.id);

                  expect(blockedDestination.ref.path)
                    .not.toBe(
                      availableDestination.ref.path,
                    );

                  expect(blockedDestination.data())
                    .toStrictEqual(
                      occupiedReservation.data(),
                    );

                  expect(blockedDestination.createTime)
                    .toEqual(
                      occupiedReservation.createTime,
                    );

                  expect(blockedDestination.updateTime)
                    .toEqual(
                      occupiedReservation.updateTime,
                    );

                  expect(availableDestination.data())
                    .toStrictEqual({
                      id:
                        available.destinationReservationId,
                      userId: available.userId,
                      entityId: available.entityId,
                      scope:
                        available.destinationIdentity.scope,
                      normalizedName:
                        available.destinationIdentity
                          .normalizedName,
                      createdAt: UPDATED_AT,
                    });

                  expect(
                    (
                      await blocked.reservationReference
                        .get()
                    ).data(),
                  ).toStrictEqual(
                    blocked.reservation,
                  );

                  expect(
                    (
                      await available.reservationReference
                        .get()
                    ).exists,
                  ).toBe(false);

                  available.handler.mockClear();

                  for (
                    let attempt = 0;
                    attempt < 3;
                    attempt++
                  ) {
                    await expect(
                      available.execute(),
                    ).resolves.toStrictEqual(
                      expectedResult,
                    );
                  }

                  expect(available.handler)
                    .not.toHaveBeenCalled();

                  expect(
                    blocked.dependencies.generateEntityId,
                  ).not.toHaveBeenCalled();

                  expect(
                    available.dependencies.generateEntityId,
                  ).not.toHaveBeenCalled();

                  await expectMovementPersistenceUnchanged(
                    blocked,
                    blockedOriginal,
                  );

                  await expectMovementPersistenceUnchanged(
                    available,
                    availableCommit.committed,
                  );

                  await blocked.expectCounts(
                    2, 2, 2, 0,
                  );

                  await available.expectCounts(
                    2, 1, 1, 1,
                  );
                },
                60000,
              );
            },
          );
        },
      );
    });


    /* =====================================================
       Cross-user historical movement receipt isolation
    ===================================================== */

    describe("Cross-user historical movement receipt isolation", () => {
      describe.each([false, true])(
        "with first same-parent movement=%s",
        (firstSameParent) => {
          describe.each([false, true])(
            "with second same-parent movement=%s",
            (secondSameParent) => {
              it.each([false, true])(
                "isolates historical receipts with reversed execution order=%s",
                async (reverseOrder) => {
                  const { first, second } =
                    await createSharedIdentifierFixtures({
                      firstSameParent,
                      secondSameParent,
                    });

                  const firstOriginal =
                    await captureMovementPersistenceState(
                      first,
                    );

                  const secondOriginal =
                    await captureMovementPersistenceState(
                      second,
                    );

                  const executions = [
                    {
                      fixture: first,
                      original: firstOriginal,
                      sameParent: firstSameParent,
                    },
                    {
                      fixture: second,
                      original: secondOriginal,
                      sameParent: secondSameParent,
                    },
                  ];

                  if (reverseOrder) {
                    executions.reverse();
                  }

                  const initial = executions[0];
                  const subsequent = executions[1];

                  const initialResult = {
                    entityId: initial.fixture.entityId,
                    version: initial.sameParent ? 1 : 2,
                    changed: !initial.sameParent,
                  };

                  const subsequentResult = {
                    entityId: subsequent.fixture.entityId,
                    version: subsequent.sameParent ? 1 : 2,
                    changed: !subsequent.sameParent,
                  };

                  await expect(
                    initial.fixture.execute(),
                  ).resolves.toStrictEqual(
                    initialResult,
                  );

                  const initialCommit =
                    await expectIsolatedMovementCommit(
                      initial.fixture,
                      initial.original,
                      initial.sameParent,
                    );

                  initial.fixture.handler.mockClear();

                  for (
                    let attempt = 0;
                    attempt < 3;
                    attempt++
                  ) {
                    await expect(
                      initial.fixture.execute(),
                    ).resolves.toStrictEqual(
                      initialResult,
                    );

                    await expectMovementPersistenceUnchanged(
                      subsequent.fixture,
                      subsequent.original,
                    );
                  }

                  expect(initial.fixture.handler)
                    .not.toHaveBeenCalled();

                  expect(subsequent.fixture.handler)
                    .not.toHaveBeenCalled();

                  expect(
                    (
                      await subsequent.fixture
                        .receiptReference.get()
                    ).exists,
                  ).toBe(false);

                  await expect(
                    subsequent.fixture.execute(),
                  ).resolves.toStrictEqual(
                    subsequentResult,
                  );

                  expect(subsequent.fixture.handler)
                    .toHaveBeenCalledTimes(1);

                  const subsequentCommit =
                    await expectIsolatedMovementCommit(
                      subsequent.fixture,
                      subsequent.original,
                      subsequent.sameParent,
                    );

                  await expectMovementPersistenceUnchanged(
                    initial.fixture,
                    initialCommit.committed,
                  );

                  const initialReceipt =
                    await initial.fixture
                      .receiptReference.get();

                  const subsequentReceipt =
                    await subsequent.fixture
                      .receiptReference.get();

                  expect(initialReceipt.id)
                    .toBe(subsequentReceipt.id);

                  expect(initialReceipt.ref.path)
                    .not.toBe(
                      subsequentReceipt.ref.path,
                    );

                  expect(initialReceipt.data())
                    .toMatchObject({
                      userId: initial.fixture.userId,
                      result: initialResult,
                    });

                  expect(subsequentReceipt.data())
                    .toMatchObject({
                      userId: subsequent.fixture.userId,
                      result: subsequentResult,
                    });

                  const initialFingerprint =
                    initialReceipt.data()
                      ?.requestFingerprint;

                  const subsequentFingerprint =
                    subsequentReceipt.data()
                      ?.requestFingerprint;

                  expect(initialFingerprint)
                    .toMatch(/^[a-f0-9]{64}$/);

                  expect(subsequentFingerprint)
                    .toMatch(/^[a-f0-9]{64}$/);

                  if (
                    firstSameParent === secondSameParent
                  ) {
                    expect(initialFingerprint)
                      .toBe(subsequentFingerprint);
                  } else {
                    expect(initialFingerprint)
                      .not.toBe(subsequentFingerprint);
                  }

                  initial.fixture.handler.mockClear();
                  subsequent.fixture.handler.mockClear();

                  for (
                    let attempt = 0;
                    attempt < 3;
                    attempt++
                  ) {
                    await expect(
                      initial.fixture.execute(),
                    ).resolves.toStrictEqual(
                      initialResult,
                    );

                    await expect(
                      subsequent.fixture.execute(),
                    ).resolves.toStrictEqual(
                      subsequentResult,
                    );
                  }

                  expect(initial.fixture.handler)
                    .not.toHaveBeenCalled();

                  expect(subsequent.fixture.handler)
                    .not.toHaveBeenCalled();

                  const initialConflictingRequest = {
                    ...initial.fixture.request,
                    payload: {
                      ...initial.fixture.request.payload,
                      domainId: initial.sameParent
                        ? initial.fixture.destinationDomainId
                        : initial.fixture.domainId,
                    },
                  };

                  const subsequentConflictingRequest = {
                    ...subsequent.fixture.request,
                    payload: {
                      ...subsequent.fixture.request.payload,
                      domainId: subsequent.sameParent
                        ? subsequent.fixture.destinationDomainId
                        : subsequent.fixture.domainId,
                    },
                  };

                  for (
                    let attempt = 0;
                    attempt < 3;
                    attempt++
                  ) {
                    await expect(
                      initial.fixture.execute(
                        initialConflictingRequest,
                      ),
                    ).rejects.toMatchObject({
                      code: "OPERATION_ID_CONFLICT",
                    });

                    await expect(
                      subsequent.fixture.execute(
                        subsequentConflictingRequest,
                      ),
                    ).rejects.toMatchObject({
                      code: "OPERATION_ID_CONFLICT",
                    });

                    await expectMovementPersistenceUnchanged(
                      initial.fixture,
                      initialCommit.committed,
                    );

                    await expectMovementPersistenceUnchanged(
                      subsequent.fixture,
                      subsequentCommit.committed,
                    );
                  }

                  if (
                    firstSameParent !== secondSameParent
                  ) {
                    await expect(
                      first.execute(second.request),
                    ).rejects.toMatchObject({
                      code: "OPERATION_ID_CONFLICT",
                    });

                    await expect(
                      second.execute(first.request),
                    ).rejects.toMatchObject({
                      code: "OPERATION_ID_CONFLICT",
                    });
                  }

                  await expect(
                    initial.fixture.execute(),
                  ).resolves.toStrictEqual(
                    initialResult,
                  );

                  await expect(
                    subsequent.fixture.execute(),
                  ).resolves.toStrictEqual(
                    subsequentResult,
                  );

                  expect(initial.fixture.handler)
                    .not.toHaveBeenCalled();

                  expect(subsequent.fixture.handler)
                    .not.toHaveBeenCalled();

                  expect(
                    initial.fixture.dependencies
                      .generateEntityId,
                  ).not.toHaveBeenCalled();

                  expect(
                    subsequent.fixture.dependencies
                      .generateEntityId,
                  ).not.toHaveBeenCalled();

                  await expectMovementPersistenceUnchanged(
                    initial.fixture,
                    initialCommit.committed,
                  );

                  await expectMovementPersistenceUnchanged(
                    subsequent.fixture,
                    subsequentCommit.committed,
                  );

                  await initial.fixture.expectCounts(
                    2, 1, 1, 1,
                  );

                  await subsequent.fixture.expectCounts(
                    2, 1, 1, 1,
                  );
                },
                60000,
              );
            },
          );
        },
      );
    });


    /* =====================================================
       Cross-user divergent movement history isolation
    ===================================================== */

    describe("Cross-user divergent movement history isolation", () => {
      describe.each([false, true])(
        "with first initial same-parent movement=%s",
        (firstSameParent) => {
          describe.each([false, true])(
            "with second initial same-parent movement=%s",
            (secondSameParent) => {
              it.each([false, true])(
                "preserves historical results with reversed longer history=%s",
                async (reverseUsers) => {
                  const { first, second } =
                    await createSharedIdentifierFixtures({
                      firstSameParent,
                      secondSameParent,
                    });

                  type MovementHistoryEntry = {
                    request: typeof first.request;

                    result: {
                      entityId: string;
                      version: number;
                      changed: boolean;
                    };
                  };

                  async function initializeHistory(
                    fixture: CategoryMovementFixture,
                    sameParent: boolean,
                  ) {
                    const original =
                      await captureMovementPersistenceState(
                        fixture,
                      );

                    const result = {
                      entityId: fixture.entityId,
                      version: sameParent ? 1 : 2,
                      changed: !sameParent,
                    };

                    await expect(
                      fixture.execute(),
                    ).resolves.toStrictEqual(result);

                    const initialCommit =
                      await expectIsolatedMovementCommit(
                        fixture,
                        original,
                        sameParent,
                      );

                    const entries: MovementHistoryEntry[] = [
                      {
                        request: fixture.request,
                        result,
                      },
                    ];

                    return {
                      fixture,
                      entries,

                      version: result.version,

                      domainId: sameParent
                        ? fixture.domainId
                        : fixture.destinationDomainId,

                      updatedAt: sameParent
                        ? CREATED_AT
                        : UPDATED_AT,

                      state: initialCommit.committed,
                    };
                  }

                  const secondOriginal =
                    await captureMovementPersistenceState(
                      second,
                    );

                  const firstHistory =
                    await initializeHistory(
                      first,
                      firstSameParent,
                    );

                  await expectMovementPersistenceUnchanged(
                    second,
                    secondOriginal,
                  );

                  const secondHistory =
                    await initializeHistory(
                      second,
                      secondSameParent,
                    );

                  await expectMovementPersistenceUnchanged(
                    first,
                    firstHistory.state,
                  );

                  type MovementHistory =
                    typeof firstHistory;

                  const longer = reverseUsers
                    ? secondHistory
                    : firstHistory;

                  const shorter = reverseUsers
                    ? firstHistory
                    : secondHistory;

                  const sharedOperationId =
                    `operation-${randomUUID()}`;

                  async function appendMovement(
                    history: MovementHistory,
                    foreign: MovementHistory,
                    operationId: string,
                    timestamp: string,
                  ) {
                    const { fixture } = history;

                    const previous = history.state;

                    const destinationDomainId =
                      history.domainId === fixture.domainId
                        ? fixture.destinationDomainId
                        : fixture.domainId;

                    const request = {
                      ...fixture.request,
                      operationId,
                      payload: {
                        entityId: fixture.entityId,
                        expectedVersion: history.version,
                        domainId: destinationDomainId,
                      },
                    };

                    const result = {
                      entityId: fixture.entityId,
                      version: history.version + 1,
                      changed: true,
                    };

                    expect(timestamp > history.updatedAt)
                      .toBe(true);

                    expect(
                      (
                        await fixture.receipts
                          .doc(operationId)
                          .get()
                      ).exists,
                    ).toBe(false);

                    fixture.dependencies.createTimestamp
                      .mockReturnValue(timestamp);

                    fixture.handler.mockClear();

                    await expect(
                      fixture.execute(request),
                    ).resolves.toStrictEqual(result);

                    expect(fixture.handler)
                      .toHaveBeenCalledTimes(1);

                    const committed =
                      await captureMovementPersistenceState(
                        fixture,
                      );

                    expect(committed[0])
                      .toStrictEqual(previous[0]);

                    expect(committed[1])
                      .toHaveLength(1);

                    expect(committed[1][0].createTime)
                      .toEqual(previous[1][0].createTime);

                    expect(committed[1][0].path)
                      .toBe(previous[1][0].path);

                    expect(committed[1][0].data)
                      .toStrictEqual({
                        ...fixture.stored.document,
                        domainId: destinationDomainId,
                        version: result.version,
                        updatedAt: timestamp,
                      });

                    const identity =
                      deriveGrowthEntityReservationIdentity({
                        kind: "category",
                        entity: {
                          ...fixture.stored.entity,
                          domainId: destinationDomainId,
                        },
                      });

                    const reservationId =
                      deriveGrowthOrganizationNameReservationId(
                        identity,
                      );

                    expect(committed[2])
                      .toHaveLength(1);

                    expect(committed[2][0].id)
                      .toBe(reservationId);

                    expect(committed[2][0].data)
                      .toStrictEqual({
                        id: reservationId,
                        userId: fixture.userId,
                        entityId: fixture.entityId,
                        scope: identity.scope,
                        normalizedName:
                          identity.normalizedName,
                        createdAt: timestamp,
                      });

                    expect(
                      (
                        await fixture.reservations
                          .doc(previous[2][0].id)
                          .get()
                      ).exists,
                    ).toBe(false);

                    expect(
                      committed[3].filter(
                        (document) =>
                          document.id !== operationId,
                      ),
                    ).toStrictEqual(previous[3]);

                    const receipt =
                      committed[3].find(
                        (document) =>
                          document.id === operationId,
                      );

                    expect(receipt).toBeDefined();

                    expect(receipt?.data)
                      .toStrictEqual({
                        id: operationId,
                        userId: fixture.userId,
                        schemaVersion:
                          fixture.stored.document.schemaVersion,
                        operationType: OPERATION,
                        requestFingerprint:
                          expect.stringMatching(
                            /^[a-f0-9]{64}$/,
                          ),
                        result,
                        completedAt: timestamp,
                      });

                    expect(receipt?.createTime)
                      .toBeDefined();

                    expect(receipt?.updateTime)
                      .toBeDefined();

                    history.entries.push({
                      request,
                      result,
                    });

                    history.version = result.version;
                    history.domainId = destinationDomainId;
                    history.updatedAt = timestamp;
                    history.state = committed;

                    await fixture.expectCounts(
                      2,
                      1,
                      1,
                      history.entries.length,
                    );

                    await expectMovementPersistenceUnchanged(
                      foreign.fixture,
                      foreign.state,
                    );
                  }

                  async function replayHistory(
                    history: MovementHistory,
                    foreign: MovementHistory,
                  ) {
                    const { fixture } = history;

                    fixture.handler.mockClear();

                    for (
                      let attempt = 0;
                      attempt < 2;
                      attempt++
                    ) {
                      for (
                        const entry of
                        [...history.entries].reverse()
                      ) {
                        await expect(
                          fixture.execute(entry.request),
                        ).resolves.toStrictEqual(
                          entry.result,
                        );
                      }
                    }

                    expect(fixture.handler)
                      .not.toHaveBeenCalled();

                    expect(
                      fixture.dependencies.generateEntityId,
                    ).not.toHaveBeenCalled();

                    await expectMovementPersistenceUnchanged(
                      fixture,
                      history.state,
                    );

                    await expectMovementPersistenceUnchanged(
                      foreign.fixture,
                      foreign.state,
                    );
                  }

                  await appendMovement(
                    longer,
                    shorter,
                    sharedOperationId,
                    "2026-12-15T14:00:00.000Z",
                  );

                  await replayHistory(
                    shorter,
                    longer,
                  );

                  await appendMovement(
                    shorter,
                    longer,
                    sharedOperationId,
                    "2026-12-15T15:00:00.000Z",
                  );

                  await appendMovement(
                    longer,
                    shorter,
                    `operation-${randomUUID()}`,
                    "2026-12-15T16:00:00.000Z",
                  );

                  await replayHistory(
                    shorter,
                    longer,
                  );

                  await appendMovement(
                    longer,
                    shorter,
                    `operation-${randomUUID()}`,
                    "2026-12-15T17:00:00.000Z",
                  );

                  expect(longer.entries)
                    .toHaveLength(4);

                  expect(shorter.entries)
                    .toHaveLength(2);

                  expect(longer.version)
                    .toBe(
                      longer.entries[0].result.version + 3,
                    );

                  expect(shorter.version)
                    .toBe(
                      shorter.entries[0].result.version + 1,
                    );

                  expect(longer.version)
                    .toBeGreaterThan(shorter.version);

                  const longerSharedReceipt =
                    await longer.fixture.receipts
                      .doc(sharedOperationId)
                      .get();

                  const shorterSharedReceipt =
                    await shorter.fixture.receipts
                      .doc(sharedOperationId)
                      .get();

                  expect(longerSharedReceipt.id)
                    .toBe(shorterSharedReceipt.id);

                  expect(longerSharedReceipt.ref.path)
                    .not.toBe(
                      shorterSharedReceipt.ref.path,
                    );

                  expect(longerSharedReceipt.data())
                    .toMatchObject({
                      userId: longer.fixture.userId,
                      result: longer.entries[1].result,
                      completedAt:
                        "2026-12-15T14:00:00.000Z",
                    });

                  expect(shorterSharedReceipt.data())
                    .toMatchObject({
                      userId: shorter.fixture.userId,
                      result: shorter.entries[1].result,
                      completedAt:
                        "2026-12-15T15:00:00.000Z",
                    });

                  await replayHistory(
                    longer,
                    shorter,
                  );

                  await replayHistory(
                    shorter,
                    longer,
                  );

                  await longer.fixture.expectCounts(
                    2, 1, 1, 4,
                  );

                  await shorter.fixture.expectCounts(
                    2, 1, 1, 2,
                  );

                  await expectMovementPersistenceUnchanged(
                    longer.fixture,
                    longer.state,
                  );

                  await expectMovementPersistenceUnchanged(
                    shorter.fixture,
                    shorter.state,
                  );
                },
                90000,
              );
            },
          );
        },
      );
    });


    /* =====================================================
       Concurrent identical identifier movement isolation
    ===================================================== */

    describe("Concurrent identical identifier movement isolation", () => {
      describe.each([false, true])(
        "with first same-parent movement=%s",
        (firstSameParent) => {
          describe.each([false, true])(
            "with second same-parent movement=%s",
            (secondSameParent) => {
              it.each([false, true])(
                "commits independent concurrent movements with reversed submission=%s",
                async (reverseOrder) => {
                  const { first, second } =
                    await createSharedIdentifierFixtures({
                      firstSameParent,
                      secondSameParent,
                    });

                  const firstOriginal =
                    await captureMovementPersistenceState(
                      first,
                    );

                  const secondOriginal =
                    await captureMovementPersistenceState(
                      second,
                    );

                  const executions = [
                    {
                      fixture: first,
                      original: firstOriginal,
                      sameParent: firstSameParent,
                    },
                    {
                      fixture: second,
                      original: secondOriginal,
                      sameParent: secondSameParent,
                    },
                  ];

                  if (reverseOrder) {
                    executions.reverse();
                  }

                  const expectedResults =
                    executions.map(
                      ({ fixture, sameParent }) => ({
                        entityId: fixture.entityId,
                        version: sameParent ? 1 : 2,
                        changed: !sameParent,
                      }),
                    );

                  const results = await Promise.all(
                    executions.map(
                      ({ fixture }) =>
                        fixture.execute(),
                    ),
                  );

                  expect(results)
                    .toStrictEqual(expectedResults);

                  const firstCommit =
                    await expectIsolatedMovementCommit(
                      first,
                      firstOriginal,
                      firstSameParent,
                    );

                  const secondCommit =
                    await expectIsolatedMovementCommit(
                      second,
                      secondOriginal,
                      secondSameParent,
                    );

                  for (
                    const fixture of [first, second]
                  ) {
                    expect(
                      fixture.handler.mock.calls.length,
                    ).toBeGreaterThanOrEqual(1);

                    expect(
                      fixture.dependencies
                        .generateEntityId,
                    ).not.toHaveBeenCalled();

                    await fixture.expectCounts(
                      2, 1, 1, 1,
                    );
                  }

                  const firstReceipt =
                    await first.receiptReference.get();

                  const secondReceipt =
                    await second.receiptReference.get();

                  expect(firstReceipt.exists)
                    .toBe(true);

                  expect(secondReceipt.exists)
                    .toBe(true);

                  expect(firstReceipt.id)
                    .toBe(secondReceipt.id);

                  expect(firstReceipt.ref.path)
                    .not.toBe(secondReceipt.ref.path);

                  expect(firstReceipt.data())
                    .toMatchObject({
                      userId: first.userId,
                      result: firstCommit.result,
                      completedAt: UPDATED_AT,
                    });

                  expect(secondReceipt.data())
                    .toMatchObject({
                      userId: second.userId,
                      result: secondCommit.result,
                      completedAt: UPDATED_AT,
                    });

                  if (
                    firstSameParent === secondSameParent
                  ) {
                    expect(
                      firstReceipt.data()
                        ?.requestFingerprint,
                    ).toBe(
                      secondReceipt.data()
                        ?.requestFingerprint,
                    );
                  } else {
                    expect(
                      firstReceipt.data()
                        ?.requestFingerprint,
                    ).not.toBe(
                      secondReceipt.data()
                        ?.requestFingerprint,
                    );
                  }

                  const firstReservationReference =
                    firstSameParent
                      ? first.reservationReference
                      : first.destinationReservationReference;

                  const secondReservationReference =
                    secondSameParent
                      ? second.reservationReference
                      : second.destinationReservationReference;

                  const [
                    firstReservation,
                    secondReservation,
                  ] = await Promise.all([
                    firstReservationReference.get(),
                    secondReservationReference.get(),
                  ]);

                  expect(firstReservation.exists)
                    .toBe(true);

                  expect(secondReservation.exists)
                    .toBe(true);

                  expect(firstReservation.ref.path)
                    .not.toBe(
                      secondReservation.ref.path,
                    );

                  expect(firstReservation.data())
                    .toMatchObject({
                      userId: first.userId,
                      entityId: first.entityId,
                    });

                  expect(secondReservation.data())
                    .toMatchObject({
                      userId: second.userId,
                      entityId: second.entityId,
                    });

                  if (
                    firstSameParent === secondSameParent
                  ) {
                    expect(firstReservation.id)
                      .toBe(secondReservation.id);
                  } else {
                    expect(firstReservation.id)
                      .not.toBe(secondReservation.id);
                  }

                  first.handler.mockClear();
                  second.handler.mockClear();

                  for (
                    let attempt = 0;
                    attempt < 3;
                    attempt++
                  ) {
                    const replayResults =
                      await Promise.all(
                        executions.map(
                          ({ fixture }) =>
                            fixture.execute(),
                        ),
                      );

                    expect(replayResults)
                      .toStrictEqual(expectedResults);

                    await expectMovementPersistenceUnchanged(
                      first,
                      firstCommit.committed,
                    );

                    await expectMovementPersistenceUnchanged(
                      second,
                      secondCommit.committed,
                    );
                  }

                  expect(first.handler)
                    .not.toHaveBeenCalled();

                  expect(second.handler)
                    .not.toHaveBeenCalled();

                  expect(
                    first.dependencies.generateEntityId,
                  ).not.toHaveBeenCalled();

                  expect(
                    second.dependencies.generateEntityId,
                  ).not.toHaveBeenCalled();

                  await first.expectCounts(
                    2, 1, 1, 1,
                  );

                  await second.expectCounts(
                    2, 1, 1, 1,
                  );

                  await expectMovementPersistenceUnchanged(
                    first,
                    firstCommit.committed,
                  );

                  await expectMovementPersistenceUnchanged(
                    second,
                    secondCommit.committed,
                  );
                },
                90000,
              );
            },
          );
        },
      );
    });


    /* =====================================================
       Concurrent repeated cross-user movement requests
    ===================================================== */

    describe("Concurrent repeated cross-user movement requests", () => {
      describe.each([false, true])(
        "with first same-parent movement=%s",
        (firstSameParent) => {
          describe.each([false, true])(
            "with second same-parent movement=%s",
            (secondSameParent) => {
              it.each([2, 3, 5])(
                "commits exactly one operation per user across %i repeated requests",
                async (requestCount) => {
                  const { first, second } =
                    await createSharedIdentifierFixtures({
                      firstSameParent,
                      secondSameParent,
                    });

                  const firstOriginal =
                    await captureMovementPersistenceState(
                      first,
                    );

                  const secondOriginal =
                    await captureMovementPersistenceState(
                      second,
                    );

                  const firstResult = {
                    entityId: first.entityId,
                    version: firstSameParent ? 1 : 2,
                    changed: !firstSameParent,
                  };

                  const secondResult = {
                    entityId: second.entityId,
                    version: secondSameParent ? 1 : 2,
                    changed: !secondSameParent,
                  };

                  const submissions = Array.from(
                    { length: requestCount },
                    () => [
                      {
                        fixture: first,
                        result: firstResult,
                      },
                      {
                        fixture: second,
                        result: secondResult,
                      },
                    ],
                  ).flat();

                  const expectedResults =
                    submissions.map(
                      ({ result }) => result,
                    );

                  const results = await Promise.all(
                    submissions.map(
                      ({ fixture }) =>
                        fixture.execute(),
                    ),
                  );

                  expect(results)
                    .toStrictEqual(expectedResults);

                  expect(results)
                    .toHaveLength(requestCount * 2);

                  const firstCommit =
                    await expectIsolatedMovementCommit(
                      first,
                      firstOriginal,
                      firstSameParent,
                    );

                  const secondCommit =
                    await expectIsolatedMovementCommit(
                      second,
                      secondOriginal,
                      secondSameParent,
                    );

                  for (
                    const fixture of [first, second]
                  ) {
                    expect(
                      fixture.handler.mock.calls.length,
                    ).toBeGreaterThanOrEqual(1);

                    expect(
                      fixture.dependencies
                        .generateEntityId,
                    ).not.toHaveBeenCalled();

                    await fixture.expectCounts(
                      2, 1, 1, 1,
                    );
                  }

                  const firstReceipt =
                    firstCommit.committed[3][0];

                  const secondReceipt =
                    secondCommit.committed[3][0];

                  expect(firstReceipt.id)
                    .toBe(secondReceipt.id);

                  expect(firstReceipt.path)
                    .not.toBe(secondReceipt.path);

                  expect(firstReceipt.data)
                    .toMatchObject({
                      userId: first.userId,
                      result: firstResult,
                    });

                  expect(secondReceipt.data)
                    .toMatchObject({
                      userId: second.userId,
                      result: secondResult,
                    });

                  const firstFingerprint =
                    firstReceipt.data.requestFingerprint;

                  const secondFingerprint =
                    secondReceipt.data.requestFingerprint;

                  if (
                    firstSameParent === secondSameParent
                  ) {
                    expect(firstFingerprint)
                      .toBe(secondFingerprint);
                  } else {
                    expect(firstFingerprint)
                      .not.toBe(secondFingerprint);
                  }

                  expect(
                    firstCommit.committed[1][0].data,
                  ).toMatchObject({
                    userId: first.userId,
                    version: firstResult.version,
                    domainId: firstSameParent
                      ? first.domainId
                      : first.destinationDomainId,
                  });

                  expect(
                    secondCommit.committed[1][0].data,
                  ).toMatchObject({
                    userId: second.userId,
                    version: secondResult.version,
                    domainId: secondSameParent
                      ? second.domainId
                      : second.destinationDomainId,
                  });

                  first.handler.mockClear();
                  second.handler.mockClear();

                  for (
                    let attempt = 0;
                    attempt < 3;
                    attempt++
                  ) {
                    const replaySubmissions =
                      attempt % 2 === 0
                        ? [...submissions].reverse()
                        : submissions;

                    const replayResults =
                      await Promise.all(
                        replaySubmissions.map(
                          ({ fixture }) =>
                            fixture.execute(),
                        ),
                      );

                    expect(replayResults)
                      .toStrictEqual(
                        replaySubmissions.map(
                          ({ result }) => result,
                        ),
                      );

                    expect(first.handler)
                      .not.toHaveBeenCalled();

                    expect(second.handler)
                      .not.toHaveBeenCalled();

                    await expectMovementPersistenceUnchanged(
                      first,
                      firstCommit.committed,
                    );

                    await expectMovementPersistenceUnchanged(
                      second,
                      secondCommit.committed,
                    );

                    await first.expectCounts(
                      2, 1, 1, 1,
                    );

                    await second.expectCounts(
                      2, 1, 1, 1,
                    );
                  }

                  expect(
                    first.dependencies.generateEntityId,
                  ).not.toHaveBeenCalled();

                  expect(
                    second.dependencies.generateEntityId,
                  ).not.toHaveBeenCalled();

                  await expectMovementPersistenceUnchanged(
                    first,
                    firstCommit.committed,
                  );

                  await expectMovementPersistenceUnchanged(
                    second,
                    secondCommit.committed,
                  );
                },
                120000,
              );
            },
          );
        },
      );
    });


    /* =====================================================
       Concurrent cross-user reservation conflict isolation
    ===================================================== */

    describe("Concurrent cross-user reservation conflict isolation", () => {
      describe.each([false, true])(
        "with archived destination holder=%s",
        (archived) => {
          describe.each([false, true])(
            "with reversed blocked user=%s",
            (reverseUsers) => {
              it.each([false, true])(
                "isolates concurrent reservation conflicts with reversed submission=%s",
                async (reverseOrder) => {
                  const { first, second } =
                    await createSharedIdentifierFixtures();

                  const blocked =
                    reverseUsers ? second : first;

                  const available =
                    reverseUsers ? first : second;

                  await seedDestinationHolder(
                    blocked,
                    { archived },
                  );

                  expect(blocked.request)
                    .toStrictEqual(available.request);

                  expect(blocked.destinationReservationId)
                    .toBe(
                      available.destinationReservationId,
                    );

                  expect(
                    blocked.destinationReservationReference
                      .path,
                  ).not.toBe(
                    available.destinationReservationReference
                      .path,
                  );

                  const occupiedReservation =
                    await blocked
                      .destinationReservationReference
                      .get();

                  expect(occupiedReservation.exists)
                    .toBe(true);

                  expect(
                    (
                      await available
                        .destinationReservationReference
                        .get()
                    ).exists,
                  ).toBe(false);

                  const blockedOriginal =
                    await captureMovementPersistenceState(
                      blocked,
                    );

                  const availableOriginal =
                    await captureMovementPersistenceState(
                      available,
                    );

                  await blocked.expectCounts(
                    2, 2, 2, 0,
                  );

                  await available.expectCounts(
                    2, 1, 1, 0,
                  );

                  const expectedResult = {
                    entityId: available.entityId,
                    version: 2,
                    changed: true,
                  };

                  const submissions = [
                    {
                      fixture: blocked,
                      shouldSucceed: false,
                    },
                    {
                      fixture: available,
                      shouldSucceed: true,
                    },
                  ];

                  if (reverseOrder) {
                    submissions.reverse();
                  }

                  async function executeConcurrentPair(
                    reverse: boolean,
                  ) {
                    const ordered = reverse
                      ? [...submissions].reverse()
                      : submissions;

                    const results =
                      await Promise.allSettled(
                        ordered.map(
                          ({ fixture }) =>
                            fixture.execute(),
                        ),
                      );

                    expect(results)
                      .toHaveLength(2);

                    for (
                      let index = 0;
                      index < results.length;
                      index++
                    ) {
                      const result = results[index];

                      const submission =
                        ordered[index];

                      if (submission.shouldSucceed) {
                        expect(result)
                          .toStrictEqual({
                            status: "fulfilled",
                            value: expectedResult,
                          });
                      } else {
                        expect(result)
                          .toMatchObject({
                            status: "rejected",
                            reason: {
                              code: "VALIDATION_FAILED",
                            },
                          });
                      }
                    }
                  }

                  await executeConcurrentPair(false);

                  expect(
                    blocked.handler.mock.calls.length,
                  ).toBeGreaterThanOrEqual(1);

                  expect(
                    available.handler.mock.calls.length,
                  ).toBeGreaterThanOrEqual(1);

                  const availableCommit =
                    await expectIsolatedMovementCommit(
                      available,
                      availableOriginal,
                      false,
                    );

                  await expectMovementPersistenceUnchanged(
                    blocked,
                    blockedOriginal,
                  );

                  expect(
                    (
                      await blocked.receiptReference.get()
                    ).exists,
                  ).toBe(false);

                  await blocked.expectCounts(
                    2, 2, 2, 0,
                  );

                  await available.expectCounts(
                    2, 1, 1, 1,
                  );

                  blocked.handler.mockClear();
                  available.handler.mockClear();

                  for (
                    let attempt = 0;
                    attempt < 3;
                    attempt++
                  ) {
                    await executeConcurrentPair(
                      attempt % 2 === 0,
                    );

                    expect(available.handler)
                      .not.toHaveBeenCalled();

                    await expectMovementPersistenceUnchanged(
                      blocked,
                      blockedOriginal,
                    );

                    await expectMovementPersistenceUnchanged(
                      available,
                      availableCommit.committed,
                    );

                    expect(
                      (
                        await blocked.receiptReference
                          .get()
                      ).exists,
                    ).toBe(false);

                    await blocked.expectCounts(
                      2, 2, 2, 0,
                    );

                    await available.expectCounts(
                      2, 1, 1, 1,
                    );
                  }

                  expect(
                    blocked.handler.mock.calls.length,
                  ).toBeGreaterThanOrEqual(3);

                  expect(available.handler)
                    .not.toHaveBeenCalled();

                  const [
                    blockedDestination,
                    availableDestination,
                  ] = await Promise.all([
                    blocked
                      .destinationReservationReference
                      .get(),

                    available
                      .destinationReservationReference
                      .get(),
                  ]);

                  expect(blockedDestination.exists)
                    .toBe(true);

                  expect(availableDestination.exists)
                    .toBe(true);

                  expect(blockedDestination.id)
                    .toBe(availableDestination.id);

                  expect(blockedDestination.ref.path)
                    .not.toBe(
                      availableDestination.ref.path,
                    );

                  expect(blockedDestination.data())
                    .toStrictEqual(
                      occupiedReservation.data(),
                    );

                  expect(blockedDestination.createTime)
                    .toEqual(
                      occupiedReservation.createTime,
                    );

                  expect(blockedDestination.updateTime)
                    .toEqual(
                      occupiedReservation.updateTime,
                    );

                  expect(availableDestination.data())
                    .toStrictEqual({
                      id:
                        available.destinationReservationId,
                      userId: available.userId,
                      entityId: available.entityId,
                      scope:
                        available.destinationIdentity.scope,
                      normalizedName:
                        available.destinationIdentity
                          .normalizedName,
                      createdAt: UPDATED_AT,
                    });

                  expect(
                    (
                      await blocked.reservationReference
                        .get()
                    ).data(),
                  ).toStrictEqual(
                    blocked.reservation,
                  );

                  expect(
                    (
                      await available.reservationReference
                        .get()
                    ).exists,
                  ).toBe(false);

                  expect(
                    blocked.dependencies.generateEntityId,
                  ).not.toHaveBeenCalled();

                  expect(
                    available.dependencies.generateEntityId,
                  ).not.toHaveBeenCalled();

                  await expectMovementPersistenceUnchanged(
                    blocked,
                    blockedOriginal,
                  );

                  await expectMovementPersistenceUnchanged(
                    available,
                    availableCommit.committed,
                  );
                },
                90000,
              );
            },
          );
        },
      );
    });


    /* =====================================================
       Concurrent divergent cross-user movement histories
    ===================================================== */

    describe("Concurrent divergent cross-user movement histories", () => {
      describe.each([false, true])(
        "with reversed user roles=%s",
        (reverseUsers) => {
          it.each([false, true])(
            "preserves divergent histories with reversed submission=%s",
            async (reverseOrder) => {
              const { first, second } =
                await createSharedIdentifierFixtures();

              async function createHistory(
                fixture: CategoryMovementFixture,
              ) {
                return {
                  fixture,
                  version: 1,
                  domainId: fixture.domainId,
                  updatedAt: CREATED_AT,

                  state:
                    await captureMovementPersistenceState(
                      fixture,
                    ),

                  entries: [] as {
                    request: typeof fixture.request;
                    result: {
                      entityId: string;
                      version: number;
                      changed: boolean;
                    };
                  }[],
                };
              }

              const longer = await createHistory(
                reverseUsers ? second : first,
              );

              const shorter = await createHistory(
                reverseUsers ? first : second,
              );

              type History = typeof longer;

              function prepareMovement(
                history: History,
                operationId: string,
                changed: boolean,
                timestamp: string,
              ) {
                const { fixture } = history;

                const domainId = changed
                  ? history.domainId === fixture.domainId
                    ? fixture.destinationDomainId
                    : fixture.domainId
                  : history.domainId;

                const request = {
                  ...fixture.request,
                  operationId,
                  payload: {
                    entityId: fixture.entityId,
                    expectedVersion: history.version,
                    domainId,
                  },
                };

                const result = {
                  entityId: fixture.entityId,
                  version:
                    history.version + (changed ? 1 : 0),
                  changed,
                };

                return {
                  history,
                  request,
                  result,
                  domainId,
                  timestamp,
                };
              }

              type Submission =
                ReturnType<typeof prepareMovement>;

              async function verifyCommit(
                submission: Submission,
              ) {
                const {
                  history,
                  request,
                  result,
                  domainId,
                  timestamp,
                } = submission;

                const { fixture } = history;

                const previous = history.state;

                const committed =
                  await captureMovementPersistenceState(
                    fixture,
                  );

                expect(committed[0])
                  .toStrictEqual(previous[0]);

                if (result.changed) {
                  expect(committed[1])
                    .toHaveLength(1);

                  expect(committed[1][0].createTime)
                    .toEqual(previous[1][0].createTime);

                  expect(committed[1][0].path)
                    .toBe(previous[1][0].path);

                  expect(committed[1][0].data)
                    .toStrictEqual({
                      ...fixture.stored.document,
                      domainId,
                      version: result.version,
                      updatedAt: timestamp,
                    });

                  const identity =
                    deriveGrowthEntityReservationIdentity({
                      kind: "category",
                      entity: {
                        ...fixture.stored.entity,
                        domainId,
                      },
                    });

                  const reservationId =
                    deriveGrowthOrganizationNameReservationId(
                      identity,
                    );

                  expect(committed[2])
                    .toHaveLength(1);

                  expect(committed[2][0].id)
                    .toBe(reservationId);

                  expect(committed[2][0].data)
                    .toStrictEqual({
                      id: reservationId,
                      userId: fixture.userId,
                      entityId: fixture.entityId,
                      scope: identity.scope,
                      normalizedName:
                        identity.normalizedName,
                      createdAt: timestamp,
                    });

                  expect(
                    (
                      await fixture.reservations
                        .doc(previous[2][0].id)
                        .get()
                    ).exists,
                  ).toBe(false);

                  history.updatedAt = timestamp;
                } else {
                  expect(committed.slice(0, 3))
                    .toStrictEqual(previous.slice(0, 3));
                }

                expect(
                  committed[3].filter(
                    (document) =>
                      document.id !== request.operationId,
                  ),
                ).toStrictEqual(previous[3]);

                const receipt =
                  committed[3].find(
                    (document) =>
                      document.id === request.operationId,
                  );

                expect(receipt).toBeDefined();

                expect(receipt?.data)
                  .toStrictEqual({
                    id: request.operationId,
                    userId: fixture.userId,
                    schemaVersion:
                      fixture.stored.document.schemaVersion,
                    operationType: OPERATION,
                    requestFingerprint:
                      expect.stringMatching(
                        /^[a-f0-9]{64}$/,
                      ),
                    result,
                    completedAt: timestamp,
                  });

                expect(receipt?.createTime)
                  .toBeDefined();

                expect(receipt?.updateTime)
                  .toBeDefined();

                for (const collection of committed) {
                  for (const document of collection) {
                    expect(document.path)
                      .toContain(
                        `/${fixture.userId}/`,
                      );

                    expect(document.data)
                      .toMatchObject({
                        userId: fixture.userId,
                      });
                  }
                }

                history.version = result.version;
                history.domainId = domainId;
                history.state = committed;

                history.entries.push({
                  request,
                  result,
                });

                await fixture.expectCounts(
                  2, 1, 1, history.entries.length,
                );
              }

              async function replayBothHistories() {
                longer.fixture.handler.mockClear();
                shorter.fixture.handler.mockClear();

                const replays = [
                  ...longer.entries.map(
                    (entry) => ({
                      fixture: longer.fixture,
                      ...entry,
                    }),
                  ),

                  ...shorter.entries.map(
                    (entry) => ({
                      fixture: shorter.fixture,
                      ...entry,
                    }),
                  ),
                ].reverse();

                const results = await Promise.all(
                  replays.map(
                    ({ fixture, request }) =>
                      fixture.execute(request),
                  ),
                );

                expect(results)
                  .toStrictEqual(
                    replays.map(
                      ({ result }) => result,
                    ),
                  );

                expect(longer.fixture.handler)
                  .not.toHaveBeenCalled();

                expect(shorter.fixture.handler)
                  .not.toHaveBeenCalled();

                await expectMovementPersistenceUnchanged(
                  longer.fixture,
                  longer.state,
                );

                await expectMovementPersistenceUnchanged(
                  shorter.fixture,
                  shorter.state,
                );
              }

              const timestamps = [
                "2026-12-15T14:00:00.000Z",
                "2026-12-15T15:00:00.000Z",
                "2026-12-15T16:00:00.000Z",
              ];

              for (
                let round = 0;
                round < timestamps.length;
                round++
              ) {
                const operationId = round === 0
                  ? longer.fixture.operationId
                  : `operation-${randomUUID()}`;

                const timestamp = timestamps[round];

                const submissions = [
                  prepareMovement(
                    longer,
                    operationId,
                    true,
                    timestamp,
                  ),

                  prepareMovement(
                    shorter,
                    operationId,
                    round === 1,
                    timestamp,
                  ),
                ];

                if (reverseOrder) {
                  submissions.reverse();
                }

                for (const submission of submissions) {
                  const { history } = submission;

                  history.fixture.handler.mockClear();

                  history.fixture.dependencies
                    .createTimestamp
                    .mockReturnValue(timestamp);

                  expect(
                    (
                      await history.fixture.receipts
                        .doc(operationId)
                        .get()
                    ).exists,
                  ).toBe(false);

                  expect(timestamp > history.updatedAt)
                    .toBe(true);
                }

                const results = await Promise.all(
                  submissions.map(
                    ({ history, request }) =>
                      history.fixture.execute(request),
                  ),
                );

                expect(results)
                  .toStrictEqual(
                    submissions.map(
                      ({ result }) => result,
                    ),
                  );

                for (const submission of submissions) {
                  expect(
                    submission.history.fixture.handler
                      .mock.calls.length,
                  ).toBeGreaterThanOrEqual(1);

                  await verifyCommit(submission);
                }

                expect(longer.version)
                  .toBe(round + 2);

                expect(shorter.version)
                  .toBe(round === 0 ? 1 : 2);

                const [
                  longerReceipt,
                  shorterReceipt,
                ] = await Promise.all([
                  longer.fixture.receipts
                    .doc(operationId)
                    .get(),

                  shorter.fixture.receipts
                    .doc(operationId)
                    .get(),
                ]);

                expect(longerReceipt.id)
                  .toBe(shorterReceipt.id);

                expect(longerReceipt.ref.path)
                  .not.toBe(shorterReceipt.ref.path);

                expect(longerReceipt.data())
                  .toMatchObject({
                    userId: longer.fixture.userId,
                    result: longer.entries[round].result,
                  });

                expect(shorterReceipt.data())
                  .toMatchObject({
                    userId: shorter.fixture.userId,
                    result: shorter.entries[round].result,
                  });

                expect(
                  longerReceipt.data()
                    ?.requestFingerprint,
                ).not.toBe(
                  shorterReceipt.data()
                    ?.requestFingerprint,
                );

                await replayBothHistories();
              }

              expect(longer.version).toBe(4);
              expect(shorter.version).toBe(2);

              expect(longer.entries).toHaveLength(3);
              expect(shorter.entries).toHaveLength(3);

              expect(longer.updatedAt)
                .toBe(timestamps[2]);

              expect(shorter.updatedAt)
                .toBe(timestamps[1]);

              expect(longer.domainId)
                .toBe(
                  longer.fixture.destinationDomainId,
                );

              expect(shorter.domainId)
                .toBe(
                  shorter.fixture.destinationDomainId,
                );

              for (let attempt = 0; attempt < 3; attempt++) {
                await replayBothHistories();
              }

              for (const history of [longer, shorter]) {
                expect(
                  history.fixture.dependencies
                    .generateEntityId,
                ).not.toHaveBeenCalled();

                await history.fixture.expectCounts(
                  2, 1, 1, 3,
                );

                await expectMovementPersistenceUnchanged(
                  history.fixture,
                  history.state,
                );
              }
            },
            120000,
          );
        },
      );
    });


    /* =====================================================
       Cross-user entity and hierarchy corruption isolation
    ===================================================== */

    describe("Cross-user entity and hierarchy corruption isolation", () => {
      describe.each([false, true])(
        "with reversed corrupted user=%s",
        (reverseUsers) => {
          it.each([
            ["category-owner", false],
            ["category-owner", true],
            ["source-owner", false],
            ["source-owner", true],
            ["destination-owner", false],
            ["missing-source", false],
            ["missing-source", true],
            ["category-identifier", false],
            ["category-identifier", true],
          ] as const)(
            "isolates %s corruption with sameParent=%s",
            async (corruption, sameParent) => {
              const { first, second } =
                await createSharedIdentifierFixtures({
                  firstSameParent: sameParent,
                  secondSameParent: sameParent,
                });

              const affected =
                reverseUsers ? second : first;

              const healthy =
                reverseUsers ? first : second;

              expect(affected.request)
                .toStrictEqual(healthy.request);

              const affectedOriginal =
                await captureMovementPersistenceState(
                  affected,
                );

              const healthyOriginal =
                await captureMovementPersistenceState(
                  healthy,
                );

              switch (corruption) {
                case "category-owner":
                  await affected.categoryReference.update({
                    userId: healthy.userId,
                  });
                  break;

                case "source-owner":
                  await affected.parentReference.update({
                    userId: healthy.userId,
                  });
                  break;

                case "destination-owner":
                  await affected.destinationParentReference.update({
                    userId: healthy.userId,
                  });
                  break;

                case "missing-source":
                  await affected.parentReference.delete();
                  break;

                case "category-identifier":
                  await affected.categoryReference.update({
                    id: `category-${randomUUID()}`,
                  });
                  break;
              }

              const corruptedState =
                await captureMovementPersistenceState(
                  affected,
                );

              expect(corruptedState)
                .not.toStrictEqual(affectedOriginal);

              await expectMovementPersistenceUnchanged(
                healthy,
                healthyOriginal,
              );

              const expectedResult = {
                entityId: healthy.entityId,
                version: sameParent ? 1 : 2,
                changed: !sameParent,
              };

              async function expectAffectedRejection() {
                await expect(
                  affected.execute(),
                ).rejects.toMatchObject({
                  code: "INTEGRITY_ERROR",
                });

                await expectMovementPersistenceUnchanged(
                  affected,
                  corruptedState,
                );

                expect(
                  (
                    await affected.receiptReference.get()
                  ).exists,
                ).toBe(false);

                await affected.expectCounts(
                  corruption === "missing-source" ? 1 : 2,
                  1,
                  1,
                  0,
                );
              }

              await expectAffectedRejection();

              await expectMovementPersistenceUnchanged(
                healthy,
                healthyOriginal,
              );

              const [
                affectedResult,
                healthyResult,
              ] = await Promise.allSettled([
                affected.execute(),
                healthy.execute(),
              ]);

              expect(affectedResult)
                .toMatchObject({
                  status: "rejected",
                  reason: {
                    code: "INTEGRITY_ERROR",
                  },
                });

              expect(healthyResult)
                .toStrictEqual({
                  status: "fulfilled",
                  value: expectedResult,
                });

              const healthyCommit =
                await expectIsolatedMovementCommit(
                  healthy,
                  healthyOriginal,
                  sameParent,
                );

              await expectMovementPersistenceUnchanged(
                affected,
                corruptedState,
              );

              healthy.handler.mockClear();

              for (
                let attempt = 0;
                attempt < 3;
                attempt++
              ) {
                await expectAffectedRejection();

                await expect(
                  healthy.execute(),
                ).resolves.toStrictEqual(
                  expectedResult,
                );

                expect(healthy.handler)
                  .not.toHaveBeenCalled();

                await expectMovementPersistenceUnchanged(
                  healthy,
                  healthyCommit.committed,
                );
              }

              expect(
                affected.handler.mock.calls.length,
              ).toBeGreaterThanOrEqual(5);

              /* -----------------------------------------
                 Explicitly repair the corrupted document.
              ----------------------------------------- */

              switch (corruption) {
                case "category-owner":
                case "category-identifier":
                  await affected.categoryReference.set(
                    affected.stored.document,
                  );
                  break;

                case "source-owner":
                case "missing-source":
                  await affected.parentReference.set(
                    affected.parent.document,
                  );
                  break;

                case "destination-owner":
                  await affected.destinationParentReference.set(
                    affected.destinationParent.document,
                  );
                  break;
              }

              const repairedState =
                await captureMovementPersistenceState(
                  affected,
                );

              function persistenceData(
                state: typeof repairedState,
              ) {
                return state.map(
                  (collection) =>
                    collection.map(
                      ({ id, path, data }) => ({
                        id,
                        path,
                        data,
                      }),
                    ),
                );
              }

              expect(
                persistenceData(repairedState),
              ).toStrictEqual(
                persistenceData(affectedOriginal),
              );

              await affected.expectCounts(
                2, 1, 1, 0,
              );

              await expectMovementPersistenceUnchanged(
                healthy,
                healthyCommit.committed,
              );

              affected.handler.mockClear();

              await expect(
                affected.execute(),
              ).resolves.toStrictEqual({
                entityId: affected.entityId,
                version: sameParent ? 1 : 2,
                changed: !sameParent,
              });

              expect(affected.handler)
                .toHaveBeenCalledTimes(1);

              const affectedCommit =
                await expectIsolatedMovementCommit(
                  affected,
                  repairedState,
                  sameParent,
                );

              await expectMovementPersistenceUnchanged(
                healthy,
                healthyCommit.committed,
              );

              const [
                affectedReceipt,
                healthyReceipt,
              ] = await Promise.all([
                affected.receiptReference.get(),
                healthy.receiptReference.get(),
              ]);

              expect(affectedReceipt.id)
                .toBe(healthyReceipt.id);

              expect(affectedReceipt.ref.path)
                .not.toBe(healthyReceipt.ref.path);

              expect(affectedReceipt.data())
                .toMatchObject({
                  userId: affected.userId,
                  result: affectedCommit.result,
                });

              expect(healthyReceipt.data())
                .toMatchObject({
                  userId: healthy.userId,
                  result: healthyCommit.result,
                });

              expect(
                affectedReceipt.data()
                  ?.requestFingerprint,
              ).toBe(
                healthyReceipt.data()
                  ?.requestFingerprint,
              );

              affected.handler.mockClear();
              healthy.handler.mockClear();

              for (
                let attempt = 0;
                attempt < 3;
                attempt++
              ) {
                const results = await Promise.all([
                  affected.execute(),
                  healthy.execute(),
                ]);

                expect(results)
                  .toStrictEqual([
                    affectedCommit.result,
                    healthyCommit.result,
                  ]);

                expect(affected.handler)
                  .not.toHaveBeenCalled();

                expect(healthy.handler)
                  .not.toHaveBeenCalled();

                await expectMovementPersistenceUnchanged(
                  affected,
                  affectedCommit.committed,
                );

                await expectMovementPersistenceUnchanged(
                  healthy,
                  healthyCommit.committed,
                );
              }

              expect(
                affected.dependencies.generateEntityId,
              ).not.toHaveBeenCalled();

              expect(
                healthy.dependencies.generateEntityId,
              ).not.toHaveBeenCalled();

              await affected.expectCounts(
                2, 1, 1, 1,
              );

              await healthy.expectCounts(
                2, 1, 1, 1,
              );
            },
            120000,
          );
        },
      );
    });


    /* =====================================================
       Cross-user reservation corruption isolation
    ===================================================== */

    describe("Cross-user reservation corruption isolation", () => {
      describe.each([false, true])(
        "with reversed corrupted user=%s",
        (reverseUsers) => {
          it.each([
            ["source-owner", false],
            ["source-owner", true],
            ["missing-source", false],
            ["missing-source", true],
            ["source-entity", false],
            ["source-entity", true],
            ["source-name", false],
            ["source-name", true],
            ["destination-owner", false],
            ["orphaned-destination", false],
          ] as const)(
            "isolates %s corruption with sameParent=%s",
            async (corruption, sameParent) => {
              const { first, second } =
                await createSharedIdentifierFixtures({
                  firstSameParent: sameParent,
                  secondSameParent: sameParent,
                });

              const affected =
                reverseUsers ? second : first;

              const healthy =
                reverseUsers ? first : second;

              expect(affected.request)
                .toStrictEqual(healthy.request);

              const affectedOriginal =
                await captureMovementPersistenceState(
                  affected,
                );

              const healthyOriginal =
                await captureMovementPersistenceState(
                  healthy,
                );

              const destinationCorruption =
                corruption === "destination-owner" ||
                corruption === "orphaned-destination";

              switch (corruption) {
                case "source-owner":
                  await affected.reservationReference.update({
                    userId: healthy.userId,
                  });
                  break;

                case "missing-source":
                  await affected.reservationReference.delete();
                  break;

                case "source-entity":
                  await affected.reservationReference.update({
                    entityId: `category-${randomUUID()}`,
                  });
                  break;

                case "source-name":
                  await affected.reservationReference.update({
                    normalizedName: "unrelated category",
                  });
                  break;

                case "destination-owner":
                case "orphaned-destination":
                  await affected.destinationReservationReference.create({
                    id: affected.destinationReservationId,
                    userId:
                      corruption === "destination-owner"
                        ? healthy.userId
                        : affected.userId,
                    entityId: `category-${randomUUID()}`,
                    scope: affected.destinationIdentity.scope,
                    normalizedName:
                      affected.destinationIdentity.normalizedName,
                    createdAt: CREATED_AT,
                  });
                  break;
              }

              const corruptedState =
                await captureMovementPersistenceState(
                  affected,
                );

              expect(corruptedState)
                .not.toStrictEqual(affectedOriginal);

              const corruptedReservationCount =
                corruption === "missing-source"
                  ? 0
                  : destinationCorruption
                    ? 2
                    : 1;

              await affected.expectCounts(
                2, 1, corruptedReservationCount, 0,
              );

              await expectMovementPersistenceUnchanged(
                healthy,
                healthyOriginal,
              );

              const expectedResult = {
                entityId: affected.entityId,
                version: sameParent ? 1 : 2,
                changed: !sameParent,
              };

              async function expectCorruptionPreserved() {
                await expectMovementPersistenceUnchanged(
                  affected,
                  corruptedState,
                );

                expect(
                  (
                    await affected.receiptReference.get()
                  ).exists,
                ).toBe(false);

                await affected.expectCounts(
                  2, 1, corruptedReservationCount, 0,
                );
              }

              await expect(
                affected.execute(),
              ).rejects.toMatchObject({
                code: "INTEGRITY_ERROR",
              });

              await expectCorruptionPreserved();

              await expectMovementPersistenceUnchanged(
                healthy,
                healthyOriginal,
              );

              const [
                affectedResult,
                healthyResult,
              ] = await Promise.allSettled([
                affected.execute(),
                healthy.execute(),
              ]);

              expect(affectedResult)
                .toMatchObject({
                  status: "rejected",
                  reason: {
                    code: "INTEGRITY_ERROR",
                  },
                });

              expect(healthyResult)
                .toStrictEqual({
                  status: "fulfilled",
                  value: expectedResult,
                });

              const healthyCommit =
                await expectIsolatedMovementCommit(
                  healthy,
                  healthyOriginal,
                  sameParent,
                );

              await expectCorruptionPreserved();

              healthy.handler.mockClear();

              for (
                let attempt = 0;
                attempt < 3;
                attempt++
              ) {
                const results =
                  await Promise.allSettled([
                    affected.execute(),
                    healthy.execute(),
                  ]);

                expect(results[0])
                  .toMatchObject({
                    status: "rejected",
                    reason: {
                      code: "INTEGRITY_ERROR",
                    },
                  });

                expect(results[1])
                  .toStrictEqual({
                    status: "fulfilled",
                    value: expectedResult,
                  });

                expect(healthy.handler)
                  .not.toHaveBeenCalled();

                await expectCorruptionPreserved();

                await expectMovementPersistenceUnchanged(
                  healthy,
                  healthyCommit.committed,
                );
              }

              expect(
                affected.handler.mock.calls.length,
              ).toBeGreaterThanOrEqual(5);

              /* -----------------------------------------
                 Explicit reservation repair
              ----------------------------------------- */

              if (destinationCorruption) {
                await affected
                  .destinationReservationReference
                  .delete();
              } else {
                await affected.reservationReference.set(
                  affected.reservation,
                );
              }

              const repairedState =
                await captureMovementPersistenceState(
                  affected,
                );

              function persistenceData(
                state: typeof repairedState,
              ) {
                return state.map(
                  (collection) =>
                    collection.map(
                      ({ id, path, data }) => ({
                        id,
                        path,
                        data,
                      }),
                    ),
                );
              }

              expect(
                persistenceData(repairedState),
              ).toStrictEqual(
                persistenceData(affectedOriginal),
              );

              await affected.expectCounts(
                2, 1, 1, 0,
              );

              await expectMovementPersistenceUnchanged(
                healthy,
                healthyCommit.committed,
              );

              affected.handler.mockClear();

              await expect(
                affected.execute(),
              ).resolves.toStrictEqual(
                expectedResult,
              );

              expect(affected.handler)
                .toHaveBeenCalledTimes(1);

              const affectedCommit =
                await expectIsolatedMovementCommit(
                  affected,
                  repairedState,
                  sameParent,
                );

              await expectMovementPersistenceUnchanged(
                healthy,
                healthyCommit.committed,
              );

              const affectedReservation =
                affectedCommit.committed[2][0];

              const healthyReservation =
                healthyCommit.committed[2][0];

              expect(affectedReservation.id)
                .toBe(healthyReservation.id);

              expect(affectedReservation.path)
                .not.toBe(healthyReservation.path);

              expect(affectedReservation.data)
                .toMatchObject({
                  userId: affected.userId,
                  entityId: affected.entityId,
                });

              expect(healthyReservation.data)
                .toMatchObject({
                  userId: healthy.userId,
                  entityId: healthy.entityId,
                });

              const affectedReceipt =
                affectedCommit.committed[3][0];

              const healthyReceipt =
                healthyCommit.committed[3][0];

              expect(affectedReceipt.id)
                .toBe(healthyReceipt.id);

              expect(affectedReceipt.path)
                .not.toBe(healthyReceipt.path);

              expect(affectedReceipt.data)
                .toMatchObject({
                  userId: affected.userId,
                  result: expectedResult,
                });

              expect(healthyReceipt.data)
                .toMatchObject({
                  userId: healthy.userId,
                  result: expectedResult,
                });

              expect(
                affectedReceipt.data.requestFingerprint,
              ).toBe(
                healthyReceipt.data.requestFingerprint,
              );

              affected.handler.mockClear();
              healthy.handler.mockClear();

              for (
                let attempt = 0;
                attempt < 3;
                attempt++
              ) {
                const results = await Promise.all([
                  affected.execute(),
                  healthy.execute(),
                ]);

                expect(results)
                  .toStrictEqual([
                    expectedResult,
                    expectedResult,
                  ]);

                expect(affected.handler)
                  .not.toHaveBeenCalled();

                expect(healthy.handler)
                  .not.toHaveBeenCalled();

                await expectMovementPersistenceUnchanged(
                  affected,
                  affectedCommit.committed,
                );

                await expectMovementPersistenceUnchanged(
                  healthy,
                  healthyCommit.committed,
                );
              }

              for (
                const fixture of [affected, healthy]
              ) {
                expect(
                  fixture.dependencies.generateEntityId,
                ).not.toHaveBeenCalled();

                await fixture.expectCounts(
                  2, 1, 1, 1,
                );
              }
            },
            120000,
          );
        },
      );
    });


    /* =====================================================
       Cross-user receipt corruption isolation
    ===================================================== */

    describe("Cross-user receipt corruption isolation", () => {
      describe.each([false, true])(
        "with reversed corrupted user=%s",
        (reverseUsers) => {
          describe.each([false, true])(
            "with same-parent movement=%s",
            (sameParent) => {
              it.each([
                "foreign-owner",
                "incorrect-identifier",
                "malformed-fingerprint",
                "inconsistent-version",
                "inconsistent-changed",
                "different-fingerprint",
                "foreign-receipt",
              ] as const)(
                "isolates %s receipt corruption",
                async (corruption) => {
                  const { first, second } =
                    await createSharedIdentifierFixtures({
                      firstSameParent: sameParent,
                      secondSameParent: sameParent,
                    });

                  const affected =
                    reverseUsers ? second : first;

                  const healthy =
                    reverseUsers ? first : second;

                  expect(affected.request)
                    .toStrictEqual(healthy.request);

                  const affectedOriginal =
                    await captureMovementPersistenceState(
                      affected,
                    );

                  const healthyOriginal =
                    await captureMovementPersistenceState(
                      healthy,
                    );

                  const expectedResult = {
                    entityId: affected.entityId,
                    version: sameParent ? 1 : 2,
                    changed: !sameParent,
                  };

                  const initialResults =
                    await Promise.all([
                      affected.execute(),
                      healthy.execute(),
                    ]);

                  expect(initialResults)
                    .toStrictEqual([
                      expectedResult,
                      expectedResult,
                    ]);

                  const affectedCommit =
                    await expectIsolatedMovementCommit(
                      affected,
                      affectedOriginal,
                      sameParent,
                    );

                  const healthyCommit =
                    await expectIsolatedMovementCommit(
                      healthy,
                      healthyOriginal,
                      sameParent,
                    );

                  const originalReceipt =
                    (
                      await affected.receiptReference.get()
                    ).data();

                  const foreignReceipt =
                    (
                      await healthy.receiptReference.get()
                    ).data();

                  if (!originalReceipt || !foreignReceipt) {
                    throw new Error(
                      "Expected both committed receipts.",
                    );
                  }

                  expect(originalReceipt.id)
                    .toBe(foreignReceipt.id);

                  expect(originalReceipt.userId)
                    .toBe(affected.userId);

                  expect(foreignReceipt.userId)
                    .toBe(healthy.userId);

                  expect(originalReceipt.requestFingerprint)
                    .toBe(
                      foreignReceipt.requestFingerprint,
                    );

                  switch (corruption) {
                    case "foreign-owner":
                      await affected.receiptReference.update({
                        userId: healthy.userId,
                      });
                      break;

                    case "incorrect-identifier":
                      await affected.receiptReference.update({
                        id: `operation-${randomUUID()}`,
                      });
                      break;

                    case "malformed-fingerprint":
                      await affected.receiptReference.update({
                        requestFingerprint: "invalid",
                      });
                      break;

                    case "inconsistent-version":
                      await affected.receiptReference.update({
                        result: {
                          ...expectedResult,
                          version: expectedResult.version + 10,
                        },
                      });
                      break;

                    case "inconsistent-changed":
                      await affected.receiptReference.update({
                        result: {
                          ...expectedResult,
                          changed: !expectedResult.changed,
                        },
                      });
                      break;

                    case "different-fingerprint":
                      await affected.receiptReference.update({
                        requestFingerprint:
                          originalReceipt.requestFingerprint ===
                          "a".repeat(64)
                            ? "b".repeat(64)
                            : "a".repeat(64),
                      });
                      break;

                    case "foreign-receipt":
                      await affected.receiptReference.set(
                        foreignReceipt,
                      );
                      break;
                  }

                  const expectedCode =
                    corruption === "different-fingerprint"
                      ? "OPERATION_ID_CONFLICT"
                      : "INTEGRITY_ERROR";

                  const corruptedState =
                    await captureMovementPersistenceState(
                      affected,
                    );

                  expect(corruptedState.slice(0, 3))
                    .toStrictEqual(
                      affectedCommit.committed.slice(0, 3),
                    );

                  expect(corruptedState[3])
                    .not.toStrictEqual(
                      affectedCommit.committed[3],
                    );

                  await expectMovementPersistenceUnchanged(
                    healthy,
                    healthyCommit.committed,
                  );

                  affected.handler.mockClear();
                  healthy.handler.mockClear();

                  await expect(
                    affected.execute(),
                  ).rejects.toMatchObject({
                    code: expectedCode,
                  });

                  expect(affected.handler)
                    .not.toHaveBeenCalled();

                  await expectMovementPersistenceUnchanged(
                    affected,
                    corruptedState,
                  );

                  await expectMovementPersistenceUnchanged(
                    healthy,
                    healthyCommit.committed,
                  );

                  for (
                    let attempt = 0;
                    attempt < 3;
                    attempt++
                  ) {
                    const submissions = [
                      {
                        fixture: affected,
                        shouldSucceed: false,
                      },
                      {
                        fixture: healthy,
                        shouldSucceed: true,
                      },
                    ];

                    if (attempt % 2 === 1) {
                      submissions.reverse();
                    }

                    const results =
                      await Promise.allSettled(
                        submissions.map(
                          ({ fixture }) =>
                            fixture.execute(),
                        ),
                      );

                    for (
                      let index = 0;
                      index < results.length;
                      index++
                    ) {
                      if (
                        submissions[index].shouldSucceed
                      ) {
                        expect(results[index])
                          .toStrictEqual({
                            status: "fulfilled",
                            value: expectedResult,
                          });
                      } else {
                        expect(results[index])
                          .toMatchObject({
                            status: "rejected",
                            reason: {
                              code: expectedCode,
                            },
                          });
                      }
                    }

                    expect(affected.handler)
                      .not.toHaveBeenCalled();

                    expect(healthy.handler)
                      .not.toHaveBeenCalled();

                    await expectMovementPersistenceUnchanged(
                      affected,
                      corruptedState,
                    );

                    await expectMovementPersistenceUnchanged(
                      healthy,
                      healthyCommit.committed,
                    );

                    await affected.expectCounts(
                      2, 1, 1, 1,
                    );

                    await healthy.expectCounts(
                      2, 1, 1, 1,
                    );
                  }

                  /* ---------------------------------------
                     Explicitly restore the original receipt.
                  --------------------------------------- */

                  await affected.receiptReference.set(
                    originalReceipt,
                  );

                  const repairedState =
                    await captureMovementPersistenceState(
                      affected,
                    );

                  expect(repairedState.slice(0, 3))
                    .toStrictEqual(
                      affectedCommit.committed.slice(0, 3),
                    );

                  expect(repairedState[3])
                    .toHaveLength(1);

                  expect(repairedState[3][0].id)
                    .toBe(
                      affectedCommit.committed[3][0].id,
                    );

                  expect(repairedState[3][0].path)
                    .toBe(
                      affectedCommit.committed[3][0].path,
                    );

                  expect(repairedState[3][0].data)
                    .toStrictEqual(originalReceipt);

                  expect(repairedState[3][0].createTime)
                    .toEqual(
                      affectedCommit.committed[3][0]
                        .createTime,
                    );

                  await expectMovementPersistenceUnchanged(
                    healthy,
                    healthyCommit.committed,
                  );

                  /* ---------------------------------------
                     Replay both repaired and healthy receipts.
                  --------------------------------------- */

                  for (
                    let attempt = 0;
                    attempt < 3;
                    attempt++
                  ) {
                    const results = await Promise.all([
                      affected.execute(),
                      healthy.execute(),
                    ]);

                    expect(results)
                      .toStrictEqual([
                        expectedResult,
                        expectedResult,
                      ]);

                    expect(affected.handler)
                      .not.toHaveBeenCalled();

                    expect(healthy.handler)
                      .not.toHaveBeenCalled();

                    await expectMovementPersistenceUnchanged(
                      affected,
                      repairedState,
                    );

                    await expectMovementPersistenceUnchanged(
                      healthy,
                      healthyCommit.committed,
                    );
                  }

                  for (
                    const fixture of [affected, healthy]
                  ) {
                    expect(fixture.handler)
                      .not.toHaveBeenCalled();

                    expect(
                      fixture.dependencies.generateEntityId,
                    ).not.toHaveBeenCalled();

                    await fixture.expectCounts(
                      2, 1, 1, 1,
                    );
                  }
                },
                120000,
              );
            },
          );
        },
      );
    });


    /* =====================================================
       Cross-user transaction failure isolation
    ===================================================== */

    describe("Cross-user transaction failure isolation", () => {
      describe.each([false, true])(
        "with affected same-parent movement=%s",
        (affectedSameParent) => {
          describe.each([false, true])(
            "with healthy same-parent movement=%s",
            (healthySameParent) => {
              describe.each([false, true])(
                "with reversed affected user=%s",
                (reverseUsers) => {
                  it.each([
                    "handler-completion",
                    "invalid-result",
                  ] as const)(
                    "isolates transaction failure at %s",
                    async (boundary) => {
                      const { first, second } =
                        await createSharedIdentifierFixtures({
                          firstSameParent: reverseUsers
                            ? healthySameParent
                            : affectedSameParent,

                          secondSameParent: reverseUsers
                            ? affectedSameParent
                            : healthySameParent,
                        });

                      const affected =
                        reverseUsers ? second : first;

                      const healthy =
                        reverseUsers ? first : second;

                      const affectedOriginal =
                        await captureMovementPersistenceState(
                          affected,
                        );

                      const healthyOriginal =
                        await captureMovementPersistenceState(
                          healthy,
                        );

                      const affectedExpected = {
                        entityId: affected.entityId,
                        version:
                          affectedSameParent ? 1 : 2,
                        changed: !affectedSameParent,
                      };

                      const healthyExpected = {
                        entityId: healthy.entityId,
                        version:
                          healthySameParent ? 1 : 2,
                        changed: !healthySameParent,
                      };

                      expect(affected.operationId)
                        .toBe(healthy.operationId);

                      expect(affected.receiptReference.path)
                        .not.toBe(
                          healthy.receiptReference.path,
                        );

                      async function expectAffectedRollback() {
                        await expectMovementPersistenceUnchanged(
                          affected,
                          affectedOriginal,
                        );

                        expect(
                          (
                            await affected.receiptReference
                              .get()
                          ).exists,
                        ).toBe(false);

                        expect(
                          (
                            await affected
                              .destinationReservationReference
                              .get()
                          ).exists,
                        ).toBe(false);

                        await affected.expectCounts(
                          2, 1, 1, 0,
                        );
                      }

                      let completedHandlers = 0;

                      function injectFailure(
                        failure: Error,
                      ) {
                        affected.handler.mockImplementationOnce(
                          async (context) => {
                            const result =
                              await handleGrowthMoveCategory(
                                context,
                              );

                            expect(result)
                              .toStrictEqual(
                                affectedExpected,
                              );

                            completedHandlers++;

                            if (
                              boundary ===
                              "handler-completion"
                            ) {
                              throw failure;
                            }

                            return {
                              ...result,
                              version: result.version + 10,
                            };
                          },
                        );
                      }

                      /* -----------------------------------
                         Failure before healthy execution
                      ----------------------------------- */

                      const initialFailure = new Error(
                        "Injected isolated movement failure",
                      );

                      injectFailure(initialFailure);

                      if (
                        boundary === "handler-completion"
                      ) {
                        await expect(
                          affected.execute(),
                        ).rejects.toBe(initialFailure);
                      } else {
                        await expect(
                          affected.execute(),
                        ).rejects.toMatchObject({
                          code: "INTEGRITY_ERROR",
                        });
                      }

                      expect(completedHandlers).toBe(1);

                      await expectAffectedRollback();

                      await expectMovementPersistenceUnchanged(
                        healthy,
                        healthyOriginal,
                      );

                      /* -----------------------------------
                         Concurrent failure and success
                      ----------------------------------- */

                      const concurrentFailure = new Error(
                        "Injected concurrent movement failure",
                      );

                      injectFailure(concurrentFailure);

                      const concurrentResults =
                        await Promise.allSettled([
                          affected.execute(),
                          healthy.execute(),
                        ]);

                      if (
                        boundary === "handler-completion"
                      ) {
                        expect(concurrentResults[0])
                          .toStrictEqual({
                            status: "rejected",
                            reason: concurrentFailure,
                          });
                      } else {
                        expect(concurrentResults[0])
                          .toMatchObject({
                            status: "rejected",
                            reason: {
                              code: "INTEGRITY_ERROR",
                            },
                          });
                      }

                      expect(concurrentResults[1])
                        .toStrictEqual({
                          status: "fulfilled",
                          value: healthyExpected,
                        });

                      expect(completedHandlers).toBe(2);

                      await expectAffectedRollback();

                      const healthyCommit =
                        await expectIsolatedMovementCommit(
                          healthy,
                          healthyOriginal,
                          healthySameParent,
                        );

                      healthy.handler.mockClear();

                      /* -----------------------------------
                         Concurrent failure and replay
                      ----------------------------------- */

                      const replayFailure = new Error(
                        "Injected failure during foreign replay",
                      );

                      injectFailure(replayFailure);

                      const replayResults =
                        await Promise.allSettled([
                          healthy.execute(),
                          affected.execute(),
                        ]);

                      expect(replayResults[0])
                        .toStrictEqual({
                          status: "fulfilled",
                          value: healthyExpected,
                        });

                      if (
                        boundary === "handler-completion"
                      ) {
                        expect(replayResults[1])
                          .toStrictEqual({
                            status: "rejected",
                            reason: replayFailure,
                          });
                      } else {
                        expect(replayResults[1])
                          .toMatchObject({
                            status: "rejected",
                            reason: {
                              code: "INTEGRITY_ERROR",
                            },
                          });
                      }

                      expect(completedHandlers).toBe(3);

                      expect(healthy.handler)
                        .not.toHaveBeenCalled();

                      await expectAffectedRollback();

                      await expectMovementPersistenceUnchanged(
                        healthy,
                        healthyCommit.committed,
                      );

                      /* -----------------------------------
                         Recover original operation
                      ----------------------------------- */

                      affected.handler.mockClear();

                      await expect(
                        affected.execute(),
                      ).resolves.toStrictEqual(
                        affectedExpected,
                      );

                      expect(affected.handler)
                        .toHaveBeenCalledTimes(1);

                      const affectedCommit =
                        await expectIsolatedMovementCommit(
                          affected,
                          affectedOriginal,
                          affectedSameParent,
                        );

                      await expectMovementPersistenceUnchanged(
                        healthy,
                        healthyCommit.committed,
                      );

                      const affectedReceipt =
                        affectedCommit.committed[3][0];

                      const healthyReceipt =
                        healthyCommit.committed[3][0];

                      expect(affectedReceipt.id)
                        .toBe(healthyReceipt.id);

                      expect(affectedReceipt.path)
                        .not.toBe(healthyReceipt.path);

                      expect(affectedReceipt.data)
                        .toMatchObject({
                          userId: affected.userId,
                          result: affectedExpected,
                        });

                      expect(healthyReceipt.data)
                        .toMatchObject({
                          userId: healthy.userId,
                          result: healthyExpected,
                        });

                      if (
                        affectedSameParent ===
                        healthySameParent
                      ) {
                        expect(
                          affectedReceipt.data
                            .requestFingerprint,
                        ).toBe(
                          healthyReceipt.data
                            .requestFingerprint,
                        );
                      } else {
                        expect(
                          affectedReceipt.data
                            .requestFingerprint,
                        ).not.toBe(
                          healthyReceipt.data
                            .requestFingerprint,
                        );
                      }

                      /* -----------------------------------
                         Concurrent historical replay
                      ----------------------------------- */

                      affected.handler.mockClear();
                      healthy.handler.mockClear();

                      for (
                        let attempt = 0;
                        attempt < 3;
                        attempt++
                      ) {
                        const submissions = [
                          {
                            fixture: affected,
                            result: affectedExpected,
                          },
                          {
                            fixture: healthy,
                            result: healthyExpected,
                          },
                        ];

                        if (attempt % 2 === 1) {
                          submissions.reverse();
                        }

                        const results =
                          await Promise.all(
                            submissions.map(
                              ({ fixture }) =>
                                fixture.execute(),
                            ),
                          );

                        expect(results)
                          .toStrictEqual(
                            submissions.map(
                              ({ result }) => result,
                            ),
                          );

                        expect(affected.handler)
                          .not.toHaveBeenCalled();

                        expect(healthy.handler)
                          .not.toHaveBeenCalled();

                        await expectMovementPersistenceUnchanged(
                          affected,
                          affectedCommit.committed,
                        );

                        await expectMovementPersistenceUnchanged(
                          healthy,
                          healthyCommit.committed,
                        );
                      }

                      for (
                        const fixture of [affected, healthy]
                      ) {
                        expect(
                          fixture.dependencies.generateEntityId,
                        ).not.toHaveBeenCalled();

                        await fixture.expectCounts(
                          2, 1, 1, 1,
                        );
                      }
                    },
                    120000,
                  );
                },
              );
            },
          );
        },
      );
    });

  },
);
