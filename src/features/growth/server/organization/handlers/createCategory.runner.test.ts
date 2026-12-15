import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  DocumentReference,
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";

import {
  prepareGrowthOrganizationRequestFor,
} from "@/features/growth/persistence/organizationRequests";

import {
  runGrowthOrganizationTransaction,
} from "../transactionRunner";

import {
  handleGrowthCreateCategory,
} from "./createCategory";

import {
  createGrowthDomainCandidate,
  createGrowthCategoryCandidate,
} from "../entityConstruction";

import {
  deriveGrowthEntityReservationIdentity,
} from "../entityReservationIdentity";

import {
  deriveGrowthOrganizationNameReservationId,
} from "../nameReservationIdentity";

import type {
  GrowthOrganizationTransactionDependencies,
} from "../transactionContracts";

/* =========================================================
   Test constants
========================================================= */

const USER_ID = "user-001";

const DOMAIN_ID = "parent-domain-001";

const ENTITY_ID = "generated-category-001";

const OPERATION_ID = "operation-001";

const TIMESTAMP = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.createCategory" as const;

function createRequest() {
  return {
    operationId: OPERATION_ID,

    operationType: OPERATION,

    payload: {
      domainId: DOMAIN_ID,

      name: "Software development",

      description: "Technical learning",

      color: "#123456",

      order: 0,
    },
  };
}

function expectedResult() {
  return {
    entityId: ENTITY_ID,

    version: 1,

    changed: true,
  };
}

/* =========================================================
   Firestore reference fixtures
========================================================= */

function reference(path: string) {
  return {
    id: path.split("/").at(-1),

    path,

    collection: (name: string) =>
      collection(`${path}/${name}`),
  };
}

function collection(path: string) {
  return {
    doc: (id: string) =>
      reference(`${path}/${id}`),
  };
}

/* =========================================================
   Transaction runner harness
========================================================= */

function createHarness() {
  const request = createRequest();

  const parent =
    createGrowthDomainCandidate(
      {
        userId: USER_ID,

        generatedEntityId: DOMAIN_ID,

        timestamp: TIMESTAMP,
      },
      {
        name: "Professional development",

        order: 0,
      },
    );

  const constructed =
    createGrowthCategoryCandidate(
      {
        userId: USER_ID,

        generatedEntityId: ENTITY_ID,

        timestamp: TIMESTAMP,
      },
      request.payload,
    );

  const identity =
    deriveGrowthEntityReservationIdentity({
      kind: "category",

      entity: constructed.entity,
    });

  const reservationId =
    deriveGrowthOrganizationNameReservationId(
      identity,
    );

  const parentPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_DOMAINS,
    DOMAIN_ID,
  ].join("/");

  const entityPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_CATEGORIES,
    ENTITY_ID,
  ].join("/");

  const reservationPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_UNIQUE_KEYS,
    reservationId,
  ].join("/");

  const receiptPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    OPERATION_ID,
  ].join("/");

  const documents =
    new Map<string, unknown>();

  documents.set(
    parentPath,
    structuredClone(parent.document),
  );

  const events: string[] = [];

  let writesStarted = false;

  const get = vi.fn(
    async (ref: DocumentReference) => {
      if (writesStarted) {
        throw new Error(
          "Read attempted after writes started.",
        );
      }

      events.push(`read:${ref.path}`);

      return {
        id: ref.id,

        ref,

        exists: documents.has(ref.path),

        data: () =>
          structuredClone(
            documents.get(ref.path),
          ),
      };
    },
  );

  const create = vi.fn(
    (
      ref: DocumentReference,
      document: unknown,
    ) => {
      writesStarted = true;

      events.push(`create:${ref.path}`);

      return document;
    },
  );

  const set = vi.fn();

  const update = vi.fn();

  const remove = vi.fn();

  const transaction = {
    get,
    create,
    set,
    update,
    delete: remove,
  } as unknown as Transaction;

  const runTransaction = vi.fn(
    async (
      callback: (
        transaction: Transaction,
      ) => Promise<unknown>,
    ) => {
      writesStarted = false;

      return callback(transaction);
    },
  );

  const database = {
    doc: vi.fn(reference),

    collection: vi.fn(collection),

    runTransaction,
  };

  const createTimestamp =
    vi.fn(() => TIMESTAMP);

  const generateEntityId =
    vi.fn(() => ENTITY_ID);

  const dependencies:
    GrowthOrganizationTransactionDependencies = {
      database:
        database as unknown as Firestore,

      createTimestamp,

      generateEntityId,
    };

  const handler =
    vi.fn(handleGrowthCreateCategory);

  function execute(
    suppliedRequest: unknown = request,
  ) {
    return runGrowthOrganizationTransaction(
      OPERATION,
      {
        userId: USER_ID,

        request: suppliedRequest,

        handler,
      },
      dependencies,
    );
  }

  function expectNoWrites() {
    expect(create).not.toHaveBeenCalled();

    expect(set).not.toHaveBeenCalled();

    expect(update).not.toHaveBeenCalled();

    expect(remove).not.toHaveBeenCalled();
  }

  return {
    request,
    parent,
    constructed,
    identity,
    reservationId,
    parentPath,
    entityPath,
    reservationPath,
    receiptPath,
    documents,
    events,
    get,
    create,
    set,
    update,
    remove,
    transaction,
    database,
    runTransaction,
    createTimestamp,
    generateEntityId,
    dependencies,
    handler,
    execute,
    expectNoWrites,
  };
}

/* =========================================================
   Successful transaction runner integration
========================================================= */

