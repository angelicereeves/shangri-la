import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

import {
  COLLECTIONS,
} from "@/config/database";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  prepareGrowthOrganizationRequestFor,
} from "@/features/growth/persistence/organizationRequests";

import type {
  GrowthOrganizationTransactionDependencies,
} from "./transactionContracts";

vi.mock("server-only", () => ({}));

import {
  runGrowthOrganizationTransaction,
} from "./transactionRunner";

/* =========================================================
   Shared test fixtures
========================================================= */

const USER_ID = "user-001";
const OPERATION_ID = "operation-001";
const ENTITY_ID = "entity-001";
const GENERATED_ID = "generated-entity-001";
const TIMESTAMP = "2026-01-01T10:00:00.000Z";

const CREATE_OPERATION =
  "organization.createDomain" as const;

const UPDATE_OPERATION =
  "organization.updateDomain" as const;

function createRequest() {
  return {
    operationId: OPERATION_ID,
    operationType: CREATE_OPERATION,
    payload: {
      name: "Professional development",
      order: 0,
    },
  };
}

function updateRequest() {
  return {
    operationId: OPERATION_ID,
    operationType: UPDATE_OPERATION,
    payload: {
      entityId: ENTITY_ID,
      expectedVersion: 3,
      changes: {
        name: "Updated domain",
      },
    },
  };
}

function creationResult() {
  return {
    entityId: GENERATED_ID,
    version: 1 as const,
    changed: true as const,
  };
}

function updateResult() {
  return {
    entityId: ENTITY_ID,
    version: 4,
    changed: true,
  };
}

/* =========================================================
   Reusable transaction test harness
========================================================= */

function createHarness() {
  const receiptPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    OPERATION_ID,
  ].join("/");

  const receiptReference = {
    id: OPERATION_ID,
    path: receiptPath,
  };

  const receiptSnapshot = {
    exists: false,
    data: vi.fn((): unknown => undefined),
  };

  const get = vi.fn().mockResolvedValue(
    receiptSnapshot,
  );

  const create = vi.fn();
  const set = vi.fn();
  const update = vi.fn();
  const deleteDocument = vi.fn();

  const transaction = {
    get,
    create,
    set,
    update,
    delete: deleteDocument,
  };

  const transactionInstance =
    transaction as unknown as Transaction;

  const doc = vi.fn(() => receiptReference);

  const runTransaction = vi.fn(
    async (
      callback: (
        transaction: Transaction,
      ) => Promise<unknown>,
    ) => callback(transactionInstance),
  );

  const database = {
    doc,
    runTransaction,
  };

  const createTimestamp = vi.fn(
    () => TIMESTAMP,
  );

  const generateEntityId = vi.fn(
    () => GENERATED_ID,
  );

  const dependencies:
    GrowthOrganizationTransactionDependencies = {
      database: database as unknown as Firestore,
      createTimestamp,
      generateEntityId,
    };

  return {
    dependencies,
    database,
    transaction,
    transactionInstance,
    receiptReference,
    receiptSnapshot,
    createTimestamp,
    generateEntityId,
  };
}

/* =========================================================
   Initial transaction execution verification
========================================================= */

describe("Organization transaction runner foundation", () => {
  it("executes a valid creation request", async () => {
    const harness = createHarness();

    const result =
      await runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler: async () => creationResult(),
        },
        harness.dependencies,
      );

    expect(result).toEqual(creationResult());

    expect(
      harness.database.runTransaction,
    ).toHaveBeenCalledTimes(1);

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledTimes(1);
  });

  it("executes a valid versioned request", async () => {
    const harness = createHarness();

    const result =
      await runGrowthOrganizationTransaction(
        UPDATE_OPERATION,
        {
          userId: USER_ID,
          request: updateRequest(),
          handler: async () => updateResult(),
        },
        harness.dependencies,
      );

    expect(result).toEqual(updateResult());

    expect(
      harness.generateEntityId,
    ).not.toHaveBeenCalled();
  });

  it("provides the validated request to the handler", async () => {
    const harness = createHarness();

    const request = createRequest();

    const expected =
      prepareGrowthOrganizationRequestFor(
        CREATE_OPERATION,
        request,
      ).request;

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request,
        handler: async (context) => {
          expect(context.request).toEqual(expected);
          expect(context.request).not.toBe(request);

          return creationResult();
        },
      },
      harness.dependencies,
    );
  });

  it("rejects invalid execution identities", async () => {
    const harness = createHarness();

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: "invalid/user",
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toBeInstanceOf(GrowthDomainError);

    expect(handler).not.toHaveBeenCalled();

    expect(
      harness.database.runTransaction,
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Execution identity validation
========================================================= */

describe("Organization execution identity validation", () => {
  it.each([
    "",
    " ",
    ".",
    "..",
    "invalid/user",
    "__reserved__",
    " user-001",
    "user-001 ",
    "a".repeat(151),
    null,
    undefined,
    42,
  ])("rejects invalid identity %s before execution", async (userId) => {
    const harness = createHarness();

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: userId as string,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });

    expect(
      harness.database.runTransaction,
    ).not.toHaveBeenCalled();

    expect(
      harness.createTimestamp,
    ).not.toHaveBeenCalled();

    expect(
      harness.generateEntityId,
    ).not.toHaveBeenCalled();

    expect(
      harness.database.doc,
    ).not.toHaveBeenCalled();

    expect(handler).not.toHaveBeenCalled();
  });

  it("uses the authenticated identity for identifier allocation", async () => {
    const harness = createHarness();

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async (context) => {
          expect(context.userId).toBe(USER_ID);

          return creationResult();
        },
      },
      harness.dependencies,
    );

    expect(
      harness.generateEntityId,
    ).toHaveBeenCalledExactlyOnceWith(
      USER_ID,
      CREATE_OPERATION,
    );
  });
});

/* =========================================================
   Request validation before infrastructure allocation
========================================================= */

