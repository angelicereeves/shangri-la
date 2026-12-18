import {
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from "vitest";

import type {
  Firestore,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: vi.fn(),
}));

vi.mock("./personalEntityExecution", () => ({
  executeGrowthCreateInterest: vi.fn(),
  executeGrowthUpdateInterest: vi.fn(),
  executeGrowthArchiveInterest: vi.fn(),
  executeGrowthRestoreInterest: vi.fn(),
  executeGrowthCreateDevelopmentArea: vi.fn(),
  executeGrowthUpdateDevelopmentArea: vi.fn(),
  executeGrowthArchiveDevelopmentArea: vi.fn(),
  executeGrowthRestoreDevelopmentArea: vi.fn(),
}));

import { COLLECTIONS } from "@/config/database";

import {
  growthCollectionPathString,
  growthDocumentPathString,
} from "@/lib/firebase/growthPaths";

import {
  GROWTH_PERSONAL_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/personalMutations";

import {
  GROWTH_PERSONAL_OPERATION_TYPES,
} from "@/types/growth/personalOperations";

import {
  executeGrowthPersonalMutation,
} from "./executeMutation";

import type {
  GrowthEntityTransactionDependencies,
} from "../executeEntityMutation";

import type {
  GrowthPersonalMutationResult,
} from "./personalEntityExecution";

import {
  executeGrowthCreateInterest,
  executeGrowthUpdateInterest,
  executeGrowthArchiveInterest,
  executeGrowthRestoreInterest,
  executeGrowthCreateDevelopmentArea,
  executeGrowthUpdateDevelopmentArea,
  executeGrowthArchiveDevelopmentArea,
  executeGrowthRestoreDevelopmentArea,
} from "./personalEntityExecution";

/* =========================================================
   Authoritative test values
========================================================= */

const userId = "personal-runner-user";
const timestamp = "2026-12-17T12:00:00.000Z";
const operationId = "personal-operation-1";
const existingEntityId = "existing-personal-entity";
const generatedEntityId = "generated-personal-entity";

const creationResult = {
  entityId: generatedEntityId,
  version: 1,
  changed: true,
};

const existingResult = {
  entityId: existingEntityId,
  version: 2,
  changed: true,
};

const versionedPayload = {
  entityId: existingEntityId,
  expectedVersion: 1,
};

const updatePayload = {
  ...versionedPayload,
  changes: {
    title: "Updated personal title",
  },
};

/* =========================================================
   Operation dispatch matrix
========================================================= */

const operationCases = [
  {
    operationType: "personal.createInterest",
    collection: COLLECTIONS.GROWTH_INTERESTS,
    handler: vi.mocked(executeGrowthCreateInterest),
    payload: {
      title: "Learn Guitar",
    },
    creation: true,
  },
  {
    operationType: "personal.updateInterest",
    collection: COLLECTIONS.GROWTH_INTERESTS,
    handler: vi.mocked(executeGrowthUpdateInterest),
    payload: updatePayload,
    creation: false,
  },
  {
    operationType: "personal.archiveInterest",
    collection: COLLECTIONS.GROWTH_INTERESTS,
    handler: vi.mocked(executeGrowthArchiveInterest),
    payload: versionedPayload,
    creation: false,
  },
  {
    operationType: "personal.restoreInterest",
    collection: COLLECTIONS.GROWTH_INTERESTS,
    handler: vi.mocked(executeGrowthRestoreInterest),
    payload: versionedPayload,
    creation: false,
  },
  {
    operationType: "personal.createDevelopmentArea",
    collection: COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    handler: vi.mocked(executeGrowthCreateDevelopmentArea),
    payload: {
      title: "Communication",
      desiredOutcome: "Communicate more effectively",
    },
    creation: true,
  },
  {
    operationType: "personal.updateDevelopmentArea",
    collection: COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    handler: vi.mocked(executeGrowthUpdateDevelopmentArea),
    payload: {
      ...versionedPayload,
      changes: {
        desiredOutcome: "Improved communication",
      },
    },
    creation: false,
  },
  {
    operationType: "personal.archiveDevelopmentArea",
    collection: COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    handler: vi.mocked(executeGrowthArchiveDevelopmentArea),
    payload: versionedPayload,
    creation: false,
  },
  {
    operationType: "personal.restoreDevelopmentArea",
    collection: COLLECTIONS.GROWTH_DEVELOPMENT_AREAS,
    handler: vi.mocked(executeGrowthRestoreDevelopmentArea),
    payload: versionedPayload,
    creation: false,
  },
] as const;

type OperationCase = typeof operationCases[number];

const handlers = operationCases.map(
  (candidate) => candidate.handler,
);

function createRequest(
  candidate: OperationCase,
) {
  return {
    operationId,
    operationType: candidate.operationType,
    payload: structuredClone(candidate.payload),
  };
}

/* =========================================================
   Transaction harness
========================================================= */

interface TestReference {
  readonly id: string;
  readonly path: string;
}

interface TransactionHarnessOptions {
  readonly attempts?: number;
  readonly commitError?: Error;
  readonly beforeRetry?: (
    attempt: number,
    replaceReceipt: (receipt: unknown) => void,
  ) => void;
}

function createHarness(
  initialReceipt?: unknown,
  options: TransactionHarnessOptions = {},
) {
  let storedReceipt = structuredClone(initialReceipt);

  const events: string[] = [];

  const doc = vi.fn(
    (path: string): TestReference => ({
      id: path.split("/").at(-1)!,
      path,
    }),
  );

  const allocateDocument = vi.fn(
    (path: string): TestReference => ({
      id: generatedEntityId,
      path: `${path}/${generatedEntityId}`,
    }),
  );

  const collection = vi.fn(
    (path: string) => ({
      doc: () => allocateDocument(path),
    }),
  );

  const get = vi.fn(
    async (reference: TestReference) => {
      events.push(`read:${reference.path}`);

      const receipt = structuredClone(storedReceipt);

      return {
        id: reference.id,
        ref: reference,
        exists: receipt !== undefined,
        data: () => structuredClone(receipt),
      };
    },
  );

  const create = vi.fn(
    (
      reference: TestReference,
      receipt: unknown,
    ) => {
      events.push(`create:${reference.path}`);
      return receipt;
    },
  );

  const transaction = {
    get,
    create,
  };

  const runTransaction = vi.fn(
    async (
      callback: (
        transaction: {
          get: typeof get;
          create: typeof create;
        },
      ) => Promise<unknown>,
    ) => {
      const attempts = options.attempts ?? 1;

      for (
        let attempt = 1;
        attempt <= attempts;
        attempt += 1
      ) {
        const pendingReceipts: unknown[] = [];

        create.mockImplementation(
          (reference, receipt) => {
            events.push(`create:${reference.path}`);

            pendingReceipts.push(
              structuredClone(receipt),
            );

            return receipt;
          },
        );

        const result = await callback(transaction);

        if (attempt < attempts) {
          options.beforeRetry?.(
            attempt,
            (receipt) => {
              storedReceipt = structuredClone(receipt);
            },
          );

          continue;
        }

        if (options.commitError) {
          throw options.commitError;
        }

        for (const receipt of pendingReceipts) {
          storedReceipt = receipt;
        }

        return result;
      }

      throw new Error(
        "Personal transaction attempts exhausted.",
      );
    },
  );

  const createTimestamp = vi.fn(
    () => timestamp,
  );

  const database = {
    doc,
    collection,
    runTransaction,
  } as unknown as Firestore;

  const dependencies: GrowthEntityTransactionDependencies = {
    database,
    createTimestamp,
  };

  return {
    dependencies,
    database,
    transaction,
    doc,
    collection,
    allocateDocument,
    get,
    create,
    runTransaction,
    createTimestamp,
    events,

    getStoredReceipt: () =>
      structuredClone(storedReceipt),
  };
}

/* =========================================================
   Mock isolation
========================================================= */

beforeEach(() => {
  vi.resetAllMocks();

  for (const candidate of operationCases) {
    candidate.handler.mockResolvedValue(
      candidate.creation
        ? { ...creationResult }
        : { ...existingResult },
    );
  }
});

/* =========================================================
   Complete operation coverage
========================================================= */

describe("Personal runner operation coverage", () => {
  it("covers every registered personal operation exactly once", () => {
    expect(
      operationCases.map(
        (candidate) => candidate.operationType,
      ).sort(),
    ).toEqual(
      [...GROWTH_PERSONAL_OPERATION_TYPES].sort(),
    );

    expect(new Set(handlers).size).toBe(8);
  });
});

/* =========================================================
   Operation dispatch
========================================================= */

describe.each(operationCases)(
  "$operationType transaction dispatch",
  (candidate) => {
    it("preserves the public result contract", async () => {
      const harness = createHarness();

      const pending = executeGrowthPersonalMutation(
        {
          userId,
          request: createRequest(candidate),
        },
        harness.dependencies,
      );

      expectTypeOf(pending).toEqualTypeOf<
        Promise<GrowthPersonalMutationResult>
      >();

      expect(await pending).toStrictEqual(
        candidate.creation
          ? creationResult
          : existingResult,
      );
    });

    it("invokes only the corresponding execution handler", async () => {
      const harness = createHarness();

      await executeGrowthPersonalMutation(
        {
          userId,
          request: createRequest(candidate),
        },
        harness.dependencies,
      );

      for (const handler of handlers) {
        expect(handler).toHaveBeenCalledTimes(
          handler === candidate.handler ? 1 : 0,
        );
      }
    });

    it("provides the authoritative transaction context", async () => {
      const harness = createHarness();

      await executeGrowthPersonalMutation(
        {
          userId,
          request: createRequest(candidate),
        },
        harness.dependencies,
      );

      const context =
        candidate.handler.mock.calls[0]![0];

      expect(context.userId).toBe(userId);
      expect(context.timestamp).toBe(timestamp);
      expect(context.database).toBe(harness.database);
      expect(context.transaction).toBe(harness.transaction);
    });

    it("provides the canonical parsed request", async () => {
      const harness = createHarness();
      const request = createRequest(candidate);

      const expected =
        GROWTH_PERSONAL_REQUEST_SCHEMAS[
          candidate.operationType
        ].parse(request);

      await executeGrowthPersonalMutation(
        { userId, request },
        harness.dependencies,
      );

      expect(
        candidate.handler.mock.calls[0]![1],
      ).toStrictEqual(expected);
    });

    it("provides the correct handler arguments", async () => {
      const harness = createHarness();

      await executeGrowthPersonalMutation(
        {
          userId,
          request: createRequest(candidate),
        },
        harness.dependencies,
      );

      const args =
        candidate.handler.mock.calls[0]!;

      if (candidate.creation) {
        expect(args).toHaveLength(3);

        expect(args[2]).toStrictEqual({
          entityId: generatedEntityId,
        });
      } else {
        expect(args).toHaveLength(2);

        expect(args[1].payload).toMatchObject({
          entityId: existingEntityId,
          expectedVersion: 1,
        });
      }
    });

    it("opens exactly one transaction", async () => {
      const harness = createHarness();

      await executeGrowthPersonalMutation(
        {
          userId,
          request: createRequest(candidate),
        },
        harness.dependencies,
      );

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);
    });

    it("reads the owner-scoped receipt before execution", async () => {
      const harness = createHarness();

      const receiptPath = growthDocumentPathString(
        userId,
        COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
        operationId,
      );

      await executeGrowthPersonalMutation(
        {
          userId,
          request: createRequest(candidate),
        },
        harness.dependencies,
      );

      expect(harness.get).toHaveBeenCalledWith({
        id: operationId,
        path: receiptPath,
      });

      expect(
        harness.get.mock.invocationCallOrder[0]!,
      ).toBeLessThan(
        candidate.handler.mock.invocationCallOrder[0]!,
      );
    });

    it("stages the receipt only after handler execution", async () => {
      const harness = createHarness();

      await executeGrowthPersonalMutation(
        {
          userId,
          request: createRequest(candidate),
        },
        harness.dependencies,
      );

      expect(harness.create).toHaveBeenCalledTimes(1);

      expect(
        candidate.handler.mock.invocationCallOrder[0]!,
      ).toBeLessThan(
        harness.create.mock.invocationCallOrder[0]!,
      );
    });

    it("persists the corresponding operation result", async () => {
      const harness = createHarness();

      await executeGrowthPersonalMutation(
        {
          userId,
          request: createRequest(candidate),
        },
        harness.dependencies,
      );

      expect(
        harness.getStoredReceipt(),
      ).toMatchObject({
        userId,
        id: operationId,
        operationType: candidate.operationType,
        completedAt: timestamp,
        result: candidate.creation
          ? creationResult
          : existingResult,
      });
    });

    it("does not mutate the caller's request", async () => {
      const harness = createHarness();

      const request = createRequest(candidate);
      const original = structuredClone(request);

      Object.freeze(request.payload);
      Object.freeze(request);

      await executeGrowthPersonalMutation(
        { userId, request },
        harness.dependencies,
      );

      expect(request).toStrictEqual(original);

      expect(
        candidate.handler.mock.calls[0]![1],
      ).not.toBe(request);
    });

    it("allocates identifiers only for creation operations", async () => {
      const harness = createHarness();

      await executeGrowthPersonalMutation(
        {
          userId,
          request: createRequest(candidate),
        },
        harness.dependencies,
      );

      if (candidate.creation) {
        const expectedPath = growthCollectionPathString(
          userId,
          candidate.collection,
        );

        expect(harness.collection)
          .toHaveBeenCalledExactlyOnceWith(expectedPath);

        expect(harness.allocateDocument)
          .toHaveBeenCalledExactlyOnceWith(expectedPath);
      } else {
        expect(harness.collection)
          .not.toHaveBeenCalled();

        expect(harness.allocateDocument)
          .not.toHaveBeenCalled();
      }
    });
  },
);

