import {
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from "vitest";

import type { Firestore } from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/firebase/admin", () => ({
  getFirebaseAdminFirestore: vi.fn(),
}));

vi.mock("@/lib/firebase/growthAdminReferences", () => ({
  growthAdminOperationReceiptDocument: vi.fn(
    () => ({ id: "receipt-reference" }),
  ),
}));

import {
  executeGrowthEntityMutation,
} from "./executeEntityMutation";

import type {
  GrowthEntityMutationRequest,
  GrowthEntityMutationResult,
  GrowthEntityMutationExecution,
  GrowthEntityMutationExecutionWithResult,
  GrowthEntityTransactionDependencies,
} from "./executeEntityMutation";

import {
  growthPathStepMutationResultSchema,
} from "@/lib/validation/growth/pathResults";

import type {
  GrowthPathStepMutationResult,
} from "@/lib/validation/growth/pathResults";

/* =========================================================
   Test fixtures
========================================================= */

const userId = "user-123";
const timestamp = "2026-12-16T12:00:00.000Z";

const entityResult = {
  entityId: "entity-123",
  version: 3,
  changed: true,
};

const stepResult = {
  entityId: "step-123",
  version: 4,
  changed: true,
  pathId: "path-123",
  pathVersion: 8,
};

const entityRequest: GrowthEntityMutationRequest = {
  operationId: "operation-123",
  operationType: "learning.updateItem",
  payload: {
    entityId: "entity-123",
    expectedVersion: 2,
  },
};

const stepRequest: GrowthEntityMutationRequest = {
  operationId: "operation-123",
  operationType: "path.updateStep",
  payload: {
    entityId: "step-123",
    pathId: "path-123",
    expectedVersion: 3,
    expectedPathVersion: 7,
  },
};

interface TestIdentifiers {
  entityId: string;
}

/* =========================================================
   Isolated transaction harness
========================================================= */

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
  let storedReceipt = initialReceipt;

  const get = vi.fn(async () => ({
    exists: storedReceipt !== undefined,
    data: () => structuredClone(storedReceipt),
  }));

  const create = vi.fn();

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
          (_reference, receipt) => {
            pendingReceipts.push(
              structuredClone(receipt),
            );
          },
        );

        const result = await callback({
          get,
          create,
        });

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
        "Transaction harness exhausted its attempts.",
      );
    },
  );

  const createTimestamp = vi.fn(() => timestamp);

  const dependencies: GrowthEntityTransactionDependencies = {
    database: {
      runTransaction,
    } as unknown as Firestore,
    createTimestamp,
  };

  return {
    dependencies,
    get,
    create,
    runTransaction,
    createTimestamp,

    getStoredReceipt: () =>
      structuredClone(storedReceipt),
  };
}

/* =========================================================
   Execution configurations
========================================================= */

function createEntityExecution() {
  const parseRequest = vi.fn(
    (value: unknown) =>
      value as GrowthEntityMutationRequest,
  );

  const allocateIdentifiers = vi.fn(
    (): TestIdentifiers => ({
      entityId: entityResult.entityId,
    }),
  );

  const execute = vi.fn(
    async (): Promise<GrowthEntityMutationResult> =>
      ({ ...entityResult }),
  );

  const execution: GrowthEntityMutationExecution<
    GrowthEntityMutationRequest,
    TestIdentifiers
  > = {
    parseRequest,
    allocateIdentifiers,
    execute,
  };

  return {
    execution,
    parseRequest,
    allocateIdentifiers,
    execute,
  };
}

function createStepExecution() {
  const parseRequest = vi.fn(
    (value: unknown) =>
      value as GrowthEntityMutationRequest,
  );

  const allocateIdentifiers = vi.fn(
    (): TestIdentifiers => ({
      entityId: stepResult.entityId,
    }),
  );

  const execute = vi.fn(
    async (): Promise<GrowthPathStepMutationResult> =>
      ({ ...stepResult }),
  );

  const resultSchemaFor = vi.fn<
    (request: GrowthEntityMutationRequest) => typeof growthPathStepMutationResultSchema
  >(
    () => growthPathStepMutationResultSchema,
  );

  const execution: GrowthEntityMutationExecutionWithResult<
    GrowthEntityMutationRequest,
    TestIdentifiers,
    GrowthPathStepMutationResult
  > = {
    parseRequest,
    allocateIdentifiers,
    execute,
    resultSchemaFor,
  };

  return {
    execution,
    parseRequest,
    allocateIdentifiers,
    execute,
    resultSchemaFor,
  };
}

/* =========================================================
   Existing single-entity execution
========================================================= */

