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
  executeGrowthSkillMutation,
} from "./skills/executeMutation";

import {
  executeGrowthLearningMutation,
} from "./learning/executeMutation";

import {
  executeGrowthPracticeMutation,
} from "./practice/executeMutation";


import {
  growthAdminOperationReceiptDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  parseGrowthPathRequest,
} from "@/lib/validation/growth/pathDispatch";

import type {
  GrowthPathRequest,
} from "@/lib/validation/growth/pathMutations";

import {
  growthPathStepMutationResultSchema,
} from "@/lib/validation/growth/pathResults";

import type {
  GrowthPathStepMutationResult,
} from "@/lib/validation/growth/pathResults";

import {
  executeGrowthEntityMutation,
} from "./executeEntityMutation";

import type {
  GrowthEntityMutationExecutionWithResult,
} from "./executeEntityMutation";

import {
  GrowthDomainError,
} from "../shared/mutationError";

/* =========================================================
   Emulator safety configuration
========================================================= */

const ENABLED =
  process.env.GROWTH_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la";
const EMULATOR_HOST = testFirestoreHost;
const PREFIX = "growth-executor-test-";

const TEST_COLLECTION =
  "growthExecutorIntegrationFixtures";

const TIMESTAMP =
  "2026-12-16T12:00:00.000Z";

const describeEmulator =
  ENABLED ? describe : describe.skip;

interface TestIdentifiers {
  readonly entityId: string;
}

interface ExecutionOptions {
  readonly invalidResult?: boolean;
  readonly throwAfterWrites?: boolean;
}

/* =========================================================
   Extended mutation executor integration
========================================================= */