describe("Organization transaction request validation", () => {
  it.each([
    null,
    undefined,
    {},
    [],
    "invalid",
    {
      ...createRequest(),
      operationId: "invalid/id",
    },
    {
      ...createRequest(),
      operationType: UPDATE_OPERATION,
    },
    {
      ...createRequest(),
      userId: "another-user",
    },
    {
      ...createRequest(),
      payload: {
        ...createRequest().payload,
        userId: "another-user",
      },
    },
    {
      ...createRequest(),
      payload: {
        ...createRequest().payload,
        entityId: ENTITY_ID,
      },
    },
    {
      ...createRequest(),
      payload: {
        name: "",
        order: 0,
      },
    },
    {
      ...createRequest(),
      payload: {
        name: "Valid name",
        order: -1,
      },
    },
  ])("rejects invalid request before execution", async (request) => {
    const harness = createHarness();

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request,
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toBeInstanceOf(GrowthDomainError);

    expect(
      harness.createTimestamp,
    ).not.toHaveBeenCalled();

    expect(
      harness.generateEntityId,
    ).not.toHaveBeenCalled();

    expect(
      harness.database.doc,
    ).not.toHaveBeenCalled();

    expect(
      harness.database.runTransaction,
    ).not.toHaveBeenCalled();

    expect(handler).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Stable execution timestamp
========================================================= */

describe("Organization transaction timestamp validation", () => {
  it.each([
    "",
    "invalid",
    "2026-01-01",
    "2026-01-01T10:00:00Z",
    "2026-01-01T10:00:00.000+00:00",
    "2026-02-30T10:00:00.000Z",
  ])("rejects invalid timestamp %s", async (timestamp) => {
    const harness = createHarness();

    harness.createTimestamp.mockReturnValue(
      timestamp,
    );

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(
      harness.generateEntityId,
    ).not.toHaveBeenCalled();

    expect(
      harness.database.runTransaction,
    ).not.toHaveBeenCalled();

    expect(handler).not.toHaveBeenCalled();
  });

  it("provides the canonical server timestamp", async () => {
    const harness = createHarness();

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async (context) => {
          expect(context.timestamp).toBe(TIMESTAMP);

          return creationResult();
        },
      },
      harness.dependencies,
    );

    expect(
      harness.createTimestamp,
    ).toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Creation identifier validation
========================================================= */

describe("Organization transaction creation identifiers", () => {
  it.each([
    "",
    " ",
    ".",
    "..",
    "invalid/id",
    "__reserved__",
    " invalid",
    "invalid ",
    "a".repeat(151),
  ])("rejects invalid generated identifier %s", async (entityId) => {
    const harness = createHarness();

    harness.generateEntityId.mockReturnValue(
      entityId,
    );

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(
      harness.database.runTransaction,
    ).not.toHaveBeenCalled();

    expect(handler).not.toHaveBeenCalled();
  });

  it("allocates a creation identifier exactly once", async () => {
    const harness = createHarness();

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async () => creationResult(),
      },
      harness.dependencies,
    );

    expect(
      harness.generateEntityId,
    ).toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Operation-specific execution context
========================================================= */

describe("Organization transaction execution context", () => {
  it("provides the complete creation context", async () => {
    const harness = createHarness();

    const handler = vi.fn(
      async () => creationResult(),
    );

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler,
      },
      harness.dependencies,
    );

    expect(handler).toHaveBeenCalledExactlyOnceWith({
      userId: USER_ID,
      operationType: CREATE_OPERATION,
      request: createRequest(),
      timestamp: TIMESTAMP,
      database: harness.dependencies.database,
      transaction: harness.transactionInstance,
      generatedEntityId: GENERATED_ID,
    });
  });

  it("provides the complete versioned mutation context", async () => {
    const harness = createHarness();

    const handler = vi.fn(
      async () => updateResult(),
    );

    await runGrowthOrganizationTransaction(
      UPDATE_OPERATION,
      {
        userId: USER_ID,
        request: updateRequest(),
        handler,
      },
      harness.dependencies,
    );

    expect(handler).toHaveBeenCalledExactlyOnceWith({
      userId: USER_ID,
      operationType: UPDATE_OPERATION,
      request: updateRequest(),
      timestamp: TIMESTAMP,
      database: harness.dependencies.database,
      transaction: harness.transactionInstance,
    });
  });

  it("omits generated identifiers from versioned contexts", async () => {
    const harness = createHarness();

    await runGrowthOrganizationTransaction(
      UPDATE_OPERATION,
      {
        userId: USER_ID,
        request: updateRequest(),
        handler: async (context) => {
          expect(
            Object.hasOwn(
              context,
              "generatedEntityId",
            ),
          ).toBe(false);

          expect(context.transaction).toBe(
            harness.transactionInstance,
          );

          return updateResult();
        },
      },
      harness.dependencies,
    );
  });
});

/* =========================================================
   Successful transaction execution
========================================================= */

describe("Successful organization transaction execution", () => {
  it("resolves the receipt before executing the handler", async () => {
    const harness = createHarness();

    const events: string[] = [];

    harness.transaction.get.mockImplementation(
      async () => {
        events.push("receipt-read");

        return harness.receiptSnapshot;
      },
    );

    harness.transaction.create.mockImplementation(
      () => {
        events.push("receipt-create");
      },
    );

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async () => {
          events.push("handler");

          return creationResult();
        },
      },
      harness.dependencies,
    );

    expect(events).toEqual([
      "receipt-read",
      "handler",
      "receipt-create",
    ]);
  });

  it("reads the exact user-scoped receipt reference", async () => {
    const harness = createHarness();

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async () => creationResult(),
      },
      harness.dependencies,
    );

    expect(
      harness.database.doc,
    ).toHaveBeenCalledExactlyOnceWith(
      harness.receiptReference.path,
    );

    expect(
      harness.transaction.get,
    ).toHaveBeenCalledExactlyOnceWith(
      harness.receiptReference,
    );
  });

  it("executes the handler exactly once for a single transaction attempt", async () => {
    const harness = createHarness();

    const handler = vi.fn(
      async () => creationResult(),
    );

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler,
      },
      harness.dependencies,
    );

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("does not read document data for a missing receipt", async () => {
    const harness = createHarness();

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async () => creationResult(),
      },
      harness.dependencies,
    );

    expect(
      harness.receiptSnapshot.data,
    ).not.toHaveBeenCalled();
  });

  it("stages handler writes before creating the receipt", async () => {
    const harness = createHarness();

    const entityReference = {
      id: GENERATED_ID,
    };

    const entityDocument = {
      id: GENERATED_ID,
      userId: USER_ID,
      name: "Professional development",
    };

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async () => {
          harness.transaction.create(
            entityReference,
            entityDocument,
          );

          return creationResult();
        },
      },
      harness.dependencies,
    );

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledTimes(2);

    expect(
      harness.transaction.create,
    ).toHaveBeenNthCalledWith(
      1,
      entityReference,
      entityDocument,
    );

    expect(
      harness.transaction.create,
    ).toHaveBeenNthCalledWith(
      2,
      harness.receiptReference,
      expect.objectContaining({
        result: creationResult(),
      }),
    );
  });

  it("waits for asynchronous handler completion before staging the receipt", async () => {
    const harness = createHarness();

    let handlerCompleted = false;

    harness.transaction.create.mockImplementation(
      () => {
        expect(handlerCompleted).toBe(true);
      },
    );

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async () => {
          await Promise.resolve();

          handlerCompleted = true;

          return creationResult();
        },
      },
      harness.dependencies,
    );

    expect(handlerCompleted).toBe(true);

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Successful receipt persistence
========================================================= */

