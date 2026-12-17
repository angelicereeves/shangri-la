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
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  type Firestore,
} from "firebase/firestore";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthPersonalOperation,
} from "@/lib/validation/growth/personalMutations";

import {
  RequestCancelledError,
} from "@/lib/utils/requestCancellation";

import {
  createGrowthClientEmulatorHarness,
  GROWTH_CLIENT_EMULATOR_ENABLED,
  type GrowthClientEmulatorHarness,
} from "../testing/clientEmulatorHarness";

/* =========================================================
   Firebase database binding
========================================================= */

const clientBinding = vi.hoisted(() => ({
  database: undefined as Firestore | undefined,
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/firebase/client", () => ({
  get db() {
    if (!clientBinding.database) {
      throw new Error(
        "No Growth client database configured.",
      );
    }

    return clientBinding.database;
  },
}));

import {
  executeGrowthPersonalMutation,
} from "../server/personal/executeMutation";

import {
  readGrowthInterests,
  readGrowthInterest,
  readGrowthDevelopmentAreas,
  readGrowthDevelopmentArea,
  readGrowthPersonal,
} from "./personalReadService";

/* =========================================================
   Integration configuration
========================================================= */

const TIMESTAMP = "2026-12-17T12:00:00.000Z";

const describeEmulator =
  GROWTH_CLIENT_EMULATOR_ENABLED
    ? describe
    : describe.skip;

const PERMISSION_DENIED = {
  code: "permission-denied",
};

const INTEGRITY_ERROR = {
  code: "INTEGRITY_ERROR",
};

const ENTITY_CASES = [
  {
    label: "interest",
    collection: COLLECTIONS.GROWTH_INTERESTS,
    create: "personal.createInterest",
    update: "personal.updateInterest",
    archive: "personal.archiveInterest",
    restore: "personal.restoreInterest",
    readCollection: readGrowthInterests,
    readDocument: readGrowthInterest,
    workspaceKey: "interests",
  },
  {
    label: "development area",
    collection: COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    create: "personal.createDevelopmentArea",
    update: "personal.updateDevelopmentArea",
    archive: "personal.archiveDevelopmentArea",
    restore: "personal.restoreDevelopmentArea",
    readCollection: readGrowthDevelopmentAreas,
    readDocument: readGrowthDevelopmentArea,
    workspaceKey: "developmentAreas",
  },
] as const;

/* =========================================================
   Integration environment
========================================================= */