describe("Category creation transaction runner", () => {
  it("returns the exact committed operation result", async () => {
    const harness = createHarness();

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      expectedResult(),
    );
  });

  it("executes the handler exactly once", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.handler,
    ).toHaveBeenCalledTimes(1);

    expect(
      harness.runTransaction,
    ).toHaveBeenCalledTimes(1);
  });

  it("supplies the authoritative execution context", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.handler.mock.calls[0][0],
    ).toMatchObject({
      userId: USER_ID,

      generatedEntityId: ENTITY_ID,

      timestamp: TIMESTAMP,

      operationType: OPERATION,

      request: harness.request,

      transaction: harness.transaction,
    });
  });

  it("allocates trusted metadata exactly once", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.createTimestamp,
    ).toHaveBeenCalledTimes(1);

    expect(
      harness.generateEntityId,
    ).toHaveBeenCalledTimes(1);

    expect(
      harness.generateEntityId,
    ).toHaveBeenCalledWith(
      USER_ID,
      OPERATION,
    );
  });

  it("reads the receipt before resolving the parent", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.receiptPath,
      harness.parentPath,
      harness.reservationPath,
    ]);
  });

  it("stages exactly three create-only writes", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.create,
    ).toHaveBeenCalledTimes(3);

    expect(
      harness.set,
    ).not.toHaveBeenCalled();

    expect(
      harness.update,
    ).not.toHaveBeenCalled();

    expect(
      harness.remove,
    ).not.toHaveBeenCalled();
  });

  it("preserves the complete authoritative execution sequence", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,

      `read:${harness.parentPath}`,

      `read:${harness.reservationPath}`,

      `create:${harness.reservationPath}`,

      `create:${harness.entityPath}`,

      `create:${harness.receiptPath}`,
    ]);
  });

  it("persists the exact canonical category document", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.create,
    ).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        path: harness.entityPath,
      }),
      harness.constructed.document,
    );
  });

  it("persists the authoritative parent identifier", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.create.mock.calls[1][1],
    ).toMatchObject({
      id: ENTITY_ID,

      userId: USER_ID,

      kind: "category",

      domainId: DOMAIN_ID,
    });
  });

  it("does not stage modifications to the parent domain", async () => {
    const harness = createHarness();

    const original = structuredClone(
      harness.documents.get(
        harness.parentPath,
      ),
    );

    await harness.execute();

    expect(
      harness.create.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).not.toContain(harness.parentPath);

    expect(
      harness.documents.get(
        harness.parentPath,
      ),
    ).toStrictEqual(original);

    expect(
      harness.set,
    ).not.toHaveBeenCalled();

    expect(
      harness.update,
    ).not.toHaveBeenCalled();

    expect(
      harness.remove,
    ).not.toHaveBeenCalled();
  });

  it("persists the exact scoped reservation document", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.create.mock.calls[0][1],
    ).toStrictEqual({
      id: harness.reservationId,

      userId: USER_ID,

      entityId: ENTITY_ID,

      scope: harness.identity.scope,

      normalizedName:
        harness.identity.normalizedName,

      createdAt: TIMESTAMP,
    });
  });

  it("persists a receipt matching the request and result", async () => {
    const harness = createHarness();

    const prepared =
      prepareGrowthOrganizationRequestFor(
        OPERATION,
        harness.request,
      );

    const result = await harness.execute();

    expect(
      harness.create.mock.calls[2][1],
    ).toMatchObject({
      userId: USER_ID,

      id: OPERATION_ID,

      operationType: OPERATION,

      requestFingerprint:
        prepared.requestFingerprint,

      completedAt: TIMESTAMP,

      result,
    });
  });

  it("does not persist the original request payload in the receipt", async () => {
    const harness = createHarness();

    await harness.execute();

    const receipt =
      harness.create.mock.calls[2][1];

    expect(receipt).not.toHaveProperty(
      "payload",
    );

    expect(receipt).not.toHaveProperty(
      "request",
    );
  });

  it("returns a JSON-serializable operation result", async () => {
    const harness = createHarness();

    const result = await harness.execute();

    expect(
      JSON.parse(JSON.stringify(result)),
    ).toStrictEqual(result);
  });

  it("preserves the original caller request", async () => {
    const harness = createHarness();

    const original =
      structuredClone(harness.request);

    await harness.execute();

    expect(
      harness.request,
    ).toStrictEqual(original);
  });

  it("isolates the handler request from the caller request", async () => {
    const harness = createHarness();

    await harness.execute();

    const context =
      harness.handler.mock.calls[0][0];

    expect(context.request).not.toBe(
      harness.request,
    );

    expect(context.request.payload).not.toBe(
      harness.request.payload,
    );

    expect(context.request).toStrictEqual(
      harness.request,
    );
  });
});

/* =========================================================
   Historical execution fixtures
========================================================= */

type CategoryRunnerHarness =
  ReturnType<typeof createHarness>;