describe("Successful organization receipt persistence", () => {
  it("persists the authoritative receipt identity", async () => {
    const harness = createHarness();

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async () => creationResult(),
      },
      harness.dependencies,
    );

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledExactlyOnceWith(
      harness.receiptReference,
      expect.objectContaining({
        id: OPERATION_ID,
        userId: USER_ID,
        operationType: CREATE_OPERATION,
      }),
    );
  });

  it("persists the authoritative request fingerprint", async () => {
    const harness = createHarness();

    const request = createRequest();

    const prepared =
      prepareGrowthOrganizationRequestFor(
        CREATE_OPERATION,
        request,
      );

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request,
        handler: async () => creationResult(),
      },
      harness.dependencies,
    );

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledExactlyOnceWith(
      harness.receiptReference,
      expect.objectContaining({
        requestFingerprint:
          prepared.requestFingerprint,
      }),
    );
  });

  it("persists the stable execution timestamp", async () => {
    const harness = createHarness();

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async () => creationResult(),
      },
      harness.dependencies,
    );

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledExactlyOnceWith(
      harness.receiptReference,
      expect.objectContaining({
        completedAt: TIMESTAMP,
      }),
    );
  });

  it("persists the verified creation result", async () => {
    const harness = createHarness();

    const result =
      await runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler: async () => creationResult(),
        },
        harness.dependencies,
      );

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledExactlyOnceWith(
      harness.receiptReference,
      expect.objectContaining({
        result,
      }),
    );

    expect(result).toEqual(creationResult());
  });

  it("persists the verified versioned mutation result", async () => {
    const harness = createHarness();

    const request = updateRequest();

    const prepared =
      prepareGrowthOrganizationRequestFor(
        UPDATE_OPERATION,
        request,
      );

    const result =
      await runGrowthOrganizationTransaction(
        UPDATE_OPERATION,
        {
          userId: USER_ID,
          request,
          handler: async () => updateResult(),
        },
        harness.dependencies,
      );

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledExactlyOnceWith(
      harness.receiptReference,
      expect.objectContaining({
        id: OPERATION_ID,
        userId: USER_ID,
        operationType: UPDATE_OPERATION,
        requestFingerprint:
          prepared.requestFingerprint,
        completedAt: TIMESTAMP,
        result,
      }),
    );

    expect(result).toEqual(updateResult());
  });

  it("uses create-only receipt persistence", async () => {
    const harness = createHarness();

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async () => creationResult(),
      },
      harness.dependencies,
    );

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledTimes(1);

    expect(
      harness.transaction.set,
    ).not.toHaveBeenCalled();

    expect(
      harness.transaction.update,
    ).not.toHaveBeenCalled();

    expect(
      harness.transaction.delete,
    ).not.toHaveBeenCalled();
  });

  it("does not persist the original request payload in the receipt", async () => {
    const harness = createHarness();

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async () => creationResult(),
      },
      harness.dependencies,
    );

    const receipt =
      harness.transaction.create.mock.calls[0][1];

    expect(receipt).not.toHaveProperty("request");
    expect(receipt).not.toHaveProperty("payload");
    expect(receipt).not.toHaveProperty("handler");
    expect(receipt).not.toHaveProperty("transaction");
    expect(receipt).not.toHaveProperty("generatedEntityId");
  });

  it("persists a receipt that survives JSON serialization", async () => {
    const harness = createHarness();

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async () => creationResult(),
      },
      harness.dependencies,
    );

    const receipt =
      harness.transaction.create.mock.calls[0][1];

    expect(
      JSON.parse(JSON.stringify(receipt)),
    ).toEqual(receipt);
  });
});

/* =========================================================
   Successful no-op execution
========================================================= */

