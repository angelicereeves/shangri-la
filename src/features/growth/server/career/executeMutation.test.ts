import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { Firestore } from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: vi.fn(),
}));

vi.mock("./careerPlanningExecution", () => ({
  executeGrowthCareerDirection: vi.fn(),
  executeGrowthCareerRole: vi.fn(),
}));

vi.mock("./careerHistoryExecution", () => ({
  executeGrowthCreateCareerHistory: vi.fn(),
  executeGrowthCorrectCareerHistory: vi.fn(),
  executeGrowthVoidCareerHistory: vi.fn(),
  executeGrowthRestoreCareerHistory: vi.fn(),
}));

import { COLLECTIONS } from "@/config/database";

import {
  growthCollectionPathString,
  growthDocumentPathString,
} from "@/lib/firebase/growthPaths";

import {
  GROWTH_CAREER_REQUEST_SCHEMAS,
} from "@/lib/validation/growth/careerMutations";

import {
  executeGrowthCareerMutation,
} from "./executeMutation";

import {
  executeGrowthCareerDirection,
  executeGrowthCareerRole,
} from "./careerPlanningExecution";

import {
  executeGrowthCreateCareerHistory,
  executeGrowthCorrectCareerHistory,
  executeGrowthVoidCareerHistory,
  executeGrowthRestoreCareerHistory,
} from "./careerHistoryExecution";

const USER = "career-runner-user";
const TIMESTAMP = "2026-12-17T20:00:00.000Z";
const OPERATION = "career-operation-001";
const EXISTING = "existing-career-entity";
const GENERATED = "generated-career-entity";
const REVISION = "generated-career-revision";

const direction = vi.mocked(executeGrowthCareerDirection);
const role = vi.mocked(executeGrowthCareerRole);
const createHistory = vi.mocked(executeGrowthCreateCareerHistory);
const correctHistory = vi.mocked(executeGrowthCorrectCareerHistory);
const voidHistory = vi.mocked(executeGrowthVoidCareerHistory);
const restoreHistory = vi.mocked(executeGrowthRestoreCareerHistory);

const handlers = [
  direction,
  role,
  createHistory,
  correctHistory,
  voidHistory,
  restoreHistory,
];

const versioned = {
  entityId: EXISTING,
  expectedVersion: 1,
};

const update = {
  ...versioned,
  changes: {
    title: "Updated career title",
  },
};

const cases = [
  {
    operationType: "career.createDirection",
    payload: { title: "Software Engineering" },
    handler: direction,
    collection: COLLECTIONS.GROWTH_CAREER_DIRECTIONS,
    kind: "creation",
  },
  {
    operationType: "career.updateDirection",
    payload: update,
    handler: direction,
    kind: "update",
  },
  {
    operationType: "career.changeDirectionStatus",
    payload: {
      ...versioned,
      status: "exploring",
    },
    handler: direction,
    kind: "update",
  },
  {
    operationType: "career.archiveDirection",
    payload: versioned,
    handler: direction,
    kind: "lifecycle",
  },
  {
    operationType: "career.restoreDirection",
    payload: versioned,
    handler: direction,
    kind: "lifecycle",
  },
  {
    operationType: "career.createRole",
    payload: { title: "Full Stack Developer" },
    handler: role,
    collection: COLLECTIONS.GROWTH_CAREER_ROLES,
    kind: "creation",
  },
  {
    operationType: "career.updateRole",
    payload: update,
    handler: role,
    kind: "update",
  },
  {
    operationType: "career.archiveRole",
    payload: versioned,
    handler: role,
    kind: "lifecycle",
  },
  {
    operationType: "career.restoreRole",
    payload: versioned,
    handler: role,
    kind: "lifecycle",
  },
  {
    operationType: "career.createHistory",
    payload: {
      title: "Software Developer",
      experienceType: "employment",
    },
    handler: createHistory,
    collection: COLLECTIONS.GROWTH_CAREER_HISTORY,
    kind: "creation",
  },
  {
    operationType: "career.correctHistory",
    payload: update,
    handler: correctHistory,
    kind: "update",
  },
  {
    operationType: "career.voidHistory",
    payload: versioned,
    handler: voidHistory,
    kind: "lifecycle",
  },
  {
    operationType: "career.restoreHistory",
    payload: versioned,
    handler: restoreHistory,
    kind: "lifecycle",
  },
] as const;

type OperationCase = typeof cases[number];

function requestFor(candidate: OperationCase) {
  return {
    operationId: OPERATION,
    operationType: candidate.operationType,
    payload: structuredClone(candidate.payload),
  };
}

