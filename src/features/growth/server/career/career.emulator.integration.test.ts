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
  executeGrowthCareerMutation,
} from "./executeMutation";

import type {
  GrowthCareerOperation,
} from "@/lib/validation/growth/careerMutations";

import {
  growthCareerDirectionSchema,
  growthCareerRoleSchema,
  growthCareerHistorySchema,
  growthCareerHistoryRevisionSchema,
} from "@/lib/validation/growth/career";

const ENABLED =
  process.env.GROWTH_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la";
const EMULATOR_HOST = testFirestoreHost;
const PREFIX = "growth-career-test-";

const T1 = "2026-12-17T12:00:00.000Z";
const T2 = "2026-12-17T13:00:00.000Z";
const T3 = "2026-12-17T14:00:00.000Z";
const T4 = "2026-12-17T15:00:00.000Z";
const T5 = "2026-12-17T16:00:00.000Z";

const DIRECTIONS = COLLECTIONS.GROWTH_CAREER_DIRECTIONS;
const ROLES = COLLECTIONS.GROWTH_CAREER_ROLES;
const HISTORY = COLLECTIONS.GROWTH_CAREER_HISTORY;
const REVISIONS = COLLECTIONS.GROWTH_RECORD_REVISIONS;
const RECEIPTS = COLLECTIONS.GROWTH_OPERATION_RECEIPTS;

const TEST_COLLECTIONS = [
  DIRECTIONS,
  ROLES,
  HISTORY,
  REVISIONS,
  RECEIPTS,
] as const;

const describeEmulator =
  ENABLED ? describe : describe.skip;

