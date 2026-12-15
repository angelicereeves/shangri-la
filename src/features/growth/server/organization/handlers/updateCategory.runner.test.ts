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
  handleGrowthUpdateCategory,
} from "./updateCategory";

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

const ENTITY_ID = "category-001";

const OPERATION_ID = "operation-001";

const CREATED_AT = "2026-12-13T12:00:00.000Z";

const UPDATED_AT = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.updateCategory" as const;

type ExecutionContext =
  GrowthOrganizationExecutionContext<
    typeof OPERATION
  >;

type Payload =
  ExecutionContext["request"]["payload"];

const DEFAULT_PAYLOAD: Payload = {
  entityId: ENTITY_ID,

  expectedVersion: 1,

  changes: {
    description: "Updated description",
  },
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
   Authoritative category update fixture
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

  const create = vi.fn(
    (
      _ref: DocumentReference,
      _document: unknown,
    ) => undefined,
  );

  const set = vi.fn(
    (
      _ref: DocumentReference,
      _document: unknown,
    ) => undefined,
  );

  const update = vi.fn(
    (
      _ref: DocumentReference,
      _document: unknown,
    ) => undefined,
  );

  const remove = vi.fn(
    (_ref: DocumentReference) => undefined,
  );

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
    return handleGrowthUpdateCategory(context);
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
   Canonical category updates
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
    handleGrowthUpdateCategory,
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

/* =========================================================
   Successful category update runner integration
========================================================= */

describe("Category update runner integration", () => {
  it("returns the exact successful update result", async () => {
    const harness = createRunnerHarness();

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });
  });

  it("executes the real handler exactly once", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);
  });

  it("supplies the authoritative execution context", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    expect(
      harness.handler,
    ).toHaveBeenCalledExactlyOnceWith({
      userId: USER_ID,
      operationType: OPERATION,
      request: harness.request,
      timestamp: UPDATED_AT,
      database: harness.database,
      transaction: harness.transaction,
    });
  });

  it("allocates the trusted timestamp exactly once", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);
  });

  it("does not allocate a replacement entity identifier", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();
  });

  it("performs exactly four authoritative reads", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    expect(harness.get)
      .toHaveBeenCalledTimes(4);
  });

  it("reads the receipt before the category hierarchy", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    const paths = harness.readPaths();

    expect(paths[0])
      .not.toBe(harness.entityPath);

    expect(paths.slice(1))
      .toStrictEqual([
        harness.entityPath,
        harness.parentPath,
        harness.reservationPath,
      ]);

    expect(
      harness.create.mock.calls[0][0].path,
    ).toBe(paths[0]);
  });

  it("persists the canonical updated category", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    expect(
      harness.set,
    ).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        path: harness.entityPath,
      }),
      {
        ...harness.stored.document,
        description: "Updated description",
        version: 2,
        updatedAt: UPDATED_AT,
      },
    );
  });

  it("stages exactly one receipt creation", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(
      harness.create.mock.calls[0][0].path,
    ).toBe(harness.readPaths()[0]);
  });

  it("does not modify the parent or existing reservation", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.remove)
      .not.toHaveBeenCalled();

    expect(harness.update)
      .not.toHaveBeenCalled();
  });

  it("completes all reads before staging writes", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    const receiptPath =
      harness.readPaths()[0];

    expect(harness.events)
      .toStrictEqual([
        `read:${receiptPath}`,
        `read:${harness.entityPath}`,
        `read:${harness.parentPath}`,
        `read:${harness.reservationPath}`,
        `set:${harness.entityPath}`,
        `create:${receiptPath}`,
      ]);
  });

  it("preserves the original request", async () => {
    const harness = createRunnerHarness();

    const original =
      structuredClone(harness.request);

    await harness.execute();

    expect(harness.request)
      .toStrictEqual(original);
  });

  it("preserves the original authoritative documents during staging", async () => {
    const harness = createRunnerHarness();

    const original =
      structuredClone(harness.documents);

    await harness.execute();

    expect(harness.documents)
      .toStrictEqual(original);
  });

  it("produces deterministic results across independent executions", async () => {
    const first = createRunnerHarness();

    const second = createRunnerHarness();

    const firstResult = await first.execute();

    const secondResult = await second.execute();

    expect(firstResult)
      .toStrictEqual(secondResult);

    expect(first.events)
      .toStrictEqual(second.events);

    expect(first.set.mock.calls[0][1])
      .toStrictEqual(second.set.mock.calls[0][1]);

    expect(first.create.mock.calls[0][1])
      .toStrictEqual(second.create.mock.calls[0][1]);
  });
});