function resultFor(candidate: OperationCase) {
  return {
    entityId:
      candidate.kind === "creation"
        ? GENERATED
        : EXISTING,
    version: candidate.kind === "creation" ? 1 : 2,
    changed: true,
  };
}

function expectedAllocations(candidate: OperationCase) {
  const paths: string[] = [];

  if ("collection" in candidate) {
    paths.push(
      growthCollectionPathString(
        USER,
        candidate.collection,
      ),
    );
  }

  if (candidate.operationType.endsWith("History")) {
    paths.push(
      growthCollectionPathString(
        USER,
        COLLECTIONS.GROWTH_RECORD_REVISIONS,
      ),
    );
  }

  return paths;
}

function expectedIdentifiers(candidate: OperationCase) {
  if (candidate.operationType === "career.createHistory") {
    return {
      entityId: GENERATED,
      revisionId: REVISION,
    };
  }

  if (candidate.operationType.endsWith("History")) {
    return { revisionId: REVISION };
  }

  return {
    entityId:
      candidate.kind === "creation"
        ? GENERATED
        : EXISTING,
  };
}

interface Reference {
  id: string;
  path: string;
}

interface HarnessOptions {
  attempts?: number;
  commitError?: Error;
  beforeRetry?: (
    attempt: number,
    replaceReceipt: (receipt: unknown) => void,
  ) => void;
}

function createHarness(
  initialReceipt?: unknown,
  options: HarnessOptions = {},
) {
  let receipt = structuredClone(initialReceipt);
  let pending: unknown;

  const doc = vi.fn(
    (path: string): Reference => ({
      id: path.split("/").at(-1)!,
      path,
    }),
  );

  const revisionPath = growthCollectionPathString(
    USER,
    COLLECTIONS.GROWTH_RECORD_REVISIONS,
  );

  const allocate = vi.fn(
    (path: string): Reference => {
      const id =
        path === revisionPath
          ? REVISION
          : GENERATED;

      return {
        id,
        path: `${path}/${id}`,
      };
    },
  );

  const collection = vi.fn((path: string) => ({
    doc: () => allocate(path),
  }));

  const get = vi.fn(async (reference: Reference) => {
    const snapshot = structuredClone(receipt);

    return {
      id: reference.id,
      ref: reference,
      exists: snapshot !== undefined,
      data: () => structuredClone(snapshot),
    };
  });

  const create = vi.fn(
    (_reference: Reference, document: unknown) => {
      pending = structuredClone(document);
    },
  );

  const transaction = { get, create };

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

      for (let attempt = 1; attempt <= attempts; attempt++) {
        pending = undefined;

        const result = await callback(transaction);

        if (attempt < attempts) {
          options.beforeRetry?.(
            attempt,
            (replacement) => {
              receipt = structuredClone(replacement);
            },
          );

          continue;
        }

        if (options.commitError) {
          throw options.commitError;
        }

        if (pending !== undefined) {
          receipt = structuredClone(pending);
        }

        return result;
      }

      throw new Error("Transaction attempts exhausted.");
    },
  );

  const database = {
    doc,
    collection,
    runTransaction,
  } as unknown as Firestore;

  const createTimestamp = vi.fn(() => TIMESTAMP);

  return {
    database,
    transaction,
    doc,
    collection,
    allocate,
    get,
    create,
    runTransaction,
    createTimestamp,
    dependencies: {
      database,
      createTimestamp,
    },
    storedReceipt: () => structuredClone(receipt),
  };
}