describe("Successful organization no-op execution", () => {
  const unchangedResult = {
    entityId: ENTITY_ID,
    version: 3,
    changed: false,
  };

  it("returns an unchanged result without advancing its version", async () => {
    const harness = createHarness();

    const result =
      await runGrowthOrganizationTransaction(
        UPDATE_OPERATION,
        {
          userId: USER_ID,
          request: updateRequest(),
          handler: async () => unchangedResult,
        },
        harness.dependencies,
      );

    expect(result).toEqual(unchangedResult);
  });

  it("creates a successful receipt for an unchanged result", async () => {
    const harness = createHarness();

    await runGrowthOrganizationTransaction(
      UPDATE_OPERATION,
      {
        userId: USER_ID,
        request: updateRequest(),
        handler: async () => unchangedResult,
      },
      harness.dependencies,
    );

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledExactlyOnceWith(
      harness.receiptReference,
      expect.objectContaining({
        operationType: UPDATE_OPERATION,
        result: unchangedResult,
        completedAt: TIMESTAMP,
      }),
    );
  });

  it("does not independently stage entity writes for a no-op", async () => {
    const harness = createHarness();

    await runGrowthOrganizationTransaction(
      UPDATE_OPERATION,
      {
        userId: USER_ID,
        request: updateRequest(),
        handler: async () => unchangedResult,
      },
      harness.dependencies,
    );

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledTimes(1);

    expect(
      harness.transaction.set,
    ).not.toHaveBeenCalled();

    expect(
      harness.transaction.update,
    ).not.toHaveBeenCalled();

    expect(
      harness.transaction.delete,
    ).not.toHaveBeenCalled();
  });

  it("does not allocate an entity identifier for a no-op", async () => {
    const harness = createHarness();

    await runGrowthOrganizationTransaction(
      UPDATE_OPERATION,
      {
        userId: USER_ID,
        request: updateRequest(),
        handler: async () => unchangedResult,
      },
      harness.dependencies,
    );

    expect(
      harness.generateEntityId,
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Historical receipt fixtures
========================================================= */

async function createHistoricalCreationReceipt() {
  const harness = createHarness();

  await runGrowthOrganizationTransaction(
    CREATE_OPERATION,
    {
      userId: USER_ID,
      request: createRequest(),
      handler: async () => creationResult(),
    },
    harness.dependencies,
  );

  return structuredClone(
    harness.transaction.create.mock.calls[0][1],
  );
}

async function createHistoricalUpdateReceipt(
  changed = true,
) {
  const harness = createHarness();

  const result = {
    entityId: ENTITY_ID,
    version: changed ? 4 : 3,
    changed,
  };

  await runGrowthOrganizationTransaction(
    UPDATE_OPERATION,
    {
      userId: USER_ID,
      request: updateRequest(),
      handler: async () => result,
    },
    harness.dependencies,
  );

  return structuredClone(
    harness.transaction.create.mock.calls[0][1],
  );
}

function installHistoricalReceipt(
  harness: ReturnType<typeof createHarness>,
  receipt: unknown,
): void {
  harness.receiptSnapshot.exists = true;

  harness.receiptSnapshot.data.mockReturnValue(
    receipt,
  );
}

function expectNoTransactionWrites(
  harness: ReturnType<typeof createHarness>,
): void {
  expect(
    harness.transaction.create,
  ).not.toHaveBeenCalled();

  expect(
    harness.transaction.set,
  ).not.toHaveBeenCalled();

  expect(
    harness.transaction.update,
  ).not.toHaveBeenCalled();

  expect(
    harness.transaction.delete,
  ).not.toHaveBeenCalled();
}

/* =========================================================
   Successful historical replay
========================================================= */

describe("Organization transaction historical replay", () => {
  it("returns the original creation result", async () => {
    const receipt =
      await createHistoricalCreationReceipt();

    const harness = createHarness();

    installHistoricalReceipt(harness, receipt);

    const handler = vi.fn(
      async () => creationResult(),
    );

    const result =
      await runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      );

    expect(result).toEqual(creationResult());
    expect(handler).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });

  it("preserves the historical entity identifier despite new allocation", async () => {
    const receipt =
      await createHistoricalCreationReceipt();

    const harness = createHarness();

    installHistoricalReceipt(harness, receipt);

    harness.generateEntityId.mockReturnValue(
      "newly-allocated-entity",
    );

    const handler = vi.fn(
      async () => creationResult(),
    );

    const result =
      await runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      );

    expect(result.entityId).toBe(GENERATED_ID);

    expect(result.entityId).not.toBe(
      "newly-allocated-entity",
    );

    expect(handler).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });

  it("returns the original changed mutation result", async () => {
    const receipt =
      await createHistoricalUpdateReceipt();

    const harness = createHarness();

    installHistoricalReceipt(harness, receipt);

    const handler = vi.fn(
      async () => updateResult(),
    );

    const result =
      await runGrowthOrganizationTransaction(
        UPDATE_OPERATION,
        {
          userId: USER_ID,
          request: updateRequest(),
          handler,
        },
        harness.dependencies,
      );

    expect(result).toEqual(updateResult());
    expect(handler).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });

  it("preserves historical no-op results", async () => {
    const receipt =
      await createHistoricalUpdateReceipt(false);

    const harness = createHarness();

    installHistoricalReceipt(harness, receipt);

    const handler = vi.fn(
      async () => updateResult(),
    );

    const result =
      await runGrowthOrganizationTransaction(
        UPDATE_OPERATION,
        {
          userId: USER_ID,
          request: updateRequest(),
          handler,
        },
        harness.dependencies,
      );

    expect(result).toEqual({
      entityId: ENTITY_ID,
      version: 3,
      changed: false,
    });

    expect(handler).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });

  it("does not perform current entity reads during replay", async () => {
    const receipt =
      await createHistoricalUpdateReceipt();

    const harness = createHarness();

    installHistoricalReceipt(harness, receipt);

    await runGrowthOrganizationTransaction(
      UPDATE_OPERATION,
      {
        userId: USER_ID,
        request: updateRequest(),
        handler: async () => {
          throw new Error(
            "Replay must not execute domain logic.",
          );
        },
      },
      harness.dependencies,
    );

    expect(
      harness.transaction.get,
    ).toHaveBeenCalledExactlyOnceWith(
      harness.receiptReference,
    );

    expectNoTransactionWrites(harness);
  });

  it("does not replace the historical receipt timestamp", async () => {
    const receipt =
      await createHistoricalCreationReceipt();

    const originalReceipt =
      structuredClone(receipt);

    const harness = createHarness();

    installHistoricalReceipt(harness, receipt);

    harness.createTimestamp.mockReturnValue(
      "2026-02-01T10:00:00.000Z",
    );

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async () => creationResult(),
      },
      harness.dependencies,
    );

    expect(receipt).toEqual(originalReceipt);

    expect(receipt.completedAt).toBe(TIMESTAMP);

    expectNoTransactionWrites(harness);
  });

  it("accepts equivalent requests with different property ordering", async () => {
    const receipt =
      await createHistoricalCreationReceipt();

    const harness = createHarness();

    installHistoricalReceipt(harness, receipt);

    const handler = vi.fn(
      async () => creationResult(),
    );

    const reorderedRequest = {
      payload: {
        order: 0,
        name: "Professional development",
      },
      operationType: CREATE_OPERATION,
      operationId: OPERATION_ID,
    };

    const result =
      await runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: reorderedRequest,
          handler,
        },
        harness.dependencies,
      );

    expect(result).toEqual(creationResult());
    expect(handler).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });

  it("accepts a serialized historical receipt", async () => {
    const receipt =
      await createHistoricalCreationReceipt();

    const harness = createHarness();

    installHistoricalReceipt(
      harness,
      JSON.parse(JSON.stringify(receipt)),
    );

    const handler = vi.fn(
      async () => creationResult(),
    );

    const result =
      await runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      );

    expect(result).toEqual(creationResult());
    expect(handler).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });
});

/* =========================================================
   Operation identifier conflict enforcement
========================================================= */