/* =========================================================
   Invalid request boundaries
========================================================= */

describe("Personal runner request validation", () => {
  it.each([
    null,
    undefined,
    false,
    123,
    "personal.createInterest",
    [],
    {},
    { operationType: "personal.createInterest" },
    {
      operationId,
      operationType: "personal.unknown",
      payload: {},
    },
    {
      operationId,
      operationType: "personal.deleteInterest",
      payload: {},
    },
    {
      operationId,
      operationType: "skill.createSkill",
      payload: {},
    },
    {
      operationId,
      operationType: "path.createPath",
      payload: {},
    },
    {
      operationId,
      operationType: "personal.constructor",
      payload: {},
    },
    {
      operationId,
      operationType: "personal.__proto__",
      payload: {},
    },
  ])(
    "rejects invalid request %j before persistence",
    async (request) => {
      const harness = createHarness();

      await expect(
        executeGrowthPersonalMutation(
          { userId, request },
          harness.dependencies,
        ),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(harness.doc).not.toHaveBeenCalled();
      expect(harness.collection).not.toHaveBeenCalled();
      expect(harness.runTransaction).not.toHaveBeenCalled();
      expect(harness.createTimestamp).not.toHaveBeenCalled();

      for (const handler of handlers) {
        expect(handler).not.toHaveBeenCalled();
      }
    },
  );
});

/* =========================================================
   Operation-specific validation boundaries
========================================================= */

describe.each(operationCases)(
  "$operationType validation boundaries",
  (candidate) => {
    it.each([
      null,
      [],
      {},
      { unexpected: true },
      { userId: "foreign-user" },
    ])(
      "rejects malformed payload %j",
      async (payload) => {
        const harness = createHarness();

        await expect(
          executeGrowthPersonalMutation(
            {
              userId,
              request: {
                ...createRequest(candidate),
                payload,
              },
            },
            harness.dependencies,
          ),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(harness.runTransaction)
          .not.toHaveBeenCalled();

        expect(harness.allocateDocument)
          .not.toHaveBeenCalled();

        expect(harness.doc)
          .not.toHaveBeenCalled();

        for (const handler of handlers) {
          expect(handler).not.toHaveBeenCalled();
        }
      },
    );

    it.each([
      "",
      " ",
      " user-123",
      "user-123 ",
      "user/123",
      ".",
      "..",
    ])(
      "rejects invalid user identity %j",
      async (invalidUserId) => {
        const harness = createHarness();

        await expect(
          executeGrowthPersonalMutation(
            {
              userId: invalidUserId,
              request: createRequest(candidate),
            },
            harness.dependencies,
          ),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(harness.doc).not.toHaveBeenCalled();
        expect(harness.collection).not.toHaveBeenCalled();
        expect(harness.runTransaction).not.toHaveBeenCalled();
        expect(harness.createTimestamp).not.toHaveBeenCalled();

        for (const handler of handlers) {
          expect(handler).not.toHaveBeenCalled();
        }
      },
    );

    it("rejects client-supplied ownership metadata", async () => {
      const harness = createHarness();

      const request = {
        ...createRequest(candidate),
        userId: "foreign-user",
      };

      await expect(
        executeGrowthPersonalMutation(
          { userId, request },
          harness.dependencies,
        ),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(harness.runTransaction)
        .not.toHaveBeenCalled();
    });

    it("rejects client-supplied controlled payload metadata", async () => {
      const harness = createHarness();

      const request = createRequest(candidate);

      await expect(
        executeGrowthPersonalMutation(
          {
            userId,
            request: {
              ...request,
              payload: {
                ...request.payload,
                version: 99,
                createdAt: timestamp,
              },
            },
          },
          harness.dependencies,
        ),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(harness.runTransaction)
        .not.toHaveBeenCalled();

      expect(harness.allocateDocument)
        .not.toHaveBeenCalled();
    });
  },
);

/* =========================================================
   Identifier allocation and transaction retry stability
========================================================= */

const creationCases = operationCases.filter(
  (candidate) => candidate.creation,
);

const existingEntityCases = operationCases.filter(
  (candidate) => !candidate.creation,
);

describe.each(creationCases)(
  "$operationType identifier allocation",
  (candidate) => {
    it("allocates the identifier before opening the transaction", async () => {
      const harness = createHarness();

      await executeGrowthPersonalMutation(
        {
          userId,
          request: createRequest(candidate),
        },
        harness.dependencies,
      );

      expect(
        harness.allocateDocument.mock.invocationCallOrder[0]!,
      ).toBeLessThan(
        harness.runTransaction.mock.invocationCallOrder[0]!,
      );
    });

    it.each([2, 3, 5])(
      "allocates only once across %i transaction attempts",
      async (attempts) => {
        const harness = createHarness(
          undefined,
          { attempts },
        );

        await expect(
          executeGrowthPersonalMutation(
            {
              userId,
              request: createRequest(candidate),
            },
            harness.dependencies,
          ),
        ).resolves.toStrictEqual(creationResult);

        expect(harness.allocateDocument)
          .toHaveBeenCalledTimes(1);

        expect(harness.collection)
          .toHaveBeenCalledTimes(1);

        expect(harness.runTransaction)
          .toHaveBeenCalledTimes(1);

        expect(candidate.handler)
          .toHaveBeenCalledTimes(attempts);

        expect(harness.createTimestamp)
          .toHaveBeenCalledTimes(attempts);

        for (const args of candidate.handler.mock.calls) {
          expect(args[2]).toStrictEqual({
            entityId: generatedEntityId,
          });
        }
      },
    );

    it("provides independent identifier objects to retry attempts", async () => {
      const harness = createHarness(
        undefined,
        { attempts: 3 },
      );

      await executeGrowthPersonalMutation(
        {
          userId,
          request: createRequest(candidate),
        },
        harness.dependencies,
      );

      const identifiers =
        candidate.handler.mock.calls.map(
          (args) => args[2],
        );

      expect(new Set(identifiers).size).toBe(3);

      for (const identifier of identifiers) {
        expect(identifier).toStrictEqual({
          entityId: generatedEntityId,
        });
      }
    });

    it("allocates from the correct entity collection", async () => {
      const harness = createHarness();

      await executeGrowthPersonalMutation(
        {
          userId,
          request: createRequest(candidate),
        },
        harness.dependencies,
      );

      const expectedPath = growthCollectionPathString(
        userId,
        candidate.collection,
      );

      const oppositeCollection =
        candidate.collection === COLLECTIONS.GROWTH_INTERESTS
          ? COLLECTIONS.GROWTH_DEVELOPMENT_AREAS
          : COLLECTIONS.GROWTH_INTERESTS;

      const oppositePath = growthCollectionPathString(
        userId,
        oppositeCollection,
      );

      expect(harness.allocateDocument)
        .toHaveBeenCalledExactlyOnceWith(expectedPath);

      expect(harness.collection)
        .not.toHaveBeenCalledWith(oppositePath);
    });

    it.each([
      "personal-user-alpha",
      "personal-user-beta",
      "personal-user-gamma",
    ])(
      "allocates identifiers within the scope of %s",
      async (owner) => {
        const harness = createHarness();

        await executeGrowthPersonalMutation(
          {
            userId: owner,
            request: createRequest(candidate),
          },
          harness.dependencies,
        );

        expect(harness.allocateDocument)
          .toHaveBeenCalledExactlyOnceWith(
            growthCollectionPathString(
              owner,
              candidate.collection,
            ),
          );

        expect(harness.get)
          .toHaveBeenCalledExactlyOnceWith({
            id: operationId,
            path: growthDocumentPathString(
              owner,
              COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
              operationId,
            ),
          });

        expect(
          candidate.handler.mock.calls[0]![0].userId,
        ).toBe(owner);

        expect(harness.getStoredReceipt())
          .toMatchObject({
            id: operationId,
            userId: owner,
          });
      },
    );

    it("does not open a transaction when identifier allocation fails", async () => {
      const harness = createHarness();

      const failure = new Error(
        "Identifier allocation failed.",
      );

      harness.allocateDocument.mockImplementationOnce(
        () => {
          throw failure;
        },
      );

      await expect(
        executeGrowthPersonalMutation(
          {
            userId,
            request: createRequest(candidate),
          },
          harness.dependencies,
        ),
      ).rejects.toBe(failure);

      expect(harness.runTransaction)
        .not.toHaveBeenCalled();

      expect(harness.createTimestamp)
        .not.toHaveBeenCalled();

      expect(harness.get)
        .not.toHaveBeenCalled();

      expect(harness.create)
        .not.toHaveBeenCalled();

      expect(harness.getStoredReceipt())
        .toBeUndefined();

      for (const handler of handlers) {
        expect(handler).not.toHaveBeenCalled();
      }
    });
  },
);

/* =========================================================
   Existing entity identifier preservation
========================================================= */

describe.each(existingEntityCases)(
  "$operationType existing identifier preservation",
  (candidate) => {
    it.each([2, 3, 5])(
      "preserves the requested identifier across %i attempts",
      async (attempts) => {
        const harness = createHarness(
          undefined,
          { attempts },
        );

        await expect(
          executeGrowthPersonalMutation(
            {
              userId,
              request: createRequest(candidate),
            },
            harness.dependencies,
          ),
        ).resolves.toStrictEqual(existingResult);

        expect(harness.collection)
          .not.toHaveBeenCalled();

        expect(harness.allocateDocument)
          .not.toHaveBeenCalled();

        expect(candidate.handler)
          .toHaveBeenCalledTimes(attempts);

        for (const args of candidate.handler.mock.calls) {
          expect(args).toHaveLength(2);

          expect(args[1].payload).toMatchObject({
            entityId: existingEntityId,
            expectedVersion: 1,
          });
        }
      },
    );

    it.each([
      "personal-entity-alpha",
      "personal-entity-beta",
      "personal-entity-gamma",
    ])(
      "preserves the supplied entity identifier %s",
      async (entityId) => {
        const harness = createHarness();

        const request = createRequest(candidate);

        const result = {
          ...existingResult,
          entityId,
        };

        candidate.handler.mockResolvedValue(result);

        await expect(
          executeGrowthPersonalMutation(
            {
              userId,
              request: {
                ...request,
                payload: {
                  ...request.payload,
                  entityId,
                },
              },
            },
            harness.dependencies,
          ),
        ).resolves.toStrictEqual(result);

        expect(
          candidate.handler.mock.calls[0]![1].payload,
        ).toMatchObject({
          entityId,
        });

        expect(harness.allocateDocument)
          .not.toHaveBeenCalled();

        expect(harness.getStoredReceipt())
          .toMatchObject({
            result,
          });
      },
    );

    it("does not allocate an identifier when execution fails", async () => {
      const harness = createHarness();

      const failure = new Error(
        "Existing entity execution failed.",
      );

      candidate.handler.mockRejectedValueOnce(failure);

      await expect(
        executeGrowthPersonalMutation(
          {
            userId,
            request: createRequest(candidate),
          },
          harness.dependencies,
        ),
      ).rejects.toBe(failure);

      expect(harness.collection)
        .not.toHaveBeenCalled();

      expect(harness.allocateDocument)
        .not.toHaveBeenCalled();

      expect(harness.create)
        .not.toHaveBeenCalled();

      expect(harness.getStoredReceipt())
        .toBeUndefined();
    });
  },
);

/* =========================================================
   Personal operation receipt persistence and replay
========================================================= */

describe.each(operationCases)(
  "$operationType receipt persistence and replay",
  (candidate) => {
    it("replays the original result without executing the handler again", async () => {
      const harness = createHarness();

      const input = {
        userId,
        request: createRequest(candidate),
      };

      const original = await executeGrowthPersonalMutation(
        input,
        harness.dependencies,
      );

      const replay = await executeGrowthPersonalMutation(
        input,
        harness.dependencies,
      );

      expect(replay).toStrictEqual(original);

      expect(candidate.handler)
        .toHaveBeenCalledTimes(1);

      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(harness.get)
        .toHaveBeenCalledTimes(2);

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(2);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);
    });

    it.each([2, 3, 5])(
      "preserves the original result across %i repeated requests",
      async (repetitions) => {
        const harness = createHarness();

        const input = {
          userId,
          request: createRequest(candidate),
        };

        const original = await executeGrowthPersonalMutation(
          input,
          harness.dependencies,
        );

        for (
          let index = 0;
          index < repetitions;
          index += 1
        ) {
          const replay =
            await executeGrowthPersonalMutation(
              input,
              harness.dependencies,
            );

          expect(replay).toStrictEqual(original);
        }

        expect(candidate.handler)
          .toHaveBeenCalledTimes(1);

        expect(harness.create)
          .toHaveBeenCalledTimes(1);

        expect(harness.get)
          .toHaveBeenCalledTimes(repetitions + 1);

        expect(harness.createTimestamp)
          .toHaveBeenCalledTimes(1);
      },
    );

    it("preserves the original persisted receipt during replay", async () => {
      const harness = createHarness();

      const input = {
        userId,
        request: createRequest(candidate),
      };

      await executeGrowthPersonalMutation(
        input,
        harness.dependencies,
      );

      const originalReceipt =
        harness.getStoredReceipt();

      harness.createTimestamp.mockReturnValue(
        "2026-12-19T12:00:00.000Z",
      );

      await executeGrowthPersonalMutation(
        input,
        harness.dependencies,
      );

      expect(harness.getStoredReceipt())
        .toStrictEqual(originalReceipt);

      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);
    });

    it("replays successfully in an independent runner invocation", async () => {
      const originalHarness = createHarness();

      const input = {
        userId,
        request: createRequest(candidate),
      };

      const original = await executeGrowthPersonalMutation(
        input,
        originalHarness.dependencies,
      );

      const replayHarness = createHarness(
        originalHarness.getStoredReceipt(),
      );

      candidate.handler.mockClear();

      await expect(
        executeGrowthPersonalMutation(
          {
            userId,
            request: structuredClone(input.request),
          },
          replayHarness.dependencies,
        ),
      ).resolves.toStrictEqual(original);

      expect(candidate.handler)
        .not.toHaveBeenCalled();

      expect(replayHarness.create)
        .not.toHaveBeenCalled();

      expect(replayHarness.createTimestamp)
        .not.toHaveBeenCalled();

      expect(replayHarness.get)
        .toHaveBeenCalledTimes(1);

      expect(replayHarness.getStoredReceipt())
        .toStrictEqual(
          originalHarness.getStoredReceipt(),
        );
    });

    it("does not execute a failing handler during receipt replay", async () => {
      const harness = createHarness();

      const input = {
        userId,
        request: createRequest(candidate),
      };

      const original = await executeGrowthPersonalMutation(
        input,
        harness.dependencies,
      );

      candidate.handler.mockClear();

      candidate.handler.mockRejectedValue(
        new Error("Handler must not execute during replay."),
      );

      await expect(
        executeGrowthPersonalMutation(
          input,
          harness.dependencies,
        ),
      ).resolves.toStrictEqual(original);

      expect(candidate.handler)
        .not.toHaveBeenCalled();

      expect(harness.create)
        .toHaveBeenCalledTimes(1);
    });

    it("returns independent result objects during replay", async () => {
      const harness = createHarness();

      const input = {
        userId,
        request: createRequest(candidate),
      };

      const original = await executeGrowthPersonalMutation(
        input,
        harness.dependencies,
      );

      const replay = await executeGrowthPersonalMutation(
        input,
        harness.dependencies,
      );

      expect(replay).toStrictEqual(original);
      expect(replay).not.toBe(original);
    });

    it("protects persisted receipt data from caller result mutation", async () => {
      const harness = createHarness();

      const input = {
        userId,
        request: createRequest(candidate),
      };

      const original = await executeGrowthPersonalMutation(
        input,
        harness.dependencies,
      );

      const expected = structuredClone(original);

      const originalReceipt =
        harness.getStoredReceipt();

      Reflect.set(original, "entityId", "modified-by-caller");
      Reflect.set(original, "version", 999);
      Reflect.set(original, "changed", false);

      const replay = await executeGrowthPersonalMutation(
        input,
        harness.dependencies,
      );

      expect(replay).toStrictEqual(expected);

      expect(harness.getStoredReceipt())
        .toStrictEqual(originalReceipt);
    });

    it("does not invoke unrelated handlers during replay", async () => {
      const harness = createHarness();

      const input = {
        userId,
        request: createRequest(candidate),
      };

      await executeGrowthPersonalMutation(
        input,
        harness.dependencies,
      );

      for (const handler of handlers) {
        handler.mockClear();
      }

      await executeGrowthPersonalMutation(
        input,
        harness.dependencies,
      );

      for (const handler of handlers) {
        expect(handler).not.toHaveBeenCalled();
      }
    });
  },
);

/* =========================================================
   Canonical creation request replay
========================================================= */

describe.each(creationCases)(
  "$operationType canonical creation replay",
  (candidate) => {
    it("replays equivalent requests with explicit default fields", async () => {
      const harness = createHarness();

      const request = createRequest(candidate);

      const original = await executeGrowthPersonalMutation(
        { userId, request },
        harness.dependencies,
      );

      const replay = await executeGrowthPersonalMutation(
        {
          userId,
          request: {
            ...request,
            payload: {
              ...request.payload,
              favorite: false,
              tagIds: [],
            },
          },
        },
        harness.dependencies,
      );

      expect(replay).toStrictEqual(original);

      expect(candidate.handler)
        .toHaveBeenCalledTimes(1);

      expect(harness.create)
        .toHaveBeenCalledTimes(1);
    });

    it("returns the original entity ID even when replay allocates a different candidate ID", async () => {
      const originalHarness = createHarness();

      const input = {
        userId,
        request: createRequest(candidate),
      };

      const original = await executeGrowthPersonalMutation(
        input,
        originalHarness.dependencies,
      );

      const replayHarness = createHarness(
        originalHarness.getStoredReceipt(),
      );

      replayHarness.allocateDocument.mockImplementation(
        (path) => ({
          id: "unused-replay-identifier",
          path: `${path}/unused-replay-identifier`,
        }),
      );

      candidate.handler.mockClear();

      const replay = await executeGrowthPersonalMutation(
        input,
        replayHarness.dependencies,
      );

      expect(replay).toStrictEqual(original);

      expect(replay.entityId)
        .toBe(generatedEntityId);

      expect(replayHarness.allocateDocument)
        .toHaveBeenCalledTimes(1);

      expect(candidate.handler)
        .not.toHaveBeenCalled();

      expect(replayHarness.create)
        .not.toHaveBeenCalled();
    });
  },
);

/* =========================================================
   Unchanged update receipt replay
========================================================= */

describe.each(
  operationCases.filter(
    (candidate) =>
      candidate.operationType === "personal.updateInterest" ||
      candidate.operationType === "personal.updateDevelopmentArea",
  ),
)(
  "$operationType unchanged result replay",
  (candidate) => {
    it.each([1, 2, 10, 100])(
      "persists and replays unchanged results at version %i",
      async (version) => {
        const harness = createHarness();

        const result = {
          entityId: existingEntityId,
          version,
          changed: false,
        };

        candidate.handler.mockResolvedValue(result);

        const request = createRequest(candidate);

        const input = {
          userId,
          request: {
            ...request,
            payload: {
              ...request.payload,
              expectedVersion: version,
            },
          },
        };

        await expect(
          executeGrowthPersonalMutation(
            input,
            harness.dependencies,
          ),
        ).resolves.toStrictEqual(result);

        await expect(
          executeGrowthPersonalMutation(
            input,
            harness.dependencies,
          ),
        ).resolves.toStrictEqual(result);

        expect(candidate.handler)
          .toHaveBeenCalledTimes(1);

        expect(harness.create)
          .toHaveBeenCalledTimes(1);

        expect(harness.getStoredReceipt())
          .toMatchObject({
            result,
          });
      },
    );
  },
);

/* =========================================================
   Operation ID conflict protection
========================================================= */

describe.each(operationCases)(
  "$operationType operation ID conflicts",
  (candidate) => {
    it.each(
      operationCases.filter(
        (other) =>
          other.operationType !== candidate.operationType,
      ),
    )(
      "rejects reuse by $operationType",
      async (other) => {
        const harness = createHarness();

        await executeGrowthPersonalMutation(
          {
            userId,
            request: createRequest(candidate),
          },
          harness.dependencies,
        );

        const originalReceipt =
          harness.getStoredReceipt();

        for (const handler of handlers) {
          handler.mockClear();
        }

        harness.create.mockClear();
        harness.createTimestamp.mockClear();

        await expect(
          executeGrowthPersonalMutation(
            {
              userId,
              request: createRequest(other),
            },
            harness.dependencies,
          ),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        for (const handler of handlers) {
          expect(handler).not.toHaveBeenCalled();
        }

        expect(harness.create)
          .not.toHaveBeenCalled();

        expect(harness.createTimestamp)
          .not.toHaveBeenCalled();

        expect(harness.getStoredReceipt())
          .toStrictEqual(originalReceipt);
      },
    );

    it("preserves successful replay after a conflicting request", async () => {
      const harness = createHarness();

      const input = {
        userId,
        request: createRequest(candidate),
      };

      const original =
        await executeGrowthPersonalMutation(
          input,
          harness.dependencies,
        );

      const originalReceipt =
        harness.getStoredReceipt();

      const other = operationCases.find(
        (entry) =>
          entry.operationType !== candidate.operationType,
      )!;

      await expect(
        executeGrowthPersonalMutation(
          {
            userId,
            request: createRequest(other),
          },
          harness.dependencies,
        ),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      await expect(
        executeGrowthPersonalMutation(
          input,
          harness.dependencies,
        ),
      ).resolves.toStrictEqual(original);

      expect(candidate.handler)
        .toHaveBeenCalledTimes(1);

      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.getStoredReceipt())
        .toStrictEqual(originalReceipt);
    });
  },
);

/* =========================================================
   Creation payload conflicts
========================================================= */

describe.each(creationCases)(
  "$operationType creation payload conflicts",
  (candidate) => {
    it.each([
      { title: "Different personal title" },
      { description: "Different description" },
      { motivation: "Different motivation" },
      { notes: "Different notes" },
      { favorite: true },
      { tagIds: ["different-tag"] },
      {
        organization: {
          kind: "domain",
          id: "different-domain",
        },
      },
    ])(
      "rejects changed creation payload %j",
      async (changes) => {
        const harness = createHarness();

        const request = createRequest(candidate);

        await executeGrowthPersonalMutation(
          { userId, request },
          harness.dependencies,
        );

        const originalReceipt =
          harness.getStoredReceipt();

        candidate.handler.mockClear();
        harness.create.mockClear();
        harness.createTimestamp.mockClear();

        await expect(
          executeGrowthPersonalMutation(
            {
              userId,
              request: {
                ...request,
                payload: {
                  ...request.payload,
                  ...changes,
                },
              },
            },
            harness.dependencies,
          ),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(candidate.handler)
          .not.toHaveBeenCalled();

        expect(harness.create)
          .not.toHaveBeenCalled();

        expect(harness.createTimestamp)
          .not.toHaveBeenCalled();

        expect(harness.getStoredReceipt())
          .toStrictEqual(originalReceipt);
      },
    );
  },
);

/* =========================================================
   Existing entity request conflicts
========================================================= */

describe.each(existingEntityCases)(
  "$operationType existing entity conflicts",
  (candidate) => {
    it.each([
      { entityId: "different-entity" },
      { expectedVersion: 2 },
      { expectedVersion: 10 },
      {
        entityId: "different-entity",
        expectedVersion: 5,
      },
    ])(
      "rejects changed versioned payload %j",
      async (changes) => {
        const harness = createHarness();

        const request = createRequest(candidate);

        await executeGrowthPersonalMutation(
          { userId, request },
          harness.dependencies,
        );

        const originalReceipt =
          harness.getStoredReceipt();

        candidate.handler.mockClear();
        harness.create.mockClear();
        harness.createTimestamp.mockClear();

        await expect(
          executeGrowthPersonalMutation(
            {
              userId,
              request: {
                ...request,
                payload: {
                  ...request.payload,
                  ...changes,
                },
              },
            },
            harness.dependencies,
          ),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(candidate.handler)
          .not.toHaveBeenCalled();

        expect(harness.allocateDocument)
          .not.toHaveBeenCalled();

        expect(harness.create)
          .not.toHaveBeenCalled();

        expect(harness.createTimestamp)
          .not.toHaveBeenCalled();

        expect(harness.getStoredReceipt())
          .toStrictEqual(originalReceipt);
      },
    );
  },
);

/* =========================================================
   Update changes conflicts
========================================================= */

describe.each(
  operationCases.filter(
    (candidate) =>
      candidate.operationType === "personal.updateInterest" ||
      candidate.operationType === "personal.updateDevelopmentArea",
  ),
)(
  "$operationType update changes conflicts",
  (candidate) => {
    it.each([
      { title: "Different updated title" },
      { description: "Different description" },
      { description: null },
      { motivation: "Different motivation" },
      { motivation: null },
      { notes: "Different notes" },
      { notes: null },
      { favorite: true },
      { favorite: false },
      { tagIds: [] },
      { tagIds: ["different-tag"] },
      { organization: null },
      {
        organization: {
          kind: "domain",
          id: "different-domain",
        },
      },
    ])(
      "rejects different update changes %j",
      async (changes) => {
        const harness = createHarness();

        const request = createRequest(candidate);

        await executeGrowthPersonalMutation(
          { userId, request },
          harness.dependencies,
        );

        const originalReceipt =
          harness.getStoredReceipt();

        candidate.handler.mockClear();
        harness.create.mockClear();
        harness.createTimestamp.mockClear();

        await expect(
          executeGrowthPersonalMutation(
            {
              userId,
              request: {
                ...request,
                payload: {
                  ...request.payload,
                  changes,
                },
              },
            },
            harness.dependencies,
          ),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(candidate.handler)
          .not.toHaveBeenCalled();

        expect(harness.create)
          .not.toHaveBeenCalled();

        expect(harness.createTimestamp)
          .not.toHaveBeenCalled();

        expect(harness.getStoredReceipt())
          .toStrictEqual(originalReceipt);
      },
    );
  },
);

/* =========================================================
   Development area-specific conflicts
========================================================= */

describe("Development area desired outcome conflicts", () => {
  it.each([
    "personal.createDevelopmentArea",
    "personal.updateDevelopmentArea",
  ] as const)(
    "rejects a changed desired outcome for %s",
    async (operationType) => {
      const candidate = operationCases.find(
        (entry) =>
          entry.operationType === operationType,
      )!;

      const harness = createHarness();

      const request = createRequest(candidate);

      await executeGrowthPersonalMutation(
        { userId, request },
        harness.dependencies,
      );

      const originalReceipt =
        harness.getStoredReceipt();

      const conflictingPayload =
        operationType === "personal.createDevelopmentArea"
          ? {
              ...request.payload,
              desiredOutcome: "A different desired outcome",
            }
          : {
              ...request.payload,
              changes: {
                desiredOutcome: "A different desired outcome",
              },
            };

      candidate.handler.mockClear();
      harness.create.mockClear();
      harness.createTimestamp.mockClear();

      await expect(
        executeGrowthPersonalMutation(
          {
            userId,
            request: {
              ...request,
              payload: conflictingPayload,
            },
          },
          harness.dependencies,
        ),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(candidate.handler)
        .not.toHaveBeenCalled();

      expect(harness.create)
        .not.toHaveBeenCalled();

      expect(harness.createTimestamp)
        .not.toHaveBeenCalled();

      expect(harness.getStoredReceipt())
        .toStrictEqual(originalReceipt);
    },
  );
});

/* =========================================================
   Corrupted operation receipt fixtures
========================================================= */

async function createCommittedPersonalReceipt(
  candidate: OperationCase,
): Promise<Record<string, unknown>> {
  const harness = createHarness();

  await executeGrowthPersonalMutation(
    {
      userId,
      request: createRequest(candidate),
    },
    harness.dependencies,
  );

  return harness.getStoredReceipt() as Record<
    string,
    unknown
  >;
}

function clearPersonalExecutionCalls(): void {
  for (const handler of handlers) {
    handler.mockClear();
  }
}

const receiptCorruptions = [
  {
    name: "missing receipt identifier",
    corrupt(receipt: Record<string, unknown>) {
      delete receipt.id;
    },
  },
  {
    name: "incorrect receipt identifier",
    corrupt(receipt: Record<string, unknown>) {
      receipt.id = "different-operation";
    },
  },
  {
    name: "missing owner",
    corrupt(receipt: Record<string, unknown>) {
      delete receipt.userId;
    },
  },
  {
    name: "foreign owner",
    corrupt(receipt: Record<string, unknown>) {
      receipt.userId = "foreign-user";
    },
  },
  {
    name: "missing schema version",
    corrupt(receipt: Record<string, unknown>) {
      delete receipt.schemaVersion;
    },
  },
  {
    name: "invalid schema version",
    corrupt(receipt: Record<string, unknown>) {
      receipt.schemaVersion = -1;
    },
  },
  {
    name: "missing operation type",
    corrupt(receipt: Record<string, unknown>) {
      delete receipt.operationType;
    },
  },
  {
    name: "unsupported operation type",
    corrupt(receipt: Record<string, unknown>) {
      receipt.operationType = "personal.unknown";
    },
  },
  {
    name: "missing request fingerprint",
    corrupt(receipt: Record<string, unknown>) {
      delete receipt.requestFingerprint;
    },
  },
  {
    name: "empty request fingerprint",
    corrupt(receipt: Record<string, unknown>) {
      receipt.requestFingerprint = "";
    },
  },
  {
    name: "invalid request fingerprint type",
    corrupt(receipt: Record<string, unknown>) {
      receipt.requestFingerprint = 123;
    },
  },
  {
    name: "missing completion timestamp",
    corrupt(receipt: Record<string, unknown>) {
      delete receipt.completedAt;
    },
  },
  {
    name: "invalid completion timestamp",
    corrupt(receipt: Record<string, unknown>) {
      receipt.completedAt = "not-a-timestamp";
    },
  },
  {
    name: "noncanonical completion timestamp",
    corrupt(receipt: Record<string, unknown>) {
      receipt.completedAt = "2026-12-17T12:00:00Z";
    },
  },
  {
    name: "missing result",
    corrupt(receipt: Record<string, unknown>) {
      delete receipt.result;
    },
  },
  {
    name: "null result",
    corrupt(receipt: Record<string, unknown>) {
      receipt.result = null;
    },
  },
  {
    name: "empty result",
    corrupt(receipt: Record<string, unknown>) {
      receipt.result = {};
    },
  },
  {
    name: "unexpected receipt field",
    corrupt(receipt: Record<string, unknown>) {
      receipt.unexpected = true;
    },
  },
] as const;

/* =========================================================
   Existing corrupted receipt rejection
========================================================= */

describe.each(operationCases)(
  "$operationType corrupted receipt rejection",
  (candidate) => {
    it.each(receiptCorruptions)(
      "rejects $name before execution",
      async ({ corrupt }) => {
        const receipt =
          await createCommittedPersonalReceipt(
            candidate,
          );

        corrupt(receipt);

        const corruptedReceipt =
          structuredClone(receipt);

        const harness = createHarness(receipt);

        clearPersonalExecutionCalls();

        await expect(
          executeGrowthPersonalMutation(
            {
              userId,
              request: createRequest(candidate),
            },
            harness.dependencies,
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        for (const handler of handlers) {
          expect(handler).not.toHaveBeenCalled();
        }

        expect(harness.get)
          .toHaveBeenCalledTimes(1);

        expect(harness.create)
          .not.toHaveBeenCalled();

        expect(harness.createTimestamp)
          .not.toHaveBeenCalled();

        expect(harness.getStoredReceipt())
          .toStrictEqual(corruptedReceipt);
      },
    );
  },
);

/* =========================================================
   Corrupted receipt result fixtures
========================================================= */

const receiptResultCorruptions = [
  {
    name: "missing entity identifier",
    corrupt(result: Record<string, unknown>) {
      delete result.entityId;
    },
  },
  {
    name: "empty entity identifier",
    corrupt(result: Record<string, unknown>) {
      result.entityId = "";
    },
  },
  {
    name: "invalid entity identifier",
    corrupt(result: Record<string, unknown>) {
      result.entityId = "invalid/entity";
    },
  },
  {
    name: "missing version",
    corrupt(result: Record<string, unknown>) {
      delete result.version;
    },
  },
  {
    name: "zero version",
    corrupt(result: Record<string, unknown>) {
      result.version = 0;
    },
  },
  {
    name: "negative version",
    corrupt(result: Record<string, unknown>) {
      result.version = -1;
    },
  },
  {
    name: "fractional version",
    corrupt(result: Record<string, unknown>) {
      result.version = 1.5;
    },
  },
  {
    name: "string version",
    corrupt(result: Record<string, unknown>) {
      result.version = "1";
    },
  },
  {
    name: "missing changed flag",
    corrupt(result: Record<string, unknown>) {
      delete result.changed;
    },
  },
  {
    name: "string changed flag",
    corrupt(result: Record<string, unknown>) {
      result.changed = "true";
    },
  },
  {
    name: "numeric changed flag",
    corrupt(result: Record<string, unknown>) {
      result.changed = 1;
    },
  },
  {
    name: "unexpected result metadata",
    corrupt(result: Record<string, unknown>) {
      result.unexpected = true;
    },
  },
] as const;

/* =========================================================
   Corrupted receipt result rejection
========================================================= */

describe.each(operationCases)(
  "$operationType corrupted receipt result rejection",
  (candidate) => {
    it.each(receiptResultCorruptions)(
      "rejects $name",
      async ({ corrupt }) => {
        const receipt =
          await createCommittedPersonalReceipt(
            candidate,
          );

        const result = receipt.result as Record<
          string,
          unknown
        >;

        corrupt(result);

        const original = structuredClone(receipt);

        const harness = createHarness(receipt);

        clearPersonalExecutionCalls();

        await expect(
          executeGrowthPersonalMutation(
            {
              userId,
              request: createRequest(candidate),
            },
            harness.dependencies,
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        for (const handler of handlers) {
          expect(handler).not.toHaveBeenCalled();
        }

        expect(harness.create)
          .not.toHaveBeenCalled();

        expect(harness.createTimestamp)
          .not.toHaveBeenCalled();

        expect(harness.getStoredReceipt())
          .toStrictEqual(original);
      },
    );
  },
);

/* =========================================================
   Receipt integrity precedence
========================================================= */

describe.each(operationCases)(
  "$operationType receipt integrity precedence",
  (candidate) => {
    it.each([
      "invalid-owner",
      "invalid-result",
      "invalid-schema",
      "invalid-fingerprint",
      "invalid-timestamp",
    ])(
      "rejects %s before classifying an operation conflict",
      async (corruption) => {
        const receipt =
          await createCommittedPersonalReceipt(
            candidate,
          );

        switch (corruption) {
          case "invalid-owner":
            receipt.userId = "foreign-user";
            break;

          case "invalid-result":
            receipt.result = {};
            break;

          case "invalid-schema":
            receipt.schemaVersion = -1;
            break;

          case "invalid-fingerprint":
            receipt.requestFingerprint = "";
            break;

          case "invalid-timestamp":
            receipt.completedAt = "invalid";
            break;
        }

        const original = structuredClone(receipt);

        const harness = createHarness(receipt);

        const conflictingOperation =
          operationCases.find(
            (entry) =>
              entry.operationType !==
              candidate.operationType,
          )!;

        clearPersonalExecutionCalls();

        await expect(
          executeGrowthPersonalMutation(
            {
              userId,
              request: createRequest(
                conflictingOperation,
              ),
            },
            harness.dependencies,
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        for (const handler of handlers) {
          expect(handler).not.toHaveBeenCalled();
        }

        expect(harness.create)
          .not.toHaveBeenCalled();

        expect(harness.createTimestamp)
          .not.toHaveBeenCalled();

        expect(harness.getStoredReceipt())
          .toStrictEqual(original);
      },
    );
  },
);

/* =========================================================
   Operation-specific result semantics
========================================================= */

const updateCases = operationCases.filter(
  (candidate) =>
    candidate.operationType === "personal.updateInterest" ||
    candidate.operationType === "personal.updateDevelopmentArea",
);

const lifecycleCases = operationCases.filter(
  (candidate) =>
    candidate.operationType.startsWith("personal.archive") ||
    candidate.operationType.startsWith("personal.restore"),
);

interface InvalidPersonalResultCase {
  readonly name: string;
  readonly version: number;
  readonly changed: boolean;
}

const invalidCreationResults = [
  {
    name: "unchanged creation",
    version: 1,
    changed: false,
  },
  {
    name: "creation at version two",
    version: 2,
    changed: true,
  },
  {
    name: "creation at version ten",
    version: 10,
    changed: true,
  },
  {
    name: "unchanged creation at version two",
    version: 2,
    changed: false,
  },
  {
    name: "unchanged creation at version ten",
    version: 10,
    changed: false,
  },
] as const satisfies readonly InvalidPersonalResultCase[];

const invalidUpdateResults = [
  {
    name: "changed update at initial version",
    version: 1,
    changed: true,
  },
] as const satisfies readonly InvalidPersonalResultCase[];

const invalidLifecycleResults = [
  {
    name: "lifecycle transition at initial version",
    version: 1,
    changed: true,
  },
  {
    name: "unchanged lifecycle at initial version",
    version: 1,
    changed: false,
  },
  {
    name: "unchanged lifecycle at version two",
    version: 2,
    changed: false,
  },
  {
    name: "unchanged lifecycle at version ten",
    version: 10,
    changed: false,
  },
] as const satisfies readonly InvalidPersonalResultCase[];

const personalSemanticGroups = [
  {
    name: "creation",
    operations: creationCases,
    invalidResults: invalidCreationResults,
  },
  {
    name: "update",
    operations: updateCases,
    invalidResults: invalidUpdateResults,
  },
  {
    name: "lifecycle",
    operations: lifecycleCases,
    invalidResults: invalidLifecycleResults,
  },
] as const;

/* =========================================================
   Fresh execution semantic result enforcement
========================================================= */

describe.each(personalSemanticGroups)(
  "$name fresh result enforcement",
  (group) => {
    describe.each(group.operations)(
      "$operationType",
      (candidate) => {
        it.each<InvalidPersonalResultCase>([...group.invalidResults])(
          "rejects $name without persisting a receipt",
          async ({ version, changed }) => {
            const harness = createHarness();

            const invalidResult = {
              entityId: candidate.creation
                ? generatedEntityId
                : existingEntityId,
              version,
              changed,
            };

            candidate.handler.mockResolvedValue(
              invalidResult,
            );

            await expect(
              executeGrowthPersonalMutation(
                {
                  userId,
                  request: createRequest(candidate),
                },
                harness.dependencies,
              ),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            expect(candidate.handler)
              .toHaveBeenCalledTimes(1);

            expect(harness.create)
              .not.toHaveBeenCalled();

            expect(harness.getStoredReceipt())
              .toBeUndefined();

            expect(harness.createTimestamp)
              .toHaveBeenCalledTimes(1);

            for (const other of operationCases) {
              if (
                other.operationType !==
                candidate.operationType
              ) {
                expect(other.handler)
                  .not.toHaveBeenCalled();
              }
            }
          },
        );
      },
    );
  },
);

/* =========================================================
   Historical receipt semantic result enforcement
========================================================= */

describe.each(personalSemanticGroups)(
  "$name historical result enforcement",
  (group) => {
    describe.each(group.operations)(
      "$operationType",
      (candidate) => {
        it.each<InvalidPersonalResultCase>([...group.invalidResults])(
          "rejects persisted $name",
          async ({ version, changed }) => {
            const receipt =
              await createCommittedPersonalReceipt(
                candidate,
              );

            receipt.result = {
              entityId: candidate.creation
                ? generatedEntityId
                : existingEntityId,
              version,
              changed,
            };

            const original =
              structuredClone(receipt);

            const harness =
              createHarness(receipt);

            clearPersonalExecutionCalls();

            await expect(
              executeGrowthPersonalMutation(
                {
                  userId,
                  request: createRequest(candidate),
                },
                harness.dependencies,
              ),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            for (const handler of handlers) {
              expect(handler)
                .not.toHaveBeenCalled();
            }

            expect(harness.create)
              .not.toHaveBeenCalled();

            expect(harness.createTimestamp)
              .not.toHaveBeenCalled();

            expect(harness.getStoredReceipt())
              .toStrictEqual(original);
          },
        );
      },
    );
  },
);

/* =========================================================
   Semantic integrity precedence over operation conflicts
========================================================= */

describe.each(personalSemanticGroups)(
  "$name semantic integrity precedence",
  (group) => {
    describe.each(group.operations)(
      "$operationType",
      (candidate) => {
        it.each<InvalidPersonalResultCase>([...group.invalidResults])(
          "rejects persisted $name before operation conflict",
          async ({ version, changed }) => {
            const receipt =
              await createCommittedPersonalReceipt(
                candidate,
              );

            receipt.result = {
              entityId: candidate.creation
                ? generatedEntityId
                : existingEntityId,
              version,
              changed,
            };

            const original =
              structuredClone(receipt);

            const harness =
              createHarness(receipt);

            const conflictingOperation =
              operationCases.find(
                (entry) =>
                  entry.operationType !==
                  candidate.operationType,
              )!;

            clearPersonalExecutionCalls();

            await expect(
              executeGrowthPersonalMutation(
                {
                  userId,
                  request: createRequest(
                    conflictingOperation,
                  ),
                },
                harness.dependencies,
              ),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            for (const handler of handlers) {
              expect(handler)
                .not.toHaveBeenCalled();
            }

            expect(harness.create)
              .not.toHaveBeenCalled();

            expect(harness.createTimestamp)
              .not.toHaveBeenCalled();

            expect(harness.getStoredReceipt())
              .toStrictEqual(original);
          },
        );
      },
    );
  },
);

/* =========================================================
   Transaction commit failure boundaries
========================================================= */

describe.each(operationCases)(
  "$operationType transaction commit boundaries",
  (candidate) => {
    it.each([1, 2, 3, 5])(
      "does not report success when commit fails after %i attempts",
      async (attempts) => {
        const failure = new Error(
          "Transaction commit failed.",
        );

        const harness = createHarness(
          undefined,
          {
            attempts,
            commitError: failure,
          },
        );

        await expect(
          executeGrowthPersonalMutation(
            {
              userId,
              request: createRequest(candidate),
            },
            harness.dependencies,
          ),
        ).rejects.toBe(failure);

        expect(candidate.handler)
          .toHaveBeenCalledTimes(attempts);

        expect(harness.create)
          .toHaveBeenCalledTimes(attempts);

        expect(harness.createTimestamp)
          .toHaveBeenCalledTimes(attempts);

        expect(harness.getStoredReceipt())
          .toBeUndefined();

        expect(harness.allocateDocument)
          .toHaveBeenCalledTimes(
            candidate.creation ? 1 : 0,
          );
      },
    );

    it("allows a subsequent successful invocation after commit failure", async () => {
      const failure = new Error(
        "Initial commit failed.",
      );

      const failedHarness = createHarness(
        undefined,
        { commitError: failure },
      );

      const input = {
        userId,
        request: createRequest(candidate),
      };

      await expect(
        executeGrowthPersonalMutation(
          input,
          failedHarness.dependencies,
        ),
      ).rejects.toBe(failure);

      expect(failedHarness.getStoredReceipt())
        .toBeUndefined();

      const successfulHarness = createHarness(
        failedHarness.getStoredReceipt(),
      );

      const result =
        await executeGrowthPersonalMutation(
          input,
          successfulHarness.dependencies,
        );

      expect(result).toStrictEqual(
        candidate.creation
          ? creationResult
          : existingResult,
      );

      expect(candidate.handler)
        .toHaveBeenCalledTimes(2);

      expect(successfulHarness.create)
        .toHaveBeenCalledTimes(1);

      expect(successfulHarness.getStoredReceipt())
        .toMatchObject({
          id: operationId,
          userId,
          operationType: candidate.operationType,
          result,
        });
    });

    it("does not report replay success when transaction completion fails", async () => {
      const receipt =
        await createCommittedPersonalReceipt(
          candidate,
        );

      const failure = new Error(
        "Replay transaction completion failed.",
      );

      const harness = createHarness(
        receipt,
        { commitError: failure },
      );

      clearPersonalExecutionCalls();

      await expect(
        executeGrowthPersonalMutation(
          {
            userId,
            request: createRequest(candidate),
          },
          harness.dependencies,
        ),
      ).rejects.toBe(failure);

      for (const handler of handlers) {
        expect(handler).not.toHaveBeenCalled();
      }

      expect(harness.create)
        .not.toHaveBeenCalled();

      expect(harness.createTimestamp)
        .not.toHaveBeenCalled();

      expect(harness.getStoredReceipt())
        .toStrictEqual(receipt);
    });
  },
);

/* =========================================================
   Transaction dependency failure boundaries
========================================================= */

describe.each(operationCases)(
  "$operationType dependency failure boundaries",
  (candidate) => {
    it("propagates transaction startup failure", async () => {
      const harness = createHarness();

      const failure = new Error(
        "Unable to start transaction.",
      );

      harness.runTransaction
        .mockRejectedValueOnce(failure);

      await expect(
        executeGrowthPersonalMutation(
          {
            userId,
            request: createRequest(candidate),
          },
          harness.dependencies,
        ),
      ).rejects.toBe(failure);

      expect(harness.get)
        .not.toHaveBeenCalled();

      expect(harness.createTimestamp)
        .not.toHaveBeenCalled();

      expect(harness.create)
        .not.toHaveBeenCalled();

      expect(harness.getStoredReceipt())
        .toBeUndefined();

      for (const handler of handlers) {
        expect(handler).not.toHaveBeenCalled();
      }
    });

    it("propagates receipt read failure", async () => {
      const harness = createHarness();

      const failure = new Error(
        "Unable to read operation receipt.",
      );

      harness.get.mockRejectedValueOnce(failure);

      await expect(
        executeGrowthPersonalMutation(
          {
            userId,
            request: createRequest(candidate),
          },
          harness.dependencies,
        ),
      ).rejects.toBe(failure);

      expect(harness.createTimestamp)
        .not.toHaveBeenCalled();

      expect(harness.create)
        .not.toHaveBeenCalled();

      expect(harness.getStoredReceipt())
        .toBeUndefined();

      for (const handler of handlers) {
        expect(handler).not.toHaveBeenCalled();
      }
    });

    it("propagates timestamp generation failure", async () => {
      const harness = createHarness();

      const failure = new Error(
        "Unable to generate transaction timestamp.",
      );

      harness.createTimestamp
        .mockImplementationOnce(() => {
          throw failure;
        });

      await expect(
        executeGrowthPersonalMutation(
          {
            userId,
            request: createRequest(candidate),
          },
          harness.dependencies,
        ),
      ).rejects.toBe(failure);

      expect(harness.get)
        .toHaveBeenCalledTimes(1);

      expect(harness.create)
        .not.toHaveBeenCalled();

      expect(harness.getStoredReceipt())
        .toBeUndefined();

      for (const handler of handlers) {
        expect(handler).not.toHaveBeenCalled();
      }
    });

    it("propagates handler failure without creating a receipt", async () => {
      const harness = createHarness();

      const failure = new Error(
        "Personal mutation execution failed.",
      );

      candidate.handler
        .mockRejectedValueOnce(failure);

      await expect(
        executeGrowthPersonalMutation(
          {
            userId,
            request: createRequest(candidate),
          },
          harness.dependencies,
        ),
      ).rejects.toBe(failure);

      expect(candidate.handler)
        .toHaveBeenCalledTimes(1);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.create)
        .not.toHaveBeenCalled();

      expect(harness.getStoredReceipt())
        .toBeUndefined();
    });

    it("allows successful execution after a handler failure", async () => {
      const harness = createHarness();

      const failure = new Error(
        "Initial handler execution failed.",
      );

      candidate.handler
        .mockRejectedValueOnce(failure);

      const input = {
        userId,
        request: createRequest(candidate),
      };

      await expect(
        executeGrowthPersonalMutation(
          input,
          harness.dependencies,
        ),
      ).rejects.toBe(failure);

      expect(harness.getStoredReceipt())
        .toBeUndefined();

      const result =
        await executeGrowthPersonalMutation(
          input,
          harness.dependencies,
        );

      expect(result).toStrictEqual(
        candidate.creation
          ? creationResult
          : existingResult,
      );

      expect(candidate.handler)
        .toHaveBeenCalledTimes(2);

      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(harness.getStoredReceipt())
        .toMatchObject({
          id: operationId,
          result,
        });
    });
  },
);

/* =========================================================
   Concurrent receipt winner resolution
========================================================= */

describe.each(operationCases)(
  "$operationType concurrent receipt winners",
  (candidate) => {
    it.each([2, 3, 5])(
      "replays an equivalent concurrent winner across %i attempts",
      async (attempts) => {
        const winnerReceipt =
          await createCommittedPersonalReceipt(
            candidate,
          );

        const winnerResult = {
          ...(winnerReceipt.result as GrowthPersonalMutationResult),
          entityId: candidate.creation
            ? "concurrent-winning-entity"
            : existingEntityId,
        };

        winnerReceipt.result = winnerResult;

        clearPersonalExecutionCalls();

        const harness = createHarness(
          undefined,
          {
            attempts,
            beforeRetry(attempt, replaceReceipt) {
              if (attempt === 1) {
                replaceReceipt(winnerReceipt);
              }
            },
          },
        );

        await expect(
          executeGrowthPersonalMutation(
            {
              userId,
              request: createRequest(candidate),
            },
            harness.dependencies,
          ),
        ).resolves.toStrictEqual(winnerResult);

        expect(candidate.handler)
          .toHaveBeenCalledTimes(1);

        expect(harness.createTimestamp)
          .toHaveBeenCalledTimes(1);

        expect(harness.create)
          .toHaveBeenCalledTimes(1);

        expect(harness.get)
          .toHaveBeenCalledTimes(attempts);

        expect(harness.allocateDocument)
          .toHaveBeenCalledTimes(
            candidate.creation ? 1 : 0,
          );

        expect(harness.getStoredReceipt())
          .toStrictEqual(winnerReceipt);
      },
    );

    it("rejects a conflicting concurrent receipt winner", async () => {
      const other = operationCases.find(
        (entry) =>
          entry.operationType !== candidate.operationType,
      )!;

      const winnerReceipt =
        await createCommittedPersonalReceipt(other);

      clearPersonalExecutionCalls();

      const harness = createHarness(
        undefined,
        {
          attempts: 2,
          beforeRetry(attempt, replaceReceipt) {
            if (attempt === 1) {
              replaceReceipt(winnerReceipt);
            }
          },
        },
      );

      await expect(
        executeGrowthPersonalMutation(
          {
            userId,
            request: createRequest(candidate),
          },
          harness.dependencies,
        ),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(candidate.handler)
        .toHaveBeenCalledTimes(1);

      expect(other.handler)
        .not.toHaveBeenCalled();

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(harness.get)
        .toHaveBeenCalledTimes(2);

      expect(harness.getStoredReceipt())
        .toStrictEqual(winnerReceipt);
    });

    it.each([
      "foreign-owner",
      "invalid-result",
      "invalid-schema",
      "invalid-timestamp",
    ])(
      "rejects a corrupted concurrent winner: %s",
      async (corruption) => {
        const winnerReceipt =
          await createCommittedPersonalReceipt(
            candidate,
          );

        switch (corruption) {
          case "foreign-owner":
            winnerReceipt.userId = "foreign-user";
            break;

          case "invalid-result":
            winnerReceipt.result = {};
            break;

          case "invalid-schema":
            winnerReceipt.schemaVersion = -1;
            break;

          case "invalid-timestamp":
            winnerReceipt.completedAt = "invalid";
            break;
        }

        clearPersonalExecutionCalls();

        const harness = createHarness(
          undefined,
          {
            attempts: 2,
            beforeRetry(attempt, replaceReceipt) {
              if (attempt === 1) {
                replaceReceipt(winnerReceipt);
              }
            },
          },
        );

        await expect(
          executeGrowthPersonalMutation(
            {
              userId,
              request: createRequest(candidate),
            },
            harness.dependencies,
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(candidate.handler)
          .toHaveBeenCalledTimes(1);

        expect(harness.createTimestamp)
          .toHaveBeenCalledTimes(1);

        expect(harness.create)
          .toHaveBeenCalledTimes(1);

        expect(harness.get)
          .toHaveBeenCalledTimes(2);

        expect(harness.getStoredReceipt())
          .toStrictEqual(winnerReceipt);
      },
    );
  },
);

/* =========================================================
   Transaction retry input and timestamp isolation
========================================================= */

describe.each(operationCases)(
  "$operationType retry isolation",
  (candidate) => {
    it.each([2, 3, 5])(
      "provides independent request objects across %i attempts",
      async (attempts) => {
        const harness = createHarness(
          undefined,
          { attempts },
        );

        const request = createRequest(candidate);

        const originalRequest =
          structuredClone(request);

        await executeGrowthPersonalMutation(
          { userId, request },
          harness.dependencies,
        );

        const executionRequests =
          candidate.handler.mock.calls.map(
            (args) => args[1],
          );

        expect(
          new Set(executionRequests).size,
        ).toBe(attempts);

        expect(
          new Set(
            executionRequests.map(
              (entry) => entry.payload,
            ),
          ).size,
        ).toBe(attempts);

        for (const executionRequest of executionRequests) {
          expect(executionRequest)
            .not.toBe(request);

          expect(executionRequest.payload)
            .not.toBe(request.payload);

          expect(executionRequest)
            .toStrictEqual(executionRequests[0]);
        }

        expect(request)
          .toStrictEqual(originalRequest);
      },
    );

    it("uses the timestamp from the final successful attempt", async () => {
      const harness = createHarness(
        undefined,
        { attempts: 3 },
      );

      const timestamps = [
        "2026-12-17T12:00:00.000Z",
        "2026-12-17T12:00:01.000Z",
        "2026-12-17T12:00:02.000Z",
      ];

      for (const attemptTimestamp of timestamps) {
        harness.createTimestamp
          .mockReturnValueOnce(attemptTimestamp);
      }

      await executeGrowthPersonalMutation(
        {
          userId,
          request: createRequest(candidate),
        },
        harness.dependencies,
      );

      expect(
        candidate.handler.mock.calls.map(
          (args) => args[0].timestamp,
        ),
      ).toStrictEqual(timestamps);

      expect(harness.getStoredReceipt())
        .toMatchObject({
          completedAt: timestamps[2],
        });

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(3);
    });

    it("returns only the final successful execution result", async () => {
      const harness = createHarness(
        undefined,
        { attempts: 3 },
      );

      const firstResult = candidate.creation
        ? { ...creationResult }
        : { ...existingResult };

      const secondResult = candidate.creation
        ? { ...creationResult }
        : {
            ...existingResult,
            version: 3,
          };

      const finalResult = candidate.creation
        ? { ...creationResult }
        : {
            ...existingResult,
            version: 4,
          };

      candidate.handler
        .mockResolvedValueOnce(firstResult)
        .mockResolvedValueOnce(secondResult)
        .mockResolvedValueOnce(finalResult);

      await expect(
        executeGrowthPersonalMutation(
          {
            userId,
            request: createRequest(candidate),
          },
          harness.dependencies,
        ),
      ).resolves.toStrictEqual(finalResult);

      expect(candidate.handler)
        .toHaveBeenCalledTimes(3);

      expect(harness.create)
        .toHaveBeenCalledTimes(3);

      expect(harness.getStoredReceipt())
        .toMatchObject({
          result: finalResult,
        });
    });
  },
);

/* =========================================================
   Receipt write failure boundaries
========================================================= */

describe.each(operationCases)(
  "$operationType receipt write failures",
  (candidate) => {
    it("propagates receipt staging failure", async () => {
      const harness = createHarness();

      const failure = new Error(
        "Unable to stage operation receipt.",
      );

      harness.create.mockImplementationOnce(() => {
        throw failure;
      });

      await expect(
        executeGrowthPersonalMutation(
          {
            userId,
            request: createRequest(candidate),
          },
          harness.dependencies,
        ),
      ).rejects.toBe(failure);

      expect(candidate.handler)
        .toHaveBeenCalledTimes(1);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(harness.getStoredReceipt())
        .toBeUndefined();
    });

    it("allows recovery after receipt staging failure", async () => {
      const harness = createHarness();

      const failure = new Error(
        "Initial receipt staging failed.",
      );

      harness.create.mockImplementationOnce(() => {
        throw failure;
      });

      const input = {
        userId,
        request: createRequest(candidate),
      };

      await expect(
        executeGrowthPersonalMutation(
          input,
          harness.dependencies,
        ),
      ).rejects.toBe(failure);

      expect(harness.getStoredReceipt())
        .toBeUndefined();

      const result =
        await executeGrowthPersonalMutation(
          input,
          harness.dependencies,
        );

      expect(result).toStrictEqual(
        candidate.creation
          ? creationResult
          : existingResult,
      );

      expect(candidate.handler)
        .toHaveBeenCalledTimes(2);

      expect(harness.create)
        .toHaveBeenCalledTimes(2);

      expect(harness.getStoredReceipt())
        .toMatchObject({
          id: operationId,
          userId,
          operationType: candidate.operationType,
          result,
        });
    });

    it("does not report success when receipt staging fails during retry", async () => {
      const harness = createHarness(
        undefined,
        { attempts: 2 },
      );

      const failure = new Error(
        "Retry receipt staging failed.",
      );

      harness.create
        .mockImplementationOnce(
          (reference, receipt) => {
            return receipt;
          },
        )
        .mockImplementationOnce(() => {
          throw failure;
        });

      await expect(
        executeGrowthPersonalMutation(
          {
            userId,
            request: createRequest(candidate),
          },
          harness.dependencies,
        ),
      ).rejects.toBe(failure);

      expect(candidate.handler)
        .toHaveBeenCalledTimes(2);

      expect(harness.create)
        .toHaveBeenCalledTimes(2);

      expect(harness.getStoredReceipt())
        .toBeUndefined();
    });
  },
);

/* =========================================================
   Invalid transaction timestamp boundaries
========================================================= */

describe.each(operationCases)(
  "$operationType invalid transaction timestamps",
  (candidate) => {
    it.each([
      "",
      "invalid",
      "2026-12-17",
      "2026-12-17T12:00:00Z",
      "2026-12-17T12:00:00.000+01:00",
      "2026-02-30T12:00:00.000Z",
    ])(
      "rejects invalid transaction timestamp %j",
      async (invalidTimestamp) => {
        const harness = createHarness();

        harness.createTimestamp.mockReturnValue(
          invalidTimestamp,
        );

        await expect(
          executeGrowthPersonalMutation(
            {
              userId,
              request: createRequest(candidate),
            },
            harness.dependencies,
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.createTimestamp)
          .toHaveBeenCalledTimes(1);

        expect(harness.create)
          .not.toHaveBeenCalled();

        expect(harness.getStoredReceipt())
          .toBeUndefined();

        for (const handler of handlers) {
          expect(handler)
            .not.toHaveBeenCalled();
        }
      },
    );

    it("rejects an invalid timestamp introduced during retry", async () => {
      const harness = createHarness(
        undefined,
        { attempts: 2 },
      );

      harness.createTimestamp
        .mockReturnValueOnce(timestamp)
        .mockReturnValueOnce("invalid");

      await expect(
        executeGrowthPersonalMutation(
          {
            userId,
            request: createRequest(candidate),
          },
          harness.dependencies,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(candidate.handler)
        .toHaveBeenCalledTimes(1);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(2);

      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(harness.getStoredReceipt())
        .toBeUndefined();
    });
  },
);

/* =========================================================
   Handler failure during transaction retry
========================================================= */

describe.each(operationCases)(
  "$operationType retry handler failures",
  (candidate) => {
    it.each([2, 3, 5])(
      "does not report success when attempt %i fails",
      async (attempts) => {
        const harness = createHarness(
          undefined,
          { attempts },
        );

        const failure = new Error(
          "Retried mutation execution failed.",
        );

        const result = candidate.creation
          ? creationResult
          : existingResult;

        for (
          let index = 1;
          index < attempts;
          index += 1
        ) {
          candidate.handler
            .mockResolvedValueOnce(result);
        }

        candidate.handler
          .mockRejectedValueOnce(failure);

        await expect(
          executeGrowthPersonalMutation(
            {
              userId,
              request: createRequest(candidate),
            },
            harness.dependencies,
          ),
        ).rejects.toBe(failure);

        expect(candidate.handler)
          .toHaveBeenCalledTimes(attempts);

        expect(harness.createTimestamp)
          .toHaveBeenCalledTimes(attempts);

        expect(harness.create)
          .toHaveBeenCalledTimes(attempts - 1);

        expect(harness.getStoredReceipt())
          .toBeUndefined();

        expect(harness.allocateDocument)
          .toHaveBeenCalledTimes(
            candidate.creation ? 1 : 0,
          );
      },
    );
  },
);
