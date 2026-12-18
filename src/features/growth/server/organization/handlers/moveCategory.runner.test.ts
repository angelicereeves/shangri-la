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
  handleGrowthMoveCategory,
} from "./moveCategory";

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
  GrowthOrganizationExecutionContext,
} from "../transactionContracts";

/* =========================================================
   Test constants
========================================================= */

const USER_ID = "user-001";

const DOMAIN_ID = "domain-001";

const DESTINATION_DOMAIN_ID = "domain-002";

const ENTITY_ID = "category-001";

const OPERATION_ID = "operation-001";

const CREATED_AT = "2026-12-13T12:00:00.000Z";

const UPDATED_AT = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.moveCategory" as const;

type ExecutionContext =
  GrowthOrganizationExecutionContext<
    typeof OPERATION
  >;

type Payload =
  ExecutionContext["request"]["payload"];

const DEFAULT_PAYLOAD: Payload = {
  entityId: ENTITY_ID,

  expectedVersion: 1,

  domainId: DESTINATION_DOMAIN_ID,
};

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
   Authoritative category movement fixture
========================================================= */

function createHarness(
  options: {
    userId?: string;
    entityId?: string;
    domainId?: string;
    payload?: Partial<Payload>;
  } = {},
) {
  const userId =
    options.userId ?? USER_ID;

  const entityId =
    options.entityId ?? ENTITY_ID;

  const domainId =
    options.domainId ?? DOMAIN_ID;

  const parent =
    createGrowthDomainCandidate(
      {
        userId,

        generatedEntityId: domainId,

        timestamp: CREATED_AT,
      },
      {
        name: "Professional development",

        order: 0,
      },
    );

  const destinationParent =
    createGrowthDomainCandidate(
      {
        userId,
        generatedEntityId: DESTINATION_DOMAIN_ID,
        timestamp: CREATED_AT,
      },
      {
        name: "Personal development",
        order: 1,
      },
    );

  const stored =
    createGrowthCategoryCandidate(
      {
        userId,

        generatedEntityId: entityId,

        timestamp: CREATED_AT,
      },
      {
        domainId,

        name: "Software development",

        description: "Original description",

        color: "#123456",

        icon: "code",

        order: 4,
      },
    );

  const identity =
    deriveGrowthEntityReservationIdentity({
      kind: "category",

      entity: stored.entity,
    });

  const reservationId =
    deriveGrowthOrganizationNameReservationId(
      identity,
    );

  const userPath =
    `${COLLECTIONS.USERS}/${userId}`;

  const entityPath =
    `${userPath}/${COLLECTIONS.GROWTH_CATEGORIES}/${entityId}`;

  const parentPath =
    `${userPath}/${COLLECTIONS.GROWTH_DOMAINS}/${domainId}`;

  const destinationParentPath =
    `${userPath}/${COLLECTIONS.GROWTH_DOMAINS}/${DESTINATION_DOMAIN_ID}`;

  const destinationIdentity =
    deriveGrowthEntityReservationIdentity({
      kind: "category",
      entity: {
        ...stored.entity,
        domainId: DESTINATION_DOMAIN_ID,
      },
    });

  const destinationReservationId =
    deriveGrowthOrganizationNameReservationId(
      destinationIdentity,
    );

  const destinationReservationPath =
    `${userPath}/${COLLECTIONS.GROWTH_UNIQUE_KEYS}/${destinationReservationId}`;

  const reservationPath =
    `${userPath}/${COLLECTIONS.GROWTH_UNIQUE_KEYS}/${reservationId}`;

  const reservation = {
    id: reservationId,

    userId,

    entityId,

    scope: identity.scope,

    normalizedName: identity.normalizedName,

    createdAt: CREATED_AT,
  };

  const documents =
    new Map<string, Record<string, unknown>>([
      [
        entityPath,
        structuredClone(stored.document),
      ],
      [
        parentPath,
        structuredClone(parent.document),
      ],
      [
        destinationParentPath,
        structuredClone(destinationParent.document),
      ],
      [
        reservationPath,
        structuredClone(reservation),
      ],
    ]);

  const get = vi.fn(
    async (ref: DocumentReference) => {
      const document =
        documents.get(ref.path);

      return {
        id: ref.id,

        ref,

        exists: document !== undefined,

        data: () =>
          document === undefined
            ? undefined
            : structuredClone(document),
      };
    },
  );

  const create = vi.fn<
    (
      ref: DocumentReference,
      document: unknown,
    ) => undefined
  >(() => undefined);

  const set = vi.fn<
    (
      ref: DocumentReference,
      document: unknown,
    ) => undefined
  >(() => undefined);

  const update = vi.fn<
    (
      ref: DocumentReference,
      document: unknown,
    ) => undefined
  >(() => undefined);

  const remove = vi.fn<
    (ref: DocumentReference) => undefined
  >(() => undefined);

  const database = {
    collection,

    doc: reference,
  } as unknown as Firestore;

  const transaction = {
    get,

    create,

    set,

    update,

    delete: remove,
  } as unknown as Transaction;

  const context: ExecutionContext = {
    operationType: OPERATION,

    userId,

    database,

    transaction,

    timestamp: UPDATED_AT,

    request: {
      operationId: OPERATION_ID,

      operationType: OPERATION,

      payload: {
        ...DEFAULT_PAYLOAD,

        entityId,

        ...options.payload,
      },
    },
  };

  function execute() {
    return handleGrowthMoveCategory(context);
  }

  function expectNoWrites() {
    expect(create).not.toHaveBeenCalled();

    expect(set).not.toHaveBeenCalled();

    expect(update).not.toHaveBeenCalled();

    expect(remove).not.toHaveBeenCalled();
  }

  function readPaths() {
    return get.mock.calls.map(
      ([ref]) => ref.path,
    );
  }

  return {
    userId,

    entityId,

    domainId,

    parent,

    stored,

    identity,

    reservationId,

    reservation,

    entityPath,

    parentPath,
    destinationParent,
    destinationParentPath,
    destinationIdentity,
    destinationReservationId,
    destinationReservationPath,

    reservationPath,

    documents,

    database,

    transaction,

    context,

    get,

    create,

    set,

    update,

    remove,

    execute,

    expectNoWrites,

    readPaths,
  };
}

/* =========================================================
   Category movement runner harness
========================================================= */


import {
  runGrowthOrganizationTransaction,
} from "../transactionRunner";

function createRunnerHarness(
  options: Parameters<typeof createHarness>[0] = {},
) {
  const harness = createHarness(options);

  const events: string[] = [];

  let writesStarted = false;

  const originalGet =
    harness.get.getMockImplementation()!;

  harness.get.mockImplementation(
    async (ref) => {
      if (writesStarted) {
        throw new Error(
          "Read attempted after writes started.",
        );
      }

      events.push(`read:${ref.path}`);

      return originalGet(ref);
    },
  );

  harness.create.mockImplementation(
    (ref) => {
      writesStarted = true;
      events.push(`create:${ref.path}`);
      return undefined;
    },
  );

  harness.set.mockImplementation(
    (ref) => {
      writesStarted = true;
      events.push(`set:${ref.path}`);
      return undefined;
    },
  );

  harness.remove.mockImplementation(
    (ref) => {
      writesStarted = true;
      events.push(`delete:${ref.path}`);
      return undefined;
    },
  );

  const runTransaction = vi.fn(
    async (
      callback: (
        transaction: Transaction,
      ) => Promise<unknown>,
    ) => {
      writesStarted = false;

      return callback(harness.transaction);
    },
  );

  const database = {
    doc: vi.fn(reference),
    collection: vi.fn(collection),
    runTransaction,
  } as unknown as Firestore;

  const createTimestamp = vi.fn(
    () => UPDATED_AT,
  );

  const generateEntityId = vi.fn(
    () => "unexpected-generated-id",
  );

  const handler = vi.fn(
    handleGrowthMoveCategory,
  );

  const request = harness.context.request;

  function execute(
    suppliedRequest: unknown = request,
  ) {
    return runGrowthOrganizationTransaction(
      OPERATION,
      {
        userId: harness.userId,
        request: suppliedRequest,
        handler,
      },
      {
        database,
        createTimestamp,
        generateEntityId,
      },
    );
  }

  return {
    ...harness,
    request,
    database,
    events,
    handler,
    runTransaction,
    createTimestamp,
    generateEntityId,
    execute,
  };
}