describe("Organization transaction operation conflicts", () => {
  it.each([
    {
      name: "different creation name",
      payload: {
        name: "Different domain",
        order: 0,
      },
    },
    {
      name: "different creation order",
      payload: {
        name: "Professional development",
        order: 5,
      },
    },
    {
      name: "additional creation description",
      payload: {
        name: "Professional development",
        order: 0,
        description: "Additional information",
      },
    },
  ])("rejects $name", async ({ payload }) => {
    const receipt =
      await createHistoricalCreationReceipt();

    const harness = createHarness();

    installHistoricalReceipt(harness, receipt);

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: {
            ...createRequest(),
            payload,
          },
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(handler).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });

  it.each([
    {
      name: "different target entity",
      payload: {
        ...updateRequest().payload,
        entityId: "different-entity",
      },
    },
    {
      name: "different expected version",
      payload: {
        ...updateRequest().payload,
        expectedVersion: 4,
      },
    },
    {
      name: "different update payload",
      payload: {
        ...updateRequest().payload,
        changes: {
          name: "Another name",
        },
      },
    },
  ])("rejects $name", async ({ payload }) => {
    const receipt =
      await createHistoricalUpdateReceipt();

    const harness = createHarness();

    installHistoricalReceipt(harness, receipt);

    const handler = vi.fn(
      async () => updateResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        UPDATE_OPERATION,
        {
          userId: USER_ID,
          request: {
            ...updateRequest(),
            payload,
          },
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(handler).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });

  it("rejects reuse across different operation types", async () => {
    const receipt =
      await createHistoricalCreationReceipt();

    const harness = createHarness();

    installHistoricalReceipt(harness, receipt);

    const handler = vi.fn(
      async () => updateResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        UPDATE_OPERATION,
        {
          userId: USER_ID,
          request: updateRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(handler).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });

  it("does not modify the existing receipt after a conflict", async () => {
    const receipt =
      await createHistoricalCreationReceipt();

    const originalReceipt =
      structuredClone(receipt);

    const harness = createHarness();

    installHistoricalReceipt(harness, receipt);

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: {
            ...createRequest(),
            payload: {
              name: "Conflicting name",
              order: 0,
            },
          },
          handler: async () => creationResult(),
        },
        harness.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(receipt).toEqual(originalReceipt);

    expectNoTransactionWrites(harness);
  });
});

/* =========================================================
   Historical receipt integrity failures
========================================================= */

describe("Organization transaction corrupted receipts", () => {
  it.each([
    null,
    undefined,
    {},
    [],
    "invalid receipt",
  ])("rejects invalid stored receipt data", async (stored) => {
    const harness = createHarness();

    installHistoricalReceipt(harness, stored);

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(handler).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });

  it.each([
    {
      name: "incorrect receipt identifier",
      changes: {
        id: "different-operation",
      },
    },
    {
      name: "incorrect receipt ownership",
      changes: {
        userId: "different-user",
      },
    },
    {
      name: "invalid request fingerprint",
      changes: {
        requestFingerprint: "invalid",
      },
    },
    {
      name: "invalid completion timestamp",
      changes: {
        completedAt: "invalid",
      },
    },
    {
      name: "invalid creation version",
      changes: {
        result: {
          entityId: GENERATED_ID,
          version: 2,
          changed: true,
        },
      },
    },
  ])("rejects $name", async ({ changes }) => {
    const receipt =
      await createHistoricalCreationReceipt();

    const harness = createHarness();

    installHistoricalReceipt(harness, {
      ...receipt,
      ...changes,
    });

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(handler).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });

  it.each([
    {
      entityId: "unrelated-entity",
      version: 4,
      changed: true,
    },
    {
      entityId: ENTITY_ID,
      version: 5,
      changed: true,
    },
    {
      entityId: ENTITY_ID,
      version: 4,
      changed: false,
    },
    {
      entityId: ENTITY_ID,
      version: 3,
      changed: true,
    },
  ])("rejects inconsistent historical mutation results", async (result) => {
    const receipt =
      await createHistoricalUpdateReceipt();

    const harness = createHarness();

    installHistoricalReceipt(harness, {
      ...receipt,
      result,
    });

    const handler = vi.fn(
      async () => updateResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        UPDATE_OPERATION,
        {
          userId: USER_ID,
          request: updateRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(handler).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });
});

/* =========================================================
   Transaction retry simulation
========================================================= */

function simulateTransactionRetries(
  harness: ReturnType<typeof createHarness>,
  attempts: number,
): void {
  if (!Number.isSafeInteger(attempts) || attempts < 1) {
    throw new Error("Invalid simulated attempt count.");
  }

  harness.database.runTransaction.mockImplementation(
    async (callback) => {
      let result: unknown;

      for (let attempt = 0; attempt < attempts; attempt++) {
        result = await callback(
          harness.transactionInstance,
        );
      }

      return result;
    },
  );
}

/* =========================================================
   Stable execution inputs across retries
========================================================= */

describe("Organization transaction retry stability", () => {
  it.each([2, 3, 5])(
    "preserves execution inputs across %i attempts",
    async (attempts) => {
      const harness = createHarness();

      simulateTransactionRetries(
        harness,
        attempts,
      );

      const handler = vi.fn(
        async () => creationResult(),
      );

      const result =
        await runGrowthOrganizationTransaction(
          CREATE_OPERATION,
          {
            userId: USER_ID,
            request: createRequest(),
            handler,
          },
          harness.dependencies,
        );

      expect(result).toEqual(creationResult());

      expect(handler).toHaveBeenCalledTimes(
        attempts,
      );

      expect(
        harness.createTimestamp,
      ).toHaveBeenCalledTimes(1);

      expect(
        harness.generateEntityId,
      ).toHaveBeenCalledTimes(1);

      expect(
        harness.database.runTransaction,
      ).toHaveBeenCalledTimes(1);

      for (
        let attempt = 1;
        attempt <= attempts;
        attempt++
      ) {
        expect(handler).toHaveBeenNthCalledWith(
          attempt,
          expect.objectContaining({
            userId: USER_ID,
            operationType: CREATE_OPERATION,
            timestamp: TIMESTAMP,
            generatedEntityId: GENERATED_ID,
            request: createRequest(),
          }),
        );
      }
    },
  );

  it("preserves the timestamp when the timestamp provider could return a different value", async () => {
    const harness = createHarness();

    simulateTransactionRetries(harness, 3);

    harness.createTimestamp
      .mockReturnValueOnce(TIMESTAMP)
      .mockReturnValue(
        "2026-02-01T10:00:00.000Z",
      );

    const timestamps: string[] = [];

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async (context) => {
          timestamps.push(context.timestamp);

          return creationResult();
        },
      },
      harness.dependencies,
    );

    expect(timestamps).toEqual([
      TIMESTAMP,
      TIMESTAMP,
      TIMESTAMP,
    ]);

    expect(
      harness.createTimestamp,
    ).toHaveBeenCalledTimes(1);
  });

  it("preserves the creation identifier across automatic retries", async () => {
    const harness = createHarness();

    simulateTransactionRetries(harness, 3);

    harness.generateEntityId
      .mockReturnValueOnce(GENERATED_ID)
      .mockReturnValue("unexpected-new-id");

    const identifiers: string[] = [];

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async (context) => {
          identifiers.push(
            context.generatedEntityId,
          );

          return creationResult();
        },
      },
      harness.dependencies,
    );

    expect(identifiers).toEqual([
      GENERATED_ID,
      GENERATED_ID,
      GENERATED_ID,
    ]);

    expect(
      harness.generateEntityId,
    ).toHaveBeenCalledTimes(1);
  });

  it("does not allocate identifiers during versioned mutation retries", async () => {
    const harness = createHarness();

    simulateTransactionRetries(harness, 3);

    const handler = vi.fn(
      async () => updateResult(),
    );

    const result =
      await runGrowthOrganizationTransaction(
        UPDATE_OPERATION,
        {
          userId: USER_ID,
          request: updateRequest(),
          handler,
        },
        harness.dependencies,
      );

    expect(result).toEqual(updateResult());

    expect(handler).toHaveBeenCalledTimes(3);

    expect(
      harness.generateEntityId,
    ).not.toHaveBeenCalled();

    expect(
      harness.createTimestamp,
    ).toHaveBeenCalledTimes(1);
  });

  it("produces equivalent receipt data across retries", async () => {
    const harness = createHarness();

    simulateTransactionRetries(harness, 3);

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async () => creationResult(),
      },
      harness.dependencies,
    );

    const writes =
      harness.transaction.create.mock.calls;

    expect(writes).toHaveLength(3);

    expect(writes[1]).toEqual(writes[0]);
    expect(writes[2]).toEqual(writes[0]);
  });

  it("resolves the receipt independently during every attempt", async () => {
    const harness = createHarness();

    simulateTransactionRetries(harness, 3);

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async () => creationResult(),
      },
      harness.dependencies,
    );

    expect(
      harness.transaction.get,
    ).toHaveBeenCalledTimes(3);

    for (let attempt = 1; attempt <= 3; attempt++) {
      expect(
        harness.transaction.get,
      ).toHaveBeenNthCalledWith(
        attempt,
        harness.receiptReference,
      );
    }
  });
});

