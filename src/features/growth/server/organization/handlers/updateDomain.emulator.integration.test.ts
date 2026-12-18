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
} from "../entityConstruction";

import {
  deriveGrowthEntityReservationIdentity,
} from "../entityReservationIdentity";

import {
  deriveGrowthOrganizationNameReservationId,
} from "../nameReservationIdentity";

import {
  handleGrowthUpdateDomain,
} from "./updateDomain";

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
  "organization.updateDomain" as const;

const USER_PREFIX = "growth-domain-update-test-";

const describeEmulator =
  ENABLED ? describe : describe.skip;

/* =========================================================
   Firestore integration harness
========================================================= */

describeEmulator(
  "Domain update Firestore integration",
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
        `growth-domain-update-${randomUUID()}`,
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

      const domains = userReference.collection(
        COLLECTIONS.GROWTH_DOMAINS,
      );

      const reservations = userReference.collection(
        COLLECTIONS.GROWTH_UNIQUE_KEYS,
      );

      const receipts = userReference.collection(
        COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
      );

      const stored = createGrowthDomainCandidate(
        {
          userId,
          generatedEntityId: entityId,
          timestamp: CREATED_AT,
        },
        {
          name: "Professional development",
          description: "Original description",
          color: "#123456",
          order: 4,
        },
      );

      const sourceIdentity =
        deriveGrowthEntityReservationIdentity({
          kind: "domain",
          entity: stored.entity,
        });

      const sourceId =
        deriveGrowthOrganizationNameReservationId(
          sourceIdentity,
        );

      const entityReference =
        domains.doc(entityId);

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
        handleGrowthUpdateDomain,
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
        domainCount: number,
        reservationCount: number,
        receiptCount: number,
      ) {
        const snapshots = await Promise.all([
          domains.get(),
          reservations.get(),
          receipts.get(),
        ]);

        expect(
          snapshots.map(
            (snapshot) => snapshot.size,
          ),
        ).toStrictEqual([
          domainCount,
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
        domains,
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

    it("commits a successful domain update", async () => {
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

    it("preserves immutable entity metadata", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const documents =
        await fixture.readDocuments();

      expect(documents.entity)
        .toMatchObject({
          id: fixture.entityId,
          userId: fixture.userId,
          createdAt: CREATED_AT,
          order: 4,
        });

      expect(documents.entity)
        .not.toHaveProperty("archivedAt");
    }, 30000);

    it.each([
      { description: "New description" },
      { color: "#654321" },
      { icon: "book-open" },
      {
        description: "Combined update",
        color: "#abcdef",
        icon: "graduation-cap",
      },
      { name: "PROFESSIONAL DEVELOPMENT" },
    ])(
      "persists editable fields %j",
      async (changes) => {
        const fixture = await createFixture();

        await expect(
          fixture.execute({
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              changes,
            },
          }),
        ).resolves.toStrictEqual({
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        });

        const documents =
          await fixture.readDocuments();

        expect(documents.entity)
          .toStrictEqual({
            ...fixture.stored.document,
            ...changes,
            version: 2,
            updatedAt: UPDATED_AT,
          });

        expect(documents.source)
          .toStrictEqual(
            fixture.sourceReservation,
          );

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    it("does not allocate a replacement entity identifier", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      expect(fixture.generateEntityId)
        .not.toHaveBeenCalled();

      expect(fixture.createTimestamp)
        .toHaveBeenCalledTimes(1);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("preserves the caller request", async () => {
      const fixture = await createFixture();

      const original =
        structuredClone(fixture.request);

      await fixture.execute();

      expect(fixture.request)
        .toStrictEqual(original);
    }, 30000);


    /* =====================================================
       Unchanged updates
    ===================================================== */

    it.each([
      { name: "Professional development" },
      { description: "Original description" },
      { color: "#123456" },
      { icon: null },
      {
        name: "Professional development",
        description: "Original description",
        color: "#123456",
        icon: null,
      },
    ])(
      "commits an unchanged update without modifying the entity: %j",
      async (changes) => {
        const fixture = await createFixture();

        const original =
          await fixture.readDocuments();

        const result = await fixture.execute({
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            changes,
          },
        });

        expect(result).toStrictEqual({
          entityId: fixture.entityId,
          version: 1,
          changed: false,
        });

        const documents =
          await fixture.readDocuments();

        expect(documents.entity)
          .toStrictEqual(original.entity);

        expect(documents.source)
          .toStrictEqual(original.source);

        expect(documents.receipt)
          .toMatchObject({
            userId: fixture.userId,
            operationType: OPERATION,
            completedAt: UPDATED_AT,
            result,
          });

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    it("does not rewrite the Firestore entity during an unchanged update", async () => {
      const fixture = await createFixture();

      const before =
        await fixture.entityReference.get();

      await fixture.execute({
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          changes: {
            description: "Original description",
          },
        },
      });

      const after =
        await fixture.entityReference.get();

      expect(before.updateTime).toBeDefined();

      expect(
        after.updateTime?.isEqual(
          before.updateTime!,
        ),
      ).toBe(true);

      expect(after.data())
        .toStrictEqual(before.data());
    }, 30000);

    it("does not rewrite the reservation during an unchanged update", async () => {
      const fixture = await createFixture();

      const before =
        await fixture.sourceReference.get();

      await fixture.execute({
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          changes: {
            color: "#123456",
          },
        },
      });

      const after =
        await fixture.sourceReference.get();

      expect(before.updateTime).toBeDefined();

      expect(
        after.updateTime?.isEqual(
          before.updateTime!,
        ),
      ).toBe(true);

      expect(after.data())
        .toStrictEqual(before.data());
    }, 30000);

    it("rejects an unchanged update with a missing reservation", async () => {
      const fixture = await createFixture();

      await fixture.sourceReference.delete();

      const original =
        await fixture.readDocuments();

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

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 0, 0);
    }, 30000);

    /* =====================================================
       Optional field removal
    ===================================================== */

    it.each([
      {
        changes: { description: null },
        removed: ["description"],
      },
      {
        changes: { color: null },
        removed: ["color"],
      },
      {
        changes: {
          description: null,
          color: null,
        },
        removed: ["description", "color"],
      },
    ])(
      "removes optional fields from the persisted document: %j",
      async ({ changes, removed }) => {
        const fixture = await createFixture();

        await expect(
          fixture.execute({
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              changes,
            },
          }),
        ).resolves.toStrictEqual({
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        });

        const expected: Record<string, unknown> = {
          ...fixture.stored.document,
          version: 2,
          updatedAt: UPDATED_AT,
        };

        for (const field of removed) {
          delete expected[field];
        }

        const documents =
          await fixture.readDocuments();

        expect(documents.entity)
          .toStrictEqual(expected);

        for (const field of removed) {
          expect(documents.entity)
            .not.toHaveProperty(field);
        }

        expect(documents.source)
          .toStrictEqual(
            fixture.sourceReservation,
          );

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    it("removes an existing icon from Firestore", async () => {
      const fixture = await createFixture();

      await fixture.entityReference.set({
        ...fixture.stored.document,
        icon: "book-open",
      });

      await expect(
        fixture.execute({
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            changes: {
              icon: null,
            },
          },
        }),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      const documents =
        await fixture.readDocuments();

      expect(documents.entity)
        .not.toHaveProperty("icon");

      expect(documents.entity)
        .toStrictEqual({
          ...fixture.stored.document,
          version: 2,
          updatedAt: UPDATED_AT,
        });

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("removes all optional fields in a single mutation", async () => {
      const fixture = await createFixture();

      await fixture.entityReference.set({
        ...fixture.stored.document,
        icon: "book-open",
      });

      await fixture.execute({
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          changes: {
            description: null,
            color: null,
            icon: null,
          },
        },
      });

      const documents =
        await fixture.readDocuments();

      const expected: Record<string, unknown> = {
        ...fixture.stored.document,
        version: 2,
        updatedAt: UPDATED_AT,
      };

      delete expected.description;
      delete expected.color;

      expect(documents.entity)
        .toStrictEqual(expected);

      expect(documents.source)
        .toStrictEqual(
          fixture.sourceReservation,
        );

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    /* =====================================================
       Optional field preservation
    ===================================================== */

    it("preserves an existing icon when omitted from changes", async () => {
      const fixture = await createFixture();

      await fixture.entityReference.set({
        ...fixture.stored.document,
        icon: "graduation-cap",
      });

      await fixture.execute();

      const documents =
        await fixture.readDocuments();

      expect(documents.entity)
        .toStrictEqual({
          ...fixture.stored.document,
          icon: "graduation-cap",
          description: "Updated description",
          version: 2,
          updatedAt: UPDATED_AT,
        });

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("preserves description and color during an icon update", async () => {
      const fixture = await createFixture();

      await fixture.execute({
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          changes: {
            icon: "music",
          },
        },
      });

      const documents =
        await fixture.readDocuments();

      expect(documents.entity)
        .toStrictEqual({
          ...fixture.stored.document,
          icon: "music",
          version: 2,
          updatedAt: UPDATED_AT,
        });

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("preserves omitted fields during a mixed removal and update", async () => {
      const fixture = await createFixture();

      await fixture.entityReference.set({
        ...fixture.stored.document,
        icon: "book",
      });

      await fixture.execute({
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          changes: {
            description: null,
            color: "#abcdef",
          },
        },
      });

      const documents =
        await fixture.readDocuments();

      expect(documents.entity)
        .not.toHaveProperty("description");

      expect(documents.entity)
        .toMatchObject({
          icon: "book",
          color: "#abcdef",
          version: 2,
          updatedAt: UPDATED_AT,
        });

      expect(documents.source)
        .toStrictEqual(
          fixture.sourceReservation,
        );

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    /* =====================================================
       Absent optional fields
    ===================================================== */

    it("treats removal of already absent fields as unchanged", async () => {
      const fixture = await createFixture();

      const stored: Record<string, unknown> = {
        ...fixture.stored.document,
      };

      delete stored.description;
      delete stored.color;

      await fixture.entityReference.set(stored);

      await expect(
        fixture.execute({
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            changes: {
              description: null,
              color: null,
              icon: null,
            },
          },
        }),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 1,
        changed: false,
      });

      const documents =
        await fixture.readDocuments();

      expect(documents.entity)
        .toStrictEqual(stored);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("adds previously absent optional fields", async () => {
      const fixture = await createFixture();

      const stored: Record<string, unknown> = {
        ...fixture.stored.document,
      };

      delete stored.description;
      delete stored.color;

      await fixture.entityReference.set(stored);

      const changes = {
        description: "New description",
        color: "#abcdef",
        icon: "book-open",
      };

      await expect(
        fixture.execute({
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            changes,
          },
        }),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      const documents =
        await fixture.readDocuments();

      expect(documents.entity)
        .toStrictEqual({
          ...stored,
          ...changes,
          version: 2,
          updatedAt: UPDATED_AT,
        });

      expect(documents.source)
        .toStrictEqual(
          fixture.sourceReservation,
        );

      await fixture.expectCounts(1, 1, 1);
    }, 30000);


    /* =====================================================
       Reservation transfer fixtures
    ===================================================== */

    const RENAMED_DOMAIN = "Personal development";

    async function createRenameFixture(
      name = RENAMED_DOMAIN,
    ) {
      const fixture = await createFixture();

      const destination =
        createGrowthDomainCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: fixture.entityId,
            timestamp: CREATED_AT,
          },
          {
            name,
            description: "Original description",
            color: "#123456",
            order: 4,
          },
        );

      const destinationIdentity =
        deriveGrowthEntityReservationIdentity({
          kind: "domain",
          entity: destination.entity,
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
        return {
          ...await fixture.readDocuments(),
          destination: (
            await destinationReference.get()
          ).data(),
        };
      }

      return {
        ...fixture,
        destination,
        destinationIdentity,
        destinationId,
        destinationReference,
        renameRequest,
        executeRename,
        readRenameDocuments,
      };
    }

    /* =====================================================
       Successful reservation transfers
    ===================================================== */

    it("commits a normalized domain rename", async () => {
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

    it("persists the canonical renamed domain", async () => {
      const fixture = await createRenameFixture();

      await fixture.executeRename();

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.entity)
        .toStrictEqual({
          ...fixture.destination.document,
          version: 2,
          updatedAt: UPDATED_AT,
        });
    }, 30000);

    it("removes the original reservation", async () => {
      const fixture = await createRenameFixture();

      await fixture.executeRename();

      expect(
        (await fixture.sourceReference.get()).exists,
      ).toBe(false);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("creates the canonical destination reservation", async () => {
      const fixture = await createRenameFixture();

      await fixture.executeRename();

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.destination)
        .toStrictEqual({
          id: fixture.destinationId,
          userId: fixture.userId,
          entityId: fixture.entityId,
          scope: fixture.destinationIdentity.scope,
          normalizedName:
            fixture.destinationIdentity.normalizedName,
          createdAt: UPDATED_AT,
        });

      expect(documents.source).toBeUndefined();
    }, 30000);

    it("preserves immutable metadata during a rename", async () => {
      const fixture = await createRenameFixture();

      await fixture.executeRename();

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.entity)
        .toMatchObject({
          id: fixture.entityId,
          userId: fixture.userId,
          createdAt: CREATED_AT,
          order: 4,
          version: 2,
          updatedAt: UPDATED_AT,
        });

      expect(documents.entity)
        .not.toHaveProperty("archivedAt");

      expect(fixture.generateEntityId)
        .not.toHaveBeenCalled();
    }, 30000);

    it("persists a receipt for the completed reservation transfer", async () => {
      const fixture = await createRenameFixture();

      const result =
        await fixture.executeRename();

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.receipt)
        .toMatchObject({
          userId: fixture.userId,
          operationType: OPERATION,
          completedAt: UPDATED_AT,
          result,
        });

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it.each([
      "Creative development",
      "Health and wellness",
      "Financial growth",
      "Learning and education",
    ])(
      "transfers reservations to %s",
      async (name) => {
        const fixture =
          await createRenameFixture(name);

        await fixture.executeRename();

        const documents =
          await fixture.readRenameDocuments();

        expect(documents.entity)
          .toMatchObject({
            name,
            normalizedName:
              fixture.destinationIdentity.normalizedName,
            version: 2,
          });

        expect(documents.source).toBeUndefined();

        expect(documents.destination)
          .toMatchObject({
            id: fixture.destinationId,
            entityId: fixture.entityId,
          });

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    it("combines a reservation transfer with optional field changes", async () => {
      const fixture = await createRenameFixture();

      await fixture.execute({
        ...fixture.renameRequest,
        payload: {
          ...fixture.renameRequest.payload,
          changes: {
            name: RENAMED_DOMAIN,
            description: null,
            color: "#abcdef",
            icon: "book-open",
          },
        },
      });

      const documents =
        await fixture.readRenameDocuments();

      const expected: Record<string, unknown> = {
        ...fixture.destination.document,
        color: "#abcdef",
        icon: "book-open",
        version: 2,
        updatedAt: UPDATED_AT,
      };

      delete expected.description;

      expect(documents.entity)
        .toStrictEqual(expected);

      expect(documents.source).toBeUndefined();

      expect(documents.destination)
        .toMatchObject({
          entityId: fixture.entityId,
        });

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    /* =====================================================
       Display-only name changes
    ===================================================== */

    it.each([
      "PROFESSIONAL DEVELOPMENT",
      "Professional Development",
      "professional development",
    ])(
      "preserves the reservation for display-only name %s",
      async (name) => {
        const fixture = await createFixture();

        const before =
          await fixture.sourceReference.get();

        await expect(
          fixture.execute({
            ...fixture.request,
            payload: {
              ...fixture.request.payload,
              changes: { name },
            },
          }),
        ).resolves.toStrictEqual({
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        });

        const after =
          await fixture.sourceReference.get();

        expect(after.data())
          .toStrictEqual(before.data());

        expect(
          after.updateTime?.isEqual(
            before.updateTime!,
          ),
        ).toBe(true);

        const documents =
          await fixture.readDocuments();

        expect(documents.entity)
          .toMatchObject({
            name,
            normalizedName:
              fixture.sourceIdentity.normalizedName,
            version: 2,
          });

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    /* =====================================================
       Occupied destination fixtures
    ===================================================== */

    async function createOccupiedRenameFixture(
      archived = false,
    ) {
      const fixture = await createRenameFixture();

      const holderId = randomUUID();

      const holder =
        createGrowthDomainCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: holderId,
            timestamp: CREATED_AT,
          },
          {
            name: RENAMED_DOMAIN,
            description: "Existing domain",
            color: "#654321",
            order: 5,
          },
        );

      const holderReference =
        fixture.domains.doc(holderId);

      const holderDocument = archived
        ? {
            ...holder.document,
            archivedAt: UPDATED_AT,
            updatedAt: UPDATED_AT,
            version: 2,
          }
        : holder.document;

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
        holderDocument,
      );

      batch.create(
        fixture.destinationReference,
        destinationReservation,
      );

      await batch.commit();

      async function readOccupiedDocuments() {
        return {
          ...await fixture.readRenameDocuments(),
          holder: (
            await holderReference.get()
          ).data(),
        };
      }

      return {
        ...fixture,
        holderId,
        holderReference,
        holderDocument,
        destinationReservation,
        readOccupiedDocuments,
      };
    }

    /* =====================================================
       Legitimate reservation conflicts
    ===================================================== */

    it.each([false, true])(
      "rejects a name held by another domain (archived: %s)",
      async (archived) => {
        const fixture =
          await createOccupiedRenameFixture(
            archived,
          );

        const original =
          await fixture.readOccupiedDocuments();

        await expect(
          fixture.executeRename(),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(
          await fixture.readOccupiedDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(2, 2, 0);
      },
      30000,
    );

    it.each([
      "PERSONAL DEVELOPMENT",
      "Personal Development",
      "personal development",
    ])(
      "rejects normalized name collision %s",
      async (name) => {
        const fixture =
          await createOccupiedRenameFixture();

        const original =
          await fixture.readOccupiedDocuments();

        await expect(
          fixture.execute({
            ...fixture.renameRequest,
            payload: {
              ...fixture.renameRequest.payload,
              changes: { name },
            },
          }),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(
          await fixture.readOccupiedDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(2, 2, 0);
      },
      30000,
    );

    it("does not partially persist accompanying changes during a conflict", async () => {
      const fixture =
        await createOccupiedRenameFixture();

      const original =
        await fixture.readOccupiedDocuments();

      await expect(
        fixture.execute({
          ...fixture.renameRequest,
          payload: {
            ...fixture.renameRequest.payload,
            changes: {
              name: RENAMED_DOMAIN,
              description: "Must not persist",
              color: "#abcdef",
              icon: "book-open",
            },
          },
        }),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(
        await fixture.readOccupiedDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(2, 2, 0);
    }, 30000);

    /* =====================================================
       Reservation integrity failures
    ===================================================== */

    it("rejects a rename when the source reservation is missing", async () => {
      const fixture = await createRenameFixture();

      await fixture.sourceReference.delete();

      const original =
        await fixture.readRenameDocuments();

      await expect(
        fixture.executeRename(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        await fixture.readRenameDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 0, 0);
    }, 30000);

    it("rejects a source reservation owned by another entity", async () => {
      const fixture = await createRenameFixture();

      await fixture.sourceReference.set({
        ...fixture.sourceReservation,
        entityId: randomUUID(),
      });

      const original =
        await fixture.readRenameDocuments();

      await expect(
        fixture.executeRename(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        await fixture.readRenameDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    it("rejects a destination reservation with a missing holder", async () => {
      const fixture =
        await createOccupiedRenameFixture();

      await fixture.holderReference.delete();

      const original =
        await fixture.readOccupiedDocuments();

      await expect(
        fixture.executeRename(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        await fixture.readOccupiedDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 2, 0);
    }, 30000);

    it("rejects a destination reservation with corrupted ownership", async () => {
      const fixture =
        await createOccupiedRenameFixture();

      await fixture.destinationReference.set({
        ...fixture.destinationReservation,
        userId: randomUUID(),
      });

      const original =
        await fixture.readOccupiedDocuments();

      await expect(
        fixture.executeRename(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        await fixture.readOccupiedDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(2, 2, 0);
    }, 30000);

    it("rejects an inconsistent destination reservation held by the target itself", async () => {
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

      const original =
        await fixture.readRenameDocuments();

      await expect(
        fixture.executeRename(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        await fixture.readRenameDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 2, 0);
    }, 30000);


    /* =====================================================
       Historical operation replay
    ===================================================== */

    it("replays a successful update without invoking the handler again", async () => {
      const fixture = await createFixture();

      const result = await fixture.execute();

      const original =
        await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);

      expect(fixture.handler)
        .not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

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
        expect(before[index].updateTime)
          .toBeDefined();

        expect(
          after[index].updateTime?.isEqual(
            before[index].updateTime!,
          ),
        ).toBe(true);

        expect(after[index].data())
          .toStrictEqual(before[index].data());
      }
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

      const result = await fixture.execute(request);

      expect(result).toStrictEqual({
        entityId: fixture.entityId,
        version: 1,
        changed: false,
      });

      const original =
        await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(request),
      ).resolves.toStrictEqual(result);

      expect(fixture.handler)
        .not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("replays a completed rename without transferring reservations again", async () => {
      const fixture = await createRenameFixture();

      const result =
        await fixture.executeRename();

      const original =
        await fixture.readRenameDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.executeRename(),
      ).resolves.toStrictEqual(result);

      expect(fixture.handler)
        .not.toHaveBeenCalled();

      expect(
        await fixture.readRenameDocuments(),
      ).toStrictEqual(original);

      expect(original.source).toBeUndefined();

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("supports repeated sequential replay", async () => {
      const fixture = await createFixture();

      const result = await fixture.execute();

      const original =
        await fixture.readDocuments();

      fixture.handler.mockClear();

      for (let index = 0; index < 5; index++) {
        await expect(
          fixture.execute(),
        ).resolves.toStrictEqual(result);
      }

      expect(fixture.handler)
        .not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    /* =====================================================
       Replay after subsequent mutations
    ===================================================== */

    it("returns the historical result after a subsequent update", async () => {
      const fixture = await createFixture();

      const historical =
        await fixture.execute();

      const secondRequest = {
        ...fixture.request,
        operationId: randomUUID(),
        payload: {
          ...fixture.request.payload,
          expectedVersion: 2,
          changes: {
            description: "Second update",
          },
        },
      };

      await expect(
        fixture.execute(secondRequest),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 3,
        changed: true,
      });

      const original =
        await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(historical);

      expect(historical.version).toBe(2);

      expect(fixture.handler)
        .not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      expect(original.entity)
        .toMatchObject({
          version: 3,
          description: "Second update",
        });

      await fixture.expectCounts(1, 1, 2);
    }, 30000);

    it("replays an update after the domain is subsequently renamed", async () => {
      const fixture = await createRenameFixture();

      const historical =
        await fixture.execute();

      await expect(
        fixture.execute({
          ...fixture.renameRequest,
          operationId: randomUUID(),
          payload: {
            ...fixture.renameRequest.payload,
            expectedVersion: 2,
          },
        }),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 3,
        changed: true,
      });

      const original =
        await fixture.readRenameDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(historical);

      expect(fixture.handler)
        .not.toHaveBeenCalled();

      expect(
        await fixture.readRenameDocuments(),
      ).toStrictEqual(original);

      expect(original.entity)
        .toMatchObject({
          name: RENAMED_DOMAIN,
          version: 3,
        });

      expect(original.source).toBeUndefined();

      await fixture.expectCounts(1, 1, 2);
    }, 30000);

    it("replays a historical update after the target is archived", async () => {
      const fixture = await createFixture();

      const historical =
        await fixture.execute();

      const current =
        await fixture.entityReference.get();

      await fixture.entityReference.set({
        ...current.data(),
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
        version: 3,
      });

      const original =
        await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(historical);

      expect(fixture.handler)
        .not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("replays a historical receipt without requiring the original target", async () => {
      const fixture = await createFixture();

      const historical =
        await fixture.execute();

      await fixture.entityReference.delete();

      const original =
        await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(historical);

      expect(fixture.handler)
        .not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(0, 1, 1);
    }, 30000);

    it("replays a historical receipt without requiring the original reservation", async () => {
      const fixture = await createFixture();

      const historical =
        await fixture.execute();

      await fixture.sourceReference.delete();

      const original =
        await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(historical);

      expect(fixture.handler)
        .not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 0, 1);
    }, 30000);

    /* =====================================================
       Operation identifier conflicts
    ===================================================== */

    it.each([
      { description: "Different description" },
      { name: "Different name" },
      { color: "#abcdef" },
      { icon: "book-open" },
      { description: null },
    ])(
      "rejects reuse of an operation identifier with different changes: %j",
      async (changes) => {
        const fixture = await createFixture();

        await fixture.execute();

        const original =
          await fixture.readDocuments();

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

        expect(fixture.handler)
          .not.toHaveBeenCalled();

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    it("rejects operation identifier reuse with a different expected version", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const original =
        await fixture.readDocuments();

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

      expect(fixture.handler)
        .not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("rejects operation identifier reuse for a different target", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const original =
        await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute({
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            entityId: randomUUID(),
          },
        }),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(fixture.handler)
        .not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    /* =====================================================
       Persisted receipt integrity
    ===================================================== */

    it.each([
      { userId: "different-user" },
      { requestFingerprint: "invalid" },
      { completedAt: "invalid-timestamp" },
      { operationType: "organization.createDomain" },
      { result: null },
      { unexpectedField: true },
    ])(
      "rejects a corrupted persisted receipt: %j",
      async (corruption) => {
        const fixture = await createFixture();

        await fixture.execute();

        const receipt =
          await fixture.receiptReference.get();

        await fixture.receiptReference.set({
          ...receipt.data(),
          ...corruption,
        });

        const original =
          await fixture.readDocuments();

        fixture.handler.mockClear();

        await expect(
          fixture.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(fixture.handler)
          .not.toHaveBeenCalled();

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(1, 1, 1);
      },
      30000,
    );

    it("rejects a receipt containing an invalid result version", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const receipt =
        await fixture.receiptReference.get();

      await fixture.receiptReference.set({
        ...receipt.data(),
        result: {
          entityId: fixture.entityId,
          version: 0,
          changed: true,
        },
      });

      const original =
        await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(fixture.handler)
        .not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("replays successfully after restoring a corrupted receipt", async () => {
      const fixture = await createFixture();

      const result =
        await fixture.execute();

      const receipt =
        await fixture.receiptReference.get();

      const validReceipt = receipt.data();

      if (!validReceipt) {
        throw new Error(
          "Expected a persisted operation receipt.",
        );
      }

      await fixture.receiptReference.set({
        ...validReceipt,
        requestFingerprint: "invalid",
      });

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      await fixture.receiptReference.set(
        validReceipt,
      );

      const original =
        await fixture.readDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual(result);

      expect(fixture.handler)
        .not.toHaveBeenCalled();

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);


    /* =====================================================
       Transaction rollback harness
    ===================================================== */

    type UpdateFixture =
      Awaited<ReturnType<typeof createFixture>>;

    async function executeWithForcedRollback(
      fixture: UpdateFixture,
      request: unknown = fixture.request,
    ) {
      assertSafeEnvironment();

      const failure = new Error(
        "Intentional domain update rollback",
      );

      const handler = vi.fn(
        async (
          context: Parameters<
            typeof handleGrowthUpdateDomain
          >[0],
        ) => {
          await handleGrowthUpdateDomain(context);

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
            createTimestamp: () => UPDATED_AT,
            generateEntityId: () => {
              throw new Error(
                "Unexpected entity identifier allocation.",
              );
            },
          },
        ),
      ).rejects.toThrow(
        "Intentional domain update rollback",
      );

      expect(handler).toHaveBeenCalled();
    }

    /* =====================================================
       Entity update rollback
    ===================================================== */

    it("rolls back a staged domain update", async () => {
      const fixture = await createFixture();

      const original =
        await fixture.readDocuments();

      await executeWithForcedRollback(fixture);

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    it("preserves the original Firestore update time after rollback", async () => {
      const fixture = await createFixture();

      const before =
        await fixture.entityReference.get();

      await executeWithForcedRollback(fixture);

      const after =
        await fixture.entityReference.get();

      expect(before.updateTime).toBeDefined();

      expect(
        after.updateTime?.isEqual(
          before.updateTime!,
        ),
      ).toBe(true);

      expect(after.data())
        .toStrictEqual(before.data());
    }, 30000);

    it("does not increment the persisted version after rollback", async () => {
      const fixture = await createFixture();

      await executeWithForcedRollback(fixture);

      const documents =
        await fixture.readDocuments();

      expect(documents.entity)
        .toMatchObject({
          version: 1,
          updatedAt: CREATED_AT,
        });

      expect(documents.receipt)
        .toBeUndefined();
    }, 30000);

    it("rolls back optional field removal", async () => {
      const fixture = await createFixture();

      const original =
        await fixture.readDocuments();

      await executeWithForcedRollback(
        fixture,
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            changes: {
              description: null,
              color: null,
            },
          },
        },
      );

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    it("rolls back an update containing multiple editable fields", async () => {
      const fixture = await createFixture();

      const original =
        await fixture.readDocuments();

      await executeWithForcedRollback(
        fixture,
        {
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            changes: {
              description: "Must not persist",
              color: "#abcdef",
              icon: "book-open",
            },
          },
        },
      );

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    /* =====================================================
       Reservation transfer rollback
    ===================================================== */

    it("rolls back a staged reservation transfer", async () => {
      const fixture = await createRenameFixture();

      const original =
        await fixture.readRenameDocuments();

      await executeWithForcedRollback(
        fixture,
        fixture.renameRequest,
      );

      expect(
        await fixture.readRenameDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    it("preserves the original reservation after rename rollback", async () => {
      const fixture = await createRenameFixture();

      const before =
        await fixture.sourceReference.get();

      await executeWithForcedRollback(
        fixture,
        fixture.renameRequest,
      );

      const after =
        await fixture.sourceReference.get();

      expect(after.exists).toBe(true);

      expect(after.data())
        .toStrictEqual(before.data());

      expect(before.updateTime).toBeDefined();

      expect(
        after.updateTime?.isEqual(
          before.updateTime!,
        ),
      ).toBe(true);
    }, 30000);

    it("does not leave an orphaned destination reservation", async () => {
      const fixture = await createRenameFixture();

      await executeWithForcedRollback(
        fixture,
        fixture.renameRequest,
      );

      expect(
        (await fixture.destinationReference.get())
          .exists,
      ).toBe(false);

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    it("preserves the original domain name after rename rollback", async () => {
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

      expect(documents.destination)
        .toBeUndefined();

      expect(documents.receipt)
        .toBeUndefined();
    }, 30000);

    it("rolls back a rename combined with optional field changes", async () => {
      const fixture = await createRenameFixture();

      const original =
        await fixture.readRenameDocuments();

      await executeWithForcedRollback(
        fixture,
        {
          ...fixture.renameRequest,
          payload: {
            ...fixture.renameRequest.payload,
            changes: {
              name: RENAMED_DOMAIN,
              description: null,
              color: "#abcdef",
              icon: "book-open",
            },
          },
        },
      );

      expect(
        await fixture.readRenameDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    /* =====================================================
       Unchanged operation rollback
    ===================================================== */

    it("does not persist a receipt when an unchanged handler aborts", async () => {
      const fixture = await createFixture();

      const original =
        await fixture.readDocuments();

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

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    /* =====================================================
       Rollback after receipt staging
    ===================================================== */

    it.each([
      "changed",
      "unchanged",
      "rename",
    ] as const)(
      "rolls back all writes after receipt staging: %s",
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

        const original =
          await fixture.readRenameDocuments();

        const runTransaction =
          database.runTransaction.bind(database);

        const failure = new Error(
          "Intentional rollback after receipt staging",
        );

        const spy = vi.spyOn(
          database,
          "runTransaction",
        );

        let callbackCompleted = false;

        spy.mockImplementation(
          async (callback, options) => {
            return runTransaction(
              async (transaction) => {
                await callback(transaction);

                callbackCompleted = true;

                throw failure;
              },
              options,
            );
          },
        );

        try {
          await expect(
            fixture.execute(request),
          ).rejects.toThrow(
            "Intentional rollback after receipt staging",
          );

          expect(callbackCompleted).toBe(true);
        } finally {
          spy.mockRestore();
        }

        expect(
          await fixture.readRenameDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(1, 1, 0);
      },
      30000,
    );

    /* =====================================================
       Recovery after transaction rollback
    ===================================================== */

    it("successfully retries an operation after rollback", async () => {
      const fixture = await createFixture();

      await executeWithForcedRollback(fixture);

      await expect(
        fixture.execute(),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 2,
        changed: true,
      });

      const documents =
        await fixture.readDocuments();

      expect(documents.entity)
        .toMatchObject({
          description: "Updated description",
          version: 2,
        });

      expect(documents.receipt)
        .toBeDefined();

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

      expect(documents.source)
        .toBeUndefined();

      expect(documents.destination)
        .toMatchObject({
          entityId: fixture.entityId,
        });

      expect(documents.receipt)
        .toBeDefined();

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("supports successful replay after recovering from rollback", async () => {
      const fixture = await createRenameFixture();

      await executeWithForcedRollback(
        fixture,
        fixture.renameRequest,
      );

      const result =
        await fixture.executeRename();

      const original =
        await fixture.readRenameDocuments();

      fixture.handler.mockClear();

      await expect(
        fixture.executeRename(),
      ).resolves.toStrictEqual(result);

      expect(fixture.handler)
        .not.toHaveBeenCalled();

      expect(
        await fixture.readRenameDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);


    /* =====================================================
       Concurrent updates and optimistic concurrency
    ===================================================== */

    it("allows only one competing update at the same expected version", async () => {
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

      const successful = results.filter(
        (result) => result.status === "fulfilled",
      );

      const rejected = results.filter(
        (result) => result.status === "rejected",
      );

      expect(successful).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      expect(successful[0]).toMatchObject({
        value: {
          entityId: fixture.entityId,
          version: 2,
          changed: true,
        },
      });

      expect(rejected[0]).toMatchObject({
        reason: {
          code: "VERSION_CONFLICT",
        },
      });

      const winnerIndex = results.findIndex(
        (result) => result.status === "fulfilled",
      );

      const entity =
        await fixture.entityReference.get();

      expect(entity.data()).toMatchObject({
        description:
          requests[winnerIndex].payload.changes.description,
        version: 2,
      });

      const winnerReceipt = await fixture.receipts
        .doc(requests[winnerIndex].operationId)
        .get();

      const loserReceipt = await fixture.receipts
        .doc(requests[1 - winnerIndex].operationId)
        .get();

      expect(winnerReceipt.exists).toBe(true);
      expect(loserReceipt.exists).toBe(false);

      await fixture.expectCounts(1, 1, 1);
    }, 60000);

    it("does not silently merge competing updates to different fields", async () => {
      const fixture = await createFixture();

      const secondRequest = {
        ...fixture.request,
        operationId: randomUUID(),
        payload: {
          ...fixture.request.payload,
          changes: {
            color: "#abcdef",
          },
        },
      };

      const results = await Promise.allSettled([
        fixture.execute(),
        fixture.execute(secondRequest),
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
      ).toEqual([
        expect.objectContaining({
          reason: expect.objectContaining({
            code: "VERSION_CONFLICT",
          }),
        }),
      ]);

      const documents =
        await fixture.readDocuments();

      const expected =
        results[0].status === "fulfilled"
          ? {
              description: "Updated description",
              color: "#123456",
            }
          : {
              description: "Original description",
              color: "#abcdef",
            };

      expect(documents.entity).toMatchObject({
        ...expected,
        version: 2,
      });

      await fixture.expectCounts(1, 1, 1);
    }, 60000);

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

      expect(results[loserIndex]).toMatchObject({
        reason: {
          code: "VERSION_CONFLICT",
        },
      });

      const retryRequest = {
        ...requests[loserIndex],
        payload: {
          ...requests[loserIndex].payload,
          expectedVersion: 2,
        },
      };

      await expect(
        fixture.execute(retryRequest),
      ).resolves.toStrictEqual({
        entityId: fixture.entityId,
        version: 3,
        changed: true,
      });

      const documents =
        await fixture.readDocuments();

      expect(documents.entity).toMatchObject({
        description:
          retryRequest.payload.changes.description,
        version: 3,
      });

      await fixture.expectCounts(1, 1, 2);
    }, 60000);

    /* =====================================================
       Concurrent idempotent requests
    ===================================================== */

    it.each([
      "changed",
      "unchanged",
      "rename",
    ] as const)(
      "commits concurrent identical requests only once: %s",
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

        const expected = {
          entityId: fixture.entityId,
          version: mode === "unchanged" ? 1 : 2,
          changed: mode !== "unchanged",
        };

        const results = await Promise.all([
          fixture.execute(request),
          fixture.execute(request),
        ]);

        expect(results).toStrictEqual([
          expected,
          expected,
        ]);

        const documents =
          await fixture.readRenameDocuments();

        expect(documents.entity).toMatchObject({
          version: expected.version,
        });

        expect(documents.receipt).toMatchObject({
          result: expected,
        });

        if (mode === "rename") {
          expect(documents.source).toBeUndefined();

          expect(documents.destination)
            .toMatchObject({
              entityId: fixture.entityId,
            });
        } else {
          expect(documents.source)
            .toStrictEqual(
              fixture.sourceReservation,
            );

          expect(documents.destination)
            .toBeUndefined();
        }

        await fixture.expectCounts(1, 1, 1);
      },
      60000,
    );

    it("handles three concurrent deliveries of the same request", async () => {
      const fixture = await createFixture();

      const results = await Promise.all([
        fixture.execute(),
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
        expected,
      ]);

      await fixture.expectCounts(1, 1, 1);

      const documents =
        await fixture.readDocuments();

      expect(documents.entity).toMatchObject({
        version: 2,
        description: "Updated description",
      });
    }, 60000);

    /* =====================================================
       Concurrent operation identifier conflicts
    ===================================================== */

    it("rejects competing requests sharing an operation identifier", async () => {
      const fixture = await createFixture();

      const secondRequest = {
        ...fixture.request,
        payload: {
          ...fixture.request.payload,
          changes: {
            description: "Conflicting request",
          },
        },
      };

      const results = await Promise.allSettled([
        fixture.execute(),
        fixture.execute(secondRequest),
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
      ).toEqual([
        expect.objectContaining({
          reason: expect.objectContaining({
            code: "OPERATION_ID_CONFLICT",
          }),
        }),
      ]);

      const documents =
        await fixture.readDocuments();

      expect(documents.entity).toMatchObject({
        description:
          results[0].status === "fulfilled"
            ? "Updated description"
            : "Conflicting request",
        version: 2,
      });

      await fixture.expectCounts(1, 1, 1);
    }, 60000);

    /* =====================================================
       Concurrent renames of the same entity
    ===================================================== */

    it("allows only one competing rename of the same domain", async () => {
      const fixture = await createRenameFixture();

      const alternateName = "Creative development";

      const alternate =
        createGrowthDomainCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: fixture.entityId,
            timestamp: CREATED_AT,
          },
          {
            name: alternateName,
            order: 4,
          },
        );

      const alternateIdentity =
        deriveGrowthEntityReservationIdentity({
          kind: "domain",
          entity: alternate.entity,
        });

      const alternateId =
        deriveGrowthOrganizationNameReservationId(
          alternateIdentity,
        );

      const alternateReference =
        fixture.reservations.doc(alternateId);

      const secondRequest = {
        ...fixture.renameRequest,
        operationId: randomUUID(),
        payload: {
          ...fixture.renameRequest.payload,
          changes: {
            name: alternateName,
          },
        },
      };

      const results = await Promise.allSettled([
        fixture.executeRename(),
        fixture.execute(secondRequest),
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
      ).toEqual([
        expect.objectContaining({
          reason: expect.objectContaining({
            code: "VERSION_CONFLICT",
          }),
        }),
      ]);

      const firstWon =
        results[0].status === "fulfilled";

      const documents =
        await fixture.readRenameDocuments();

      expect(documents.entity).toMatchObject({
        name: firstWon
          ? RENAMED_DOMAIN
          : alternateName,
        version: 2,
      });

      expect(documents.source).toBeUndefined();

      expect(
        (await fixture.destinationReference.get())
          .exists,
      ).toBe(firstWon);

      expect(
        (await alternateReference.get()).exists,
      ).toBe(!firstWon);

      await fixture.expectCounts(1, 1, 1);
    }, 60000);

    /* =====================================================
       Independent domains competing for one name
    ===================================================== */

    it("allows only one domain to acquire a contested reservation", async () => {
      const fixture = await createRenameFixture();

      const secondEntityId = randomUUID();

      const second =
        createGrowthDomainCandidate(
          {
            userId: fixture.userId,
            generatedEntityId: secondEntityId,
            timestamp: CREATED_AT,
          },
          {
            name: "Creative development",
            order: 5,
          },
        );

      const secondIdentity =
        deriveGrowthEntityReservationIdentity({
          kind: "domain",
          entity: second.entity,
        });

      const secondSourceId =
        deriveGrowthOrganizationNameReservationId(
          secondIdentity,
        );

      const secondEntityReference =
        fixture.domains.doc(secondEntityId);

      const secondSourceReference =
        fixture.reservations.doc(secondSourceId);

      const secondReservation = {
        id: secondSourceId,
        userId: fixture.userId,
        entityId: secondEntityId,
        scope: secondIdentity.scope,
        normalizedName:
          secondIdentity.normalizedName,
        createdAt: CREATED_AT,
      };

      const batch = database.batch();

      batch.create(
        secondEntityReference,
        second.document,
      );

      batch.create(
        secondSourceReference,
        secondReservation,
      );

      await batch.commit();

      const secondRequest = {
        ...fixture.renameRequest,
        operationId: randomUUID(),
        payload: {
          ...fixture.renameRequest.payload,
          entityId: secondEntityId,
        },
      };

      const results = await Promise.allSettled([
        fixture.executeRename(),
        fixture.execute(secondRequest),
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
      ).toEqual([
        expect.objectContaining({
          reason: expect.objectContaining({
            code: "VALIDATION_FAILED",
          }),
        }),
      ]);

      const firstWon =
        results[0].status === "fulfilled";

      const winnerId = firstWon
        ? fixture.entityId
        : secondEntityId;

      const destination =
        await fixture.destinationReference.get();

      expect(destination.data()).toMatchObject({
        entityId: winnerId,
        normalizedName:
          fixture.destinationIdentity.normalizedName,
      });

      const firstEntity =
        await fixture.entityReference.get();

      const secondEntity =
        await secondEntityReference.get();

      if (firstWon) {
        expect(firstEntity.data()).toMatchObject({
          name: RENAMED_DOMAIN,
          version: 2,
        });

        expect(secondEntity.data())
          .toStrictEqual(second.document);

        expect(
          (await fixture.sourceReference.get())
            .exists,
        ).toBe(false);

        expect(
          (await secondSourceReference.get()).data(),
        ).toStrictEqual(secondReservation);
      } else {
        expect(secondEntity.data()).toMatchObject({
          name: RENAMED_DOMAIN,
          version: 2,
        });

        expect(firstEntity.data())
          .toStrictEqual(fixture.stored.document);

        expect(
          (await secondSourceReference.get()).exists,
        ).toBe(false);

        expect(
          (await fixture.sourceReference.get()).data(),
        ).toStrictEqual(
          fixture.sourceReservation,
        );
      }

      await fixture.expectCounts(2, 2, 1);
    }, 60000);


    /* =====================================================
       Cross-user isolation
    ===================================================== */

    it("cannot update a domain belonging to another user", async () => {
      const first = await createFixture();
      const second = await createFixture();

      const firstOriginal =
        await first.readDocuments();

      const secondOriginal =
        await second.readDocuments();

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
      ).toStrictEqual(firstOriginal);

      expect(
        await second.readDocuments(),
      ).toStrictEqual(secondOriginal);

      await first.expectCounts(1, 1, 0);
      await second.expectCounts(1, 1, 0);
    }, 30000);

    it("updates one user without modifying another user's documents", async () => {
      const first = await createFixture();
      const second = await createFixture();

      const secondOriginal =
        await second.readDocuments();

      await first.execute();

      expect(
        await second.readDocuments(),
      ).toStrictEqual(secondOriginal);

      await first.expectCounts(1, 1, 1);
      await second.expectCounts(1, 1, 0);
    }, 30000);

    it("allows identical domain names across independent users", async () => {
      const first = await createRenameFixture();
      const second = await createRenameFixture();

      const results = await Promise.all([
        first.executeRename(),
        second.executeRename(),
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

      const firstDocuments =
        await first.readRenameDocuments();

      const secondDocuments =
        await second.readRenameDocuments();

      expect(firstDocuments.destination)
        .toMatchObject({
          userId: first.userId,
          entityId: first.entityId,
        });

      expect(secondDocuments.destination)
        .toMatchObject({
          userId: second.userId,
          entityId: second.entityId,
        });

      await first.expectCounts(1, 1, 1);
      await second.expectCounts(1, 1, 1);
    }, 60000);

    it("scopes operation identifiers independently to each user", async () => {
      const first = await createFixture();
      const second = await createFixture();

      const secondRequest = {
        ...second.request,
        operationId: first.operationId,
      };

      await first.execute();

      await expect(
        second.execute(secondRequest),
      ).resolves.toStrictEqual({
        entityId: second.entityId,
        version: 2,
        changed: true,
      });

      const firstReceipt =
        await first.receiptReference.get();

      const secondReceipt =
        await second.receipts
          .doc(first.operationId)
          .get();

      expect(firstReceipt.data())
        .toMatchObject({
          userId: first.userId,
          result: {
            entityId: first.entityId,
          },
        });

      expect(secondReceipt.data())
        .toMatchObject({
          userId: second.userId,
          result: {
            entityId: second.entityId,
          },
        });

      await first.expectCounts(1, 1, 1);
      await second.expectCounts(1, 1, 1);
    }, 30000);

    it("does not resolve another user's receipt as a historical replay", async () => {
      const first = await createFixture();
      const second = await createFixture();

      await first.execute();

      const firstOriginal =
        await first.readDocuments();

      const secondOriginal =
        await second.readDocuments();

      await expect(
        second.execute(first.request),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(
        await first.readDocuments(),
      ).toStrictEqual(firstOriginal);

      expect(
        await second.readDocuments(),
      ).toStrictEqual(secondOriginal);

      await first.expectCounts(1, 1, 1);
      await second.expectCounts(1, 1, 0);
    }, 30000);

    it("isolates a successful mutation from another user's rejected mutation", async () => {
      const first = await createFixture();
      const second = await createFixture();

      const secondOriginal =
        await second.readDocuments();

      const results = await Promise.allSettled([
        first.execute(),
        second.execute({
          ...second.request,
          payload: {
            ...second.request.payload,
            expectedVersion: 2,
          },
        }),
      ]);

      expect(results[0]).toMatchObject({
        status: "fulfilled",
        value: {
          entityId: first.entityId,
          version: 2,
          changed: true,
        },
      });

      expect(results[1]).toMatchObject({
        status: "rejected",
        reason: {
          code: "VERSION_CONFLICT",
        },
      });

      expect(
        await second.readDocuments(),
      ).toStrictEqual(secondOriginal);

      await first.expectCounts(1, 1, 1);
      await second.expectCounts(1, 1, 0);
    }, 60000);

    /* =====================================================
       Persisted target integrity
    ===================================================== */

    it("rejects an update when the target document is missing", async () => {
      const fixture = await createFixture();

      await fixture.entityReference.delete();

      const original =
        await fixture.readDocuments();

      await expect(
        fixture.execute(),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(0, 1, 0);
    }, 30000);

    it.each([
      { id: "different-domain" },
      { userId: "different-user" },
      { name: "" },
      { normalizedName: "incorrect-name" },
      { version: 0 },
      { createdAt: "invalid-timestamp" },
      { updatedAt: "invalid-timestamp" },
      { order: -1 },
      { color: "invalid-color" },
      { icon: "INVALID ICON" },
      { unexpectedField: true },
    ])(
      "rejects a corrupted persisted domain: %j",
      async (corruption) => {
        const fixture = await createFixture();

        await fixture.entityReference.set({
          ...fixture.stored.document,
          ...corruption,
        });

        const original =
          await fixture.readDocuments();

        await expect(
          fixture.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(1, 1, 0);
      },
      30000,
    );

    it.each([
      "id",
      "userId",
      "name",
      "normalizedName",
      "version",
      "createdAt",
      "updatedAt",
      "order",
    ])(
      "rejects a domain missing required field %s",
      async (field) => {
        const fixture = await createFixture();

        const corrupted: Record<string, unknown> = {
          ...fixture.stored.document,
        };

        delete corrupted[field];

        await fixture.entityReference.set(
          corrupted,
        );

        const original =
          await fixture.readDocuments();

        await expect(
          fixture.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(1, 1, 0);
      },
      30000,
    );

    /* =====================================================
       Lifecycle and version enforcement
    ===================================================== */

    it("rejects an update to an archived domain", async () => {
      const fixture = await createFixture();

      await fixture.entityReference.set({
        ...fixture.stored.document,
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
        version: 2,
      });

      const original =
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
        code: "INVALID_TRANSITION",
      });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    it("rejects an unchanged update to an archived domain", async () => {
      const fixture = await createFixture();

      await fixture.entityReference.set({
        ...fixture.stored.document,
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
        version: 2,
      });

      const original =
        await fixture.readDocuments();

      await expect(
        fixture.execute({
          ...fixture.request,
          payload: {
            ...fixture.request.payload,
            expectedVersion: 2,
            changes: {
              description: "Original description",
            },
          },
        }),
      ).rejects.toMatchObject({
        code: "INVALID_TRANSITION",
      });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 0);
    }, 30000);

    it.each([2, 5, 100])(
      "rejects an incorrect expected version %s",
      async (expectedVersion) => {
        const fixture = await createFixture();

        const original =
          await fixture.readDocuments();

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

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(1, 1, 0);
      },
      30000,
    );

    it("rejects a stale unchanged mutation", async () => {
      const fixture = await createFixture();

      await fixture.execute();

      const original =
        await fixture.readDocuments();

      await expect(
        fixture.execute({
          ...fixture.request,
          operationId: randomUUID(),
        }),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(
        await fixture.readDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    it("rejects a stale rename without transferring reservations", async () => {
      const fixture = await createRenameFixture();

      await fixture.execute();

      const original =
        await fixture.readRenameDocuments();

      await expect(
        fixture.execute({
          ...fixture.renameRequest,
          operationId: randomUUID(),
        }),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(
        await fixture.readRenameDocuments(),
      ).toStrictEqual(original);

      await fixture.expectCounts(1, 1, 1);
    }, 30000);

    /* =====================================================
       Request validation
    ===================================================== */

    it.each([
      {},
      { name: "" },
      { color: "invalid-color" },
      { icon: "INVALID ICON" },
      { name: null },
      { order: 10 },
      { version: 10 },
      { userId: "different-user" },
      { archivedAt: UPDATED_AT },
      { normalizedName: "forged-name" },
    ])(
      "rejects invalid editable fields: %j",
      async (changes) => {
        const fixture = await createFixture();

        const original =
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
          code: "VALIDATION_FAILED",
        });

        expect(fixture.handler)
          .not.toHaveBeenCalled();

        expect(
          await fixture.readDocuments(),
        ).toStrictEqual(original);

        await fixture.expectCounts(1, 1, 0);
      },
      30000,
    );


  },
);