describe("Category movement runner foundation", () => {
  it("executes a successful movement through the transaction runner", async () => {
    const harness = createRunnerHarness();

    await expect(harness.execute()).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });

    expect(harness.runTransaction).toHaveBeenCalledTimes(1);
    expect(harness.handler).toHaveBeenCalledTimes(1);
    expect(harness.createTimestamp).toHaveBeenCalledTimes(1);
    expect(harness.generateEntityId).not.toHaveBeenCalled();
  });

  it("stages the complete movement in authoritative transaction order", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    const receiptPath = harness.readPaths()[0];

    expect(harness.events).toStrictEqual([
      `read:${receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.parentPath}`,
      `read:${harness.destinationParentPath}`,
      `read:${harness.reservationPath}`,
      `read:${harness.destinationReservationPath}`,
      `create:${harness.destinationReservationPath}`,
      `delete:${harness.reservationPath}`,
      `set:${harness.entityPath}`,
      `create:${receiptPath}`,
    ]);
  });

  it("persists only the new parent and mutation metadata", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    expect(harness.set).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        path: harness.entityPath,
      }),
      {
        ...harness.stored.document,
        domainId: DESTINATION_DOMAIN_ID,
        version: 2,
        updatedAt: UPDATED_AT,
      },
    );
  });

  it("creates the canonical destination reservation", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    expect(harness.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        path: harness.destinationReservationPath,
      }),
      {
        id: harness.destinationReservationId,
        userId: USER_ID,
        entityId: ENTITY_ID,
        scope: harness.destinationIdentity.scope,
        normalizedName: harness.destinationIdentity.normalizedName,
        createdAt: UPDATED_AT,
      },
    );
  });

  it("releases the original reservation", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    expect(harness.remove).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        path: harness.reservationPath,
      }),
    );
  });

  it("stages exactly four writes including the receipt", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    expect(harness.create).toHaveBeenCalledTimes(2);
    expect(harness.set).toHaveBeenCalledTimes(1);
    expect(harness.remove).toHaveBeenCalledTimes(1);
    expect(harness.update).not.toHaveBeenCalled();
  });

  it("creates only a receipt for a same-parent movement", async () => {
    const harness = createRunnerHarness({
      payload: {
        domainId: DOMAIN_ID,
      },
    });

    await expect(harness.execute()).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: false,
    });

    const receiptPath = harness.readPaths()[0];

    expect(harness.events).toStrictEqual([
      `read:${receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.parentPath}`,
      `read:${harness.reservationPath}`,
      `create:${receiptPath}`,
    ]);

    expect(harness.create).toHaveBeenCalledTimes(1);
    expect(harness.set).not.toHaveBeenCalled();
    expect(harness.remove).not.toHaveBeenCalled();
    expect(harness.update).not.toHaveBeenCalled();
  });

  it("does not create a receipt when the destination is missing", async () => {
    const harness = createRunnerHarness();

    harness.documents.delete(harness.destinationParentPath);

    await expect(harness.execute()).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    harness.expectNoWrites();
  });

  it("does not create a receipt when the expected version is stale", async () => {
    const harness = createRunnerHarness({
      payload: {
        expectedVersion: 2,
      },
    });

    await expect(harness.execute()).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    harness.expectNoWrites();
  });

  it("does not create a receipt when the source reservation is missing", async () => {
    const harness = createRunnerHarness();

    harness.documents.delete(harness.reservationPath);

    await expect(harness.execute()).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();
  });
});

/* =========================================================
   Committed movement replay fixture
========================================================= */

async function createMovementReplayHarness(
  options: Parameters<typeof createHarness>[0] = {},
) {
  const harness = createRunnerHarness(options);

  const result = await harness.execute();

  const receiptCall =
    harness.create.mock.calls.at(-1)!;

  const receiptPath = receiptCall[0].path;

  const receipt = structuredClone(
    receiptCall[1],
  ) as Record<string, unknown>;

  for (const [ref, document] of harness.create.mock.calls) {
    harness.documents.set(
      ref.path,
      structuredClone(document) as Record<string, unknown>,
    );
  }

  for (const [ref, document] of harness.set.mock.calls) {
    harness.documents.set(
      ref.path,
      structuredClone(document) as Record<string, unknown>,
    );
  }

  for (const [ref] of harness.remove.mock.calls) {
    harness.documents.delete(ref.path);
  }

  harness.get.mockClear();
  harness.create.mockClear();
  harness.set.mockClear();
  harness.update.mockClear();
  harness.remove.mockClear();
  harness.handler.mockClear();
  harness.runTransaction.mockClear();
  harness.createTimestamp.mockClear();
  harness.generateEntityId.mockClear();

  harness.events.length = 0;

  return {
    ...harness,
    result,
    receiptPath,
    receipt,
  };
}

/* =========================================================
   Historical movement receipt replay
========================================================= */