/* =========================================================
   Request isolation across transaction attempts
========================================================= */

describe("Organization transaction retry request isolation", () => {
  it("provides an independent request object for every attempt", async () => {
    const harness = createHarness();

    simulateTransactionRetries(harness, 3);

    const requests: object[] = [];

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async (context) => {
          requests.push(context.request);

          return creationResult();
        },
      },
      harness.dependencies,
    );

    expect(requests).toHaveLength(3);

    expect(new Set(requests).size).toBe(3);

    expect(requests[0]).toEqual(requests[1]);
    expect(requests[1]).toEqual(requests[2]);
  });

  it("isolates nested request payloads between attempts", async () => {
    const harness = createHarness();

    simulateTransactionRetries(harness, 3);

    const payloads: object[] = [];

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async (context) => {
          payloads.push(context.request.payload);

          return creationResult();
        },
      },
      harness.dependencies,
    );

    expect(new Set(payloads).size).toBe(3);
  });

  it("does not carry handler payload mutations into subsequent attempts", async () => {
    const harness = createHarness();

    simulateTransactionRetries(harness, 3);

    const observedNames: string[] = [];

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request: createRequest(),
        handler: async (context) => {
          observedNames.push(
            context.request.payload.name,
          );

          Object.assign(
            context.request.payload,
            {
              name: "Accidentally modified",
            },
          );

          return creationResult();
        },
      },
      harness.dependencies,
    );

    expect(observedNames).toEqual([
      "Professional development",
      "Professional development",
      "Professional development",
    ]);
  });

  it("preserves the original request fingerprint after handler mutation", async () => {
    const harness = createHarness();

    simulateTransactionRetries(harness, 3);

    const request = createRequest();

    const prepared =
      prepareGrowthOrganizationRequestFor(
        CREATE_OPERATION,
        request,
      );

    await runGrowthOrganizationTransaction(
      CREATE_OPERATION,
      {
        userId: USER_ID,
        request,
        handler: async (context) => {
          Object.assign(
            context.request.payload,
            {
              name: "Modified handler payload",
            },
          );

          return creationResult();
        },
      },
      harness.dependencies,
    );

    for (
      const [, receipt] of
        harness.transaction.create.mock.calls
    ) {
      expect(receipt.requestFingerprint).toBe(
        prepared.requestFingerprint,
      );
    }
  });

  it("does not mutate the caller's original request", async () => {
    const harness = createHarness();

    simulateTransactionRetries(harness, 3);

    const request = updateRequest();

    const original = structuredClone(request);

    await runGrowthOrganizationTransaction(
      UPDATE_OPERATION,
      {
        userId: USER_ID,
        request,
        handler: async (context) => {
          Object.assign(
            context.request.payload.changes,
            {
              name: "Modified nested changes",
            },
          );

          return updateResult();
        },
      },
      harness.dependencies,
    );

    expect(request).toEqual(original);
  });

  it("verifies mutation results against the authoritative request", async () => {
    const harness = createHarness();

    await expect(
      runGrowthOrganizationTransaction(
        UPDATE_OPERATION,
        {
          userId: USER_ID,
          request: updateRequest(),
          handler: async (context) => {
            Object.assign(
              context.request.payload,
              {
                entityId: "different-entity",
                expectedVersion: 10,
              },
            );

            return {
              entityId: "different-entity",
              version: 11,
              changed: true,
            };
          },
        },
        harness.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectNoTransactionWrites(harness);
  });
});

/* =========================================================
   Receipt discovery during transaction retries
========================================================= */