function execute(
  harness: ReturnType<typeof createHarness>,
  request: unknown,
  userId = USER,
) {
  return executeGrowthCareerMutation(
    { userId, request },
    harness.dependencies,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("Career transaction operation coverage", () => {
  it("covers every registered Career operation exactly once", () => {
    expect(
      cases.map((candidate) => candidate.operationType).sort(),
    ).toStrictEqual(
      Object.keys(GROWTH_CAREER_REQUEST_SCHEMAS).sort(),
    );
  });
});

describe.each(cases)(
  "$operationType transaction execution",
  (candidate) => {
    beforeEach(() => {
      candidate.handler.mockResolvedValue(
        resultFor(candidate),
      );
    });

    it("dispatches canonical requests with authoritative context and identifiers", async () => {
      const harness = createHarness();
      const request = requestFor(candidate);

      await expect(
        execute(harness, request),
      ).resolves.toStrictEqual(resultFor(candidate));

      for (const handler of handlers) {
        expect(handler).toHaveBeenCalledTimes(
          handler === candidate.handler ? 1 : 0,
        );
      }

      const args = candidate.handler.mock.calls[0]!;

      expect(args[0]).toMatchObject({
        userId: USER,
        timestamp: TIMESTAMP,
      });

      expect(args[0].database).toBe(harness.database);
      expect(args[0].transaction).toBe(harness.transaction);

      expect(args[1]).toStrictEqual(
        GROWTH_CAREER_REQUEST_SCHEMAS[
          candidate.operationType
        ].parse(request),
      );

      expect(args[2]).toStrictEqual(
        expectedIdentifiers(candidate),
      );

      expect(
        harness.allocate.mock.calls.map(([path]) => path),
      ).toStrictEqual(expectedAllocations(candidate));
    });

    it("reads the receipt first and persists the validated result", async () => {
      const harness = createHarness();

      await execute(harness, requestFor(candidate));

      expect(harness.get).toHaveBeenCalledExactlyOnceWith({
        id: OPERATION,
        path: growthDocumentPathString(
          USER,
          COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
          OPERATION,
        ),
      });

      expect(
        harness.get.mock.invocationCallOrder[0]!,
      ).toBeLessThan(
        candidate.handler.mock.invocationCallOrder[0]!,
      );

      expect(
        candidate.handler.mock.invocationCallOrder[0]!,
      ).toBeLessThan(
        harness.create.mock.invocationCallOrder[0]!,
      );

      expect(harness.storedReceipt()).toMatchObject({
        id: OPERATION,
        userId: USER,
        operationType: candidate.operationType,
        completedAt: TIMESTAMP,
        result: resultFor(candidate),
      });
    });

    it("replays without executing the handler or rewriting the receipt", async () => {
      const harness = createHarness();
      const request = requestFor(candidate);

      const original = await execute(harness, request);
      const receipt = harness.storedReceipt();

      const replay = await execute(harness, request);

      expect(replay).toStrictEqual(original);
      expect(replay).not.toBe(original);
      expect(candidate.handler).toHaveBeenCalledTimes(1);
      expect(harness.create).toHaveBeenCalledTimes(1);
      expect(harness.createTimestamp).toHaveBeenCalledTimes(1);
      expect(harness.storedReceipt()).toStrictEqual(receipt);
    });

    it("rejects operation ID reuse with a different payload", async () => {
      const harness = createHarness();
      const request = requestFor(candidate);

      await execute(harness, request);

      const receipt = harness.storedReceipt();

      const payload =
        candidate.kind === "creation"
          ? {
              ...request.payload,
              title: "Different career title",
            }
          : {
              ...request.payload,
              expectedVersion: 2,
            };

      await expect(
        execute(harness, { ...request, payload }),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(candidate.handler).toHaveBeenCalledTimes(1);
      expect(harness.create).toHaveBeenCalledTimes(1);
      expect(harness.storedReceipt()).toStrictEqual(receipt);
    });

    it("allocates identifiers once and isolates retry inputs", async () => {
      const harness = createHarness(undefined, {
        attempts: 3,
      });

      const request = requestFor(candidate);
      const original = structuredClone(request);

      harness.createTimestamp
        .mockReturnValueOnce("2026-12-17T20:00:00.000Z")
        .mockReturnValueOnce("2026-12-17T20:00:01.000Z")
        .mockReturnValueOnce("2026-12-17T20:00:02.000Z");

      await execute(harness, request);

      expect(candidate.handler).toHaveBeenCalledTimes(3);

      expect(harness.allocate).toHaveBeenCalledTimes(
        expectedAllocations(candidate).length,
      );

      const calls = candidate.handler.mock.calls;

      expect(new Set(calls.map((args) => args[1])).size)
        .toBe(3);

      expect(new Set(calls.map((args) => args[2])).size)
        .toBe(3);

      for (const args of calls) {
        expect(args[2]).toStrictEqual(
          expectedIdentifiers(candidate),
        );
      }

      expect(request).toStrictEqual(original);

      expect(harness.storedReceipt()).toMatchObject({
        completedAt: "2026-12-17T20:00:02.000Z",
      });
    });

    it("rejects controlled metadata before opening a transaction", async () => {
      const harness = createHarness();
      const request = requestFor(candidate);

      await expect(
        execute(harness, {
          ...request,
          payload: {
            ...request.payload,
            userId: "foreign-user",
            version: 99,
          },
        }),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(harness.runTransaction).not.toHaveBeenCalled();
      expect(harness.allocate).not.toHaveBeenCalled();
      expect(candidate.handler).not.toHaveBeenCalled();
    });

    it("does not persist a receipt when execution fails", async () => {
      const harness = createHarness();
      const failure = new Error("Career execution failed.");

      candidate.handler.mockRejectedValueOnce(failure);

      await expect(
        execute(harness, requestFor(candidate)),
      ).rejects.toBe(failure);

      expect(harness.create).not.toHaveBeenCalled();
      expect(harness.storedReceipt()).toBeUndefined();
    });

    it("does not report success when transaction commit fails", async () => {
      const failure = new Error("Career commit failed.");

      const harness = createHarness(undefined, {
        attempts: 2,
        commitError: failure,
      });

      await expect(
        execute(harness, requestFor(candidate)),
      ).rejects.toBe(failure);

      expect(candidate.handler).toHaveBeenCalledTimes(2);
      expect(harness.storedReceipt()).toBeUndefined();
    });

    it("rejects corrupted historical receipts before execution", async () => {
      const original = createHarness();

      await execute(original, requestFor(candidate));

      const receipt = original.storedReceipt() as Record<
        string,
        unknown
      >;

      receipt.userId = "foreign-user";

      candidate.handler.mockClear();

      const harness = createHarness(receipt);

      await expect(
        execute(harness, requestFor(candidate)),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(candidate.handler).not.toHaveBeenCalled();
      expect(harness.create).not.toHaveBeenCalled();
      expect(harness.createTimestamp).not.toHaveBeenCalled();
    });

    it("resolves an equivalent concurrent receipt winner", async () => {
      const original = createHarness();

      await execute(original, requestFor(candidate));

      const winner = original.storedReceipt() as Record<
        string,
        unknown
      >;

      if (candidate.kind === "creation") {
        winner.result = {
          ...resultFor(candidate),
          entityId: "concurrent-winning-entity",
        };
      }

      candidate.handler.mockClear();

      const harness = createHarness(undefined, {
        attempts: 2,
        beforeRetry(_attempt, replaceReceipt) {
          replaceReceipt(winner);
        },
      });

      await expect(
        execute(harness, requestFor(candidate)),
      ).resolves.toStrictEqual(winner.result);

      expect(candidate.handler).toHaveBeenCalledTimes(1);
      expect(harness.createTimestamp).toHaveBeenCalledTimes(1);
      expect(harness.storedReceipt()).toStrictEqual(winner);
    });

    it("rejects invalid operation-specific results", async () => {
      const harness = createHarness();

      candidate.handler.mockResolvedValue({
        ...resultFor(candidate),
        version: 1,
        changed: candidate.kind !== "creation",
      });

      await expect(
        execute(harness, requestFor(candidate)),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.create).not.toHaveBeenCalled();
      expect(harness.storedReceipt()).toBeUndefined();
    });
  },
);

describe.each(
  cases.filter((candidate) => candidate.kind === "update"),
)(
  "$operationType unchanged result",
  (candidate) => {
    it("persists and replays no-op results without advancing version", async () => {
      const harness = createHarness();

      const result = {
        entityId: EXISTING,
        version: 1,
        changed: false,
      };

      candidate.handler.mockResolvedValue(result);

      await expect(
        execute(harness, requestFor(candidate)),
      ).resolves.toStrictEqual(result);

      await expect(
        execute(harness, requestFor(candidate)),
      ).resolves.toStrictEqual(result);

      expect(candidate.handler).toHaveBeenCalledTimes(1);
      expect(harness.create).toHaveBeenCalledTimes(1);

      expect(harness.storedReceipt()).toMatchObject({
        result,
      });
    });
  },
);

describe("Career transaction validation boundaries", () => {
  it.each([
    null,
    undefined,
    [],
    {},
    "career.createDirection",
    {
      operationId: OPERATION,
      operationType: "career.unknown",
      payload: {},
    },
    {
      operationId: OPERATION,
      operationType: "personal.createInterest",
      payload: { title: "Invalid operation" },
    },
  ])("rejects invalid request %j", async (request) => {
    const harness = createHarness();

    await expect(
      execute(harness, request),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.runTransaction).not.toHaveBeenCalled();
    expect(harness.allocate).not.toHaveBeenCalled();
    expect(harness.doc).not.toHaveBeenCalled();
  });

  it("rejects invalid user identity", async () => {
    const harness = createHarness();

    await expect(
      execute(
        harness,
        requestFor(cases[0]),
        "invalid/user",
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.runTransaction).not.toHaveBeenCalled();
  });

  it("rejects invalid transaction timestamps", async () => {
    const harness = createHarness();

    harness.createTimestamp.mockReturnValue("invalid");

    await expect(
      execute(harness, requestFor(cases[0])),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(direction).not.toHaveBeenCalled();
    expect(harness.create).not.toHaveBeenCalled();
  });

  it("rejects operation ID reuse across Career entity types", async () => {
    const harness = createHarness();

    direction.mockResolvedValue(resultFor(cases[0]));

    await execute(harness, requestFor(cases[0]));

    await expect(
      execute(harness, requestFor(cases[5])),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(role).not.toHaveBeenCalled();
    expect(harness.create).toHaveBeenCalledTimes(1);
  });
});