function isCapturedDocument(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function cloneCapturedDocument(
  value: unknown,
): Record<string, unknown> {
  if (!isCapturedDocument(value)) {
    throw new Error(
      "Expected a captured Firestore document.",
    );
  }

  return structuredClone(value);
}

async function createHistoricalExecution() {
  const harness = createHarness();

  const result = await harness.execute();

  const reservation = cloneCapturedDocument(
    harness.create.mock.calls[0][1],
  );

  const entity = cloneCapturedDocument(
    harness.create.mock.calls[1][1],
  );

  const receipt = cloneCapturedDocument(
    harness.create.mock.calls[2][1],
  );

  return {
    result,
    reservation,
    entity,
    receipt,
  };
}

async function createReplayHarness() {
  const historical =
    await createHistoricalExecution();

  const harness = createHarness();

  harness.documents.set(
    harness.reservationPath,
    historical.reservation,
  );

  harness.documents.set(
    harness.entityPath,
    historical.entity,
  );

  harness.documents.set(
    harness.receiptPath,
    historical.receipt,
  );

  return {
    harness,
    historical,
  };
}

function expectReceiptOnly(
  harness: CategoryRunnerHarness,
) {
  expect(harness.handler).not.toHaveBeenCalled();

  expect(harness.get).toHaveBeenCalledTimes(1);

  expect(
    harness.get.mock.calls[0][0].path,
  ).toBe(harness.receiptPath);

  harness.expectNoWrites();
}

/* =========================================================
   Historical category creation replay
========================================================= */

describe("Category creation historical replay", () => {
  it("returns the exact historical result", async () => {
    const { harness, historical } =
      await createReplayHarness();

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expectReceiptOnly(harness);
  });

  it("bypasses parent validation during replay", async () => {
    const { harness, historical } =
      await createReplayHarness();

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expect(
      harness.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).not.toContain(harness.parentPath);

    expectReceiptOnly(harness);
  });

  it("replays after the parent domain is archived", async () => {
    const { harness, historical } =
      await createReplayHarness();

    harness.documents.set(
      harness.parentPath,
      {
        ...harness.parent.document,
        archivedAt: TIMESTAMP,
        version: 2,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expectReceiptOnly(harness);
  });

  it("replays when the parent domain is missing", async () => {
    const { harness, historical } =
      await createReplayHarness();

    harness.documents.delete(
      harness.parentPath,
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expectReceiptOnly(harness);
  });

  it("replays when the current parent document is corrupted", async () => {
    const { harness, historical } =
      await createReplayHarness();

    harness.documents.set(
      harness.parentPath,
      {
        ...harness.parent.document,
        userId: "another-user",
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expectReceiptOnly(harness);
  });

  it("replays after the category is archived", async () => {
    const { harness, historical } =
      await createReplayHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...historical.entity,
        archivedAt: TIMESTAMP,
        version: 2,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expectReceiptOnly(harness);
  });

  it("replays after the category name changes", async () => {
    const { harness, historical } =
      await createReplayHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...historical.entity,
        name: "Renamed category",
        normalizedName: "renamed category",
        version: 2,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expectReceiptOnly(harness);
  });

  it("replays after the category moves to another domain", async () => {
    const { harness, historical } =
      await createReplayHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...historical.entity,
        domainId: "another-domain",
        version: 2,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expectReceiptOnly(harness);
  });

  it("replays when the current category document is missing", async () => {
    const { harness, historical } =
      await createReplayHarness();

    harness.documents.delete(
      harness.entityPath,
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expectReceiptOnly(harness);
  });

  it("does not reacquire a missing historical reservation", async () => {
    const { harness, historical } =
      await createReplayHarness();

    harness.documents.delete(
      harness.reservationPath,
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expectReceiptOnly(harness);
  });

  it("returns the historical identifier instead of a newly generated identifier", async () => {
    const { harness, historical } =
      await createReplayHarness();

    harness.generateEntityId.mockReturnValue(
      "newly-generated-category",
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expectReceiptOnly(harness);
  });

  it("preserves the historical receipt when the server timestamp changes", async () => {
    const { harness, historical } =
      await createReplayHarness();

    harness.createTimestamp.mockReturnValue(
      "2026-12-16T12:00:00.000Z",
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expect(
      harness.documents.get(
        harness.receiptPath,
      ),
    ).toStrictEqual(historical.receipt);

    expectReceiptOnly(harness);
  });

  it.each([2, 3, 5])(
    "returns identical results across %i repeated replays",
    async (count) => {
      const { harness, historical } =
        await createReplayHarness();

      for (let index = 0; index < count; index++) {
        await expect(
          harness.execute(),
        ).resolves.toStrictEqual(
          historical.result,
        );
      }

      expect(
        harness.handler,
      ).not.toHaveBeenCalled();

      expect(
        harness.get.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual(
        Array(count).fill(harness.receiptPath),
      );

      harness.expectNoWrites();
    },
  );

  it("preserves all simulated persisted documents during replay", async () => {
    const { harness, historical } =
      await createReplayHarness();

    const original = structuredClone(
      [...harness.documents.entries()],
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expect(
      [...harness.documents.entries()],
    ).toStrictEqual(original);

    expectReceiptOnly(harness);
  });
});

/* =========================================================
   Operation identifier conflicts
========================================================= */

describe("Category creation operation conflicts", () => {
  const payloadChanges: Array<
    [string, Record<string, unknown>]
  > = [
    [
      "parent domain",
      { domainId: "another-domain" },
    ],
    [
      "category name",
      { name: "Another category" },
    ],
    [
      "display name capitalization",
      { name: "SOFTWARE DEVELOPMENT" },
    ],
    [
      "description",
      { description: "Different description" },
    ],
    [
      "color",
      { color: "#654321" },
    ],
    [
      "order",
      { order: 5 },
    ],
  ];

  it.each(payloadChanges)(
    "rejects reuse of an operation identifier with a changed %s",
    async (_label, changes) => {
      const { harness, historical } =
        await createReplayHarness();

      const request = {
        ...harness.request,
        payload: {
          ...harness.request.payload,
          ...changes,
        },
      };

      await expect(
        harness.execute(request),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(
        harness.documents.get(
          harness.receiptPath,
        ),
      ).toStrictEqual(historical.receipt);

      expectReceiptOnly(harness);
    },
  );

  it("rejects reuse after removing the optional description", async () => {
    const { harness } =
      await createReplayHarness();

    const {
      description,
      ...payload
    } = harness.request.payload;

    expect(description).toBeDefined();

    await expect(
      harness.execute({
        ...harness.request,
        payload,
      }),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expectReceiptOnly(harness);
  });

  it("rejects reuse after removing the optional color", async () => {
    const { harness } =
      await createReplayHarness();

    const {
      color,
      ...payload
    } = harness.request.payload;

    expect(color).toBeDefined();

    await expect(
      harness.execute({
        ...harness.request,
        payload,
      }),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expectReceiptOnly(harness);
  });

  it("rejects a changed parent before attempting to resolve it", async () => {
    const { harness } =
      await createReplayHarness();

    await expect(
      harness.execute({
        ...harness.request,
        payload: {
          ...harness.request.payload,
          domainId: "missing-domain",
        },
      }),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expectReceiptOnly(harness);
  });

  it("preserves the original request following an operation conflict", async () => {
    const { harness } =
      await createReplayHarness();

    const request = {
      ...harness.request,
      payload: {
        ...harness.request.payload,
        domainId: "another-domain",
      },
    };

    const original =
      structuredClone(request);

    await expect(
      harness.execute(request),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(request).toStrictEqual(original);

    expectReceiptOnly(harness);
  });
});

/* =========================================================
   Historical receipt integrity
========================================================= */

describe("Category creation historical receipt integrity", () => {
  const corruptions: Array<
    [string, Record<string, unknown>]
  > = [
    [
      "incorrect receipt identifier",
      { id: "another-operation" },
    ],
    [
      "incorrect owner",
      { userId: "another-user" },
    ],
    [
      "empty owner",
      { userId: "" },
    ],
    [
      "invalid operation type",
      { operationType: "invalid-operation" },
    ],
    [
      "invalid fingerprint",
      { requestFingerprint: "invalid" },
    ],
    [
      "missing fingerprint",
      { requestFingerprint: undefined },
    ],
    [
      "invalid completion timestamp",
      { completedAt: "invalid" },
    ],
    [
      "missing completion timestamp",
      { completedAt: undefined },
    ],
    [
      "missing result",
      { result: undefined },
    ],
    [
      "unexpected receipt field",
      { unexpectedField: true },
    ],
  ];

  it.each(corruptions)(
    "rejects historical receipt corruption: %s",
    async (_label, changes) => {
      const { harness, historical } =
        await createReplayHarness();

      const corrupted = {
        ...historical.receipt,
        ...changes,
      };

      harness.documents.set(
        harness.receiptPath,
        corrupted,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        harness.documents.get(
          harness.receiptPath,
        ),
      ).toStrictEqual(corrupted);

      expectReceiptOnly(harness);
    },
  );

  const resultCorruptions: Array<
    [string, Record<string, unknown>]
  > = [
    [
      "empty entity identifier",
      { entityId: "" },
    ],
    [
      "zero version",
      { version: 0 },
    ],
    [
      "noninitial creation version",
      { version: 2 },
    ],
    [
      "fractional version",
      { version: 1.5 },
    ],
    [
      "unchanged creation result",
      { changed: false },
    ],
    [
      "missing changed flag",
      { changed: undefined },
    ],
    [
      "unexpected result field",
      { unexpectedField: true },
    ],
  ];

  it.each(resultCorruptions)(
    "rejects historical result corruption: %s",
    async (_label, changes) => {
      const { harness, historical } =
        await createReplayHarness();

      harness.documents.set(
        harness.receiptPath,
        {
          ...historical.receipt,
          result: {
            ...historical.result,
            ...changes,
          },
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectReceiptOnly(harness);
    },
  );
});

/* =========================================================
   Transaction retry simulation
========================================================= */

function installRetrySimulation(
  harness: CategoryRunnerHarness,
  attempts: number,
  beforeAttempt?: (attempt: number) => void,
) {
  const originalGet =
    harness.get.getMockImplementation();

  if (!originalGet) {
    throw new Error("Missing read implementation.");
  }

  const transactions: Transaction[] = [];

  const attemptReads: string[][] = [];

  const attemptWrites: Array<
    Array<{
      path: string;
      document: Record<string, unknown>;
    }>
  > = [];

  harness.runTransaction.mockImplementation(
    async (callback) => {
      let result: unknown;

      for (
        let attempt = 0;
        attempt < attempts;
        attempt++
      ) {
        beforeAttempt?.(attempt);

        let writesStarted = false;

        const writes: Array<{
          path: string;
          document: Record<string, unknown>;
        }> = [];

        attemptWrites.push(writes);

        const reads: string[] = [];

        attemptReads.push(reads);

        const transaction = {
          get: vi.fn(
            async (ref: DocumentReference) => {
              if (writesStarted) {
                throw new Error(
                  "Read attempted after writes started.",
                );
              }

              reads.push(ref.path);

              return {
                id: ref.id,

                ref,

                exists:
                  harness.documents.has(ref.path),

                data: () =>
                  structuredClone(
                    harness.documents.get(ref.path),
                  ),
              };
            },
          ),

          create: vi.fn(
            (
              ref: DocumentReference,
              document: unknown,
            ) => {
              writesStarted = true;

              writes.push({
                path: ref.path,

                document:
                  cloneCapturedDocument(document),
              });

              return document;
            },
          ),

          set: harness.set,

          update: harness.update,

          delete: harness.remove,
        } as unknown as Transaction;

        transactions.push(transaction);

        result = await callback(transaction);
      }

      return result;
    },
  );

  return {
    transactions,
    attemptReads,
    attemptWrites,
  };
}

/* =========================================================
   Stable metadata across transaction retries
========================================================= */

describe("Category creation transaction retry stability", () => {
  it.each([2, 3, 5])(
    "preserves trusted metadata across %i attempts",
    async (attempts) => {
      const harness = createHarness();

      installRetrySimulation(
        harness,
        attempts,
      );

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual(
        expectedResult(),
      );

      expect(
        harness.createTimestamp,
      ).toHaveBeenCalledTimes(1);

      expect(
        harness.generateEntityId,
      ).toHaveBeenCalledTimes(1);

      expect(
        harness.handler,
      ).toHaveBeenCalledTimes(attempts);

      for (
        const [context]
        of harness.handler.mock.calls
      ) {
        expect(context).toMatchObject({
          userId: USER_ID,

          generatedEntityId: ENTITY_ID,

          timestamp: TIMESTAMP,

          operationType: OPERATION,
        });
      }
    },
  );

  it.each([2, 3, 5])(
    "produces identical canonical writes across %i attempts",
    async (attempts) => {
      const harness = createHarness();

      const simulation =
        installRetrySimulation(
          harness,
          attempts,
        );

      await harness.execute();

      expect(
        simulation.attemptWrites,
      ).toHaveLength(attempts);

      for (
        const writes
        of simulation.attemptWrites
      ) {
        expect(writes).toHaveLength(3);

        expect(
          writes.map(({ path }) => path),
        ).toStrictEqual([
          harness.reservationPath,
          harness.entityPath,
          harness.receiptPath,
        ]);

        expect(writes).toStrictEqual(
          simulation.attemptWrites[0],
        );
      }
    },
  );

  it("uses a fresh transaction context for every attempt", async () => {
    const harness = createHarness();

    const simulation =
      installRetrySimulation(harness, 3);

    await harness.execute();

    expect(
      new Set(simulation.transactions).size,
    ).toBe(3);

    const contexts =
      harness.handler.mock.calls.map(
        ([context]) => context,
      );

    expect(new Set(contexts).size).toBe(3);

    for (
      let index = 0;
      index < contexts.length;
      index++
    ) {
      expect(
        contexts[index].transaction,
      ).toBe(
        simulation.transactions[index],
      );
    }
  });

  it("isolates request objects across retry attempts", async () => {
    const harness = createHarness();

    installRetrySimulation(harness, 3);

    const original =
      structuredClone(harness.request);

    await harness.execute();

    const requests =
      harness.handler.mock.calls.map(
        ([context]) => context.request,
      );

    expect(new Set(requests).size).toBe(3);

    expect(
      new Set(
        requests.map(
          (request) => request.payload,
        ),
      ).size,
    ).toBe(3);

    for (const request of requests) {
      expect(request).toStrictEqual(original);

      expect(request).not.toBe(
        harness.request,
      );
    }

    expect(
      harness.request,
    ).toStrictEqual(original);
  });
});

/* =========================================================
   Fresh authoritative parent resolution
========================================================= */

describe("Category creation retry parent validation", () => {
  it("resolves the parent again on every retry", async () => {
    const harness = createHarness();

    const simulation =
      installRetrySimulation(harness, 3);

    await harness.execute();

    expect(
      simulation.attemptReads,
    ).toHaveLength(3);

    for (
      const reads
      of simulation.attemptReads
    ) {
      expect(reads).toStrictEqual([
        harness.receiptPath,
        harness.parentPath,
        harness.reservationPath,
      ]);
    }
  });

  it("rejects a parent archived between attempts", async () => {
    const harness = createHarness();

    const simulation =
      installRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            harness.documents.set(
              harness.parentPath,
              {
                ...harness.parent.document,

                archivedAt: TIMESTAMP,

                version: 2,
              },
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    expect(
      simulation.attemptWrites[0],
    ).toHaveLength(3);

    expect(
      simulation.attemptWrites[1],
    ).toHaveLength(0);

    expect(
      harness.handler,
    ).toHaveBeenCalledTimes(2);
  });

  it("rejects a parent removed between attempts", async () => {
    const harness = createHarness();

    const simulation =
      installRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            harness.documents.delete(
              harness.parentPath,
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(
      simulation.attemptWrites[0],
    ).toHaveLength(3);

    expect(
      simulation.attemptWrites[1],
    ).toHaveLength(0);
  });

  it("rejects parent corruption discovered during a retry", async () => {
    const harness = createHarness();

    const simulation =
      installRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            harness.documents.set(
              harness.parentPath,
              {
                ...harness.parent.document,

                userId: "another-user",
              },
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(
      simulation.attemptWrites[1],
    ).toHaveLength(0);
  });

  it("accepts a valid parent revision between attempts", async () => {
    const harness = createHarness();

    const simulation =
      installRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            harness.documents.set(
              harness.parentPath,
              {
                ...harness.parent.document,

                version: 2,

                name: "Updated parent",

                normalizedName: "updated parent",
              },
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      expectedResult(),
    );

    expect(
      simulation.attemptWrites[1],
    ).toStrictEqual(
      simulation.attemptWrites[0],
    );
  });
});

/* =========================================================
   Historical receipt discovery during retries
========================================================= */

describe("Category creation retry receipt discovery", () => {
  it("returns a completed receipt discovered during a retry", async () => {
    const historical =
      await createHistoricalExecution();

    const harness = createHarness();

    const simulation =
      installRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            harness.documents.set(
              harness.receiptPath,
              historical.receipt,
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expect(harness.handler).toHaveBeenCalledTimes(1);

    expect(
      simulation.attemptWrites[0],
    ).toHaveLength(3);

    expect(
      simulation.attemptWrites[1],
    ).toHaveLength(0);

    expect(
      simulation.attemptReads[1],
    ).toStrictEqual([
      harness.receiptPath,
    ]);
  });

  it("returns the winning historical entity identifier", async () => {
    const historical =
      await createHistoricalExecution();

    const harness = createHarness();

    const winningResult = {
      ...historical.result,

      entityId: "winning-category-001",
    };

    const winningReceipt = {
      ...historical.receipt,

      result: winningResult,
    };

    const simulation =
      installRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            harness.documents.set(
              harness.receiptPath,
              winningReceipt,
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      winningResult,
    );

    expect(
      harness.generateEntityId,
    ).toHaveBeenCalledTimes(1);

    expect(
      simulation.attemptWrites[1],
    ).toHaveLength(0);

    expect(harness.handler).toHaveBeenCalledTimes(1);
  });

  it("prioritizes a discovered receipt over newly archived parent state", async () => {
    const historical =
      await createHistoricalExecution();

    const harness = createHarness();

    const simulation =
      installRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            harness.documents.set(
              harness.receiptPath,
              historical.receipt,
            );

            harness.documents.set(
              harness.parentPath,
              {
                ...harness.parent.document,

                archivedAt: TIMESTAMP,

                version: 2,
              },
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expect(
      simulation.attemptReads[1],
    ).toStrictEqual([
      harness.receiptPath,
    ]);

    expect(
      simulation.attemptWrites[1],
    ).toHaveLength(0);

    expect(harness.handler).toHaveBeenCalledTimes(1);
  });

  it("rejects a conflicting receipt discovered during a retry", async () => {
    const historical =
      await createHistoricalExecution();

    const harness = createHarness();

    const conflictingRequest = {
      ...harness.request,

      payload: {
        ...harness.request.payload,

        domainId: "another-domain",
      },
    };

    const prepared =
      prepareGrowthOrganizationRequestFor(
        OPERATION,
        conflictingRequest,
      );

    const simulation =
      installRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            harness.documents.set(
              harness.receiptPath,
              {
                ...historical.receipt,

                requestFingerprint:
                  prepared.requestFingerprint,
              },
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(
      simulation.attemptReads[1],
    ).toStrictEqual([
      harness.receiptPath,
    ]);

    expect(
      simulation.attemptWrites[1],
    ).toHaveLength(0);

    expect(harness.handler).toHaveBeenCalledTimes(1);
  });

  it.each([
    {
      userId: "another-user",
    },
    {
      requestFingerprint: "invalid",
    },
    {
      completedAt: "invalid",
    },
    {
      result: {
        entityId: "",
        version: 1,
        changed: true,
      },
    },
  ])(
    "rejects a corrupted receipt discovered during a retry: %j",
    async (changes) => {
      const historical =
        await createHistoricalExecution();

      const harness = createHarness();

      const simulation =
        installRetrySimulation(
          harness,
          2,
          (attempt) => {
            if (attempt === 1) {
              harness.documents.set(
                harness.receiptPath,
                {
                  ...historical.receipt,

                  ...changes,
                },
              );
            }
          },
        );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        simulation.attemptReads[1],
      ).toStrictEqual([
        harness.receiptPath,
      ]);

      expect(
        simulation.attemptWrites[1],
      ).toHaveLength(0);

      expect(harness.handler).toHaveBeenCalledTimes(1);
    },
  );
});

/* =========================================================
   Competing reservation fixtures
========================================================= */

function installCompetingCategory(
  harness: CategoryRunnerHarness,
  options: {
    archived?: boolean;

    missingHolder?: boolean;

    holderName?: string;

    holderDomainId?: string;

    reservationChanges?: Record<string, unknown>;
  } = {},
) {
  const holderId = "competing-category-001";

  const holder =
    createGrowthCategoryCandidate(
      {
        userId: USER_ID,

        generatedEntityId: holderId,

        timestamp: TIMESTAMP,
      },
      {
        ...harness.request.payload,

        name:
          options.holderName ??
          harness.request.payload.name,

        domainId:
          options.holderDomainId ??
          DOMAIN_ID,
      },
    );

  const holderPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_CATEGORIES,
    holderId,
  ].join("/");

  const reservation = {
    id: harness.reservationId,

    userId: USER_ID,

    entityId: holderId,

    scope: harness.identity.scope,

    normalizedName:
      harness.identity.normalizedName,

    createdAt: TIMESTAMP,

    ...options.reservationChanges,
  };

  harness.documents.set(
    harness.reservationPath,
    reservation,
  );

  if (!options.missingHolder) {
    harness.documents.set(
      holderPath,
      {
        ...holder.document,

        ...(options.archived
          ? { archivedAt: TIMESTAMP }
          : {}),
      },
    );
  }

  return {
    holderId,
    holderPath,
    reservation,
  };
}

/* =========================================================
   Competing reservation discovery during retries
========================================================= */

describe("Category creation retry reservation discovery", () => {
  it("rejects a legitimate competing reservation discovered during a retry", async () => {
    const harness = createHarness();

    const simulation =
      installRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            installCompetingCategory(harness);
          }
        },
      );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(
      simulation.attemptWrites[0],
    ).toHaveLength(3);

    expect(
      simulation.attemptWrites[1],
    ).toHaveLength(0);

    expect(harness.handler).toHaveBeenCalledTimes(2);

    expect(
      simulation.attemptReads[1],
    ).toStrictEqual([
      harness.receiptPath,
      harness.parentPath,
      harness.reservationPath,
      [
        COLLECTIONS.USERS,
        USER_ID,
        COLLECTIONS.GROWTH_CATEGORIES,
        "competing-category-001",
      ].join("/"),
      harness.parentPath,
    ]);
  });

  it("rejects a reservation held by an archived competing category", async () => {
    const harness = createHarness();

    const simulation =
      installRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            installCompetingCategory(
              harness,
              {
                archived: true,
              },
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(
      simulation.attemptWrites[1],
    ).toHaveLength(0);
  });

  it.each([
    "SOFTWARE DEVELOPMENT",
    "software development",
    "Software Development",
  ])(
    "rejects a competing case-equivalent category: %s",
    async (holderName) => {
      const harness = createHarness();

      const simulation =
        installRetrySimulation(
          harness,
          2,
          (attempt) => {
            if (attempt === 1) {
              installCompetingCategory(
                harness,
                { holderName },
              );
            }
          },
        );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(
        simulation.attemptWrites[1],
      ).toHaveLength(0);
    },
  );

  it("rejects an orphan reservation discovered during a retry", async () => {
    const harness = createHarness();

    const simulation =
      installRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            installCompetingCategory(
              harness,
              {
                missingHolder: true,
              },
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(
      simulation.attemptWrites[1],
    ).toHaveLength(0);
  });

  it("rejects a reservation holder with an unrelated name", async () => {
    const harness = createHarness();

    const simulation =
      installRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            installCompetingCategory(
              harness,
              {
                holderName: "Unrelated category",
              },
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(
      simulation.attemptWrites[1],
    ).toHaveLength(0);
  });

  it("rejects a reservation holder belonging to another domain", async () => {
    const harness = createHarness();

    const otherDomainId = "another-domain";

    const otherDomain =
      createGrowthDomainCandidate(
        {
          userId: USER_ID,

          generatedEntityId: otherDomainId,

          timestamp: TIMESTAMP,
        },
        {
          name: "Another domain",

          order: 0,
        },
      );

    const otherDomainPath = [
      COLLECTIONS.USERS,
      USER_ID,
      COLLECTIONS.GROWTH_DOMAINS,
      otherDomainId,
    ].join("/");

    const simulation =
      installRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            harness.documents.set(
              otherDomainPath,
              otherDomain.document,
            );

            installCompetingCategory(
              harness,
              {
                holderDomainId: otherDomainId,
              },
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(
      simulation.attemptWrites[1],
    ).toHaveLength(0);
  });

  it("rejects a corrupted reservation discovered during a retry", async () => {
    const harness = createHarness();

    const simulation =
      installRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            installCompetingCategory(
              harness,
              {
                reservationChanges: {
                  userId: "another-user",
                },
              },
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(
      simulation.attemptReads[1],
    ).toStrictEqual([
      harness.receiptPath,
      harness.parentPath,
      harness.reservationPath,
    ]);

    expect(
      simulation.attemptWrites[1],
    ).toHaveLength(0);
  });

  it("prioritizes newly archived parent state over a competing reservation", async () => {
    const harness = createHarness();

    const simulation =
      installRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            installCompetingCategory(harness);

            harness.documents.set(
              harness.parentPath,
              {
                ...harness.parent.document,

                archivedAt: TIMESTAMP,

                version: 2,
              },
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    expect(
      simulation.attemptReads[1],
    ).toStrictEqual([
      harness.receiptPath,
      harness.parentPath,
    ]);

    expect(
      simulation.attemptWrites[1],
    ).toHaveLength(0);
  });
});

/* =========================================================
   Request validation before transaction execution
========================================================= */

describe("Category creation runner request validation", () => {
  const invalidRequests: Array<
    [string, unknown]
  > = [
    ["null request", null],
    ["empty request", {}],
    ["array request", []],
    ["string request", "invalid"],
    [
      "empty operation identifier",
      {
        ...createRequest(),
        operationId: "",
      },
    ],
    [
      "incorrect operation type",
      {
        ...createRequest(),
        operationType: "organization.createDomain",
      },
    ],
    [
      "missing payload",
      {
        ...createRequest(),
        payload: undefined,
      },
    ],
    [
      "null payload",
      {
        ...createRequest(),
        payload: null,
      },
    ],
    [
      "unexpected request field",
      {
        ...createRequest(),
        unexpectedField: true,
      },
    ],
  ];

  it.each(invalidRequests)(
    "rejects %s before starting a transaction",
    async (_label, request) => {
      const harness = createHarness();

      await expect(
        harness.execute(request),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(
        harness.runTransaction,
      ).not.toHaveBeenCalled();

      expect(
        harness.handler,
      ).not.toHaveBeenCalled();

      expect(
        harness.get,
      ).not.toHaveBeenCalled();

      harness.expectNoWrites();
    },
  );

  const invalidPayloads: Array<
    [string, Record<string, unknown>]
  > = [
    [
      "empty parent identifier",
      { domainId: "" },
    ],
    [
      "missing parent identifier",
      { domainId: undefined },
    ],
    [
      "null parent identifier",
      { domainId: null },
    ],
    [
      "numeric parent identifier",
      { domainId: 123 },
    ],
    [
      "empty category name",
      { name: "" },
    ],
    [
      "negative order",
      { order: -1 },
    ],
    [
      "fractional order",
      { order: 1.5 },
    ],
    [
      "invalid color",
      { color: "invalid" },
    ],
    [
      "unexpected payload field",
      { unexpectedField: true },
    ],
  ];

  it.each(invalidPayloads)(
    "rejects invalid payload: %s",
    async (_label, changes) => {
      const harness = createHarness();

      await expect(
        harness.execute({
          ...harness.request,

          payload: {
            ...harness.request.payload,

            ...changes,
          },
        }),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(
        harness.runTransaction,
      ).not.toHaveBeenCalled();

      expect(
        harness.handler,
      ).not.toHaveBeenCalled();

      expect(
        harness.get,
      ).not.toHaveBeenCalled();

      harness.expectNoWrites();
    },
  );
});

/* =========================================================
   Authoritative parent failures through the runner
========================================================= */

describe("Category creation runner parent failures", () => {
  it("rejects a missing parent without staging a receipt", async () => {
    const harness = createHarness();

    harness.documents.delete(
      harness.parentPath,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(
      harness.handler,
    ).toHaveBeenCalledTimes(1);

    expect(
      harness.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.receiptPath,
      harness.parentPath,
    ]);

    harness.expectNoWrites();
  });

  it("rejects an archived parent without staging a receipt", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.parentPath,
      {
        ...harness.parent.document,

        archivedAt: TIMESTAMP,

        version: 2,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    expect(
      harness.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.receiptPath,
      harness.parentPath,
    ]);

    harness.expectNoWrites();
  });

  const corruptions: Array<
    [string, Record<string, unknown>]
  > = [
    [
      "incorrect owner",
      { userId: "another-user" },
    ],
    [
      "incorrect identifier",
      { id: "another-domain" },
    ],
    [
      "incorrect entity kind",
      { kind: "category" },
    ],
    [
      "invalid version",
      { version: 0 },
    ],
  ];

  it.each(corruptions)(
    "rejects corrupted parent state: %s",
    async (_label, changes) => {
      const harness = createHarness();

      harness.documents.set(
        harness.parentPath,
        {
          ...harness.parent.document,

          ...changes,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        harness.get.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual([
        harness.receiptPath,
        harness.parentPath,
      ]);

      harness.expectNoWrites();
    },
  );

  it("rejects a legitimate naming conflict without creating a receipt", async () => {
    const harness = createHarness();

    installCompetingCategory(harness);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(
      harness.get,
    ).toHaveBeenCalledTimes(5);

    harness.expectNoWrites();
  });

  it("rejects an orphan reservation without creating a receipt", async () => {
    const harness = createHarness();

    installCompetingCategory(
      harness,
      {
        missingHolder: true,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(
      harness.get,
    ).toHaveBeenCalledTimes(4);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Infrastructure read failures
========================================================= */

describe("Category creation runner infrastructure failures", () => {
  it.each([
    "receipt",
    "parent",
    "reservation",
    "holder",
    "holder ancestor",
  ])(
    "propagates the original %s read failure",
    async (stage) => {
      const harness = createHarness();

      const failure =
        new Error(`${stage} read failed`);

      const competing =
        stage === "holder" ||
        stage === "holder ancestor"
          ? installCompetingCategory(harness)
          : undefined;

      const expectedReadCount = {
        receipt: 1,
        parent: 2,
        reservation: 3,
        holder: 4,
        "holder ancestor": 5,
      }[stage];

      const originalGet =
        harness.get.getMockImplementation();

      if (!originalGet) {
        throw new Error(
          "Missing read implementation.",
        );
      }

      let readCount = 0;

      harness.get.mockImplementation(
        async (ref: DocumentReference) => {
          readCount++;

          if (
            readCount === expectedReadCount
          ) {
            if (stage === "holder") {
              expect(ref.path).toBe(
                competing?.holderPath,
              );
            }

            if (
              stage === "holder ancestor"
            ) {
              expect(ref.path).toBe(
                harness.parentPath,
              );
            }

            throw failure;
          }

          return originalGet(ref);
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(
        harness.get,
      ).toHaveBeenCalledTimes(
        expectedReadCount!,
      );

      expect(
        harness.runTransaction,
      ).toHaveBeenCalledTimes(1);

      harness.expectNoWrites();
    },
  );

  it("propagates a transaction startup failure", async () => {
    const harness = createHarness();

    const failure =
      new Error("Transaction unavailable");

    harness.runTransaction.mockRejectedValueOnce(
      failure,
    );

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(
      harness.handler,
    ).not.toHaveBeenCalled();

    expect(
      harness.get,
    ).not.toHaveBeenCalled();

    harness.expectNoWrites();
  });
});

/* =========================================================
   Transaction write staging failures
========================================================= */

describe("Category creation runner write failures", () => {
  it.each([
    ["reservation", 1],
    ["category", 2],
    ["receipt", 3],
  ] as const)(
    "propagates a %s staging failure",
    async (stage, failingWrite) => {
      const harness = createHarness();

      const failure =
        new Error(`${stage} staging failed`);

      const originalCreate =
        harness.create.getMockImplementation();

      if (!originalCreate) {
        throw new Error(
          "Missing write implementation.",
        );
      }

      let writeCount = 0;

      harness.create.mockImplementation(
        (ref, document) => {
          writeCount++;

          if (
            writeCount === failingWrite
          ) {
            throw failure;
          }

          return originalCreate(
            ref,
            document,
          );
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(
        harness.create,
      ).toHaveBeenCalledTimes(
        failingWrite,
      );

      expect(
        harness.create.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual(
        [
          harness.reservationPath,
          harness.entityPath,
          harness.receiptPath,
        ].slice(0, failingWrite),
      );

      expect(
        harness.runTransaction,
      ).toHaveBeenCalledTimes(1);

      expect(
        harness.set,
      ).not.toHaveBeenCalled();

      expect(
        harness.update,
      ).not.toHaveBeenCalled();

      expect(
        harness.remove,
      ).not.toHaveBeenCalled();
    },
  );

  it("rejects transaction completion failure after all writes are staged", async () => {
    const harness = createHarness();

    const failure =
      new Error("Transaction commit failed");

    harness.runTransaction.mockImplementationOnce(
      async (callback) => {
        await callback(
          harness.transaction,
        );

        throw failure;
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(
      harness.handler,
    ).toHaveBeenCalledTimes(1);

    expect(
      harness.create,
    ).toHaveBeenCalledTimes(3);

    expect(
      harness.runTransaction,
    ).toHaveBeenCalledTimes(1);

    expect(
      harness.remove,
    ).not.toHaveBeenCalled();
  });

  it("does not return success before transaction completion", async () => {
    const harness = createHarness();

    let release!: () => void;

    const gate = new Promise<void>(
      (resolve) => {
        release = resolve;
      },
    );

    let settled = false;

    harness.runTransaction.mockImplementationOnce(
      async (callback) => {
        const result = await callback(
          harness.transaction,
        );

        await gate;

        return result;
      },
    );

    const execution =
      harness.execute().then(
        (result) => {
          settled = true;

          return result;
        },
        (error) => {
          settled = true;

          throw error;
        },
      );

    try {
      await vi.waitFor(() => {
        expect(
          harness.create,
        ).toHaveBeenCalledTimes(3);
      });

      expect(settled).toBe(false);
    } finally {
      release();

      await execution;
    }

    expect(settled).toBe(true);

    await expect(
      execution,
    ).resolves.toStrictEqual(
      expectedResult(),
    );
  });

  it("preserves the caller request following transaction completion failure", async () => {
    const harness = createHarness();

    const original =
      structuredClone(harness.request);

    const failure =
      new Error("Transaction commit failed");

    harness.runTransaction.mockImplementationOnce(
      async (callback) => {
        await callback(
          harness.transaction,
        );

        throw failure;
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(
      harness.request,
    ).toStrictEqual(original);
  });
});
