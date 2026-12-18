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
  executeGrowthPersonalMutation,
} from "./executeMutation";

import type {
  GrowthPersonalOperation,
} from "@/lib/validation/growth/personalMutations";

import {
  growthInterestSchema,
  growthDevelopmentAreaSchema,
} from "@/lib/validation/growth/personal";

const ENABLED =
  process.env.GROWTH_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la";
const EMULATOR_HOST = testFirestoreHost;
const PREFIX = "growth-personal-test-";

const TIMESTAMP = "2026-12-17T12:00:00.000Z";

const TEST_COLLECTIONS = [
  COLLECTIONS.GROWTH_INTERESTS,
  COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
  COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
  COLLECTIONS.GROWTH_DOMAINS,
  COLLECTIONS.GROWTH_CATEGORIES,
  COLLECTIONS.GROWTH_TAGS,
] as const;

const ENTITY_CASES = [
  {
    label: "interest",
    collection: COLLECTIONS.GROWTH_INTERESTS,
    create: "personal.createInterest",
    update: "personal.updateInterest",
    archive: "personal.archiveInterest",
    restore: "personal.restoreInterest",
    schema: growthInterestSchema,
  },
  {
    label: "development area",
    collection: COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    create: "personal.createDevelopmentArea",
    update: "personal.updateDevelopmentArea",
    archive: "personal.archiveDevelopmentArea",
    restore: "personal.restoreDevelopmentArea",
    schema: growthDevelopmentAreaSchema,
  },
] as const;

const describeEmulator =
  ENABLED ? describe : describe.skip;