/* =========================================================
   No-op category update runner integration
========================================================= */

describe("Category update runner no-op integration", () => {
  it.each([
    { name: "Software development" },
    { description: "Original description" },
    { color: "#123456" },
    { icon: "code" },
    {
      name: "Software development",
      description: "Original description",
      color: "#123456",
      icon: "code",
    },
  ])(
    "persists only an operation receipt for %j",
    async (changes) => {
      const harness = createRunnerHarness({
        payload: {
          changes,
        },
      });

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 1,
        changed: false,
      });

      expect(harness.handler)
        .toHaveBeenCalledTimes(1);

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.get)
        .toHaveBeenCalledTimes(4);

      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(harness.set)
        .not.toHaveBeenCalled();

      expect(harness.remove)
        .not.toHaveBeenCalled();

      expect(harness.update)
        .not.toHaveBeenCalled();

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      const receiptPath =
        harness.readPaths()[0];

      expect(harness.events)
        .toStrictEqual([
          `read:${receiptPath}`,
          `read:${harness.entityPath}`,
          `read:${harness.parentPath}`,
          `read:${harness.reservationPath}`,
          `create:${receiptPath}`,
        ]);
    },
  );

  it("does not create a no-op receipt when the parent is missing", async () => {
    const harness = createRunnerHarness({
      payload: {
        changes: {
          name: "Software development",
        },
      },
    });

    harness.documents.delete(
      harness.parentPath,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();
  });

  it("does not create a no-op receipt when reservation ownership cannot be verified", async () => {
    const harness = createRunnerHarness({
      payload: {
        changes: {
          name: "Software development",
        },
      },
    });

    harness.documents.delete(
      harness.reservationPath,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();
  });
});

/* =========================================================
   Category rename runner fixture
========================================================= */

function createRenameRunnerHarness() {
  const name = "Web development";

  const harness = createRunnerHarness({
    payload: {
      changes: { name },
    },
  });

  const candidate =
    createGrowthCategoryCandidate(
      {
        userId: harness.userId,
        generatedEntityId: harness.entityId,
        timestamp: CREATED_AT,
      },
      {
        domainId: harness.domainId,
        name,
        order: 4,
      },
    );

  const destinationIdentity =
    deriveGrowthEntityReservationIdentity({
      kind: "category",
      entity: candidate.entity,
    });

  const destinationId =
    deriveGrowthOrganizationNameReservationId(
      destinationIdentity,
    );

  const destinationPath =
    `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_UNIQUE_KEYS}/${destinationId}`;

  return {
    ...harness,
    name,
    destinationIdentity,
    destinationId,
    destinationPath,
  };
}

/* =========================================================
   Reservation transfer runner integration
========================================================= */

