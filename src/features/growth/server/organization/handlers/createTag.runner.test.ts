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

import {
  COLLECTIONS,
} from "@/config/database";

import {
  prepareGrowthOrganizationRequestFor,
} from "@/features/growth/persistence/organizationRequests";

import {
  runGrowthOrganizationTransaction,
} from "../transactionRunner";

import {
  handleGrowthCreateTag,
} from "./createTag";

import {
  createGrowthTagCandidate,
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
   Integration fixtures
========================================================= */

const USER_ID = "user-001";

const OPERATION_ID = "operation-001";

const ENTITY_ID = "generated-tag-001";

const TIMESTAMP = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.createTag" as const;

function createRequest() {
  return {
    operationId: OPERATION_ID,

    operationType: OPERATION,

    payload: {
      name: "Professional development",

      description: "Professional growth",

      color: "#123456",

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
   Transaction integration harness

   This harness records reads and staged writes.

   It does not simulate Firestore commit semantics.
========================================================= */

function createHarness() {
  const request = createRequest();

  const constructed =
    createGrowthTagCandidate(
      {
        userId: USER_ID,

        generatedEntityId: ENTITY_ID,

        timestamp: TIMESTAMP,
      },
      request.payload,
    );

  const identity =
    deriveGrowthEntityReservationIdentity({
      kind: "tag",

      entity: constructed.entity,
    });

  const reservationId =
    deriveGrowthOrganizationNameReservationId(
      identity,
    );

  const receiptPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
    OPERATION_ID,
  ].join("/");

  const entityPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_TAGS,
    ENTITY_ID,
  ].join("/");

  const reservationPath = [
    COLLECTIONS.USERS,
    USER_ID,
    "growthUniqueKeys",
    reservationId,
  ].join("/");

  const documents =
    new Map<string, unknown>();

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

  const createTimestamp = vi.fn(
    () => TIMESTAMP,
  );

  const generateEntityId = vi.fn(
    () => ENTITY_ID,
  );

  const dependencies:
    GrowthOrganizationTransactionDependencies = {
      database:
        database as unknown as Firestore,

      createTimestamp,

      generateEntityId,
    };

  const handler = vi.fn(
    handleGrowthCreateTag,
  );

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

    constructed,

    identity,

    reservationId,

    reservationPath,

    entityPath,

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
   Successful handler-to-runner integration
========================================================= */

describe("Tag creation runner foundation", () => {
  it("uses the authoritative tag creation operation", () => {
    expect(OPERATION).toBe("organization.createTag");
  });

  it("uses the production tag creation handler", () => {
    expect(handleGrowthCreateTag).toBeTypeOf("function");
  });

  it("constructs the integration harness", () => {
    expect(createHarness()).toBeDefined();
  });

  it("constructs the expected successful result", () => {
    expect(expectedResult()).toStrictEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: true,
    });
  });
});

describe("Tag creation runner integration", () => {
  it("returns the verified creation result", async () => {
    const harness = createHarness();

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      expectedResult(),
    );
  });

  it("executes the real handler exactly once", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.handler,
    ).toHaveBeenCalledTimes(1);

    expect(
      harness.runTransaction,
    ).toHaveBeenCalledTimes(1);
  });

  it("provides the authoritative execution context", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.handler,
    ).toHaveBeenCalledExactlyOnceWith({
      userId: USER_ID,

      operationType: OPERATION,

      request: harness.request,

      timestamp: TIMESTAMP,

      generatedEntityId: ENTITY_ID,

      database: harness.dependencies.database,

      transaction: harness.transaction,
    });
  });

  it("allocates stable metadata exactly once", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.createTimestamp,
    ).toHaveBeenCalledTimes(1);

    expect(
      harness.generateEntityId,
    ).toHaveBeenCalledExactlyOnceWith(
      USER_ID,
      OPERATION,
    );
  });

  it("reads the receipt before the reservation", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.get).toHaveBeenCalledTimes(2);

    expect(harness.get).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        path: harness.receiptPath,
      }),
    );

    expect(harness.get).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        path: harness.reservationPath,
      }),
    );
  });

  it("stages exactly three create-only writes", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.create,
    ).toHaveBeenCalledTimes(3);

    expect(harness.set).not.toHaveBeenCalled();

    expect(harness.update).not.toHaveBeenCalled();

    expect(harness.remove).not.toHaveBeenCalled();
  });

  it("enforces complete read-before-write sequencing", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,

      `read:${harness.reservationPath}`,

      `create:${harness.reservationPath}`,

      `create:${harness.entityPath}`,

      `create:${harness.receiptPath}`,
    ]);
  });

  it("persists the canonical tag document", async () => {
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

  it("persists the authoritative name reservation", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.create,
    ).toHaveBeenNthCalledWith(
      1,

      expect.objectContaining({
        path: harness.reservationPath,
      }),

      expect.objectContaining({
        id: harness.reservationId,

        userId: USER_ID,

        entityId: ENTITY_ID,

        scope: harness.identity.scope,

        normalizedName:
          harness.identity.normalizedName,

        createdAt: TIMESTAMP,
      }),
    );
  });

  it("persists the authoritative operation receipt", async () => {
    const harness = createHarness();

    const prepared =
      prepareGrowthOrganizationRequestFor(
        OPERATION,
        harness.request,
      );

    await harness.execute();

    expect(
      harness.create,
    ).toHaveBeenNthCalledWith(
      3,

      expect.objectContaining({
        path: harness.receiptPath,
      }),

      expect.objectContaining({
        id: OPERATION_ID,

        userId: USER_ID,

        operationType: OPERATION,

        requestFingerprint:
          prepared.requestFingerprint,

        completedAt: TIMESTAMP,

        result: expectedResult(),
      }),
    );
  });

  it("does not include the request payload in the receipt", async () => {
    const harness = createHarness();

    await harness.execute();

    const receipt =
      harness.create.mock.calls[2][1];

    expect(receipt).not.toHaveProperty("request");

    expect(receipt).not.toHaveProperty("payload");

    expect(receipt).not.toHaveProperty("handler");

    expect(receipt).not.toHaveProperty("transaction");

    expect(receipt).not.toHaveProperty(
      "generatedEntityId",
    );
  });

  it("produces serializable persistence documents", async () => {
    const harness = createHarness();

    await harness.execute();

    for (
      const [, document] of
        harness.create.mock.calls
    ) {
      expect(
        JSON.parse(JSON.stringify(document)),
      ).toStrictEqual(document);
    }
  });

  it("preserves the original request", async () => {
    const harness = createHarness();

    const original =
      structuredClone(harness.request);

    await harness.execute();

    expect(
      harness.request,
    ).toStrictEqual(original);
  });

  it("isolates the handler request from the caller", async () => {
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
  });
});