describe("Category movement runner receipt replay", () => {
  it.each([
    {
      domainId: DESTINATION_DOMAIN_ID,
      version: 2,
      changed: true,
    },
    {
      domainId: DOMAIN_ID,
      version: 1,
      changed: false,
    },
  ])(
    "replays the original result for $domainId",
    async ({ domainId, version, changed }) => {
      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version,
        changed,
      });

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.readPaths())
        .toStrictEqual([harness.receiptPath]);

      expect(harness.events)
        .toStrictEqual([
          `read:${harness.receiptPath}`,
        ]);

      harness.expectNoWrites();
    },
  );

  it("simulates the committed movement and reservation transfer", async () => {
    const harness =
      await createMovementReplayHarness();

    expect(
      harness.documents.get(harness.entityPath),
    ).toStrictEqual({
      ...harness.stored.document,
      domainId: DESTINATION_DOMAIN_ID,
      version: 2,
      updatedAt: UPDATED_AT,
    });

    expect(
      harness.documents.has(harness.reservationPath),
    ).toBe(false);

    expect(
      harness.documents.get(
        harness.destinationReservationPath,
      ),
    ).toStrictEqual({
      id: harness.destinationReservationId,
      userId: USER_ID,
      entityId: ENTITY_ID,
      scope: harness.destinationIdentity.scope,
      normalizedName:
        harness.destinationIdentity.normalizedName,
      createdAt: UPDATED_AT,
    });

    expect(
      harness.documents.get(harness.receiptPath),
    ).toStrictEqual(harness.receipt);
  });

  it("preserves entity and reservation documents for a committed no-op", async () => {
    const harness =
      await createMovementReplayHarness({
        payload: { domainId: DOMAIN_ID },
      });

    expect(
      harness.documents.get(harness.entityPath),
    ).toStrictEqual(harness.stored.document);

    expect(
      harness.documents.get(harness.reservationPath),
    ).toStrictEqual(harness.reservation);

    expect(
      harness.documents.has(
        harness.destinationReservationPath,
      ),
    ).toBe(false);
  });

  it.each([3, 10, 100])(
    "replays the historical result after version advances to %i",
    async (version) => {
      const harness =
        await createMovementReplayHarness();

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.documents.get(harness.entityPath),
          version,
        },
      );

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual(harness.result);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();
    },
  );

  it.each([
    { domainId: "domain-003" },
    {
      name: "Renamed category",
      normalizedName: "renamed category",
    },
    { archivedAt: UPDATED_AT },
  ])(
    "replays after subsequent category changes: %j",
    async (changes) => {
      const harness =
        await createMovementReplayHarness();

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.documents.get(harness.entityPath),
          ...changes,
          version: 3,
        },
      );

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual(harness.result);

      expect(harness.readPaths())
        .toStrictEqual([harness.receiptPath]);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();
    },
  );

  it.each(["source", "destination"] as const)(
    "replays after the %s domain is archived",
    async (parent) => {
      const harness =
        await createMovementReplayHarness();

      const path =
        parent === "source"
          ? harness.parentPath
          : harness.destinationParentPath;

      harness.documents.set(
        path,
        {
          ...harness.documents.get(path),
          version: 2,
          archivedAt: UPDATED_AT,
          updatedAt: UPDATED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual(harness.result);

      expect(harness.readPaths())
        .toStrictEqual([harness.receiptPath]);

      harness.expectNoWrites();
    },
  );

  it.each([DOMAIN_ID, DESTINATION_DOMAIN_ID])(
    "requires only the receipt during historical replay for %s",
    async (domainId) => {
      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      for (const path of harness.documents.keys()) {
        if (path !== harness.receiptPath) {
          harness.documents.delete(path);
        }
      }

      expect(harness.documents.size).toBe(1);

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual(harness.result);

      expect(harness.readPaths())
        .toStrictEqual([harness.receiptPath]);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();
    },
  );

  it.each([DOMAIN_ID, DESTINATION_DOMAIN_ID])(
    "returns consistent results across repeated replays for %s",
    async (domainId) => {
      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      const before =
        structuredClone(harness.documents);

      for (let index = 0; index < 5; index++) {
        await expect(
          harness.execute(),
        ).resolves.toStrictEqual(harness.result);
      }

      expect(harness.get)
        .toHaveBeenCalledTimes(5);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      expect(harness.documents)
        .toStrictEqual(before);

      harness.expectNoWrites();
    },
  );

  it("accepts an independently cloned equivalent request", async () => {
    const harness =
      await createMovementReplayHarness();

    await expect(
      harness.execute(
        structuredClone(harness.request),
      ),
    ).resolves.toStrictEqual(harness.result);

    expect(harness.handler)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("accepts equivalent payloads with different property insertion order", async () => {
    const harness =
      await createMovementReplayHarness();

    await expect(
      harness.execute({
        payload: {
          domainId: DESTINATION_DOMAIN_ID,
          expectedVersion: 1,
          entityId: ENTITY_ID,
        },
        operationType: OPERATION,
        operationId: OPERATION_ID,
      }),
    ).resolves.toStrictEqual(harness.result);

    expect(harness.handler)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });
});

/* =========================================================
   Operation identifier conflict detection
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Category movement operation conflicts for %s",
  (domainId) => {
    it.each([
      { domainId: "domain-003" },
      { domainId: "domain-004" },
      { expectedVersion: 2 },
      { expectedVersion: 10 },
      { expectedVersion: 100 },
      { entityId: "category-002" },
      { entityId: "category-003" },
      {
        domainId: "domain-003",
        expectedVersion: 2,
      },
    ])(
      "rejects reuse with a different payload: %j",
      async (changes) => {
        const harness =
          await createMovementReplayHarness({
            payload: { domainId },
          });

        const before =
          structuredClone(harness.documents);

        await expect(
          harness.execute({
            ...harness.request,
            payload: {
              ...harness.request.payload,
              ...changes,
            },
          }),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(harness.handler)
          .not.toHaveBeenCalled();

        expect(harness.readPaths())
          .toStrictEqual([harness.receiptPath]);

        expect(harness.documents)
          .toStrictEqual(before);

        harness.expectNoWrites();
      },
    );

    it("allows the original request to replay after a conflict", async () => {
      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      await expect(
        harness.execute({
          ...harness.request,
          payload: {
            ...harness.request.payload,
            domainId: "domain-003",
          },
        }),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual(harness.result);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.readPaths())
        .toStrictEqual([
          harness.receiptPath,
          harness.receiptPath,
        ]);

      harness.expectNoWrites();
    });

    it("rejects switching between changed and unchanged movement payloads", async () => {
      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      const alternateDomainId =
        domainId === DOMAIN_ID
          ? DESTINATION_DOMAIN_ID
          : DOMAIN_ID;

      await expect(
        harness.execute({
          ...harness.request,
          payload: {
            ...harness.request.payload,
            domainId: alternateDomainId,
          },
        }),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(harness.handler)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();
    });
  },
);

/* =========================================================
   Malformed persisted receipt isolation
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Category movement malformed receipts for %s",
  (domainId) => {
    it.each([
      null,
      {},
      { invalid: true },
    ])(
      "rejects malformed persisted receipt %j",
      async (receipt) => {
        const harness =
          await createMovementReplayHarness({
            payload: { domainId },
          });

        harness.documents.set(
          harness.receiptPath,
          receipt as unknown as Record<string, unknown>,
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.handler)
          .not.toHaveBeenCalled();

        expect(harness.readPaths())
          .toStrictEqual([harness.receiptPath]);

        harness.expectNoWrites();
      },
    );
  },
);

/* =========================================================
   Persisted movement receipt identity and ownership
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Category movement receipt identity for %s",
  (domainId) => {
    it.each([
      { id: "another-operation" },
      { id: "" },
      { id: null },
      { id: 123 },
      { userId: "another-user" },
      { userId: "" },
      { userId: null },
      { userId: 123 },
    ])(
      "rejects inconsistent receipt identity: %j",
      async (changes) => {
        const harness =
          await createMovementReplayHarness({
            payload: { domainId },
          });

        harness.documents.set(
          harness.receiptPath,
          {
            ...harness.receipt,
            ...changes,
          },
        );

        const before =
          structuredClone(harness.documents);

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.handler)
          .not.toHaveBeenCalled();

        expect(harness.readPaths())
          .toStrictEqual([harness.receiptPath]);

        expect(harness.documents)
          .toStrictEqual(before);

        harness.expectNoWrites();
      },
    );

    it.each([
      "id",
      "userId",
      "operationType",
      "requestFingerprint",
      "result",
    ])(
      "rejects a receipt missing %s",
      async (field) => {
        const harness =
          await createMovementReplayHarness({
            payload: { domainId },
          });

        const corrupted =
          structuredClone(harness.receipt);

        delete corrupted[field];

        harness.documents.set(
          harness.receiptPath,
          corrupted,
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.handler)
          .not.toHaveBeenCalled();

        expect(harness.readPaths())
          .toStrictEqual([harness.receiptPath]);

        harness.expectNoWrites();
      },
    );
  },
);

/* =========================================================
   Historical movement result schema integrity
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Category movement receipt result schema for %s",
  (domainId) => {
    it.each([
      null,
      {},
      [],
      "invalid-result",
      123,
      { entityId: ENTITY_ID },
      { version: 1 },
      { changed: false },
      {
        entityId: "",
        version: 1,
        changed: false,
      },
      {
        entityId: ENTITY_ID,
        version: 0,
        changed: false,
      },
      {
        entityId: ENTITY_ID,
        version: -1,
        changed: false,
      },
      {
        entityId: ENTITY_ID,
        version: 1.5,
        changed: false,
      },
      {
        entityId: ENTITY_ID,
        version: "1",
        changed: false,
      },
      {
        entityId: ENTITY_ID,
        version: 1,
        changed: "false",
      },
      {
        entityId: ENTITY_ID,
        version: 1,
        changed: null,
      },
    ])(
      "rejects malformed receipt result: %j",
      async (result) => {
        const harness =
          await createMovementReplayHarness({
            payload: { domainId },
          });

        harness.documents.set(
          harness.receiptPath,
          {
            ...harness.receipt,
            result,
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.handler)
          .not.toHaveBeenCalled();

        expect(harness.readPaths())
          .toStrictEqual([harness.receiptPath]);

        harness.expectNoWrites();
      },
    );
  },
);

/* =========================================================
   Historical movement result correlation
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Category movement receipt result correlation for %s",
  (domainId) => {
    it.each([
      "category-002",
      "category-003",
      "unrelated-entity",
    ])(
      "rejects a valid result referencing %s",
      async (entityId) => {
        const harness =
          await createMovementReplayHarness({
            payload: { domainId },
          });

        harness.documents.set(
          harness.receiptPath,
          {
            ...harness.receipt,
            result: {
              ...harness.result,
              entityId,
            },
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.handler)
          .not.toHaveBeenCalled();

        expect(harness.readPaths())
          .toStrictEqual([harness.receiptPath]);

        harness.expectNoWrites();
      },
    );

    it.each([3, 5, 10, 100])(
      "rejects an inconsistent historical version of %i",
      async (version) => {
        const harness =
          await createMovementReplayHarness({
            payload: { domainId },
          });

        harness.documents.set(
          harness.receiptPath,
          {
            ...harness.receipt,
            result: {
              ...harness.result,
              version,
            },
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.handler)
          .not.toHaveBeenCalled();

        harness.expectNoWrites();
      },
    );

    it("rejects a changed indicator inconsistent with the recorded version", async () => {
      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      harness.documents.set(
        harness.receiptPath,
        {
          ...harness.receipt,
          result: {
            ...harness.result,
            changed: !harness.result.changed,
          },
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.handler)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();
    });

    it("rejects an invalid result even when the current entity is missing", async () => {
      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      harness.documents.delete(
        harness.entityPath,
      );

      harness.documents.set(
        harness.receiptPath,
        {
          ...harness.receipt,
          result: {
            ...harness.result,
            entityId: "incorrect-category",
          },
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths())
        .toStrictEqual([harness.receiptPath]);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();
    });

    it("allows replay after restoring the authoritative receipt", async () => {
      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      harness.documents.set(
        harness.receiptPath,
        {
          ...harness.receipt,
          userId: "incorrect-user",
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.documents.set(
        harness.receiptPath,
        structuredClone(harness.receipt),
      );

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual(harness.result);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.readPaths())
        .toStrictEqual([
          harness.receiptPath,
          harness.receiptPath,
        ]);

      harness.expectNoWrites();
    });
  },
);

/* =========================================================
   Canonical movement receipt construction
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Canonical category movement receipt for %s",
  (domainId) => {
    it("constructs the exact authoritative receipt document", async () => {
      const {
        prepareGrowthOrganizationRequestFor,
      } = await import(
        "@/features/growth/persistence/organizationRequests"
      );

      const {
        GROWTH_SCHEMA_VERSION,
      } = await import("@/config/growth");

      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      const prepared =
        prepareGrowthOrganizationRequestFor(
          OPERATION,
          harness.request,
        );

      expect(harness.receipt).toStrictEqual({
        id: OPERATION_ID,
        userId: USER_ID,
        schemaVersion: GROWTH_SCHEMA_VERSION,
        operationType: OPERATION,
        requestFingerprint:
          prepared.requestFingerprint,
        completedAt: UPDATED_AT,
        result: {
          entityId: ENTITY_ID,
          version: domainId === DOMAIN_ID ? 1 : 2,
          changed: domainId !== DOMAIN_ID,
        },
      });
    });

    it("persists a canonical lowercase SHA-256 fingerprint", async () => {
      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      expect(
        harness.receipt.requestFingerprint,
      ).toMatch(/^[a-f0-9]{64}$/);
    });

    it("constructs identical receipts for identical independent requests", async () => {
      const first =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      const second =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      expect(first.receipt)
        .toStrictEqual(second.receipt);
    });

    it.each([
      { schemaVersion: 0 },
      { schemaVersion: 2 },
      { schemaVersion: -1 },
      { schemaVersion: "1" },
      { schemaVersion: null },
      { unexpected: true },
      { operationType: "" },
      { operationType: "organization.unknown" },
      { operationType: null },
    ])(
      "rejects invalid receipt metadata: %j",
      async (changes) => {
        const harness =
          await createMovementReplayHarness({
            payload: { domainId },
          });

        harness.documents.set(
          harness.receiptPath,
          {
            ...harness.receipt,
            ...changes,
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.handler)
          .not.toHaveBeenCalled();

        expect(harness.readPaths())
          .toStrictEqual([harness.receiptPath]);

        harness.expectNoWrites();
      },
    );

    it.each([
      "schemaVersion",
      "completedAt",
    ])(
      "rejects missing receipt metadata field %s",
      async (field) => {
        const harness =
          await createMovementReplayHarness({
            payload: { domainId },
          });

        const corrupted =
          structuredClone(harness.receipt);

        delete corrupted[field];

        harness.documents.set(
          harness.receiptPath,
          corrupted,
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.handler)
          .not.toHaveBeenCalled();

        harness.expectNoWrites();
      },
    );
  },
);

/* =========================================================
   Movement receipt fingerprint integrity
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Category movement receipt fingerprints for %s",
  (domainId) => {
    it.each([
      "",
      "a".repeat(63),
      "a".repeat(65),
      "A".repeat(64),
      "g".repeat(64),
      " ".repeat(64),
      "a".repeat(64) + "\n",
      null,
      undefined,
      123,
    ])(
      "rejects malformed fingerprint %j",
      async (requestFingerprint) => {
        const harness =
          await createMovementReplayHarness({
            payload: { domainId },
          });

        harness.documents.set(
          harness.receiptPath,
          {
            ...harness.receipt,
            requestFingerprint,
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.handler)
          .not.toHaveBeenCalled();

        expect(harness.readPaths())
          .toStrictEqual([harness.receiptPath]);

        harness.expectNoWrites();
      },
    );

    it.each([
      "0".repeat(64),
      "a".repeat(64),
      "f".repeat(64),
    ])(
      "classifies a valid but different fingerprint as a conflict",
      async (requestFingerprint) => {
        const harness =
          await createMovementReplayHarness({
            payload: { domainId },
          });

        expect(requestFingerprint)
          .not.toBe(
            harness.receipt.requestFingerprint,
          );

        harness.documents.set(
          harness.receiptPath,
          {
            ...harness.receipt,
            requestFingerprint,
          },
        );

        const before =
          structuredClone(harness.documents);

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "OPERATION_ID_CONFLICT",
        });

        expect(harness.handler)
          .not.toHaveBeenCalled();

        expect(harness.readPaths())
          .toStrictEqual([harness.receiptPath]);

        expect(harness.documents)
          .toStrictEqual(before);

        harness.expectNoWrites();
      },
    );

    it("rejects malformed metadata before classifying a fingerprint conflict", async () => {
      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      harness.documents.set(
        harness.receiptPath,
        {
          ...harness.receipt,
          requestFingerprint: "0".repeat(64),
          userId: "incorrect-user",
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.handler)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();
    });
  },
);

describe("Category movement fingerprint differentiation", () => {
  it("generates different fingerprints for different destination parents", async () => {
    const unchanged =
      await createMovementReplayHarness({
        payload: { domainId: DOMAIN_ID },
      });

    const changed =
      await createMovementReplayHarness({
        payload: {
          domainId: DESTINATION_DOMAIN_ID,
        },
      });

    expect(
      unchanged.receipt.requestFingerprint,
    ).not.toBe(
      changed.receipt.requestFingerprint,
    );
  });
});

/* =========================================================
   Movement receipt completion timestamps
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Category movement receipt timestamps for %s",
  (domainId) => {
    it.each([
      "invalid",
      "",
      "2026-12-11T13:00:00.000+01:00",
      "2026-12-11T12:00:00Z",
      "2026-02-30T12:00:00.000Z",
      "0000-01-01T12:00:00.000Z",
      null,
      undefined,
      123,
    ])(
      "rejects invalid completion timestamp %j",
      async (completedAt) => {
        const harness =
          await createMovementReplayHarness({
            payload: { domainId },
          });

        harness.documents.set(
          harness.receiptPath,
          {
            ...harness.receipt,
            completedAt,
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.handler)
          .not.toHaveBeenCalled();

        expect(harness.readPaths())
          .toStrictEqual([harness.receiptPath]);

        harness.expectNoWrites();
      },
    );

    it("preserves the original completion timestamp during replay", async () => {
      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      const original =
        structuredClone(harness.receipt);

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual(harness.result);

      expect(
        harness.documents.get(harness.receiptPath),
      ).toStrictEqual(original);

      expect(original.completedAt)
        .toBe(UPDATED_AT);

      harness.expectNoWrites();
    });
  },
);

/* =========================================================
   Cross-operation receipt classification
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Category movement cross-operation receipts for %s",
  (domainId) => {
    it("classifies a valid receipt for another organization operation as a conflict", async () => {
      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      harness.documents.set(
        harness.receiptPath,
        {
          ...harness.receipt,
          operationType: "organization.updateCategory",
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.readPaths())
        .toStrictEqual([harness.receiptPath]);

      harness.expectNoWrites();
    });

    it("rejects an unsupported operation receipt", async () => {
      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      harness.documents.set(
        harness.receiptPath,
        {
          ...harness.receipt,
          operationType: "skill.create",
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.handler)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();
    });

    it("validates another operation's result before classifying a conflict", async () => {
      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      harness.documents.set(
        harness.receiptPath,
        {
          ...harness.receipt,
          operationType: "organization.updateCategory",
          result: {},
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.readPaths())
        .toStrictEqual([harness.receiptPath]);

      harness.expectNoWrites();
    });
  },
);

/* =========================================================
   Deterministic category movement transaction retries
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Category movement transaction retries for %s",
  (domainId) => {
    it.each([2, 3, 5])(
      "preserves trusted execution metadata across %i attempts",
      async (attempts) => {
        const harness = createRunnerHarness({
          payload: { domainId },
        });

        const originalRun =
          harness.runTransaction.getMockImplementation()!;

        harness.runTransaction.mockImplementation(
          async (callback) => {
            for (
              let index = 1;
              index < attempts;
              index++
            ) {
              await originalRun(callback);
            }

            return originalRun(callback);
          },
        );

        await expect(
          harness.execute(),
        ).resolves.toStrictEqual({
          entityId: ENTITY_ID,
          version: domainId === DOMAIN_ID ? 1 : 2,
          changed: domainId !== DOMAIN_ID,
        });

        expect(harness.handler)
          .toHaveBeenCalledTimes(attempts);

        expect(harness.runTransaction)
          .toHaveBeenCalledTimes(1);

        expect(harness.createTimestamp)
          .toHaveBeenCalledTimes(1);

        expect(harness.generateEntityId)
          .not.toHaveBeenCalled();

        for (
          const [context] of harness.handler.mock.calls
        ) {
          expect(context.timestamp)
            .toBe(UPDATED_AT);

          expect(context.userId)
            .toBe(USER_ID);
        }
      },
    );

    it.each([2, 3, 5])(
      "stages identical writes across %i attempts",
      async (attempts) => {
        const harness = createRunnerHarness({
          payload: { domainId },
        });

        const originalRun =
          harness.runTransaction.getMockImplementation()!;

        harness.runTransaction.mockImplementation(
          async (callback) => {
            for (
              let index = 1;
              index < attempts;
              index++
            ) {
              await originalRun(callback);
            }

            return originalRun(callback);
          },
        );

        await harness.execute();

        const changed =
          domainId !== DOMAIN_ID;

        const createsPerAttempt =
          changed ? 2 : 1;

        expect(harness.create)
          .toHaveBeenCalledTimes(
            attempts * createsPerAttempt,
          );

        expect(harness.set)
          .toHaveBeenCalledTimes(
            changed ? attempts : 0,
          );

        expect(harness.remove)
          .toHaveBeenCalledTimes(
            changed ? attempts : 0,
          );

        expect(harness.update)
          .not.toHaveBeenCalled();

        const creates =
          harness.create.mock.calls.map(
            ([ref, document]) => ({
              path: ref.path,
              document,
            }),
          );

        const firstAttempt =
          creates.slice(0, createsPerAttempt);

        for (
          let index = 1;
          index < attempts;
          index++
        ) {
          expect(
            creates.slice(
              index * createsPerAttempt,
              (index + 1) * createsPerAttempt,
            ),
          ).toStrictEqual(firstAttempt);
        }

        if (changed) {
          const firstSet =
            harness.set.mock.calls[0];

          for (
            const [ref, document] of
            harness.set.mock.calls
          ) {
            expect(ref.path)
              .toBe(firstSet[0].path);

            expect(document)
              .toStrictEqual(firstSet[1]);
          }

          for (
            const [ref] of harness.remove.mock.calls
          ) {
            expect(ref.path)
              .toBe(harness.reservationPath);
          }
        }
      },
    );

    it("repeats the complete authoritative read and write sequence", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      const originalRun =
        harness.runTransaction.getMockImplementation()!;

      harness.runTransaction.mockImplementation(
        async (callback) => {
          await originalRun(callback);

          return originalRun(callback);
        },
      );

      await harness.execute();

      const midpoint =
        harness.events.length / 2;

      expect(Number.isInteger(midpoint))
        .toBe(true);

      expect(
        harness.events.slice(0, midpoint),
      ).toStrictEqual(
        harness.events.slice(midpoint),
      );

      expect(harness.get)
        .toHaveBeenCalledTimes(
          domainId === DOMAIN_ID ? 8 : 12,
        );
    });

    it("does not mutate authoritative documents during discarded attempts", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      const before =
        structuredClone(harness.documents);

      const originalRun =
        harness.runTransaction.getMockImplementation()!;

      harness.runTransaction.mockImplementation(
        async (callback) => {
          await originalRun(callback);

          expect(harness.documents)
            .toStrictEqual(before);

          return originalRun(callback);
        },
      );

      await harness.execute();

      expect(harness.documents)
        .toStrictEqual(before);
    });
  },
);

/* =========================================================
   Competing transaction receipt replay
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Category movement competing transaction for %s",
  (domainId) => {
    it("replays a receipt committed before the next attempt", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      const originalRun =
        harness.runTransaction.getMockImplementation()!;

      harness.runTransaction.mockImplementation(
        async (callback) => {
          await originalRun(callback);

          for (
            const [ref, document] of
            harness.create.mock.calls
          ) {
            harness.documents.set(
              ref.path,
              structuredClone(
                document,
              ) as Record<string, unknown>,
            );
          }

          for (
            const [ref, document] of
            harness.set.mock.calls
          ) {
            harness.documents.set(
              ref.path,
              structuredClone(
                document,
              ) as Record<string, unknown>,
            );
          }

          for (
            const [ref] of harness.remove.mock.calls
          ) {
            harness.documents.delete(ref.path);
          }

          return originalRun(callback);
        },
      );

      const changed =
        domainId !== DOMAIN_ID;

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: changed ? 2 : 1,
        changed,
      });

      expect(harness.handler)
        .toHaveBeenCalledTimes(1);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      expect(harness.create)
        .toHaveBeenCalledTimes(changed ? 2 : 1);

      expect(harness.set)
        .toHaveBeenCalledTimes(changed ? 1 : 0);

      expect(harness.remove)
        .toHaveBeenCalledTimes(changed ? 1 : 0);

      expect(harness.get)
        .toHaveBeenCalledTimes(changed ? 7 : 5);

      const receiptPath =
        harness.create.mock.calls.at(-1)![0].path;

      expect(harness.events.at(-1))
        .toBe(`read:${receiptPath}`);
    });

    it("rejects a conflicting receipt committed before the next attempt", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      const originalRun =
        harness.runTransaction.getMockImplementation()!;

      harness.runTransaction.mockImplementation(
        async (callback) => {
          await originalRun(callback);

          const receiptCall =
            harness.create.mock.calls.at(-1)!;

          const receipt =
            structuredClone(
              receiptCall[1],
            ) as Record<string, unknown>;

          const conflictingFingerprint =
            receipt.requestFingerprint === "0".repeat(64)
              ? "1".repeat(64)
              : "0".repeat(64);

          harness.documents.set(
            receiptCall[0].path,
            {
              ...receipt,
              requestFingerprint:
                conflictingFingerprint,
            },
          );

          harness.create.mockClear();
          harness.set.mockClear();
          harness.remove.mockClear();
          harness.update.mockClear();

          return originalRun(callback);
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(harness.handler)
        .toHaveBeenCalledTimes(1);

      harness.expectNoWrites();
    });
  },
);

/* =========================================================
   Authoritative state revalidation during movement retries
========================================================= */

type MovementRunnerHarness =
  ReturnType<typeof createRunnerHarness>;

function configureMovementRetry(
  harness: MovementRunnerHarness,
  mutate: (harness: MovementRunnerHarness) => void,
): void {
  const originalRun =
    harness.runTransaction.getMockImplementation()!;

  harness.runTransaction.mockImplementation(
    async (callback) => {
      await originalRun(callback);

      mutate(harness);

      harness.create.mockClear();
      harness.set.mockClear();
      harness.remove.mockClear();
      harness.update.mockClear();
      harness.get.mockClear();

      harness.events.length = 0;

      return originalRun(callback);
    },
  );
}

/* =========================================================
   Target revalidation
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Category movement retry target revalidation for %s",
  (domainId) => {
    it.each([2, 3, 10, 100])(
      "rejects a category whose version advances to %i",
      async (version) => {
        const harness = createRunnerHarness({
          payload: { domainId },
        });

        configureMovementRetry(
          harness,
          (current) => {
            current.documents.set(
              current.entityPath,
              {
                ...current.stored.document,
                version,
                updatedAt: UPDATED_AT,
              },
            );
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

        expect(harness.handler)
          .toHaveBeenCalledTimes(2);

        expect(harness.createTimestamp)
          .toHaveBeenCalledTimes(1);

        expect(harness.readPaths())
          .not.toContain(harness.parentPath);

        harness.expectNoWrites();
      },
    );

    it("rejects a category deleted between attempts", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      configureMovementRetry(
        harness,
        (current) => {
          current.documents.delete(
            current.entityPath,
          );
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(harness.handler)
        .toHaveBeenCalledTimes(2);

      harness.expectNoWrites();
    });

    it("rejects a category archived between attempts", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      configureMovementRetry(
        harness,
        (current) => {
          current.documents.set(
            current.entityPath,
            {
              ...current.stored.document,
              archivedAt: UPDATED_AT,
              updatedAt: UPDATED_AT,
            },
          );
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INVALID_TRANSITION",
      });

      expect(harness.handler)
        .toHaveBeenCalledTimes(2);

      harness.expectNoWrites();
    });

    it.each([
      { id: "incorrect-category" },
      { userId: "incorrect-user" },
      { version: -1 },
      { normalizedName: "incorrect-name" },
    ])(
      "rejects category corruption introduced between attempts: %j",
      async (changes) => {
        const harness = createRunnerHarness({
          payload: { domainId },
        });

        configureMovementRetry(
          harness,
          (current) => {
            current.documents.set(
              current.entityPath,
              {
                ...current.stored.document,
                ...changes,
              },
            );
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.handler)
          .toHaveBeenCalledTimes(2);

        harness.expectNoWrites();
      },
    );
  },
);

/* =========================================================
   Source hierarchy revalidation
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Category movement retry source hierarchy for %s",
  (domainId) => {
    it("rejects an archived source domain", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      configureMovementRetry(
        harness,
        (current) => {
          current.documents.set(
            current.parentPath,
            {
              ...current.parent.document,
              version: 2,
              archivedAt: UPDATED_AT,
              updatedAt: UPDATED_AT,
            },
          );
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      expect(harness.handler)
        .toHaveBeenCalledTimes(2);

      expect(harness.readPaths())
        .not.toContain(
          harness.destinationParentPath,
        );

      harness.expectNoWrites();
    });

    it("rejects a missing persisted source domain", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      configureMovementRetry(
        harness,
        (current) => {
          current.documents.delete(
            current.parentPath,
          );
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.handler)
        .toHaveBeenCalledTimes(2);

      harness.expectNoWrites();
    });

    it.each([
      { id: "incorrect-domain" },
      { userId: "incorrect-user" },
      { version: -1 },
    ])(
      "rejects source domain corruption: %j",
      async (changes) => {
        const harness = createRunnerHarness({
          payload: { domainId },
        });

        configureMovementRetry(
          harness,
          (current) => {
            current.documents.set(
              current.parentPath,
              {
                ...current.parent.document,
                ...changes,
              },
            );
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.handler)
          .toHaveBeenCalledTimes(2);

        harness.expectNoWrites();
      },
    );

    it("allows an independently advanced source domain version", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      configureMovementRetry(
        harness,
        (current) => {
          current.documents.set(
            current.parentPath,
            {
              ...current.parent.document,
              version: 10,
              updatedAt: UPDATED_AT,
            },
          );
        },
      );

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: domainId === DOMAIN_ID ? 1 : 2,
        changed: domainId !== DOMAIN_ID,
      });

      expect(harness.handler)
        .toHaveBeenCalledTimes(2);
    });
  },
);

/* =========================================================
   Destination hierarchy revalidation
========================================================= */

describe("Category movement retry destination hierarchy", () => {
  it("rejects a destination archived between attempts", async () => {
    const harness = createRunnerHarness();

    configureMovementRetry(
      harness,
      (current) => {
        current.documents.set(
          current.destinationParentPath,
          {
            ...current.destinationParent.document,
            version: 2,
            archivedAt: UPDATED_AT,
            updatedAt: UPDATED_AT,
          },
        );
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    expect(harness.readPaths())
      .not.toContain(harness.reservationPath);

    harness.expectNoWrites();
  });

  it("rejects a destination deleted between attempts", async () => {
    const harness = createRunnerHarness();

    configureMovementRetry(
      harness,
      (current) => {
        current.documents.delete(
          current.destinationParentPath,
        );
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "REFERENCE_NOT_FOUND",
    });

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });

  it.each([
    { id: "incorrect-destination" },
    { userId: "incorrect-user" },
    { version: -1 },
    { normalizedName: "incorrect-name" },
  ])(
    "rejects destination corruption introduced between attempts: %j",
    async (changes) => {
      const harness = createRunnerHarness();

      configureMovementRetry(
        harness,
        (current) => {
          current.documents.set(
            current.destinationParentPath,
            {
              ...current.destinationParent.document,
              ...changes,
            },
          );
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.handler)
        .toHaveBeenCalledTimes(2);

      harness.expectNoWrites();
    },
  );

  it.each([2, 10, 100])(
    "allows an independently advanced destination version of %i",
    async (version) => {
      const harness = createRunnerHarness();

      configureMovementRetry(
        harness,
        (current) => {
          current.documents.set(
            current.destinationParentPath,
            {
              ...current.destinationParent.document,
              version,
              updatedAt: UPDATED_AT,
            },
          );
        },
      );

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

      expect(harness.handler)
        .toHaveBeenCalledTimes(2);

      expect(harness.set)
        .toHaveBeenCalledTimes(1);

      expect(harness.create)
        .toHaveBeenCalledTimes(2);

      expect(harness.remove)
        .toHaveBeenCalledTimes(1);
    },
  );

  it("does not consult an unrelated destination during a same-parent retry", async () => {
    const harness = createRunnerHarness({
      payload: { domainId: DOMAIN_ID },
    });

    configureMovementRetry(
      harness,
      (current) => {
        current.documents.delete(
          current.destinationParentPath,
        );
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: false,
    });

    expect(harness.readPaths())
      .not.toContain(
        harness.destinationParentPath,
      );

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .not.toHaveBeenCalled();

    expect(harness.remove)
      .not.toHaveBeenCalled();
  });
});

/* =========================================================
   Source reservation revalidation
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Category movement retry source reservation for %s",
  (domainId) => {
    it("rejects a source reservation deleted between attempts", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      configureMovementRetry(
        harness,
        (current) => {
          current.documents.delete(
            current.reservationPath,
          );
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.handler)
        .toHaveBeenCalledTimes(2);

      harness.expectNoWrites();
    });

    it.each([
      { entityId: "another-category" },
      { userId: "another-user" },
      { id: "incorrect-reservation" },
      { normalizedName: "incorrect-name" },
      { createdAt: "invalid-timestamp" },
    ])(
      "rejects source reservation corruption: %j",
      async (changes) => {
        const harness = createRunnerHarness({
          payload: { domainId },
        });

        configureMovementRetry(
          harness,
          (current) => {
            current.documents.set(
              current.reservationPath,
              {
                ...current.reservation,
                ...changes,
              },
            );
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.handler)
          .toHaveBeenCalledTimes(2);

        harness.expectNoWrites();
      },
    );
  },
);

/* =========================================================
   Destination reservation contention fixtures
========================================================= */

function installMovementRetryDestinationHolder(
  harness: MovementRunnerHarness,
  options: {
    archived?: boolean;
  } = {},
) {
  const holderId = "category-competing";

  const holder = createGrowthCategoryCandidate(
    {
      userId: harness.userId,
      generatedEntityId: holderId,
      timestamp: CREATED_AT,
    },
    {
      domainId: DESTINATION_DOMAIN_ID,
      name: harness.stored.entity.name,
      order: 0,
    },
  );

  const holderPath =
    `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_CATEGORIES}/${holderId}`;

  const holderDocument = {
    ...holder.document,
    ...(options.archived
      ? { archivedAt: CREATED_AT }
      : {}),
  };

  const reservation = {
    id: harness.destinationReservationId,
    userId: harness.userId,
    entityId: holderId,
    scope: harness.destinationIdentity.scope,
    normalizedName:
      harness.destinationIdentity.normalizedName,
    createdAt: CREATED_AT,
  };

  harness.documents.set(
    holderPath,
    structuredClone(holderDocument),
  );

  harness.documents.set(
    harness.destinationReservationPath,
    structuredClone(reservation),
  );

  return {
    holderId,
    holderPath,
    holderDocument,
    reservation,
  };
}

/* =========================================================
   Destination reservation contention
========================================================= */

describe("Category movement retry destination contention", () => {
  it.each([false, true])(
    "rejects a competing destination holder with archived=%s",
    async (archived) => {
      const harness = createRunnerHarness();

      let holderPath = "";

      configureMovementRetry(
        harness,
        (current) => {
          const competing =
            installMovementRetryDestinationHolder(
              current,
              { archived },
            );

          holderPath = competing.holderPath;
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        message:
          "This name is already in use within the selected organization scope.",
      });

      expect(harness.handler)
        .toHaveBeenCalledTimes(2);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      expect(harness.readPaths())
        .toContain(harness.destinationReservationPath);

      expect(harness.readPaths())
        .toContain(holderPath);

      harness.expectNoWrites();
    },
  );

  it("rejects a competing reservation with a missing holder", async () => {
    const harness = createRunnerHarness();

    configureMovementRetry(
      harness,
      (current) => {
        const competing =
          installMovementRetryDestinationHolder(current);

        current.documents.delete(
          competing.holderPath,
        );
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
      message:
        "Stored name reservation references a missing holder.",
    });

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });

  it("rejects a destination reservation incorrectly held by the moving category", async () => {
    const harness = createRunnerHarness();

    configureMovementRetry(
      harness,
      (current) => {
        current.documents.set(
          current.destinationReservationPath,
          {
            id: current.destinationReservationId,
            userId: current.userId,
            entityId: current.entityId,
            scope: current.destinationIdentity.scope,
            normalizedName:
              current.destinationIdentity.normalizedName,
            createdAt: CREATED_AT,
          },
        );
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });

  it.each([
    { id: "incorrect-reservation" },
    { userId: "incorrect-user" },
    { entityId: "" },
    { entityId: "invalid/holder" },
    { normalizedName: "incorrect-name" },
    { normalizedName: "" },
    { scope: null },
    { scope: {} },
    { scope: "incorrect-scope" },
    { createdAt: "invalid" },
    { createdAt: null },
    { unexpectedField: true },
  ])(
    "rejects destination reservation corruption introduced between attempts: %j",
    async (changes) => {
      const harness = createRunnerHarness();

      configureMovementRetry(
        harness,
        (current) => {
          const competing =
            installMovementRetryDestinationHolder(
              current,
            );

          current.documents.set(
            current.destinationReservationPath,
            {
              ...competing.reservation,
              ...changes,
            },
          );
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.handler)
        .toHaveBeenCalledTimes(2);

      harness.expectNoWrites();
    },
  );

  describe.each([false, true])(
    "competing holder integrity with archived=%s",
    (archived) => {
      it.each([
        { id: "incorrect-holder" },
        { userId: "incorrect-user" },
        { kind: "domain" },
        { kind: "subcategory" },
        { domainId: DOMAIN_ID },
        {
          name: "Different category",
          normalizedName: "different category",
        },
        { normalizedName: "incorrect-name" },
        { schemaVersion: 999 },
        { version: 0 },
        { order: -1 },
        { createdAt: "invalid" },
        { updatedAt: "invalid" },
        { unexpectedField: true },
      ])(
        "rejects corrupted competing holder %j",
        async (changes) => {
          const harness = createRunnerHarness();

          configureMovementRetry(
            harness,
            (current) => {
              const competing =
                installMovementRetryDestinationHolder(
                  current,
                  { archived },
                );

              current.documents.set(
                competing.holderPath,
                {
                  ...competing.holderDocument,
                  ...changes,
                },
              );
            },
          );

          await expect(
            harness.execute(),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(harness.handler)
            .toHaveBeenCalledTimes(2);

          harness.expectNoWrites();
        },
      );
    },
  );

  it("rejects a competing reservation with the original scope", async () => {
    const harness = createRunnerHarness();

    configureMovementRetry(
      harness,
      (current) => {
        const competing =
          installMovementRetryDestinationHolder(current);

        current.documents.set(
          current.destinationReservationPath,
          {
            ...competing.reservation,
            scope: current.identity.scope,
          },
        );
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });

  it.each([false, true])(
    "preserves authoritative documents after contention with archived=%s",
    async (archived) => {
      const harness = createRunnerHarness();

      let expectedDocuments:
        Map<string, Record<string, unknown>> | undefined;

      configureMovementRetry(
        harness,
        (current) => {
          installMovementRetryDestinationHolder(
            current,
            { archived },
          );

          expectedDocuments =
            structuredClone(current.documents);
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(expectedDocuments).toBeDefined();

      expect(harness.documents)
        .toStrictEqual(expectedDocuments);

      harness.expectNoWrites();
    },
  );

  it("prioritizes source reservation integrity over destination contention", async () => {
    const harness = createRunnerHarness();

    configureMovementRetry(
      harness,
      (current) => {
        installMovementRetryDestinationHolder(current);

        current.documents.delete(
          current.reservationPath,
        );
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
      message:
        "The entity's expected name reservation is missing.",
    });

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    expect(harness.readPaths())
      .not.toContain(harness.destinationReservationPath);

    harness.expectNoWrites();
  });

  it("successfully retries when the destination remains available", async () => {
    const harness = createRunnerHarness();

    configureMovementRetry(
      harness,
      () => undefined,
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.create)
      .toHaveBeenCalledTimes(2);

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.update)
      .not.toHaveBeenCalled();

    expect(harness.set)
      .toHaveBeenCalledWith(
        expect.objectContaining({
          path: harness.entityPath,
        }),
        {
          ...harness.stored.document,
          domainId: DESTINATION_DOMAIN_ID,
          version: 2,
          updatedAt: UPDATED_AT,
        },
      );
  });
});

/* =========================================================
   Same-parent retry contention isolation
========================================================= */

describe("Category movement same-parent retry contention isolation", () => {
  it.each([false, true])(
    "ignores an unrelated competing holder with archived=%s",
    async (archived) => {
      const harness = createRunnerHarness({
        payload: {
          domainId: DOMAIN_ID,
        },
      });

      let holderPath = "";

      configureMovementRetry(
        harness,
        (current) => {
          const competing =
            installMovementRetryDestinationHolder(
              current,
              { archived },
            );

          holderPath = competing.holderPath;
        },
      );

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 1,
        changed: false,
      });

      expect(harness.handler)
        .toHaveBeenCalledTimes(2);

      expect(harness.readPaths())
        .not.toContain(harness.destinationReservationPath);

      expect(harness.readPaths())
        .not.toContain(holderPath);

      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(harness.set)
        .not.toHaveBeenCalled();

      expect(harness.remove)
        .not.toHaveBeenCalled();

      expect(harness.update)
        .not.toHaveBeenCalled();
    },
  );

  it("ignores an unrelated corrupted destination reservation", async () => {
    const harness = createRunnerHarness({
      payload: {
        domainId: DOMAIN_ID,
      },
    });

    configureMovementRetry(
      harness,
      (current) => {
        current.documents.set(
          current.destinationReservationPath,
          { invalid: true },
        );
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: false,
    });

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    expect(harness.readPaths())
      .not.toContain(harness.destinationReservationPath);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .not.toHaveBeenCalled();

    expect(harness.remove)
      .not.toHaveBeenCalled();

    expect(harness.update)
      .not.toHaveBeenCalled();
  });
});

/* =========================================================
   Category movement infrastructure failure isolation
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Category movement infrastructure failures for %s",
  (domainId) => {
    it("propagates timestamp allocation failure before starting a transaction", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      const failure =
        new Error("Timestamp allocation failed");

      harness.createTimestamp.mockImplementationOnce(
        () => {
          throw failure;
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.runTransaction)
        .not.toHaveBeenCalled();

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.get)
        .not.toHaveBeenCalled();

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();
    });

    it("propagates transaction initialization failure", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      const failure =
        new Error("Transaction initialization failed");

      harness.runTransaction
        .mockRejectedValueOnce(failure);

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.get)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();
    });

    it("propagates receipt lookup failure without invoking the handler", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      const failure =
        new Error("Receipt lookup failed");

      harness.get.mockRejectedValueOnce(failure);

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.get)
        .toHaveBeenCalledTimes(1);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();
    });

    it("rejects an existing receipt snapshot without document data", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      const originalGet =
        harness.get.getMockImplementation()!;

      harness.get.mockImplementationOnce(
        async (ref) => {
          const snapshot =
            await originalGet(ref);

          return {
            ...snapshot,
            exists: true,
            data: () => undefined,
          };
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
        message:
          "The existing organization receipt has no document data.",
      });

      expect(harness.get)
        .toHaveBeenCalledTimes(1);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();
    });

    it("propagates an unexpected handler failure without creating a receipt", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      const failure =
        new Error("Unexpected handler failure");

      harness.handler
        .mockRejectedValueOnce(failure);

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.handler)
        .toHaveBeenCalledTimes(1);

      expect(harness.get)
        .toHaveBeenCalledTimes(1);

      harness.expectNoWrites();
    });

    it("propagates transaction rejection after successful callback execution", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      const failure =
        new Error("Transaction commit failed");

      const before =
        structuredClone(harness.documents);

      const originalRun =
        harness.runTransaction.getMockImplementation()!;

      harness.runTransaction.mockImplementationOnce(
        async (callback) => {
          await originalRun(callback);

          throw failure;
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.handler)
        .toHaveBeenCalledTimes(1);

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.create)
        .toHaveBeenCalledTimes(
          domainId === DOMAIN_ID ? 1 : 2,
        );

      expect(harness.documents)
        .toStrictEqual(before);
    });
  },
);

/* =========================================================
   Authoritative movement read failures
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Category movement authoritative read failures for %s",
  (domainId) => {
    const readTargets = [
      "entityPath",
      "parentPath",
      "reservationPath",
    ] as const;

    it.each(readTargets)(
      "propagates failure reading %s",
      async (target) => {
        const harness = createRunnerHarness({
          payload: { domainId },
        });

        const failure =
          new Error(`Read failed: ${target}`);

        const originalGet =
          harness.get.getMockImplementation()!;

        const before =
          structuredClone(harness.documents);

        harness.get.mockImplementation(
          async (ref) => {
            if (ref.path === harness[target]) {
              throw failure;
            }

            return originalGet(ref);
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toBe(failure);

        expect(harness.handler)
          .toHaveBeenCalledTimes(1);

        expect(harness.readPaths().at(-1))
          .toBe(harness[target]);

        expect(harness.documents)
          .toStrictEqual(before);

        harness.expectNoWrites();
      },
    );
  },
);

describe("Category movement destination read failures", () => {
  it.each([
    "destinationParentPath",
    "destinationReservationPath",
  ] as const)(
    "propagates failure reading %s",
    async (target) => {
      const harness = createRunnerHarness();

      const failure =
        new Error(`Destination read failed: ${target}`);

      const originalGet =
        harness.get.getMockImplementation()!;

      harness.get.mockImplementation(
        async (ref) => {
          if (ref.path === harness[target]) {
            throw failure;
          }

          return originalGet(ref);
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.readPaths().at(-1))
        .toBe(harness[target]);

      expect(harness.handler)
        .toHaveBeenCalledTimes(1);

      harness.expectNoWrites();
    },
  );

  it.each([false, true])(
    "propagates a competing holder read failure with archived=%s",
    async (archived) => {
      const harness = createRunnerHarness();

      const competing =
        installMovementRetryDestinationHolder(
          harness,
          { archived },
        );

      const failure =
        new Error("Competing holder read failed");

      const originalGet =
        harness.get.getMockImplementation()!;

      harness.get.mockImplementation(
        async (ref) => {
          if (ref.path === competing.holderPath) {
            throw failure;
          }

          return originalGet(ref);
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.readPaths().at(-1))
        .toBe(competing.holderPath);

      harness.expectNoWrites();
    },
  );
});

/* =========================================================
   Movement write failure isolation
========================================================= */

describe("Category movement staged write failures", () => {
  it("stops when destination reservation creation fails", async () => {
    const harness = createRunnerHarness();

    const failure =
      new Error("Destination reservation creation failed");

    harness.create.mockImplementationOnce(
      () => {
        throw failure;
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.create.mock.calls[0][0].path)
      .toBe(harness.destinationReservationPath);

    expect(harness.remove)
      .not.toHaveBeenCalled();

    expect(harness.set)
      .not.toHaveBeenCalled();

    expect(harness.update)
      .not.toHaveBeenCalled();
  });

  it("stops when source reservation deletion fails", async () => {
    const harness = createRunnerHarness();

    const failure =
      new Error("Source reservation deletion failed");

    harness.remove.mockImplementationOnce(
      () => {
        throw failure;
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.create.mock.calls[0][0].path)
      .toBe(harness.destinationReservationPath);

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);

    expect(harness.remove.mock.calls[0][0].path)
      .toBe(harness.reservationPath);

    expect(harness.set)
      .not.toHaveBeenCalled();

    expect(harness.update)
      .not.toHaveBeenCalled();
  });

  it("does not stage a receipt when category persistence fails", async () => {
    const harness = createRunnerHarness();

    const failure =
      new Error("Category persistence failed");

    harness.set.mockImplementationOnce(
      () => {
        throw failure;
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.create.mock.calls[0][0].path)
      .toBe(harness.destinationReservationPath);

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.set.mock.calls[0][0].path)
      .toBe(harness.entityPath);

    expect(harness.update)
      .not.toHaveBeenCalled();
  });

  it.each([
    DOMAIN_ID,
    DESTINATION_DOMAIN_ID,
  ])(
    "propagates receipt creation failure for destination %s",
    async (domainId) => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      const failure =
        new Error("Receipt creation failed");

      const originalCreate =
        harness.create.getMockImplementation()!;

      const before =
        structuredClone(harness.documents);

      harness.create.mockImplementation(
        (ref, document) => {
          const receiptPath =
            harness.readPaths()[0];

          if (ref.path === receiptPath) {
            throw failure;
          }

          return originalCreate(ref, document);
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      const changed =
        domainId !== DOMAIN_ID;

      expect(harness.create)
        .toHaveBeenCalledTimes(changed ? 2 : 1);

      expect(harness.create.mock.calls.at(-1)![0].path)
        .toBe(harness.readPaths()[0]);

      expect(harness.set)
        .toHaveBeenCalledTimes(changed ? 1 : 0);

      expect(harness.remove)
        .toHaveBeenCalledTimes(changed ? 1 : 0);

      expect(harness.update)
        .not.toHaveBeenCalled();

      expect(harness.documents)
        .toStrictEqual(before);
    },
  );
});

/* =========================================================
   Infrastructure failures during transaction retries
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Category movement retry infrastructure failures for %s",
  (domainId) => {
    it("propagates receipt lookup failure during a subsequent attempt", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      const failure =
        new Error("Retry receipt lookup failed");

      configureMovementRetry(
        harness,
        (current) => {
          current.get.mockRejectedValueOnce(
            failure,
          );
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.handler)
        .toHaveBeenCalledTimes(1);

      expect(harness.get)
        .toHaveBeenCalledTimes(1);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      harness.expectNoWrites();
    });

    it("propagates category lookup failure during a subsequent attempt", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      const failure =
        new Error("Retry category lookup failed");

      configureMovementRetry(
        harness,
        (current) => {
          const originalGet =
            current.get.getMockImplementation()!;

          current.get.mockImplementation(
            async (ref) => {
              if (ref.path === current.entityPath) {
                throw failure;
              }

              return originalGet(ref);
            },
          );
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.handler)
        .toHaveBeenCalledTimes(2);

      expect(harness.get)
        .toHaveBeenCalledTimes(2);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      harness.expectNoWrites();
    });

    it("propagates receipt creation failure during a subsequent attempt", async () => {
      const harness = createRunnerHarness({
        payload: { domainId },
      });

      const failure =
        new Error("Retry receipt creation failed");

      configureMovementRetry(
        harness,
        (current) => {
          const originalCreate =
            current.create.getMockImplementation()!;

          current.create.mockImplementation(
            (ref, document) => {
              if (
                ref.path === current.readPaths()[0]
              ) {
                throw failure;
              }

              return originalCreate(ref, document);
            },
          );
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.handler)
        .toHaveBeenCalledTimes(2);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.create)
        .toHaveBeenCalledTimes(
          domainId === DOMAIN_ID ? 1 : 2,
        );

      expect(harness.create.mock.calls.at(-1)![0].path)
        .toBe(harness.readPaths()[0]);

      expect(harness.update)
        .not.toHaveBeenCalled();
    });
  },
);

/* =========================================================
   Infrastructure failures during historical replay
========================================================= */

describe.each([
  DOMAIN_ID,
  DESTINATION_DOMAIN_ID,
])(
  "Category movement replay infrastructure failures for %s",
  (domainId) => {
    it("propagates historical receipt lookup failure", async () => {
      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      const failure =
        new Error("Historical receipt lookup failed");

      const before =
        structuredClone(harness.documents);

      harness.get.mockRejectedValueOnce(failure);

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.readPaths())
        .toStrictEqual([harness.receiptPath]);

      expect(harness.documents)
        .toStrictEqual(before);

      harness.expectNoWrites();
    });

    it("allows historical replay after a transient receipt lookup failure", async () => {
      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      const failure =
        new Error("Transient receipt lookup failed");

      harness.get.mockRejectedValueOnce(failure);

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual(harness.result);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.readPaths())
        .toStrictEqual([
          harness.receiptPath,
          harness.receiptPath,
        ]);

      expect(
        harness.documents.get(harness.receiptPath),
      ).toStrictEqual(harness.receipt);

      harness.expectNoWrites();
    });

    it("propagates transaction rejection after successful receipt resolution", async () => {
      const harness =
        await createMovementReplayHarness({
          payload: { domainId },
        });

      const failure =
        new Error("Replay transaction failed");

      const originalRun =
        harness.runTransaction.getMockImplementation()!;

      const before =
        structuredClone(harness.documents);

      harness.runTransaction.mockImplementationOnce(
        async (callback) => {
          await originalRun(callback);

          throw failure;
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.readPaths())
        .toStrictEqual([harness.receiptPath]);

      expect(harness.documents)
        .toStrictEqual(before);

      harness.expectNoWrites();
    });
  },
);