describe("Organization transaction retry receipt resolution", () => {
  it("replays a receipt discovered during a subsequent attempt", async () => {
    const historicalReceipt =
      await createHistoricalCreationReceipt();

    const harness = createHarness();

    harness.generateEntityId.mockReturnValue(
      "new-attempt-entity",
    );

    harness.database.runTransaction.mockImplementation(
      async (callback) => {
        await callback(
          harness.transactionInstance,
        );

        installHistoricalReceipt(
          harness,
          historicalReceipt,
        );

        return callback(
          harness.transactionInstance,
        );
      },
    );

    const handler = vi.fn(
      async () => ({
        entityId: "new-attempt-entity",
        version: 1 as const,
        changed: true as const,
      }),
    );

    const result =
      await runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      );

    expect(result).toEqual(creationResult());

    expect(handler).toHaveBeenCalledTimes(1);

    expect(
      harness.transaction.get,
    ).toHaveBeenCalledTimes(2);

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledTimes(1);
  });

  it("rejects a conflicting receipt discovered during a retry", async () => {
    const historicalReceipt =
      await createHistoricalUpdateReceipt();

    const harness = createHarness();

    harness.database.runTransaction.mockImplementation(
      async (callback) => {
        await callback(
          harness.transactionInstance,
        );

        installHistoricalReceipt(
          harness,
          historicalReceipt,
        );

        return callback(
          harness.transactionInstance,
        );
      },
    );

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(handler).toHaveBeenCalledTimes(1);

    expect(
      harness.transaction.get,
    ).toHaveBeenCalledTimes(2);

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledTimes(1);
  });

  it("rejects a corrupted receipt discovered during a retry", async () => {
    const harness = createHarness();

    harness.database.runTransaction.mockImplementation(
      async (callback) => {
        await callback(
          harness.transactionInstance,
        );

        installHistoricalReceipt(
          harness,
          { invalid: true },
        );

        return callback(
          harness.transactionInstance,
        );
      },
    );

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(handler).toHaveBeenCalledTimes(1);

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledTimes(1);
  });

  it("returns the result from the final successful attempt", async () => {
    const harness = createHarness();

    simulateTransactionRetries(harness, 2);

    const unchangedResult = {
      entityId: ENTITY_ID,
      version: 3,
      changed: false,
    };

    const handler = vi.fn(
      async () => updateResult(),
    );

    handler
      .mockResolvedValueOnce(updateResult())
      .mockResolvedValueOnce(unchangedResult);

    const result =
      await runGrowthOrganizationTransaction(
        UPDATE_OPERATION,
        {
          userId: USER_ID,
          request: updateRequest(),
          handler,
        },
        harness.dependencies,
      );

    expect(result).toEqual(unchangedResult);

    expect(handler).toHaveBeenCalledTimes(2);

    expect(
      harness.transaction.create,
    ).toHaveBeenNthCalledWith(
      2,
      harness.receiptReference,
      expect.objectContaining({
        result: unchangedResult,
      }),
    );
  });
});

/* =========================================================
   Mutation handler failure boundaries
========================================================= */

describe("Organization transaction handler failures", () => {
  it.each([
    "NOT_FOUND",
    "VERSION_CONFLICT",
    "VALIDATION_FAILED",
    "INTEGRITY_ERROR",
    "LIMIT_EXCEEDED",
  ] as const)(
    "preserves the original %s domain error",
    async (code) => {
      const harness = createHarness();

      const failure = new GrowthDomainError(
        code,
        "Simulated handler failure.",
      );

      const handler = vi.fn(async () => {
        throw failure;
      });

      await expect(
        runGrowthOrganizationTransaction(
          UPDATE_OPERATION,
          {
            userId: USER_ID,
            request: updateRequest(),
            handler,
          },
          harness.dependencies,
        ),
      ).rejects.toBe(failure);

      expect(handler).toHaveBeenCalledTimes(1);

      expectNoTransactionWrites(harness);
    },
  );

  it("propagates unexpected handler errors", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Unexpected handler failure.",
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler: async () => {
            throw failure;
          },
        },
        harness.dependencies,
      ),
    ).rejects.toBe(failure);

    expectNoTransactionWrites(harness);
  });

  it("does not create a receipt after a handler stages a write and fails", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Failure after staging entity write.",
    );

    const entityReference = {
      id: GENERATED_ID,
    };

    const entityDocument = {
      id: GENERATED_ID,
      userId: USER_ID,
    };

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler: async () => {
            harness.transaction.create(
              entityReference,
              entityDocument,
            );

            throw failure;
          },
        },
        harness.dependencies,
      ),
    ).rejects.toBe(failure);

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledExactlyOnceWith(
      entityReference,
      entityDocument,
    );

    expect(
      harness.transaction.create,
    ).not.toHaveBeenCalledWith(
      harness.receiptReference,
      expect.anything(),
    );
  });

  it("does not automatically retry a handler domain error", async () => {
    const harness = createHarness();

    const handler = vi.fn(async () => {
      throw new GrowthDomainError(
        "VERSION_CONFLICT",
        "Stale entity version.",
      );
    });

    await expect(
      runGrowthOrganizationTransaction(
        UPDATE_OPERATION,
        {
          userId: USER_ID,
          request: updateRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    expect(handler).toHaveBeenCalledTimes(1);

    expect(
      harness.database.runTransaction,
    ).toHaveBeenCalledTimes(1);

    expectNoTransactionWrites(harness);
  });
});

/* =========================================================
   Invalid mutation result boundaries
========================================================= */

describe("Organization transaction invalid handler results", () => {
  it.each([
    null,
    undefined,
    {},
    [],
    "invalid result",
    {
      entityId: "incorrect-entity",
      version: 1,
      changed: true,
    },
    {
      entityId: GENERATED_ID,
      version: 2,
      changed: true,
    },
    {
      entityId: GENERATED_ID,
      version: 1,
      changed: false,
    },
    {
      entityId: GENERATED_ID,
      version: 1,
      changed: true,
      unexpected: true,
    },
  ])("rejects invalid creation results without a receipt", async (result) => {
    const harness = createHarness();

    const handler = vi.fn(
      async () =>
        result as ReturnType<typeof creationResult>,
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toBeInstanceOf(GrowthDomainError);

    expect(handler).toHaveBeenCalledTimes(1);

    expectNoTransactionWrites(harness);
  });

  it.each([
    {
      entityId: "incorrect-entity",
      version: 4,
      changed: true,
    },
    {
      entityId: ENTITY_ID,
      version: 3,
      changed: true,
    },
    {
      entityId: ENTITY_ID,
      version: 5,
      changed: true,
    },
    {
      entityId: ENTITY_ID,
      version: 4,
      changed: false,
    },
    {
      entityId: ENTITY_ID,
      version: 2,
      changed: false,
    },
  ])("rejects inconsistent versioned results without a receipt", async (result) => {
    const harness = createHarness();

    await expect(
      runGrowthOrganizationTransaction(
        UPDATE_OPERATION,
        {
          userId: USER_ID,
          request: updateRequest(),
          handler: async () => result,
        },
        harness.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectNoTransactionWrites(harness);
  });

  it("does not stage a receipt when a handler writes an entity but returns an invalid result", async () => {
    const harness = createHarness();

    const entityReference = {
      id: GENERATED_ID,
    };

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler: async () => {
            harness.transaction.create(
              entityReference,
              { id: GENERATED_ID },
            );

            return {
              entityId: "incorrect-entity",
              version: 1 as const,
              changed: true as const,
            };
          },
        },
        harness.dependencies,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledExactlyOnceWith(
      entityReference,
      { id: GENERATED_ID },
    );

    expect(
      harness.transaction.create,
    ).not.toHaveBeenCalledWith(
      harness.receiptReference,
      expect.anything(),
    );
  });
});

/* =========================================================
   Infrastructure failure boundaries
========================================================= */

describe("Organization transaction infrastructure failures", () => {
  it("propagates timestamp provider failures", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Timestamp provider unavailable.",
    );

    harness.createTimestamp.mockImplementation(
      () => {
        throw failure;
      },
    );

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toBe(failure);

    expect(handler).not.toHaveBeenCalled();

    expect(
      harness.generateEntityId,
    ).not.toHaveBeenCalled();

    expect(
      harness.database.runTransaction,
    ).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });

  it("propagates identifier allocation failures", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Identifier allocation failed.",
    );

    harness.generateEntityId.mockImplementation(
      () => {
        throw failure;
      },
    );

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toBe(failure);

    expect(handler).not.toHaveBeenCalled();

    expect(
      harness.database.runTransaction,
    ).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });

  it("propagates receipt reference construction failures", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Receipt reference unavailable.",
    );

    harness.database.doc.mockImplementation(
      () => {
        throw failure;
      },
    );

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toBe(failure);

    expect(handler).not.toHaveBeenCalled();

    expect(
      harness.database.runTransaction,
    ).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });

  it("propagates transaction startup failures", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Transaction unavailable.",
    );

    harness.database.runTransaction.mockRejectedValue(
      failure,
    );

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toBe(failure);

    expect(handler).not.toHaveBeenCalled();

    expect(
      harness.transaction.get,
    ).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });

  it("propagates receipt read failures without executing the handler", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Receipt read failed.",
    );

    harness.transaction.get.mockRejectedValue(
      failure,
    );

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toBe(failure);

    expect(handler).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });

  it("propagates receipt snapshot data failures", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Receipt snapshot decoding failed.",
    );

    harness.receiptSnapshot.exists = true;

    harness.receiptSnapshot.data.mockImplementation(
      () => {
        throw failure;
      },
    );

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toBe(failure);

    expect(handler).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });

  it("propagates receipt staging failures", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Receipt staging failed.",
    );

    harness.transaction.create.mockImplementation(
      () => {
        throw failure;
      },
    );

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toBe(failure);

    expect(handler).toHaveBeenCalledTimes(1);

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Transaction completion boundaries
========================================================= */