describeEmulator(
  "Extended Growth mutation executor Firestore integration",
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
        `growth-executor-integration-${randomUUID()}`,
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

        for (const name of [
          TEST_COLLECTION,
          COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
          COLLECTIONS.GROWTH_SKILLS,
          COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
          COLLECTIONS.GROWTH_LEARNING_ITEMS,
          COLLECTIONS.GROWTH_LEARNING_UNITS,
          COLLECTIONS.GROWTH_LEARNING_PROGRESS_EVENTS,
          COLLECTIONS.GROWTH_PRACTICE_SESSIONS,
          COLLECTIONS.GROWTH_PRACTICE_TIMERS,
          COLLECTIONS.GROWTH_RECORD_REVISIONS,
          COLLECTIONS.GROWTH_UNIQUE_KEYS,
          COLLECTIONS.GROWTH_METADATA,
        ]) {
          const snapshot =
            await collection(owner, name).get();

          if (!snapshot.empty) {
            const batch = database.batch();

            for (const document of snapshot.docs) {
              batch.delete(document.ref);
            }

            await batch.commit();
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
       Isolated Firestore fixtures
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

    function parentReference(owner: string) {
      return collection(
        owner,
        TEST_COLLECTION,
      ).doc("path-123");
    }

    function stepReference(owner: string) {
      return collection(
        owner,
        TEST_COLLECTION,
      ).doc("step-123");
    }

    function receiptReference(
      owner: string,
      operationId: string,
    ) {
      return growthAdminOperationReceiptDocument(
        database,
        owner,
        operationId,
      );
    }

    async function seed(owner: string) {
      const batch = database.batch();

      batch.set(parentReference(owner), {
        id: "path-123",
        userId: owner,
        version: 5,
      });

      batch.set(stepReference(owner), {
        id: "step-123",
        userId: owner,
        pathId: "path-123",
        version: 2,
        title: "Original step",
      });

      await batch.commit();
    }

    async function snapshot(owner: string) {
      const [parent, step, receipts] =
        await Promise.all([
          parentReference(owner).get(),
          stepReference(owner).get(),
          collection(
            owner,
            COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
          ).get(),
        ]);

      return {
        parent: parent.data(),
        step: step.data(),
        receiptCount: receipts.size,
      };
    }

    function request(
      operationId = randomUUID(),
      changes: { title: string } = {
        title: "Updated step",
      },
      expectedVersion = 2,
      expectedPathVersion = 5,
    ) {
      return {
        operationId,
        operationType: "path.updateStep",
        payload: {
          entityId: "step-123",
          pathId: "path-123",
          expectedVersion,
          expectedPathVersion,
          changes,
        },
      };
    }

    /* =====================================================
       Test-only transactional execution handler
    ===================================================== */

    function createExecution(
      options: ExecutionOptions = {},
    ) {
      const allocateIdentifiers = vi.fn(
        (): TestIdentifiers => ({
          entityId: randomUUID(),
        }),
      );

      const execute = vi.fn<
        GrowthEntityMutationExecutionWithResult<
          GrowthPathRequest,
          TestIdentifiers,
          GrowthPathStepMutationResult
        >["execute"]
      >(async (context, parsed) => {
        if (parsed.operationType !== "path.updateStep") {
          throw new Error("Unexpected test operation.");
        }

        const { transaction, userId } = context;
        const payload = parsed.payload;

        const parentRef = parentReference(userId);
        const stepRef = stepReference(userId);

        const parentSnapshot =
          await transaction.get(parentRef);

        const stepSnapshot =
          await transaction.get(stepRef);

        const parent = parentSnapshot.data();
        const step = stepSnapshot.data();

        if (!parent || !step) {
          throw new GrowthDomainError(
            "NOT_FOUND",
            "Missing test fixture.",
          );
        }

        if (
          parent.version !== payload.expectedPathVersion ||
          step.version !== payload.expectedVersion
        ) {
          throw new GrowthDomainError(
            "VERSION_CONFLICT",
            "Stale test fixture version.",
          );
        }

        const title =
          payload.changes.title ?? step.title;

        const changed = title !== step.title;

        const result: GrowthPathStepMutationResult = {
          entityId: payload.entityId,
          version: step.version + Number(changed),
          changed,
          pathId: payload.pathId,
          pathVersion:
            parent.version + Number(changed),
        };

        if (changed) {
          transaction.update(parentRef, {
            version: result.pathVersion,
          });

          transaction.update(stepRef, {
            title,
            version: result.version,
          });
        }

        if (options.throwAfterWrites) {
          throw new Error(
            "Injected execution failure.",
          );
        }

        if (options.invalidResult) {
          return {
            ...result,
            pathVersion: 0,
          };
        }

        return result;
      });

      const execution:
        GrowthEntityMutationExecutionWithResult<
          GrowthPathRequest,
          TestIdentifiers,
          GrowthPathStepMutationResult
        > = {
          parseRequest: parseGrowthPathRequest,
          allocateIdentifiers,
          resultSchemaFor: () =>
            growthPathStepMutationResultSchema,
          execute,
        };

      return {
        execution,
        execute,
        allocateIdentifiers,
      };
    }

    function mutate(
      owner: string,
      input: unknown,
      configuration = createExecution(),
    ) {
      return executeGrowthEntityMutation(
        {
          userId: owner,
          request: input,
        },
        {
          database,
          createTimestamp: () => TIMESTAMP,
        },
        configuration.execution,
      );
    }

    /* =====================================================
       Successful extended-result persistence
    ===================================================== */

    it("commits parent, step and extended receipt atomically", async () => {
      const owner = user();
      await seed(owner);

      const input = request();

      const result = await mutate(owner, input);

      expect(result).toEqual({
        entityId: "step-123",
        version: 3,
        changed: true,
        pathId: "path-123",
        pathVersion: 6,
      });

      const stored = await snapshot(owner);

      expect(stored.parent).toMatchObject({
        version: 6,
      });

      expect(stored.step).toMatchObject({
        version: 3,
        title: "Updated step",
      });

      expect(stored.receiptCount).toBe(1);

      const receiptSnapshot =
        await receiptReference(
          owner,
          input.operationId,
        ).get();

      expect(receiptSnapshot.exists).toBe(true);
      expect(receiptSnapshot.id).toBe(input.operationId);

      expect(receiptSnapshot.data()).toMatchObject({
        id: input.operationId,
        userId: owner,
        operationType: "path.updateStep",
        completedAt: TIMESTAMP,
        result,
      });
    });

    it("replays the exact extended result without executing again", async () => {
      const owner = user();
      await seed(owner);

      const input = request();
      const configuration = createExecution();

      const first = await mutate(
        owner,
        input,
        configuration,
      );

      const before = await snapshot(owner);

      const replay = await mutate(
        owner,
        input,
        configuration,
      );

      expect(replay).toEqual(first);
      expect(configuration.execute)
        .toHaveBeenCalledTimes(1);

      expect(await snapshot(owner)).toEqual(before);
    });

    it("preserves historical parent and step versions during replay", async () => {
      const owner = user();
      await seed(owner);

      const firstRequest = request();

      const first = await mutate(
        owner,
        firstRequest,
      );

      const second = await mutate(
        owner,
        request(
          randomUUID(),
          { title: "Later update" },
          3,
          6,
        ),
      );

      expect(second).toMatchObject({
        version: 4,
        pathVersion: 7,
      });

      const before = await snapshot(owner);

      expect(await mutate(owner, firstRequest))
        .toEqual(first);

      expect(await snapshot(owner)).toEqual(before);
      expect(before.receiptCount).toBe(2);
    });

    it("persists unchanged extended results without advancing versions", async () => {
      const owner = user();
      await seed(owner);

      const input = request(
        randomUUID(),
        { title: "Original step" },
      );

      const before = await snapshot(owner);
      const result = await mutate(owner, input);

      expect(result).toEqual({
        entityId: "step-123",
        version: 2,
        changed: false,
        pathId: "path-123",
        pathVersion: 5,
      });

      expect(await snapshot(owner)).toEqual({
        ...before,
        receiptCount: 1,
      });

      expect(await mutate(owner, input))
        .toEqual(result);
    });

    /* =====================================================
       Atomic failure boundaries
    ===================================================== */

    it("rolls back staged writes when extended result validation fails", async () => {
      const owner = user();
      await seed(owner);

      const input = request();
      const before = await snapshot(owner);

      await expect(mutate(
        owner,
        input,
        createExecution({
          invalidResult: true,
        }),
      )).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(await snapshot(owner)).toEqual(before);

      expect((
        await receiptReference(
          owner,
          input.operationId,
        ).get()
      ).exists).toBe(false);
    });

    it("rolls back staged writes when execution throws", async () => {
      const owner = user();
      await seed(owner);

      const input = request();
      const before = await snapshot(owner);

      await expect(mutate(
        owner,
        input,
        createExecution({
          throwAfterWrites: true,
        }),
      )).rejects.toThrow(
        "Injected execution failure.",
      );

      expect(await snapshot(owner)).toEqual(before);
    });

    it("allows a failed operation identifier to be retried successfully", async () => {
      const owner = user();
      await seed(owner);

      const input = request();

      await expect(mutate(
        owner,
        input,
        createExecution({
          invalidResult: true,
        }),
      )).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(await mutate(owner, input))
        .toMatchObject({
          version: 3,
          pathVersion: 6,
          changed: true,
        });

      expect(
        (await snapshot(owner)).receiptCount,
      ).toBe(1);
    });

    /* =====================================================
       Independent concurrency versions
    ===================================================== */

    it.each([
      [1, 5],
      [2, 4],
      [1, 4],
      [3, 5],
      [2, 6],
    ])(
      "rejects mismatched step version %i and parent version %i",
      async (stepVersion, parentVersion) => {
        const owner = user();
        await seed(owner);

        const before = await snapshot(owner);

        await expect(mutate(
          owner,
          request(
            randomUUID(),
            { title: "Updated step" },
            stepVersion,
            parentVersion,
          ),
        )).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

        expect(await snapshot(owner)).toEqual(before);
      },
    );

    /* =====================================================
       Concurrent transaction contention
    ===================================================== */

    it("replays concurrent identical requests using one committed receipt", async () => {
      const owner = user();
      await seed(owner);

      const input = request();

      const [first, second] = await Promise.all([
        mutate(owner, input),
        mutate(owner, input),
      ]);

      expect(first).toEqual(second);

      expect(first).toEqual({
        entityId: "step-123",
        version: 3,
        changed: true,
        pathId: "path-123",
        pathVersion: 6,
      });

      const stored = await snapshot(owner);

      expect(stored.parent).toMatchObject({
        version: 6,
      });

      expect(stored.step).toMatchObject({
        version: 3,
        title: "Updated step",
      });

      expect(stored.receiptCount).toBe(1);

      const receipt = (
        await receiptReference(
          owner,
          input.operationId,
        ).get()
      ).data();

      expect(receipt?.result).toEqual(first);
    }, 60000);

    it("allows only one concurrent request with conflicting operation fingerprints", async () => {
      const owner = user();
      await seed(owner);

      const operationId = randomUUID();

      const inputs = [
        request(operationId, {
          title: "First concurrent update",
        }),
        request(operationId, {
          title: "Second concurrent update",
        }),
      ];

      const outcomes = await Promise.allSettled(
        inputs.map((input) =>
          mutate(owner, input),
        ),
      );

      expect(outcomes.filter(
        (outcome) => outcome.status === "fulfilled",
      )).toHaveLength(1);

      expect(outcomes.filter(
        (outcome) => outcome.status === "rejected",
      )).toHaveLength(1);

      const winnerIndex = outcomes.findIndex(
        (outcome) => outcome.status === "fulfilled",
      );

      const loserIndex = outcomes.findIndex(
        (outcome) => outcome.status === "rejected",
      );

      expect(outcomes[loserIndex]).toMatchObject({
        status: "rejected",
        reason: {
          code: "OPERATION_ID_CONFLICT",
        },
      });

      const winner = outcomes[winnerIndex];

      if (winner.status !== "fulfilled") {
        throw new Error("Missing successful transaction.");
      }

      const stored = await snapshot(owner);

      expect(stored.parent).toMatchObject({
        version: 6,
      });

      expect(stored.step).toMatchObject({
        version: 3,
        title: inputs[winnerIndex].payload.changes
          .title,
      });

      expect(stored.receiptCount).toBe(1);

      expect(await mutate(
        owner,
        inputs[winnerIndex],
      )).toEqual(winner.value);

      await expect(mutate(
        owner,
        inputs[loserIndex],
      )).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(await snapshot(owner)).toEqual(stored);
    }, 60000);

    it("rejects concurrent stale mutations with independent operation identifiers", async () => {
      const owner = user();
      await seed(owner);

      const inputs = [
        request(randomUUID(), {
          title: "First version contender",
        }),
        request(randomUUID(), {
          title: "Second version contender",
        }),
      ];

      const outcomes = await Promise.allSettled(
        inputs.map((input) =>
          mutate(owner, input),
        ),
      );

      expect(outcomes.filter(
        (outcome) => outcome.status === "fulfilled",
      )).toHaveLength(1);

      expect(outcomes.filter(
        (outcome) => outcome.status === "rejected",
      )).toHaveLength(1);

      const winnerIndex = outcomes.findIndex(
        (outcome) => outcome.status === "fulfilled",
      );

      const loserIndex = outcomes.findIndex(
        (outcome) => outcome.status === "rejected",
      );

      expect(outcomes[loserIndex]).toMatchObject({
        status: "rejected",
        reason: {
          code: "VERSION_CONFLICT",
        },
      });

      const stored = await snapshot(owner);

      expect(stored.parent).toMatchObject({
        version: 6,
      });

      expect(stored.step).toMatchObject({
        version: 3,
        title: inputs[winnerIndex].payload.changes
          .title,
      });

      expect(stored.receiptCount).toBe(1);

      expect((
        await receiptReference(
          owner,
          inputs[winnerIndex].operationId,
        ).get()
      ).exists).toBe(true);

      expect((
        await receiptReference(
          owner,
          inputs[loserIndex].operationId,
        ).get()
      ).exists).toBe(false);
    }, 60000);

    it("replays concurrent identical unchanged mutations", async () => {
      const owner = user();
      await seed(owner);

      const input = request(
        randomUUID(),
        { title: "Original step" },
      );

      const before = await snapshot(owner);

      const results = await Promise.all([
        mutate(owner, input),
        mutate(owner, input),
        mutate(owner, input),
      ]);

      for (const result of results) {
        expect(result).toEqual({
          entityId: "step-123",
          version: 2,
          changed: false,
          pathId: "path-123",
          pathVersion: 5,
        });
      }

      expect(await snapshot(owner)).toEqual({
        ...before,
        receiptCount: 1,
      });
    }, 60000);

    it("allows independent concurrent unchanged operation identifiers", async () => {
      const owner = user();
      await seed(owner);

      const before = await snapshot(owner);

      const inputs = Array.from(
        { length: 3 },
        () => request(
          randomUUID(),
          { title: "Original step" },
        ),
      );

      const results = await Promise.all(
        inputs.map((input) =>
          mutate(owner, input),
        ),
      );

      for (const result of results) {
        expect(result).toEqual({
          entityId: "step-123",
          version: 2,
          changed: false,
          pathId: "path-123",
          pathVersion: 5,
        });
      }

      expect(await snapshot(owner)).toEqual({
        ...before,
        receiptCount: 3,
      });

      for (const input of inputs) {
        const receipt = (
          await receiptReference(
            owner,
            input.operationId,
          ).get()
        ).data();

        expect(receipt?.result).toEqual(results[0]);
      }
    }, 60000);

    it("isolates concurrent operation identifiers across users", async () => {
      const firstOwner = user();
      const secondOwner = user();

      await seed(firstOwner);
      await seed(secondOwner);

      const operationId = randomUUID();

      const firstInput = request(operationId, {
        title: "First owner update",
      });

      const secondInput = request(operationId, {
        title: "Second owner update",
      });

      const [first, second] = await Promise.all([
        mutate(firstOwner, firstInput),
        mutate(secondOwner, secondInput),
      ]);

      expect(first).toEqual(second);

      const firstStored = await snapshot(firstOwner);
      const secondStored = await snapshot(secondOwner);

      expect(firstStored.step).toMatchObject({
        userId: firstOwner,
        title: "First owner update",
        version: 3,
      });

      expect(secondStored.step).toMatchObject({
        userId: secondOwner,
        title: "Second owner update",
        version: 3,
      });

      expect(firstStored.parent).toMatchObject({
        userId: firstOwner,
        version: 6,
      });

      expect(secondStored.parent).toMatchObject({
        userId: secondOwner,
        version: 6,
      });

      expect(firstStored.receiptCount).toBe(1);
      expect(secondStored.receiptCount).toBe(1);

      for (const owner of [
        firstOwner,
        secondOwner,
      ]) {
        const receipt = (
          await receiptReference(
            owner,
            operationId,
          ).get()
        ).data();

        expect(receipt).toMatchObject({
          id: operationId,
          userId: owner,
          result: first,
        });
      }

      expect(await mutate(
        firstOwner,
        firstInput,
      )).toEqual(first);

      expect(await mutate(
        secondOwner,
        secondInput,
      )).toEqual(second);

      expect(await snapshot(firstOwner))
        .toEqual(firstStored);

      expect(await snapshot(secondOwner))
        .toEqual(secondStored);
    }, 60000);

    /* =====================================================
       Persisted extended receipt integrity
    ===================================================== */

    const receiptCorruptions: ReadonlyArray<{
      readonly name: string;
      readonly corrupt: (
        receipt: Record<string, unknown>,
      ) => Record<string, unknown>;
    }> = [
      {
        name: "missing parent identifier",
        corrupt: (receipt) => {
          const result = {
            ...(receipt.result as Record<string, unknown>),
          };

          delete result.pathId;

          return { ...receipt, result };
        },
      },
      {
        name: "missing parent version",
        corrupt: (receipt) => {
          const result = {
            ...(receipt.result as Record<string, unknown>),
          };

          delete result.pathVersion;

          return { ...receipt, result };
        },
      },
      ...[
        ["empty parent identifier", { pathId: "" }],
        ["null parent identifier", { pathId: null }],
        ["numeric parent identifier", { pathId: 123 }],
        ["zero parent version", { pathVersion: 0 }],
        ["negative parent version", { pathVersion: -1 }],
        ["fractional parent version", { pathVersion: 1.5 }],
        ["string parent version", { pathVersion: "6" }],
        ["null parent version", { pathVersion: null }],
        ["zero entity version", { version: 0 }],
        ["invalid changed flag", { changed: "true" }],
        ["unexpected result property", { unexpected: true }],
      ].map(([name, changes]) => ({
        name: name as string,
        corrupt: (
          receipt: Record<string, unknown>,
        ) => ({
          ...receipt,
          result: {
            ...(receipt.result as Record<string, unknown>),
            ...(changes as object),
          },
        }),
      })),
      {
        name: "legacy single-entity result",
        corrupt: (receipt) => ({
          ...receipt,
          result: {
            entityId: "step-123",
            version: 3,
            changed: true,
          },
        }),
      },
      {
        name: "null result",
        corrupt: (receipt) => ({
          ...receipt,
          result: null,
        }),
      },
      {
        name: "empty result",
        corrupt: (receipt) => ({
          ...receipt,
          result: {},
        }),
      },
      {
        name: "incorrect receipt owner",
        corrupt: (receipt) => ({
          ...receipt,
          userId: "incorrect-owner",
        }),
      },
      {
        name: "incorrect receipt identifier",
        corrupt: (receipt) => ({
          ...receipt,
          id: "incorrect-operation-id",
        }),
      },
      {
        name: "invalid request fingerprint",
        corrupt: (receipt) => ({
          ...receipt,
          requestFingerprint: "invalid",
        }),
      },
      {
        name: "unsupported operation discriminator",
        corrupt: (receipt) => ({
          ...receipt,
          operationType: "path.unsupportedOperation",
        }),
      },
      {
        name: "invalid completion timestamp",
        corrupt: (receipt) => ({
          ...receipt,
          completedAt: "invalid-timestamp",
        }),
      },
      {
        name: "invalid schema version",
        corrupt: (receipt) => ({
          ...receipt,
          schemaVersion: 0,
        }),
      },
    ];

    async function persistCorruptedReceipt(
      owner: string,
      input: ReturnType<typeof request>,
      corruption: typeof receiptCorruptions[number],
    ) {
      await mutate(owner, input);

      const reference = receiptReference(
        owner,
        input.operationId,
      );

      const original = (await reference.get()).data();

      if (!original) {
        throw new Error("Missing committed test receipt.");
      }

      const corrupted = corruption.corrupt(original);

      await reference.set(corrupted);

      return {
        reference,
        corrupted,
      };
    }

    it.each(receiptCorruptions)(
      "rejects replay with $name without modifying persisted data",
      async (corruption) => {
        const owner = user();
        await seed(owner);

        const input = request();

        const { reference, corrupted } =
          await persistCorruptedReceipt(
            owner,
            input,
            corruption,
          );

        const before = await snapshot(owner);
        const configuration = createExecution();

        await expect(mutate(
          owner,
          input,
          configuration,
        )).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(configuration.execute)
          .not.toHaveBeenCalled();

        expect(await snapshot(owner))
          .toEqual(before);

        expect((await reference.get()).data())
          .toEqual(corrupted);
      },
    );

    it.each(receiptCorruptions)(
      "prioritizes receipt integrity over fingerprint conflict with $name",
      async (corruption) => {
        const owner = user();
        await seed(owner);

        const input = request();

        const { reference, corrupted } =
          await persistCorruptedReceipt(
            owner,
            input,
            corruption,
          );

        const conflictingInput = request(
          input.operationId,
          { title: "Conflicting request" },
          3,
          6,
        );

        const before = await snapshot(owner);
        const configuration = createExecution();

        await expect(mutate(
          owner,
          conflictingInput,
          configuration,
        )).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(configuration.execute)
          .not.toHaveBeenCalled();

        expect(await snapshot(owner))
          .toEqual(before);

        expect((await reference.get()).data())
          .toEqual(corrupted);
      },
    );

    it("classifies a valid receipt with a different fingerprint as a conflict", async () => {
      const owner = user();
      await seed(owner);

      const input = request();

      await mutate(owner, input);

      const reference = receiptReference(
        owner,
        input.operationId,
      );

      const original = (await reference.get()).data();

      const before = await snapshot(owner);
      const configuration = createExecution();

      await expect(mutate(
        owner,
        request(
          input.operationId,
          { title: "Different valid request" },
          3,
          6,
        ),
        configuration,
      )).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(configuration.execute)
        .not.toHaveBeenCalled();

      expect(await snapshot(owner)).toEqual(before);

      expect((await reference.get()).data())
        .toEqual(original);
    });

    /* =====================================================
       Cross-module Firestore receipt compatibility
    ===================================================== */

    const externalModules = [
      {
        name: "Skills",
        operationType: "skill.createSkill",
        execute: executeGrowthSkillMutation,
        payload: {
          title: "TypeScript",
        },
      },
      {
        name: "Learning",
        operationType: "learning.createItem",
        execute: executeGrowthLearningMutation,
        payload: {
          title: "TypeScript course",
          type: "course",
        },
      },
      {
        name: "Practice",
        operationType: "practice.recordSession",
        execute: executeGrowthPracticeMutation,
        payload: {
          title: "Guitar practice",
          startedAt: "2026-12-16T11:00:00.000Z",
          endedAt: "2026-12-16T11:30:00.000Z",
          durationMs: 1800000,
        },
      },
    ] as const;

    function mutateExternal(
      owner: string,
      operationId: string,
      module: typeof externalModules[number],
    ) {
      return module.execute(
        {
          userId: owner,
          request: {
            operationId,
            operationType: module.operationType,
            payload: module.payload,
          },
        },
        {
          database,
          createTimestamp: () => TIMESTAMP,
        },
      );
    }

    async function completeUserSnapshot(owner: string) {
      const references = await database
        .collection(COLLECTIONS.USERS)
        .doc(owner)
        .listCollections();

      const entries = await Promise.all(
        references.map(async (reference) => {
          const documents = await reference.get();

          return [
            reference.id,
            documents.docs
              .map((document) => ({
                id: document.id,
                data: document.data(),
              }))
              .sort((a, b) =>
                a.id.localeCompare(b.id),
              ),
          ] as const;
        }),
      );

      return Object.fromEntries(
        entries.filter(([, documents]) =>
          documents.length > 0,
        ),
      );
    }

    it.each(externalModules)(
      "rejects Path operation identifiers already committed by $name",
      async (module) => {
        const owner = user();
        await seed(owner);

        const input = request();

        const original = await mutateExternal(
          owner,
          input.operationId,
          module,
        );

        const before =
          await completeUserSnapshot(owner);

        const configuration = createExecution();

        await expect(mutate(
          owner,
          input,
          configuration,
        )).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(configuration.execute)
          .not.toHaveBeenCalled();

        expect(await completeUserSnapshot(owner))
          .toEqual(before);

        expect(await mutateExternal(
          owner,
          input.operationId,
          module,
        )).toEqual(original);

        expect(await completeUserSnapshot(owner))
          .toEqual(before);
      },
    );

    it.each(externalModules)(
      "rejects $name operation identifiers already committed by Path",
      async (module) => {
        const owner = user();
        await seed(owner);

        const input = request();
        const original = await mutate(owner, input);

        const before =
          await completeUserSnapshot(owner);

        await expect(mutateExternal(
          owner,
          input.operationId,
          module,
        )).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(await completeUserSnapshot(owner))
          .toEqual(before);

        expect(await mutate(owner, input))
          .toEqual(original);

        expect(await completeUserSnapshot(owner))
          .toEqual(before);
      },
    );

    it.each(externalModules)(
      "rejects corrupted Path receipts before classifying $name conflicts",
      async (module) => {
        const owner = user();
        await seed(owner);

        const input = request();

        await mutate(owner, input);

        const reference = receiptReference(
          owner,
          input.operationId,
        );

        await reference.update({
          "result.pathVersion": 0,
        });

        const before =
          await completeUserSnapshot(owner);

        await expect(mutateExternal(
          owner,
          input.operationId,
          module,
        )).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(await completeUserSnapshot(owner))
          .toEqual(before);
      },
    );

    it.each(externalModules)(
      "rejects corrupted $name receipts before classifying Path conflicts",
      async (module) => {
        const owner = user();
        await seed(owner);

        const input = request();

        await mutateExternal(
          owner,
          input.operationId,
          module,
        );

        const reference = receiptReference(
          owner,
          input.operationId,
        );

        await reference.update({
          "result.version": 0,
        });

        const before =
          await completeUserSnapshot(owner);

        const configuration = createExecution();

        await expect(mutate(
          owner,
          input,
          configuration,
        )).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(configuration.execute)
          .not.toHaveBeenCalled();

        expect(await completeUserSnapshot(owner))
          .toEqual(before);
      },
    );

    it.each(externalModules)(
      "allows independent Path and $name operations for the same user",
      async (module) => {
        const owner = user();
        await seed(owner);

        const input = request();
        const externalOperationId = randomUUID();

        const pathResult = await mutate(
          owner,
          input,
        );

        const externalResult = await mutateExternal(
          owner,
          externalOperationId,
          module,
        );

        expect(
          (await snapshot(owner)).receiptCount,
        ).toBe(2);

        const before =
          await completeUserSnapshot(owner);

        expect(await mutate(owner, input))
          .toEqual(pathResult);

        expect(await mutateExternal(
          owner,
          externalOperationId,
          module,
        )).toEqual(externalResult);

        expect(await completeUserSnapshot(owner))
          .toEqual(before);
      },
    );

    it.each(externalModules)(
      "isolates shared operation identifiers between Path and $name users",
      async (module) => {
        const pathOwner = user();
        const externalOwner = user();

        await seed(pathOwner);

        const input = request();

        const pathResult = await mutate(
          pathOwner,
          input,
        );

        const externalResult = await mutateExternal(
          externalOwner,
          input.operationId,
          module,
        );

        const pathBefore =
          await completeUserSnapshot(pathOwner);

        const externalBefore =
          await completeUserSnapshot(externalOwner);

        expect(await mutate(pathOwner, input))
          .toEqual(pathResult);

        expect(await mutateExternal(
          externalOwner,
          input.operationId,
          module,
        )).toEqual(externalResult);

        expect(await completeUserSnapshot(pathOwner))
          .toEqual(pathBefore);

        expect(await completeUserSnapshot(externalOwner))
          .toEqual(externalBefore);

        expect(
          (await snapshot(pathOwner)).receiptCount,
        ).toBe(1);

        expect(
          (await snapshot(externalOwner)).receiptCount,
        ).toBe(1);
      },
    );
  },
);
