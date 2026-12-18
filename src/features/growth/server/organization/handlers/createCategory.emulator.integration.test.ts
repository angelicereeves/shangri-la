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
  prepareGrowthOrganizationRequestFor,
} from "@/features/growth/persistence/organizationRequests";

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
  handleGrowthCreateCategory,
} from "./createCategory";

/* =========================================================
   Emulator safety configuration
========================================================= */

const ENABLED =
  process.env.GROWTH_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la";

const EMULATOR_HOST = testFirestoreHost;

const TIMESTAMP = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.createCategory" as const;

const describeEmulator =
  ENABLED ? describe : describe.skip;

/* =========================================================
   Real Firestore integration
========================================================= */

describeEmulator(
  "Category creation Firestore integration",
  () => {
    let app: App | undefined;

    let database: Firestore;

    let originalEmulatorHost: string | undefined;

    let emulatorConfigured = false;

    const testUsers = new Set<string>();

    beforeAll(() => {
      originalEmulatorHost =
        process.env.FIRESTORE_EMULATOR_HOST;

      if (
        originalEmulatorHost !== undefined &&
        originalEmulatorHost !== EMULATOR_HOST
      ) {
        throw new Error(
          "Unexpected Firestore emulator host. Refusing to run.",
        );
      }

      process.env.FIRESTORE_EMULATOR_HOST =
        EMULATOR_HOST;

      emulatorConfigured = true;

      app = initializeApp(
        {
          projectId: PROJECT_ID,
        },
        `growth-category-integration-${randomUUID()}`,
      );

      database = getFirestore(app);

      if (app.options.projectId !== PROJECT_ID) {
        throw new Error(
          "Unexpected Firestore project. Refusing to run.",
        );
      }
    });

    afterEach(async () => {
      if (!database || !emulatorConfigured) {
        return;
      }

      if (
        app?.options.projectId !== PROJECT_ID ||
        process.env.FIRESTORE_EMULATOR_HOST !== EMULATOR_HOST
      ) {
        throw new Error(
          "Unsafe cleanup environment. Refusing to delete documents.",
        );
      }

      for (const userId of testUsers) {
        if (!userId.startsWith("growth-category-test-")) {
          throw new Error(
            "Unsafe test user identifier.",
          );
        }

        for (const collectionName of [
          COLLECTIONS.GROWTH_CATEGORIES,
          COLLECTIONS.GROWTH_DOMAINS,
          COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
          COLLECTIONS.GROWTH_UNIQUE_KEYS,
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
       Isolated category fixtures
    ===================================================== */

    async function createFixture(
      options: {
        seedParent?: boolean;
      } = {},
    ) {
      const userId =
        `growth-category-test-${randomUUID()}`;

      testUsers.add(userId);

      const domainId =
        `domain-${randomUUID()}`;

      const entityId =
        `category-${randomUUID()}`;

      const operationId =
        `operation-${randomUUID()}`;

      const request = {
        operationId,

        operationType: OPERATION,

        payload: {
          domainId,

          name: "Software development",

          description: "Technical learning",

          color: "#123456",

          order: 0,
        },
      };

      const parent =
        createGrowthDomainCandidate(
          {
            userId,

            generatedEntityId: domainId,

            timestamp: TIMESTAMP,
          },
          {
            name: "Professional development",

            order: 0,
          },
        );

      const constructed =
        createGrowthCategoryCandidate(
          {
            userId,

            generatedEntityId: entityId,

            timestamp: TIMESTAMP,
          },
          request.payload,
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

      const parentReference =
        domains.doc(domainId);

      const categoryReference =
        categories.doc(entityId);

      const reservationReference =
        reservations.doc(reservationId);

      const receiptReference =
        receipts.doc(operationId);

      if (options.seedParent !== false) {
        await parentReference.create(
          parent.document,
        );
      }

      const handler = vi.fn(
        handleGrowthCreateCategory,
      );

      const dependencies = {
        database,

        createTimestamp: vi.fn(
          () => TIMESTAMP,
        ),

        generateEntityId: vi.fn(
          () => entityId,
        ),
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
          reservation,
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

          reservation: reservation.data(),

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
          snapshots.map(
            (snapshot) => snapshot.size,
          ),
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
        request,
        parent,
        constructed,
        identity,
        reservationId,
        domains,
        categories,
        reservations,
        receipts,
        parentReference,
        categoryReference,
        reservationReference,
        receiptReference,
        handler,
        dependencies,
        execute,
        readDocuments,
        expectCounts,
      };
    }

    /* =====================================================
       Successful atomic persistence
    ===================================================== */

    it("commits the category, reservation, and receipt", async () => {
      const fixture = await createFixture();

      await fixture.expectCounts(1, 0, 0, 0);

      const result = await fixture.execute();

      expect(result).toStrictEqual({
        entityId: fixture.entityId,

        version: 1,

        changed: true,
      });

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("persists the canonical category document", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const documents =
        await fixture.readDocuments();

      expect(documents.category).toStrictEqual(
        fixture.constructed.document,
      );
    }, 30000);

    it("persists the authoritative parent identifier", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const documents =
        await fixture.readDocuments();

      expect(documents.category).toMatchObject({
        kind: "category",

        domainId: fixture.domainId,

        userId: fixture.userId,
      });

      expect(documents.parent?.id).toBe(
        fixture.domainId,
      );
    }, 30000);

    it("preserves the parent domain without modification", async () => {
      const fixture = await createFixture();

      const originalParent =
        await fixture.parentReference.get();

      await fixture.execute();

      const currentParent =
        await fixture.parentReference.get();

      expect(currentParent.data()).toStrictEqual(
        originalParent.data(),
      );

      expect(currentParent.updateTime).toEqual(
        originalParent.updateTime,
      );
    }, 30000);

    it("persists the authoritative scoped reservation", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const documents =
        await fixture.readDocuments();

      expect(documents.reservation).toMatchObject({
        id: fixture.reservationId,

        userId: fixture.userId,

        entityId: fixture.entityId,

        scope: fixture.identity.scope,

        normalizedName:
          fixture.identity.normalizedName,

        createdAt: TIMESTAMP,
      });
    }, 30000);

    it("persists the authoritative operation receipt", async () => {
      const fixture = await createFixture();

      const prepared =
        prepareGrowthOrganizationRequestFor(
          OPERATION,
          fixture.request,
        );

      const result = await fixture.execute();

      const documents =
        await fixture.readDocuments();

      expect(documents.receipt).toMatchObject({
        id: fixture.operationId,

        userId: fixture.userId,

        operationType: OPERATION,

        requestFingerprint:
          prepared.requestFingerprint,

        completedAt: TIMESTAMP,

        result,
      });
    }, 30000);

    it("persists consistent identifiers across all creation documents", async () => {
      const fixture = await createFixture();

      const result = await fixture.execute();

      const documents =
        await fixture.readDocuments();

      expect(documents.category?.id).toBe(
        result.entityId,
      );

      expect(documents.reservation?.entityId).toBe(
        result.entityId,
      );

      expect(documents.receipt?.result.entityId).toBe(
        result.entityId,
      );
    }, 30000);

    /* =====================================================
       Historical replay
    ===================================================== */

    it("replays a committed operation without additional documents", async () => {
      const fixture = await createFixture();

      const original = await fixture.execute();

      const replay = await fixture.execute();

      expect(replay).toStrictEqual(original);

      expect(
        fixture.handler,
      ).toHaveBeenCalledTimes(1);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("preserves all persisted documents during replay", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const original =
        await fixture.readDocuments();

      await fixture.execute();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("preserves the historical identifier and timestamp", async () => {
      const fixture = await createFixture();

      const original = await fixture.execute();

      fixture.dependencies.generateEntityId
        .mockReturnValue(
          `different-category-${randomUUID()}`,
        );

      fixture.dependencies.createTimestamp
        .mockReturnValue(
          "2026-12-16T12:00:00.000Z",
        );

      const replay = await fixture.execute();

      expect(replay).toStrictEqual(original);

      const documents =
        await fixture.readDocuments();

      expect(documents.category?.createdAt).toBe(
        TIMESTAMP,
      );

      expect(documents.receipt?.completedAt).toBe(
        TIMESTAMP,
      );

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("supports repeated committed replay", async () => {
      const fixture = await createFixture();

      const original = await fixture.execute();

      for (let attempt = 0; attempt < 5; attempt++) {
        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual(original);
      }

      expect(
        fixture.handler,
      ).toHaveBeenCalledTimes(1);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    /* =====================================================
       Scoped category creation fixtures
    ===================================================== */

    type CategoryFixture =
      Awaited<ReturnType<typeof createFixture>>;

    async function seedAdditionalDomain(
      fixture: CategoryFixture,
      name = "Personal development",
    ) {
      const domainId =
        `domain-${randomUUID()}`;

      const parent =
        createGrowthDomainCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: domainId,
            timestamp: TIMESTAMP,
          },
          {
            name,
            order: 1,
          },
        );

      const reference =
        fixture.domains.doc(domainId);

      await reference.create(
        parent.document,
      );

      return {
        domainId,
        parent,
        reference,
      };
    }

    function createAdditionalExecution(
      fixture: CategoryFixture,
      options: {
        domainId?: string;
        entityId?: string;
        operationId?: string;
        name?: string;
        timestamp?: string;
      } = {},
    ) {
      const entityId =
        options.entityId ??
        `category-${randomUUID()}`;

      const operationId =
        options.operationId ??
        `operation-${randomUUID()}`;

      const timestamp =
        options.timestamp ?? TIMESTAMP;

      const request = {
        ...fixture.request,

        operationId,

        payload: {
          ...fixture.request.payload,

          domainId:
            options.domainId ??
            fixture.domainId,

          name:
            options.name ??
            fixture.request.payload.name,
        },
      };

      const constructed =
        createGrowthCategoryCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: entityId,
            timestamp,
          },
          request.payload,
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

      const receiptReference =
        fixture.receipts.doc(operationId);

      const handler = vi.fn(
        handleGrowthCreateCategory,
      );

      const dependencies = {
        database,

        createTimestamp: vi.fn(
          () => timestamp,
        ),

        generateEntityId: vi.fn(
          () => entityId,
        ),
      };

      function execute() {
        return runGrowthOrganizationTransaction(
          OPERATION,
          {
            userId: fixture.userId,
            request,
            handler,
          },
          dependencies,
        );
      }

      return {
        entityId,
        operationId,
        timestamp,
        request,
        constructed,
        identity,
        reservationId,
        categoryReference,
        reservationReference,
        receiptReference,
        handler,
        dependencies,
        execute,
      };
    }

    /* =====================================================
       Name uniqueness within the same parent domain
    ===================================================== */

    it.each([
      "Software development",
      "SOFTWARE DEVELOPMENT",
      "software development",
      "Software Development",
      "sOfTwArE dEvElOpMeNt",
    ])(
      "rejects an equivalent category name within the same domain: %s",
      async (name) => {
        const fixture = await createFixture();

        await fixture.execute();

        const original =
          await fixture.readDocuments();

        const competing =
          createAdditionalExecution(
            fixture,
            { name },
          );

        expect(
          competing.reservationId,
        ).toBe(fixture.reservationId);

        await expect(
          competing.execute(),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(
          (await competing.categoryReference.get()).exists,
        ).toBe(false);

        expect(
          (await competing.receiptReference.get()).exists,
        ).toBe(false);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(1, 1, 1, 1);
      },
      30000,
    );

    it("permits distinct category names within the same domain", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const original =
        await fixture.readDocuments();

      const second =
        createAdditionalExecution(
          fixture,
          {
            name: "Database engineering",
          },
        );

      expect(
        second.reservationId,
      ).not.toBe(fixture.reservationId);

      const result = await second.execute();

      expect(result).toStrictEqual({
        entityId: second.entityId,
        version: 1,
        changed: true,
      });

      expect(
        (await second.categoryReference.get()).data(),
      ).toStrictEqual(
        second.constructed.document,
      );

      expect(
        (await second.reservationReference.get()).data(),
      ).toMatchObject({
        entityId: second.entityId,
        scope: second.identity.scope,
        normalizedName:
          second.identity.normalizedName,
      });

      expect(
        (await second.receiptReference.get()).data(),
      ).toMatchObject({
        result,
      });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 2, 2, 2);
    }, 30000);

    /* =====================================================
       Name isolation between parent domains
    ===================================================== */

    it.each([
      "Software development",
      "SOFTWARE DEVELOPMENT",
      "software development",
    ])(
      "permits equivalent category names in different domains: %s",
      async (name) => {
        const fixture = await createFixture();

        await fixture.execute();

        const original =
          await fixture.readDocuments();

        const secondParent =
          await seedAdditionalDomain(fixture);

        const second =
          createAdditionalExecution(
            fixture,
            {
              domainId: secondParent.domainId,
              name,
            },
          );

        expect(
          second.identity.normalizedName,
        ).toBe(
          fixture.identity.normalizedName,
        );

        expect(
          second.identity.scope,
        ).not.toStrictEqual(
          fixture.identity.scope,
        );

        expect(
          second.reservationId,
        ).not.toBe(
          fixture.reservationId,
        );

        const result = await second.execute();

        expect(result).toStrictEqual({
          entityId: second.entityId,
          version: 1,
          changed: true,
        });

        expect(
          (await second.categoryReference.get()).data(),
        ).toStrictEqual(
          second.constructed.document,
        );

        expect(
          (await second.reservationReference.get()).data(),
        ).toMatchObject({
          entityId: second.entityId,
          scope: second.identity.scope,
          normalizedName:
            second.identity.normalizedName,
        });

        expect(
          (await second.receiptReference.get()).data(),
        ).toMatchObject({
          result,
        });

        expect(
          (await secondParent.reference.get()).data(),
        ).toStrictEqual(
          secondParent.parent.document,
        );

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(2, 2, 2, 2);
      },
      30000,
    );

    it("isolates a naming conflict to its own parent domain", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const secondParent =
        await seedAdditionalDomain(fixture);

      const second =
        createAdditionalExecution(
          fixture,
          {
            domainId: secondParent.domainId,
          },
        );

      await second.execute();

      const competing =
        createAdditionalExecution(fixture);

      await expect(
        competing.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(
        (await second.categoryReference.get()).data(),
      ).toStrictEqual(
        second.constructed.document,
      );

      expect(
        (await second.reservationReference.get()).data(),
      ).toMatchObject({
        entityId: second.entityId,
      });

      await fixture.expectCounts(2, 2, 2, 2);
    }, 30000);

    /* =====================================================
       Archived category reservation protection
    ===================================================== */

    it.each([
      "Software development",
      "SOFTWARE DEVELOPMENT",
      "software development",
    ])(
      "protects an archived category reservation against %s",
      async (name) => {
        const fixture = await createFixture();

        const result = await fixture.execute();

        await fixture.categoryReference.update({
          archivedAt: TIMESTAMP,
          updatedAt: TIMESTAMP,
          version: 2,
        });

        const archived =
          await fixture.readDocuments();

        const competing =
          createAdditionalExecution(
            fixture,
            { name },
          );

        await expect(
          competing.execute(),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(
          (await competing.categoryReference.get()).exists,
        ).toBe(false);

        expect(
          (await competing.receiptReference.get()).exists,
        ).toBe(false);

        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual(result);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(archived);

        await fixture.expectCounts(1, 1, 1, 1);
      },
      30000,
    );

    it("permits the name of an archived category in another domain", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      await fixture.categoryReference.update({
        archivedAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
        version: 2,
      });

      const archived =
        await fixture.readDocuments();

      const secondParent =
        await seedAdditionalDomain(fixture);

      const second =
        createAdditionalExecution(
          fixture,
          {
            domainId: secondParent.domainId,
          },
        );

      await expect(
        second.execute(),
      ).resolves.toStrictEqual({
        entityId: second.entityId,
        version: 1,
        changed: true,
      });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(archived);

      await fixture.expectCounts(2, 2, 2, 2);
    }, 30000);


    /* =====================================================
       Parent availability and integrity
    ===================================================== */

    async function expectParentRejection(
      fixture: CategoryFixture,
      code: string,
      expectedDomains: number,
    ) {
      const original =
        await fixture.readDocuments();

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({
        code,
      });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(
        expectedDomains,
        0,
        0,
        0,
      );
    }

    it("rejects creation beneath a nonexistent domain", async () => {
      const fixture = await createFixture({
        seedParent: false,
      });

      await expectParentRejection(
        fixture,
        "REFERENCE_NOT_FOUND",
        0,
      );
    }, 30000);

    it("rejects creation beneath a deleted domain", async () => {
      const fixture = await createFixture();

      await fixture.parentReference.delete();

      await expectParentRejection(
        fixture,
        "REFERENCE_NOT_FOUND",
        0,
      );
    }, 30000);

    it("rejects creation beneath an archived domain", async () => {
      const fixture = await createFixture();

      await fixture.parentReference.update({
        archivedAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
        version: 2,
      });

      await expectParentRejection(
        fixture,
        "REFERENCE_ARCHIVED",
        1,
      );
    }, 30000);

    it.each([2, 5, 100])(
      "permits creation beneath an active domain at version %i",
      async (version) => {
        const fixture = await createFixture();

        await fixture.parentReference.update({
          version,
          updatedAt: TIMESTAMP,
        });

        const original =
          await fixture.parentReference.get();

        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual({
          entityId: fixture.entityId,
          version: 1,
          changed: true,
        });

        const current =
          await fixture.parentReference.get();

        expect(current.data()).toStrictEqual(
          original.data(),
        );

        expect(current.updateTime).toEqual(
          original.updateTime,
        );

        await fixture.expectCounts(1, 1, 1, 1);
      },
      30000,
    );

    /* =====================================================
       Corrupted authoritative parent documents
    ===================================================== */

    const parentCorruptions: Array<{
      label: string;
      changes: Record<string, unknown>;
    }> = [
      {
        label: "incorrect identifier",
        changes: {
          id: "different-domain",
        },
      },
      {
        label: "incorrect ownership",
        changes: {
          userId: "different-user",
        },
      },
      {
        label: "incorrect entity kind",
        changes: {
          kind: "category",
        },
      },
      {
        label: "zero version",
        changes: {
          version: 0,
        },
      },
      {
        label: "fractional version",
        changes: {
          version: 1.5,
        },
      },
      {
        label: "unsupported schema version",
        changes: {
          schemaVersion: 999,
        },
      },
      {
        label: "incorrect normalized name",
        changes: {
          normalizedName: "unrelated name",
        },
      },
      {
        label: "invalid creation timestamp",
        changes: {
          createdAt: "invalid",
        },
      },
      {
        label: "invalid update timestamp",
        changes: {
          updatedAt: "invalid",
        },
      },
      {
        label: "invalid archive timestamp",
        changes: {
          archivedAt: "invalid",
        },
      },
      {
        label: "unexpected persisted field",
        changes: {
          unexpectedField: true,
        },
      },
    ];

    it.each(parentCorruptions)(
      "rejects a parent domain with $label",
      async ({ changes }) => {
        const fixture = await createFixture();

        await fixture.parentReference.set({
          ...fixture.parent.document,
          ...changes,
        });

        await expectParentRejection(
          fixture,
          "INTEGRITY_ERROR",
          1,
        );
      },
      30000,
    );

    /* =====================================================
       Parent validation precedence
    ===================================================== */

    it("prioritizes an archived parent over an occupied reservation", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      await fixture.parentReference.update({
        archivedAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
        version: 2,
      });

      const original =
        await fixture.readDocuments();

      const competing =
        createAdditionalExecution(fixture);

      await expect(
        competing.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      expect(
        (await competing.categoryReference.get()).exists,
      ).toBe(false);

      expect(
        (await competing.receiptReference.get()).exists,
      ).toBe(false);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    it("prioritizes a missing parent over an occupied reservation", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      await fixture.parentReference.delete();

      const original =
        await fixture.readDocuments();

      const competing =
        createAdditionalExecution(fixture);

      await expect(
        competing.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(
        (await competing.categoryReference.get()).exists,
      ).toBe(false);

      expect(
        (await competing.receiptReference.get()).exists,
      ).toBe(false);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(0, 1, 1, 1);
    }, 30000);

    it("prioritizes parent corruption over a naming conflict", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      await fixture.parentReference.update({
        userId: "different-user",
      });

      const original =
        await fixture.readDocuments();

      const competing =
        createAdditionalExecution(fixture);

      await expect(
        competing.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        (await competing.categoryReference.get()).exists,
      ).toBe(false);

      expect(
        (await competing.receiptReference.get()).exists,
      ).toBe(false);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    /* =====================================================
       Historical replay following parent changes
    ===================================================== */

    it.each([
      "archived",
      "deleted",
      "corrupted",
    ] as const)(
      "preserves historical replay when the parent is %s",
      async (state) => {
        const fixture = await createFixture();

        const result = await fixture.execute();

        if (state === "archived") {
          await fixture.parentReference.update({
            archivedAt: TIMESTAMP,
            updatedAt: TIMESTAMP,
            version: 2,
          });
        } else if (state === "deleted") {
          await fixture.parentReference.delete();
        } else {
          await fixture.parentReference.update({
            userId: "different-user",
          });
        }

        const original =
          await fixture.readDocuments();

        fixture.handler.mockClear();

        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual(result);

        expect(
          fixture.handler,
        ).not.toHaveBeenCalled();

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(
          state === "deleted" ? 0 : 1,
          1,
          1,
          1,
        );
      },
      30000,
    );

    /* =====================================================
       Recovery following parent availability failures
    ===================================================== */

    it("permits the original operation after its missing parent becomes available", async () => {
      const fixture = await createFixture({
        seedParent: false,
      });

      await expectParentRejection(
        fixture,
        "REFERENCE_NOT_FOUND",
        0,
      );

      await fixture.parentReference.create(
        fixture.parent.document,
      );

      const result = await fixture.execute();

      expect(result).toStrictEqual({
        entityId: fixture.entityId,
        version: 1,
        changed: true,
      });

      await fixture.expectCounts(1, 1, 1, 1);

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);
    }, 30000);

    it("permits the original operation after its archived parent is restored", async () => {
      const fixture = await createFixture();

      await fixture.parentReference.update({
        archivedAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
        version: 2,
      });

      await expectParentRejection(
        fixture,
        "REFERENCE_ARCHIVED",
        1,
      );

      await fixture.parentReference.set({
        ...fixture.parent.document,
        version: 3,
        updatedAt: TIMESTAMP,
      });

      const result = await fixture.execute();

      expect(result).toStrictEqual({
        entityId: fixture.entityId,
        version: 1,
        changed: true,
      });

      await fixture.expectCounts(1, 1, 1, 1);

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);
    }, 30000);

    it("permits the original operation after parent corruption is repaired", async () => {
      const fixture = await createFixture();

      await fixture.parentReference.update({
        userId: "different-user",
      });

      await expectParentRejection(
        fixture,
        "INTEGRITY_ERROR",
        1,
      );

      await fixture.parentReference.set(
        fixture.parent.document,
      );

      const result = await fixture.execute();

      expect(result).toStrictEqual({
        entityId: fixture.entityId,
        version: 1,
        changed: true,
      });

      await fixture.expectCounts(1, 1, 1, 1);

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);
    }, 30000);


    /* =====================================================
       Historical operation identifier conflicts
    ===================================================== */

    it.each([
      {
        label: "name",
        changes: {
          name: "Database engineering",
        },
      },
      {
        label: "name capitalization",
        changes: {
          name: "SOFTWARE DEVELOPMENT",
        },
      },
      {
        label: "description",
        changes: {
          description: "Different description",
        },
      },
      {
        label: "color",
        changes: {
          color: "#654321",
        },
      },
      {
        label: "order",
        changes: {
          order: 5,
        },
      },
    ])(
      "rejects reuse of an operation identifier with a different $label",
      async ({ changes }) => {
        const fixture = await createFixture();

        const result = await fixture.execute();

        const original =
          await fixture.readDocuments();

        const competingEntityId =
          `category-${randomUUID()}`;

        fixture.dependencies.generateEntityId
          .mockReturnValue(competingEntityId);

        await expect(
          fixture.execute({
            ...fixture.request,

            payload: {
              ...fixture.request.payload,

              ...changes,
            },
          }),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(
          fixture.handler,
        ).toHaveBeenCalledTimes(1);

        expect(
          (
            await fixture.categories
              .doc(competingEntityId)
              .get()
          ).exists,
        ).toBe(false);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(1, 1, 1, 1);

        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual(result);
      },
      30000,
    );

    /* =====================================================
       Parent-scoped operation identifier conflicts
    ===================================================== */

    it("rejects reuse of an operation identifier in another valid domain", async () => {
      const fixture = await createFixture();

      const result = await fixture.execute();

      const original =
        await fixture.readDocuments();

      const secondParent =
        await seedAdditionalDomain(fixture);

      const competing =
        createAdditionalExecution(
          fixture,
          {
            domainId: secondParent.domainId,

            operationId: fixture.operationId,
          },
        );

      expect(
        competing.reservationId,
      ).not.toBe(fixture.reservationId);

      await expect(
        competing.execute(),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(
        competing.handler,
      ).not.toHaveBeenCalled();

      expect(
        (await competing.categoryReference.get()).exists,
      ).toBe(false);

      expect(
        (await competing.reservationReference.get()).exists,
      ).toBe(false);

      expect(
        (await secondParent.reference.get()).data(),
      ).toStrictEqual(
        secondParent.parent.document,
      );

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(2, 1, 1, 1);

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);
    }, 30000);

    it("rejects a conflicting operation before resolving a nonexistent destination domain", async () => {
      const fixture = await createFixture();

      const result = await fixture.execute();

      const original =
        await fixture.readDocuments();

      const competing =
        createAdditionalExecution(
          fixture,
          {
            domainId: `missing-domain-${randomUUID()}`,

            operationId: fixture.operationId,
          },
        );

      await expect(
        competing.execute(),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(
        competing.handler,
      ).not.toHaveBeenCalled();

      expect(
        (await competing.categoryReference.get()).exists,
      ).toBe(false);

      expect(
        (await competing.reservationReference.get()).exists,
      ).toBe(false);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1, 1);

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);
    }, 30000);

    /* =====================================================
       Optional payload field conflicts
    ===================================================== */

    it.each([
      "description",
      "color",
    ] as const)(
      "rejects removal of historical optional field %s",
      async (field) => {
        const fixture = await createFixture();

        const result = await fixture.execute();

        const original =
          await fixture.readDocuments();

        const payload = {
          ...fixture.request.payload,
        };

        Reflect.deleteProperty(
          payload,
          field,
        );

        await expect(
          fixture.execute({
            ...fixture.request,
            payload,
          }),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(
          fixture.handler,
        ).toHaveBeenCalledTimes(1);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(1, 1, 1, 1);

        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual(result);
      },
      30000,
    );

    /* =====================================================
       Historical conflicts following parent changes
    ===================================================== */

    it.each([
      "archived",
      "deleted",
      "corrupted",
    ] as const)(
      "prioritizes an operation conflict when the original parent is %s",
      async (state) => {
        const fixture = await createFixture();

        const result = await fixture.execute();

        if (state === "archived") {
          await fixture.parentReference.update({
            archivedAt: TIMESTAMP,
            updatedAt: TIMESTAMP,
            version: 2,
          });
        } else if (state === "deleted") {
          await fixture.parentReference.delete();
        } else {
          await fixture.parentReference.update({
            userId: "different-user",
          });
        }

        const original =
          await fixture.readDocuments();

        fixture.handler.mockClear();

        await expect(
          fixture.execute({
            ...fixture.request,

            payload: {
              ...fixture.request.payload,

              name: "Different category",
            },
          }),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(
          fixture.handler,
        ).not.toHaveBeenCalled();

        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual(result);

        expect(
          fixture.handler,
        ).not.toHaveBeenCalled();

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(
          state === "deleted" ? 0 : 1,
          1,
          1,
          1,
        );
      },
      30000,
    );

    /* =====================================================
       Repeated conflicting operation attempts
    ===================================================== */

    it("preserves the original operation through repeated conflicting requests", async () => {
      const fixture = await createFixture();

      const result = await fixture.execute();

      const original =
        await fixture.readDocuments();

      for (let attempt = 1; attempt <= 5; attempt++) {
        const competing =
          createAdditionalExecution(
            fixture,
            {
              operationId: fixture.operationId,

              name: `Conflicting category ${attempt}`,
            },
          );

        await expect(
          competing.execute(),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(
          competing.handler,
        ).not.toHaveBeenCalled();

        expect(
          (await competing.categoryReference.get()).exists,
        ).toBe(false);

        expect(
          (await competing.reservationReference.get()).exists,
        ).toBe(false);
      }

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);


    /* =====================================================
       Persisted corruption assertion helper
    ===================================================== */

    async function expectCategoryCorruptionRejected(
      fixture: CategoryFixture,
      expectedCategories = 1,
      expectedDomains = 1,
    ) {
      const original =
        await fixture.readDocuments();

      const competing =
        createAdditionalExecution(fixture);

      await expect(
        competing.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        (await competing.categoryReference.get()).exists,
      ).toBe(false);

      expect(
        (await competing.receiptReference.get()).exists,
      ).toBe(false);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(
        expectedDomains,
        expectedCategories,
        1,
        1,
      );
    }

    /* =====================================================
       Missing and inconsistent reservation holders
    ===================================================== */

    it("rejects a reservation whose category holder no longer exists", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      await fixture.categoryReference.delete();

      await expectCategoryCorruptionRejected(
        fixture,
        0,
      );
    }, 30000);

    it("rejects a reservation pointing to a nonexistent category", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      await fixture.reservationReference.update({
        entityId: `missing-category-${randomUUID()}`,
      });

      await expectCategoryCorruptionRejected(
        fixture,
      );
    }, 30000);

    it("rejects a holder with a different canonical name", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const replacement =
        createGrowthCategoryCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: fixture.entityId,
            timestamp: TIMESTAMP,
          },
          {
            ...fixture.request.payload,
            name: "Unrelated category",
          },
        );

      await fixture.categoryReference.set(
        replacement.document,
      );

      await expectCategoryCorruptionRejected(
        fixture,
      );
    }, 30000);

    it("rejects a reservation whose holder belongs to another valid domain", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const secondParent =
        await seedAdditionalDomain(fixture);

      const replacement =
        createGrowthCategoryCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: fixture.entityId,
            timestamp: TIMESTAMP,
          },
          {
            ...fixture.request.payload,
            domainId: secondParent.domainId,
          },
        );

      await fixture.categoryReference.set(
        replacement.document,
      );

      await expectCategoryCorruptionRejected(
        fixture,
        1,
        2,
      );

      expect(
        (await secondParent.reference.get()).data(),
      ).toStrictEqual(
        secondParent.parent.document,
      );
    }, 30000);

    it("rejects a holder whose persisted parent no longer exists", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const replacement =
        createGrowthCategoryCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: fixture.entityId,
            timestamp: TIMESTAMP,
          },
          {
            ...fixture.request.payload,
            domainId: `missing-domain-${randomUUID()}`,
          },
        );

      await fixture.categoryReference.set(
        replacement.document,
      );

      await expectCategoryCorruptionRejected(
        fixture,
      );
    }, 30000);

    it("rejects a reservation already owned by the generated category", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const original =
        await fixture.readDocuments();

      const competing =
        createAdditionalExecution(
          fixture,
          {
            entityId: fixture.entityId,
          },
        );

      await expect(
        competing.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        (await competing.receiptReference.get()).exists,
      ).toBe(false);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1, 1);
    }, 30000);

    /* =====================================================
       Malformed reservation documents
    ===================================================== */

    const reservationCorruptions: Array<{
      label: string;
      changes: Record<string, unknown>;
    }> = [
      {
        label: "incorrect identifier",
        changes: {
          id: "incorrect-reservation",
        },
      },
      {
        label: "incorrect ownership",
        changes: {
          userId: "different-user",
        },
      },
      {
        label: "empty holder identifier",
        changes: {
          entityId: "",
        },
      },
      {
        label: "incorrect normalized name",
        changes: {
          normalizedName: "unrelated name",
        },
      },
      {
        label: "invalid scope",
        changes: {
          scope: "invalid-scope",
        },
      },
      {
        label: "invalid creation timestamp",
        changes: {
          createdAt: "invalid",
        },
      },
      {
        label: "unexpected persisted field",
        changes: {
          unexpectedField: true,
        },
      },
    ];

    it.each(reservationCorruptions)(
      "rejects a category reservation with $label",
      async ({ changes }) => {
        const fixture = await createFixture();

        await fixture.execute();

        const original =
          await fixture.reservationReference.get();

        await fixture.reservationReference.set({
          ...original.data(),
          ...changes,
        });

        await expectCategoryCorruptionRejected(
          fixture,
        );
      },
      30000,
    );

    it("rejects a reservation containing another valid category scope", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const secondParent =
        await seedAdditionalDomain(fixture);

      const second =
        createAdditionalExecution(
          fixture,
          {
            domainId: secondParent.domainId,
          },
        );

      await fixture.reservationReference.update({
        scope: second.identity.scope,
      });

      await expectCategoryCorruptionRejected(
        fixture,
        1,
        2,
      );
    }, 30000);

    /* =====================================================
       Malformed authoritative category holders
    ===================================================== */

    const holderCorruptions: Array<{
      label: string;
      changes: Record<string, unknown>;
    }> = [
      {
        label: "incorrect identifier",
        changes: {
          id: "different-category",
        },
      },
      {
        label: "incorrect ownership",
        changes: {
          userId: "different-user",
        },
      },
      {
        label: "incorrect entity kind",
        changes: {
          kind: "domain",
        },
      },
      {
        label: "subcategory discriminator",
        changes: {
          kind: "subcategory",
        },
      },
      {
        label: "empty parent identifier",
        changes: {
          domainId: "",
        },
      },
      {
        label: "zero version",
        changes: {
          version: 0,
        },
      },
      {
        label: "fractional version",
        changes: {
          version: 1.5,
        },
      },
      {
        label: "unsupported schema version",
        changes: {
          schemaVersion: 999,
        },
      },
      {
        label: "incorrect normalized name",
        changes: {
          normalizedName: "unrelated name",
        },
      },
      {
        label: "invalid creation timestamp",
        changes: {
          createdAt: "invalid",
        },
      },
      {
        label: "invalid update timestamp",
        changes: {
          updatedAt: "invalid",
        },
      },
      {
        label: "invalid archive timestamp",
        changes: {
          archivedAt: "invalid",
        },
      },
      {
        label: "unexpected persisted field",
        changes: {
          unexpectedField: true,
        },
      },
    ];

    it.each(holderCorruptions)(
      "rejects a category reservation holder with $label",
      async ({ changes }) => {
        const fixture = await createFixture();

        await fixture.execute();

        const original =
          await fixture.categoryReference.get();

        await fixture.categoryReference.set({
          ...original.data(),
          ...changes,
        });

        await expectCategoryCorruptionRejected(
          fixture,
        );
      },
      30000,
    );


    /* =====================================================
       Reservation holder ancestor corruption
    ===================================================== */

    async function createAlternateHolderParent(
      fixture: CategoryFixture,
    ) {
      const secondParent =
        await seedAdditionalDomain(fixture);

      const replacement =
        createGrowthCategoryCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: fixture.entityId,
            timestamp: TIMESTAMP,
          },
          {
            ...fixture.request.payload,
            domainId: secondParent.domainId,
          },
        );

      await fixture.categoryReference.set(
        replacement.document,
      );

      return secondParent;
    }

    const holderAncestorCorruptions: Array<{
      label: string;
      changes: Record<string, unknown>;
    }> = [
      {
        label: "incorrect identifier",
        changes: {
          id: "different-domain",
        },
      },
      {
        label: "incorrect ownership",
        changes: {
          userId: "different-user",
        },
      },
      {
        label: "incorrect discriminator",
        changes: {
          kind: "category",
        },
      },
      {
        label: "invalid version",
        changes: {
          version: 0,
        },
      },
      {
        label: "unsupported schema version",
        changes: {
          schemaVersion: 999,
        },
      },
      {
        label: "incorrect normalized name",
        changes: {
          normalizedName: "unrelated name",
        },
      },
      {
        label: "invalid archive timestamp",
        changes: {
          archivedAt: "invalid",
        },
      },
      {
        label: "unexpected persisted field",
        changes: {
          unexpectedField: true,
        },
      },
    ];

    it.each(holderAncestorCorruptions)(
      "rejects a reservation holder ancestor with $label",
      async ({ changes }) => {
        const fixture = await createFixture();

        await fixture.execute();

        const secondParent =
          await createAlternateHolderParent(
            fixture,
          );

        await secondParent.reference.set({
          ...secondParent.parent.document,
          ...changes,
        });

        const corruptedAncestor =
          await secondParent.reference.get();

        await expectCategoryCorruptionRejected(
          fixture,
          1,
          2,
        );

        const currentAncestor =
          await secondParent.reference.get();

        expect(
          currentAncestor.data(),
        ).toStrictEqual(
          corruptedAncestor.data(),
        );

        expect(
          currentAncestor.updateTime,
        ).toEqual(
          corruptedAncestor.updateTime,
        );
      },
      30000,
    );

    it("rejects a holder whose alternate parent has been deleted", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const secondParent =
        await createAlternateHolderParent(
          fixture,
        );

      await secondParent.reference.delete();

      await expectCategoryCorruptionRejected(
        fixture,
        1,
        1,
      );

      expect(
        (await secondParent.reference.get()).exists,
      ).toBe(false);
    }, 30000);

    it("rejects an inconsistent holder scope even when its alternate parent is archived", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const secondParent =
        await createAlternateHolderParent(
          fixture,
        );

      await secondParent.reference.update({
        archivedAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
        version: 2,
      });

      const originalAncestor =
        await secondParent.reference.get();

      await expectCategoryCorruptionRejected(
        fixture,
        1,
        2,
      );

      expect(
        (await secondParent.reference.get()).data(),
      ).toStrictEqual(
        originalAncestor.data(),
      );
    }, 30000);

    /* =====================================================
       Historical operation receipt corruption
    ===================================================== */

    const receiptCorruptions: Array<{
      label: string;
      changes: Record<string, unknown>;
      expectedCode?: "INTEGRITY_ERROR" | "OPERATION_ID_CONFLICT";
    }> = [
      {
        label: "incorrect identifier",
        changes: {
          id: "different-operation",
        },
      },
      {
        label: "incorrect ownership",
        changes: {
          userId: "different-user",
        },
      },
      {
        label: "different supported operation type",
        changes: {
          operationType: "organization.createDomain",
        },
        expectedCode: "OPERATION_ID_CONFLICT",
      },
      {
        label: "unsupported operation type",
        changes: {
          operationType: "organization.unsupportedOperation",
        },
      },
      {
        label: "malformed operation type",
        changes: {
          operationType: 123,
        },
      },
      {
        label: "invalid fingerprint",
        changes: {
          requestFingerprint: "invalid",
        },
      },
      {
        label: "invalid completion timestamp",
        changes: {
          completedAt: "invalid",
        },
      },
      {
        label: "unexpected persisted field",
        changes: {
          unexpectedField: true,
        },
      },
      {
        label: "empty result identifier",
        changes: {
          result: {
            entityId: "",
            version: 1,
            changed: true,
          },
        },
      },
      {
        label: "invalid result identifier",
        changes: {
          result: {
            entityId: "invalid/entity",
            version: 1,
            changed: true,
          },
        },
      },
      {
        label: "incorrect creation version",
        changes: {
          result: {
            entityId: "category-001",
            version: 2,
            changed: true,
          },
        },
      },
      {
        label: "fractional creation version",
        changes: {
          result: {
            entityId: "category-001",
            version: 1.5,
            changed: true,
          },
        },
      },
      {
        label: "unchanged creation result",
        changes: {
          result: {
            entityId: "category-001",
            version: 1,
            changed: false,
          },
        },
      },
      {
        label: "unexpected result field",
        changes: {
          result: {
            entityId: "category-001",
            version: 1,
            changed: true,
            unexpectedField: true,
          },
        },
      },
    ];

    it.each(receiptCorruptions)(
      "rejects a historical category receipt with $label",
      async ({
        changes,
        expectedCode = "INTEGRITY_ERROR",
      }) => {
        const fixture = await createFixture();

        await fixture.execute();

        const originalReceipt =
          await fixture.receiptReference.get();

        await fixture.receiptReference.set({
          ...originalReceipt.data(),
          ...changes,
        });

        const corrupted =
          await fixture.readDocuments();

        fixture.handler.mockClear();

        await expect(
          fixture.execute(),
        ).rejects.toMatchObject({
          code: expectedCode,
        });

        expect(
          fixture.handler,
        ).not.toHaveBeenCalled();

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(corrupted);

        await fixture.expectCounts(1, 1, 1, 1);
      },
      30000,
    );

    /* =====================================================
       Missing historical receipt fields
    ===================================================== */

    it.each([
      "requestFingerprint",
      "completedAt",
      "result",
    ])(
      "rejects a historical receipt missing %s",
      async (field) => {
        const fixture = await createFixture();

        await fixture.execute();

        const snapshot =
          await fixture.receiptReference.get();

        const document = snapshot.data();

        if (!document) {
          throw new Error(
            "Expected committed receipt.",
          );
        }

        Reflect.deleteProperty(
          document,
          field,
        );

        await fixture.receiptReference.set(
          document,
        );

        const corrupted =
          await fixture.readDocuments();

        fixture.handler.mockClear();

        await expect(
          fixture.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(
          fixture.handler,
        ).not.toHaveBeenCalled();

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(corrupted);

        await fixture.expectCounts(1, 1, 1, 1);
      },
      30000,
    );

    /* =====================================================
       Receipt corruption precedence
    ===================================================== */

    it.each([
      "archived",
      "deleted",
      "corrupted",
    ] as const)(
      "rejects a corrupted receipt before resolving a %s parent",
      async (state) => {
        const fixture = await createFixture();

        await fixture.execute();

        await fixture.receiptReference.update({
          requestFingerprint: "invalid",
        });

        if (state === "archived") {
          await fixture.parentReference.update({
            archivedAt: TIMESTAMP,
            updatedAt: TIMESTAMP,
            version: 2,
          });
        } else if (state === "deleted") {
          await fixture.parentReference.delete();
        } else {
          await fixture.parentReference.update({
            userId: "different-user",
          });
        }

        const original =
          await fixture.readDocuments();

        fixture.handler.mockClear();

        await expect(
          fixture.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(
          fixture.handler,
        ).not.toHaveBeenCalled();

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(
          state === "deleted" ? 0 : 1,
          1,
          1,
          1,
        );
      },
      30000,
    );


    /* =====================================================
       Native concurrent category creation
    ===================================================== */

    type AdditionalExecution =
      ReturnType<typeof createAdditionalExecution>;

    async function expectCommittedExecution(
      execution: AdditionalExecution,
    ) {
      const result = {
        entityId: execution.entityId,
        version: 1,
        changed: true,
      };

      expect(
        (await execution.categoryReference.get()).data(),
      ).toStrictEqual(
        execution.constructed.document,
      );

      expect(
        (await execution.reservationReference.get()).data(),
      ).toMatchObject({
        entityId: execution.entityId,
        scope: execution.identity.scope,
        normalizedName:
          execution.identity.normalizedName,
      });

      expect(
        (await execution.receiptReference.get()).data(),
      ).toMatchObject({
        result,
      });

      return result;
    }

    async function expectRejectedExecution(
      execution: AdditionalExecution,
    ) {
      expect(
        (await execution.categoryReference.get()).exists,
      ).toBe(false);

      expect(
        (await execution.receiptReference.get()).exists,
      ).toBe(false);
    }

    /* =====================================================
       Concurrent equivalent names within one domain
    ===================================================== */

    it.each([
      [
        "Software development",
        "Software development",
      ],
      [
        "Software development",
        "SOFTWARE DEVELOPMENT",
      ],
      [
        "software development",
        "Software Development",
      ],
      [
        "SOFTWARE DEVELOPMENT",
        "sOfTwArE dEvElOpMeNt",
      ],
    ])(
      "allows exactly one concurrent acquisition of %s and %s",
      async (firstName, secondName) => {
        const fixture = await createFixture();

        const originalParent =
          await fixture.parentReference.get();

        const first =
          createAdditionalExecution(
            fixture,
            {
              name: firstName,
            },
          );

        const second =
          createAdditionalExecution(
            fixture,
            {
              name: secondName,
            },
          );

        expect(
          first.reservationId,
        ).toBe(second.reservationId);

        const executions = [first, second];

        const outcomes =
          await Promise.allSettled(
            executions.map(
              (execution) => execution.execute(),
            ),
          );

        const successful =
          outcomes.filter(
            (outcome) =>
              outcome.status === "fulfilled",
          );

        const rejected =
          outcomes.filter(
            (outcome) =>
              outcome.status === "rejected",
          );

        expect(successful).toHaveLength(1);
        expect(rejected).toHaveLength(1);

        const winnerIndex =
          outcomes.findIndex(
            (outcome) =>
              outcome.status === "fulfilled",
          );

        const loserIndex =
          outcomes.findIndex(
            (outcome) =>
              outcome.status === "rejected",
          );

        const winner = executions[winnerIndex];
        const loser = executions[loserIndex];

        const result =
          await expectCommittedExecution(
            winner,
          );

        expect(
          outcomes[winnerIndex],
        ).toMatchObject({
          status: "fulfilled",
          value: result,
        });

        expect(
          outcomes[loserIndex],
        ).toMatchObject({
          status: "rejected",
          reason: {
            code: "VALIDATION_FAILED",
          },
        });

        await expectRejectedExecution(
          loser,
        );

        await fixture.expectCounts(
          1,
          1,
          1,
          1,
        );

        const currentParent =
          await fixture.parentReference.get();

        expect(
          currentParent.data(),
        ).toStrictEqual(
          originalParent.data(),
        );

        expect(
          currentParent.updateTime,
        ).toEqual(
          originalParent.updateTime,
        );

        await expect(
          winner.execute(),
        ).resolves.toStrictEqual(result);

        await expect(
          loser.execute(),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        await fixture.expectCounts(
          1,
          1,
          1,
          1,
        );
      },
      60000,
    );

    /* =====================================================
       Concurrent distinct names within one domain
    ===================================================== */

    it.each([
      [
        "Software development",
        "Database engineering",
      ],
      [
        "Frontend development",
        "Backend development",
      ],
      [
        "Professional writing",
        "Public speaking",
      ],
    ])(
      "commits concurrent distinct categories %s and %s",
      async (firstName, secondName) => {
        const fixture = await createFixture();

        const originalParent =
          await fixture.parentReference.get();

        const first =
          createAdditionalExecution(
            fixture,
            {
              name: firstName,
            },
          );

        const second =
          createAdditionalExecution(
            fixture,
            {
              name: secondName,
            },
          );

        expect(
          first.reservationId,
        ).not.toBe(second.reservationId);

        const outcomes =
          await Promise.allSettled([
            first.execute(),
            second.execute(),
          ]);

        const firstResult =
          await expectCommittedExecution(
            first,
          );

        const secondResult =
          await expectCommittedExecution(
            second,
          );

        expect(outcomes).toStrictEqual([
          {
            status: "fulfilled",
            value: firstResult,
          },
          {
            status: "fulfilled",
            value: secondResult,
          },
        ]);

        await fixture.expectCounts(
          1,
          2,
          2,
          2,
        );

        const currentParent =
          await fixture.parentReference.get();

        expect(
          currentParent.data(),
        ).toStrictEqual(
          originalParent.data(),
        );

        expect(
          currentParent.updateTime,
        ).toEqual(
          originalParent.updateTime,
        );
      },
      60000,
    );

    /* =====================================================
       Concurrent equivalent names across parent scopes
    ===================================================== */

    it.each([
      [
        "Software development",
        "Software development",
      ],
      [
        "Software development",
        "SOFTWARE DEVELOPMENT",
      ],
      [
        "software development",
        "Software Development",
      ],
    ])(
      "commits equivalent concurrent names in separate domains: %s and %s",
      async (firstName, secondName) => {
        const fixture = await createFixture();

        const secondParent =
          await seedAdditionalDomain(
            fixture,
          );

        const originalFirstParent =
          await fixture.parentReference.get();

        const originalSecondParent =
          await secondParent.reference.get();

        const first =
          createAdditionalExecution(
            fixture,
            {
              name: firstName,
            },
          );

        const second =
          createAdditionalExecution(
            fixture,
            {
              domainId: secondParent.domainId,
              name: secondName,
            },
          );

        expect(
          first.identity.normalizedName,
        ).toBe(
          second.identity.normalizedName,
        );

        expect(
          first.reservationId,
        ).not.toBe(
          second.reservationId,
        );

        const outcomes =
          await Promise.allSettled([
            first.execute(),
            second.execute(),
          ]);

        const firstResult =
          await expectCommittedExecution(
            first,
          );

        const secondResult =
          await expectCommittedExecution(
            second,
          );

        expect(outcomes).toStrictEqual([
          {
            status: "fulfilled",
            value: firstResult,
          },
          {
            status: "fulfilled",
            value: secondResult,
          },
        ]);

        await fixture.expectCounts(
          2,
          2,
          2,
          2,
        );

        const currentFirstParent =
          await fixture.parentReference.get();

        const currentSecondParent =
          await secondParent.reference.get();

        expect(
          currentFirstParent.data(),
        ).toStrictEqual(
          originalFirstParent.data(),
        );

        expect(
          currentSecondParent.data(),
        ).toStrictEqual(
          originalSecondParent.data(),
        );

        expect(
          currentFirstParent.updateTime,
        ).toEqual(
          originalFirstParent.updateTime,
        );

        expect(
          currentSecondParent.updateTime,
        ).toEqual(
          originalSecondParent.updateTime,
        );
      },
      60000,
    );


    /* =====================================================
       Concurrent identical operation identifiers
    ===================================================== */

    it.each([
      "identical metadata",
      "different generated identifiers",
      "different generated timestamps",
      "different identifiers and timestamps",
    ] as const)(
      "commits one historical result with concurrent identical requests and %s",
      async (scenario) => {
        const fixture = await createFixture();

        const first =
          createAdditionalExecution(fixture);

        const second =
          createAdditionalExecution(
            fixture,
            {
              operationId: first.operationId,

              entityId:
                scenario === "identical metadata" ||
                scenario === "different generated timestamps"
                  ? first.entityId
                  : undefined,

              timestamp:
                scenario === "different generated timestamps" ||
                scenario === "different identifiers and timestamps"
                  ? "2026-12-15T13:00:00.000Z"
                  : first.timestamp,
            },
          );

        expect(
          first.request,
        ).toStrictEqual(second.request);

        const originalParent =
          await fixture.parentReference.get();

        const outcomes =
          await Promise.allSettled([
            first.execute(),
            second.execute(),
          ]);

        expect(outcomes[0].status).toBe(
          "fulfilled",
        );

        expect(outcomes[1].status).toBe(
          "fulfilled",
        );

        if (
          outcomes[0].status !== "fulfilled" ||
          outcomes[1].status !== "fulfilled"
        ) {
          throw new Error(
            "Expected both requests to resolve.",
          );
        }

        const result = outcomes[0].value;

        expect(
          outcomes[1].value,
        ).toStrictEqual(result);

        expect(result).toMatchObject({
          version: 1,
          changed: true,
        });

        expect([
          first.entityId,
          second.entityId,
        ]).toContain(result.entityId);

        const receipt =
          await first.receiptReference.get();

        const committed =
          [first, second].find(
            (execution) =>
              execution.entityId === result.entityId &&
              execution.timestamp === receipt.data()?.completedAt,
          );

        if (!committed) {
          throw new Error(
            "Could not identify committed execution.",
          );
        }

        await expectCommittedExecution(
          committed,
        );

        for (const execution of [first, second]) {
          if (
            execution.entityId !== result.entityId
          ) {
            expect(
              (await execution.categoryReference.get()).exists,
            ).toBe(false);
          }
        }

        await fixture.expectCounts(
          1,
          1,
          1,
          1,
        );

        const currentParent =
          await fixture.parentReference.get();

        expect(
          currentParent.data(),
        ).toStrictEqual(
          originalParent.data(),
        );

        expect(
          currentParent.updateTime,
        ).toEqual(
          originalParent.updateTime,
        );

        const originalCategory =
          await committed.categoryReference.get();

        const originalReservation =
          await committed.reservationReference.get();

        first.handler.mockClear();
        second.handler.mockClear();

        await expect(
          first.execute(),
        ).resolves.toStrictEqual(result);

        await expect(
          second.execute(),
        ).resolves.toStrictEqual(result);

        expect(
          first.handler,
        ).not.toHaveBeenCalled();

        expect(
          second.handler,
        ).not.toHaveBeenCalled();

        expect(
          (await committed.categoryReference.get()).updateTime,
        ).toEqual(
          originalCategory.updateTime,
        );

        expect(
          (await committed.reservationReference.get()).updateTime,
        ).toEqual(
          originalReservation.updateTime,
        );

        expect(
          (await committed.receiptReference.get()).updateTime,
        ).toEqual(receipt.updateTime);

        await fixture.expectCounts(
          1,
          1,
          1,
          1,
        );
      },
      60000,
    );

    /* =====================================================
       Concurrent conflicting operation identifiers
    ===================================================== */

    it.each([
      "different names",
      "equivalent normalized names",
      "different parent domains",
      "different names and parent domains",
    ] as const)(
      "rejects one concurrent operation identifier conflict with %s",
      async (scenario) => {
        const fixture = await createFixture();

        const first =
          createAdditionalExecution(fixture);

        const differentParent =
          scenario === "different parent domains" ||
          scenario === "different names and parent domains";

        const secondParent =
          differentParent
            ? await seedAdditionalDomain(fixture)
            : undefined;

        const second =
          createAdditionalExecution(
            fixture,
            {
              operationId: first.operationId,

              domainId: secondParent?.domainId,

              name:
                scenario === "equivalent normalized names"
                  ? "SOFTWARE DEVELOPMENT"
                  : scenario === "different parent domains"
                    ? first.request.payload.name
                    : "Database engineering",
            },
          );

        expect(
          first.request,
        ).not.toStrictEqual(
          second.request,
        );

        const originalParent =
          await fixture.parentReference.get();

        const originalSecondParent =
          secondParent
            ? await secondParent.reference.get()
            : undefined;

        const executions = [first, second];

        const outcomes =
          await Promise.allSettled(
            executions.map(
              (execution) => execution.execute(),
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
        ).toHaveLength(1);

        const winnerIndex =
          outcomes.findIndex(
            (outcome) =>
              outcome.status === "fulfilled",
          );

        const loserIndex =
          outcomes.findIndex(
            (outcome) =>
              outcome.status === "rejected",
          );

        const winner =
          executions[winnerIndex];

        const loser =
          executions[loserIndex];

        const result =
          await expectCommittedExecution(
            winner,
          );

        expect(
          outcomes[winnerIndex],
        ).toMatchObject({
          status: "fulfilled",
          value: result,
        });

        expect(
          outcomes[loserIndex],
        ).toMatchObject({
          status: "rejected",
          reason: {
            code: "OPERATION_ID_CONFLICT",
          },
        });

        expect(
          (await loser.categoryReference.get()).exists,
        ).toBe(false);

        if (
          loser.reservationId !== winner.reservationId
        ) {
          expect(
            (await loser.reservationReference.get()).exists,
          ).toBe(false);
        }

        const originalReceipt =
          await winner.receiptReference.get();

        expect(
          originalReceipt.data(),
        ).toMatchObject({
          result,
        });

        winner.handler.mockClear();
        loser.handler.mockClear();

        await expect(
          winner.execute(),
        ).resolves.toStrictEqual(result);

        await expect(
          loser.execute(),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(
          winner.handler,
        ).not.toHaveBeenCalled();

        expect(
          loser.handler,
        ).not.toHaveBeenCalled();

        const currentReceipt =
          await winner.receiptReference.get();

        expect(
          currentReceipt.data(),
        ).toStrictEqual(
          originalReceipt.data(),
        );

        expect(
          currentReceipt.updateTime,
        ).toEqual(
          originalReceipt.updateTime,
        );

        const currentParent =
          await fixture.parentReference.get();

        expect(
          currentParent.data(),
        ).toStrictEqual(
          originalParent.data(),
        );

        expect(
          currentParent.updateTime,
        ).toEqual(
          originalParent.updateTime,
        );

        if (
          secondParent &&
          originalSecondParent
        ) {
          const currentSecondParent =
            await secondParent.reference.get();

          expect(
            currentSecondParent.data(),
          ).toStrictEqual(
            originalSecondParent.data(),
          );

          expect(
            currentSecondParent.updateTime,
          ).toEqual(
            originalSecondParent.updateTime,
          );
        }

        await fixture.expectCounts(
          differentParent ? 2 : 1,
          1,
          1,
          1,
        );
      },
      60000,
    );


    /* =====================================================
       Multi-request name contention
    ===================================================== */

    it.each([3, 5])(
      "commits exactly one category among %i competing name acquisitions",
      async (count) => {
        const fixture = await createFixture();

        const names = [
          "Software development",
          "SOFTWARE DEVELOPMENT",
          "software development",
          "Software Development",
          "sOfTwArE dEvElOpMeNt",
        ];

        const executions =
          Array.from(
            { length: count },
            (_, index) =>
              createAdditionalExecution(
                fixture,
                {
                  name: names[index],
                },
              ),
          );

        expect(
          new Set(
            executions.map(
              (execution) =>
                execution.reservationId,
            ),
          ).size,
        ).toBe(1);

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

        const winnerIndex =
          outcomes.findIndex(
            (outcome) =>
              outcome.status === "fulfilled",
          );

        const winner =
          executions[winnerIndex];

        const result =
          await expectCommittedExecution(
            winner,
          );

        expect(
          outcomes[winnerIndex],
        ).toMatchObject({
          status: "fulfilled",
          value: result,
        });

        for (
          let index = 0;
          index < executions.length;
          index++
        ) {
          if (index === winnerIndex) {
            continue;
          }

          expect(
            outcomes[index],
          ).toMatchObject({
            status: "rejected",
            reason: {
              code: "VALIDATION_FAILED",
            },
          });

          await expectRejectedExecution(
            executions[index],
          );
        }

        await fixture.expectCounts(
          1,
          1,
          1,
          1,
        );

        await expect(
          winner.execute(),
        ).resolves.toStrictEqual(result);
      },
      90000,
    );

    /* =====================================================
       Multi-request historical replay
    ===================================================== */

    it.each([3, 5])(
      "resolves %i concurrent identical requests to one committed result",
      async (count) => {
        const fixture = await createFixture();

        const operationId =
          `operation-${randomUUID()}`;

        const executions =
          Array.from(
            { length: count },
            () =>
              createAdditionalExecution(
                fixture,
                {
                  operationId,
                },
              ),
          );

        const outcomes =
          await Promise.allSettled(
            executions.map(
              (execution) =>
                execution.execute(),
            ),
          );

        expect(
          outcomes.every(
            (outcome) =>
              outcome.status === "fulfilled",
          ),
        ).toBe(true);

        const first = outcomes[0];

        if (first.status !== "fulfilled") {
          throw new Error(
            "Expected a committed historical result.",
          );
        }

        const result = first.value;

        for (const outcome of outcomes) {
          expect(outcome).toMatchObject({
            status: "fulfilled",
            value: result,
          });
        }

        const winner =
          executions.find(
            (execution) =>
              execution.entityId === result.entityId,
          );

        if (!winner) {
          throw new Error(
            "Missing committed execution.",
          );
        }

        await expectCommittedExecution(
          winner,
        );

        for (const execution of executions) {
          if (
            execution.entityId !== winner.entityId
          ) {
            expect(
              (await execution.categoryReference.get()).exists,
            ).toBe(false);
          }

          execution.handler.mockClear();
        }

        await fixture.expectCounts(
          1,
          1,
          1,
          1,
        );

        const replays =
          await Promise.all(
            executions.map(
              (execution) =>
                execution.execute(),
            ),
          );

        for (const replay of replays) {
          expect(replay).toStrictEqual(result);
        }

        for (const execution of executions) {
          expect(
            execution.handler,
          ).not.toHaveBeenCalled();
        }

        await fixture.expectCounts(
          1,
          1,
          1,
          1,
        );
      },
      90000,
    );

    /* =====================================================
       Multi-request operation identifier conflicts
    ===================================================== */

    it.each([3, 5])(
      "commits exactly one of %i conflicting requests sharing an operation identifier",
      async (count) => {
        const fixture = await createFixture();

        const operationId =
          `operation-${randomUUID()}`;

        const executions =
          Array.from(
            { length: count },
            (_, index) =>
              createAdditionalExecution(
                fixture,
                {
                  operationId,
                  name: `Category ${index + 1}`,
                },
              ),
          );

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

        const winnerIndex =
          outcomes.findIndex(
            (outcome) =>
              outcome.status === "fulfilled",
          );

        const winner =
          executions[winnerIndex];

        const result =
          await expectCommittedExecution(
            winner,
          );

        expect(
          outcomes[winnerIndex],
        ).toMatchObject({
          status: "fulfilled",
          value: result,
        });

        for (
          let index = 0;
          index < executions.length;
          index++
        ) {
          if (index === winnerIndex) {
            continue;
          }

          const loser =
            executions[index];

          expect(
            outcomes[index],
          ).toMatchObject({
            status: "rejected",
            reason: {
              code: "OPERATION_ID_CONFLICT",
            },
          });

          expect(
            (await loser.categoryReference.get()).exists,
          ).toBe(false);

          expect(
            (await loser.reservationReference.get()).exists,
          ).toBe(false);
        }

        await fixture.expectCounts(
          1,
          1,
          1,
          1,
        );

        await expect(
          winner.execute(),
        ).resolves.toStrictEqual(result);
      },
      90000,
    );

    /* =====================================================
       Independent concurrent operations
    ===================================================== */

    it("commits five independent category creations within one domain", async () => {
      const fixture = await createFixture();

      const originalParent =
        await fixture.parentReference.get();

      const executions =
        Array.from(
          { length: 5 },
          (_, index) =>
            createAdditionalExecution(
              fixture,
              {
                name: `Independent category ${index + 1}`,
              },
            ),
        );

      const outcomes =
        await Promise.allSettled(
          executions.map(
            (execution) =>
              execution.execute(),
          ),
        );

      for (
        let index = 0;
        index < executions.length;
        index++
      ) {
        const result =
          await expectCommittedExecution(
            executions[index],
          );

        expect(
          outcomes[index],
        ).toMatchObject({
          status: "fulfilled",
          value: result,
        });
      }

      await fixture.expectCounts(
        1,
        5,
        5,
        5,
      );

      const currentParent =
        await fixture.parentReference.get();

      expect(
        currentParent.data(),
      ).toStrictEqual(
        originalParent.data(),
      );

      expect(
        currentParent.updateTime,
      ).toEqual(
        originalParent.updateTime,
      );
    }, 90000);

    it("commits equivalent category names concurrently across three domains", async () => {
      const fixture = await createFixture();

      const secondParent =
        await seedAdditionalDomain(
          fixture,
          "Personal development",
        );

      const thirdParent =
        await seedAdditionalDomain(
          fixture,
          "Creative development",
        );

      const executions = [
        createAdditionalExecution(fixture),

        createAdditionalExecution(
          fixture,
          {
            domainId: secondParent.domainId,
          },
        ),

        createAdditionalExecution(
          fixture,
          {
            domainId: thirdParent.domainId,
          },
        ),
      ];

      expect(
        new Set(
          executions.map(
            (execution) =>
              execution.reservationId,
          ),
        ).size,
      ).toBe(3);

      const outcomes =
        await Promise.allSettled(
          executions.map(
            (execution) =>
              execution.execute(),
          ),
        );

      for (
        let index = 0;
        index < executions.length;
        index++
      ) {
        const result =
          await expectCommittedExecution(
            executions[index],
          );

        expect(
          outcomes[index],
        ).toMatchObject({
          status: "fulfilled",
          value: result,
        });
      }

      await fixture.expectCounts(
        3,
        3,
        3,
        3,
      );
    }, 90000);

    /* =====================================================
       Mixed contention and independent operations
    ===================================================== */

    it("isolates competing name acquisitions from independent concurrent creations", async () => {
      const fixture = await createFixture();

      const secondParent =
        await seedAdditionalDomain(fixture);

      const competing = [
        createAdditionalExecution(fixture),

        createAdditionalExecution(
          fixture,
          {
            name: "SOFTWARE DEVELOPMENT",
          },
        ),

        createAdditionalExecution(
          fixture,
          {
            name: "software development",
          },
        ),
      ];

      const independent = [
        createAdditionalExecution(
          fixture,
          {
            name: "Database engineering",
          },
        ),

        createAdditionalExecution(
          fixture,
          {
            domainId: secondParent.domainId,
          },
        ),
      ];

      const executions = [
        ...competing,
        ...independent,
      ];

      const outcomes =
        await Promise.allSettled(
          executions.map(
            (execution) =>
              execution.execute(),
          ),
        );

      const competingOutcomes =
        outcomes.slice(0, competing.length);

      expect(
        competingOutcomes.filter(
          (outcome) =>
            outcome.status === "fulfilled",
        ),
      ).toHaveLength(1);

      for (
        let index = 0;
        index < competing.length;
        index++
      ) {
        const outcome =
          competingOutcomes[index];

        if (outcome.status === "fulfilled") {
          const result =
            await expectCommittedExecution(
              competing[index],
            );

          expect(
            outcome.value,
          ).toStrictEqual(result);
        } else {
          expect(
            outcome.reason,
          ).toMatchObject({
            code: "VALIDATION_FAILED",
          });

          await expectRejectedExecution(
            competing[index],
          );
        }
      }

      for (
        let index = 0;
        index < independent.length;
        index++
      ) {
        const result =
          await expectCommittedExecution(
            independent[index],
          );

        expect(
          outcomes[competing.length + index],
        ).toMatchObject({
          status: "fulfilled",
          value: result,
        });
      }

      await fixture.expectCounts(
        2,
        3,
        3,
        3,
      );
    }, 90000);

    /* =====================================================
       Recovery following concurrent name contention
    ===================================================== */

    it("allows losing operation identifiers to be reused with available names", async () => {
      const fixture = await createFixture();

      const executions =
        Array.from(
          { length: 3 },
          () =>
            createAdditionalExecution(
              fixture,
            ),
        );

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

      const winnerIndex =
        outcomes.findIndex(
          (outcome) =>
            outcome.status === "fulfilled",
        );

      const winner =
        executions[winnerIndex];

      const winningResult =
        await expectCommittedExecution(
          winner,
        );

      const recoveryExecutions: AdditionalExecution[] = [];

      for (
        let index = 0;
        index < executions.length;
        index++
      ) {
        if (index === winnerIndex) {
          continue;
        }

        const loser =
          executions[index];

        expect(
          outcomes[index],
        ).toMatchObject({
          status: "rejected",
          reason: {
            code: "VALIDATION_FAILED",
          },
        });

        await expectRejectedExecution(
          loser,
        );

        recoveryExecutions.push(
          createAdditionalExecution(
            fixture,
            {
              operationId: loser.operationId,
              entityId: loser.entityId,
              name: `Recovered category ${index + 1}`,
            },
          ),
        );
      }

      const recoveryResults =
        await Promise.all(
          recoveryExecutions.map(
            (execution) =>
              execution.execute(),
          ),
        );

      for (
        let index = 0;
        index < recoveryExecutions.length;
        index++
      ) {
        const result =
          await expectCommittedExecution(
            recoveryExecutions[index],
          );

        expect(
          recoveryResults[index],
        ).toStrictEqual(result);
      }

      await expect(
        winner.execute(),
      ).resolves.toStrictEqual(
        winningResult,
      );

      await expectCommittedExecution(
        winner,
      );

      await fixture.expectCounts(
        1,
        3,
        3,
        3,
      );
    }, 90000);


    /* =====================================================
       Native transaction rollback after staged writes
    ===================================================== */

    it.each([
      "Injected transaction failure",
      "Injected persistence failure",
      "Injected handler completion failure",
    ])(
      "rolls back staged category creation following %s",
      async (message) => {
        const fixture = await createFixture();

        const original =
          await fixture.readDocuments();

        const originalParent =
          await fixture.parentReference.get();

        const failure = new Error(message);

        const failingHandler:
          typeof handleGrowthCreateCategory =
          async (context) => {
            await handleGrowthCreateCategory(
              context,
            );

            throw failure;
          };

        await expect(
          runGrowthOrganizationTransaction(
            OPERATION,
            {
              userId: fixture.userId,
              request: fixture.request,
              handler: failingHandler,
            },
            fixture.dependencies,
          ),
        ).rejects.toThrow(message);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(
          1,
          0,
          0,
          0,
        );

        expect(
          (await fixture.parentReference.get()).updateTime,
        ).toEqual(
          originalParent.updateTime,
        );

        const result =
          await fixture.execute();

        expect(result).toStrictEqual({
          entityId: fixture.entityId,
          version: 1,
          changed: true,
        });

        await fixture.expectCounts(
          1,
          1,
          1,
          1,
        );

        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual(result);
      },
      30000,
    );

    /* =====================================================
       Rollback following invalid handler results
    ===================================================== */

    it.each([
      "incorrect entity identifier",
      "incorrect version",
      "incorrect changed flag",
    ] as const)(
      "rolls back staged writes following an invalid result with %s",
      async (scenario) => {
        const fixture = await createFixture();

        const original =
          await fixture.readDocuments();

        const invalidHandler:
          typeof handleGrowthCreateCategory =
          async (context) => {
            const result =
              await handleGrowthCreateCategory(
                context,
              );

            const invalidResult = {
              ...result,
            };

            if (
              scenario === "incorrect entity identifier"
            ) {
              invalidResult.entityId =
                "different-category";
            } else if (
              scenario === "incorrect version"
            ) {
              Object.assign(
                invalidResult,
                { version: 2 },
              );
            } else {
              Object.assign(
                invalidResult,
                { changed: false },
              );
            }

            return invalidResult;
          };

        await expect(
          runGrowthOrganizationTransaction(
            OPERATION,
            {
              userId: fixture.userId,
              request: fixture.request,
              handler: invalidHandler,
            },
            fixture.dependencies,
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(
          1,
          0,
          0,
          0,
        );

        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual({
          entityId: fixture.entityId,
          version: 1,
          changed: true,
        });

        await fixture.expectCounts(
          1,
          1,
          1,
          1,
        );
      },
      30000,
    );

    /* =====================================================
       Generated category identifier collisions
    ===================================================== */

    it("preserves an existing category when a new creation collides with its identifier", async () => {
      const fixture = await createFixture();

      const originalResult =
        await fixture.execute();

      const original =
        await fixture.readDocuments();

      const competing =
        createAdditionalExecution(
          fixture,
          {
            entityId: fixture.entityId,
            name: "Database engineering",
          },
        );

      expect(
        competing.reservationId,
      ).not.toBe(
        fixture.reservationId,
      );

      await expect(
        competing.execute(),
      ).rejects.toMatchObject({
        code: 6,
      });

      expect(
        (await competing.reservationReference.get()).exists,
      ).toBe(false);

      expect(
        (await competing.receiptReference.get()).exists,
      ).toBe(false);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(
        1,
        1,
        1,
        1,
      );

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(
        originalResult,
      );
    }, 30000);

    it("rolls back a generated identifier collision across different parent domains", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const original =
        await fixture.readDocuments();

      const secondParent =
        await seedAdditionalDomain(
          fixture,
        );

      const competing =
        createAdditionalExecution(
          fixture,
          {
            entityId: fixture.entityId,
            domainId: secondParent.domainId,
          },
        );

      expect(
        competing.reservationId,
      ).not.toBe(
        fixture.reservationId,
      );

      await expect(
        competing.execute(),
      ).rejects.toMatchObject({
        code: 6,
      });

      expect(
        (await competing.reservationReference.get()).exists,
      ).toBe(false);

      expect(
        (await competing.receiptReference.get()).exists,
      ).toBe(false);

      expect(
        (await secondParent.reference.get()).data(),
      ).toStrictEqual(
        secondParent.parent.document,
      );

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(
        2,
        1,
        1,
        1,
      );
    }, 30000);

    it("permits recovery from a generated category identifier collision", async () => {
      const fixture = await createFixture();

      const originalResult =
        await fixture.execute();

      const original =
        await fixture.readDocuments();

      const competing =
        createAdditionalExecution(
          fixture,
          {
            entityId: fixture.entityId,
            name: "Database engineering",
          },
        );

      await expect(
        competing.execute(),
      ).rejects.toMatchObject({
        code: 6,
      });

      expect(
        (await competing.reservationReference.get()).exists,
      ).toBe(false);

      expect(
        (await competing.receiptReference.get()).exists,
      ).toBe(false);

      const recovery =
        createAdditionalExecution(
          fixture,
          {
            operationId: competing.operationId,
            name: competing.request.payload.name,
          },
        );

      expect(
        recovery.request,
      ).toStrictEqual(
        competing.request,
      );

      expect(
        recovery.entityId,
      ).not.toBe(
        competing.entityId,
      );

      const result =
        await recovery.execute();

      expect(result).toStrictEqual(
        await expectCommittedExecution(
          recovery,
        ),
      );

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(
        originalResult,
      );

      await fixture.expectCounts(
        1,
        2,
        2,
        2,
      );
    }, 30000);


    /* =====================================================
       Concurrent parent modification
    ===================================================== */

    const PARENT_MODIFICATION_TIMESTAMP =
      "2026-12-15T13:00:00.000Z";

    async function modifyParentConcurrently(
      fixture: CategoryFixture,
      changes: Record<string, unknown>,
    ) {
      await database.runTransaction(
        async (transaction) => {
          const snapshot =
            await transaction.get(
              fixture.parentReference,
            );

          if (!snapshot.exists) {
            throw new Error(
              "Expected an existing parent domain.",
            );
          }

          transaction.update(
            fixture.parentReference,
            {
              ...changes,
              updatedAt:
                PARENT_MODIFICATION_TIMESTAMP,
              version: 2,
            },
          );
        },
      );
    }

    /* =====================================================
       Concurrent non-lifecycle parent modifications
    ===================================================== */

    it.each([
      {
        label: "description",
        changes: {
          description: "Updated parent description",
        },
      },
      {
        label: "color",
        changes: {
          color: "#654321",
        },
      },
      {
        label: "order",
        changes: {
          order: 5,
        },
      },
    ])(
      "preserves concurrent parent $label changes during category creation",
      async ({ changes }) => {
        const fixture = await createFixture();

        const outcomes =
          await Promise.allSettled([
            fixture.execute(),

            modifyParentConcurrently(
              fixture,
              changes,
            ),
          ]);

        expect(outcomes[0]).toMatchObject({
          status: "fulfilled",
          value: {
            entityId: fixture.entityId,
            version: 1,
            changed: true,
          },
        });

        expect(outcomes[1].status).toBe(
          "fulfilled",
        );

        const documents =
          await fixture.readDocuments();

        expect(documents.parent).toStrictEqual({
          ...fixture.parent.document,
          ...changes,
          updatedAt:
            PARENT_MODIFICATION_TIMESTAMP,
          version: 2,
        });

        expect(
          documents.category,
        ).toStrictEqual(
          fixture.constructed.document,
        );

        expect(
          documents.reservation,
        ).toMatchObject({
          entityId: fixture.entityId,
          scope: fixture.identity.scope,
        });

        expect(
          documents.receipt,
        ).toMatchObject({
          result: {
            entityId: fixture.entityId,
            version: 1,
            changed: true,
          },
        });

        await fixture.expectCounts(
          1,
          1,
          1,
          1,
        );

        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual({
          entityId: fixture.entityId,
          version: 1,
          changed: true,
        });

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(documents);
      },
      90000,
    );

    /* =====================================================
       Concurrent parent archival
    ===================================================== */

    it.each([
      "creation submitted first",
      "archival submitted first",
    ] as const)(
      "maintains atomic consistency during concurrent archival with %s",
      async (scenario) => {
        const fixture = await createFixture();

        const archiveParent = () =>
          modifyParentConcurrently(
            fixture,
            {
              archivedAt:
                PARENT_MODIFICATION_TIMESTAMP,
            },
          );

        let creationPromise:
          ReturnType<typeof fixture.execute>;

        let archivalPromise:
          Promise<void>;

        if (
          scenario === "creation submitted first"
        ) {
          creationPromise =
            fixture.execute();

          archivalPromise =
            archiveParent();
        } else {
          archivalPromise =
            archiveParent();

          creationPromise =
            fixture.execute();
        }

        const [creation, archival] =
          await Promise.allSettled([
            creationPromise,
            archivalPromise,
          ]);

        expect(archival.status).toBe(
          "fulfilled",
        );

        const documents =
          await fixture.readDocuments();

        expect(
          documents.parent,
        ).toStrictEqual({
          ...fixture.parent.document,
          archivedAt:
            PARENT_MODIFICATION_TIMESTAMP,
          updatedAt:
            PARENT_MODIFICATION_TIMESTAMP,
          version: 2,
        });

        if (
          creation.status === "fulfilled"
        ) {
          expect(
            creation.value,
          ).toStrictEqual({
            entityId: fixture.entityId,
            version: 1,
            changed: true,
          });

          expect(
            documents.category,
          ).toStrictEqual(
            fixture.constructed.document,
          );

          expect(
            documents.reservation,
          ).toMatchObject({
            entityId: fixture.entityId,
            scope: fixture.identity.scope,
          });

          expect(
            documents.receipt,
          ).toMatchObject({
            result: creation.value,
          });

          await fixture.expectCounts(
            1,
            1,
            1,
            1,
          );

          fixture.handler.mockClear();

          await expect(
            fixture.execute(),
          ).resolves.toStrictEqual(
            creation.value,
          );

          expect(
            fixture.handler,
          ).not.toHaveBeenCalled();
        } else {
          expect(
            creation.reason,
          ).toMatchObject({
            code: "REFERENCE_ARCHIVED",
          });

          expect(
            documents.category,
          ).toBeUndefined();

          expect(
            documents.reservation,
          ).toBeUndefined();

          expect(
            documents.receipt,
          ).toBeUndefined();

          await fixture.expectCounts(
            1,
            0,
            0,
            0,
          );

          await expect(
            fixture.execute(),
          ).rejects.toMatchObject({
            code: "REFERENCE_ARCHIVED",
          });
        }

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(documents);

        const competing =
          createAdditionalExecution(
            fixture,
            {
              name: "Another category",
            },
          );

        await expect(
          competing.execute(),
        ).rejects.toMatchObject({
          code: "REFERENCE_ARCHIVED",
        });

        await expectRejectedExecution(
          competing,
        );

        expect(
          (await competing.reservationReference.get()).exists,
        ).toBe(false);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(documents);
      },
      90000,
    );

    /* =====================================================
       Concurrent parent restoration
    ===================================================== */

    it("maintains atomic consistency during concurrent parent restoration", async () => {
      const fixture = await createFixture();

      await fixture.parentReference.update({
        archivedAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
        version: 2,
      });

      const restoredParent = {
        ...fixture.parent.document,
        version: 3,
        updatedAt:
          PARENT_MODIFICATION_TIMESTAMP,
      };

      const restoration =
        database.runTransaction(
          async (transaction) => {
            const snapshot =
              await transaction.get(
                fixture.parentReference,
              );

            if (!snapshot.exists) {
              throw new Error(
                "Expected an archived parent.",
              );
            }

            transaction.set(
              fixture.parentReference,
              restoredParent,
            );
          },
        );

      const [creation, restored] =
        await Promise.allSettled([
          fixture.execute(),
          restoration,
        ]);

      expect(restored.status).toBe(
        "fulfilled",
      );

      expect(
        (await fixture.parentReference.get()).data(),
      ).toStrictEqual(restoredParent);

      if (
        creation.status === "fulfilled"
      ) {
        expect(
          creation.value,
        ).toStrictEqual({
          entityId: fixture.entityId,
          version: 1,
          changed: true,
        });

        await fixture.expectCounts(
          1,
          1,
          1,
          1,
        );
      } else {
        expect(
          creation.reason,
        ).toMatchObject({
          code: "REFERENCE_ARCHIVED",
        });

        await fixture.expectCounts(
          1,
          0,
          0,
          0,
        );
      }

      const result =
        await fixture.execute();

      expect(result).toStrictEqual({
        entityId: fixture.entityId,
        version: 1,
        changed: true,
      });

      const documents =
        await fixture.readDocuments();

      expect(
        documents.parent,
      ).toStrictEqual(restoredParent);

      expect(
        documents.category,
      ).toStrictEqual(
        fixture.constructed.document,
      );

      expect(
        documents.reservation,
      ).toMatchObject({
        entityId: fixture.entityId,
        scope: fixture.identity.scope,
      });

      expect(
        documents.receipt,
      ).toMatchObject({
        result,
      });

      await fixture.expectCounts(
        1,
        1,
        1,
        1,
      );
    }, 90000);


    /* =====================================================
       Cross-user parent isolation
    ===================================================== */

    it.each([
      "active",
      "archived",
      "corrupted",
    ] as const)(
      "cannot resolve another user's %s parent domain",
      async (state) => {
        const first = await createFixture();
        const second = await createFixture();

        if (state === "archived") {
          await second.parentReference.update({
            archivedAt: TIMESTAMP,
            updatedAt: TIMESTAMP,
            version: 2,
          });
        } else if (state === "corrupted") {
          await second.parentReference.update({
            userId: "different-user",
          });
        }

        const originalFirst =
          await first.readDocuments();

        const originalSecond =
          await second.readDocuments();

        const competing =
          createAdditionalExecution(
            first,
            {
              domainId: second.domainId,
            },
          );

        await expect(
          competing.execute(),
        ).rejects.toMatchObject({
          code: "REFERENCE_NOT_FOUND",
        });

        await expectRejectedExecution(
          competing,
        );

        expect(
          (await competing.reservationReference.get()).exists,
        ).toBe(false);

        expect(
          await first.readDocuments(),
        ).toStrictEqual(originalFirst);

        expect(
          await second.readDocuments(),
        ).toStrictEqual(originalSecond);

        await first.expectCounts(
          1, 0, 0, 0,
        );

        await second.expectCounts(
          1, 0, 0, 0,
        );
      },
      30000,
    );

    /* =====================================================
       Identical identifiers across user boundaries
    ===================================================== */

    async function createSharedParentFixture() {
      const first = await createFixture();

      const second = await createFixture({
        seedParent: false,
      });

      const parent =
        createGrowthDomainCandidate(
          {
            userId: second.userId,
            generatedEntityId: first.domainId,
            timestamp: TIMESTAMP,
          },
          {
            name: "Professional development",
            order: 0,
          },
        );

      const parentReference =
        second.domains.doc(first.domainId);

      await parentReference.create(
        parent.document,
      );

      return {
        first,
        second,
        parent,
        parentReference,
      };
    }

    it("isolates identical category names and parent identifiers between users", async () => {
      const {
        first,
        second,
        parentReference,
        parent,
      } = await createSharedParentFixture();

      const originalResult =
        await first.execute();

      const originalFirst =
        await first.readDocuments();

      const competing =
        createAdditionalExecution(
          second,
          {
            domainId: first.domainId,
            name: first.request.payload.name,
          },
        );

      expect(
        competing.reservationId,
      ).toBe(first.reservationId);

      expect(
        competing.reservationReference.path,
      ).not.toBe(
        first.reservationReference.path,
      );

      const result =
        await competing.execute();

      expect(result).toStrictEqual(
        await expectCommittedExecution(
          competing,
        ),
      );

      expect(
        await first.readDocuments(),
      ).toStrictEqual(originalFirst);

      expect(
        (await parentReference.get()).data(),
      ).toStrictEqual(parent.document);

      await expect(
        first.execute(),
      ).resolves.toStrictEqual(
        originalResult,
      );

      await first.expectCounts(
        1, 1, 1, 1,
      );

      await second.expectCounts(
        1, 1, 1, 1,
      );
    }, 30000);

    it("isolates identical operation and entity identifiers between users", async () => {
      const {
        first,
        second,
      } = await createSharedParentFixture();

      const competing =
        createAdditionalExecution(
          second,
          {
            domainId: first.domainId,
            operationId: first.operationId,
            entityId: first.entityId,
            name: first.request.payload.name,
          },
        );

      expect(
        competing.request,
      ).toStrictEqual(first.request);

      const outcomes =
        await Promise.allSettled([
          first.execute(),
          competing.execute(),
        ]);

      const expectedResult = {
        entityId: first.entityId,
        version: 1,
        changed: true,
      };

      expect(outcomes).toStrictEqual([
        {
          status: "fulfilled",
          value: expectedResult,
        },
        {
          status: "fulfilled",
          value: expectedResult,
        },
      ]);

      const firstDocuments =
        await first.readDocuments();

      expect(
        firstDocuments.category,
      ).toStrictEqual(
        first.constructed.document,
      );

      expect(
        firstDocuments.reservation,
      ).toMatchObject({
        userId: first.userId,
        entityId: first.entityId,
      });

      expect(
        firstDocuments.receipt,
      ).toMatchObject({
        userId: first.userId,
        result: expectedResult,
      });

      await expectCommittedExecution(
        competing,
      );

      expect(
        (await competing.categoryReference.get()).data(),
      ).toMatchObject({
        userId: second.userId,
      });

      expect(
        (await competing.reservationReference.get()).data(),
      ).toMatchObject({
        userId: second.userId,
      });

      expect(
        (await competing.receiptReference.get()).data(),
      ).toMatchObject({
        userId: second.userId,
      });

      await first.expectCounts(
        1, 1, 1, 1,
      );

      await second.expectCounts(
        1, 1, 1, 1,
      );

      first.handler.mockClear();
      competing.handler.mockClear();

      await expect(
        first.execute(),
      ).resolves.toStrictEqual(
        expectedResult,
      );

      await expect(
        competing.execute(),
      ).resolves.toStrictEqual(
        expectedResult,
      );

      expect(
        first.handler,
      ).not.toHaveBeenCalled();

      expect(
        competing.handler,
      ).not.toHaveBeenCalled();
    }, 60000);

    it("permits different payloads sharing an operation identifier across users", async () => {
      const {
        first,
        second,
      } = await createSharedParentFixture();

      await first.execute();

      const originalFirst =
        await first.readDocuments();

      const competing =
        createAdditionalExecution(
          second,
          {
            domainId: first.domainId,
            operationId: first.operationId,
            name: "Database engineering",
          },
        );

      const result =
        await competing.execute();

      expect(result).toStrictEqual(
        await expectCommittedExecution(
          competing,
        ),
      );

      expect(
        await first.readDocuments(),
      ).toStrictEqual(originalFirst);

      await first.expectCounts(
        1, 1, 1, 1,
      );

      await second.expectCounts(
        1, 1, 1, 1,
      );
    }, 30000);

    /* =====================================================
       Cross-user corruption isolation
    ===================================================== */

    it.each([
      "category",
      "reservation",
      "receipt",
    ] as const)(
      "isolates another user's corrupted %s document",
      async (documentType) => {
        const {
          first,
          second,
        } = await createSharedParentFixture();

        await first.execute();

        if (documentType === "category") {
          await first.categoryReference.update({
            userId: "different-user",
          });
        } else if (documentType === "reservation") {
          await first.reservationReference.update({
            userId: "different-user",
          });
        } else {
          await first.receiptReference.update({
            requestFingerprint: "invalid",
          });
        }

        const corruptedFirst =
          await first.readDocuments();

        const competing =
          createAdditionalExecution(
            second,
            {
              domainId: first.domainId,
              operationId: first.operationId,
              entityId: first.entityId,
            },
          );

        const result =
          await competing.execute();

        expect(result).toStrictEqual(
          await expectCommittedExecution(
            competing,
          ),
        );

        expect(
          await first.readDocuments(),
        ).toStrictEqual(corruptedFirst);

        await first.expectCounts(
          1, 1, 1, 1,
        );

        await second.expectCounts(
          1, 1, 1, 1,
        );
      },
      30000,
    );

    /* =====================================================
       Recovery following cross-user reference rejection
    ===================================================== */

    it("permits recovery when a previously foreign parent identifier becomes locally available", async () => {
      const first = await createFixture({
        seedParent: false,
      });

      const second = await createFixture();

      const originalSecond =
        await second.readDocuments();

      const execution =
        createAdditionalExecution(
          first,
          {
            domainId: second.domainId,
          },
        );

      await expect(
        execution.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      await expectRejectedExecution(
        execution,
      );

      expect(
        (await execution.reservationReference.get()).exists,
      ).toBe(false);

      await first.expectCounts(
        0, 0, 0, 0,
      );

      const localParent =
        createGrowthDomainCandidate(
          {
            userId: first.userId,
            generatedEntityId: second.domainId,
            timestamp: TIMESTAMP,
          },
          {
            name: "Local development",
            order: 0,
          },
        );

      await first.domains
        .doc(second.domainId)
        .create(localParent.document);

      const result =
        await execution.execute();

      expect(result).toStrictEqual(
        await expectCommittedExecution(
          execution,
        ),
      );

      expect(
        await second.readDocuments(),
      ).toStrictEqual(originalSecond);

      await first.expectCounts(
        1, 1, 1, 1,
      );

      await second.expectCounts(
        1, 0, 0, 0,
      );

      await expect(
        execution.execute(),
      ).resolves.toStrictEqual(result);
    }, 30000);

  },
);
