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
  createGrowthTagCandidate,
} from "../entityConstruction";

import {
  deriveGrowthEntityReservationIdentity,
} from "../entityReservationIdentity";

import {
  deriveGrowthOrganizationNameReservationId,
} from "../nameReservationIdentity";

import {
  handleGrowthCreateTag,
} from "./createTag";

import {
  handleGrowthCreateDomain,
} from "./createDomain";

import {
  handleGrowthCreateCategory,
} from "./createCategory";

import {
  handleGrowthCreateSubcategory,
} from "./createSubcategory";

/* =========================================================
   Emulator safety configuration
========================================================= */

const ENABLED =
  process.env.GROWTH_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la";

const EMULATOR_HOST = testFirestoreHost;

const TIMESTAMP = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.createTag" as const;

const describeEmulator =
  ENABLED ? describe : describe.skip;

/* =========================================================
   Real Firestore integration
========================================================= */

describeEmulator(
  "Tag creation Firestore integration",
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
        `growth-tag-integration-${randomUUID()}`,
      );

      database = getFirestore(app);

      if (app?.options.projectId !== PROJECT_ID) {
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
        if (!userId.startsWith("growth-tag-test-")) {
          throw new Error(
            "Unsafe test user identifier.",
          );
        }

        for (const collectionName of [
          COLLECTIONS.GROWTH_DOMAINS,
          COLLECTIONS.GROWTH_CATEGORIES,
          COLLECTIONS.GROWTH_TAGS,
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

    /* -----------------------------------------------------
       Isolated test fixtures
    ----------------------------------------------------- */

    function createFixture() {
      const userId =
        `growth-tag-test-${randomUUID()}`;

      testUsers.add(userId);

      const entityId = `tag-${randomUUID()}`;

      const operationId = `operation-${randomUUID()}`;

      const request = {
        operationId,

        operationType: OPERATION,

        payload: {
          name: "Professional development",

          description: "Professional growth",

          color: "#123456",

        },
      };

      const constructed =
        createGrowthTagCandidate(
          {
            userId,

            generatedEntityId: entityId,

            timestamp: TIMESTAMP,
          },
          request.payload,
        );

      const identity =
        deriveGrowthEntityReservationIdentity({
          kind: "tag",

          entity: constructed.entity,
        });

      const reservationId =
        deriveGrowthOrganizationNameReservationId(
          identity,
        );

      const userReference = database
        .collection(COLLECTIONS.USERS)
        .doc(userId);

      const tags = userReference.collection(
        COLLECTIONS.GROWTH_TAGS,
      );

      const reservations = userReference.collection(
        COLLECTIONS.GROWTH_UNIQUE_KEYS,
      );

      const receipts = userReference.collection(
        COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
      );

      const tagReference =
        tags.doc(entityId);

      const reservationReference =
        reservations.doc(reservationId);

      const receiptReference =
        receipts.doc(operationId);

      const handler = vi.fn(
        handleGrowthCreateTag,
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
        const [tag, reservation, receipt] =
          await database.getAll(
            tagReference,
            reservationReference,
            receiptReference,
          );

        return {
          tag: tag.data(),

          reservation: reservation.data(),

          receipt: receipt.data(),
        };
      }

      async function expectCounts(
        expectedTags: number,
        expectedReservations: number,
        expectedReceipts: number,
      ) {
        const snapshots = await Promise.all([
          tags.get(),
          reservations.get(),
          receipts.get(),
        ]);

        expect(
          snapshots.map(
            (snapshot) => snapshot.size,
          ),
        ).toStrictEqual([
          expectedTags,
          expectedReservations,
          expectedReceipts,
        ]);
      }

      return {
        userId,

        entityId,

        operationId,

        request,

        constructed,

        identity,

        reservationId,

        tags,

        reservations,

        receipts,

        tagReference,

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


    it("uses the isolated emulator project", () => {
      expect(app?.options.projectId).toBe(PROJECT_ID);

      expect(process.env.FIRESTORE_EMULATOR_HOST).toBe(
        EMULATOR_HOST,
      );
    });

    it("constructs an isolated tag fixture", () => {
      const fixture = createFixture();

      expect(fixture.userId).toMatch(/^growth-tag-test-/);

      expect(fixture.request.operationType).toBe(
        "organization.createTag",
      );

      expect(fixture.identity.scope).toStrictEqual({
        kind: "tag",
      });

      expect(fixture.constructed.entity.id).toBe(
        fixture.entityId,
      );

      expect(fixture.constructed.entity.userId).toBe(
        fixture.userId,
      );
    });

    it("starts with empty isolated collections", async () => {
      const fixture = createFixture();

      await fixture.expectCounts(0, 0, 0);
    });

    it("isolates independent test users", async () => {
      const first = createFixture();
      const second = createFixture();

      expect(first.userId).not.toBe(second.userId);

      expect(first.entityId).not.toBe(second.entityId);

      await first.expectCounts(0, 0, 0);
      await second.expectCounts(0, 0, 0);
    });

    it("commits the tag, reservation, and receipt", async () => {
      const fixture = createFixture();

      await fixture.expectCounts(0, 0, 0);

      const result = await fixture.execute();

      expect(result).toStrictEqual({
        entityId: fixture.entityId,

        version: 1,

        changed: true,
      });

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("persists the canonical tag document", async () => {
      const fixture = createFixture();

      await fixture.execute();

      const documents =
        await fixture.readDocuments();

      expect(documents.tag).toStrictEqual(
        fixture.constructed.document,
      );
    }, 30000);

    it("persists the authoritative name reservation", async () => {
      const fixture = createFixture();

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
      const fixture = createFixture();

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

    it("persists consistent identifiers across all three documents", async () => {
      const fixture = createFixture();

      const result = await fixture.execute();

      const documents =
        await fixture.readDocuments();

      expect(documents.tag?.id).toBe(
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
      const fixture = createFixture();

      const original = await fixture.execute();

      const replay = await fixture.execute();

      expect(replay).toStrictEqual(original);

      expect(
        fixture.handler,
      ).toHaveBeenCalledTimes(1);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("preserves all persisted documents during replay", async () => {
      const fixture = createFixture();

      await fixture.execute();

      const original =
        await fixture.readDocuments();

      await fixture.execute();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("preserves the historical identifier and timestamp", async () => {
      const fixture = createFixture();

      const original = await fixture.execute();

      fixture.dependencies.generateEntityId
        .mockReturnValue(
          `different-tag-${randomUUID()}`,
        );

      fixture.dependencies.createTimestamp
        .mockReturnValue(
          "2026-12-16T12:00:00.000Z",
        );

      const replay = await fixture.execute();

      expect(replay).toStrictEqual(original);

      const documents =
        await fixture.readDocuments();

      expect(documents.tag?.createdAt).toBe(
        TIMESTAMP,
      );

      expect(documents.receipt?.completedAt).toBe(
        TIMESTAMP,
      );

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("supports repeated committed replay", async () => {
      const fixture = createFixture();

      const original = await fixture.execute();

      for (let attempt = 0; attempt < 5; attempt++) {
        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual(original);
      }

      expect(
        fixture.handler,
      ).toHaveBeenCalledTimes(1);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    /* =====================================================
       Operation identifier conflicts
    ===================================================== */

    it.each([
      {
        label: "name",
        changes: { name: "Personal development" },
      },
      {
        label: "description",
        changes: { description: "Different description" },
      },
      {
        label: "color",
        changes: { color: "#654321" },
      },
      {
        label: "alternative description",
        changes: { description: "Different tag description" },
      },
    ])(
      "rejects reuse of an operation identifier with a different $label",
      async ({ changes }) => {
        const fixture = createFixture();

        const result = await fixture.execute();

        const original = await fixture.readDocuments();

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

        expect(fixture.handler).toHaveBeenCalledTimes(1);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(1, 1, 1);

        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual(result);
      },
      30000,
    );

    it.each([
      "description",
      "color",
    ] as const)(
      "rejects removal of historical optional field %s",
      async (field) => {
        const fixture = createFixture();

        await fixture.execute();

        const original = await fixture.readDocuments();

        const payload = {
          ...fixture.request.payload,
        };

        Reflect.deleteProperty(payload, field);

        await expect(
          fixture.execute({
            ...fixture.request,
            payload,
          }),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(fixture.handler).toHaveBeenCalledTimes(1);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    /* =====================================================
       Name uniqueness
    ===================================================== */

    it.each([
      "Professional development",
      "PROFESSIONAL DEVELOPMENT",
      "professional development",
      "Professional Development",
      "pRoFeSsIoNaL dEvElOpMeNt",
    ])(
      "rejects a second tag with equivalent name %s",
      async (name) => {
        const fixture = createFixture();

        await fixture.execute();

        const original = await fixture.readDocuments();

        const competingEntityId =
          `tag-${randomUUID()}`;

        const competingOperationId =
          `operation-${randomUUID()}`;

        fixture.dependencies.generateEntityId
          .mockReturnValue(competingEntityId);

        await expect(
          fixture.execute({
            ...fixture.request,
            operationId: competingOperationId,
            payload: {
              ...fixture.request.payload,
              name,
            },
          }),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(
          (
            await fixture.tags
              .doc(competingEntityId)
              .get()
          ).exists,
        ).toBe(false);

        expect(
          (
            await fixture.receipts
              .doc(competingOperationId)
              .get()
          ).exists,
        ).toBe(false);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    it("permits distinct tag names for the same user", async () => {
      const fixture = createFixture();

      await fixture.execute();

      const original = await fixture.readDocuments();

      const secondEntityId =
        `tag-${randomUUID()}`;

      const secondOperationId =
        `operation-${randomUUID()}`;

      const secondRequest = {
        ...fixture.request,
        operationId: secondOperationId,
        payload: {
          ...fixture.request.payload,
          name: "Personal development",
        },
      };

      fixture.dependencies.generateEntityId
        .mockReturnValue(secondEntityId);

      const result =
        await fixture.execute(secondRequest);

      expect(result).toStrictEqual({
        entityId: secondEntityId,
        version: 1,
        changed: true,
      });

      const secondCandidate =
        createGrowthTagCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: secondEntityId,
            timestamp: TIMESTAMP,
          },
          secondRequest.payload,
        );

      const secondIdentity =
        deriveGrowthEntityReservationIdentity({
          kind: "tag",
          entity: secondCandidate.entity,
        });

      const secondReservationId =
        deriveGrowthOrganizationNameReservationId(
          secondIdentity,
        );

      expect(secondReservationId).not.toBe(
        fixture.reservationId,
      );

      expect(
        (
          await fixture.tags
            .doc(secondEntityId)
            .get()
        ).data(),
      ).toStrictEqual(secondCandidate.document);

      expect(
        (
          await fixture.reservations
            .doc(secondReservationId)
            .get()
        ).data(),
      ).toMatchObject({
        entityId: secondEntityId,
        userId: fixture.userId,
        scope: secondIdentity.scope,
        normalizedName: secondIdentity.normalizedName,
      });

      expect(
        (
          await fixture.receipts
            .doc(secondOperationId)
            .get()
        ).data(),
      ).toMatchObject({
        result,
      });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(2, 2, 2);
    }, 30000);

    /* =====================================================
       Archived reservation holders
    ===================================================== */

    it.each([
      "Professional development",
      "PROFESSIONAL DEVELOPMENT",
      "professional development",
    ])(
      "protects an archived tag reservation against %s",
      async (name) => {
        const fixture = createFixture();

        const originalResult =
          await fixture.execute();

        await fixture.tagReference.update({
          archivedAt: TIMESTAMP,
          updatedAt: TIMESTAMP,
          version: 2,
        });

        const archived =
          await fixture.readDocuments();

        expect(archived.tag).toMatchObject({
          archivedAt: TIMESTAMP,
          version: 2,
        });

        const competingEntityId =
          `tag-${randomUUID()}`;

        const competingOperationId =
          `operation-${randomUUID()}`;

        fixture.dependencies.generateEntityId
          .mockReturnValue(competingEntityId);

        await expect(
          fixture.execute({
            ...fixture.request,
            operationId: competingOperationId,
            payload: {
              ...fixture.request.payload,
              name,
            },
          }),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(
          (
            await fixture.tags
              .doc(competingEntityId)
              .get()
          ).exists,
        ).toBe(false);

        expect(
          (
            await fixture.receipts
              .doc(competingOperationId)
              .get()
          ).exists,
        ).toBe(false);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(archived);

        await fixture.expectCounts(1, 1, 1);

        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual(originalResult);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(archived);
      },
      30000,
    );

    /* =====================================================
       Corruption integration fixtures
    ===================================================== */

    type TagFixture = ReturnType<typeof createFixture>;

    async function expectCorruptionRejected(
      fixture: TagFixture,
      expectedTags: number,
    ) {
      const original = await fixture.readDocuments();

      const competingEntityId =
        `tag-${randomUUID()}`;

      const competingOperationId =
        `operation-${randomUUID()}`;

      fixture.dependencies.generateEntityId
        .mockReturnValue(competingEntityId);

      await expect(
        fixture.execute({
          ...fixture.request,
          operationId: competingOperationId,
        }),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        (
          await fixture.tags
            .doc(competingEntityId)
            .get()
        ).exists,
      ).toBe(false);

      expect(
        (
          await fixture.receipts
            .doc(competingOperationId)
            .get()
        ).exists,
      ).toBe(false);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(
        expectedTags,
        1,
        1,
      );
    }

    /* =====================================================
       Missing and inconsistent reservation holders
    ===================================================== */

    it("rejects a reservation whose holder no longer exists", async () => {
      const fixture = createFixture();

      await fixture.execute();

      await fixture.tagReference.delete();

      await expectCorruptionRejected(
        fixture,
        0,
      );
    }, 30000);

    it("rejects a reservation pointing to a nonexistent entity", async () => {
      const fixture = createFixture();

      await fixture.execute();

      await fixture.reservationReference.update({
        entityId: `missing-tag-${randomUUID()}`,
      });

      await expectCorruptionRejected(
        fixture,
        1,
      );
    }, 30000);

    it("rejects a holder with a different canonical name", async () => {
      const fixture = createFixture();

      await fixture.execute();

      const replacement =
        createGrowthTagCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: fixture.entityId,
            timestamp: TIMESTAMP,
          },
          {
            ...fixture.request.payload,
            name: "Unrelated tag",
          },
        );

      await fixture.tagReference.set(
        replacement.document,
      );

      await expectCorruptionRejected(
        fixture,
        1,
      );
    }, 30000);

    it("rejects a reservation already owned by the generated entity", async () => {
      const fixture = createFixture();

      await fixture.execute();

      const original =
        await fixture.readDocuments();

      const competingOperationId =
        `operation-${randomUUID()}`;

      await expect(
        fixture.execute({
          ...fixture.request,
          operationId: competingOperationId,
        }),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        (
          await fixture.receipts
            .doc(competingOperationId)
            .get()
        ).exists,
      ).toBe(false);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    /* =====================================================
       Malformed reservation documents
    ===================================================== */

    it.each([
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
        label: "incorrect reservation namespace",
        changes: {
          scope: { kind: "domain" },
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
    ])(
      "rejects a reservation with $label",
      async ({ changes }) => {
        const fixture = createFixture();

        await fixture.execute();

        const original =
          await fixture.reservationReference.get();

        await fixture.reservationReference.set({
          ...original.data(),
          ...changes,
        });

        await expectCorruptionRejected(
          fixture,
          1,
        );
      },
      30000,
    );

    /* =====================================================
       Malformed authoritative holder documents
    ===================================================== */

    it.each([
      {
        label: "incorrect identifier",
        changes: {
          id: "different-tag",
        },
      },
      {
        label: "incorrect ownership",
        changes: {
          userId: "different-user",
        },
      },
      {
        label: "unexpected entity kind",
        changes: {
          kind: "category",
        },
      },
      {
        label: "unsupported ordering field",
        changes: {
          order: 0,
        },
      },
      {
        label: "unsupported icon field",
        changes: {
          icon: "book-open",
        },
      },
      {
        label: "unsupported domain association",
        changes: {
          domainId: "domain-001",
        },
      },
      {
        label: "unsupported category association",
        changes: {
          categoryId: "category-001",
        },
      },
      {
        label: "invalid color",
        changes: {
          color: 123,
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
    ])(
      "rejects a reservation holder with $label",
      async ({ changes }) => {
        const fixture = createFixture();

        await fixture.execute();

        const original =
          await fixture.tagReference.get();

        await fixture.tagReference.set({
          ...original.data(),
          ...changes,
        });

        await expectCorruptionRejected(
          fixture,
          1,
        );
      },
      30000,
    );

    /* =====================================================
       Historical receipt corruption
    ===================================================== */

    it.each([
      {
        label: "incorrect ownership",
        changes: {
          userId: "different-user",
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
        label: "invalid creation result",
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
            entityId: "tag-001",
            version: 2,
            changed: true,
          },
        },
      },
    ])(
      "rejects a historical receipt with $label",
      async ({ changes }) => {
        const fixture = createFixture();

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
          code: "INTEGRITY_ERROR",
        });

        expect(
          fixture.handler,
        ).not.toHaveBeenCalled();

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(corrupted);

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    /* =====================================================
       Tag request validation
    ===================================================== */

    it.each([
      { label: "empty name", changes: { name: "" } },
      { label: "whitespace name", changes: { name: "   " } },
      { label: "numeric name", changes: { name: 123 } },
      { label: "null name", changes: { name: null } },
      { label: "missing name", changes: { name: undefined } },
      { label: "invalid color", changes: { color: "invalid" } },
      { label: "numeric color", changes: { color: 123 } },
      { label: "numeric description", changes: { description: 123 } },
      { label: "ordering field", changes: { order: 0 } },
      { label: "icon field", changes: { icon: "book-open" } },
      { label: "entity kind", changes: { kind: "tag" } },
      { label: "domain association", changes: { domainId: "domain-001" } },
      { label: "category association", changes: { categoryId: "category-001" } },
      { label: "client identifier", changes: { id: "client-001" } },
      { label: "client ownership", changes: { userId: "another-user" } },
      { label: "client version", changes: { version: 1 } },
      { label: "client normalized name", changes: { normalizedName: "untrusted" } },
      { label: "client creation timestamp", changes: { createdAt: TIMESTAMP } },
      { label: "client archive timestamp", changes: { archivedAt: TIMESTAMP } },
      { label: "unknown field", changes: { unexpectedField: true } },
    ])(
      "rejects a tag creation request with $label without persistence",
      async ({ changes }) => {
        const fixture = createFixture();

        const invalidRequest = {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            ...changes,
          },
        };

        await expect(
          fixture.execute(invalidRequest),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(
          fixture.handler,
        ).not.toHaveBeenCalled();

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual({
          tag: undefined,
          reservation: undefined,
          receipt: undefined,
        });

        await fixture.expectCounts(0, 0, 0);
      },
      30000,
    );

    it("permits identical tag names for independent users", async () => {
      const first = createFixture();
      const second = createFixture();

      expect(first.userId).not.toBe(second.userId);

      expect(first.reservationId).toBe(
        second.reservationId,
      );

      const firstResult = await first.execute();
      const secondResult = await second.execute();

      expect(firstResult.entityId).toBe(first.entityId);
      expect(secondResult.entityId).toBe(second.entityId);

      const firstDocuments =
        await first.readDocuments();

      const secondDocuments =
        await second.readDocuments();

      expect(firstDocuments.reservation).toMatchObject({
        userId: first.userId,
        entityId: first.entityId,
      });

      expect(secondDocuments.reservation).toMatchObject({
        userId: second.userId,
        entityId: second.entityId,
      });

      await first.expectCounts(1, 1, 1);
      await second.expectCounts(1, 1, 1);
    }, 30000);

    it.each([2, 3, 5])(
      "permits identical concurrent names across %i independent users",
      async (userCount) => {
        const fixtures = Array.from(
          { length: userCount },
          () => createFixture(),
        );

        const results = await Promise.all(
          fixtures.map(
            (fixture) => fixture.execute(),
          ),
        );

        expect(
          new Set(
            results.map(
              (result) => result.entityId,
            ),
          ).size,
        ).toBe(userCount);

        for (
          let index = 0;
          index < fixtures.length;
          index++
        ) {
          const fixture = fixtures[index];

          expect(results[index]).toStrictEqual({
            entityId: fixture.entityId,
            version: 1,
            changed: true,
          });

          const documents =
            await fixture.readDocuments();

          expect(documents.tag).toMatchObject({
            userId: fixture.userId,
            id: fixture.entityId,
          });

          expect(documents.reservation).toMatchObject({
            userId: fixture.userId,
            entityId: fixture.entityId,
          });

          expect(documents.receipt).toMatchObject({
            userId: fixture.userId,
            result: results[index],
          });

          await fixture.expectCounts(1, 1, 1);
        }
      },
      60000,
    );

    /* =====================================================
       Cross-user operation identifier isolation
    ===================================================== */

    it("permits identical operation identifiers for independent users", async () => {
      const first = createFixture();
      const second = createFixture();

      const sharedOperationId = first.operationId;

      const secondRequest = {
        ...second.request,
        operationId: sharedOperationId,
      };

      const firstResult = await first.execute();

      const secondResult =
        await second.execute(secondRequest);

      expect(firstResult.entityId).toBe(first.entityId);
      expect(secondResult.entityId).toBe(second.entityId);

      expect(firstResult.entityId).not.toBe(
        secondResult.entityId,
      );

      const firstReceipt =
        await first.receiptReference.get();

      const secondReceipt =
        await second.receipts
          .doc(sharedOperationId)
          .get();

      expect(firstReceipt.data()).toMatchObject({
        userId: first.userId,
        result: firstResult,
      });

      expect(secondReceipt.data()).toMatchObject({
        userId: second.userId,
        result: secondResult,
      });

      await expect(
        first.execute(),
      ).resolves.toStrictEqual(firstResult);

      await expect(
        second.execute(secondRequest),
      ).resolves.toStrictEqual(secondResult);

      expect(first.handler).toHaveBeenCalledTimes(1);
      expect(second.handler).toHaveBeenCalledTimes(1);

      await first.expectCounts(1, 1, 1);
      await second.expectCounts(1, 1, 1);
    }, 30000);

    it("permits identical entity and operation identifiers across users", async () => {
      const first = createFixture();
      const second = createFixture();

      const secondRequest = {
        ...second.request,
        operationId: first.operationId,
      };

      second.dependencies.generateEntityId
        .mockReturnValue(first.entityId);

      const [firstResult, secondResult] =
        await Promise.all([
          first.execute(),
          second.execute(secondRequest),
        ]);

      expect(secondResult).toStrictEqual(firstResult);

      const firstTag =
        await first.tagReference.get();

      const secondTag =
        await second.tags
          .doc(first.entityId)
          .get();

      expect(firstTag.data()).toMatchObject({
        id: first.entityId,
        userId: first.userId,
      });

      expect(secondTag.data()).toMatchObject({
        id: first.entityId,
        userId: second.userId,
      });

      expect(firstTag.ref.path).not.toBe(
        secondTag.ref.path,
      );

      expect(
        (
          await second.reservationReference.get()
        ).data(),
      ).toMatchObject({
        userId: second.userId,
        entityId: first.entityId,
      });

      expect(
        (
          await second.receipts
            .doc(first.operationId)
            .get()
        ).data(),
      ).toMatchObject({
        userId: second.userId,
        result: secondResult,
      });

      await first.expectCounts(1, 1, 1);
      await second.expectCounts(1, 1, 1);
    }, 60000);

    it("isolates conflicting operation payloads between users", async () => {
      const first = createFixture();
      const second = createFixture();

      const secondRequest = {
        ...second.request,
        operationId: first.operationId,
        payload: {
          ...second.request.payload,
          name: "Personal development",
        },
      };

      const firstResult = await first.execute();

      const secondResult =
        await second.execute(secondRequest);

      const firstOriginal =
        await first.readDocuments();

      const secondReceiptReference =
        second.receipts.doc(first.operationId);

      const secondOriginalReceipt =
        (await secondReceiptReference.get()).data();

      await expect(
        first.execute({
          ...first.request,
          payload: secondRequest.payload,
        }),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      await expect(
        second.execute(secondRequest),
      ).resolves.toStrictEqual(secondResult);

      await expect(
        first.execute(),
      ).resolves.toStrictEqual(firstResult);

      expect(
        await first.readDocuments(),
      ).toStrictEqual(firstOriginal);

      expect(
        (await secondReceiptReference.get()).data(),
      ).toStrictEqual(secondOriginalReceipt);

      await first.expectCounts(1, 1, 1);
      await second.expectCounts(1, 1, 1);
    }, 30000);

    /* =====================================================
       Cross-user failure isolation
    ===================================================== */

    it("isolates a corrupted reservation from another user's creation", async () => {
      const first = createFixture();
      const second = createFixture();

      await first.execute();

      await first.reservationReference.update({
        userId: second.userId,
      });

      const corrupted =
        await first.readDocuments();

      await expectCorruptionRejected(first, 1);

      const secondResult = await second.execute();

      expect(secondResult.entityId).toBe(
        second.entityId,
      );

      expect(
        await first.readDocuments(),
      ).toStrictEqual(corrupted);

      const secondDocuments =
        await second.readDocuments();

      expect(secondDocuments.reservation).toMatchObject({
        userId: second.userId,
        entityId: second.entityId,
      });

      await first.expectCounts(1, 1, 1);
      await second.expectCounts(1, 1, 1);
    }, 30000);

    it("isolates a transaction rollback from another user's concurrent success", async () => {
      const first = createFixture();
      const second = createFixture();

      const failure = new Error(
        "Injected isolated transaction failure",
      );

      first.handler.mockImplementationOnce(
        async (context) => {
          await handleGrowthCreateTag(context);

          throw failure;
        },
      );

      const [firstOutcome, secondOutcome] =
        await Promise.allSettled([
          first.execute(),
          second.execute(),
        ]);

      expect(firstOutcome).toStrictEqual({
        status: "rejected",
        reason: failure,
      });

      expect(secondOutcome).toStrictEqual({
        status: "fulfilled",
        value: {
          entityId: second.entityId,
          version: 1,
          changed: true,
        },
      });

      await first.expectCounts(0, 0, 0);
      await second.expectCounts(1, 1, 1);

      const secondOriginal =
        await second.readDocuments();

      await expect(
        first.execute(),
      ).resolves.toStrictEqual({
        entityId: first.entityId,
        version: 1,
        changed: true,
      });

      expect(
        await second.readDocuments(),
      ).toStrictEqual(secondOriginal);

      await first.expectCounts(1, 1, 1);
      await second.expectCounts(1, 1, 1);
    }, 60000);

    /* =====================================================
       Cross-entity reservation namespace isolation
    ===================================================== */

    it.each([
      "Professional development",
      "PROFESSIONAL DEVELOPMENT",
      "professional development",
      "Professional Development",
      "pRoFeSsIoNaL dEvElOpMeNt",
    ])(
      "isolates tag reservations from hierarchy names matching %s",
      async (name) => {
        const fixture = createFixture();

        const domainId = `domain-${randomUUID()}`;
        const categoryId = `category-${randomUUID()}`;
        const subcategoryId = `subcategory-${randomUUID()}`;

        const domainOperationId = `operation-${randomUUID()}`;
        const categoryOperationId = `operation-${randomUUID()}`;
        const subcategoryOperationId = `operation-${randomUUID()}`;

        const userReference = database
          .collection(COLLECTIONS.USERS)
          .doc(fixture.userId);

        const domains = userReference.collection(
          COLLECTIONS.GROWTH_DOMAINS,
        );

        const categories = userReference.collection(
          COLLECTIONS.GROWTH_CATEGORIES,
        );

        const domainResult =
          await runGrowthOrganizationTransaction(
            "organization.createDomain",
            {
              userId: fixture.userId,
              request: {
                operationId: domainOperationId,
                operationType: "organization.createDomain",
                payload: {
                  name,
                  order: 0,
                },
              },
              handler: handleGrowthCreateDomain,
            },
            {
              database,
              createTimestamp: () => TIMESTAMP,
              generateEntityId: () => domainId,
            },
          );

        const categoryResult =
          await runGrowthOrganizationTransaction(
            "organization.createCategory",
            {
              userId: fixture.userId,
              request: {
                operationId: categoryOperationId,
                operationType: "organization.createCategory",
                payload: {
                  domainId,
                  name,
                  order: 0,
                },
              },
              handler: handleGrowthCreateCategory,
            },
            {
              database,
              createTimestamp: () => TIMESTAMP,
              generateEntityId: () => categoryId,
            },
          );

        const subcategoryResult =
          await runGrowthOrganizationTransaction(
            "organization.createSubcategory",
            {
              userId: fixture.userId,
              request: {
                operationId: subcategoryOperationId,
                operationType: "organization.createSubcategory",
                payload: {
                  categoryId,
                  name,
                  order: 0,
                },
              },
              handler: handleGrowthCreateSubcategory,
            },
            {
              database,
              createTimestamp: () => TIMESTAMP,
              generateEntityId: () => subcategoryId,
            },
          );

        expect(domainResult).toStrictEqual({
          entityId: domainId,
          version: 1,
          changed: true,
        });

        expect(categoryResult).toStrictEqual({
          entityId: categoryId,
          version: 1,
          changed: true,
        });

        expect(subcategoryResult).toStrictEqual({
          entityId: subcategoryId,
          version: 1,
          changed: true,
        });

        const hierarchyReferences = [
          domains.doc(domainId),
          categories.doc(categoryId),
          categories.doc(subcategoryId),
        ];

        const hierarchyBefore = await database.getAll(
          ...hierarchyReferences,
        );

        expect(
          hierarchyBefore.every((snapshot) => snapshot.exists),
        ).toBe(true);

        const reservationsBefore =
          await fixture.reservations.get();

        const receiptsBefore =
          await fixture.receipts.get();

        expect(reservationsBefore.size).toBe(3);
        expect(receiptsBefore.size).toBe(3);

        expect(
          reservationsBefore.docs.map(
            (document) => document.data().normalizedName,
          ),
        ).toStrictEqual([
          fixture.identity.normalizedName,
          fixture.identity.normalizedName,
          fixture.identity.normalizedName,
        ]);

        expect(
          reservationsBefore.docs.map(
            (document) => document.id,
          ),
        ).not.toContain(fixture.reservationId);

        const tagResult = await fixture.execute();

        expect(tagResult).toStrictEqual({
          entityId: fixture.entityId,
          version: 1,
          changed: true,
        });

        const tagDocuments = await fixture.readDocuments();

        expect(tagDocuments.tag).toStrictEqual(
          fixture.constructed.document,
        );

        expect(tagDocuments.reservation).toMatchObject({
          entityId: fixture.entityId,
          userId: fixture.userId,
          scope: { kind: "tag" },
          normalizedName: fixture.identity.normalizedName,
        });

        expect(tagDocuments.receipt).toMatchObject({
          result: tagResult,
        });

        const reservationsAfter =
          await fixture.reservations.get();

        expect(
          new Set(
            reservationsAfter.docs.map(
              (document) => document.data().scope.kind,
            ),
          ),
        ).toStrictEqual(
          new Set([
            "domain",
            "category",
            "subcategory",
            "tag",
          ]),
        );

        await fixture.expectCounts(1, 4, 4);

        const hierarchyAfter = await database.getAll(
          ...hierarchyReferences,
        );

        expect(
          hierarchyAfter.map((snapshot) => snapshot.data()),
        ).toStrictEqual(
          hierarchyBefore.map((snapshot) => snapshot.data()),
        );

        for (const original of [
          ...reservationsBefore.docs,
          ...receiptsBefore.docs,
        ]) {
          expect(
            (await original.ref.get()).data(),
          ).toStrictEqual(original.data());
        }

        // Separate namespaces must not weaken tag uniqueness.

        const competingEntityId = `tag-${randomUUID()}`;
        const competingOperationId = `operation-${randomUUID()}`;

        fixture.dependencies.generateEntityId
          .mockReturnValue(competingEntityId);

        await expect(
          fixture.execute({
            ...fixture.request,
            operationId: competingOperationId,
            payload: {
              ...fixture.request.payload,
              name,
            },
          }),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(
          (await fixture.tags.doc(competingEntityId).get()).exists,
        ).toBe(false);

        expect(
          (await fixture.receipts.doc(competingOperationId).get()).exists,
        ).toBe(false);

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(tagDocuments);

        await fixture.expectCounts(1, 4, 4);

        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual(tagResult);
      },
      60000,
    );

    /* =====================================================
       Concurrent execution fixtures
    ===================================================== */

    function createConcurrentExecution(
      fixture: TagFixture,
      options: {
        operationId?: string;
        entityId?: string;
        name?: string;
        timestamp?: string;
      } = {},
    ) {
      const entityId =
        options.entityId ?? `tag-${randomUUID()}`;

      const operationId =
        options.operationId ?? `operation-${randomUUID()}`;

      const timestamp =
        options.timestamp ?? TIMESTAMP;

      const request = {
        ...fixture.request,
        operationId,
        payload: {
          ...fixture.request.payload,
          name:
            options.name ??
            fixture.request.payload.name,
        },
      };

      const handler = vi.fn(
        handleGrowthCreateTag,
      );

      const dependencies = {
        database,
        createTimestamp: vi.fn(() => timestamp),
        generateEntityId: vi.fn(() => entityId),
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
        handler,
        dependencies,
        execute,
      };
    }

    /* =====================================================
       Concurrent identical operation requests
    ===================================================== */

    it.each([2, 3, 5])(
      "commits exactly one mutation for %i identical concurrent requests",
      async (requestCount) => {
        const fixture = createFixture();

        const executions = Array.from(
          { length: requestCount },
          () =>
            createConcurrentExecution(
              fixture,
              {
                operationId: fixture.operationId,
              },
            ),
        );

        expect(
          new Set(
            executions.map(
              (execution) => execution.entityId,
            ),
          ).size,
        ).toBe(requestCount);

        const results = await Promise.all(
          executions.map(
            (execution) => execution.execute(),
          ),
        );

        const winningResult = results[0];

        for (const result of results) {
          expect(result).toStrictEqual(
            winningResult,
          );
        }

        expect(winningResult).toMatchObject({
          version: 1,
          changed: true,
        });

        const winner = executions.find(
          (execution) =>
            execution.entityId ===
            winningResult.entityId,
        );

        expect(winner).toBeDefined();

        await fixture.expectCounts(1, 1, 1);

        const tag = await fixture.tags
          .doc(winningResult.entityId)
          .get();

        const reservation =
          await fixture.reservationReference.get();

        const receipt =
          await fixture.receiptReference.get();

        expect(tag.data()).toMatchObject({
          id: winningResult.entityId,
          userId: fixture.userId,
          version: 1,
        });

        expect(reservation.data()).toMatchObject({
          entityId: winningResult.entityId,
          userId: fixture.userId,
        });

        expect(receipt.data()).toMatchObject({
          result: winningResult,
        });

        for (const execution of executions) {
          expect(
            execution.dependencies.generateEntityId,
          ).toHaveBeenCalledTimes(1);

          expect(
            execution.dependencies.createTimestamp,
          ).toHaveBeenCalledTimes(1);

          if (
            execution.entityId !==
            winningResult.entityId
          ) {
            expect(
              (
                await fixture.tags
                  .doc(execution.entityId)
                  .get()
              ).exists,
            ).toBe(false);
          }
        }
      },
      60000,
    );

    /* =====================================================
       Concurrent name uniqueness
    ===================================================== */

    it.each([2, 3, 5])(
      "permits exactly one successful creation among %i competing names",
      async (requestCount) => {
        const fixture = createFixture();

        const executions = Array.from(
          { length: requestCount },
          () => createConcurrentExecution(fixture),
        );

        const outcomes = await Promise.allSettled(
          executions.map(
            (execution) => execution.execute(),
          ),
        );

        const successful = outcomes.filter(
          (outcome) => outcome.status === "fulfilled",
        );

        const rejected = outcomes.filter(
          (outcome) => outcome.status === "rejected",
        );

        expect(successful).toHaveLength(1);

        expect(rejected).toHaveLength(
          requestCount - 1,
        );

        for (const outcome of rejected) {
          expect(outcome.reason).toMatchObject({
            code: "VALIDATION_FAILED",
          });
        }

        const winningResult = successful[0].value;

        const winner = executions.find(
          (execution) =>
            execution.entityId ===
            winningResult.entityId,
        );

        expect(winner).toBeDefined();

        await fixture.expectCounts(1, 1, 1);

        expect(
          (
            await fixture.reservationReference.get()
          ).data(),
        ).toMatchObject({
          entityId: winningResult.entityId,
        });

        for (const execution of executions) {
          const tag = await fixture.tags
            .doc(execution.entityId)
            .get();

          const receipt = await fixture.receipts
            .doc(execution.operationId)
            .get();

          const won =
            execution.entityId ===
            winningResult.entityId;

          expect(tag.exists).toBe(won);
          expect(receipt.exists).toBe(won);

          if (won) {
            expect(receipt.data()).toMatchObject({
              result: winningResult,
            });
          }
        }
      },
      60000,
    );

    it("protects canonically equivalent names during concurrent creation", async () => {
      const fixture = createFixture();

      const executions = [
        "Professional development",
        "PROFESSIONAL DEVELOPMENT",
        "professional development",
      ].map(
        (name) =>
          createConcurrentExecution(
            fixture,
            { name },
          ),
      );

      const outcomes = await Promise.allSettled(
        executions.map(
          (execution) => execution.execute(),
        ),
      );

      const successful = outcomes.filter(
        (outcome) => outcome.status === "fulfilled",
      );

      const rejected = outcomes.filter(
        (outcome) => outcome.status === "rejected",
      );

      expect(successful).toHaveLength(1);
      expect(rejected).toHaveLength(2);

      for (const outcome of rejected) {
        expect(outcome.reason).toMatchObject({
          code: "VALIDATION_FAILED",
        });
      }

      const winner = successful[0].value;

      expect(
        (
          await fixture.reservationReference.get()
        ).data(),
      ).toMatchObject({
        entityId: winner.entityId,
        normalizedName:
          fixture.identity.normalizedName,
      });

      await fixture.expectCounts(1, 1, 1);
    }, 60000);

    /* =====================================================
       Concurrent operation identifier conflicts
    ===================================================== */

    it("rejects competing payloads sharing an operation identifier", async () => {
      const fixture = createFixture();

      const executions = [
        "Professional development",
        "Personal development",
      ].map(
        (name) =>
          createConcurrentExecution(
            fixture,
            {
              operationId: fixture.operationId,
              name,
            },
          ),
      );

      const outcomes = await Promise.allSettled(
        executions.map(
          (execution) => execution.execute(),
        ),
      );

      const successful = outcomes.filter(
        (outcome) => outcome.status === "fulfilled",
      );

      const rejected = outcomes.filter(
        (outcome) => outcome.status === "rejected",
      );

      expect(successful).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      expect(rejected[0].reason).toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      const result = successful[0].value;

      const winner = executions.find(
        (execution) =>
          execution.entityId === result.entityId,
      );

      if (!winner) {
        throw new Error(
          "Unable to identify successful execution.",
        );
      }

      const loser = executions.find(
        (execution) =>
          execution.entityId !== result.entityId,
      );

      if (!loser) {
        throw new Error(
          "Unable to identify rejected execution.",
        );
      }

      const prepared =
        prepareGrowthOrganizationRequestFor(
          OPERATION,
          winner.request,
        );

      expect(
        (
          await fixture.receiptReference.get()
        ).data(),
      ).toMatchObject({
        requestFingerprint:
          prepared.requestFingerprint,
        result,
      });

      expect(
        (
          await fixture.tags
            .doc(loser.entityId)
            .get()
        ).exists,
      ).toBe(false);

      await fixture.expectCounts(1, 1, 1);

      await expect(
        winner.execute(),
      ).resolves.toStrictEqual(result);

      await expect(
        loser.execute(),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      await fixture.expectCounts(1, 1, 1);
    }, 60000);

    /* =====================================================
       Independent concurrent creations
    ===================================================== */

    it.each([2, 3, 5])(
      "successfully commits %i independent concurrent creations",
      async (requestCount) => {
        const fixture = createFixture();

        const executions = Array.from(
          { length: requestCount },
          (_, index) =>
            createConcurrentExecution(
              fixture,
              {
                name: `Independent tag ${index + 1}`,
              },
            ),
        );

        const results = await Promise.all(
          executions.map(
            (execution) => execution.execute(),
          ),
        );

        expect(
          new Set(
            results.map(
              (result) => result.entityId,
            ),
          ).size,
        ).toBe(requestCount);

        await fixture.expectCounts(
          requestCount,
          requestCount,
          requestCount,
        );

        for (
          let index = 0;
          index < executions.length;
          index++
        ) {
          const execution = executions[index];

          const result = results[index];

          expect(result).toStrictEqual({
            entityId: execution.entityId,
            version: 1,
            changed: true,
          });

          const candidate =
            createGrowthTagCandidate(
              {
                userId: fixture.userId,
                generatedEntityId:
                  execution.entityId,
                timestamp: execution.timestamp,
              },
              execution.request.payload,
            );

          const identity =
            deriveGrowthEntityReservationIdentity({
              kind: "tag",
              entity: candidate.entity,
            });

          const reservationId =
            deriveGrowthOrganizationNameReservationId(
              identity,
            );

          expect(
            (
              await fixture.tags
                .doc(execution.entityId)
                .get()
            ).data(),
          ).toStrictEqual(candidate.document);

          expect(
            (
              await fixture.reservations
                .doc(reservationId)
                .get()
            ).data(),
          ).toMatchObject({
            entityId: execution.entityId,
            normalizedName:
              identity.normalizedName,
          });

          expect(
            (
              await fixture.receipts
                .doc(execution.operationId)
                .get()
            ).data(),
          ).toMatchObject({
            result,
          });
        }
      },
      60000,
    );

    /* =====================================================
       Historical replay during concurrent creation
    ===================================================== */

    it("preserves historical replay during competing name creation", async () => {
      const fixture = createFixture();

      const originalResult =
        await fixture.execute();

      const originalDocuments =
        await fixture.readDocuments();

      const replay =
        createConcurrentExecution(
          fixture,
          {
            operationId: fixture.operationId,
          },
        );

      const competitor =
        createConcurrentExecution(fixture);

      const [replayOutcome, competingOutcome] =
        await Promise.allSettled([
          replay.execute(),
          competitor.execute(),
        ]);

      expect(replayOutcome).toStrictEqual({
        status: "fulfilled",
        value: originalResult,
      });

      expect(competingOutcome).toMatchObject({
        status: "rejected",
        reason: {
          code: "VALIDATION_FAILED",
        },
      });

      expect(replay.handler).not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(originalDocuments);

      await fixture.expectCounts(1, 1, 1);
    }, 60000);

    /* =====================================================
       Transaction rollback after handler execution
    ===================================================== */

    it("rolls back the tag and reservation when the handler throws after staging", async () => {
      const fixture = createFixture();

      const failure = new Error(
        "Injected post-handler failure",
      );

      fixture.handler.mockImplementationOnce(
        async (context) => {
          await handleGrowthCreateTag(context);

          throw failure;
        },
      );

      await expect(
        fixture.execute(),
      ).rejects.toBe(failure);

      await fixture.expectCounts(0, 0, 0);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual({
        tag: undefined,
        reservation: undefined,
        receipt: undefined,
      });
    }, 30000);

    it("rolls back staged writes when the handler returns an invalid entity identifier", async () => {
      const fixture = createFixture();

      fixture.handler.mockImplementationOnce(
        async (context) => {
          const result =
            await handleGrowthCreateTag(context);

          return {
            ...result,
            entityId: `different-tag-${randomUUID()}`,
          };
        },
      );

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      await fixture.expectCounts(0, 0, 0);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual({
        tag: undefined,
        reservation: undefined,
        receipt: undefined,
      });
    }, 30000);

    it("rolls back staged writes when the handler returns an invalid creation version", async () => {
      const fixture = createFixture();

      fixture.handler.mockImplementationOnce(
        async (context) => {
          const result =
            await handleGrowthCreateTag(context);

          return {
            ...result,
            version: 2,
          } as unknown as typeof result;
        },
      );

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      await fixture.expectCounts(0, 0, 0);
    }, 30000);

    it("rolls back staged writes when the handler returns an unchanged creation result", async () => {
      const fixture = createFixture();

      fixture.handler.mockImplementationOnce(
        async (context) => {
          const result =
            await handleGrowthCreateTag(context);

          return {
            ...result,
            changed: false,
          } as unknown as typeof result;
        },
      );

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      await fixture.expectCounts(0, 0, 0);
    }, 30000);

    it("preserves unrelated committed documents when another creation rolls back", async () => {
      const fixture = createFixture();

      await fixture.execute();

      const original =
        await fixture.readDocuments();

      const secondEntityId =
        `tag-${randomUUID()}`;

      const secondOperationId =
        `operation-${randomUUID()}`;

      fixture.dependencies.generateEntityId
        .mockReturnValue(secondEntityId);

      const failure = new Error(
        "Injected second creation failure",
      );

      fixture.handler.mockImplementationOnce(
        async (context) => {
          await handleGrowthCreateTag(context);

          throw failure;
        },
      );

      await expect(
        fixture.execute({
          ...fixture.request,
          operationId: secondOperationId,
          payload: {
            ...fixture.request.payload,
            name: "Independent tag",
          },
        }),
      ).rejects.toBe(failure);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1);

      expect(
        (
          await fixture.tags
            .doc(secondEntityId)
            .get()
        ).exists,
      ).toBe(false);

      expect(
        (
          await fixture.receipts
            .doc(secondOperationId)
            .get()
        ).exists,
      ).toBe(false);
    }, 30000);

    /* =====================================================
       Generated entity identifier collisions
    ===================================================== */

    it.each([
      "Independent tag",
      "Another tag",
      "Personal development",
    ])(
      "rejects an existing entity identifier when creating %s",
      async (name) => {
        const fixture = createFixture();

        await fixture.execute();

        const original =
          await fixture.readDocuments();

        const secondOperationId =
          `operation-${randomUUID()}`;

        const secondRequest = {
          ...fixture.request,
          operationId: secondOperationId,
          payload: {
            ...fixture.request.payload,
            name,
          },
        };

        const secondCandidate =
          createGrowthTagCandidate(
            {
              userId: fixture.userId,
              generatedEntityId: fixture.entityId,
              timestamp: TIMESTAMP,
            },
            secondRequest.payload,
          );

        const secondIdentity =
          deriveGrowthEntityReservationIdentity({
            kind: "tag",
            entity: secondCandidate.entity,
          });

        const secondReservationId =
          deriveGrowthOrganizationNameReservationId(
            secondIdentity,
          );

        expect(secondReservationId).not.toBe(
          fixture.reservationId,
        );

        await expect(
          fixture.execute(secondRequest),
        ).rejects.toMatchObject({
          code: 6,
        });

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        expect(
          (
            await fixture.reservations
              .doc(secondReservationId)
              .get()
          ).exists,
        ).toBe(false);

        expect(
          (
            await fixture.receipts
              .doc(secondOperationId)
              .get()
          ).exists,
        ).toBe(false);

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    it("does not overwrite an archived tag during an identifier collision", async () => {
      const fixture = createFixture();

      await fixture.execute();

      await fixture.tagReference.update({
        archivedAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
        version: 2,
      });

      const archived =
        await fixture.readDocuments();

      const secondOperationId =
        `operation-${randomUUID()}`;

      await expect(
        fixture.execute({
          ...fixture.request,
          operationId: secondOperationId,
          payload: {
            ...fixture.request.payload,
            name: "Independent tag",
          },
        }),
      ).rejects.toMatchObject({
        code: 6,
      });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(archived);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("does not overwrite an existing entity without a reservation or receipt", async () => {
      const fixture = createFixture();

      await fixture.tagReference.create(
        fixture.constructed.document,
      );

      const original =
        await fixture.readDocuments();

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({
        code: 6,
      });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 0, 0);
    }, 30000);

    /* =====================================================
       Concurrent identifier collisions
    ===================================================== */

    it("commits exactly one tag when concurrent distinct names share an entity identifier", async () => {
      const fixture = createFixture();

      const executions = [
        "Professional development",
        "Personal development",
      ].map(
        (name) =>
          createConcurrentExecution(
            fixture,
            {
              entityId: fixture.entityId,
              name,
            },
          ),
      );

      const outcomes = await Promise.allSettled(
        executions.map(
          (execution) => execution.execute(),
        ),
      );

      const successful = outcomes.filter(
        (outcome) => outcome.status === "fulfilled",
      );

      const rejected = outcomes.filter(
        (outcome) => outcome.status === "rejected",
      );

      expect(successful).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      expect(rejected[0].reason).toMatchObject({
        code: 6,
      });

      await fixture.expectCounts(1, 1, 1);

      const tag =
        await fixture.tagReference.get();

      const winner = executions.find(
        (execution) =>
          execution.request.payload.name ===
          tag.data()?.name,
      );

      if (!winner) {
        throw new Error(
          "Unable to identify committed tag.",
        );
      }

      const loser = executions.find(
        (execution) =>
          execution.operationId !==
          winner.operationId,
      );

      if (!loser) {
        throw new Error(
          "Unable to identify rejected creation.",
        );
      }

      const candidate =
        createGrowthTagCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: winner.entityId,
            timestamp: winner.timestamp,
          },
          winner.request.payload,
        );

      expect(tag.data()).toStrictEqual(
        candidate.document,
      );

      const identity =
        deriveGrowthEntityReservationIdentity({
          kind: "tag",
          entity: candidate.entity,
        });

      const reservationId =
        deriveGrowthOrganizationNameReservationId(
          identity,
        );

      expect(
        (
          await fixture.reservations
            .doc(reservationId)
            .get()
        ).data(),
      ).toMatchObject({
        entityId: fixture.entityId,
        normalizedName: identity.normalizedName,
      });

      expect(
        (
          await fixture.receipts
            .doc(winner.operationId)
            .get()
        ).data(),
      ).toMatchObject({
        result: successful[0].value,
      });

      expect(
        (
          await fixture.receipts
            .doc(loser.operationId)
            .get()
        ).exists,
      ).toBe(false);
    }, 60000);

    /* =====================================================
       Recovery following transaction rollback
    ===================================================== */

    it("permits the original operation to succeed after an injected rollback", async () => {
      const fixture = createFixture();

      const failure = new Error(
        "Injected temporary failure",
      );

      fixture.handler.mockImplementationOnce(
        async (context) => {
          await handleGrowthCreateTag(context);

          throw failure;
        },
      );

      await expect(
        fixture.execute(),
      ).rejects.toBe(failure);

      await fixture.expectCounts(0, 0, 0);

      const result = await fixture.execute();

      expect(result).toStrictEqual({
        entityId: fixture.entityId,
        version: 1,
        changed: true,
      });

      await fixture.expectCounts(1, 1, 1);

      const committed =
        await fixture.readDocuments();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(committed);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("permits retry with a fresh generated identifier after a collision", async () => {
      const fixture = createFixture();

      await fixture.execute();

      const original =
        await fixture.readDocuments();

      const secondOperationId =
        `operation-${randomUUID()}`;

      const secondRequest = {
        ...fixture.request,
        operationId: secondOperationId,
        payload: {
          ...fixture.request.payload,
          name: "Independent tag",
        },
      };

      await expect(
        fixture.execute(secondRequest),
      ).rejects.toMatchObject({
        code: 6,
      });

      await fixture.expectCounts(1, 1, 1);

      const freshEntityId =
        `tag-${randomUUID()}`;

      fixture.dependencies.generateEntityId
        .mockReturnValue(freshEntityId);

      const result =
        await fixture.execute(secondRequest);

      expect(result).toStrictEqual({
        entityId: freshEntityId,
        version: 1,
        changed: true,
      });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(2, 2, 2);

      expect(
        (
          await fixture.receipts
            .doc(secondOperationId)
            .get()
        ).data(),
      ).toMatchObject({
        result,
      });

      await expect(
        fixture.execute(secondRequest),
      ).resolves.toStrictEqual(result);

      await fixture.expectCounts(2, 2, 2);
    }, 30000);

    /* =====================================================
       Recovery following naming and integrity failures
    ===================================================== */

    it("permits a failed naming operation to succeed with a distinct name", async () => {
      const fixture = createFixture();

      await fixture.execute();

      const original =
        await fixture.readDocuments();

      const competing =
        createConcurrentExecution(fixture);

      await expect(
        competing.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      await fixture.expectCounts(1, 1, 1);

      const corrected =
        createConcurrentExecution(
          fixture,
          {
            operationId: competing.operationId,
            entityId: competing.entityId,
            name: "Personal development",
          },
        );

      const result = await corrected.execute();

      expect(result).toStrictEqual({
        entityId: competing.entityId,
        version: 1,
        changed: true,
      });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(2, 2, 2);

      await expect(
        corrected.execute(),
      ).resolves.toStrictEqual(result);

      await expect(
        competing.execute(),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      await fixture.expectCounts(2, 2, 2);
    }, 30000);

    it("permits a failed operation to succeed after reservation corruption is repaired", async () => {
      const fixture = createFixture();

      const competing =
        createConcurrentExecution(fixture);

      await fixture.reservationReference.create({
        id: fixture.reservationId,
        userId: fixture.userId,
        entityId: `missing-tag-${randomUUID()}`,
        scope: fixture.identity.scope,
        normalizedName: fixture.identity.normalizedName,
        createdAt: TIMESTAMP,
      });

      await expect(
        competing.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      await fixture.expectCounts(0, 1, 0);

      await fixture.reservationReference.delete();

      await fixture.expectCounts(0, 0, 0);

      const result = await competing.execute();

      expect(result).toStrictEqual({
        entityId: competing.entityId,
        version: 1,
        changed: true,
      });

      await fixture.expectCounts(1, 1, 1);

      expect(
        (
          await fixture.reservationReference.get()
        ).data(),
      ).toMatchObject({
        userId: fixture.userId,
        entityId: competing.entityId,
      });

      await expect(
        competing.execute(),
      ).resolves.toStrictEqual(result);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("permits historical replay after a corrupted receipt is repaired", async () => {
      const fixture = createFixture();

      const result = await fixture.execute();

      const original =
        await fixture.readDocuments();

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

      await fixture.expectCounts(1, 1, 1);

      if (!original.receipt) {
        throw new Error(
          "Expected original operation receipt.",
        );
      }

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

      await fixture.expectCounts(1, 1, 1);
    }, 30000);
  },
);
