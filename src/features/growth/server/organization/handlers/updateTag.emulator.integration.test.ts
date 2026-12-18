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
  createGrowthTagCandidate,
} from "../entityConstruction";

import {
  deriveGrowthEntityReservationIdentity,
} from "../entityReservationIdentity";

import {
  deriveGrowthOrganizationNameReservationId,
} from "../nameReservationIdentity";

import {
  handleGrowthUpdateTag,
} from "./updateTag";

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

const CREATED_AT = "2026-12-13T12:00:00.000Z";
const UPDATED_AT = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.updateTag" as const;

const USER_PREFIX = "growth-tag-update-test-";

const describeEmulator =
  ENABLED ? describe : describe.skip;

/* =========================================================
   Firestore integration harness
========================================================= */

describeEmulator(
  "Tag update Firestore integration",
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
        `growth-tag-update-${randomUUID()}`,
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
          COLLECTIONS.GROWTH_DOMAINS,
          COLLECTIONS.GROWTH_CATEGORIES,
          COLLECTIONS.GROWTH_TAGS,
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
       Persisted test fixtures
    ===================================================== */

    async function createFixture() {
      assertSafeEnvironment();

      const userId =
        `${USER_PREFIX}${randomUUID()}`;

      testUsers.add(userId);

      const entityId = randomUUID();
      const operationId = randomUUID();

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

      const stored = createGrowthTagCandidate(
        {
          userId,
          generatedEntityId: entityId,
          timestamp: CREATED_AT,
        },
        {
          name: "Professional development",
          description: "Original description",
          color: "#123456",
        },
      );

      const sourceIdentity =
        deriveGrowthEntityReservationIdentity({
          kind: "tag",
          entity: stored.entity,
        });

      const sourceId =
        deriveGrowthOrganizationNameReservationId(
          sourceIdentity,
        );

      const entityReference =
        tags.doc(entityId);

      const sourceReference =
        reservations.doc(sourceId);

      const receiptReference =
        receipts.doc(operationId);

      const sourceReservation = {
        id: sourceId,
        userId,
        entityId,
        scope: sourceIdentity.scope,
        normalizedName:
          sourceIdentity.normalizedName,
        createdAt: CREATED_AT,
      };

      const batch = database.batch();

      batch.create(
        entityReference,
        stored.document,
      );

      batch.create(
        sourceReference,
        sourceReservation,
      );

      await batch.commit();

      const request = {
        operationId,
        operationType: OPERATION,
        payload: {
          entityId,
          expectedVersion: 1,
          changes: {
            description: "Updated description",
          },
        },
      };

      const handler = vi.fn(
        handleGrowthUpdateTag,
      );

      const createTimestamp = vi.fn(
        () => UPDATED_AT,
      );

      const generateEntityId = vi.fn(
        () => "unexpected-generated-id",
      );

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
          {
            database,
            createTimestamp,
            generateEntityId,
          },
        );
      }

      async function readDocuments() {
        const [entity, source, receipt] =
          await Promise.all([
            entityReference.get(),
            sourceReference.get(),
            receiptReference.get(),
          ]);

        return {
          entity: entity.data(),
          source: source.data(),
          receipt: receipt.data(),
        };
      }

      async function expectCounts(
        tagCount: number,
        reservationCount: number,
        receiptCount: number,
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
          tagCount,
          reservationCount,
          receiptCount,
        ]);
      }

      return {
        userId,
        entityId,
        operationId,
        stored,
        sourceIdentity,
        sourceId,
        sourceReservation,
        entityReference,
        sourceReference,
        receiptReference,
        tags,
        reservations,
        receipts,
        request,
        handler,
        createTimestamp,
        generateEntityId,
        execute,
        readDocuments,
        expectCounts,
      };
    }

    /* =====================================================
       Successful persisted updates
    ===================================================== */

    it("commits a successful tag update", async () => {
      const fixture = await createFixture();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("persists the canonical updated entity", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const documents =
        await fixture.readDocuments();

      expect(documents.entity)
        .toStrictEqual({
          ...fixture.stored.document,
          description: "Updated description",
          version: 2,
          updatedAt: UPDATED_AT,
        });
    }, 30000);

    it("preserves the original reservation", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const documents =
        await fixture.readDocuments();

      expect(documents.source)
        .toStrictEqual(
          fixture.sourceReservation,
        );

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("persists the successful operation receipt", async () => {
      const fixture = await createFixture();

      const result =
        await fixture.execute();

      const documents =
        await fixture.readDocuments();

      expect(documents.receipt)
        .toMatchObject({
          userId: fixture.userId,
          operationType: OPERATION,
          completedAt: UPDATED_AT,
          result,
        });

      expect(
        documents.receipt?.requestFingerprint,
      ).toEqual(expect.any(String));
    }, 30000);

    /* =====================================================
       Tag metadata and unchanged updates
    ===================================================== */

    it("preserves immutable tag metadata", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const { entity } = await fixture.readDocuments();

      expect(entity).toMatchObject({
        id: fixture.entityId,
        userId: fixture.userId,
        createdAt: CREATED_AT,
        schemaVersion: fixture.stored.document.schemaVersion,
      });
    }, 30000);

    it("advances the version and update timestamp", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const { entity } = await fixture.readDocuments();

      expect(entity).toMatchObject({
        version: 2,
        updatedAt: UPDATED_AT,
      });
    }, 30000);

    it("does not allocate a replacement entity identifier", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      expect(fixture.generateEntityId).not.toHaveBeenCalled();
      expect(fixture.createTimestamp).toHaveBeenCalledTimes(1);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("preserves the caller request", async () => {
      const fixture = await createFixture();
      const original = structuredClone(fixture.request);

      await fixture.execute();

      expect(fixture.request).toStrictEqual(original);
    }, 30000);

    it.each([
      { name: "Professional development" },
      { description: "Original description" },
      { color: "#123456" },
      {
        name: "Professional development",
        description: "Original description",
        color: "#123456",
      },
    ])("persists an unchanged result for %j", async (changes) => {
      const fixture = await createFixture();

      const request = {
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          changes,
        },
      };

      const result = await fixture.execute(request);

      expect(result).toStrictEqual({
        entityId: fixture.entityId,
        version: 1,
        changed: false,
      });

      const documents = await fixture.readDocuments();

      expect(documents.entity)
        .toStrictEqual(fixture.stored.document);

      expect(documents.source)
        .toStrictEqual(fixture.sourceReservation);

      expect(documents.receipt).toMatchObject({
        userId: fixture.userId,
        operationType: OPERATION,
        completedAt: UPDATED_AT,
        result,
      });

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("does not rewrite the entity during an unchanged update", async () => {
      const fixture = await createFixture();
      const before = await fixture.entityReference.get();

      await fixture.execute({
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          changes: {
            description: "Original description",
          },
        },
      });

      const after = await fixture.entityReference.get();

      expect(before.updateTime).toBeDefined();
      expect(after.updateTime?.isEqual(before.updateTime!))
        .toBe(true);

      expect(after.data()).toStrictEqual(before.data());
    }, 30000);

    it("does not rewrite the reservation during an unchanged update", async () => {
      const fixture = await createFixture();
      const before = await fixture.sourceReference.get();

      await fixture.execute({
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          changes: {
            color: "#123456",
          },
        },
      });

      const after = await fixture.sourceReference.get();

      expect(before.updateTime).toBeDefined();
      expect(after.updateTime?.isEqual(before.updateTime!))
        .toBe(true);

      expect(after.data()).toStrictEqual(before.data());
    }, 30000);

    it("rejects an unchanged update with a missing reservation", async () => {
      const fixture = await createFixture();

      await fixture.sourceReference.delete();

      await expect(
        fixture.execute({
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            changes: {
              description: "Original description",
            },
          },
        }),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      const documents = await fixture.readDocuments();

      expect(documents.entity)
        .toStrictEqual(fixture.stored.document);

      expect(documents.source).toBeUndefined();
      expect(documents.receipt).toBeUndefined();

      await fixture.expectCounts(1, 0, 0);
    }, 30000);

    /* =====================================================
       Optional tag fields
    ===================================================== */

    it.each([
      "description",
      "color",
    ] as const)(
      "removes the optional %s field from Firestore",
      async (field) => {
        const fixture = await createFixture();

        const result = await fixture.execute({
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            changes: {
              [field]: null,
            },
          },
        });

        const documents = await fixture.readDocuments();

        const expected: Record<string, unknown> = {
          ...fixture.stored.document,
          version: 2,
          updatedAt: UPDATED_AT,
        };

        delete expected[field];

        expect(result).toStrictEqual({
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        });

        expect(documents.entity).toStrictEqual(expected);
        expect(documents.entity).not.toHaveProperty(field);

        expect(documents.source)
          .toStrictEqual(fixture.sourceReservation);

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    it("removes both optional fields in one mutation", async () => {
      const fixture = await createFixture();

      await fixture.execute({
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          changes: {
            description: null,
            color: null,
          },
        },
      });

      const documents = await fixture.readDocuments();

      const expected: Record<string, unknown> = {
        ...fixture.stored.document,
        version: 2,
        updatedAt: UPDATED_AT,
      };

      delete expected.description;
      delete expected.color;

      expect(documents.entity).toStrictEqual(expected);
      expect(documents.entity).not.toHaveProperty("description");
      expect(documents.entity).not.toHaveProperty("color");

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("treats removal of already absent fields as unchanged", async () => {
      const fixture = await createFixture();

      const original = {
        ...fixture.stored.document,
      };

      delete original.description;
      delete original.color;

      await fixture.entityReference.set(original);

      const before = await fixture.entityReference.get();

      const result = await fixture.execute({
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          changes: {
            description: null,
            color: null,
          },
        },
      });

      expect(result).toStrictEqual({
        entityId: fixture.entityId,
        version: 1,
        changed: false,
      });

      const after = await fixture.entityReference.get();

      expect(after.data()).toStrictEqual(original);
      expect(before.updateTime).toBeDefined();
      expect(after.updateTime?.isEqual(before.updateTime!))
        .toBe(true);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("adds previously absent optional fields", async () => {
      const fixture = await createFixture();

      const original = {
        ...fixture.stored.document,
      };

      delete original.description;
      delete original.color;

      await fixture.entityReference.set(original);

      await fixture.execute({
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          changes: {
            description: "Restored description",
            color: "#654321",
          },
        },
      });

      const documents = await fixture.readDocuments();

      expect(documents.entity).toStrictEqual({
        ...original,
        description: "Restored description",
        color: "#654321",
        version: 2,
        updatedAt: UPDATED_AT,
      });

      expect(documents.source)
        .toStrictEqual(fixture.sourceReservation);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);


    /* =====================================================
       Tag name reservation transfers
    ===================================================== */

    async function createRenameFixture(
      name = "Creative development",
    ) {
      const fixture = await createFixture();

      const candidate = createGrowthTagCandidate(
        {
          userId: fixture.userId,
          generatedEntityId: fixture.entityId,
          timestamp: CREATED_AT,
        },
        { name },
      );

      const destinationIdentity =
        deriveGrowthEntityReservationIdentity({
          kind: "tag",
          entity: candidate.entity,
        });

      const destinationId =
        deriveGrowthOrganizationNameReservationId(
          destinationIdentity,
        );

      const destinationReference =
        fixture.reservations.doc(destinationId);

      const renameRequest = {
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          changes: { name },
        },
      };

      function executeRename() {
        return fixture.execute(renameRequest);
      }

      async function readRenameDocuments() {
        const [documents, destination] =
          await Promise.all([
            fixture.readDocuments(),
            destinationReference.get(),
          ]);

        return {
          ...documents,
          destination: destination.data(),
        };
      }

      return {
        ...fixture,
        candidate,
        destinationIdentity,
        destinationId,
        destinationReference,
        renameRequest,
        executeRename,
        readRenameDocuments,
      };
    }

    it("commits a normalized tag rename", async () => {
      const fixture = await createRenameFixture();

      await expect(
        fixture.executeRename(),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("persists the canonical renamed tag", async () => {
      const fixture = await createRenameFixture();

      await fixture.executeRename();

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.entity).toStrictEqual({
        ...fixture.stored.document,
        name: fixture.candidate.entity.name,
        normalizedName:
          fixture.destinationIdentity.normalizedName,
        version: 2,
        updatedAt: UPDATED_AT,
      });
    }, 30000);

    it("removes the original name reservation", async () => {
      const fixture = await createRenameFixture();

      await fixture.executeRename();

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.source).toBeUndefined();
      expect(documents.destination).toBeDefined();

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("creates the canonical destination reservation", async () => {
      const fixture = await createRenameFixture();

      await fixture.executeRename();

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.destination).toStrictEqual({
        id: fixture.destinationId,
        userId: fixture.userId,
        entityId: fixture.entityId,
        scope: fixture.destinationIdentity.scope,
        normalizedName:
          fixture.destinationIdentity.normalizedName,
        createdAt: UPDATED_AT,
      });
    }, 30000);

    it("preserves immutable metadata during a rename", async () => {
      const fixture = await createRenameFixture();

      await fixture.executeRename();

      const { entity } =
        await fixture.readRenameDocuments();

      expect(entity).toMatchObject({
        id: fixture.entityId,
        userId: fixture.userId,
        createdAt: CREATED_AT,
        schemaVersion:
          fixture.stored.document.schemaVersion,
      });

      expect(fixture.generateEntityId)
        .not.toHaveBeenCalled();
    }, 30000);

    it("persists the receipt for a completed reservation transfer", async () => {
      const fixture = await createRenameFixture();

      const result = await fixture.executeRename();

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.receipt).toMatchObject({
        id: fixture.operationId,
        userId: fixture.userId,
        operationType: OPERATION,
        completedAt: UPDATED_AT,
        result,
      });

      expect(documents.receipt?.requestFingerprint)
        .toMatch(/^[a-f0-9]{64}$/);
    }, 30000);

    it("uses distinct reservation identities for a normalized rename", async () => {
      const fixture = await createRenameFixture();

      expect(fixture.destinationId)
        .not.toBe(fixture.sourceId);

      expect(fixture.destinationIdentity.scope)
        .toStrictEqual(fixture.sourceIdentity.scope);

      expect(fixture.destinationIdentity.normalizedName)
        .not.toBe(fixture.sourceIdentity.normalizedName);

      await fixture.executeRename();

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.source).toBeUndefined();

      expect(documents.destination?.id)
        .toBe(fixture.destinationId);
    }, 30000);

    it.each([
      "Professional Development",
      "PROFESSIONAL DEVELOPMENT",
      "professional development",
    ])(
      "preserves the reservation during display-only rename %s",
      async (name) => {
        const fixture = await createRenameFixture(name);

        expect(fixture.destinationId)
          .toBe(fixture.sourceId);

        const before =
          await fixture.sourceReference.get();

        const result = await fixture.executeRename();

        expect(result).toStrictEqual({
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        });

        const after =
          await fixture.sourceReference.get();

        expect(after.data())
          .toStrictEqual(fixture.sourceReservation);

        expect(before.updateTime).toBeDefined();

        expect(
          after.updateTime?.isEqual(before.updateTime!),
        ).toBe(true);

        const documents =
          await fixture.readRenameDocuments();

        expect(documents.entity).toStrictEqual({
          ...fixture.stored.document,
          name,
          version: 2,
          updatedAt: UPDATED_AT,
        });

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    it("combines a reservation transfer with optional field updates", async () => {
      const fixture = await createRenameFixture();

      const result = await fixture.execute({
        ...fixture.renameRequest,
        payload: {
          ...fixture.renameRequest.payload,
          changes: {
            ...fixture.renameRequest.payload.changes,
            description: "Renamed tag description",
            color: "#654321",
          },
        },
      });

      const documents =
        await fixture.readRenameDocuments();

      expect(result).toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      expect(documents.entity).toStrictEqual({
        ...fixture.stored.document,
        name: fixture.candidate.entity.name,
        normalizedName:
          fixture.destinationIdentity.normalizedName,
        description: "Renamed tag description",
        color: "#654321",
        version: 2,
        updatedAt: UPDATED_AT,
      });

      expect(documents.source).toBeUndefined();

      expect(documents.destination).toMatchObject({
        entityId: fixture.entityId,
        userId: fixture.userId,
        scope: fixture.destinationIdentity.scope,
      });

      expect(documents.receipt).toMatchObject({
        result,
      });

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("combines a reservation transfer with optional field removal", async () => {
      const fixture = await createRenameFixture();

      await fixture.execute({
        ...fixture.renameRequest,
        payload: {
          ...fixture.renameRequest.payload,
          changes: {
            ...fixture.renameRequest.payload.changes,
            description: null,
            color: null,
          },
        },
      });

      const documents =
        await fixture.readRenameDocuments();

      const expected: Record<string, unknown> = {
        ...fixture.stored.document,
        name: fixture.candidate.entity.name,
        normalizedName:
          fixture.destinationIdentity.normalizedName,
        version: 2,
        updatedAt: UPDATED_AT,
      };

      delete expected.description;
      delete expected.color;

      expect(documents.entity).toStrictEqual(expected);
      expect(documents.source).toBeUndefined();
      expect(documents.destination).toBeDefined();

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("preserves the caller request during a reservation transfer", async () => {
      const fixture = await createRenameFixture();

      const original =
        structuredClone(fixture.renameRequest);

      await fixture.executeRename();

      expect(fixture.renameRequest)
        .toStrictEqual(original);
    }, 30000);


    /* =====================================================
       Tag reservation conflicts and corruption
    ===================================================== */

    async function createOccupiedRenameFixture() {
      const fixture = await createRenameFixture();

      const holderId = randomUUID();

      const holder = createGrowthTagCandidate(
        {
          userId: fixture.userId,
          generatedEntityId: holderId,
          timestamp: CREATED_AT,
        },
        {
          name: fixture.candidate.entity.name,
        },
      );

      const holderReference =
        fixture.tags.doc(holderId);

      const destinationReservation = {
        id: fixture.destinationId,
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
        holder.document,
      );

      batch.create(
        fixture.destinationReference,
        destinationReservation,
      );

      await batch.commit();

      return {
        ...fixture,
        holderId,
        holder,
        holderReference,
        destinationReservation,
      };
    }

    it("rejects a rename to an occupied tag name", async () => {
      const fixture =
        await createOccupiedRenameFixture();

      await expect(
        fixture.executeRename(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.entity)
        .toStrictEqual(fixture.stored.document);

      expect(documents.source)
        .toStrictEqual(fixture.sourceReservation);

      expect(documents.destination)
        .toStrictEqual(fixture.destinationReservation);

      expect(documents.receipt).toBeUndefined();

      expect(
        (await fixture.holderReference.get()).data(),
      ).toStrictEqual(fixture.holder.document);

      await fixture.expectCounts(2, 2, 0);
    }, 30000);

    it("does not partially persist accompanying changes during a name conflict", async () => {
      const fixture =
        await createOccupiedRenameFixture();

      const before =
        await fixture.entityReference.get();

      await expect(
        fixture.execute({
          ...fixture.renameRequest,
          payload: {
            ...fixture.renameRequest.payload,
            changes: {
              ...fixture.renameRequest.payload.changes,
              description: "Must not persist",
              color: "#654321",
            },
          },
        }),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      const after =
        await fixture.entityReference.get();

      expect(after.data())
        .toStrictEqual(before.data());

      expect(before.updateTime).toBeDefined();

      expect(
        after.updateTime?.isEqual(before.updateTime!),
      ).toBe(true);

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.source)
        .toStrictEqual(fixture.sourceReservation);

      expect(documents.destination)
        .toStrictEqual(fixture.destinationReservation);

      expect(documents.receipt).toBeUndefined();

      await fixture.expectCounts(2, 2, 0);
    }, 30000);

    it("rejects a rename when the source reservation is missing", async () => {
      const fixture = await createRenameFixture();

      await fixture.sourceReference.delete();

      await expect(
        fixture.executeRename(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.entity)
        .toStrictEqual(fixture.stored.document);

      expect(documents.source).toBeUndefined();
      expect(documents.destination).toBeUndefined();
      expect(documents.receipt).toBeUndefined();

      await fixture.expectCounts(1, 0, 0);
    }, 30000);

    it.each([
      { entityId: "another-tag" },
      { userId: "another-user" },
      { normalizedName: "incorrect-name" },
      { scope: { kind: "domain" } },
      { createdAt: "invalid-timestamp" },
    ])(
      "rejects a corrupted source reservation %j",
      async (corruption) => {
        const fixture = await createRenameFixture();

        const corruptedReservation = {
          ...fixture.sourceReservation,
          ...corruption,
        };

        await fixture.sourceReference.set(
          corruptedReservation,
        );

        await expect(
          fixture.executeRename(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        const documents =
          await fixture.readRenameDocuments();

        expect(documents.entity)
          .toStrictEqual(fixture.stored.document);

        expect(documents.source)
          .toStrictEqual(corruptedReservation);

        expect(documents.destination)
          .toBeUndefined();

        expect(documents.receipt)
          .toBeUndefined();

        await fixture.expectCounts(1, 1, 0);
      },
      30000,
    );

    it("rejects a destination reservation referencing a missing holder", async () => {
      const fixture =
        await createOccupiedRenameFixture();

      await fixture.holderReference.delete();

      await expect(
        fixture.executeRename(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.entity)
        .toStrictEqual(fixture.stored.document);

      expect(documents.source)
        .toStrictEqual(fixture.sourceReservation);

      expect(documents.destination)
        .toStrictEqual(fixture.destinationReservation);

      expect(documents.receipt).toBeUndefined();

      await fixture.expectCounts(1, 2, 0);
    }, 30000);

    it("rejects a destination reservation with corrupted ownership", async () => {
      const fixture =
        await createOccupiedRenameFixture();

      const corruptedReservation = {
        ...fixture.destinationReservation,
        userId: "another-user",
      };

      await fixture.destinationReference.set(
        corruptedReservation,
      );

      await expect(
        fixture.executeRename(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.entity)
        .toStrictEqual(fixture.stored.document);

      expect(documents.source)
        .toStrictEqual(fixture.sourceReservation);

      expect(documents.destination)
        .toStrictEqual(corruptedReservation);

      expect(documents.receipt).toBeUndefined();

      expect(
        (await fixture.holderReference.get()).data(),
      ).toStrictEqual(fixture.holder.document);

      await fixture.expectCounts(2, 2, 0);
    }, 30000);

    it("rejects a destination reservation with an incorrect scope", async () => {
      const fixture =
        await createOccupiedRenameFixture();

      const corruptedReservation = {
        ...fixture.destinationReservation,
        scope: { kind: "domain" },
      };

      await fixture.destinationReference.set(
        corruptedReservation,
      );

      await expect(
        fixture.executeRename(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.entity)
        .toStrictEqual(fixture.stored.document);

      expect(documents.source)
        .toStrictEqual(fixture.sourceReservation);

      expect(documents.destination)
        .toStrictEqual(corruptedReservation);

      expect(documents.receipt).toBeUndefined();

      await fixture.expectCounts(2, 2, 0);
    }, 30000);

    it("rejects an inconsistent destination reservation held by the target itself", async () => {
      const fixture = await createRenameFixture();

      const inconsistentReservation = {
        id: fixture.destinationId,
        userId: fixture.userId,
        entityId: fixture.entityId,
        scope: fixture.destinationIdentity.scope,
        normalizedName:
          fixture.destinationIdentity.normalizedName,
        createdAt: CREATED_AT,
      };

      await fixture.destinationReference.create(
        inconsistentReservation,
      );

      await expect(
        fixture.executeRename(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.entity)
        .toStrictEqual(fixture.stored.document);

      expect(documents.source)
        .toStrictEqual(fixture.sourceReservation);

      expect(documents.destination)
        .toStrictEqual(inconsistentReservation);

      expect(documents.receipt).toBeUndefined();

      await fixture.expectCounts(1, 2, 0);
    }, 30000);


    /* =====================================================
       Tag historical receipt replay
    ===================================================== */

    it("replays a successful update without invoking the handler again", async () => {
      const fixture = await createFixture();

      const original = await fixture.execute();
      const replay = await fixture.execute();

      expect(replay).toStrictEqual(original);
      expect(fixture.handler).toHaveBeenCalledTimes(1);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("does not rewrite persisted documents during replay", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const references = [
        fixture.entityReference,
        fixture.sourceReference,
        fixture.receiptReference,
      ];

      const before = await Promise.all(
        references.map((reference) => reference.get()),
      );

      await fixture.execute();

      const after = await Promise.all(
        references.map((reference) => reference.get()),
      );

      for (let index = 0; index < before.length; index++) {
        expect(after[index].data())
          .toStrictEqual(before[index].data());

        expect(before[index].updateTime).toBeDefined();

        expect(
          after[index].updateTime?.isEqual(
            before[index].updateTime!,
          ),
        ).toBe(true);
      }

      expect(fixture.handler).toHaveBeenCalledTimes(1);
    }, 30000);

    it("replays an unchanged operation", async () => {
      const fixture = await createFixture();

      const request = {
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          changes: {
            description: "Original description",
          },
        },
      };

      const original = await fixture.execute(request);
      const replay = await fixture.execute(request);

      expect(original).toStrictEqual({
        entityId: fixture.entityId,
        version: 1,
        changed: false,
      });

      expect(replay).toStrictEqual(original);

      expect(fixture.handler).toHaveBeenCalledTimes(1);

      const documents = await fixture.readDocuments();

      expect(documents.entity)
        .toStrictEqual(fixture.stored.document);

      expect(documents.source)
        .toStrictEqual(fixture.sourceReservation);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("replays a completed rename without transferring reservations again", async () => {
      const fixture = await createRenameFixture();

      const original = await fixture.executeRename();

      const before =
        await fixture.readRenameDocuments();

      const destinationBefore =
        await fixture.destinationReference.get();

      const replay = await fixture.executeRename();

      const after =
        await fixture.readRenameDocuments();

      const destinationAfter =
        await fixture.destinationReference.get();

      expect(replay).toStrictEqual(original);
      expect(after).toStrictEqual(before);

      expect(destinationBefore.updateTime).toBeDefined();

      expect(
        destinationAfter.updateTime?.isEqual(
          destinationBefore.updateTime!,
        ),
      ).toBe(true);

      expect(fixture.handler).toHaveBeenCalledTimes(1);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("supports repeated sequential replay", async () => {
      const fixture = await createFixture();

      const original = await fixture.execute();

      for (let index = 0; index < 5; index++) {
        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual(original);
      }

      expect(fixture.handler).toHaveBeenCalledTimes(1);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("returns the historical result after a subsequent update", async () => {
      const fixture = await createFixture();

      const original = await fixture.execute();

      const subsequentRequest = {
        ...fixture.request,
        operationId: randomUUID(),
        payload: {
          ...fixture.request.payload,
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

      const before = await fixture.readDocuments();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(original);

      const after = await fixture.readDocuments();

      expect(after).toStrictEqual(before);

      expect(after.entity).toMatchObject({
        version: 3,
        description: "Subsequent description",
      });

      expect(fixture.handler).toHaveBeenCalledTimes(2);

      await fixture.expectCounts(1, 1, 2);
    }, 30000);

    it("replays an update after the tag is subsequently renamed", async () => {
      const fixture = await createRenameFixture();

      const original = await fixture.execute();

      const subsequentRequest = {
        ...fixture.renameRequest,
        operationId: randomUUID(),
        payload: {
          ...fixture.renameRequest.payload,
          expectedVersion: 2,
        },
      };

      await fixture.execute(subsequentRequest);

      const before =
        await fixture.readRenameDocuments();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(original);

      const after =
        await fixture.readRenameDocuments();

      expect(after).toStrictEqual(before);

      expect(after.entity).toMatchObject({
        name: fixture.candidate.entity.name,
        version: 3,
      });

      expect(after.source).toBeUndefined();
      expect(after.destination).toBeDefined();

      expect(fixture.handler).toHaveBeenCalledTimes(2);

      await fixture.expectCounts(1, 1, 2);
    }, 30000);

    it("replays a historical update after the tag is archived", async () => {
      const fixture = await createFixture();

      const original = await fixture.execute();

      await fixture.entityReference.update({
        archivedAt: UPDATED_AT,
        version: 3,
      });

      const before = await fixture.readDocuments();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(original);

      const after = await fixture.readDocuments();

      expect(after).toStrictEqual(before);
      expect(fixture.handler).toHaveBeenCalledTimes(1);
    }, 30000);

    it("replays a historical receipt without the original target", async () => {
      const fixture = await createFixture();

      const original = await fixture.execute();

      await fixture.entityReference.delete();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(original);

      expect(fixture.handler).toHaveBeenCalledTimes(1);

      await fixture.expectCounts(0, 1, 1);
    }, 30000);

    it("replays a historical receipt without the original reservation", async () => {
      const fixture = await createFixture();

      const original = await fixture.execute();

      await fixture.sourceReference.delete();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(original);

      expect(fixture.handler).toHaveBeenCalledTimes(1);

      await fixture.expectCounts(1, 0, 1);
    }, 30000);

    it("replays a completed rename when only the receipt remains", async () => {
      const fixture = await createRenameFixture();

      const original = await fixture.executeRename();

      const batch = database.batch();

      batch.delete(fixture.entityReference);
      batch.delete(fixture.destinationReference);

      await batch.commit();

      await expect(
        fixture.executeRename(),
      ).resolves.toStrictEqual(original);

      expect(fixture.handler).toHaveBeenCalledTimes(1);

      await fixture.expectCounts(0, 0, 1);
    }, 30000);

    /* =====================================================
       Tag operation identifier conflicts
    ===================================================== */

    it.each([
      { changes: { description: "Conflicting description" } },
      { changes: { name: "Conflicting name" } },
      { changes: { color: "#654321" } },
      { expectedVersion: 2 },
      { entityId: "different-tag" },
    ])(
      "rejects operation identifier reuse with %j",
      async (override) => {
        const fixture = await createFixture();

        const original = await fixture.execute();

        const before = await fixture.readDocuments();

        const conflictingRequest = {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            ...override,
          },
        };

        await expect(
          fixture.execute(conflictingRequest),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        const after = await fixture.readDocuments();

        expect(after).toStrictEqual(before);

        expect(fixture.handler)
          .toHaveBeenCalledTimes(1);

        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual(original);

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    it("rejects a conflicting request when only the historical receipt remains", async () => {
      const fixture = await createFixture();

      const original = await fixture.execute();

      const batch = database.batch();

      batch.delete(fixture.entityReference);
      batch.delete(fixture.sourceReference);

      await batch.commit();

      const before =
        await fixture.receiptReference.get();

      await expect(
        fixture.execute({
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            changes: {
              description: "Conflicting request",
            },
          },
        }),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      const after =
        await fixture.receiptReference.get();

      expect(after.data()).toStrictEqual(before.data());

      expect(before.updateTime).toBeDefined();

      expect(
        after.updateTime?.isEqual(before.updateTime!),
      ).toBe(true);

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(original);

      expect(fixture.handler).toHaveBeenCalledTimes(1);

      await fixture.expectCounts(0, 0, 1);
    }, 30000);

    it("preserves the historical receipt when a replay result is modified by the caller", async () => {
      const fixture = await createFixture();

      const original = await fixture.execute();

      const expected = structuredClone(original);

      const replay = await fixture.execute();

      Object.assign(replay, {
        version: 999,
        changed: false,
      });

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(expected);

      const documents = await fixture.readDocuments();

      expect(documents.receipt).toMatchObject({
        result: expected,
      });

      expect(fixture.handler).toHaveBeenCalledTimes(1);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);


    /* =====================================================
       Tag historical receipt integrity
    ===================================================== */

    it.each([
      { userId: "another-user" },
      { userId: "" },
      { id: "different-operation" },
      { id: "" },
      { operationType: "organization.updateDomain" },
      { schemaVersion: 999 },
      { completedAt: "invalid-timestamp" },
      { requestFingerprint: "" },
      { requestFingerprint: "invalid-fingerprint" },
      { requestFingerprint: "g".repeat(64) },
      { result: null },
      { unexpectedField: true },
    ])(
      "rejects a corrupted historical receipt %j",
      async (corruption) => {
        const fixture = await createFixture();

        await fixture.execute();

        const original =
          await fixture.readDocuments();

        const corruptedReceipt = {
          ...original.receipt,
          ...corruption,
        };

        await fixture.receiptReference.set(
          corruptedReceipt,
        );

        const before =
          await fixture.receiptReference.get();

        await expect(
          fixture.execute(),
        ).rejects.toMatchObject({
          code:
            "operationType" in corruption
              ? "OPERATION_ID_CONFLICT"
              : "INTEGRITY_ERROR",
        });

        const after =
          await fixture.receiptReference.get();

        expect(after.data())
          .toStrictEqual(corruptedReceipt);

        expect(before.updateTime).toBeDefined();

        expect(
          after.updateTime?.isEqual(before.updateTime!),
        ).toBe(true);

        const documents =
          await fixture.readDocuments();

        expect(documents.entity)
          .toStrictEqual(original.entity);

        expect(documents.source)
          .toStrictEqual(original.source);

        expect(fixture.handler)
          .toHaveBeenCalledTimes(1);

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    /* =====================================================
       Historical result semantic integrity
    ===================================================== */

    it.each([
      {
        entityId: "different-tag",
        version: 2,
        changed: true,
      },
      {
        version: 0,
        changed: true,
      },
      {
        version: 1.5,
        changed: true,
      },
      {
        version: 1,
        changed: true,
      },
      {
        version: 3,
        changed: true,
      },
      {
        version: 100,
        changed: true,
      },
      {
        version: 2,
        changed: false,
      },
    ])(
      "rejects an invalid historical result %j",
      async (override) => {
        const fixture = await createFixture();

        const result = await fixture.execute();

        const original =
          await fixture.readDocuments();

        const corruptedReceipt = {
          ...original.receipt,
          result: {
            ...result,
            ...override,
          },
        };

        await fixture.receiptReference.set(
          corruptedReceipt,
        );

        await expect(
          fixture.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        const documents =
          await fixture.readDocuments();

        expect(documents.entity)
          .toStrictEqual(original.entity);

        expect(documents.source)
          .toStrictEqual(original.source);

        expect(documents.receipt)
          .toStrictEqual(corruptedReceipt);

        expect(fixture.handler)
          .toHaveBeenCalledTimes(1);

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    it("rejects an impossible historical unchanged result", async () => {
      const fixture = await createFixture();

      const request = {
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          changes: {
            description: "Original description",
          },
        },
      };

      const result = await fixture.execute(request);

      expect(result).toStrictEqual({
        entityId: fixture.entityId,
        version: 1,
        changed: false,
      });

      const original =
        await fixture.readDocuments();

      const corruptedReceipt = {
        ...original.receipt,
        result: {
          ...result,
          version: 2,
        },
      };

      await fixture.receiptReference.set(
        corruptedReceipt,
      );

      await expect(
        fixture.execute(request),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      const documents =
        await fixture.readDocuments();

      expect(documents.entity)
        .toStrictEqual(fixture.stored.document);

      expect(documents.source)
        .toStrictEqual(fixture.sourceReservation);

      expect(documents.receipt)
        .toStrictEqual(corruptedReceipt);

      expect(fixture.handler)
        .toHaveBeenCalledTimes(1);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("rejects an impossible historical rename result", async () => {
      const fixture = await createRenameFixture();

      const result = await fixture.executeRename();

      const original =
        await fixture.readRenameDocuments();

      const corruptedReceipt = {
        ...original.receipt,
        result: {
          ...result,
          version: 1,
          changed: true,
        },
      };

      await fixture.receiptReference.set(
        corruptedReceipt,
      );

      await expect(
        fixture.executeRename(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.entity)
        .toStrictEqual(original.entity);

      expect(documents.source).toBeUndefined();

      expect(documents.destination)
        .toStrictEqual(original.destination);

      expect(documents.receipt)
        .toStrictEqual(corruptedReceipt);

      expect(fixture.handler)
        .toHaveBeenCalledTimes(1);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("replays successfully after restoring a corrupted receipt", async () => {
      const fixture = await createFixture();

      const result = await fixture.execute();

      const original =
        await fixture.readDocuments();

      expect(original.receipt).toBeDefined();

      await fixture.receiptReference.set({
        ...original.receipt,
        result: {
          ...result,
          version: 999,
        },
      });

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      await fixture.receiptReference.set(
        original.receipt!,
      );

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);

      const documents =
        await fixture.readDocuments();

      expect(documents).toStrictEqual(original);

      expect(fixture.handler)
        .toHaveBeenCalledTimes(1);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);


    /* =====================================================
       Tag atomic transaction rollback
    ===================================================== */

    async function executeWithForcedRollback(
      fixture: Awaited<ReturnType<typeof createFixture>>,
      request: unknown = fixture.request,
    ) {
      assertSafeEnvironment();

      const failure = new Error(
        "Intentional tag transaction rollback",
      );

      const handler = vi.fn(
        async (
          ...args: Parameters<typeof handleGrowthUpdateTag>
        ) => {
          await handleGrowthUpdateTag(...args);
          throw failure;
        },
      );

      await expect(
        runGrowthOrganizationTransaction(
          OPERATION,
          {
            userId: fixture.userId,
            request,
            handler,
          },
          {
            database,
            createTimestamp: fixture.createTimestamp,
            generateEntityId: fixture.generateEntityId,
          },
        ),
      ).rejects.toBe(failure);

      expect(handler).toHaveBeenCalledTimes(1);
    }

    it("rolls back a staged tag update", async () => {
      const fixture = await createFixture();

      await executeWithForcedRollback(fixture);

      const documents = await fixture.readDocuments();

      expect(documents.entity)
        .toStrictEqual(fixture.stored.document);

      expect(documents.source)
        .toStrictEqual(fixture.sourceReservation);

      expect(documents.receipt).toBeUndefined();

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    it("preserves the original Firestore entity update time after rollback", async () => {
      const fixture = await createFixture();

      const before = await fixture.entityReference.get();

      await executeWithForcedRollback(fixture);

      const after = await fixture.entityReference.get();

      expect(after.data()).toStrictEqual(before.data());

      expect(before.updateTime).toBeDefined();

      expect(
        after.updateTime?.isEqual(before.updateTime!),
      ).toBe(true);
    }, 30000);

    it("does not increment the persisted version after rollback", async () => {
      const fixture = await createFixture();

      await executeWithForcedRollback(fixture);

      const documents = await fixture.readDocuments();

      expect(documents.entity).toMatchObject({
        version: 1,
        updatedAt: CREATED_AT,
      });
    }, 30000);

    it.each([
      { description: null },
      { color: null },
      { description: null, color: null },
    ])(
      "rolls back optional field removal %j",
      async (changes) => {
        const fixture = await createFixture();

        await executeWithForcedRollback(
          fixture,
          {
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              changes,
            },
          },
        );

        const documents = await fixture.readDocuments();

        expect(documents.entity)
          .toStrictEqual(fixture.stored.document);

        expect(documents.source)
          .toStrictEqual(fixture.sourceReservation);

        expect(documents.receipt).toBeUndefined();

        await fixture.expectCounts(1, 1, 0);
      },
      30000,
    );

    it("rolls back an update containing multiple editable fields", async () => {
      const fixture = await createFixture();

      await executeWithForcedRollback(
        fixture,
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            changes: {
              name: "PROFESSIONAL DEVELOPMENT",
              description: "Must not persist",
              color: "#654321",
            },
          },
        },
      );

      const documents = await fixture.readDocuments();

      expect(documents.entity)
        .toStrictEqual(fixture.stored.document);

      expect(documents.source)
        .toStrictEqual(fixture.sourceReservation);

      expect(documents.receipt).toBeUndefined();

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    it("rolls back a staged reservation transfer", async () => {
      const fixture = await createRenameFixture();

      await executeWithForcedRollback(
        fixture,
        fixture.renameRequest,
      );

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.entity)
        .toStrictEqual(fixture.stored.document);

      expect(documents.source)
        .toStrictEqual(fixture.sourceReservation);

      expect(documents.destination).toBeUndefined();
      expect(documents.receipt).toBeUndefined();

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    it("preserves the original reservation update time after rename rollback", async () => {
      const fixture = await createRenameFixture();

      const before = await fixture.sourceReference.get();

      await executeWithForcedRollback(
        fixture,
        fixture.renameRequest,
      );

      const after = await fixture.sourceReference.get();

      expect(after.data()).toStrictEqual(before.data());

      expect(before.updateTime).toBeDefined();

      expect(
        after.updateTime?.isEqual(before.updateTime!),
      ).toBe(true);
    }, 30000);

    it("does not leave an orphaned destination reservation", async () => {
      const fixture = await createRenameFixture();

      await executeWithForcedRollback(
        fixture,
        fixture.renameRequest,
      );

      expect(
        (await fixture.destinationReference.get()).exists,
      ).toBe(false);

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    it("preserves the original tag name after rename rollback", async () => {
      const fixture = await createRenameFixture();

      await executeWithForcedRollback(
        fixture,
        fixture.renameRequest,
      );

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.entity).toMatchObject({
        name: fixture.stored.entity.name,
        normalizedName:
          fixture.sourceIdentity.normalizedName,
        version: 1,
      });
    }, 30000);

    it("rolls back a rename combined with optional field changes", async () => {
      const fixture = await createRenameFixture();

      await executeWithForcedRollback(
        fixture,
        {
          ...fixture.renameRequest,
          payload: {
            ...fixture.renameRequest.payload,
            changes: {
              ...fixture.renameRequest.payload.changes,
              description: null,
              color: "#654321",
            },
          },
        },
      );

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.entity)
        .toStrictEqual(fixture.stored.document);

      expect(documents.source)
        .toStrictEqual(fixture.sourceReservation);

      expect(documents.destination).toBeUndefined();
      expect(documents.receipt).toBeUndefined();

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    it("does not persist a receipt when an unchanged handler aborts", async () => {
      const fixture = await createFixture();

      await executeWithForcedRollback(
        fixture,
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            changes: {
              description: "Original description",
            },
          },
        },
      );

      const documents = await fixture.readDocuments();

      expect(documents.entity)
        .toStrictEqual(fixture.stored.document);

      expect(documents.source)
        .toStrictEqual(fixture.sourceReservation);

      expect(documents.receipt).toBeUndefined();

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    /* =====================================================
       Recovery after transaction rollback
    ===================================================== */

    it("successfully retries an update after rollback", async () => {
      const fixture = await createFixture();

      await executeWithForcedRollback(fixture);

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      const documents = await fixture.readDocuments();

      expect(documents.entity).toStrictEqual({
        ...fixture.stored.document,
        description: "Updated description",
        version: 2,
        updatedAt: UPDATED_AT,
      });

      expect(documents.receipt).toBeDefined();

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("successfully retries a reservation transfer after rollback", async () => {
      const fixture = await createRenameFixture();

      await executeWithForcedRollback(
        fixture,
        fixture.renameRequest,
      );

      await expect(
        fixture.executeRename(),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.source).toBeUndefined();

      expect(documents.destination).toMatchObject({
        id: fixture.destinationId,
        entityId: fixture.entityId,
        userId: fixture.userId,
        scope: fixture.destinationIdentity.scope,
      });

      expect(documents.receipt).toBeDefined();

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("successfully retries an unchanged operation after rollback", async () => {
      const fixture = await createFixture();

      const request = {
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          changes: {
            description: "Original description",
          },
        },
      };

      await executeWithForcedRollback(
        fixture,
        request,
      );

      await expect(
        fixture.execute(request),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 1,
        changed: false,
      });

      const documents = await fixture.readDocuments();

      expect(documents.entity)
        .toStrictEqual(fixture.stored.document);

      expect(documents.source)
        .toStrictEqual(fixture.sourceReservation);

      expect(documents.receipt).toBeDefined();

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("supports historical replay after recovering from rollback", async () => {
      const fixture = await createFixture();

      await executeWithForcedRollback(fixture);

      const original = await fixture.execute();

      const before = await fixture.readDocuments();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(original);

      const after = await fixture.readDocuments();

      expect(after).toStrictEqual(before);

      expect(fixture.handler).toHaveBeenCalledTimes(1);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("supports historical rename replay after recovering from rollback", async () => {
      const fixture = await createRenameFixture();

      await executeWithForcedRollback(
        fixture,
        fixture.renameRequest,
      );

      const original = await fixture.executeRename();

      const before =
        await fixture.readRenameDocuments();

      await expect(
        fixture.executeRename(),
      ).resolves.toStrictEqual(original);

      const after =
        await fixture.readRenameDocuments();

      expect(after).toStrictEqual(before);

      expect(fixture.handler).toHaveBeenCalledTimes(1);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);


    /* =====================================================
       Tag concurrent mutations
    ===================================================== */

    it.each([
      ["First description", "Second description"],
      ["Alpha description", "Beta description"],
      ["Desktop update", "Mobile update"],
    ])(
      "allows only one competing update: %s versus %s",
      async (first, second) => {
        const fixture = await createFixture();

        const requests = [first, second].map(
          (description) => ({
            ...fixture.request,
            operationId: randomUUID(),
            payload: {
              ...fixture.request.payload,
              changes: { description },
            },
          }),
        );

        const results = await Promise.allSettled(
          requests.map((request) =>
            fixture.execute(request),
          ),
        );

        const winners = results.filter(
          (result) => result.status === "fulfilled",
        );

        const losers = results.filter(
          (result) => result.status === "rejected",
        );

        expect(winners).toHaveLength(1);
        expect(losers).toHaveLength(1);

        const winnerIndex = results.findIndex(
          (result) => result.status === "fulfilled",
        );

        const loserIndex = 1 - winnerIndex;

        expect(winners[0]).toStrictEqual({
          status: "fulfilled",
          value: {
            entityId: fixture.entityId,
            version: 2,
            changed: true,
          },
        });

        const entity =
          await fixture.entityReference.get();

        expect(entity.data()).toStrictEqual({
          ...fixture.stored.document,
          description: [first, second][winnerIndex],
          version: 2,
          updatedAt: UPDATED_AT,
        });

        expect(
          (
            await fixture.receipts
              .doc(requests[winnerIndex].operationId)
              .get()
          ).exists,
        ).toBe(true);

        expect(
          (
            await fixture.receipts
              .doc(requests[loserIndex].operationId)
              .get()
          ).exists,
        ).toBe(false);

        expect(
          (await fixture.sourceReference.get()).data(),
        ).toStrictEqual(fixture.sourceReservation);

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    it("does not silently merge competing updates to different fields", async () => {
      const fixture = await createFixture();

      const requests = [
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            changes: {
              description: "Concurrent description",
            },
          },
        },
        {
          ...fixture.request,
          operationId: randomUUID(),
          payload: {
            ...fixture.request.payload,
            changes: {
              color: "#654321",
            },
          },
        },
      ];

      const results = await Promise.allSettled(
        requests.map((request) =>
          fixture.execute(request),
        ),
      );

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

      const winnerIndex = results.findIndex(
        (result) => result.status === "fulfilled",
      );

      const documents = await fixture.readDocuments();

      expect(documents.entity).toStrictEqual({
        ...fixture.stored.document,
        ...requests[winnerIndex].payload.changes,
        version: 2,
        updatedAt: UPDATED_AT,
      });

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("allows a rejected competing update to retry using the current version", async () => {
      const fixture = await createFixture();

      const requests = [
        fixture.request,
        {
          ...fixture.request,
          operationId: randomUUID(),
          payload: {
            ...fixture.request.payload,
            changes: {
              description: "Competing description",
            },
          },
        },
      ];

      const results = await Promise.allSettled(
        requests.map((request) =>
          fixture.execute(request),
        ),
      );

      expect(
        results.filter(
          (result) => result.status === "fulfilled",
        ),
      ).toHaveLength(1);

      const loserIndex = results.findIndex(
        (result) => result.status === "rejected",
      );

      expect(loserIndex).toBeGreaterThanOrEqual(0);

      const rejected = requests[loserIndex];

      const retry = {
        ...rejected,
        payload: {
          ...rejected.payload,
          expectedVersion: 2,
        },
      };

      await expect(
        fixture.execute(retry),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 3,
        changed: true,
      });

      const documents = await fixture.readDocuments();

      expect(documents.entity).toStrictEqual({
        ...fixture.stored.document,
        ...rejected.payload.changes,
        version: 3,
        updatedAt: UPDATED_AT,
      });

      await fixture.expectCounts(1, 1, 2);
    }, 30000);

    /* =====================================================
       Concurrent duplicate delivery
    ===================================================== */

    it.each([
      "changed",
      "unchanged",
      "rename",
    ] as const)(
      "handles concurrent duplicate delivery of a %s request",
      async (mode) => {
        const fixture = await createRenameFixture();

        const request =
          mode === "rename"
            ? fixture.renameRequest
            : mode === "unchanged"
              ? {
                  ...fixture.request,
                  payload: {
                    ...fixture.request.payload,
                    changes: {
                      description: "Original description",
                    },
                  },
                }
              : fixture.request;

        const results = await Promise.all([
          fixture.execute(request),
          fixture.execute(request),
        ]);

        const expected = {
          entityId: fixture.entityId,
          version: mode === "unchanged" ? 1 : 2,
          changed: mode !== "unchanged",
        };

        expect(results).toStrictEqual([
          expected,
          expected,
        ]);

        const documents =
          await fixture.readRenameDocuments();

        expect(documents.entity?.version)
          .toBe(expected.version);

        expect(documents.receipt).toMatchObject({
          result: expected,
        });

        if (mode === "rename") {
          expect(documents.source).toBeUndefined();

          expect(documents.destination).toMatchObject({
            entityId: fixture.entityId,
            id: fixture.destinationId,
          });
        } else {
          expect(documents.source)
            .toStrictEqual(fixture.sourceReservation);

          expect(documents.destination).toBeUndefined();
        }

        if (mode === "unchanged") {
          expect(documents.entity)
            .toStrictEqual(fixture.stored.document);
        }

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    it("handles three concurrent deliveries of the same request", async () => {
      const fixture = await createFixture();

      const results = await Promise.all(
        Array.from(
          { length: 3 },
          () => fixture.execute(),
        ),
      );

      const expected = {
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      };

      expect(results).toStrictEqual([
        expected,
        expected,
        expected,
      ]);

      const documents = await fixture.readDocuments();

      expect(documents.entity).toStrictEqual({
        ...fixture.stored.document,
        description: "Updated description",
        version: 2,
        updatedAt: UPDATED_AT,
      });

      expect(documents.receipt).toMatchObject({
        result: expected,
      });

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("rejects competing requests sharing an operation identifier", async () => {
      const fixture = await createFixture();

      const requests = [
        fixture.request,
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            changes: {
              description: "Conflicting delivery",
            },
          },
        },
      ];

      const results = await Promise.allSettled(
        requests.map((request) =>
          fixture.execute(request),
        ),
      );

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

      const winnerIndex = results.findIndex(
        (result) => result.status === "fulfilled",
      );

      const before = await fixture.readDocuments();

      await expect(
        fixture.execute(requests[winnerIndex]),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      await expect(
        fixture.execute(requests[1 - winnerIndex]),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(before);

      expect(before.entity).toStrictEqual({
        ...fixture.stored.document,
        ...requests[winnerIndex].payload.changes,
        version: 2,
        updatedAt: UPDATED_AT,
      });

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    /* =====================================================
       Concurrent reservation transfers
    ===================================================== */

    it("allows only one competing rename of the same tag", async () => {
      const fixture = await createRenameFixture();

      const secondName = "Independent development";

      const candidate = createGrowthTagCandidate(
        {
          userId: fixture.userId,
          generatedEntityId: fixture.entityId,
          timestamp: CREATED_AT,
        },
        { name: secondName },
      );

      const secondIdentity =
        deriveGrowthEntityReservationIdentity({
          kind: "tag",
          entity: candidate.entity,
        });

      const secondId =
        deriveGrowthOrganizationNameReservationId(
          secondIdentity,
        );

      const requests = [
        fixture.renameRequest,
        {
          ...fixture.renameRequest,
          operationId: randomUUID(),
          payload: {
            ...fixture.renameRequest.payload,
            changes: { name: secondName },
          },
        },
      ];

      const destinations = [
        fixture.destinationReference,
        fixture.reservations.doc(secondId),
      ];

      const identities = [
        fixture.destinationIdentity,
        secondIdentity,
      ];

      const results = await Promise.allSettled(
        requests.map((request) =>
          fixture.execute(request),
        ),
      );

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

      const winnerIndex = results.findIndex(
        (result) => result.status === "fulfilled",
      );

      const winner =
        await destinations[winnerIndex].get();

      const loser =
        await destinations[1 - winnerIndex].get();

      expect(winner.data()).toStrictEqual({
        id: destinations[winnerIndex].id,
        userId: fixture.userId,
        entityId: fixture.entityId,
        scope: identities[winnerIndex].scope,
        normalizedName:
          identities[winnerIndex].normalizedName,
        createdAt: UPDATED_AT,
      });

      expect(loser.exists).toBe(false);

      expect(
        (await fixture.sourceReference.get()).exists,
      ).toBe(false);

      expect(
        (await fixture.entityReference.get()).data(),
      ).toStrictEqual({
        ...fixture.stored.document,
        name: requests[winnerIndex].payload.changes.name,
        normalizedName:
          identities[winnerIndex].normalizedName,
        version: 2,
        updatedAt: UPDATED_AT,
      });

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it.each([
      "Shared destination",
      "Contested destination",
    ])(
      "allows only one tag to acquire reservation %s",
      async (name) => {
        const fixture = await createRenameFixture(name);

        const secondEntityId = randomUUID();

        const second = createGrowthTagCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: secondEntityId,
            timestamp: CREATED_AT,
          },
          { name: "Second original tag" },
        );

        const secondIdentity =
          deriveGrowthEntityReservationIdentity({
            kind: "tag",
            entity: second.entity,
          });

        const secondSourceId =
          deriveGrowthOrganizationNameReservationId(
            secondIdentity,
          );

        const secondReference =
          fixture.tags.doc(secondEntityId);

        const secondSourceReference =
          fixture.reservations.doc(secondSourceId);

        const secondReservation = {
          id: secondSourceId,
          userId: fixture.userId,
          entityId: secondEntityId,
          scope: secondIdentity.scope,
          normalizedName: secondIdentity.normalizedName,
          createdAt: CREATED_AT,
        };

        const batch = database.batch();

        batch.create(
          secondReference,
          second.document,
        );

        batch.create(
          secondSourceReference,
          secondReservation,
        );

        await batch.commit();

        const requests = [
          fixture.renameRequest,
          {
            ...fixture.renameRequest,
            operationId: randomUUID(),
            payload: {
              ...fixture.renameRequest.payload,
              entityId: secondEntityId,
            },
          },
        ];

        const results = await Promise.allSettled(
          requests.map((request) =>
            fixture.execute(request),
          ),
        );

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

        const winnerIndex = results.findIndex(
          (result) => result.status === "fulfilled",
        );

        const loserIndex = 1 - winnerIndex;

        const entityReferences = [
          fixture.entityReference,
          secondReference,
        ];

        const sourceReferences = [
          fixture.sourceReference,
          secondSourceReference,
        ];

        const originalDocuments = [
          fixture.stored.document,
          second.document,
        ];

        const originalReservations = [
          fixture.sourceReservation,
          secondReservation,
        ];

        const winnerId =
          requests[winnerIndex].payload.entityId;

        expect(
          (
            await entityReferences[winnerIndex].get()
          ).data(),
        ).toStrictEqual({
          ...originalDocuments[winnerIndex],
          name,
          normalizedName:
            fixture.destinationIdentity.normalizedName,
          version: 2,
          updatedAt: UPDATED_AT,
        });

        expect(
          (
            await entityReferences[loserIndex].get()
          ).data(),
        ).toStrictEqual(
          originalDocuments[loserIndex],
        );

        expect(
          (
            await sourceReferences[winnerIndex].get()
          ).exists,
        ).toBe(false);

        expect(
          (
            await sourceReferences[loserIndex].get()
          ).data(),
        ).toStrictEqual(
          originalReservations[loserIndex],
        );

        expect(
          (
            await fixture.destinationReference.get()
          ).data(),
        ).toStrictEqual({
          id: fixture.destinationId,
          userId: fixture.userId,
          entityId: winnerId,
          scope: fixture.destinationIdentity.scope,
          normalizedName:
            fixture.destinationIdentity.normalizedName,
          createdAt: UPDATED_AT,
        });

        expect(
          (
            await fixture.receipts
              .doc(requests[winnerIndex].operationId)
              .get()
          ).exists,
        ).toBe(true);

        expect(
          (
            await fixture.receipts
              .doc(requests[loserIndex].operationId)
              .get()
          ).exists,
        ).toBe(false);

        await fixture.expectCounts(2, 2, 1);
      },
      30000,
    );


    /* =====================================================
       Cross-user mutation isolation
    ===================================================== */

    it("cannot update a tag belonging to another user", async () => {
      const first = await createFixture();
      const second = await createFixture();

      const firstOriginal = await first.readDocuments();
      const secondOriginal = await second.readDocuments();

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

      expect(await first.readDocuments())
        .toStrictEqual(firstOriginal);

      expect(await second.readDocuments())
        .toStrictEqual(secondOriginal);

      await first.expectCounts(1, 1, 0);
      await second.expectCounts(1, 1, 0);
    }, 30000);

    it("updates one user without rewriting another user's documents", async () => {
      const first = await createFixture();
      const second = await createFixture();

      const before = await database.getAll(
        second.entityReference,
        second.sourceReference,
      );

      const original = await second.readDocuments();

      await first.execute();

      const after = await database.getAll(
        second.entityReference,
        second.sourceReference,
      );

      expect(await second.readDocuments())
        .toStrictEqual(original);

      for (let index = 0; index < before.length; index++) {
        expect(after[index].data())
          .toStrictEqual(before[index].data());

        expect(after[index].updateTime?.isEqual(
          before[index].updateTime!,
        )).toBe(true);
      }

      await first.expectCounts(1, 1, 1);
      await second.expectCounts(1, 1, 0);
    }, 30000);

    it.each([2, 3, 5])(
      "permits identical concurrent tag renames across %i independent users",
      async (userCount) => {
        const fixtures = await Promise.all(
          Array.from(
            { length: userCount },
            () => createRenameFixture(),
          ),
        );

        expect(
          new Set(
            fixtures.map((fixture) => fixture.userId),
          ).size,
        ).toBe(userCount);

        expect(
          new Set(
            fixtures.map((fixture) => fixture.destinationId),
          ).size,
        ).toBe(1);

        const results = await Promise.all(
          fixtures.map((fixture) => fixture.executeRename()),
        );

        for (let index = 0; index < fixtures.length; index++) {
          const fixture = fixtures[index];

          expect(results[index]).toStrictEqual({
            entityId: fixture.entityId,
            version: 2,
            changed: true,
          });

          const documents =
            await fixture.readRenameDocuments();

          expect(documents.entity).toMatchObject({
            id: fixture.entityId,
            userId: fixture.userId,
            version: 2,
          });

          expect(documents.source).toBeUndefined();

          expect(documents.destination).toMatchObject({
            userId: fixture.userId,
            entityId: fixture.entityId,
            scope: { kind: "tag" },
            normalizedName:
              fixture.destinationIdentity.normalizedName,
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

    it("scopes identical operation identifiers independently to each user", async () => {
      const first = await createFixture();
      const second = await createFixture();

      const secondRequest = {
        ...second.request,
        operationId: first.operationId,
      };

      const [firstResult, secondResult] =
        await Promise.all([
          first.execute(),
          second.execute(secondRequest),
        ]);

      expect(firstResult).toStrictEqual({
        entityId: first.entityId,
        version: 2,
        changed: true,
      });

      expect(secondResult).toStrictEqual({
        entityId: second.entityId,
        version: 2,
        changed: true,
      });

      const firstReceipt =
        await first.receiptReference.get();

      const secondReceipt =
        await second.receipts.doc(first.operationId).get();

      expect(firstReceipt.data()).toMatchObject({
        userId: first.userId,
        result: firstResult,
      });

      expect(secondReceipt.data()).toMatchObject({
        userId: second.userId,
        result: secondResult,
      });

      expect(firstReceipt.ref.path)
        .not.toBe(secondReceipt.ref.path);

      await expect(first.execute())
        .resolves.toStrictEqual(firstResult);

      await expect(second.execute(secondRequest))
        .resolves.toStrictEqual(secondResult);

      expect(first.handler).toHaveBeenCalledTimes(1);
      expect(second.handler).toHaveBeenCalledTimes(1);

      await first.expectCounts(1, 1, 1);
      await second.expectCounts(1, 1, 1);
    }, 60000);

    it("does not resolve another user's receipt as historical replay", async () => {
      const first = await createFixture();
      const second = await createFixture();

      await first.execute();

      const firstOriginal = await first.readDocuments();
      const secondOriginal = await second.readDocuments();

      const originalReceipt =
        await first.receiptReference.get();

      await expect(
        second.execute(first.request),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(await first.readDocuments())
        .toStrictEqual(firstOriginal);

      expect(await second.readDocuments())
        .toStrictEqual(secondOriginal);

      const currentReceipt =
        await first.receiptReference.get();

      expect(currentReceipt.updateTime?.isEqual(
        originalReceipt.updateTime!,
      )).toBe(true);

      expect(
        (await second.receipts.doc(first.operationId).get()).exists,
      ).toBe(false);

      await first.expectCounts(1, 1, 1);
      await second.expectCounts(1, 1, 0);
    }, 30000);

    it("isolates a successful mutation from another user's rejected mutation", async () => {
      const first = await createFixture();
      const second = await createFixture();

      const secondOriginal = await second.readDocuments();

      const outcomes = await Promise.allSettled([
        first.execute(),
        second.execute({
          ...second.request,
          payload: {
            ...second.request.payload,
            expectedVersion: 2,
          },
        }),
      ]);

      expect(outcomes[0]).toStrictEqual({
        status: "fulfilled",
        value: {
          entityId: first.entityId,
          version: 2,
          changed: true,
        },
      });

      expect(outcomes[1]).toMatchObject({
        status: "rejected",
        reason: {
          code: "VERSION_CONFLICT",
        },
      });

      expect(await second.readDocuments())
        .toStrictEqual(secondOriginal);

      await first.expectCounts(1, 1, 1);
      await second.expectCounts(1, 1, 0);

      await expect(second.execute()).resolves.toStrictEqual({
        entityId: second.entityId,
        version: 2,
        changed: true,
      });

      await first.expectCounts(1, 1, 1);
      await second.expectCounts(1, 1, 1);
    }, 60000);


    /* =====================================================
       Cross-entity reservation namespace isolation
    ===================================================== */

    it.each([
      "Creative development",
      "CREATIVE DEVELOPMENT",
      "creative development",
      "Creative Development",
      "cReAtIvE dEvElOpMeNt",
    ])(
      "isolates tag renames from hierarchy names matching %s",
      async (name) => {
        const fixture = await createRenameFixture();

        assertSafeEnvironment();

        const domainId = randomUUID();
        const categoryId = randomUUID();
        const subcategoryId = randomUUID();

        const domainOperationId = randomUUID();
        const categoryOperationId = randomUUID();
        const subcategoryOperationId = randomUUID();

        const userReference = database
          .collection(COLLECTIONS.USERS)
          .doc(fixture.userId);

        const domains = userReference.collection(
          COLLECTIONS.GROWTH_DOMAINS,
        );

        const categories = userReference.collection(
          COLLECTIONS.GROWTH_CATEGORIES,
        );

        /* -----------------------------------------------
           Establish hierarchy through production handlers
        ----------------------------------------------- */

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
              createTimestamp: () => CREATED_AT,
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
              createTimestamp: () => CREATED_AT,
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
              createTimestamp: () => CREATED_AT,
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

        await fixture.expectCounts(1, 4, 3);

        /* -----------------------------------------------
           Capture authoritative hierarchy state
        ----------------------------------------------- */

        const hierarchyReferences = [
          domains.doc(domainId),
          categories.doc(categoryId),
          categories.doc(subcategoryId),
        ];

        const hierarchyBefore = await database.getAll(
          ...hierarchyReferences,
        );

        expect(
          hierarchyBefore.every(
            (snapshot) => snapshot.exists,
          ),
        ).toBe(true);

        const reservationsBefore =
          await fixture.reservations.get();

        const hierarchyReservations =
          reservationsBefore.docs.filter(
            (document) =>
              document.data().scope.kind !== "tag",
          );

        expect(hierarchyReservations).toHaveLength(3);

        expect(
          hierarchyReservations.map(
            (document) =>
              document.data().normalizedName,
          ),
        ).toStrictEqual([
          fixture.destinationIdentity.normalizedName,
          fixture.destinationIdentity.normalizedName,
          fixture.destinationIdentity.normalizedName,
        ]);

        expect(
          hierarchyReservations.map(
            (document) => document.id,
          ),
        ).not.toContain(fixture.destinationId);

        const receiptsBefore =
          await fixture.receipts.get();

        expect(receiptsBefore.size).toBe(3);

        expect(
          (await fixture.destinationReference.get()).exists,
        ).toBe(false);

        /* -----------------------------------------------
           Execute tag rename into the independent namespace
        ----------------------------------------------- */

        const result = await fixture.executeRename();

        expect(result).toStrictEqual({
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        });

        const documents =
          await fixture.readRenameDocuments();

        expect(documents.entity).toStrictEqual({
          ...fixture.stored.document,
          name: fixture.candidate.entity.name,
          normalizedName:
            fixture.destinationIdentity.normalizedName,
          version: 2,
          updatedAt: UPDATED_AT,
        });

        expect(documents.source).toBeUndefined();

        expect(documents.destination).toStrictEqual({
          id: fixture.destinationId,
          userId: fixture.userId,
          entityId: fixture.entityId,
          scope: { kind: "tag" },
          normalizedName:
            fixture.destinationIdentity.normalizedName,
          createdAt: UPDATED_AT,
        });

        expect(documents.receipt).toMatchObject({
          id: fixture.operationId,
          userId: fixture.userId,
          operationType: OPERATION,
          result,
        });

        await fixture.expectCounts(1, 4, 4);

        const reservationsAfter =
          await fixture.reservations.get();

        expect(
          new Set(
            reservationsAfter.docs.map(
              (document) =>
                document.data().scope.kind,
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

        expect(
          reservationsAfter.docs.every(
            (document) =>
              document.data().normalizedName ===
              fixture.destinationIdentity.normalizedName,
          ),
        ).toBe(true);

        /* -----------------------------------------------
           Verify hierarchy documents were not rewritten
        ----------------------------------------------- */

        const hierarchyAfter = await database.getAll(
          ...hierarchyReferences,
        );

        for (
          let index = 0;
          index < hierarchyBefore.length;
          index++
        ) {
          const before = hierarchyBefore[index];
          const after = hierarchyAfter[index];

          expect(after.data())
            .toStrictEqual(before.data());

          expect(before.updateTime).toBeDefined();

          expect(
            after.updateTime?.isEqual(before.updateTime!),
          ).toBe(true);
        }

        for (const original of [
          ...hierarchyReservations,
          ...receiptsBefore.docs,
        ]) {
          const current = await original.ref.get();

          expect(current.data())
            .toStrictEqual(original.data());

          expect(
            current.updateTime?.isEqual(
              original.updateTime!,
            ),
          ).toBe(true);
        }

        /* -----------------------------------------------
           Separate namespaces must preserve tag uniqueness
        ----------------------------------------------- */

        const competingEntityId = randomUUID();

        const competing = createGrowthTagCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: competingEntityId,
            timestamp: CREATED_AT,
          },
          { name: "Independent competing tag" },
        );

        const competingIdentity =
          deriveGrowthEntityReservationIdentity({
            kind: "tag",
            entity: competing.entity,
          });

        const competingSourceId =
          deriveGrowthOrganizationNameReservationId(
            competingIdentity,
          );

        const competingReference =
          fixture.tags.doc(competingEntityId);

        const competingSourceReference =
          fixture.reservations.doc(competingSourceId);

        const competingReservation = {
          id: competingSourceId,
          userId: fixture.userId,
          entityId: competingEntityId,
          scope: competingIdentity.scope,
          normalizedName:
            competingIdentity.normalizedName,
          createdAt: CREATED_AT,
        };

        const batch = database.batch();

        batch.create(
          competingReference,
          competing.document,
        );

        batch.create(
          competingSourceReference,
          competingReservation,
        );

        await batch.commit();

        const competingOperationId = randomUUID();

        await expect(
          fixture.execute({
            ...fixture.renameRequest,
            operationId: competingOperationId,
            payload: {
              entityId: competingEntityId,
              expectedVersion: 1,
              changes: { name },
            },
          }),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(
          (await competingReference.get()).data(),
        ).toStrictEqual(competing.document);

        expect(
          (await competingSourceReference.get()).data(),
        ).toStrictEqual(competingReservation);

        expect(
          (
            await fixture.receipts
              .doc(competingOperationId)
              .get()
          ).exists,
        ).toBe(false);

        expect(
          await fixture.readRenameDocuments(),
        ).toStrictEqual(documents);

        await fixture.expectCounts(2, 5, 4);

        /* -----------------------------------------------
           Verify historical replay remains independent
        ----------------------------------------------- */

        await expect(
          fixture.executeRename(),
        ).resolves.toStrictEqual(result);

        expect(
          await fixture.readRenameDocuments(),
        ).toStrictEqual(documents);

        for (const original of [
          ...hierarchyBefore,
          ...hierarchyReservations,
          ...receiptsBefore.docs,
        ]) {
          const current = await original.ref.get();

          expect(current.data())
            .toStrictEqual(original.data());

          expect(
            current.updateTime?.isEqual(
              original.updateTime!,
            ),
          ).toBe(true);
        }

        await fixture.expectCounts(2, 5, 4);
      },
      60000,
    );


    /* =====================================================
       Tag persisted target integrity
    ===================================================== */

    it.each([
      { description: "Updated description" },
      { description: "Original description" },
    ])(
      "rejects a missing target for changes %j",
      async (changes) => {
        const fixture = await createFixture();

        await fixture.entityReference.delete();

        const original = await fixture.readDocuments();

        await expect(
          fixture.execute({
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              changes,
            },
          }),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
        });

        expect(await fixture.readDocuments())
          .toStrictEqual(original);

        await fixture.expectCounts(0, 1, 0);
      },
      30000,
    );

    it.each([
      { id: "different-tag" },
      { id: "" },
      { userId: "different-user" },
      { userId: "" },
      { name: "" },
      { normalizedName: "incorrect-name" },
      { normalizedName: "" },
      { schemaVersion: 999 },
      { version: 0 },
      { version: -1 },
      { version: 1.5 },
      { createdAt: "invalid-timestamp" },
      { updatedAt: "invalid-timestamp" },
      { archivedAt: "invalid-timestamp" },
      { color: "invalid-color" },
      { order: 4 },
      { icon: "star" },
      { domainId: "different-domain" },
      { categoryId: "different-category" },
      { subcategoryId: "different-subcategory" },
      { kind: "category" },
      { unexpectedField: true },
    ])(
      "rejects a corrupted persisted tag: %j",
      async (corruption) => {
        const fixture = await createFixture();

        await fixture.entityReference.set({
          ...fixture.stored.document,
          ...corruption,
        });

        const original = await fixture.readDocuments();

        const before =
          await fixture.entityReference.get();

        await expect(
          fixture.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(await fixture.readDocuments())
          .toStrictEqual(original);

        const after =
          await fixture.entityReference.get();

        expect(after.updateTime)
          .toStrictEqual(before.updateTime);

        await fixture.expectCounts(1, 1, 0);
      },
      30000,
    );

    it.each([
      "id",
      "userId",
      "name",
      "normalizedName",
      "schemaVersion",
      "version",
      "createdAt",
      "updatedAt",
    ])(
      "rejects a persisted tag missing required field %s",
      async (field) => {
        const fixture = await createFixture();

        const corrupted: Record<string, unknown> = {
          ...fixture.stored.document,
        };

        delete corrupted[field];

        await fixture.entityReference.set(corrupted);

        const original = await fixture.readDocuments();

        await expect(
          fixture.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(await fixture.readDocuments())
          .toStrictEqual(original);

        await fixture.expectCounts(1, 1, 0);
      },
      30000,
    );

    /* =====================================================
       Tag lifecycle and version enforcement
    ===================================================== */

    it.each([
      { description: "Updated description" },
      { description: "Original description" },
      { description: null },
      { color: "#654321" },
      { color: null },
      { name: "Creative development" },
      { name: "PROFESSIONAL DEVELOPMENT" },
    ])(
      "rejects changes to an archived tag: %j",
      async (changes) => {
        const fixture = await createFixture();

        await fixture.entityReference.set({
          ...fixture.stored.document,
          archivedAt: UPDATED_AT,
          updatedAt: UPDATED_AT,
          version: 2,
        });

        const original = await fixture.readDocuments();

        await expect(
          fixture.execute({
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              expectedVersion: 2,
              changes,
            },
          }),
        ).rejects.toMatchObject({
          code: "INVALID_TRANSITION",
        });

        expect(await fixture.readDocuments())
          .toStrictEqual(original);

        await fixture.expectCounts(1, 1, 0);
      },
      30000,
    );

    it.each([2, 5, 100])(
      "rejects an incorrect expected version %s",
      async (expectedVersion) => {
        const fixture = await createFixture();

        const original = await fixture.readDocuments();

        await expect(
          fixture.execute({
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              expectedVersion,
            },
          }),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

        expect(await fixture.readDocuments())
          .toStrictEqual(original);

        await fixture.expectCounts(1, 1, 0);
      },
      30000,
    );

    it.each([
      { description: "Updated description" },
      { description: "Another description" },
      { name: "Creative development" },
      { color: "#654321" },
    ])(
      "rejects a stale mutation after a successful update: %j",
      async (changes) => {
        const fixture = await createFixture();

        await fixture.execute();

        const original = await fixture.readDocuments();

        await expect(
          fixture.execute({
            ...fixture.request,
            operationId: randomUUID(),
            payload: {
              ...fixture.request.payload,
              expectedVersion: 1,
              changes,
            },
          }),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

        expect(await fixture.readDocuments())
          .toStrictEqual(original);

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    /* =====================================================
       Tag target validation precedence
    ===================================================== */

    it("validates persisted ownership before expected version", async () => {
      const fixture = await createFixture();

      await fixture.entityReference.set({
        ...fixture.stored.document,
        userId: "different-user",
        version: 2,
      });

      const original = await fixture.readDocuments();

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(await fixture.readDocuments())
        .toStrictEqual(original);

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    it("validates persisted identity before expected version", async () => {
      const fixture = await createFixture();

      await fixture.entityReference.set({
        ...fixture.stored.document,
        id: "different-tag",
        version: 2,
      });

      const original = await fixture.readDocuments();

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(await fixture.readDocuments())
        .toStrictEqual(original);

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    it("validates expected version before archived state", async () => {
      const fixture = await createFixture();

      await fixture.entityReference.set({
        ...fixture.stored.document,
        version: 2,
        updatedAt: UPDATED_AT,
        archivedAt: UPDATED_AT,
      });

      const original = await fixture.readDocuments();

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(await fixture.readDocuments())
        .toStrictEqual(original);

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    it("rejects corrupted targets even for unchanged requests", async () => {
      const fixture = await createFixture();

      await fixture.entityReference.set({
        ...fixture.stored.document,
        normalizedName: "incorrect-name",
      });

      const original = await fixture.readDocuments();

      await expect(
        fixture.execute({
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            changes: {
              description: "Original description",
            },
          },
        }),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(await fixture.readDocuments())
        .toStrictEqual(original);

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    it("validates expected version before missing reservations", async () => {
      const fixture = await createFixture();

      await fixture.entityReference.set({
        ...fixture.stored.document,
        version: 2,
        updatedAt: UPDATED_AT,
      });

      await fixture.sourceReference.delete();

      const original = await fixture.readDocuments();

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(await fixture.readDocuments())
        .toStrictEqual(original);

      await fixture.expectCounts(1, 0, 0);
    }, 30000);

  },
);