describe("Category update runner reservation transfers", () => {
  it("returns the successful normalized rename result", async () => {
    const harness = createRenameRunnerHarness();

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });
  });

  it("uses one transaction for the complete rename", async () => {
    const harness = createRenameRunnerHarness();

    await harness.execute();

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);
  });

  it("completes the full rename in authoritative transaction order", async () => {
    const harness = createRenameRunnerHarness();

    await harness.execute();

    const receiptPath = harness.readPaths()[0];

    expect(harness.events).toStrictEqual([
      `read:${receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.parentPath}`,
      `read:${harness.reservationPath}`,
      `read:${harness.destinationPath}`,
      `create:${harness.destinationPath}`,
      `delete:${harness.reservationPath}`,
      `set:${harness.entityPath}`,
      `create:${receiptPath}`,
    ]);
  });

  it("stages exactly two creates, one deletion and one replacement", async () => {
    const harness = createRenameRunnerHarness();

    await harness.execute();

    expect(harness.create)
      .toHaveBeenCalledTimes(2);

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.update)
      .not.toHaveBeenCalled();
  });

  it("creates the canonical destination reservation", async () => {
    const harness = createRenameRunnerHarness();

    await harness.execute();

    expect(harness.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        path: harness.destinationPath,
      }),
      {
        id: harness.destinationId,
        userId: USER_ID,
        entityId: ENTITY_ID,
        scope: harness.destinationIdentity.scope,
        normalizedName:
          harness.destinationIdentity.normalizedName,
        createdAt: UPDATED_AT,
      },
    );
  });

  it("releases the original reservation", async () => {
    const harness = createRenameRunnerHarness();

    await harness.execute();

    expect(harness.remove)
      .toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          path: harness.reservationPath,
        }),
      );
  });

  it("persists the canonical renamed category", async () => {
    const harness = createRenameRunnerHarness();

    await harness.execute();

    expect(harness.set)
      .toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          path: harness.entityPath,
        }),
        {
          ...harness.stored.document,
          name: harness.name,
          normalizedName:
            harness.destinationIdentity.normalizedName,
          version: 2,
          updatedAt: UPDATED_AT,
        },
      );
  });

  it("preserves the original domain scope", async () => {
    const harness = createRenameRunnerHarness();

    await harness.execute();

    expect(harness.destinationIdentity.scope)
      .toStrictEqual(harness.identity.scope);

    expect(harness.set.mock.calls[0][1])
      .toMatchObject({
        domainId: DOMAIN_ID,
        order: 4,
      });
  });

  it("creates the receipt after all mutation writes", async () => {
    const harness = createRenameRunnerHarness();

    await harness.execute();

    const receiptPath = harness.readPaths()[0];

    expect(harness.events.at(-1))
      .toBe(`create:${receiptPath}`);
  });

  it("retains the existing reservation for display-only renames", async () => {
    const harness = createRunnerHarness({
      payload: {
        changes: {
          name: "SOFTWARE DEVELOPMENT",
        },
      },
    });

    await harness.execute();

    expect(harness.get)
      .toHaveBeenCalledTimes(4);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.remove)
      .not.toHaveBeenCalled();

    expect(harness.set.mock.calls[0][1])
      .toMatchObject({
        name: "SOFTWARE DEVELOPMENT",
        normalizedName: harness.identity.normalizedName,
        version: 2,
      });
  });
});

/* =========================================================
   Occupied destination runner fixture
========================================================= */

function createOccupiedRenameRunnerHarness() {
  const harness = createRenameRunnerHarness();

  const holderId = "category-002";

  const holder = createGrowthCategoryCandidate(
    {
      userId: USER_ID,
      generatedEntityId: holderId,
      timestamp: CREATED_AT,
    },
    {
      domainId: DOMAIN_ID,
      name: harness.name,
      order: 5,
    },
  );

  const holderPath =
    `${COLLECTIONS.USERS}/${USER_ID}/${COLLECTIONS.GROWTH_CATEGORIES}/${holderId}`;

  harness.documents.set(
    holderPath,
    structuredClone(holder.document),
  );

  harness.documents.set(
    harness.destinationPath,
    {
      id: harness.destinationId,
      userId: USER_ID,
      entityId: holderId,
      scope: harness.destinationIdentity.scope,
      normalizedName:
        harness.destinationIdentity.normalizedName,
      createdAt: CREATED_AT,
    },
  );

  return {
    ...harness,
    holder,
    holderId,
    holderPath,
  };
}

/* =========================================================
   Reservation conflict integration
========================================================= */