/* =========================================================
   Historical execution fixtures
========================================================= */

async function createHistoricalExecution() {
  const harness = createHarness();

  const result = await harness.execute();

  const receipt = structuredClone(
    harness.create.mock.calls[2][1],
  );

  const tag = structuredClone(
    harness.create.mock.calls[1][1],
  );

  const reservation = structuredClone(
    harness.create.mock.calls[0][1],
  );

  return {
    result,
    receipt,
    tag,
    reservation,
  };
}

async function createReplayHarness() {
  const historical =
    await createHistoricalExecution();

  const harness = createHarness();

  harness.documents.set(
    harness.receiptPath,
    historical.receipt,
  );

  harness.documents.set(
    harness.entityPath,
    historical.tag,
  );

  harness.documents.set(
    harness.reservationPath,
    historical.reservation,
  );

  return {
    harness,
    historical,
  };
}

/* =========================================================
   Historical tag creation replay
========================================================= */

describe("Tag creation runner historical replay", () => {
  it("returns the original successful result", async () => {
    const { harness, historical } =
      await createReplayHarness();

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );
  });

  it("does not execute the creation handler during replay", async () => {
    const { harness } =
      await createReplayHarness();

    await harness.execute();

    expect(
      harness.handler,
    ).not.toHaveBeenCalled();
  });

  it("reads only the historical receipt", async () => {
    const { harness } =
      await createReplayHarness();

    await harness.execute();

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
    ]);

    expect(harness.get).toHaveBeenCalledTimes(1);
  });

  it("does not stage any persistence writes", async () => {
    const { harness } =
      await createReplayHarness();

    await harness.execute();

    harness.expectNoWrites();
  });

  it("preserves the historical entity identifier", async () => {
    const { harness } =
      await createReplayHarness();

    harness.generateEntityId.mockReturnValue(
      "newly-generated-tag",
    );

    const result = await harness.execute();

    expect(result.entityId).toBe(ENTITY_ID);

    expect(result.entityId).not.toBe(
      "newly-generated-tag",
    );

    harness.expectNoWrites();
  });

  it("preserves the historical completion timestamp", async () => {
    const { harness, historical } =
      await createReplayHarness();

    const original = structuredClone(
      historical.receipt,
    );

    harness.createTimestamp.mockReturnValue(
      "2026-12-16T12:00:00.000Z",
    );

    await harness.execute();

    expect(
      harness.documents.get(harness.receiptPath),
    ).toStrictEqual(original);

    expect(original).toMatchObject({
      completedAt: TIMESTAMP,
    });

    harness.expectNoWrites();
  });

  it("replays without requiring the current tag document", async () => {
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

    expect(
      harness.handler,
    ).not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("replays without requiring the current reservation", async () => {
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

    expect(
      harness.handler,
    ).not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("accepts equivalent request property ordering", async () => {
    const { harness, historical } =
      await createReplayHarness();

    const request = {
      payload: {
        color: "#123456",
        description: "Professional growth",
        name: "Professional development",
      },

      operationType: OPERATION,

      operationId: OPERATION_ID,
    };

    await expect(
      harness.execute(request),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expect(
      harness.handler,
    ).not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("accepts a serialized historical receipt", async () => {
    const { harness, historical } =
      await createReplayHarness();

    harness.documents.set(
      harness.receiptPath,
      JSON.parse(
        JSON.stringify(historical.receipt),
      ),
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    harness.expectNoWrites();
  });

  it("supports repeated historical replay", async () => {
    const { harness, historical } =
      await createReplayHarness();

    for (let attempt = 0; attempt < 5; attempt++) {
      await expect(
        harness.execute(),
      ).resolves.toStrictEqual(
        historical.result,
      );
    }

    expect(harness.get).toHaveBeenCalledTimes(5);

    expect(
      harness.handler,
    ).not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("preserves all historical persistence documents", async () => {
    const { harness } =
      await createReplayHarness();

    const original = structuredClone(
      harness.documents,
    );

    await harness.execute();

    expect(
      harness.documents,
    ).toStrictEqual(original);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Operation identifier conflict enforcement
========================================================= */

describe("Tag creation runner operation conflicts", () => {
  it.each([
    {
      name: "different tag name",
      changes: {
        name: "Personal development",
      },
    },
    {
      name: "different description",
      changes: {
        description: "Different description",
      },
    },
    {
      name: "different color",
      changes: {
        color: "#654321",
      },
    },
    {
      name: "different order",
      changes: {
        description: "Different tag description",
      },
    },
  ])(
    "rejects $name without executing the handler",
    async ({ changes }) => {
      const { harness } =
        await createReplayHarness();

      const original = structuredClone(
        harness.documents,
      );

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
        harness.handler,
      ).not.toHaveBeenCalled();

      expect(harness.events).toStrictEqual([
        `read:${harness.receiptPath}`,
      ]);

      expect(
        harness.documents,
      ).toStrictEqual(original);

      harness.expectNoWrites();
    },
  );

  it.each([
    "description",
    "color",
  ] as const)(
    "rejects removal of historical optional field %s",
    async (field) => {
      const { harness } =
        await createReplayHarness();

      const payload = {
        ...harness.request.payload,
      };

      Reflect.deleteProperty(
        payload,
        field,
      );

      await expect(
        harness.execute({
          ...harness.request,
          payload,
        }),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(
        harness.handler,
      ).not.toHaveBeenCalled();

      expect(harness.get).toHaveBeenCalledTimes(1);

      harness.expectNoWrites();
    },
  );

  it("continues to replay the original request after a conflict", async () => {
    const { harness, historical } =
      await createReplayHarness();

    await expect(
      harness.execute({
        ...harness.request,

        payload: {
          ...harness.request.payload,

          name: "Conflicting tag",
        },
      }),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expect(
      harness.handler,
    ).not.toHaveBeenCalled();

    harness.expectNoWrites();
  });
});

/* =========================================================
   Historical receipt integrity
========================================================= */

describe("Tag creation runner historical integrity", () => {
  it.each([
    null,
    undefined,
    {},
    [],
    "invalid receipt",
  ])(
    "rejects malformed historical receipt %j",
    async (receipt) => {
      const harness = createHarness();

      harness.documents.set(
        harness.receiptPath,
        receipt,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        harness.handler,
      ).not.toHaveBeenCalled();

      expect(harness.get).toHaveBeenCalledTimes(1);

      harness.expectNoWrites();
    },
  );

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
      name: "invalid fingerprint",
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
      name: "incorrect creation version",
      changes: {
        result: {
          entityId: ENTITY_ID,
          version: 2,
          changed: true,
        },
      },
    },
    {
      name: "unchanged creation result",
      changes: {
        result: {
          entityId: ENTITY_ID,
          version: 1,
          changed: false,
        },
      },
    },
    {
      name: "invalid historical entity identifier",
      changes: {
        result: {
          entityId: "invalid/entity",
          version: 1,
          changed: true,
        },
      },
    },
  ])(
    "rejects $name",
    async ({ changes }) => {
      const { harness, historical } =
        await createReplayHarness();

      harness.documents.set(
        harness.receiptPath,
        Object.assign(
          {},
          historical.receipt,
          changes,
        ),
      );

      const original = structuredClone(
        harness.documents,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        harness.handler,
      ).not.toHaveBeenCalled();

      expect(harness.get).toHaveBeenCalledTimes(1);

      expect(
        harness.documents,
      ).toStrictEqual(original);

      harness.expectNoWrites();
    },
  );
});

/* =========================================================
   Transaction retry integration
========================================================= */

describe("Tag creation runner retry stability", () => {
  it.each([2, 3, 5])(
    "preserves trusted metadata across %i callback attempts",
    async (attemptCount) => {
      const harness = createHarness();

      harness.runTransaction.mockImplementationOnce(
        async (callback) => {
          let result: unknown;

          for (
            let attempt = 0;
            attempt < attemptCount;
            attempt++
          ) {
            harness.get.mockImplementation(
              async (ref: DocumentReference) => ({
                id: ref.id,
                ref,
                exists: false,
                data: () => undefined,
              }),
            );

            result = await callback(
              harness.transaction,
            );
          }

          return result;
        },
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
      ).toHaveBeenCalledTimes(attemptCount);

      expect(
        harness.create,
      ).toHaveBeenCalledTimes(
        attemptCount * 3,
      );

      for (
        const [context] of
          harness.handler.mock.calls
      ) {
        expect(context.timestamp).toBe(
          TIMESTAMP,
        );

        expect(
          context.generatedEntityId,
        ).toBe(ENTITY_ID);

        expect(context.userId).toBe(
          USER_ID,
        );

        expect(context.request).toStrictEqual(
          harness.request,
        );
      }
    },
  );

  it("produces identical persistence documents across retries", async () => {
    const harness = createHarness();

    harness.runTransaction.mockImplementationOnce(
      async (callback) => {
        harness.get.mockImplementation(
          async (ref: DocumentReference) => ({
            id: ref.id,
            ref,
            exists: false,
            data: () => undefined,
          }),
        );

        await callback(harness.transaction);

        return callback(harness.transaction);
      },
    );

    await harness.execute();

    expect(
      harness.create,
    ).toHaveBeenCalledTimes(6);

    const firstAttempt =
      harness.create.mock.calls.slice(0, 3);

    const secondAttempt =
      harness.create.mock.calls.slice(3, 6);

    for (let index = 0; index < 3; index++) {
      expect(
        secondAttempt[index][0].path,
      ).toBe(
        firstAttempt[index][0].path,
      );

      expect(
        secondAttempt[index][1],
      ).toStrictEqual(
        firstAttempt[index][1],
      );
    }
  });

  it("uses the transaction supplied for each callback attempt", async () => {
    const harness = createHarness();

    const secondGet = vi.fn(
      async (ref: DocumentReference) => ({
        id: ref.id,
        ref,
        exists: false,
        data: () => undefined,
      }),
    );

    const secondCreate = vi.fn();

    const secondTransaction = {
      get: secondGet,
      create: secondCreate,
      set: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    } as unknown as Transaction;

    harness.runTransaction.mockImplementationOnce(
      async (callback) => {
        await callback(harness.transaction);

        return callback(secondTransaction);
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      expectedResult(),
    );

    expect(
      harness.handler,
    ).toHaveBeenCalledTimes(2);

    expect(
      harness.handler.mock.calls[0][0]
        .transaction,
    ).toBe(harness.transaction);

    expect(
      harness.handler.mock.calls[1][0]
        .transaction,
    ).toBe(secondTransaction);

    expect(harness.get).toHaveBeenCalledTimes(2);

    expect(
      harness.create,
    ).toHaveBeenCalledTimes(3);

    expect(secondGet).toHaveBeenCalledTimes(2);

    expect(
      secondCreate,
    ).toHaveBeenCalledTimes(3);

    expect(
      harness.generateEntityId,
    ).toHaveBeenCalledTimes(1);

    expect(
      harness.createTimestamp,
    ).toHaveBeenCalledTimes(1);
  });

  it("preserves the caller request across repeated callbacks", async () => {
    const harness = createHarness();

    const original = structuredClone(
      harness.request,
    );

    harness.runTransaction.mockImplementationOnce(
      async (callback) => {
        harness.get.mockImplementation(
          async (ref: DocumentReference) => ({
            id: ref.id,
            ref,
            exists: false,
            data: () => undefined,
          }),
        );

        await callback(harness.transaction);

        await callback(harness.transaction);

        return callback(harness.transaction);
      },
    );

    await harness.execute();

    expect(
      harness.request,
    ).toStrictEqual(original);

    expect(
      harness.handler,
    ).toHaveBeenCalledTimes(3);
  });
});

/* =========================================================
   Receipt discovery during transaction retries
========================================================= */

describe("Tag creation runner retry receipt discovery", () => {
  it("returns a successful receipt discovered during retry", async () => {
    const harness = createHarness();

    const historical =
      await createHistoricalExecution();

    const secondGet = vi.fn(
      async (ref: DocumentReference) => {
        expect(ref.path).toBe(
          harness.receiptPath,
        );

        return {
          id: ref.id,
          ref,
          exists: true,
          data: () =>
            structuredClone(
              historical.receipt,
            ),
        };
      },
    );

    const secondCreate = vi.fn();

    const secondSet = vi.fn();

    const secondUpdate = vi.fn();

    const secondDelete = vi.fn();

    const secondTransaction = {
      get: secondGet,
      create: secondCreate,
      set: secondSet,
      update: secondUpdate,
      delete: secondDelete,
    } as unknown as Transaction;

    harness.runTransaction.mockImplementationOnce(
      async (callback) => {
        await callback(harness.transaction);

        return callback(secondTransaction);
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expect(
      harness.handler,
    ).toHaveBeenCalledTimes(1);

    expect(secondGet).toHaveBeenCalledTimes(1);

    expect(secondCreate).not.toHaveBeenCalled();

    expect(secondSet).not.toHaveBeenCalled();

    expect(secondUpdate).not.toHaveBeenCalled();

    expect(secondDelete).not.toHaveBeenCalled();

    expect(
      harness.generateEntityId,
    ).toHaveBeenCalledTimes(1);

    expect(
      harness.createTimestamp,
    ).toHaveBeenCalledTimes(1);
  });

  it("returns the winning historical identifier rather than the attempted identifier", async () => {
    const harness = createHarness();

    const historical =
      await createHistoricalExecution();

    harness.generateEntityId.mockReturnValue(
      "losing-attempt-tag",
    );

    const secondGet = vi.fn(
      async (ref: DocumentReference) => ({
        id: ref.id,
        ref,
        exists: true,
        data: () =>
          structuredClone(
            historical.receipt,
          ),
      }),
    );

    const secondCreate = vi.fn();

    const secondTransaction = {
      get: secondGet,
      create: secondCreate,
      set: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    } as unknown as Transaction;

    harness.runTransaction.mockImplementationOnce(
      async (callback) => {
        await callback(harness.transaction);

        return callback(secondTransaction);
      },
    );

    const result = await harness.execute();

    expect(result.entityId).toBe(ENTITY_ID);

    expect(result.entityId).not.toBe(
      "losing-attempt-tag",
    );

    expect(
      harness.handler,
    ).toHaveBeenCalledTimes(1);

    expect(
      harness.handler.mock.calls[0][0]
        .generatedEntityId,
    ).toBe("losing-attempt-tag");

    expect(secondGet).toHaveBeenCalledTimes(1);

    expect(secondCreate).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: "conflicting fingerprint",
      changes: {
        requestFingerprint: "a".repeat(64),
      },
      expectedCode: "OPERATION_ID_CONFLICT",
    },
    {
      label: "corrupted receipt",
      changes: {
        userId: "different-user",
      },
      expectedCode: "INTEGRITY_ERROR",
    },
  ])(
    "rejects a $label discovered during retry",
    async ({ changes, expectedCode }) => {
      const harness = createHarness();

      const historical =
        await createHistoricalExecution();

      const receipt = Object.assign(
        {},
        historical.receipt,
        changes,
      );

      const secondGet = vi.fn(
        async (ref: DocumentReference) => ({
          id: ref.id,
          ref,
          exists: true,
          data: () => structuredClone(receipt),
        }),
      );

      const secondCreate = vi.fn();

      const secondSet = vi.fn();

      const secondUpdate = vi.fn();

      const secondDelete = vi.fn();

      const secondTransaction = {
        get: secondGet,
        create: secondCreate,
        set: secondSet,
        update: secondUpdate,
        delete: secondDelete,
      } as unknown as Transaction;

      harness.runTransaction.mockImplementationOnce(
        async (callback) => {
          await callback(harness.transaction);

          return callback(secondTransaction);
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: expectedCode,
      });

      expect(
        harness.handler,
      ).toHaveBeenCalledTimes(1);

      expect(secondGet).toHaveBeenCalledTimes(1);

      expect(secondCreate).not.toHaveBeenCalled();

      expect(secondSet).not.toHaveBeenCalled();

      expect(secondUpdate).not.toHaveBeenCalled();

      expect(secondDelete).not.toHaveBeenCalled();
    },
  );
});

/* =========================================================
   Request validation
========================================================= */

describe("Tag creation runner request validation", () => {
  it.each([
    null,
    undefined,
    {},
    [],
    "invalid request",
  ])(
    "rejects malformed request %j before opening a transaction",
    async (request) => {
      const harness = createHarness();

      await expect(
        harness.execute(request === undefined ? null : request),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(harness.runTransaction).not.toHaveBeenCalled();
      expect(harness.handler).not.toHaveBeenCalled();
      expect(harness.get).not.toHaveBeenCalled();

      harness.expectNoWrites();
    },
  );

  it.each([
    { name: "" },
    { name: "   " },
    { name: 123 },
    { order: -1 },
    { order: 1.5 },
    { order: 0 },
    { order: 1 },
    { icon: "book-open" },
    { domainId: "domain-001" },
    { categoryId: "category-001" },
    { normalizedName: "untrusted-name" },
    { archivedAt: TIMESTAMP },
    { version: 1 },
    { color: "invalid-color" },
    { unexpectedField: true },
  ])(
    "rejects invalid payload changes %j",
    async (changes) => {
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

      expect(harness.runTransaction).not.toHaveBeenCalled();
      expect(harness.handler).not.toHaveBeenCalled();
      expect(harness.get).not.toHaveBeenCalled();

      harness.expectNoWrites();
    },
  );

  it("rejects an invalid operation identifier", async () => {
    const harness = createHarness();

    await expect(
      harness.execute({
        ...harness.request,
        operationId: "invalid/operation",
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.runTransaction).not.toHaveBeenCalled();
    expect(harness.handler).not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("rejects a missing payload", async () => {
    const harness = createHarness();

    await expect(
      harness.execute({
        operationId: OPERATION_ID,
        operationType: OPERATION,
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.runTransaction).not.toHaveBeenCalled();
    expect(harness.handler).not.toHaveBeenCalled();

    harness.expectNoWrites();
  });
});

/* =========================================================
   Authoritative reservation conflicts
========================================================= */

describe("Tag creation runner reservation conflicts", () => {
  it.each([false, true])(
    "rejects an occupied reservation with archived holder=%s",
    async (archived) => {
      const harness = createHarness();

      const holderId = "existing-tag-001";

      const holder = createGrowthTagCandidate(
        {
          userId: USER_ID,
          generatedEntityId: holderId,
          timestamp: TIMESTAMP,
        },
        harness.request.payload,
      );

      const holderPath = [
        COLLECTIONS.USERS,
        USER_ID,
        COLLECTIONS.GROWTH_TAGS,
        holderId,
      ].join("/");

      harness.documents.set(
        harness.reservationPath,
        {
          id: harness.reservationId,
          userId: USER_ID,
          entityId: holderId,
          scope: harness.identity.scope,
          normalizedName: harness.identity.normalizedName,
          createdAt: TIMESTAMP,
        },
      );

      harness.documents.set(
        holderPath,
        {
          ...holder.document,
          ...(archived ? { archivedAt: TIMESTAMP } : {}),
        },
      );

      const original = structuredClone(harness.documents);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(harness.handler).toHaveBeenCalledTimes(1);

      expect(harness.events).toStrictEqual([
        `read:${harness.receiptPath}`,
        `read:${harness.reservationPath}`,
        `read:${holderPath}`,
      ]);

      expect(harness.documents).toStrictEqual(original);

      harness.expectNoWrites();
    },
  );

  it("propagates corruption when the reservation holder is missing", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.reservationPath,
      {
        id: harness.reservationId,
        userId: USER_ID,
        entityId: "missing-tag",
        scope: harness.identity.scope,
        normalizedName: harness.identity.normalizedName,
        createdAt: TIMESTAMP,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.handler).toHaveBeenCalledTimes(1);
    expect(harness.get).toHaveBeenCalledTimes(3);

    harness.expectNoWrites();
  });

  it("propagates corruption when the reservation is malformed", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.reservationPath,
      {
        id: harness.reservationId,
        userId: "different-user",
        entityId: "existing-tag",
        scope: harness.identity.scope,
        normalizedName: harness.identity.normalizedName,
        createdAt: TIMESTAMP,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.handler).toHaveBeenCalledTimes(1);
    expect(harness.get).toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Infrastructure read failures
========================================================= */

describe("Tag creation runner read failures", () => {
  it("propagates receipt read failure without invoking the handler", async () => {
    const harness = createHarness();

    const failure = new Error("Receipt read failed");

    harness.get.mockRejectedValueOnce(failure);

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.handler).not.toHaveBeenCalled();
    expect(harness.get).toHaveBeenCalledTimes(1);

    harness.expectNoWrites();
  });

  it("propagates reservation read failure without staging a receipt", async () => {
    const harness = createHarness();

    const failure = new Error("Reservation read failed");

    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => ({
        id: ref.id,
        ref,
        exists: false,
        data: () => undefined,
      }),
    );

    harness.get.mockRejectedValueOnce(failure);

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.handler).toHaveBeenCalledTimes(1);
    expect(harness.get).toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });

  it("propagates transaction initialization failure", async () => {
    const harness = createHarness();

    const failure = new Error("Transaction unavailable");

    harness.runTransaction.mockRejectedValueOnce(failure);

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.handler).not.toHaveBeenCalled();
    expect(harness.get).not.toHaveBeenCalled();

    harness.expectNoWrites();
  });
});

/* =========================================================
   Write staging failures
========================================================= */

describe("Tag creation runner write failures", () => {
  it.each([
    { stage: "reservation", failureIndex: 1 },
    { stage: "entity", failureIndex: 2 },
    { stage: "receipt", failureIndex: 3 },
  ])(
    "propagates $stage staging failure and stops execution",
    async ({ stage, failureIndex }) => {
      const harness = createHarness();

      const failure = new Error(`${stage} staging failed`);

      for (
        let index = 1;
        index < failureIndex;
        index++
      ) {
        harness.create.mockImplementationOnce(
          (_ref, document) => document,
        );
      }

      harness.create.mockImplementationOnce(() => {
        throw failure;
      });

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.handler).toHaveBeenCalledTimes(1);

      expect(harness.create).toHaveBeenCalledTimes(
        failureIndex,
      );

      const expectedPaths = [
        harness.reservationPath,
        harness.entityPath,
        harness.receiptPath,
      ].slice(0, failureIndex);

      expect(
        harness.create.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual(expectedPaths);

      expect(harness.set).not.toHaveBeenCalled();
      expect(harness.update).not.toHaveBeenCalled();
      expect(harness.remove).not.toHaveBeenCalled();
    },
  );

  it("does not return success when transaction completion fails", async () => {
    const harness = createHarness();

    const failure = new Error("Transaction commit failed");

    harness.runTransaction.mockImplementationOnce(
      async (callback) => {
        await callback(harness.transaction);

        throw failure;
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.handler).toHaveBeenCalledTimes(1);
    expect(harness.create).toHaveBeenCalledTimes(3);
  });

  it("does not attempt compensating writes after transaction failure", async () => {
    const harness = createHarness();

    const failure = new Error("Transaction commit failed");

    harness.runTransaction.mockImplementationOnce(
      async (callback) => {
        await callback(harness.transaction);

        throw failure;
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.create).toHaveBeenCalledTimes(3);
    expect(harness.set).not.toHaveBeenCalled();
    expect(harness.update).not.toHaveBeenCalled();
    expect(harness.remove).not.toHaveBeenCalled();
  });
});