describeEmulator(
  "Personal Growth client Firestore integration",
  { timeout: 30000 },
  () => {
    let harness: GrowthClientEmulatorHarness;
    let clock = 0;

    beforeAll(async () => {
      harness =
        await createGrowthClientEmulatorHarness();
    }, 30000);

    afterEach(async () => {
      clientBinding.database = undefined;

      if (harness) {
        await harness.cleanup();
      }
    }, 30000);

    afterAll(async () => {
      clientBinding.database = undefined;

      if (harness) {
        await harness.close();
      }
    }, 30000);

    /* =====================================================
       Helpers
    ===================================================== */

    function authenticate(userId: string): void {
      clientBinding.database =
        harness.authenticatedDatabase(userId);
    }

    function unauthenticate(): void {
      clientBinding.database =
        harness.unauthenticatedDatabase();
    }

    function createOwner(): string {
      const owner = harness.createUser();

      authenticate(owner);

      return owner;
    }

    function mutate(
      owner: string,
      operationType: GrowthPersonalOperation,
      payload: unknown,
    ) {
      return executeGrowthPersonalMutation(
        {
          userId: owner,
          request: {
            operationId: randomUUID(),
            operationType,
            payload,
          },
        },
        {
          database: harness.database,

          createTimestamp: () =>
            new Date(
              Date.parse(TIMESTAMP) +
              clock++ * 60000,
            ).toISOString(),
        },
      );
    }

    function adminDocument(
      owner: string,
      collection: string,
      entityId: string,
    ) {
      return harness.database
        .collection(COLLECTIONS.USERS)
        .doc(owner)
        .collection(collection)
        .doc(entityId);
    }

    function clientDocument(
      owner: string,
      collection: string,
      entityId: string,
    ) {
      if (!clientBinding.database) {
        throw new Error("Missing client database.");
      }

      return doc(
        clientBinding.database,
        COLLECTIONS.USERS,
        owner,
        collection,
        entityId,
      );
    }

    /* =====================================================
       Empty workspace
    ===================================================== */

    it("retrieves an empty personal workspace", async () => {
      const owner = createOwner();

      expect(await readGrowthPersonal(owner))
        .toStrictEqual({
          interests: [],
          developmentAreas: [],
        });

      expect(await readGrowthInterests(owner))
        .toStrictEqual([]);

      expect(await readGrowthDevelopmentAreas(owner))
        .toStrictEqual([]);
    });

    /* =====================================================
       Entity retrieval and lifecycle
    ===================================================== */

    describe.each(ENTITY_CASES)(
      "$label retrieval",
      (entity) => {
        it("returns null for a missing document", async () => {
          const owner = createOwner();

          expect(
            await entity.readDocument(
              owner,
              randomUUID(),
            ),
          ).toBeNull();
        });

        it("retrieves a transactionally created entity", async () => {
          const owner = createOwner();

          const created = await mutate(
            owner,
            entity.create,
            {
              title: "Learn Guitar",
              description: "Develop a new ability.",
              motivation: "Personal enjoyment.",
              notes: "Practice regularly.",
              favorite: true,
            },
          );

          const record = await entity.readDocument(
            owner,
            created.entityId,
          );

          expect(record).toMatchObject({
            id: created.entityId,
            userId: owner,
            title: "Learn Guitar",
            normalizedTitle: "learn guitar",
            description: "Develop a new ability.",
            motivation: "Personal enjoyment.",
            notes: "Practice regularly.",
            favorite: true,
            tagIds: [],
            version: 1,
          });

          expect(
            await entity.readCollection(owner),
          ).toStrictEqual([record]);

          const workspace =
            await readGrowthPersonal(owner);

          expect(workspace[entity.workspaceKey])
            .toStrictEqual([record]);
        });

        it("retrieves updated persisted data", async () => {
          const owner = createOwner();

          const created = await mutate(
            owner,
            entity.create,
            { title: "Original title" },
          );

          await mutate(owner, entity.update, {
            entityId: created.entityId,
            expectedVersion: 1,
            changes: {
              title: "Updated title",
              favorite: true,
            },
          });

          expect(
            await entity.readDocument(
              owner,
              created.entityId,
            ),
          ).toMatchObject({
            title: "Updated title",
            normalizedTitle: "updated title",
            favorite: true,
            version: 2,
          });
        });

        it("retrieves archive and restore lifecycle changes", async () => {
          const owner = createOwner();

          const created = await mutate(
            owner,
            entity.create,
            { title: "Lifecycle record" },
          );

          const id = created.entityId;

          await mutate(owner, entity.archive, {
            entityId: id,
            expectedVersion: 1,
          });

          const archived =
            await entity.readDocument(owner, id);

          expect(archived?.version).toBe(2);

          expect(archived?.archivedAt)
            .toEqual(expect.any(String));

          expect(
            await entity.readCollection(owner, {
              archive: "active",
            }),
          ).toStrictEqual([]);

          expect(
            await entity.readCollection(owner, {
              archive: "archived",
            }),
          ).toStrictEqual([archived]);

          expect(
            await entity.readCollection(owner),
          ).toStrictEqual([archived]);

          await mutate(owner, entity.restore, {
            entityId: id,
            expectedVersion: 2,
          });

          const restored =
            await entity.readDocument(owner, id);

          expect(restored?.version).toBe(3);
          expect(restored?.archivedAt).toBeUndefined();

          expect(
            await entity.readCollection(owner, {
              archive: "active",
            }),
          ).toStrictEqual([restored]);

          expect(
            await entity.readCollection(owner, {
              archive: "archived",
            }),
          ).toStrictEqual([]);
        });

        it("orders favorites before normalized titles and identifiers", async () => {
          const owner = createOwner();

          const zulu = await mutate(
            owner,
            entity.create,
            { title: "Zulu" },
          );

          const alpha = await mutate(
            owner,
            entity.create,
            { title: "Alpha" },
          );

          const secondAlpha = await mutate(
            owner,
            entity.create,
            { title: "Alpha" },
          );

          const favorite = await mutate(
            owner,
            entity.create,
            {
              title: "Favorite",
              favorite: true,
            },
          );

          const expected = [
            favorite.entityId,
            ...[
              alpha.entityId,
              secondAlpha.entityId,
            ].sort(),
            zulu.entityId,
          ];

          expect(
            (await entity.readCollection(owner))
              .map((record) => record.id),
          ).toStrictEqual(expected);
        });

        /* =================================================
           Authorization
        ================================================= */

        it("denies another user's document and collection reads", async () => {
          const owner = createOwner();

          const created = await mutate(
            owner,
            entity.create,
            { title: "Private record" },
          );

          const outsider = harness.createUser();

          authenticate(outsider);

          await expect(
            entity.readDocument(
              owner,
              created.entityId,
            ),
          ).rejects.toMatchObject(
            PERMISSION_DENIED,
          );

          await expect(
            entity.readCollection(owner),
          ).rejects.toMatchObject(
            PERMISSION_DENIED,
          );

          expect(
            await entity.readCollection(outsider),
          ).toStrictEqual([]);
        });

        it("denies unauthenticated document and collection reads", async () => {
          const owner = createOwner();

          const created = await mutate(
            owner,
            entity.create,
            { title: "Private record" },
          );

          unauthenticate();

          await expect(
            entity.readDocument(
              owner,
              created.entityId,
            ),
          ).rejects.toMatchObject(
            PERMISSION_DENIED,
          );

          await expect(
            entity.readCollection(owner),
          ).rejects.toMatchObject(
            PERMISSION_DENIED,
          );
        });

        it.each([
          "owner",
          "outsider",
          "unauthenticated",
        ] as const)(
          "denies direct client writes by %s",
          async (actor) => {
            const owner = createOwner();

            const created = await mutate(
              owner,
              entity.create,
              { title: "Protected record" },
            );

            const persisted = adminDocument(
              owner,
              entity.collection,
              created.entityId,
            );

            const before =
              (await persisted.get()).data();

            expect(before).toBeDefined();

            if (actor === "outsider") {
              authenticate(harness.createUser());
            }

            if (actor === "unauthenticated") {
              unauthenticate();
            }

            const existing = clientDocument(
              owner,
              entity.collection,
              created.entityId,
            );

            const newId = randomUUID();

            const newDocument = clientDocument(
              owner,
              entity.collection,
              newId,
            );

            await expect(
              setDoc(newDocument, {
                ...before,
                id: newId,
              }),
            ).rejects.toMatchObject(
              PERMISSION_DENIED,
            );

            await expect(
              updateDoc(existing, {
                favorite: true,
              }),
            ).rejects.toMatchObject(
              PERMISSION_DENIED,
            );

            await expect(
              setDoc(existing, {
                ...before,
                favorite: true,
              }),
            ).rejects.toMatchObject(
              PERMISSION_DENIED,
            );

            await expect(
              deleteDoc(existing),
            ).rejects.toMatchObject(
              PERMISSION_DENIED,
            );

            expect(
              (await persisted.get()).data(),
            ).toStrictEqual(before);

            expect(
              (
                await adminDocument(
                  owner,
                  entity.collection,
                  newId,
                ).get()
              ).exists,
            ).toBe(false);
          },
        );

        /* =================================================
           Stored document integrity
        ================================================= */

        it.each([
          { version: 0 },
          { id: "incorrect-id" },
          { userId: "foreign-owner" },
          { normalizedTitle: "incorrect-title" },
          { unexpectedField: true },
        ])(
          "rejects corrupt persisted data %j",
          async (changes) => {
            const owner = createOwner();

            const created = await mutate(
              owner,
              entity.create,
              { title: "Valid record" },
            );

            await adminDocument(
              owner,
              entity.collection,
              created.entityId,
            ).update(changes);

            await expect(
              entity.readDocument(
                owner,
                created.entityId,
              ),
            ).rejects.toMatchObject(
              INTEGRITY_ERROR,
            );

            await expect(
              entity.readCollection(owner),
            ).rejects.toMatchObject(
              INTEGRITY_ERROR,
            );

            await expect(
              readGrowthPersonal(owner),
            ).rejects.toMatchObject(
              INTEGRITY_ERROR,
            );
          },
        );

        it("validates corrupt archived records before filtering", async () => {
          const owner = createOwner();

          const created = await mutate(
            owner,
            entity.create,
            { title: "Archived record" },
          );

          await mutate(owner, entity.archive, {
            entityId: created.entityId,
            expectedVersion: 1,
          });

          await adminDocument(
            owner,
            entity.collection,
            created.entityId,
          ).update({
            version: 0,
          });

          await expect(
            entity.readCollection(owner, {
              archive: "active",
            }),
          ).rejects.toMatchObject(
            INTEGRITY_ERROR,
          );
        });

        /* =================================================
           Cancellation
        ================================================= */

        it("rejects cancelled collection and document reads", async () => {
          const owner = createOwner();

          const created = await mutate(
            owner,
            entity.create,
            { title: "Cancelled retrieval" },
          );

          const controller = new AbortController();
          controller.abort();

          await expect(
            entity.readCollection(owner, {
              signal: controller.signal,
            }),
          ).rejects.toBeInstanceOf(
            RequestCancelledError,
          );

          await expect(
            entity.readDocument(
              owner,
              created.entityId,
              { signal: controller.signal },
            ),
          ).rejects.toBeInstanceOf(
            RequestCancelledError,
          );
        });

        it("rejects cancellation after retrieval dispatch", async () => {
          const owner = createOwner();

          const created = await mutate(
            owner,
            entity.create,
            { title: "Cancelled retrieval" },
          );

          const controller = new AbortController();

          const pending = entity.readDocument(
            owner,
            created.entityId,
            { signal: controller.signal },
          );

          const assertion = expect(pending)
            .rejects.toBeInstanceOf(
              RequestCancelledError,
            );

          controller.abort();

          await assertion;
        });
      },
    );

    /* =====================================================
       Combined workspace
    ===================================================== */

    describe("Combined Personal Growth workspace", () => {
      it("retrieves independent interests and development areas", async () => {
        const owner = createOwner();

        const interest = await mutate(
          owner,
          "personal.createInterest",
          { title: "Guitar" },
        );

        const area = await mutate(
          owner,
          "personal.createDevelopmentArea",
          {
            title: "Communication",
            desiredOutcome: "Speak confidently.",
          },
        );

        const workspace =
          await readGrowthPersonal(owner);

        expect(workspace.interests)
          .toHaveLength(1);

        expect(workspace.developmentAreas)
          .toHaveLength(1);

        expect(workspace.interests[0])
          .toMatchObject({
            id: interest.entityId,
            title: "Guitar",
          });

        expect(workspace.developmentAreas[0])
          .toMatchObject({
            id: area.entityId,
            title: "Communication",
            desiredOutcome: "Speak confidently.",
          });

        expect(
          await readGrowthInterest(
            owner,
            area.entityId,
          ),
        ).toBeNull();

        expect(
          await readGrowthDevelopmentArea(
            owner,
            interest.entityId,
          ),
        ).toBeNull();
      });

      it("preserves updated development area outcomes", async () => {
        const owner = createOwner();

        const created = await mutate(
          owner,
          "personal.createDevelopmentArea",
          {
            title: "Communication",
            desiredOutcome: "Original outcome.",
          },
        );

        await mutate(
          owner,
          "personal.updateDevelopmentArea",
          {
            entityId: created.entityId,
            expectedVersion: 1,
            changes: {
              desiredOutcome: "Updated outcome.",
            },
          },
        );

        expect(
          await readGrowthDevelopmentArea(
            owner,
            created.entityId,
          ),
        ).toMatchObject({
          desiredOutcome: "Updated outcome.",
          version: 2,
        });
      });

      it("applies archive filters independently to both collections", async () => {
        const owner = createOwner();

        const interest = await mutate(
          owner,
          "personal.createInterest",
          { title: "Archived interest" },
        );

        const area = await mutate(
          owner,
          "personal.createDevelopmentArea",
          { title: "Active development area" },
        );

        await mutate(
          owner,
          "personal.archiveInterest",
          {
            entityId: interest.entityId,
            expectedVersion: 1,
          },
        );

        const active = await readGrowthPersonal(
          owner,
          { archive: "active" },
        );

        expect(active.interests).toStrictEqual([]);

        expect(
          active.developmentAreas.map(
            (record) => record.id,
          ),
        ).toStrictEqual([area.entityId]);

        const archived = await readGrowthPersonal(
          owner,
          { archive: "archived" },
        );

        expect(
          archived.interests.map(
            (record) => record.id,
          ),
        ).toStrictEqual([interest.entityId]);

        expect(archived.developmentAreas)
          .toStrictEqual([]);
      });

      it("denies cross-user workspace retrieval", async () => {
        const owner = createOwner();

        await mutate(
          owner,
          "personal.createInterest",
          { title: "Private interest" },
        );

        const outsider = harness.createUser();

        authenticate(outsider);

        await expect(
          readGrowthPersonal(owner),
        ).rejects.toMatchObject(
          PERMISSION_DENIED,
        );

        expect(
          await readGrowthPersonal(outsider),
        ).toStrictEqual({
          interests: [],
          developmentAreas: [],
        });
      });

      it("denies unauthenticated workspace retrieval", async () => {
        const owner = createOwner();

        unauthenticate();

        await expect(
          readGrowthPersonal(owner),
        ).rejects.toMatchObject(
          PERMISSION_DENIED,
        );
      });

      it("rejects workspace cancellation after dispatch", async () => {
        const owner = createOwner();

        const controller = new AbortController();

        const pending = readGrowthPersonal(owner, {
          signal: controller.signal,
        });

        const assertion = expect(pending)
          .rejects.toBeInstanceOf(
            RequestCancelledError,
          );

        controller.abort();

        await assertion;
      });

      it("preserves collection-scoped identities", async () => {
        const owner = createOwner();

        const interest = await mutate(
          owner,
          "personal.createInterest",
          { title: "Shared identifier interest" },
        );

        const stored = (
          await adminDocument(
            owner,
            COLLECTIONS.GROWTH_INTERESTS,
            interest.entityId,
          ).get()
        ).data();

        expect(stored).toBeDefined();

        await adminDocument(
          owner,
          COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
          interest.entityId,
        ).set({
          ...stored,
          title: "Shared identifier area",
          normalizedTitle: "shared identifier area",
          desiredOutcome: "Independent entity.",
        });

        const workspace =
          await readGrowthPersonal(owner);

        expect(workspace.interests[0])
          .toMatchObject({
            id: interest.entityId,
            title: "Shared identifier interest",
          });

        expect(workspace.developmentAreas[0])
          .toMatchObject({
            id: interest.entityId,
            title: "Shared identifier area",
            desiredOutcome: "Independent entity.",
          });
      });

      it("preserves historical unresolved associations", async () => {
        const owner = createOwner();

        const interest = await mutate(
          owner,
          "personal.createInterest",
          { title: "Historical interest" },
        );

        const area = await mutate(
          owner,
          "personal.createDevelopmentArea",
          { title: "Historical development area" },
        );

        const associations = {
          organization: {
            kind: "category",
            id: "historical-category",
          },
          tagIds: [
            "historical-tag-a",
            "historical-tag-b",
          ],
        };

        await adminDocument(
          owner,
          COLLECTIONS.GROWTH_INTERESTS,
          interest.entityId,
        ).update(associations);

        await adminDocument(
          owner,
          COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
          area.entityId,
        ).update(associations);

        const workspace =
          await readGrowthPersonal(owner);

        expect(workspace.interests[0])
          .toMatchObject(associations);

        expect(workspace.developmentAreas[0])
          .toMatchObject(associations);
      });
    });
  },
);