describe("Default single-entity execution", () => {
  it("preserves the original return contract", async () => {
    const harness = createHarness();
    const configuration = createEntityExecution();

    const pending = executeGrowthEntityMutation(
      { userId, request: entityRequest },
      harness.dependencies,
      configuration.execution,
    );

    expectTypeOf(pending).toEqualTypeOf<
      Promise<GrowthEntityMutationResult>
    >();

    expect(await pending).toEqual(entityResult);
  });

  it("persists the original single-entity receipt", async () => {
    const harness = createHarness();
    const configuration = createEntityExecution();

    await executeGrowthEntityMutation(
      { userId, request: entityRequest },
      harness.dependencies,
      configuration.execution,
    );

    expect(harness.getStoredReceipt()).toMatchObject({
      userId,
      operationType: entityRequest.operationType,
      result: entityResult,
      completedAt: timestamp,
    });

    expect(harness.create).toHaveBeenCalledTimes(1);
  });

  it("replays without executing the mutation again", async () => {
    const harness = createHarness();
    const configuration = createEntityExecution();

    const run = () =>
      executeGrowthEntityMutation(
        { userId, request: entityRequest },
        harness.dependencies,
        configuration.execution,
      );

    expect(await run()).toEqual(entityResult);
    expect(await run()).toEqual(entityResult);

    expect(configuration.execute)
      .toHaveBeenCalledTimes(1);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Extended development path execution
========================================================= */

describe("Extended development path execution", () => {
  it("preserves the extended return type", async () => {
    const harness = createHarness();
    const configuration = createStepExecution();

    const pending = executeGrowthEntityMutation(
      { userId, request: stepRequest },
      harness.dependencies,
      configuration.execution,
    );

    expectTypeOf(pending).toEqualTypeOf<
      Promise<GrowthPathStepMutationResult>
    >();

    expect(await pending).toEqual(stepResult);
  });

  it("persists all parent metadata in the receipt", async () => {
    const harness = createHarness();
    const configuration = createStepExecution();

    await executeGrowthEntityMutation(
      { userId, request: stepRequest },
      harness.dependencies,
      configuration.execution,
    );

    expect(harness.getStoredReceipt()).toMatchObject({
      userId,
      operationType: stepRequest.operationType,
      result: stepResult,
      completedAt: timestamp,
    });

    expect(harness.create).toHaveBeenCalledTimes(1);
  });

  it("replays the complete extended result", async () => {
    const harness = createHarness();
    const configuration = createStepExecution();

    const run = () =>
      executeGrowthEntityMutation(
        { userId, request: stepRequest },
        harness.dependencies,
        configuration.execution,
      );

    expect(await run()).toEqual(stepResult);
    expect(await run()).toEqual(stepResult);

    expect(configuration.execute)
      .toHaveBeenCalledTimes(1);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);
  });

  it("preserves unchanged extended results", async () => {
    const harness = createHarness();
    const configuration = createStepExecution();

    const unchanged = {
      ...stepResult,
      changed: false,
    };

    configuration.execute.mockResolvedValueOnce(
      unchanged,
    );

    expect(
      await executeGrowthEntityMutation(
        { userId, request: stepRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).toEqual(unchanged);

    expect(harness.getStoredReceipt()).toMatchObject({
      result: unchanged,
    });
  });

  it("resolves the typed schema once per invocation", async () => {
    const harness = createHarness();
    const configuration = createStepExecution();

    await executeGrowthEntityMutation(
      { userId, request: stepRequest },
      harness.dependencies,
      configuration.execution,
    );

    expect(configuration.resultSchemaFor)
      .toHaveBeenCalledTimes(1);

    expect(configuration.resultSchemaFor)
      .toHaveBeenCalledWith(stepRequest);
  });
});

/* =========================================================
   Fresh result validation failures
========================================================= */

describe("Transaction result validation failures", () => {
  it.each([
    entityResult,
    {
      ...stepResult,
      pathVersion: 0,
    },
    {
      ...stepResult,
      pathId: "",
    },
    {
      ...stepResult,
      version: -1,
    },
    {
      ...stepResult,
      unexpected: true,
    },
  ])("rejects malformed extended result %j", async (result) => {
    const harness = createHarness();
    const configuration = createStepExecution();

    configuration.execute.mockResolvedValueOnce(
      result as GrowthPathStepMutationResult,
    );

    await expect(
      executeGrowthEntityMutation(
        { userId, request: stepRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.create).not.toHaveBeenCalled();
    expect(harness.getStoredReceipt()).toBeUndefined();
  });

  it("rejects extended data under the default contract", async () => {
    const harness = createHarness();
    const configuration = createEntityExecution();

    configuration.execute.mockResolvedValueOnce(
      stepResult,
    );

    await expect(
      executeGrowthEntityMutation(
        { userId, request: entityRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.create).not.toHaveBeenCalled();
  });

  it("rejects a step operation without its extended contract", async () => {
    const harness = createHarness();
    const configuration = createEntityExecution();

    configuration.execute.mockResolvedValueOnce(
      stepResult,
    );

    await expect(
      executeGrowthEntityMutation(
        { userId, request: stepRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.create).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Cross-module receipt conflicts
========================================================= */

describe("Shared executor receipt conflicts", () => {
  it("recognizes an existing entity receipt during step execution", async () => {
    const harness = createHarness();
    const entity = createEntityExecution();
    const step = createStepExecution();

    await executeGrowthEntityMutation(
      { userId, request: entityRequest },
      harness.dependencies,
      entity.execution,
    );

    await expect(
      executeGrowthEntityMutation(
        { userId, request: stepRequest },
        harness.dependencies,
        step.execution,
      ),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(step.execute).not.toHaveBeenCalled();
    expect(harness.create).toHaveBeenCalledTimes(1);
  });

  it("recognizes an existing step receipt during entity execution", async () => {
    const harness = createHarness();
    const entity = createEntityExecution();
    const step = createStepExecution();

    await executeGrowthEntityMutation(
      { userId, request: stepRequest },
      harness.dependencies,
      step.execution,
    );

    await expect(
      executeGrowthEntityMutation(
        { userId, request: entityRequest },
        harness.dependencies,
        entity.execution,
      ),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(entity.execute).not.toHaveBeenCalled();
    expect(harness.create).toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Transaction retry behavior
========================================================= */

describe("Shared executor transaction retries", () => {
  it.each([2, 3, 5])(
    "preserves extended results across %i attempts",
    async (attempts) => {
      const harness = createHarness(undefined, {
        attempts,
      });

      const configuration = createStepExecution();

      expect(
        await executeGrowthEntityMutation(
          { userId, request: stepRequest },
          harness.dependencies,
          configuration.execution,
        ),
      ).toEqual(stepResult);

      expect(configuration.execute)
        .toHaveBeenCalledTimes(attempts);

      expect(configuration.allocateIdentifiers)
        .toHaveBeenCalledTimes(1);

      expect(configuration.parseRequest)
        .toHaveBeenCalledTimes(1);

      expect(configuration.resultSchemaFor)
        .toHaveBeenCalledTimes(1);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(attempts);

      expect(harness.get)
        .toHaveBeenCalledTimes(attempts);

      expect(harness.getStoredReceipt()).toMatchObject({
        result: stepResult,
      });
    },
  );

  it("persists only the final successful attempt result", async () => {
    const harness = createHarness(undefined, {
      attempts: 2,
    });

    const configuration = createStepExecution();

    const firstResult = {
      ...stepResult,
      version: 3,
      pathVersion: 7,
    };

    configuration.execute
      .mockResolvedValueOnce(firstResult)
      .mockResolvedValueOnce(stepResult);

    expect(
      await executeGrowthEntityMutation(
        { userId, request: stepRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).toEqual(stepResult);

    expect(harness.create)
      .toHaveBeenCalledTimes(2);

    expect(harness.getStoredReceipt()).toMatchObject({
      result: stepResult,
    });
  });

  it("preserves default entity execution across retries", async () => {
    const harness = createHarness(undefined, {
      attempts: 3,
    });

    const configuration = createEntityExecution();

    expect(
      await executeGrowthEntityMutation(
        { userId, request: entityRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).toEqual(entityResult);

    expect(configuration.execute)
      .toHaveBeenCalledTimes(3);

    expect(configuration.allocateIdentifiers)
      .toHaveBeenCalledTimes(1);

    expect(harness.getStoredReceipt()).toMatchObject({
      result: entityResult,
    });
  });

  it("does not persist a discarded attempt when the final result is invalid", async () => {
    const harness = createHarness(undefined, {
      attempts: 2,
    });

    const configuration = createStepExecution();

    configuration.execute
      .mockResolvedValueOnce(stepResult)
      .mockResolvedValueOnce({
        ...stepResult,
        pathVersion: 0,
      });

    await expect(
      executeGrowthEntityMutation(
        { userId, request: stepRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(configuration.execute)
      .toHaveBeenCalledTimes(2);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.getStoredReceipt())
      .toBeUndefined();
  });

  it("propagates execution failure after a discarded attempt", async () => {
    const harness = createHarness(undefined, {
      attempts: 2,
    });

    const configuration = createStepExecution();

    const failure = new Error(
      "Second attempt execution failed.",
    );

    configuration.execute
      .mockResolvedValueOnce(stepResult)
      .mockRejectedValueOnce(failure);

    await expect(
      executeGrowthEntityMutation(
        { userId, request: stepRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).rejects.toBe(failure);

    expect(harness.getStoredReceipt())
      .toBeUndefined();
  });
});

/* =========================================================
   Transaction commit boundaries
========================================================= */

describe("Shared executor commit boundaries", () => {
  it.each([1, 2, 3])(
    "does not report extended success when commit fails after %i attempts",
    async (attempts) => {
      const commitError = new Error(
        "Transaction commit failed.",
      );

      const harness = createHarness(undefined, {
        attempts,
        commitError,
      });

      const configuration = createStepExecution();

      await expect(
        executeGrowthEntityMutation(
          { userId, request: stepRequest },
          harness.dependencies,
          configuration.execution,
        ),
      ).rejects.toBe(commitError);

      expect(configuration.execute)
        .toHaveBeenCalledTimes(attempts);

      expect(harness.create)
        .toHaveBeenCalledTimes(attempts);

      expect(harness.getStoredReceipt())
        .toBeUndefined();
    },
  );

  it("does not report default entity success when commit fails", async () => {
    const commitError = new Error(
      "Entity transaction commit failed.",
    );

    const harness = createHarness(undefined, {
      commitError,
    });

    const configuration = createEntityExecution();

    await expect(
      executeGrowthEntityMutation(
        { userId, request: entityRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).rejects.toBe(commitError);

    expect(harness.getStoredReceipt())
      .toBeUndefined();
  });

  it("does not report unchanged extended success when commit fails", async () => {
    const commitError = new Error(
      "Unchanged transaction commit failed.",
    );

    const harness = createHarness(undefined, {
      commitError,
    });

    const configuration = createStepExecution();

    configuration.execute.mockResolvedValueOnce({
      ...stepResult,
      changed: false,
    });

    await expect(
      executeGrowthEntityMutation(
        { userId, request: stepRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).rejects.toBe(commitError);

    expect(harness.getStoredReceipt())
      .toBeUndefined();
  });
});

/* =========================================================
   Request and identifier isolation
========================================================= */

describe("Shared executor retry data isolation", () => {
  function createIsolationRequest() {
    return {
      ...stepRequest,
      payload: {
        ...stepRequest.payload,
        nested: {
          label: "original",
          values: [1, 2, 3],
        },
      },
    };
  }

  function createIsolationIdentifiers() {
    return {
      entityId: stepResult.entityId,
      nested: {
        label: "original",
        values: [4, 5, 6],
      },
    };
  }

  it("isolates schema selection from the original request", async () => {
    const harness = createHarness();
    const configuration = createStepExecution();

    const request = createIsolationRequest();
    const original = structuredClone(request);

    configuration.resultSchemaFor.mockImplementationOnce(
      (candidate) => {
        const mutable = candidate as typeof request;

        mutable.payload.nested.label = "modified";
        mutable.payload.nested.values.push(99);

        return growthPathStepMutationResultSchema;
      },
    );

    await executeGrowthEntityMutation(
      { userId, request },
      harness.dependencies,
      configuration.execution,
    );

    expect(request).toEqual(original);

    expect(configuration.allocateIdentifiers)
      .toHaveBeenCalledWith(
        harness.dependencies.database,
        userId,
        original,
      );

    expect(configuration.execute)
      .toHaveBeenCalledWith(
        expect.anything(),
        original,
        expect.anything(),
      );
  });

  it("provides an independent request to every retry", async () => {
    const harness = createHarness(undefined, {
      attempts: 3,
    });

    const configuration = createStepExecution();

    const request = createIsolationRequest();
    const original = structuredClone(request);

    const observedRequests: unknown[] = [];
    const requestReferences: object[] = [];

    const execution: typeof configuration.execution = {
      ...configuration.execution,

      execute: async (_context, candidate) => {
        observedRequests.push(
          structuredClone(candidate),
        );

        requestReferences.push(candidate);

        const mutable = candidate as typeof request;

        mutable.payload.nested.label = "modified";
        mutable.payload.nested.values.push(99);

        return { ...stepResult };
      },
    };

    await executeGrowthEntityMutation(
      { userId, request },
      harness.dependencies,
      execution,
    );

    expect(observedRequests).toEqual([
      original,
      original,
      original,
    ]);

    expect(new Set(requestReferences).size).toBe(3);

    for (const reference of requestReferences) {
      expect(reference).not.toBe(request);
    }

    expect(request).toEqual(original);
  });

  it("provides independent identifiers to every retry", async () => {
    const harness = createHarness(undefined, {
      attempts: 3,
    });

    const configuration = createStepExecution();

    const identifiers = createIsolationIdentifiers();
    const original = structuredClone(identifiers);

    const observedIdentifiers: unknown[] = [];
    const identifierReferences: object[] = [];

    const allocateIdentifiers = vi.fn(
      () => identifiers,
    );

    const execution: GrowthEntityMutationExecutionWithResult<
      GrowthEntityMutationRequest,
      typeof identifiers,
      GrowthPathStepMutationResult
    > = {
      ...configuration.execution,

      allocateIdentifiers,

      execute: async (
        _context,
        _request,
        candidate,
      ) => {
        observedIdentifiers.push(
          structuredClone(candidate),
        );

        identifierReferences.push(candidate);

        candidate.entityId = "modified-123";
        candidate.nested.label = "modified";
        candidate.nested.values.push(99);

        return { ...stepResult };
      },
    };

    await executeGrowthEntityMutation(
      { userId, request: stepRequest },
      harness.dependencies,
      execution,
    );

    expect(allocateIdentifiers)
      .toHaveBeenCalledTimes(1);

    expect(observedIdentifiers).toEqual([
      original,
      original,
      original,
    ]);

    expect(new Set(identifierReferences).size)
      .toBe(3);

    for (const reference of identifierReferences) {
      expect(reference).not.toBe(identifiers);
    }

    expect(identifiers).toEqual(original);
  });

  it("isolates nested request and identifier references", async () => {
    const harness = createHarness(undefined, {
      attempts: 3,
    });

    const configuration = createStepExecution();

    const request = createIsolationRequest();
    const identifiers = createIsolationIdentifiers();

    const requestNestedReferences: object[] = [];
    const identifierNestedReferences: object[] = [];

    const requestArrayReferences: object[] = [];
    const identifierArrayReferences: object[] = [];

    const execution: GrowthEntityMutationExecutionWithResult<
      GrowthEntityMutationRequest,
      typeof identifiers,
      GrowthPathStepMutationResult
    > = {
      ...configuration.execution,

      allocateIdentifiers: () => identifiers,

      execute: async (
        _context,
        candidateRequest,
        candidateIdentifiers,
      ) => {
        const candidate =
          candidateRequest as typeof request;

        requestNestedReferences.push(
          candidate.payload.nested,
        );

        requestArrayReferences.push(
          candidate.payload.nested.values,
        );

        identifierNestedReferences.push(
          candidateIdentifiers.nested,
        );

        identifierArrayReferences.push(
          candidateIdentifiers.nested.values,
        );

        return { ...stepResult };
      },
    };

    await executeGrowthEntityMutation(
      { userId, request },
      harness.dependencies,
      execution,
    );

    expect(new Set(requestNestedReferences).size)
      .toBe(3);

    expect(new Set(identifierNestedReferences).size)
      .toBe(3);

    expect(new Set(requestArrayReferences).size)
      .toBe(3);

    expect(new Set(identifierArrayReferences).size)
      .toBe(3);

    expect(requestNestedReferences)
      .not.toContain(request.payload.nested);

    expect(identifierNestedReferences)
      .not.toContain(identifiers.nested);

    expect(requestArrayReferences)
      .not.toContain(request.payload.nested.values);

    expect(identifierArrayReferences)
      .not.toContain(identifiers.nested.values);
  });

  it("preserves receipt replay after execution mutates its request copy", async () => {
    const harness = createHarness(undefined, {
      attempts: 3,
    });

    const configuration = createStepExecution();

    const request = createIsolationRequest();
    const original = structuredClone(request);

    const execute = vi.fn(
      async (
        candidate: GrowthEntityMutationRequest,
      ) => {
        const mutable = candidate as typeof request;

        mutable.payload.nested.label = "modified";
        mutable.payload.nested.values.push(99);

        return { ...stepResult };
      },
    );

    const execution: typeof configuration.execution = {
      ...configuration.execution,

      execute: async (_context, candidate) =>
        execute(candidate),
    };

    expect(
      await executeGrowthEntityMutation(
        { userId, request },
        harness.dependencies,
        execution,
      ),
    ).toEqual(stepResult);

    expect(request).toEqual(original);

    const committedReceipt =
      harness.getStoredReceipt();

    expect(
      await executeGrowthEntityMutation(
        {
          userId,
          request: structuredClone(original),
        },
        harness.dependencies,
        execution,
      ),
    ).toEqual(stepResult);

    expect(execute).toHaveBeenCalledTimes(3);

    expect(harness.getStoredReceipt())
      .toEqual(committedReceipt);
  });

  it("preserves receipt replay after schema selection mutates its request copy", async () => {
    const harness = createHarness();
    const configuration = createStepExecution();

    const request = createIsolationRequest();
    const original = structuredClone(request);

    configuration.resultSchemaFor.mockImplementation(
      (candidate) => {
        const mutable = candidate as typeof request;

        mutable.payload.nested.label = "modified";
        mutable.payload.nested.values.push(99);

        return growthPathStepMutationResultSchema;
      },
    );

    const run = () =>
      executeGrowthEntityMutation(
        { userId, request },
        harness.dependencies,
        configuration.execution,
      );

    expect(await run()).toEqual(stepResult);
    expect(await run()).toEqual(stepResult);

    expect(request).toEqual(original);

    expect(configuration.execute)
      .toHaveBeenCalledTimes(1);

    expect(configuration.resultSchemaFor)
      .toHaveBeenCalledTimes(2);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Concurrent receipt winner resolution
========================================================= */

describe("Shared executor concurrent receipt resolution", () => {
  async function createCommittedStepReceipt(
    request = stepRequest,
    result = stepResult,
  ) {
    const harness = createHarness();
    const configuration = createStepExecution();

    configuration.execute.mockResolvedValueOnce(
      result,
    );

    await executeGrowthEntityMutation(
      { userId, request },
      harness.dependencies,
      configuration.execution,
    );

    return harness.getStoredReceipt();
  }

  async function createCommittedEntityReceipt() {
    const harness = createHarness();
    const configuration = createEntityExecution();

    await executeGrowthEntityMutation(
      { userId, request: entityRequest },
      harness.dependencies,
      configuration.execution,
    );

    return harness.getStoredReceipt();
  }

  it("rejects a validly shaped receipt for another parent path", async () => {
    const receipt = await createCommittedStepReceipt(stepRequest, stepResult);
    const harness = createHarness({ ...receipt as object, result: { ...stepResult, pathId: "other" } });
    const configuration = createStepExecution();
    await expect(executeGrowthEntityMutation(
      { userId, request: stepRequest }, harness.dependencies, configuration.execution,
    )).rejects.toMatchObject({ code: "INTEGRITY_ERROR" });
    expect(configuration.execute).not.toHaveBeenCalled();
  });

  it("replays an identical step operation committed by a concurrent transaction", async () => {
    const winnerReceipt =
      await createCommittedStepReceipt();

    const harness = createHarness(undefined, {
      attempts: 2,

      beforeRetry: (_attempt, replaceReceipt) => {
        replaceReceipt(winnerReceipt);
      },
    });

    const configuration = createStepExecution();

    expect(
      await executeGrowthEntityMutation(
        { userId, request: stepRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).toEqual(stepResult);

    expect(configuration.execute)
      .toHaveBeenCalledTimes(1);

    expect(configuration.allocateIdentifiers)
      .toHaveBeenCalledTimes(1);

    expect(configuration.resultSchemaFor)
      .toHaveBeenCalledTimes(1);

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);

    expect(harness.get)
      .toHaveBeenCalledTimes(2);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.getStoredReceipt())
      .toEqual(winnerReceipt);
  });

  it("returns the concurrent winner result instead of the discarded local result", async () => {
    const winnerResult = {
      ...stepResult,
      version: 5,
      pathVersion: 9,
    };

    const winnerReceipt =
      await createCommittedStepReceipt(
        stepRequest,
        winnerResult,
      );

    const harness = createHarness(undefined, {
      attempts: 2,

      beforeRetry: (_attempt, replaceReceipt) => {
        replaceReceipt(winnerReceipt);
      },
    });

    const configuration = createStepExecution();

    expect(
      await executeGrowthEntityMutation(
        { userId, request: stepRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).toEqual(winnerResult);

    expect(configuration.execute)
      .toHaveBeenCalledTimes(1);

    expect(harness.getStoredReceipt())
      .toEqual(winnerReceipt);
  });

  it("preserves an unchanged concurrent winner result", async () => {
    const winnerResult = {
      ...stepResult,
      changed: false,
    };

    const winnerReceipt =
      await createCommittedStepReceipt(
        stepRequest,
        winnerResult,
      );

    const harness = createHarness(undefined, {
      attempts: 2,

      beforeRetry: (_attempt, replaceReceipt) => {
        replaceReceipt(winnerReceipt);
      },
    });

    const configuration = createStepExecution();

    expect(
      await executeGrowthEntityMutation(
        { userId, request: stepRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).toEqual(winnerResult);

    expect(configuration.execute)
      .toHaveBeenCalledTimes(1);

    expect(harness.getStoredReceipt())
      .toEqual(winnerReceipt);
  });

  it("rejects a concurrent winner with a different request fingerprint", async () => {
    const conflictingRequest = {
      ...stepRequest,
      payload: {
        ...stepRequest.payload,
        expectedPathVersion: 6,
      },
    };

    const winnerReceipt =
      await createCommittedStepReceipt(
        conflictingRequest,
      );

    const harness = createHarness(undefined, {
      attempts: 2,

      beforeRetry: (_attempt, replaceReceipt) => {
        replaceReceipt(winnerReceipt);
      },
    });

    const configuration = createStepExecution();

    await expect(
      executeGrowthEntityMutation(
        { userId, request: stepRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(configuration.execute)
      .toHaveBeenCalledTimes(1);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.getStoredReceipt())
      .toEqual(winnerReceipt);
  });

  it("rejects a concurrent winner using another path operation", async () => {
    const conflictingRequest: GrowthEntityMutationRequest = {
      ...stepRequest,
      operationType: "path.setStepStatus",
    };

    const winnerReceipt =
      await createCommittedStepReceipt(
        conflictingRequest,
      );

    const harness = createHarness(undefined, {
      attempts: 2,

      beforeRetry: (_attempt, replaceReceipt) => {
        replaceReceipt(winnerReceipt);
      },
    });

    const configuration = createStepExecution();

    await expect(
      executeGrowthEntityMutation(
        { userId, request: stepRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(configuration.execute)
      .toHaveBeenCalledTimes(1);

    expect(harness.getStoredReceipt())
      .toEqual(winnerReceipt);
  });

  it("rejects a concurrent single-entity winner during step execution", async () => {
    const winnerReceipt =
      await createCommittedEntityReceipt();

    const harness = createHarness(undefined, {
      attempts: 2,

      beforeRetry: (_attempt, replaceReceipt) => {
        replaceReceipt(winnerReceipt);
      },
    });

    const configuration = createStepExecution();

    await expect(
      executeGrowthEntityMutation(
        { userId, request: stepRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(configuration.execute)
      .toHaveBeenCalledTimes(1);

    expect(harness.getStoredReceipt())
      .toEqual(winnerReceipt);
  });

  it("rejects a concurrent step winner during single-entity execution", async () => {
    const winnerReceipt =
      await createCommittedStepReceipt();

    const harness = createHarness(undefined, {
      attempts: 2,

      beforeRetry: (_attempt, replaceReceipt) => {
        replaceReceipt(winnerReceipt);
      },
    });

    const configuration = createEntityExecution();

    await expect(
      executeGrowthEntityMutation(
        { userId, request: entityRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(configuration.execute)
      .toHaveBeenCalledTimes(1);

    expect(harness.getStoredReceipt())
      .toEqual(winnerReceipt);
  });

  it("preserves existing single-entity concurrent replay behavior", async () => {
    const winnerReceipt =
      await createCommittedEntityReceipt();

    const harness = createHarness(undefined, {
      attempts: 2,

      beforeRetry: (_attempt, replaceReceipt) => {
        replaceReceipt(winnerReceipt);
      },
    });

    const configuration = createEntityExecution();

    expect(
      await executeGrowthEntityMutation(
        { userId, request: entityRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).toEqual(entityResult);

    expect(configuration.execute)
      .toHaveBeenCalledTimes(1);

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);

    expect(harness.getStoredReceipt())
      .toEqual(winnerReceipt);
  });

  it.each([
    2,
    3,
    5,
  ])(
    "does not execute again after a concurrent receipt appears across %i attempts",
    async (attempts) => {
      const winnerReceipt =
        await createCommittedStepReceipt();

      const harness = createHarness(undefined, {
        attempts,

        beforeRetry: (attempt, replaceReceipt) => {
          if (attempt === 1) {
            replaceReceipt(winnerReceipt);
          }
        },
      });

      const configuration = createStepExecution();

      expect(
        await executeGrowthEntityMutation(
          { userId, request: stepRequest },
          harness.dependencies,
          configuration.execution,
        ),
      ).toEqual(stepResult);

      expect(configuration.execute)
        .toHaveBeenCalledTimes(1);

      expect(configuration.resultSchemaFor)
        .toHaveBeenCalledTimes(1);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(harness.get)
        .toHaveBeenCalledTimes(attempts);

      expect(harness.getStoredReceipt())
        .toEqual(winnerReceipt);
    },
  );

  it("preserves a concurrent winner even when the local retry fails to commit", async () => {
    const winnerReceipt =
      await createCommittedStepReceipt();

    const commitError = new Error(
      "Local retry commit failed.",
    );

    const harness = createHarness(undefined, {
      attempts: 2,
      commitError,

      beforeRetry: (_attempt, replaceReceipt) => {
        replaceReceipt(winnerReceipt);
      },
    });

    const configuration = createStepExecution();

    await expect(
      executeGrowthEntityMutation(
        { userId, request: stepRequest },
        harness.dependencies,
        configuration.execution,
      ),
    ).rejects.toBe(commitError);

    expect(configuration.execute)
      .toHaveBeenCalledTimes(1);

    expect(harness.getStoredReceipt())
      .toEqual(winnerReceipt);
  });
});

/* =========================================================
   Corrupted receipt handling
========================================================= */

describe("Shared executor corrupted receipt handling", () => {
  async function createValidReceipt() {
    const harness = createHarness();
    const configuration = createStepExecution();

    await executeGrowthEntityMutation(
      { userId, request: stepRequest },
      harness.dependencies,
      configuration.execution,
    );

    return harness.getStoredReceipt() as Record<
      string,
      unknown
    >;
  }

  const corruptions = [
    {
      name: "missing parent identifier",
      result: {
        entityId: stepResult.entityId,
        version: stepResult.version,
        changed: stepResult.changed,
        pathVersion: stepResult.pathVersion,
      },
    },
    {
      name: "missing parent version",
      result: {
        entityId: stepResult.entityId,
        version: stepResult.version,
        changed: stepResult.changed,
        pathId: stepResult.pathId,
      },
    },
    {
      name: "invalid parent identifier",
      result: {
        ...stepResult,
        pathId: "",
      },
    },
    {
      name: "zero parent version",
      result: {
        ...stepResult,
        pathVersion: 0,
      },
    },
    {
      name: "negative parent version",
      result: {
        ...stepResult,
        pathVersion: -1,
      },
    },
    {
      name: "fractional parent version",
      result: {
        ...stepResult,
        pathVersion: 1.5,
      },
    },
    {
      name: "string parent version",
      result: {
        ...stepResult,
        pathVersion: "8",
      },
    },
    {
      name: "invalid entity version",
      result: {
        ...stepResult,
        version: 0,
      },
    },
    {
      name: "invalid changed flag",
      result: {
        ...stepResult,
        changed: "true",
      },
    },
    {
      name: "unexpected result field",
      result: {
        ...stepResult,
        unexpected: true,
      },
    },
    {
      name: "single-entity result",
      result: entityResult,
    },
    {
      name: "null result",
      result: null,
    },
    {
      name: "empty result",
      result: {},
    },
  ];

  describe("Existing corrupted receipts", () => {
    it.each(corruptions)(
      "rejects $name before mutation execution",
      async ({ result }) => {
        const validReceipt =
          await createValidReceipt();

        const corruptedReceipt = {
          ...validReceipt,
          result,
        };

        const harness = createHarness(
          corruptedReceipt,
        );

        const configuration = createStepExecution();

        await expect(
          executeGrowthEntityMutation(
            { userId, request: stepRequest },
            harness.dependencies,
            configuration.execution,
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(configuration.execute)
          .not.toHaveBeenCalled();

        expect(harness.createTimestamp)
          .not.toHaveBeenCalled();

        expect(harness.create)
          .not.toHaveBeenCalled();

        expect(harness.getStoredReceipt())
          .toEqual(corruptedReceipt);
      },
    );
  });

  describe("Corrupted receipts discovered during retries", () => {
    it.each(corruptions)(
      "rejects $name after a discarded attempt",
      async ({ result }) => {
        const validReceipt =
          await createValidReceipt();

        const corruptedReceipt = {
          ...validReceipt,
          result,
        };

        const harness = createHarness(undefined, {
          attempts: 2,

          beforeRetry: (_attempt, replaceReceipt) => {
            replaceReceipt(corruptedReceipt);
          },
        });

        const configuration = createStepExecution();

        await expect(
          executeGrowthEntityMutation(
            { userId, request: stepRequest },
            harness.dependencies,
            configuration.execution,
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(configuration.execute)
          .toHaveBeenCalledTimes(1);

        expect(harness.createTimestamp)
          .toHaveBeenCalledTimes(1);

        expect(harness.create)
          .toHaveBeenCalledTimes(1);

        expect(harness.get)
          .toHaveBeenCalledTimes(2);

        expect(harness.getStoredReceipt())
          .toEqual(corruptedReceipt);
      },
    );
  });

  describe("Integrity precedence over operation conflicts", () => {
    it.each(corruptions)(
      "rejects $name before classifying a cross-module conflict",
      async ({ result }) => {
        const validReceipt =
          await createValidReceipt();

        const corruptedReceipt = {
          ...validReceipt,
          result,
        };

        const harness = createHarness(
          corruptedReceipt,
        );

        const configuration = createEntityExecution();

        await expect(
          executeGrowthEntityMutation(
            { userId, request: entityRequest },
            harness.dependencies,
            configuration.execution,
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(configuration.execute)
          .not.toHaveBeenCalled();

        expect(harness.create)
          .not.toHaveBeenCalled();

        expect(harness.getStoredReceipt())
          .toEqual(corruptedReceipt);
      },
    );

    it.each(corruptions)(
      "rejects $name before classifying a concurrent cross-module conflict",
      async ({ result }) => {
        const validReceipt =
          await createValidReceipt();

        const corruptedReceipt = {
          ...validReceipt,
          result,
        };

        const harness = createHarness(undefined, {
          attempts: 2,

          beforeRetry: (_attempt, replaceReceipt) => {
            replaceReceipt(corruptedReceipt);
          },
        });

        const configuration = createEntityExecution();

        await expect(
          executeGrowthEntityMutation(
            { userId, request: entityRequest },
            harness.dependencies,
            configuration.execution,
          ),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(configuration.execute)
          .toHaveBeenCalledTimes(1);

        expect(harness.create)
          .toHaveBeenCalledTimes(1);

        expect(harness.getStoredReceipt())
          .toEqual(corruptedReceipt);
      },
    );
  });

  describe("Replay execution contract enforcement", () => {
    it("rejects a valid extended receipt under the default execution contract", async () => {
      const validReceipt =
        await createValidReceipt();

      const harness = createHarness(validReceipt);
      const configuration = createEntityExecution();

      await expect(
        executeGrowthEntityMutation(
          { userId, request: stepRequest },
          harness.dependencies,
          configuration.execution,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(configuration.execute)
        .not.toHaveBeenCalled();

      expect(harness.create)
        .not.toHaveBeenCalled();

      expect(harness.getStoredReceipt())
        .toEqual(validReceipt);
    });

    it("rejects a valid receipt when the execution schema transforms its result", async () => {
      const validReceipt =
        await createValidReceipt();

      const harness = createHarness(validReceipt);
      const configuration = createStepExecution();

      const execution: typeof configuration.execution = {
        ...configuration.execution,

        resultSchemaFor: () =>
          growthPathStepMutationResultSchema.transform(
            (result) => ({
              ...result,
              pathVersion: result.pathVersion + 1,
            }),
          ),
      };

      await expect(
        executeGrowthEntityMutation(
          { userId, request: stepRequest },
          harness.dependencies,
          execution,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(configuration.execute)
        .not.toHaveBeenCalled();

      expect(harness.create)
        .not.toHaveBeenCalled();

      expect(harness.getStoredReceipt())
        .toEqual(validReceipt);
    });
  });
});

describe("Mutation target binding", () => {
  it("rejects a wrong entity before staging its receipt", async () => {
    const harness = createHarness();
    const configuration = createEntityExecution();
    configuration.execute.mockResolvedValueOnce({ ...entityResult, entityId: "other" });
    await expect(executeGrowthEntityMutation(
      { userId, request: entityRequest }, harness.dependencies, configuration.execution,
    )).rejects.toMatchObject({ code: "INTEGRITY_ERROR" });
    expect(harness.create).not.toHaveBeenCalled();
  });
});