describe("Category update runner reservation conflicts", () => {
  it("rejects a legitimate name conflict without staging a receipt", async () => {
    const harness = createOccupiedRenameRunnerHarness();

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.readPaths())
      .toContain(harness.holderPath);

    harness.expectNoWrites();
  });

  it("rejects a missing reservation holder", async () => {
    const harness = createOccupiedRenameRunnerHarness();

    harness.documents.delete(harness.holderPath);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();
  });

  it("retains reservations held by archived categories", async () => {
    const harness = createOccupiedRenameRunnerHarness();

    harness.documents.set(
      harness.holderPath,
      {
        ...harness.holder.document,
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    harness.expectNoWrites();
  });

  it("rejects a missing source reservation before acquiring a destination", async () => {
    const harness = createRenameRunnerHarness();

    harness.documents.delete(harness.reservationPath);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.readPaths())
      .not.toContain(harness.destinationPath);

    harness.expectNoWrites();
  });

  it("preserves all authoritative documents after a name conflict", async () => {
    const harness = createOccupiedRenameRunnerHarness();

    const original = structuredClone(harness.documents);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.documents)
      .toStrictEqual(original);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Hierarchy and lifecycle failure isolation
========================================================= */

describe("Category update runner hierarchy integrity", () => {
  it("rejects a missing category without creating a receipt", async () => {
    const harness = createRunnerHarness();

    harness.documents.delete(harness.entityPath);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    harness.expectNoWrites();
  });

  it("rejects a missing persisted parent domain", async () => {
    const harness = createRunnerHarness();

    harness.documents.delete(harness.parentPath);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();
  });

  it("rejects an archived category", async () => {
    const harness = createRunnerHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    harness.expectNoWrites();
  });

  it("rejects a category beneath an archived domain", async () => {
    const harness = createRunnerHarness();

    harness.documents.set(
      harness.parentPath,
      {
        ...harness.parent.document,
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "REFERENCE_ARCHIVED",
    });

    harness.expectNoWrites();
  });

  it.each([
    { id: "another-domain" },
    { userId: "another-user" },
    { version: -1 },
  ])(
    "rejects a corrupted persisted parent: %j",
    async (corruption) => {
      const harness = createRunnerHarness();

      harness.documents.set(
        harness.parentPath,
        {
          ...harness.parent.document,
          ...corruption,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();
    },
  );

  it("does not confuse the parent version with the category version", async () => {
    const harness = createRunnerHarness();

    harness.documents.set(
      harness.parentPath,
      {
        ...harness.parent.document,
        version: 15,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });
  });
});

/* =========================================================
   Optimistic concurrency integration
========================================================= */

describe("Category update runner version conflicts", () => {
  it.each([2, 3, 10, 100])(
    "rejects an incorrect expected version of %i",
    async (expectedVersion) => {
      const harness = createRunnerHarness({
        payload: { expectedVersion },
      });

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(harness.readPaths())
        .not.toContain(harness.parentPath);

      harness.expectNoWrites();
    },
  );

  it("rejects a stale no-op without creating a receipt", async () => {
    const harness = createRunnerHarness({
      payload: {
        expectedVersion: 2,
        changes: {
          name: "Software development",
        },
      },
    });

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    harness.expectNoWrites();
  });

  it("rejects a stale rename before transferring reservations", async () => {
    const harness = createRenameRunnerHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        version: 2,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    expect(harness.readPaths())
      .not.toContain(harness.destinationPath);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Infrastructure failure isolation
========================================================= */

describe("Category update runner infrastructure failures", () => {
  it("propagates a parent read failure without staging writes", async () => {
    const harness = createRunnerHarness();

    const failure = new Error("Parent read failed");

    const originalGet =
      harness.get.getMockImplementation()!;

    harness.get.mockImplementation(
      async (ref) => {
        if (ref.path === harness.parentPath) {
          throw failure;
        }

        return originalGet(ref);
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    harness.expectNoWrites();
  });

  it("does not create a receipt when entity persistence fails", async () => {
    const harness = createRunnerHarness();

    const failure = new Error("Category persistence failed");

    harness.set.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.create)
      .not.toHaveBeenCalled();
  });

  it("does not create a receipt when reservation acquisition fails", async () => {
    const harness = createRenameRunnerHarness();

    const failure = new Error("Reservation acquisition failed");

    harness.create.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.remove)
      .not.toHaveBeenCalled();

    expect(harness.set)
      .not.toHaveBeenCalled();
  });

  it("propagates an outer transaction failure", async () => {
    const harness = createRunnerHarness();

    const failure = new Error("Transaction failed");

    harness.runTransaction.mockRejectedValueOnce(failure);

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.handler)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });
});

/* =========================================================
   Receipt and replay fixtures
========================================================= */

async function createCategoryReplayHarness(
  options: Parameters<typeof createHarness>[0] = {},
) {
  const harness = createRunnerHarness(options);

  const result = await harness.execute();

  const receiptCall =
    harness.create.mock.calls.at(-1)!;

  const receiptPath = receiptCall[0].path;

  const receipt =
    structuredClone(receiptCall[1]);

  harness.documents.set(
    receiptPath,
    receipt as Record<string, unknown>,
  );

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
   Successful receipt replay
========================================================= */

describe("Category update runner receipt replay", () => {
  it("returns the original result for an identical request", async () => {
    const harness =
      await createCategoryReplayHarness();

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(harness.result);
  });

  it("does not execute the handler during replay", async () => {
    const harness =
      await createCategoryReplayHarness();

    await harness.execute();

    expect(harness.handler)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("reads only the operation receipt during replay", async () => {
    const harness =
      await createCategoryReplayHarness();

    await harness.execute();

    expect(harness.readPaths())
      .toStrictEqual([
        harness.receiptPath,
      ]);

    expect(harness.events)
      .toStrictEqual([
        `read:${harness.receiptPath}`,
      ]);
  });

  it("replays successfully after the category version advances", async () => {
    const harness =
      await createCategoryReplayHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        version: 10,
        updatedAt: UPDATED_AT,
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
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("replays successfully after the category is archived", async () => {
    const harness =
      await createCategoryReplayHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        version: 3,
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(harness.result);

    harness.expectNoWrites();
  });

  it("replays successfully after the parent domain is archived", async () => {
    const harness =
      await createCategoryReplayHarness();

    harness.documents.set(
      harness.parentPath,
      {
        ...harness.parent.document,
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(harness.result);

    expect(harness.handler)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("does not resolve the historical hierarchy during replay", async () => {
    const harness =
      await createCategoryReplayHarness();

    harness.documents.delete(harness.entityPath);
    harness.documents.delete(harness.parentPath);
    harness.documents.delete(harness.reservationPath);

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(harness.result);

    expect(harness.readPaths())
      .toStrictEqual([
        harness.receiptPath,
      ]);

    harness.expectNoWrites();
  });

  it("replays a successful no-op without incrementing the version", async () => {
    const harness =
      await createCategoryReplayHarness({
        payload: {
          changes: {
            name: "Software development",
          },
        },
      });

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: false,
    });

    expect(harness.handler)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("replays a successful rename without transferring reservations again", async () => {
    const harness =
      await createCategoryReplayHarness({
        payload: {
          changes: {
            name: "Web development",
          },
        },
      });

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });

    expect(harness.handler)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("returns consistent results across repeated replays", async () => {
    const harness =
      await createCategoryReplayHarness();

    for (let index = 0; index < 5; index++) {
      await expect(
        harness.execute(),
      ).resolves.toStrictEqual(harness.result);
    }

    expect(harness.handler)
      .not.toHaveBeenCalled();

    expect(harness.get)
      .toHaveBeenCalledTimes(5);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Operation identifier conflict detection
========================================================= */

describe("Category update runner operation conflicts", () => {
  it.each([
    { description: "Different description" },
    { name: "Web development" },
    { color: "#654321" },
    { icon: "book" },
    { description: null },
  ])(
    "rejects reuse of an operation identifier with different changes: %j",
    async (changes) => {
      const harness =
        await createCategoryReplayHarness();

      await expect(
        harness.execute({
          ...harness.request,
          payload: {
            ...harness.request.payload,
            changes,
          },
        }),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(harness.handler)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();
    },
  );

  it("rejects reuse of an operation identifier with a different expected version", async () => {
    const harness =
      await createCategoryReplayHarness();

    await expect(
      harness.execute({
        ...harness.request,
        payload: {
          ...harness.request.payload,
          expectedVersion: 2,
        },
      }),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(harness.handler)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("rejects reuse of an operation identifier for another category", async () => {
    const harness =
      await createCategoryReplayHarness();

    await expect(
      harness.execute({
        ...harness.request,
        payload: {
          ...harness.request.payload,
          entityId: "category-002",
        },
      }),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(harness.handler)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("preserves the original receipt after a conflicting request", async () => {
    const harness =
      await createCategoryReplayHarness();

    const original =
      structuredClone(harness.documents);

    await expect(
      harness.execute({
        ...harness.request,
        payload: {
          ...harness.request.payload,
          changes: {
            name: "Another category",
          },
        },
      }),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(harness.documents)
      .toStrictEqual(original);

    harness.expectNoWrites();
  });

  it("allows the original request to replay after a conflicting request", async () => {
    const harness =
      await createCategoryReplayHarness();

    await expect(
      harness.execute({
        ...harness.request,
        payload: {
          ...harness.request.payload,
          expectedVersion: 2,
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

    harness.expectNoWrites();
  });
});

/* =========================================================
   Corrupted receipt isolation
========================================================= */

describe("Category update runner receipt integrity", () => {
  it.each([
    null,
    {},
    { invalid: true },
  ])(
    "rejects malformed persisted receipts: %j",
    async (receipt) => {
      const harness =
        await createCategoryReplayHarness();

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

      harness.expectNoWrites();
    },
  );
});

/* =========================================================
   Transaction callback retry simulation
========================================================= */

describe("Category update runner transaction retries", () => {
  it("preserves the trusted timestamp across transaction retries", async () => {
    const harness = createRunnerHarness();

    const originalRun =
      harness.runTransaction.getMockImplementation()!;

    harness.runTransaction.mockImplementation(
      async (callback) => {
        await originalRun(callback);

        return originalRun(callback);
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

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    for (const [context] of harness.handler.mock.calls) {
      expect(context.timestamp)
        .toBe(UPDATED_AT);
    }
  });

  it("stages identical category documents across retries", async () => {
    const harness = createRunnerHarness();

    const originalRun =
      harness.runTransaction.getMockImplementation()!;

    harness.runTransaction.mockImplementation(
      async (callback) => {
        await originalRun(callback);

        return originalRun(callback);
      },
    );

    await harness.execute();

    expect(harness.set)
      .toHaveBeenCalledTimes(2);

    expect(harness.set.mock.calls[0][1])
      .toStrictEqual(harness.set.mock.calls[1][1]);

    expect(harness.set.mock.calls[1][1])
      .toMatchObject({
        version: 2,
        updatedAt: UPDATED_AT,
      });
  });

  it("stages identical operation receipts across retries", async () => {
    const harness = createRunnerHarness();

    const originalRun =
      harness.runTransaction.getMockImplementation()!;

    harness.runTransaction.mockImplementation(
      async (callback) => {
        await originalRun(callback);

        return originalRun(callback);
      },
    );

    await harness.execute();

    expect(harness.create)
      .toHaveBeenCalledTimes(2);

    expect(harness.create.mock.calls[0][1])
      .toStrictEqual(harness.create.mock.calls[1][1]);
  });

  it("recomputes reservation transitions consistently across retries", async () => {
    const harness = createRenameRunnerHarness();

    const originalRun =
      harness.runTransaction.getMockImplementation()!;

    harness.runTransaction.mockImplementation(
      async (callback) => {
        await originalRun(callback);

        return originalRun(callback);
      },
    );

    await harness.execute();

    expect(harness.create)
      .toHaveBeenCalledTimes(4);

    expect(harness.remove)
      .toHaveBeenCalledTimes(2);

    expect(harness.set)
      .toHaveBeenCalledTimes(2);

    expect(harness.create.mock.calls[0][1])
      .toStrictEqual(harness.create.mock.calls[2][1]);

    expect(harness.create.mock.calls[1][1])
      .toStrictEqual(harness.create.mock.calls[3][1]);

    expect(harness.set.mock.calls[0][1])
      .toStrictEqual(harness.set.mock.calls[1][1]);
  });

  it("replays a receipt committed by a competing transaction", async () => {
    const harness = createRunnerHarness();

    const originalRun =
      harness.runTransaction.getMockImplementation()!;

    harness.runTransaction.mockImplementation(
      async (callback) => {
        await originalRun(callback);

        const receiptCall =
          harness.create.mock.calls.at(-1)!;

        harness.documents.set(
          receiptCall[0].path,
          structuredClone(
            receiptCall[1],
          ) as Record<string, unknown>,
        );

        return originalRun(callback);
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
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.get)
      .toHaveBeenCalledTimes(5);
  });

  it("revalidates parent availability on a retried transaction", async () => {
    const harness = createRunnerHarness();

    const originalRun =
      harness.runTransaction.getMockImplementation()!;

    harness.runTransaction.mockImplementation(
      async (callback) => {
        await originalRun(callback);

        harness.documents.set(
          harness.parentPath,
          {
            ...harness.parent.document,
            archivedAt: UPDATED_AT,
            updatedAt: UPDATED_AT,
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
      code: "REFERENCE_ARCHIVED",
    });

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });

  it("revalidates the category version on a retried transaction", async () => {
    const harness = createRunnerHarness();

    const originalRun =
      harness.runTransaction.getMockImplementation()!;

    harness.runTransaction.mockImplementation(
      async (callback) => {
        await originalRun(callback);

        harness.documents.set(
          harness.entityPath,
          {
            ...harness.stored.document,
            version: 2,
            updatedAt: UPDATED_AT,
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
      code: "VERSION_CONFLICT",
    });

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });
});