describeEmulator(
  "Personal Growth Firestore integration",
  { timeout: 30000 },
  () => {
    let app: App | undefined;
    let database: Firestore;
    let originalHost: string | undefined;
    let configured = false;

    const users = new Set<string>();

    beforeAll(() => {
      originalHost =
        process.env.FIRESTORE_EMULATOR_HOST;

      if (
        originalHost !== undefined &&
        originalHost !== EMULATOR_HOST
      ) {
        throw new Error("Unsafe emulator host.");
      }

      process.env.FIRESTORE_EMULATOR_HOST =
        EMULATOR_HOST;

      configured = true;

      app = initializeApp(
        { projectId: PROJECT_ID },
        `growth-personal-integration-${randomUUID()}`,
      );

      database = getFirestore(app);

      if (app.options.projectId !== PROJECT_ID) {
        throw new Error("Unsafe emulator project.");
      }
    });

    afterEach(async () => {
      if (!database || !configured) {
        return;
      }

      if (
        app?.options.projectId !== PROJECT_ID ||
        process.env.FIRESTORE_EMULATOR_HOST !==
          EMULATOR_HOST
      ) {
        throw new Error("Unsafe cleanup environment.");
      }

      for (const owner of users) {
        if (!owner.startsWith(PREFIX)) {
          throw new Error("Unsafe test user.");
        }

        for (const name of TEST_COLLECTIONS) {
          const snapshot =
            await collection(owner, name).get();

          for (
            let offset = 0;
            offset < snapshot.docs.length;
            offset += 400
          ) {
            const batch = database.batch();

            for (const document of snapshot.docs.slice(
              offset,
              offset + 400,
            )) {
              batch.delete(document.ref);
            }

            await batch.commit();
          }

          const remaining =
            await collection(owner, name).get();

          if (!remaining.empty) {
            throw new Error(
              "Personal integration cleanup incomplete.",
            );
          }
        }

        users.delete(owner);
      }
    }, 30000);

    afterAll(async () => {
      try {
        if (app) {
          await deleteApp(app);
        }
      } finally {
        if (configured) {
          if (originalHost === undefined) {
            delete process.env.FIRESTORE_EMULATOR_HOST;
          } else {
            process.env.FIRESTORE_EMULATOR_HOST =
              originalHost;
          }
        }
      }
    });

    /* =====================================================
       Test helpers
    ===================================================== */

    function user(): string {
      const owner = `${PREFIX}${randomUUID()}`;
      users.add(owner);
      return owner;
    }

    function collection(
      owner: string,
      name: string,
    ) {
      return database
        .collection(COLLECTIONS.USERS)
        .doc(owner)
        .collection(name);
    }

    async function count(
      owner: string,
      name: string,
    ): Promise<number> {
      return (await collection(owner, name).get()).size;
    }

    async function stored(
      owner: string,
      name: string,
      entityId: string,
    ) {
      const snapshot = await collection(owner, name)
        .doc(entityId)
        .get();

      return snapshot.data();
    }

    function mutate(
      owner: string,
      operationType: GrowthPersonalOperation,
      payload: unknown,
      operationId = randomUUID(),
      timestamp = TIMESTAMP,
    ) {
      return executeGrowthPersonalMutation(
        {
          userId: owner,
          request: {
            operationId,
            operationType,
            payload,
          },
        },
        {
          database,
          createTimestamp: () => timestamp,
        },
      );
    }

    /* =====================================================
       Basic persistence
    ===================================================== */

    describe.each(ENTITY_CASES)("$label persistence", (entity) => {
      it("creates a canonical persisted entity", async () => {
        const owner = user();

        const result = await mutate(
          owner,
          entity.create,
          { title: "Learn Guitar" },
        );

        expect(result).toStrictEqual({
          entityId: expect.any(String),
          version: 1,
          changed: true,
        });

        const document = await stored(
          owner,
          entity.collection,
          result.entityId,
        );

        expect(entity.schema.safeParse(document).success)
          .toBe(true);

        expect(document).toMatchObject({
          id: result.entityId,
          userId: owner,
          schemaVersion: 1,
          version: 1,
          title: "Learn Guitar",
          normalizedTitle: "learn guitar",
          favorite: false,
          tagIds: [],
          createdAt: TIMESTAMP,
          updatedAt: TIMESTAMP,
        });

        expect(document).not.toHaveProperty("archivedAt");

        expect(await count(owner, entity.collection))
          .toBe(1);

        expect(await count(
          owner,
          COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
        )).toBe(1);
      });

      it("persists optional personal fields", async () => {
        const owner = user();

        const payload = {
          title: "Personal development",
          description: "A meaningful pursuit",
          motivation: "Build confidence",
          notes: "Start gradually",
          favorite: true,
        };

        const result = await mutate(
          owner,
          entity.create,
          payload,
        );

        expect(await stored(
          owner,
          entity.collection,
          result.entityId,
        )).toMatchObject(payload);
      });

      it("updates the entity and advances its version", async () => {
        const owner = user();

        const created = await mutate(
          owner,
          entity.create,
          { title: "Original title" },
        );

        const updatedAt =
          "2026-12-17T13:00:00.000Z";

        const updated = await mutate(
          owner,
          entity.update,
          {
            entityId: created.entityId,
            expectedVersion: 1,
            changes: {
              title: "Updated title",
              favorite: true,
            },
          },
          randomUUID(),
          updatedAt,
        );

        expect(updated).toStrictEqual({
          entityId: created.entityId,
          version: 2,
          changed: true,
        });

        const document = await stored(
          owner,
          entity.collection,
          created.entityId,
        );

        expect(entity.schema.safeParse(document).success)
          .toBe(true);

        expect(document).toMatchObject({
          id: created.entityId,
          userId: owner,
          title: "Updated title",
          normalizedTitle: "updated title",
          favorite: true,
          version: 2,
          createdAt: TIMESTAMP,
          updatedAt,
        });

        expect(await count(owner, entity.collection))
          .toBe(1);

        expect(await count(
          owner,
          COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
        )).toBe(2);
      });

      it("preserves metadata during a no-op update", async () => {
        const owner = user();

        const created = await mutate(
          owner,
          entity.create,
          { title: "Unchanged title" },
        );

        const before = await stored(
          owner,
          entity.collection,
          created.entityId,
        );

        const result = await mutate(
          owner,
          entity.update,
          {
            entityId: created.entityId,
            expectedVersion: 1,
            changes: {
              title: "Unchanged title",
              favorite: false,
            },
          },
          randomUUID(),
          "2026-12-17T13:00:00.000Z",
        );

        expect(result).toStrictEqual({
          entityId: created.entityId,
          version: 1,
          changed: false,
        });

        expect(await stored(
          owner,
          entity.collection,
          created.entityId,
        )).toStrictEqual(before);

        expect(await count(
          owner,
          COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
        )).toBe(2);
      });

      it("removes nullable optional fields", async () => {
        const owner = user();

        const created = await mutate(
          owner,
          entity.create,
          {
            title: "Personal entity",
            description: "Description",
            motivation: "Motivation",
            notes: "Notes",
          },
        );

        await mutate(
          owner,
          entity.update,
          {
            entityId: created.entityId,
            expectedVersion: 1,
            changes: {
              description: null,
              motivation: null,
              notes: null,
            },
          },
        );

        const document = await stored(
          owner,
          entity.collection,
          created.entityId,
        );

        expect(document).not.toHaveProperty("description");
        expect(document).not.toHaveProperty("motivation");
        expect(document).not.toHaveProperty("notes");

        expect(entity.schema.safeParse(document).success)
          .toBe(true);
      });
    });

    /* =====================================================
       Development area specific persistence
    ===================================================== */

    it("persists, updates and removes a desired outcome", async () => {
      const owner = user();

      const created = await mutate(
        owner,
        "personal.createDevelopmentArea",
        {
          title: "Communication",
          desiredOutcome: "Communicate confidently",
        },
      );

      expect(await stored(
        owner,
        COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
        created.entityId,
      )).toMatchObject({
        desiredOutcome: "Communicate confidently",
        version: 1,
      });

      await mutate(
        owner,
        "personal.updateDevelopmentArea",
        {
          entityId: created.entityId,
          expectedVersion: 1,
          changes: {
            desiredOutcome: "Communicate clearly",
          },
        },
      );

      expect(await stored(
        owner,
        COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
        created.entityId,
      )).toMatchObject({
        desiredOutcome: "Communicate clearly",
        version: 2,
      });

      await mutate(
        owner,
        "personal.updateDevelopmentArea",
        {
          entityId: created.entityId,
          expectedVersion: 2,
          changes: {
            desiredOutcome: null,
          },
        },
      );

      const document = await stored(
        owner,
        COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
        created.entityId,
      );

      expect(document).not.toHaveProperty("desiredOutcome");
      expect(document).toMatchObject({ version: 3 });

      expect(growthDevelopmentAreaSchema.safeParse(document).success)
        .toBe(true);
    });

    /* =====================================================
       Archive and restore lifecycle
    ===================================================== */

    describe.each(ENTITY_CASES)("$label lifecycle", (entity) => {
      const archivedAt = "2026-12-17T13:00:00.000Z";
      const restoredAt = "2026-12-17T14:00:00.000Z";

      it("archives an active entity", async () => {
        const owner = user();

        const created = await mutate(
          owner,
          entity.create,
          {
            title: "Personal pursuit",
            description: "Preserved description",
            motivation: "Preserved motivation",
            notes: "Preserved notes",
            favorite: true,
          },
        );

        const before = await stored(
          owner,
          entity.collection,
          created.entityId,
        );

        const result = await mutate(
          owner,
          entity.archive,
          {
            entityId: created.entityId,
            expectedVersion: 1,
          },
          randomUUID(),
          archivedAt,
        );

        expect(result).toStrictEqual({
          entityId: created.entityId,
          version: 2,
          changed: true,
        });

        const document = await stored(
          owner,
          entity.collection,
          created.entityId,
        );

        expect(document).toStrictEqual({
          ...before,
          version: 2,
          updatedAt: archivedAt,
          archivedAt,
        });

        expect(entity.schema.safeParse(document).success)
          .toBe(true);

        expect(await count(owner, entity.collection))
          .toBe(1);

        expect(await count(
          owner,
          COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
        )).toBe(2);
      });

      it("restores an archived entity", async () => {
        const owner = user();

        const created = await mutate(
          owner,
          entity.create,
          {
            title: "Personal pursuit",
            description: "Original description",
            favorite: true,
          },
        );

        const before = await stored(
          owner,
          entity.collection,
          created.entityId,
        );

        await mutate(
          owner,
          entity.archive,
          {
            entityId: created.entityId,
            expectedVersion: 1,
          },
          randomUUID(),
          archivedAt,
        );

        const result = await mutate(
          owner,
          entity.restore,
          {
            entityId: created.entityId,
            expectedVersion: 2,
          },
          randomUUID(),
          restoredAt,
        );

        expect(result).toStrictEqual({
          entityId: created.entityId,
          version: 3,
          changed: true,
        });

        const document = await stored(
          owner,
          entity.collection,
          created.entityId,
        );

        expect(document).toStrictEqual({
          ...before,
          version: 3,
          updatedAt: restoredAt,
        });

        expect(document).not.toHaveProperty("archivedAt");

        expect(entity.schema.safeParse(document).success)
          .toBe(true);

        expect(await count(
          owner,
          COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
        )).toBe(3);
      });

      it("rejects archiving an already archived entity", async () => {
        const owner = user();

        const created = await mutate(
          owner,
          entity.create,
          { title: "Personal pursuit" },
        );

        await mutate(
          owner,
          entity.archive,
          {
            entityId: created.entityId,
            expectedVersion: 1,
          },
          randomUUID(),
          archivedAt,
        );

        const before = await stored(
          owner,
          entity.collection,
          created.entityId,
        );

        const operationId = randomUUID();

        await expect(mutate(
          owner,
          entity.archive,
          {
            entityId: created.entityId,
            expectedVersion: 2,
          },
          operationId,
          restoredAt,
        )).rejects.toMatchObject({
          code: "INVALID_TRANSITION",
        });

        expect(await stored(
          owner,
          entity.collection,
          created.entityId,
        )).toStrictEqual(before);

        expect(await stored(
          owner,
          COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
          operationId,
        )).toBeUndefined();

        expect(await count(
          owner,
          COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
        )).toBe(2);
      });

      it("rejects restoring an active entity", async () => {
        const owner = user();

        const created = await mutate(
          owner,
          entity.create,
          { title: "Personal pursuit" },
        );

        const before = await stored(
          owner,
          entity.collection,
          created.entityId,
        );

        const operationId = randomUUID();

        await expect(mutate(
          owner,
          entity.restore,
          {
            entityId: created.entityId,
            expectedVersion: 1,
          },
          operationId,
          restoredAt,
        )).rejects.toMatchObject({
          code: "INVALID_TRANSITION",
        });

        expect(await stored(
          owner,
          entity.collection,
          created.entityId,
        )).toStrictEqual(before);

        expect(await stored(
          owner,
          COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
          operationId,
        )).toBeUndefined();

        expect(await count(
          owner,
          COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
        )).toBe(1);
      });

      it("rejects updates while archived", async () => {
        const owner = user();

        const created = await mutate(
          owner,
          entity.create,
          { title: "Original title" },
        );

        await mutate(
          owner,
          entity.archive,
          {
            entityId: created.entityId,
            expectedVersion: 1,
          },
          randomUUID(),
          archivedAt,
        );

        const before = await stored(
          owner,
          entity.collection,
          created.entityId,
        );

        const operationId = randomUUID();

        await expect(mutate(
          owner,
          entity.update,
          {
            entityId: created.entityId,
            expectedVersion: 2,
            changes: {
              title: "Unauthorized update",
            },
          },
          operationId,
          restoredAt,
        )).rejects.toMatchObject({
          code: "INVALID_TRANSITION",
        });

        expect(await stored(
          owner,
          entity.collection,
          created.entityId,
        )).toStrictEqual(before);

        expect(await stored(
          owner,
          COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
          operationId,
        )).toBeUndefined();
      });

      it("allows updates after restoration", async () => {
        const owner = user();

        const created = await mutate(
          owner,
          entity.create,
          { title: "Original title" },
        );

        await mutate(
          owner,
          entity.archive,
          {
            entityId: created.entityId,
            expectedVersion: 1,
          },
          randomUUID(),
          archivedAt,
        );

        await mutate(
          owner,
          entity.restore,
          {
            entityId: created.entityId,
            expectedVersion: 2,
          },
          randomUUID(),
          restoredAt,
        );

        const updatedAt =
          "2026-12-17T15:00:00.000Z";

        const result = await mutate(
          owner,
          entity.update,
          {
            entityId: created.entityId,
            expectedVersion: 3,
            changes: {
              title: "Restored and updated",
            },
          },
          randomUUID(),
          updatedAt,
        );

        expect(result).toStrictEqual({
          entityId: created.entityId,
          version: 4,
          changed: true,
        });

        const document = await stored(
          owner,
          entity.collection,
          created.entityId,
        );

        expect(document).toMatchObject({
          id: created.entityId,
          userId: owner,
          version: 4,
          title: "Restored and updated",
          normalizedTitle: "restored and updated",
          createdAt: TIMESTAMP,
          updatedAt,
        });

        expect(document).not.toHaveProperty("archivedAt");

        expect(await count(
          owner,
          COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
        )).toBe(4);
      });

      it.each([2, 3])(
        "supports %i complete archive and restore cycles",
        async (cycles) => {
          const owner = user();

          const created = await mutate(
            owner,
            entity.create,
            {
              title: "Persistent pursuit",
              notes: "Preserve throughout lifecycle",
              favorite: true,
            },
          );

          const original = await stored(
            owner,
            entity.collection,
            created.entityId,
          );

          let version = 1;

          for (let cycle = 0; cycle < cycles; cycle += 1) {
            const archiveTimestamp = new Date(
              Date.parse(TIMESTAMP) +
              (cycle * 2 + 1) * 60000,
            ).toISOString();

            const restoreTimestamp = new Date(
              Date.parse(TIMESTAMP) +
              (cycle * 2 + 2) * 60000,
            ).toISOString();

            const archived = await mutate(
              owner,
              entity.archive,
              {
                entityId: created.entityId,
                expectedVersion: version,
              },
              randomUUID(),
              archiveTimestamp,
            );

            version += 1;

            expect(archived).toStrictEqual({
              entityId: created.entityId,
              version,
              changed: true,
            });

            expect(await stored(
              owner,
              entity.collection,
              created.entityId,
            )).toStrictEqual({
              ...original,
              version,
              archivedAt: archiveTimestamp,
              updatedAt: archiveTimestamp,
            });

            const restored = await mutate(
              owner,
              entity.restore,
              {
                entityId: created.entityId,
                expectedVersion: version,
              },
              randomUUID(),
              restoreTimestamp,
            );

            version += 1;

            expect(restored).toStrictEqual({
              entityId: created.entityId,
              version,
              changed: true,
            });

            expect(await stored(
              owner,
              entity.collection,
              created.entityId,
            )).toStrictEqual({
              ...original,
              version,
              updatedAt: restoreTimestamp,
            });
          }

          expect(version).toBe(1 + cycles * 2);

          expect(await count(owner, entity.collection))
            .toBe(1);

          expect(await count(
            owner,
            COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
          )).toBe(1 + cycles * 2);
        },
      );
    });

    /* =====================================================
       Organization association fixtures
    ===================================================== */

    const DOMAIN_ID = "personal-domain-001";
    const CATEGORY_ID = "personal-category-001";
    const SUBCATEGORY_ID = "personal-subcategory-001";
    const TAG_ID = "personal-tag-001";
    const SECOND_TAG_ID = "personal-tag-002";

    const ASSOCIATION_CREATED_AT =
      "2026-12-17T08:00:00.000Z";

    const ASSOCIATION_UPDATED_AT =
      "2026-12-17T09:00:00.000Z";

    function associationMetadata(
      owner: string,
      id: string,
    ) {
      return {
        id,
        userId: owner,
        schemaVersion: 1 as const,
        version: 1,
        createdAt: ASSOCIATION_CREATED_AT,
        updatedAt: ASSOCIATION_UPDATED_AT,
      };
    }

    async function seedAssociation(
      owner: string,
      name: string,
      id: string,
      document: Record<string, unknown>,
    ): Promise<void> {
      if (
        !users.has(owner) ||
        !owner.startsWith(PREFIX) ||
        !TEST_COLLECTIONS.some(
          (allowed) => allowed === name,
        ) ||
        app?.options.projectId !== PROJECT_ID ||
        process.env.FIRESTORE_EMULATOR_HOST !==
          EMULATOR_HOST
      ) {
        throw new Error("Unsafe association seed.");
      }

      await collection(owner, name)
        .doc(id)
        .set(document);
    }

    async function seedPersonalHierarchy(
      owner: string,
      overrides: {
        domain?: Record<string, unknown>;
        category?: Record<string, unknown>;
        subcategory?: Record<string, unknown>;
      } = {},
    ): Promise<void> {
      await seedAssociation(
        owner,
        COLLECTIONS.GROWTH_DOMAINS,
        DOMAIN_ID,
        {
          ...associationMetadata(owner, DOMAIN_ID),
          kind: "domain",
          name: "Personal development",
          normalizedName: "personal development",
          order: 0,
          ...overrides.domain,
        },
      );

      await seedAssociation(
        owner,
        COLLECTIONS.GROWTH_CATEGORIES,
        CATEGORY_ID,
        {
          ...associationMetadata(owner, CATEGORY_ID),
          kind: "category",
          domainId: DOMAIN_ID,
          name: "Creative pursuits",
          normalizedName: "creative pursuits",
          order: 0,
          ...overrides.category,
        },
      );

      await seedAssociation(
        owner,
        COLLECTIONS.GROWTH_CATEGORIES,
        SUBCATEGORY_ID,
        {
          ...associationMetadata(owner, SUBCATEGORY_ID),
          kind: "subcategory",
          categoryId: CATEGORY_ID,
          name: "Music",
          normalizedName: "music",
          order: 0,
          ...overrides.subcategory,
        },
      );
    }

    async function seedPersonalTags(
      owner: string,
    ): Promise<void> {
      await seedAssociation(
        owner,
        COLLECTIONS.GROWTH_TAGS,
        TAG_ID,
        {
          ...associationMetadata(owner, TAG_ID),
          name: "Creative",
          normalizedName: "creative",
        },
      );

      await seedAssociation(
        owner,
        COLLECTIONS.GROWTH_TAGS,
        SECOND_TAG_ID,
        {
          ...associationMetadata(owner, SECOND_TAG_ID),
          name: "Learning",
          normalizedName: "learning",
        },
      );
    }

    const organizationReferences = [
      {
        kind: "domain",
        id: DOMAIN_ID,
      },
      {
        kind: "category",
        id: CATEGORY_ID,
      },
      {
        kind: "subcategory",
        id: SUBCATEGORY_ID,
      },
    ] as const;

    async function associationSnapshot(
      owner: string,
    ) {
      const names = [
        COLLECTIONS.GROWTH_DOMAINS,
        COLLECTIONS.GROWTH_CATEGORIES,
        COLLECTIONS.GROWTH_TAGS,
      ] as const;

      return Promise.all(
        names.map(async (name) => {
          const snapshot = await collection(owner, name)
            .orderBy("__name__")
            .get();

          return {
            collection: name,
            documents: snapshot.docs.map(
              (document) => ({
                id: document.id,
                data: document.data(),
              }),
            ),
          };
        }),
      );
    }

    /* =====================================================
       Valid organization association persistence
    ===================================================== */

    describe.each(ENTITY_CASES)(
      "$label valid associations",
      (entity) => {
        it.each(organizationReferences)(
          "creates an entity associated with a $kind",
          async (organization) => {
            const owner = user();

            await seedPersonalHierarchy(owner);

            const before =
              await associationSnapshot(owner);

            const result = await mutate(
              owner,
              entity.create,
              {
                title: "Learn Guitar",
                organization,
              },
            );

            const document = await stored(
              owner,
              entity.collection,
              result.entityId,
            );

            expect(document).toMatchObject({
              organization,
              version: 1,
              tagIds: [],
            });

            expect(
              entity.schema.safeParse(document).success,
            ).toBe(true);

            expect(
              await associationSnapshot(owner),
            ).toStrictEqual(before);

            expect(await count(
              owner,
              COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
            )).toBe(1);
          },
        );

        it.each(organizationReferences)(
          "adds a $kind association during update",
          async (organization) => {
            const owner = user();

            await seedPersonalHierarchy(owner);

            const created = await mutate(
              owner,
              entity.create,
              { title: "Personal pursuit" },
            );

            const before =
              await associationSnapshot(owner);

            const result = await mutate(
              owner,
              entity.update,
              {
                entityId: created.entityId,
                expectedVersion: 1,
                changes: { organization },
              },
            );

            expect(result).toStrictEqual({
              entityId: created.entityId,
              version: 2,
              changed: true,
            });

            expect(await stored(
              owner,
              entity.collection,
              created.entityId,
            )).toMatchObject({
              organization,
              version: 2,
            });

            expect(
              await associationSnapshot(owner),
            ).toStrictEqual(before);
          },
        );

        it("creates an entity with a tag association", async () => {
          const owner = user();

          await seedPersonalTags(owner);

          const before =
            await associationSnapshot(owner);

          const result = await mutate(
            owner,
            entity.create,
            {
              title: "Creative pursuit",
              tagIds: [TAG_ID],
            },
          );

          expect(await stored(
            owner,
            entity.collection,
            result.entityId,
          )).toMatchObject({
            tagIds: [TAG_ID],
            version: 1,
          });

          expect(
            await associationSnapshot(owner),
          ).toStrictEqual(before);
        });

        it("creates an entity with multiple tags", async () => {
          const owner = user();

          await seedPersonalTags(owner);

          const tagIds = [TAG_ID, SECOND_TAG_ID];

          const result = await mutate(
            owner,
            entity.create,
            {
              title: "Creative pursuit",
              tagIds,
            },
          );

          const document = await stored(
            owner,
            entity.collection,
            result.entityId,
          );

          expect(document).toMatchObject({
            tagIds,
            version: 1,
          });

          expect(
            entity.schema.safeParse(document).success,
          ).toBe(true);
        });

        it("adds multiple tags during update", async () => {
          const owner = user();

          await seedPersonalTags(owner);

          const created = await mutate(
            owner,
            entity.create,
            { title: "Creative pursuit" },
          );

          const before =
            await associationSnapshot(owner);

          const tagIds = [TAG_ID, SECOND_TAG_ID];

          const result = await mutate(
            owner,
            entity.update,
            {
              entityId: created.entityId,
              expectedVersion: 1,
              changes: { tagIds },
            },
          );

          expect(result).toStrictEqual({
            entityId: created.entityId,
            version: 2,
            changed: true,
          });

          expect(await stored(
            owner,
            entity.collection,
            created.entityId,
          )).toMatchObject({
            tagIds,
            version: 2,
          });

          expect(
            await associationSnapshot(owner),
          ).toStrictEqual(before);
        });

        it.each(organizationReferences)(
          "persists a $kind association and multiple tags together",
          async (organization) => {
            const owner = user();

            await seedPersonalHierarchy(owner);
            await seedPersonalTags(owner);

            const before =
              await associationSnapshot(owner);

            const tagIds = [TAG_ID, SECOND_TAG_ID];

            const result = await mutate(
              owner,
              entity.create,
              {
                title: "Creative pursuit",
                organization,
                tagIds,
              },
            );

            const document = await stored(
              owner,
              entity.collection,
              result.entityId,
            );

            expect(document).toMatchObject({
              organization,
              tagIds,
              version: 1,
            });

            expect(
              entity.schema.safeParse(document).success,
            ).toBe(true);

            expect(
              await associationSnapshot(owner),
            ).toStrictEqual(before);

            expect(await count(owner, entity.collection))
              .toBe(1);

            expect(await count(
              owner,
              COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
            )).toBe(1);
          },
        );

        it("adds organization and tags in one update", async () => {
          const owner = user();

          await seedPersonalHierarchy(owner);
          await seedPersonalTags(owner);

          const created = await mutate(
            owner,
            entity.create,
            { title: "Creative pursuit" },
          );

          const before =
            await associationSnapshot(owner);

          const organization = {
            kind: "subcategory",
            id: SUBCATEGORY_ID,
          };

          const tagIds = [TAG_ID, SECOND_TAG_ID];

          const result = await mutate(
            owner,
            entity.update,
            {
              entityId: created.entityId,
              expectedVersion: 1,
              changes: {
                organization,
                tagIds,
              },
            },
          );

          expect(result).toStrictEqual({
            entityId: created.entityId,
            version: 2,
            changed: true,
          });

          const document = await stored(
            owner,
            entity.collection,
            created.entityId,
          );

          expect(document).toMatchObject({
            organization,
            tagIds,
            version: 2,
          });

          expect(
            entity.schema.safeParse(document).success,
          ).toBe(true);

          expect(
            await associationSnapshot(owner),
          ).toStrictEqual(before);

          expect(await count(
            owner,
            COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
          )).toBe(2);
        });
      },
    );
  },
);