describeEmulator(
  "Career Growth Firestore integration",
  { timeout: 60000 },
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
        `growth-career-integration-${randomUUID()}`,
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

          if (!(await collection(owner, name).get()).empty) {
            throw new Error("Career cleanup incomplete.");
          }
        }

        users.delete(owner);
      }
    }, 60000);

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

    function user(): string {
      const owner = `${PREFIX}${randomUUID()}`;
      users.add(owner);
      return owner;
    }

    function collection(owner: string, name: string) {
      return database
        .collection(COLLECTIONS.USERS)
        .doc(owner)
        .collection(name);
    }

    async function count(owner: string, name: string) {
      return (await collection(owner, name).get()).size;
    }

    async function stored(
      owner: string,
      name: string,
      id: string,
    ) {
      return (
        await collection(owner, name).doc(id).get()
      ).data();
    }

    function mutate(
      owner: string,
      operationType: GrowthCareerOperation,
      payload: unknown,
      operationId: string = randomUUID(),
      timestamp = T1,
    ) {
      return executeGrowthCareerMutation(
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

    async function createDirection(owner: string) {
      return mutate(
        owner,
        "career.createDirection",
        {
          title: "Software Engineering",
          notes: "Original notes",
        },
      );
    }

    async function createRole(
      owner: string,
      directionIds: string[] = [],
    ) {
      return mutate(
        owner,
        "career.createRole",
        {
          title: "Software Developer",
          notes: "Original notes",
          directionIds,
        },
      );
    }

    async function createHistory(
      owner: string,
      associations: {
        directionIds?: string[];
        roleIds?: string[];
      } = {},
    ) {
      return mutate(
        owner,
        "career.createHistory",
        {
          title: "Software Developer",
          experienceType: "employment",
          organizationName: "Example Company",
          notes: "Original notes",
          ...associations,
        },
      );
    }

    async function historyDocument(
      owner: string,
      id: string,
    ) {
      return growthCareerHistorySchema.parse(
        await stored(owner, HISTORY, id),
      );
    }

    async function revisionDocument(
      owner: string,
      id: string,
    ) {
      return growthCareerHistoryRevisionSchema.parse(
        await stored(owner, REVISIONS, id),
      );
    }

    async function expectNoReceipt(
      owner: string,
      operationId: string,
    ) {
      expect(
        await stored(owner, RECEIPTS, operationId),
      ).toBeUndefined();
    }

    /* =====================================================
       Complete planning lifecycle
    ===================================================== */

    it("persists the complete direction lifecycle", async () => {
      const owner = user();
      const created = await createDirection(owner);
      const entityId = created.entityId;

      expect(created).toStrictEqual({
        entityId,
        version: 1,
        changed: true,
      });

      const original = growthCareerDirectionSchema.parse(
        await stored(owner, DIRECTIONS, entityId),
      );

      expect(original).toMatchObject({
        id: entityId,
        userId: owner,
        version: 1,
        createdAt: T1,
        updatedAt: T1,
      });

      const updated = await mutate(
        owner,
        "career.updateDirection",
        {
          entityId,
          expectedVersion: 1,
          changes: {
            title: "Full Stack Engineering",
            notes: null,
          },
        },
        randomUUID(),
        T2,
      );

      expect(updated.version).toBe(2);

      const status =
        growthCareerDirectionSchema.shape.status.options.find(
          (value) => value !== original.status,
        )!;

      const statusResult = await mutate(
        owner,
        "career.changeDirectionStatus",
        {
          entityId,
          expectedVersion: 2,
          status,
        },
        randomUUID(),
        T3,
      );

      expect(statusResult.version).toBe(3);

      const archived = await mutate(
        owner,
        "career.archiveDirection",
        {
          entityId,
          expectedVersion: 3,
        },
        randomUUID(),
        T4,
      );

      expect(archived.version).toBe(4);

      expect(
        await stored(owner, DIRECTIONS, entityId),
      ).toMatchObject({
        archivedAt: T4,
        status,
        version: 4,
      });

      const restored = await mutate(
        owner,
        "career.restoreDirection",
        {
          entityId,
          expectedVersion: 4,
        },
        randomUUID(),
        T5,
      );

      expect(restored).toStrictEqual({
        entityId,
        version: 5,
        changed: true,
      });

      const final = growthCareerDirectionSchema.parse(
        await stored(owner, DIRECTIONS, entityId),
      );

      expect(final).toMatchObject({
        title: "Full Stack Engineering",
        status,
        version: 5,
        createdAt: T1,
        updatedAt: T5,
      });

      expect(final).not.toHaveProperty("notes");
      expect(final).not.toHaveProperty("archivedAt");

      expect(await count(owner, DIRECTIONS)).toBe(1);
      expect(await count(owner, RECEIPTS)).toBe(5);
    });

    it("persists the complete role lifecycle", async () => {
      const owner = user();
      const direction = await createDirection(owner);

      const created = await createRole(
        owner,
        [direction.entityId],
      );

      const entityId = created.entityId;

      const updated = await mutate(
        owner,
        "career.updateRole",
        {
          entityId,
          expectedVersion: 1,
          changes: {
            title: "Senior Software Developer",
            notes: null,
          },
        },
        randomUUID(),
        T2,
      );

      expect(updated.version).toBe(2);

      const archived = await mutate(
        owner,
        "career.archiveRole",
        {
          entityId,
          expectedVersion: 2,
        },
        randomUUID(),
        T3,
      );

      expect(archived.version).toBe(3);

      expect(
        await stored(owner, ROLES, entityId),
      ).toMatchObject({
        archivedAt: T3,
      });

      const restored = await mutate(
        owner,
        "career.restoreRole",
        {
          entityId,
          expectedVersion: 3,
        },
        randomUUID(),
        T4,
      );

      expect(restored.version).toBe(4);

      const document = growthCareerRoleSchema.parse(
        await stored(owner, ROLES, entityId),
      );

      expect(document).toMatchObject({
        title: "Senior Software Developer",
        directionIds: [direction.entityId],
        version: 4,
        createdAt: T1,
        updatedAt: T4,
      });

      expect(document).not.toHaveProperty("notes");
      expect(document).not.toHaveProperty("archivedAt");

      expect(await count(owner, ROLES)).toBe(1);
      expect(await count(owner, RECEIPTS)).toBe(5);
    });

    /* =====================================================
       Historical persistence and revision chains
    ===================================================== */

    it("persists the complete immutable history revision chain", async () => {
      const owner = user();

      const direction = await createDirection(owner);
      const role = await createRole(
        owner,
        [direction.entityId],
      );

      const created = await createHistory(owner, {
        directionIds: [direction.entityId],
        roleIds: [role.entityId],
      });

      const entityId = created.entityId;

      const initial =
        await historyDocument(owner, entityId);

      const firstRevision =
        await revisionDocument(
          owner,
          initial.currentRevisionId,
        );

      expect(firstRevision).toMatchObject({
        action: "created",
        revisionNumber: 1,
        entityId,
        userId: owner,
        recordedAt: T1,
      });

      expect(firstRevision.snapshot).toMatchObject({
        title: "Software Developer",
        status: "recorded",
        directionIds: [direction.entityId],
        roleIds: [role.entityId],
      });

      const corrected = await mutate(
        owner,
        "career.correctHistory",
        {
          entityId,
          expectedVersion: 1,
          changes: {
            title: "Full Stack Developer",
            notes: null,
          },
          reason: "Corrected job title",
        },
        randomUUID(),
        T2,
      );

      expect(corrected.version).toBe(2);

      const second =
        await historyDocument(owner, entityId);

      const secondRevision =
        await revisionDocument(
          owner,
          second.currentRevisionId,
        );

      expect(secondRevision).toMatchObject({
        action: "corrected",
        revisionNumber: 2,
        previousRevisionId: firstRevision.id,
        reason: "Corrected job title",
        recordedAt: T2,
      });

      expect(secondRevision.snapshot.title)
        .toBe("Full Stack Developer");

      expect(secondRevision.snapshot)
        .not.toHaveProperty("notes");

      const voided = await mutate(
        owner,
        "career.voidHistory",
        {
          entityId,
          expectedVersion: 2,
          reason: "Voided record",
        },
        randomUUID(),
        T3,
      );

      expect(voided.version).toBe(3);

      const third =
        await historyDocument(owner, entityId);

      const thirdRevision =
        await revisionDocument(
          owner,
          third.currentRevisionId,
        );

      expect(third.status).toBe("voided");

      expect(thirdRevision).toMatchObject({
        action: "voided",
        revisionNumber: 3,
        previousRevisionId: secondRevision.id,
        recordedAt: T3,
        snapshot: {
          status: "voided",
        },
      });

      const restored = await mutate(
        owner,
        "career.restoreHistory",
        {
          entityId,
          expectedVersion: 3,
        },
        randomUUID(),
        T4,
      );

      expect(restored.version).toBe(4);

      const final =
        await historyDocument(owner, entityId);

      const fourthRevision =
        await revisionDocument(
          owner,
          final.currentRevisionId,
        );

      expect(final).toMatchObject({
        title: "Full Stack Developer",
        status: "recorded",
        version: 4,
        revisionNumber: 4,
        createdAt: T1,
        updatedAt: T4,
      });

      expect(fourthRevision).toMatchObject({
        action: "restored",
        revisionNumber: 4,
        previousRevisionId: thirdRevision.id,
        recordedAt: T4,
        snapshot: {
          status: "recorded",
          title: "Full Stack Developer",
        },
      });

      expect(fourthRevision).not.toHaveProperty("reason");

      for (const revision of [
        firstRevision,
        secondRevision,
        thirdRevision,
      ]) {
        expect(
          await revisionDocument(owner, revision.id),
        ).toStrictEqual(revision);
      }

      expect(await count(owner, HISTORY)).toBe(1);
      expect(await count(owner, REVISIONS)).toBe(4);
      expect(await count(owner, RECEIPTS)).toBe(6);
    });

    /* =====================================================
       No-op persistence
    ===================================================== */

    it("persists planning no-op receipts without changing entities", async () => {
      const owner = user();

      const direction = await createDirection(owner);
      const role = await createRole(owner);

      const directionBefore =
        growthCareerDirectionSchema.parse(
          await stored(
            owner,
            DIRECTIONS,
            direction.entityId,
          ),
        );

      const roleBefore = await stored(
        owner,
        ROLES,
        role.entityId,
      );

      const operations = [
        {
          operationType: "career.updateDirection",
          payload: {
            entityId: direction.entityId,
            expectedVersion: 1,
            changes: {
              title: directionBefore.title,
            },
          },
        },
        {
          operationType: "career.changeDirectionStatus",
          payload: {
            entityId: direction.entityId,
            expectedVersion: 1,
            status: directionBefore.status,
          },
        },
        {
          operationType: "career.updateRole",
          payload: {
            entityId: role.entityId,
            expectedVersion: 1,
            changes: {
              title: "Software Developer",
            },
          },
        },
      ] as const;

      for (const operation of operations) {
        const operationId = randomUUID();

        const result = await mutate(
          owner,
          operation.operationType,
          operation.payload,
          operationId,
          T2,
        );

        expect(result).toStrictEqual({
          entityId: operation.payload.entityId,
          version: 1,
          changed: false,
        });

        expect(
          await stored(owner, RECEIPTS, operationId),
        ).toMatchObject({ result });
      }

      expect(
        await stored(
          owner,
          DIRECTIONS,
          direction.entityId,
        ),
      ).toStrictEqual(directionBefore);

      expect(
        await stored(owner, ROLES, role.entityId),
      ).toStrictEqual(roleBefore);

      expect(await count(owner, RECEIPTS)).toBe(5);
    });

    it("persists historical no-op receipts without creating revisions", async () => {
      const owner = user();
      const created = await createHistory(owner);

      const before = await historyDocument(
        owner,
        created.entityId,
      );

      const operationId = randomUUID();

      const payload = {
        entityId: created.entityId,
        expectedVersion: 1,
        changes: {
          title: before.title,
        },
        reason: "No actual correction",
      };

      const result = await mutate(
        owner,
        "career.correctHistory",
        payload,
        operationId,
        T2,
      );

      expect(result).toStrictEqual({
        entityId: created.entityId,
        version: 1,
        changed: false,
      });

      expect(
        await mutate(
          owner,
          "career.correctHistory",
          payload,
          operationId,
          T3,
        ),
      ).toStrictEqual(result);

      expect(
        await historyDocument(owner, created.entityId),
      ).toStrictEqual(before);

      expect(await count(owner, REVISIONS)).toBe(1);
      expect(await count(owner, RECEIPTS)).toBe(2);
    });

    /* =====================================================
       Receipt replay and operation conflicts
    ===================================================== */

    it("replays creation after subsequent entity mutations", async () => {
      const owner = user();
      const operationId = randomUUID();

      const payload = {
        title: "Software Developer",
        experienceType: "employment",
      };

      const created = await mutate(
        owner,
        "career.createHistory",
        payload,
        operationId,
        T1,
      );

      await mutate(
        owner,
        "career.correctHistory",
        {
          entityId: created.entityId,
          expectedVersion: 1,
          changes: {
            title: "Full Stack Developer",
          },
        },
        randomUUID(),
        T2,
      );

      const before = await historyDocument(
        owner,
        created.entityId,
      );

      const receipt = await stored(
        owner,
        RECEIPTS,
        operationId,
      );

      const replay = await mutate(
        owner,
        "career.createHistory",
        payload,
        operationId,
        T3,
      );

      expect(replay).toStrictEqual(created);

      expect(
        await historyDocument(owner, created.entityId),
      ).toStrictEqual(before);

      expect(
        await stored(owner, RECEIPTS, operationId),
      ).toStrictEqual(receipt);

      expect(await count(owner, HISTORY)).toBe(1);
      expect(await count(owner, REVISIONS)).toBe(2);
      expect(await count(owner, RECEIPTS)).toBe(2);
    });

    it("rejects conflicting reuse of an operation identifier", async () => {
      const owner = user();
      const operationId = randomUUID();

      await mutate(
        owner,
        "career.createDirection",
        { title: "Original direction" },
        operationId,
      );

      const receipt = await stored(
        owner,
        RECEIPTS,
        operationId,
      );

      await expect(
        mutate(
          owner,
          "career.createDirection",
          { title: "Conflicting direction" },
          operationId,
        ),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      await expect(
        mutate(
          owner,
          "career.createRole",
          { title: "Conflicting role" },
          operationId,
        ),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(
        await stored(owner, RECEIPTS, operationId),
      ).toStrictEqual(receipt);

      expect(await count(owner, DIRECTIONS)).toBe(1);
      expect(await count(owner, ROLES)).toBe(0);
      expect(await count(owner, RECEIPTS)).toBe(1);
    });

    /* =====================================================
       Associations and failed mutation atomicity
    ===================================================== */

    it("rejects missing associations without partial history writes", async () => {
      const owner = user();
      const operationId = randomUUID();

      await expect(
        mutate(
          owner,
          "career.createHistory",
          {
            title: "Software Developer",
            experienceType: "employment",
            roleIds: ["missing-role"],
          },
          operationId,
        ),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(await count(owner, HISTORY)).toBe(0);
      expect(await count(owner, REVISIONS)).toBe(0);
      expect(await count(owner, RECEIPTS)).toBe(0);
    });

    it("rejects invalid corrections without changing history or revisions", async () => {
      const owner = user();
      const created = await createHistory(owner);

      const before = await historyDocument(
        owner,
        created.entityId,
      );

      const revision = await revisionDocument(
        owner,
        before.currentRevisionId,
      );

      const operationId = randomUUID();

      await expect(
        mutate(
          owner,
          "career.correctHistory",
          {
            entityId: created.entityId,
            expectedVersion: 1,
            changes: {
              title: "Changed title",
              roleIds: ["missing-role"],
            },
          },
          operationId,
          T2,
        ),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(
        await historyDocument(owner, created.entityId),
      ).toStrictEqual(before);

      expect(
        await revisionDocument(owner, revision.id),
      ).toStrictEqual(revision);

      await expectNoReceipt(owner, operationId);

      expect(await count(owner, REVISIONS)).toBe(1);
      expect(await count(owner, RECEIPTS)).toBe(1);
    });

    it("preserves retained archived associations but rejects new ones", async () => {
      const owner = user();

      const direction = await createDirection(owner);

      const role = await createRole(
        owner,
        [direction.entityId],
      );

      const history = await createHistory(owner, {
        directionIds: [direction.entityId],
        roleIds: [role.entityId],
      });

      await mutate(
        owner,
        "career.archiveDirection",
        {
          entityId: direction.entityId,
          expectedVersion: 1,
        },
        randomUUID(),
        T2,
      );

      const corrected = await mutate(
        owner,
        "career.correctHistory",
        {
          entityId: history.entityId,
          expectedVersion: 1,
          changes: {
            title: "Updated employment title",
          },
        },
        randomUUID(),
        T3,
      );

      expect(corrected.version).toBe(2);

      expect(
        await historyDocument(owner, history.entityId),
      ).toMatchObject({
        directionIds: [direction.entityId],
        roleIds: [role.entityId],
      });

      const operationId = randomUUID();

      await expect(
        mutate(
          owner,
          "career.createRole",
          {
            title: "New role",
            directionIds: [direction.entityId],
          },
          operationId,
          T3,
        ),
      ).rejects.toBeDefined();

      await expectNoReceipt(owner, operationId);

      expect(await count(owner, ROLES)).toBe(1);
      expect(await count(owner, REVISIONS)).toBe(2);
    });

    it("rejects missing current revisions without partial writes", async () => {
      const owner = user();
      const created = await createHistory(owner);

      const before = await historyDocument(
        owner,
        created.entityId,
      );

      await collection(owner, REVISIONS)
        .doc(before.currentRevisionId)
        .delete();

      const operationId = randomUUID();

      await expect(
        mutate(
          owner,
          "career.voidHistory",
          {
            entityId: created.entityId,
            expectedVersion: 1,
          },
          operationId,
          T2,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        await historyDocument(owner, created.entityId),
      ).toStrictEqual(before);

      await expectNoReceipt(owner, operationId);

      expect(await count(owner, REVISIONS)).toBe(0);
    });

    it("rejects corrupted revision snapshots", async () => {
      const owner = user();
      const created = await createHistory(owner);

      const before = await historyDocument(
        owner,
        created.entityId,
      );

      const revision = await revisionDocument(
        owner,
        before.currentRevisionId,
      );

      await collection(owner, REVISIONS)
        .doc(revision.id)
        .set({
          ...revision,
          snapshot: {
            ...revision.snapshot,
            title: "Corrupted title",
          },
        });

      const operationId = randomUUID();

      await expect(
        mutate(
          owner,
          "career.correctHistory",
          {
            entityId: created.entityId,
            expectedVersion: 1,
            changes: {
              title: "Corrected title",
            },
          },
          operationId,
          T2,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        await historyDocument(owner, created.entityId),
      ).toStrictEqual(before);

      await expectNoReceipt(owner, operationId);

      expect(await count(owner, REVISIONS)).toBe(1);
    });

    /* =====================================================
       Concurrency
    ===================================================== */

    it("resolves concurrent equivalent history creation requests", async () => {
      const owner = user();
      const operationId = randomUUID();

      const payload = {
        title: "Software Developer",
        experienceType: "employment",
      };

      const results = await Promise.all(
        Array.from({ length: 3 }, () =>
          mutate(
            owner,
            "career.createHistory",
            payload,
            operationId,
          ),
        ),
      );

      for (const result of results) {
        expect(result).toStrictEqual(results[0]);
      }

      expect(await count(owner, HISTORY)).toBe(1);
      expect(await count(owner, REVISIONS)).toBe(1);
      expect(await count(owner, RECEIPTS)).toBe(1);

      expect(
        await stored(owner, RECEIPTS, operationId),
      ).toMatchObject({
        result: results[0],
      });
    });

    it("allows only one concurrent historical correction at the same version", async () => {
      const owner = user();
      const created = await createHistory(owner);

      const operationIds = [
        randomUUID(),
        randomUUID(),
      ];

      const results = await Promise.allSettled(
        operationIds.map((operationId, index) =>
          mutate(
            owner,
            "career.correctHistory",
            {
              entityId: created.entityId,
              expectedVersion: 1,
              changes: {
                title: `Corrected title ${index}`,
              },
            },
            operationId,
            T2,
          ),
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

      expect(rejected[0].reason).toMatchObject({
        code: "VERSION_CONFLICT",
      });

      const final = await historyDocument(
        owner,
        created.entityId,
      );

      expect(final.version).toBe(2);
      expect(final.revisionNumber).toBe(2);

      const revision = await revisionDocument(
        owner,
        final.currentRevisionId,
      );

      expect(revision.snapshot.title).toBe(final.title);

      expect(await count(owner, HISTORY)).toBe(1);
      expect(await count(owner, REVISIONS)).toBe(2);
      expect(await count(owner, RECEIPTS)).toBe(2);
    });

    it("allows only one concurrent planning update at the same version", async () => {
      const owner = user();
      const created = await createDirection(owner);

      const results = await Promise.allSettled(
        ["Frontend Engineering", "Backend Engineering"].map(
          (title) =>
            mutate(
              owner,
              "career.updateDirection",
              {
                entityId: created.entityId,
                expectedVersion: 1,
                changes: { title },
              },
              randomUUID(),
              T2,
            ),
        ),
      );

      expect(
        results.filter(
          (result) => result.status === "fulfilled",
        ),
      ).toHaveLength(1);

      const rejected = results.filter(
        (result) => result.status === "rejected",
      );

      expect(rejected).toHaveLength(1);

      expect(rejected[0].reason).toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(
        await stored(
          owner,
          DIRECTIONS,
          created.entityId,
        ),
      ).toMatchObject({
        version: 2,
      });

      expect(await count(owner, RECEIPTS)).toBe(2);
    });

    /* =====================================================
       User isolation
    ===================================================== */

    it("isolates identical operation identifiers between users", async () => {
      const first = user();
      const second = user();
      const operationId = randomUUID();

      const payload = {
        title: "Software Developer",
        experienceType: "employment",
      };

      const results = await Promise.all([
        mutate(
          first,
          "career.createHistory",
          payload,
          operationId,
        ),
        mutate(
          second,
          "career.createHistory",
          payload,
          operationId,
        ),
      ]);

      expect(results[0].entityId)
        .not.toBe(results[1].entityId);

      for (const [index, owner] of [
        first,
        second,
      ].entries()) {
        expect(
          await historyDocument(
            owner,
            results[index].entityId,
          ),
        ).toMatchObject({
          userId: owner,
          version: 1,
        });

        expect(await count(owner, HISTORY)).toBe(1);
        expect(await count(owner, REVISIONS)).toBe(1);
        expect(await count(owner, RECEIPTS)).toBe(1);
      }
    });

    it("rejects cross-user mutation targets and associations", async () => {
      const first = user();
      const second = user();

      const direction = await createDirection(first);
      const history = await createHistory(first);

      const original = await historyDocument(
        first,
        history.entityId,
      );

      await expect(
        mutate(
          second,
          "career.correctHistory",
          {
            entityId: history.entityId,
            expectedVersion: 1,
            changes: {
              title: "Unauthorized correction",
            },
          },
        ),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      await expect(
        mutate(
          second,
          "career.createRole",
          {
            title: "Unauthorized association",
            directionIds: [direction.entityId],
          },
        ),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(
        await historyDocument(first, history.entityId),
      ).toStrictEqual(original);

      expect(await count(second, HISTORY)).toBe(0);
      expect(await count(second, ROLES)).toBe(0);
      expect(await count(second, REVISIONS)).toBe(0);
      expect(await count(second, RECEIPTS)).toBe(0);
    });
  },
);