describe("Organization transaction completion boundaries", () => {
  it("does not return success when transaction commit fails", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Transaction commit failed.",
    );

    harness.database.runTransaction.mockImplementation(
      async (callback) => {
        await callback(
          harness.transactionInstance,
        );

        throw failure;
      },
    );

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toBe(failure);

    expect(handler).toHaveBeenCalledTimes(1);

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledTimes(1);
  });

  it("does not return replay success when the outer transaction fails", async () => {
    const harness = createHarness();

    const receipt =
      await createHistoricalCreationReceipt();

    installHistoricalReceipt(harness, receipt);

    const failure = new Error(
      "Replay transaction completion failed.",
    );

    harness.database.runTransaction.mockImplementation(
      async (callback) => {
        await callback(
          harness.transactionInstance,
        );

        throw failure;
      },
    );

    const handler = vi.fn(
      async () => creationResult(),
    );

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toBe(failure);

    expect(handler).not.toHaveBeenCalled();

    expectNoTransactionWrites(harness);
  });

  it("does not return a previous attempt result when a later attempt fails", async () => {
    const harness = createHarness();

    simulateTransactionRetries(harness, 2);

    const failure = new Error(
      "Later transaction attempt failed.",
    );

    const handler = vi.fn(
      async () => creationResult(),
    );

    handler
      .mockResolvedValueOnce(creationResult())
      .mockRejectedValueOnce(failure);

    await expect(
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler,
        },
        harness.dependencies,
      ),
    ).rejects.toBe(failure);

    expect(handler).toHaveBeenCalledTimes(2);

    expect(
      harness.transaction.create,
    ).toHaveBeenCalledTimes(1);
  });

  it("waits for outer transaction completion before resolving", async () => {
    const harness = createHarness();

    let releaseCommit!: () => void;

    const commitGate = new Promise<void>(
      (resolve) => {
        releaseCommit = resolve;
      },
    );

    let signalCallbackCompleted!: () => void;

    const callbackCompleted = new Promise<void>(
      (resolve) => {
        signalCallbackCompleted = resolve;
      },
    );

    harness.database.runTransaction.mockImplementation(
      async (callback) => {
        const result = await callback(
          harness.transactionInstance,
        );

        signalCallbackCompleted();

        await commitGate;

        return result;
      },
    );

    let operationResolved = false;

    const operation =
      runGrowthOrganizationTransaction(
        CREATE_OPERATION,
        {
          userId: USER_ID,
          request: createRequest(),
          handler: async () => creationResult(),
        },
        harness.dependencies,
      ).then((result) => {
        operationResolved = true;

        return result;
      });

    try {
      await Promise.race([
        callbackCompleted,
        operation.then(() => {
          throw new Error(
            "Operation resolved before callback completion.",
          );
        }),
      ]);

      expect(operationResolved).toBe(false);

      expect(
        harness.transaction.create,
      ).toHaveBeenCalledTimes(1);
    } finally {
      releaseCommit();
    }

    await expect(operation).resolves.toEqual(
      creationResult(),
    );

    expect(operationResolved).toBe(true);
  });
});
