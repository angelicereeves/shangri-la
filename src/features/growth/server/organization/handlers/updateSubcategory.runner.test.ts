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
  handleGrowthUpdateSubcategory,
} from "./updateSubcategory";

import {
  createGrowthDomainCandidate,
  createGrowthCategoryCandidate,
  createGrowthSubcategoryCandidate,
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
const CATEGORY_ID = "category-001";
const ENTITY_ID = "subcategory-001";
const OPERATION_ID = "operation-001";

const CREATED_AT = "2026-12-13T12:00:00.000Z";
const UPDATED_AT = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.updateSubcategory" as const;

type ExecutionContext =
  GrowthOrganizationExecutionContext<typeof OPERATION>;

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
   Authoritative hierarchy fixture
========================================================= */

function createHarness(
  options: {
    userId?: string;
    entityId?: string;
    categoryId?: string;
    domainId?: string;
    payload?: Partial<Payload>;
  } = {},
) {
  const userId = options.userId ?? USER_ID;
  const entityId = options.entityId ?? ENTITY_ID;
  const categoryId = options.categoryId ?? CATEGORY_ID;
  const domainId = options.domainId ?? DOMAIN_ID;

  const domain = createGrowthDomainCandidate(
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

  const parent = createGrowthCategoryCandidate(
    {
      userId,
      generatedEntityId: categoryId,
      timestamp: CREATED_AT,
    },
    {
      domainId,
      name: "Software development",
      order: 2,
    },
  );

  const stored = createGrowthSubcategoryCandidate(
    {
      userId,
      generatedEntityId: entityId,
      timestamp: CREATED_AT,
    },
    {
      categoryId,
      name: "Frontend development",
      description: "Original description",
      color: "#123456",
      icon: "code",
      order: 4,
    },
  );

  const identity =
    deriveGrowthEntityReservationIdentity({
      kind: "subcategory",
      entity: stored.entity,
    });

  const reservationId =
    deriveGrowthOrganizationNameReservationId(identity);

  const userPath =
    `${COLLECTIONS.USERS}/${userId}`;

  const entityPath =
    `${userPath}/${COLLECTIONS.GROWTH_CATEGORIES}/${entityId}`;

  const parentPath =
    `${userPath}/${COLLECTIONS.GROWTH_CATEGORIES}/${categoryId}`;

  const domainPath =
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
      [entityPath, structuredClone(stored.document)],
      [parentPath, structuredClone(parent.document)],
      [domainPath, structuredClone(domain.document)],
      [reservationPath, structuredClone(reservation)],
    ]);

  const get = vi.fn(
    async (ref: DocumentReference) => {
      const document = documents.get(ref.path);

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
    (_ref: DocumentReference, _document: unknown) =>
      undefined,
  );

  const set = vi.fn(
    (_ref: DocumentReference, _document: unknown) =>
      undefined,
  );

  const update = vi.fn(
    (_ref: DocumentReference, _document: unknown) =>
      undefined,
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
    return handleGrowthUpdateSubcategory(context);
  }

  function expectNoWrites() {
    expect(create).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  }

  function readPaths() {
    return get.mock.calls.map(([ref]) => ref.path);
  }

  return {
    userId,
    entityId,
    categoryId,
    domainId,
    domain,
    parent,
    stored,
    identity,
    reservationId,
    reservation,
    entityPath,
    parentPath,
    domainPath,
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
   Successful subcategory updates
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

  harness.get.mockImplementation(async (ref) => {
    if (writesStarted) {
      throw new Error(
        "Read attempted after writes started.",
      );
    }

    events.push(`read:${ref.path}`);

    return originalGet(ref);
  });

  harness.create.mockImplementation((ref) => {
    writesStarted = true;
    events.push(`create:${ref.path}`);
    return undefined;
  });

  harness.set.mockImplementation((ref) => {
    writesStarted = true;
    events.push(`set:${ref.path}`);
    return undefined;
  });

  harness.remove.mockImplementation((ref) => {
    writesStarted = true;
    events.push(`delete:${ref.path}`);
    return undefined;
  });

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
    handleGrowthUpdateSubcategory,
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
   Successful subcategory update runner integration
========================================================= */

describe("Subcategory update runner integration", () => {
  it("returns the exact successful update result", async () => {
    const harness = createRunnerHarness();

    await expect(harness.execute())
      .resolves.toStrictEqual({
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

    expect(harness.handler)
      .toHaveBeenCalledExactlyOnceWith({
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

  it("performs exactly five authoritative reads", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    expect(harness.get)
      .toHaveBeenCalledTimes(5);
  });

  it("reads the receipt before the complete hierarchy", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    const paths = harness.readPaths();

    expect(paths.slice(1))
      .toStrictEqual([
        harness.entityPath,
        harness.parentPath,
        harness.domainPath,
        harness.reservationPath,
      ]);

    expect(
      harness.create.mock.calls[0][0].path,
    ).toBe(paths[0]);
  });

  it("persists the canonical updated subcategory", async () => {
    const harness = createRunnerHarness();

    await harness.execute();

    expect(harness.set)
      .toHaveBeenCalledExactlyOnceWith(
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

  it("does not modify either ancestor or the source reservation", async () => {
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

    const receiptPath = harness.readPaths()[0];

    expect(harness.events)
      .toStrictEqual([
        `read:${receiptPath}`,
        `read:${harness.entityPath}`,
        `read:${harness.parentPath}`,
        `read:${harness.domainPath}`,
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

  it("preserves authoritative documents during staging", async () => {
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

    expect(await first.execute())
      .toStrictEqual(await second.execute());

    expect(first.events)
      .toStrictEqual(second.events);

    expect(first.set.mock.calls[0][1])
      .toStrictEqual(second.set.mock.calls[0][1]);

    expect(first.create.mock.calls[0][1])
      .toStrictEqual(second.create.mock.calls[0][1]);
  });
});

/* =========================================================
   No-op subcategory update runner integration
========================================================= */

describe("Subcategory update runner no-op integration", () => {
  it.each([
    "name",
    "description",
    "color",
    "icon",
    "all",
  ] as const)(
    "persists only a receipt for unchanged %s",
    async (field) => {
      const fixture = createHarness();

      const entity = fixture.stored.entity;

      const unchanged = {
        name: entity.name,
        description: entity.description,
        color: entity.color,
        icon: entity.icon,
      };

      const changes =
        field === "all"
          ? unchanged
          : { [field]: unchanged[field] };

      const harness = createRunnerHarness({
        payload: { changes },
      });

      await expect(harness.execute())
        .resolves.toStrictEqual({
          entityId: ENTITY_ID,
          version: 1,
          changed: false,
        });

      expect(harness.handler)
        .toHaveBeenCalledTimes(1);

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.get)
        .toHaveBeenCalledTimes(5);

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
          `read:${harness.domainPath}`,
          `read:${harness.reservationPath}`,
          `create:${receiptPath}`,
        ]);
    },
  );

  it.each([
    "parentPath",
    "domainPath",
    "reservationPath",
  ] as const)(
    "rejects a no-op when %s is missing",
    async (path) => {
      const fixture = createHarness();

      const harness = createRunnerHarness({
        payload: {
          changes: {
            name: fixture.stored.entity.name,
          },
        },
      });

      harness.documents.delete(harness[path]);

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

      harness.expectNoWrites();
    },
  );
});


const SUBCATEGORY_RENAME = "Web development";

function createRenameRunnerHarness() {
  const harness = createRunnerHarness({
    payload: {
      changes: {
        name: SUBCATEGORY_RENAME,
      },
    },
  });

  const candidate = createGrowthSubcategoryCandidate(
    {
      userId: harness.userId,
      generatedEntityId: harness.entityId,
      timestamp: CREATED_AT,
    },
    {
      categoryId: harness.categoryId,
      name: SUBCATEGORY_RENAME,
      order: 4,
    },
  );

  const destinationIdentity =
    deriveGrowthEntityReservationIdentity({
      kind: "subcategory",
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
    destinationIdentity,
    destinationId,
    destinationPath,
  };
}

function createOccupiedRenameRunnerHarness() {
  const harness =
    createRenameRunnerHarness();

  const holderId = "subcategory-002";

  const holder = createGrowthSubcategoryCandidate(
    {
      userId: harness.userId,
      generatedEntityId: holderId,
      timestamp: CREATED_AT,
    },
    {
      categoryId: harness.categoryId,
      name: SUBCATEGORY_RENAME,
      order: 5,
    },
  );

  const holderPath =
    `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_CATEGORIES}/${holderId}`;

  const destinationReservation = {
    id: harness.destinationId,
    userId: harness.userId,
    entityId: holderId,
    scope: harness.destinationIdentity.scope,
    normalizedName:
      harness.destinationIdentity.normalizedName,
    createdAt: CREATED_AT,
  };

  harness.documents.set(
    holderPath,
    structuredClone(holder.document),
  );

  harness.documents.set(
    harness.destinationPath,
    structuredClone(destinationReservation),
  );

  return {
    ...harness,
    holder,
    holderId,
    holderPath,
    destinationReservation,
  };
}

/* =========================================================
   Transactional name reservation transfers
========================================================= */

describe("Subcategory runner reservation transfers", () => {
  it("returns the exact normalized rename result", async () => {
    const harness = createRenameRunnerHarness();

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });
  });

  it("executes the rename within one transaction", async () => {
    const harness = createRenameRunnerHarness();

    await harness.execute();

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);
  });

  it("stages the complete reservation transfer before the receipt", async () => {
    const harness = createRenameRunnerHarness();

    await harness.execute();

    const receiptPath = harness.readPaths()[0];

    expect(harness.events).toStrictEqual([
      `read:${receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.parentPath}`,
      `read:${harness.domainPath}`,
      `read:${harness.reservationPath}`,
      `read:${harness.destinationPath}`,
      `create:${harness.destinationPath}`,
      `delete:${harness.reservationPath}`,
      `set:${harness.entityPath}`,
      `create:${receiptPath}`,
    ]);
  });

  it("stages exactly the required writes", async () => {
    const harness = createRenameRunnerHarness();

    await harness.execute();

    expect(harness.create).toHaveBeenCalledTimes(2);
    expect(harness.remove).toHaveBeenCalledTimes(1);
    expect(harness.set).toHaveBeenCalledTimes(1);
    expect(harness.update).not.toHaveBeenCalled();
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
        userId: harness.userId,
        entityId: harness.entityId,
        scope: harness.destinationIdentity.scope,
        normalizedName:
          harness.destinationIdentity.normalizedName,
        createdAt: UPDATED_AT,
      },
    );
  });

  it("releases only the previous reservation", async () => {
    const harness = createRenameRunnerHarness();

    await harness.execute();

    expect(harness.remove)
      .toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          path: harness.reservationPath,
        }),
      );
  });

  it("persists the canonical renamed subcategory", async () => {
    const harness = createRenameRunnerHarness();

    await harness.execute();

    expect(harness.set)
      .toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          path: harness.entityPath,
        }),
        {
          ...harness.stored.document,
          name: SUBCATEGORY_RENAME,
          normalizedName:
            harness.destinationIdentity.normalizedName,
          version: 2,
          updatedAt: UPDATED_AT,
        },
      );
  });

  it("preserves the original category scope and ordering", async () => {
    const harness = createRenameRunnerHarness();

    await harness.execute();

    expect(harness.destinationIdentity.scope)
      .toStrictEqual({
        kind: "subcategory",
        categoryId: CATEGORY_ID,
      });

    expect(harness.set.mock.calls[0][1])
      .toMatchObject({
        categoryId: CATEGORY_ID,
        order: 4,
        createdAt: CREATED_AT,
      });
  });

  it("stages the operation receipt last", async () => {
    const harness = createRenameRunnerHarness();

    await harness.execute();

    expect(harness.events.at(-1))
      .toBe(`create:${harness.readPaths()[0]}`);
  });

  it("retains the source reservation for a display-only rename", async () => {
    const harness = createRunnerHarness({
      payload: {
        changes: {
          name: "FRONTEND DEVELOPMENT",
        },
      },
    });

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

    expect(harness.get).toHaveBeenCalledTimes(5);
    expect(harness.create).toHaveBeenCalledTimes(1);
    expect(harness.remove).not.toHaveBeenCalled();

    expect(harness.set.mock.calls[0][1])
      .toMatchObject({
        name: "FRONTEND DEVELOPMENT",
        normalizedName:
          harness.stored.entity.normalizedName,
      });
  });
});

/* =========================================================
   Reservation conflicts and integrity
========================================================= */

describe("Subcategory runner reservation conflicts", () => {
  it("rejects a legitimate sibling name conflict without writes", async () => {
    const harness =
      createOccupiedRenameRunnerHarness();

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

    const receiptPath = harness.readPaths()[0];

    expect(harness.events).toStrictEqual([
      `read:${receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.parentPath}`,
      `read:${harness.domainPath}`,
      `read:${harness.reservationPath}`,
      `read:${harness.destinationPath}`,
      `read:${harness.holderPath}`,
      `read:${harness.parentPath}`,
      `read:${harness.domainPath}`,
    ]);

    harness.expectNoWrites();
  });

  it("rejects a reservation with a missing destination holder", async () => {
    const harness =
      createOccupiedRenameRunnerHarness();

    harness.documents.delete(harness.holderPath);

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });

  it("retains name ownership for archived sibling holders", async () => {
    const harness =
      createOccupiedRenameRunnerHarness();

    Object.assign(
      harness.documents.get(harness.holderPath)!,
      {
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
      },
    );

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

    harness.expectNoWrites();
  });

  it("rejects a missing source before reading the destination", async () => {
    const harness = createRenameRunnerHarness();

    harness.documents.delete(harness.reservationPath);

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    expect(harness.readPaths())
      .not.toContain(harness.destinationPath);

    harness.expectNoWrites();
  });

  it("rejects a destination holder with inconsistent category ownership", async () => {
    const harness =
      createOccupiedRenameRunnerHarness();

    harness.documents.get(
      harness.holderPath,
    )!.categoryId = "category-incorrect";

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });

  it("preserves authoritative documents after a name conflict", async () => {
    const harness =
      createOccupiedRenameRunnerHarness();

    const original =
      structuredClone(harness.documents);

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

    expect(harness.documents)
      .toStrictEqual(original);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Transactional hierarchy enforcement
========================================================= */

describe("Subcategory runner hierarchy enforcement", () => {
  it("rejects a missing target without creating a receipt", async () => {
    const harness = createRunnerHarness();

    harness.documents.delete(harness.entityPath);

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "NOT_FOUND",
      });

    harness.expectNoWrites();
  });

  it.each([
    "parentPath",
    "domainPath",
  ] as const)(
    "rejects a missing persisted ancestor at %s",
    async (path) => {
      const harness = createRunnerHarness();

      harness.documents.delete(harness[path]);

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

      harness.expectNoWrites();
    },
  );

  it("rejects an archived target", async () => {
    const harness = createRunnerHarness();

    Object.assign(
      harness.documents.get(harness.entityPath)!,
      {
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
      },
    );

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INVALID_TRANSITION",
      });

    harness.expectNoWrites();
  });

  it.each([
    "parentPath",
    "domainPath",
  ] as const)(
    "rejects an archived ancestor at %s",
    async (path) => {
      const harness = createRunnerHarness();

      Object.assign(
        harness.documents.get(harness[path])!,
        {
          archivedAt: UPDATED_AT,
          updatedAt: UPDATED_AT,
        },
      );

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "REFERENCE_ARCHIVED",
        });

      expect(harness.readPaths())
        .not.toContain(harness.reservationPath);

      harness.expectNoWrites();
    },
  );

  it.each([
    "parentPath",
    "domainPath",
  ] as const)(
    "rejects corrupted ancestor ownership at %s",
    async (path) => {
      const harness = createRunnerHarness();

      harness.documents.get(
        harness[path],
      )!.userId = "user-incorrect";

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

      harness.expectNoWrites();
    },
  );

  it.each([
    "parentPath",
    "domainPath",
  ] as const)(
    "rejects corrupted ancestor versions at %s",
    async (path) => {
      const harness = createRunnerHarness();

      harness.documents.get(
        harness[path],
      )!.version = 0;

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

      harness.expectNoWrites();
    },
  );

  it("accepts independently versioned ancestors", async () => {
    const harness = createRunnerHarness();

    harness.documents.get(
      harness.parentPath,
    )!.version = 15;

    harness.documents.get(
      harness.domainPath,
    )!.version = 25;

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

    expect(harness.set).toHaveBeenCalledTimes(1);
    expect(harness.create).toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Transactional optimistic concurrency
========================================================= */

describe("Subcategory runner optimistic concurrency", () => {
  it.each([2, 3, 10, 100])(
    "rejects expected version %s before reading ancestors",
    async (expectedVersion) => {
      const harness = createRunnerHarness({
        payload: {
          expectedVersion,
        },
      });

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

      expect(harness.readPaths().slice(1))
        .toStrictEqual([
          harness.entityPath,
        ]);

      harness.expectNoWrites();
    },
  );

  it("rejects a stale no-op without creating a receipt", async () => {
    const harness = createRunnerHarness({
      payload: {
        expectedVersion: 2,
        changes: {
          description: "Original description",
        },
      },
    });

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

    harness.expectNoWrites();
  });

  it("rejects a stale rename before reading reservations", async () => {
    const harness = createRenameRunnerHarness();

    harness.documents.get(
      harness.entityPath,
    )!.version = 2;

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

    expect(harness.readPaths())
      .not.toContain(harness.reservationPath);

    expect(harness.readPaths())
      .not.toContain(harness.destinationPath);

    harness.expectNoWrites();
  });

  it("increments an arbitrary valid stored version", async () => {
    const harness = createRunnerHarness({
      payload: {
        expectedVersion: 7,
      },
    });

    harness.documents.get(
      harness.entityPath,
    )!.version = 7;

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 8,
        changed: true,
      });

    expect(harness.set.mock.calls[0][1])
      .toMatchObject({
        version: 8,
        updatedAt: UPDATED_AT,
      });
  });
});

/* =========================================================
   Transaction runner infrastructure failures
========================================================= */

describe("Subcategory runner failure isolation", () => {
  it.each([
    "entityPath",
    "parentPath",
    "domainPath",
    "reservationPath",
  ] as const)(
    "propagates read failures at %s without creating a receipt",
    async (path) => {
      const harness = createRunnerHarness();

      const failure =
        new Error(`Infrastructure failure at ${path}`);

      const originalGet =
        harness.get.getMockImplementation()!;

      harness.get.mockImplementation(async (ref) => {
        if (ref.path === harness[path]) {
          throw failure;
        }

        return originalGet(ref);
      });

      await expect(harness.execute())
        .rejects.toBe(failure);

      harness.expectNoWrites();
    },
  );

  it("does not create a receipt when entity replacement fails", async () => {
    const harness = createRunnerHarness();

    const failure =
      new Error("Entity replacement failed.");

    harness.set.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(harness.execute())
      .rejects.toBe(failure);

    expect(harness.set).toHaveBeenCalledTimes(1);
    expect(harness.create).not.toHaveBeenCalled();
    expect(harness.remove).not.toHaveBeenCalled();
  });

  it("does not release the source or create a receipt when destination creation fails", async () => {
    const harness = createRenameRunnerHarness();

    const failure =
      new Error("Destination creation failed.");

    harness.create.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(harness.execute())
      .rejects.toBe(failure);

    expect(harness.create).toHaveBeenCalledTimes(1);
    expect(harness.remove).not.toHaveBeenCalled();
    expect(harness.set).not.toHaveBeenCalled();
  });

  it("does not replace the entity or create a receipt when source release fails", async () => {
    const harness = createRenameRunnerHarness();

    const failure =
      new Error("Source release failed.");

    harness.remove.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(harness.execute())
      .rejects.toBe(failure);

    expect(harness.create).toHaveBeenCalledTimes(1);
    expect(harness.remove).toHaveBeenCalledTimes(1);
    expect(harness.set).not.toHaveBeenCalled();
  });

  it("does not create a receipt when renamed entity replacement fails", async () => {
    const harness = createRenameRunnerHarness();

    const failure =
      new Error("Renamed entity replacement failed.");

    harness.set.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(harness.execute())
      .rejects.toBe(failure);

    expect(harness.create).toHaveBeenCalledTimes(1);
    expect(harness.remove).toHaveBeenCalledTimes(1);
    expect(harness.set).toHaveBeenCalledTimes(1);
  });

  it("propagates receipt creation failure", async () => {
    const harness = createRunnerHarness();

    const failure =
      new Error("Receipt creation failed.");

    harness.create.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(harness.execute())
      .rejects.toBe(failure);

    expect(harness.set).toHaveBeenCalledTimes(1);
    expect(harness.create).toHaveBeenCalledTimes(1);
  });

  it("propagates transaction infrastructure rejection without executing the handler", async () => {
    const harness = createRunnerHarness();

    const failure =
      new Error("Transaction unavailable.");

    harness.runTransaction.mockRejectedValueOnce(
      failure,
    );

    await expect(harness.execute())
      .rejects.toBe(failure);

    expect(harness.handler).not.toHaveBeenCalled();
    expect(harness.get).not.toHaveBeenCalled();

    harness.expectNoWrites();
  });
});

/* =========================================================
   Receipt replay fixtures
========================================================= */

async function createSubcategoryReplayHarness(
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

function expectReceiptOnlyReplay(
  harness: Awaited<
    ReturnType<typeof createSubcategoryReplayHarness>
  >,
) {
  expect(harness.handler)
    .not.toHaveBeenCalled();

  expect(harness.readPaths())
    .toStrictEqual([
      harness.receiptPath,
    ]);

  expect(harness.events)
    .toStrictEqual([
      `read:${harness.receiptPath}`,
    ]);

  expect(harness.generateEntityId)
    .not.toHaveBeenCalled();

  harness.expectNoWrites();
}

/* =========================================================
   Successful receipt replay
========================================================= */

describe("Subcategory runner receipt replay", () => {
  it("returns the original result for an identical request", async () => {
    const harness =
      await createSubcategoryReplayHarness();

    await expect(harness.execute())
      .resolves.toStrictEqual(harness.result);
  });

  it("does not execute the handler during replay", async () => {
    const harness =
      await createSubcategoryReplayHarness();

    await harness.execute();

    expect(harness.handler)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("reads only the operation receipt during replay", async () => {
    const harness =
      await createSubcategoryReplayHarness();

    await harness.execute();

    expectReceiptOnlyReplay(harness);
  });

  it("returns the original result after the subcategory version advances", async () => {
    const harness =
      await createSubcategoryReplayHarness();

    harness.documents.get(
      harness.entityPath,
    )!.version = 15;

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

    expectReceiptOnlyReplay(harness);
  });

  it.each([
    "entityPath",
    "parentPath",
    "domainPath",
  ] as const)(
    "replays successfully after archival at %s",
    async (path) => {
      const harness =
        await createSubcategoryReplayHarness();

      Object.assign(
        harness.documents.get(harness[path])!,
        {
          archivedAt: UPDATED_AT,
          updatedAt: UPDATED_AT,
        },
      );

      await expect(harness.execute())
        .resolves.toStrictEqual(harness.result);

      expectReceiptOnlyReplay(harness);
    },
  );

  it.each([
    "entityPath",
    "parentPath",
    "domainPath",
    "reservationPath",
  ] as const)(
    "replays successfully when %s is no longer present",
    async (path) => {
      const harness =
        await createSubcategoryReplayHarness();

      harness.documents.delete(harness[path]);

      await expect(harness.execute())
        .resolves.toStrictEqual(harness.result);

      expectReceiptOnlyReplay(harness);
    },
  );

  it("replays the original no-op result", async () => {
    const harness =
      await createSubcategoryReplayHarness({
        payload: {
          changes: {
            description: "Original description",
          },
        },
      });

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 1,
        changed: false,
      });

    expectReceiptOnlyReplay(harness);
  });

  it("replays a normalized rename without repeating the reservation transfer", async () => {
    const harness =
      await createSubcategoryReplayHarness({
        payload: {
          changes: {
            name: SUBCATEGORY_RENAME,
          },
        },
      });

    harness.documents.delete(
      harness.reservationPath,
    );

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

    expectReceiptOnlyReplay(harness);
  });

  it("returns identical results across repeated replays", async () => {
    const harness =
      await createSubcategoryReplayHarness();

    const results = [];

    for (let index = 0; index < 5; index++) {
      results.push(await harness.execute());
    }

    expect(results).toStrictEqual(
      Array.from(
        { length: 5 },
        () => harness.result,
      ),
    );

    expect(harness.readPaths())
      .toStrictEqual(
        Array.from(
          { length: 5 },
          () => harness.receiptPath,
        ),
      );

    expect(harness.handler)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("preserves the persisted receipt during replay", async () => {
    const harness =
      await createSubcategoryReplayHarness();

    const original =
      structuredClone(harness.documents);

    await harness.execute();

    expect(harness.documents)
      .toStrictEqual(original);

    expectReceiptOnlyReplay(harness);
  });
});

/* =========================================================
   Operation identifier conflict enforcement
========================================================= */

describe("Subcategory runner operation conflicts", () => {
  it.each([
    { description: "Different description" },
    { description: null },
    { name: "Different name" },
    { color: "#abcdef" },
    { icon: "book" },
  ])(
    "rejects operation identifier reuse with changes %j",
    async (changes) => {
      const harness =
        await createSubcategoryReplayHarness();

      const conflictingRequest = {
        ...harness.request,
        payload: {
          ...harness.request.payload,
          changes,
        },
      };

      await expect(
        harness.execute(conflictingRequest),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expectReceiptOnlyReplay(harness);
    },
  );

  it("rejects operation identifier reuse with a different expected version", async () => {
    const harness =
      await createSubcategoryReplayHarness();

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

    expectReceiptOnlyReplay(harness);
  });

  it("rejects operation identifier reuse for a different subcategory", async () => {
    const harness =
      await createSubcategoryReplayHarness();

    await expect(
      harness.execute({
        ...harness.request,
        payload: {
          ...harness.request.payload,
          entityId: "subcategory-002",
        },
      }),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expectReceiptOnlyReplay(harness);
  });

  it("preserves the original receipt after a conflicting request", async () => {
    const harness =
      await createSubcategoryReplayHarness();

    const original =
      structuredClone(harness.documents);

    await expect(
      harness.execute({
        ...harness.request,
        payload: {
          ...harness.request.payload,
          changes: {
            description: "Conflicting description",
          },
        },
      }),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(harness.documents)
      .toStrictEqual(original);

    expectReceiptOnlyReplay(harness);
  });

  it("allows the original request to replay after a conflict", async () => {
    const harness =
      await createSubcategoryReplayHarness();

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

    await expect(harness.execute())
      .resolves.toStrictEqual(harness.result);

    expect(harness.readPaths())
      .toStrictEqual([
        harness.receiptPath,
        harness.receiptPath,
      ]);

    expect(harness.handler)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });
});

/* =========================================================
   Persisted receipt integrity
========================================================= */

describe("Subcategory runner receipt integrity", () => {
  it.each([
    {},
    { invalid: true },
    { requestFingerprint: "invalid" },
  ])(
    "rejects a malformed persisted receipt %j",
    async (receipt) => {
      const harness =
        await createSubcategoryReplayHarness();

      harness.documents.set(
        harness.receiptPath,
        receipt,
      );

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

      expectReceiptOnlyReplay(harness);
    },
  );

  it("rejects a corrupted persisted request fingerprint", async () => {
    const harness =
      await createSubcategoryReplayHarness();

    harness.documents.get(
      harness.receiptPath,
    )!.requestFingerprint = "invalid";

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    expectReceiptOnlyReplay(harness);
  });

  it("allows valid replay after the original receipt is restored", async () => {
    const harness =
      await createSubcategoryReplayHarness();

    harness.documents.set(
      harness.receiptPath,
      {},
    );

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.documents.set(
      harness.receiptPath,
      structuredClone(
        harness.receipt,
      ) as Record<string, unknown>,
    );

    await expect(harness.execute())
      .resolves.toStrictEqual(harness.result);

    expect(harness.handler)
      .not.toHaveBeenCalled();

    expect(harness.readPaths())
      .toStrictEqual([
        harness.receiptPath,
        harness.receiptPath,
      ]);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Transaction retry fixtures
========================================================= */

function simulateSubcategoryTransactionRetry(
  harness: ReturnType<typeof createRunnerHarness>,
  beforeRetry?: () => void,
) {
  const originalRun =
    harness.runTransaction.getMockImplementation()!;

  harness.runTransaction.mockImplementationOnce(
    async (callback) => {
      await originalRun(callback);

      beforeRetry?.();

      return originalRun(callback);
    },
  );
}

/* =========================================================
   Transaction retry determinism
========================================================= */

describe("Subcategory runner transaction retries", () => {
  it("reuses the trusted timestamp across transaction attempts", async () => {
    const harness = createRunnerHarness();

    simulateSubcategoryTransactionRetry(harness);

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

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

  it("stages identical entity replacements across retries", async () => {
    const harness = createRunnerHarness();

    simulateSubcategoryTransactionRetry(harness);

    await harness.execute();

    expect(harness.set)
      .toHaveBeenCalledTimes(2);

    const [first, second] =
      harness.set.mock.calls;

    expect(first[0].path)
      .toBe(second[0].path);

    expect(first[1])
      .toStrictEqual(second[1]);

    expect(first[1])
      .toMatchObject({
        version: 2,
        updatedAt: UPDATED_AT,
      });
  });

  it("stages identical operation receipts across retries", async () => {
    const harness = createRunnerHarness();

    simulateSubcategoryTransactionRetry(harness);

    await harness.execute();

    expect(harness.create)
      .toHaveBeenCalledTimes(2);

    const [first, second] =
      harness.create.mock.calls;

    expect(first[0].path)
      .toBe(second[0].path);

    expect(first[1])
      .toStrictEqual(second[1]);
  });

  it("stages identical reservation transfers across rename retries", async () => {
    const harness = createRenameRunnerHarness();

    simulateSubcategoryTransactionRetry(harness);

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);

    expect(harness.create)
      .toHaveBeenCalledTimes(4);

    expect(harness.remove)
      .toHaveBeenCalledTimes(2);

    expect(harness.set)
      .toHaveBeenCalledTimes(2);

    const creates = harness.create.mock.calls;

    expect(creates[0][0].path)
      .toBe(harness.destinationPath);

    expect(creates[2][0].path)
      .toBe(harness.destinationPath);

    expect(creates[0][1])
      .toStrictEqual(creates[2][1]);

    expect(creates[1][0].path)
      .toBe(creates[3][0].path);

    expect(creates[1][1])
      .toStrictEqual(creates[3][1]);

    expect(harness.remove.mock.calls[0][0].path)
      .toBe(harness.reservationPath);

    expect(harness.remove.mock.calls[1][0].path)
      .toBe(harness.reservationPath);

    expect(harness.set.mock.calls[0][1])
      .toStrictEqual(
        harness.set.mock.calls[1][1],
      );
  });

  it("revalidates the complete hierarchy and reservation on every retry", async () => {
    const harness = createRunnerHarness();

    simulateSubcategoryTransactionRetry(harness);

    await harness.execute();

    const receiptPath = harness.readPaths()[0];

    const expectedAttempt = [
      `read:${receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.parentPath}`,
      `read:${harness.domainPath}`,
      `read:${harness.reservationPath}`,
      `set:${harness.entityPath}`,
      `create:${receiptPath}`,
    ];

    expect(harness.events)
      .toStrictEqual([
        ...expectedAttempt,
        ...expectedAttempt,
      ]);
  });

  it("replays a competing receipt discovered during a retry", async () => {
    const harness = createRunnerHarness();

    simulateSubcategoryTransactionRetry(
      harness,
      () => {
        const receiptCall =
          harness.create.mock.calls.at(-1)!;

        harness.documents.set(
          receiptCall[0].path,
          structuredClone(
            receiptCall[1],
          ) as Record<string, unknown>,
        );

        harness.get.mockClear();
        harness.create.mockClear();
        harness.set.mockClear();
        harness.remove.mockClear();
        harness.update.mockClear();

        harness.events.length = 0;
      },
    );

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(harness.get)
      .toHaveBeenCalledTimes(1);

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Retry-time authoritative state changes
========================================================= */

function clearSubcategoryStagedWrites(
  harness: ReturnType<typeof createRunnerHarness>,
) {
  harness.create.mockClear();
  harness.set.mockClear();
  harness.remove.mockClear();
  harness.update.mockClear();
}

describe("Subcategory runner retry state revalidation", () => {
  it.each([
    "parentPath",
    "domainPath",
  ] as const)(
    "rejects an ancestor archived between attempts at %s",
    async (path) => {
      const harness = createRunnerHarness();

      simulateSubcategoryTransactionRetry(
        harness,
        () => {
          Object.assign(
            harness.documents.get(harness[path])!,
            {
              archivedAt: UPDATED_AT,
              updatedAt: UPDATED_AT,
            },
          );

          clearSubcategoryStagedWrites(harness);
        },
      );

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "REFERENCE_ARCHIVED",
        });

      expect(harness.handler)
        .toHaveBeenCalledTimes(2);

      harness.expectNoWrites();
    },
  );

  it("rejects a subcategory archived between attempts", async () => {
    const harness = createRunnerHarness();

    simulateSubcategoryTransactionRetry(
      harness,
      () => {
        Object.assign(
          harness.documents.get(
            harness.entityPath,
          )!,
          {
            archivedAt: UPDATED_AT,
            updatedAt: UPDATED_AT,
          },
        );

        clearSubcategoryStagedWrites(harness);
      },
    );

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INVALID_TRANSITION",
      });

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });

  it("rejects a stale subcategory version discovered during retry", async () => {
    const harness = createRunnerHarness();

    simulateSubcategoryTransactionRetry(
      harness,
      () => {
        Object.assign(
          harness.documents.get(
            harness.entityPath,
          )!,
          {
            version: 2,
            updatedAt: UPDATED_AT,
          },
        );

        clearSubcategoryStagedWrites(harness);
      },
    );

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });

  it.each([
    "parentPath",
    "domainPath",
    "reservationPath",
  ] as const)(
    "rejects an authoritative document removed between attempts at %s",
    async (path) => {
      const harness = createRunnerHarness();

      simulateSubcategoryTransactionRetry(
        harness,
        () => {
          harness.documents.delete(
            harness[path],
          );

          clearSubcategoryStagedWrites(harness);
        },
      );

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

      expect(harness.handler)
        .toHaveBeenCalledTimes(2);

      harness.expectNoWrites();
    },
  );

  it("rejects a destination name acquired by a competing sibling between attempts", async () => {
    const harness = createRenameRunnerHarness();

    const occupied =
      createOccupiedRenameRunnerHarness();

    simulateSubcategoryTransactionRetry(
      harness,
      () => {
        harness.documents.set(
          occupied.holderPath,
          structuredClone(
            occupied.documents.get(
              occupied.holderPath,
            )!,
          ),
        );

        harness.documents.set(
          harness.destinationPath,
          structuredClone(
            occupied.documents.get(
              occupied.destinationPath,
            )!,
          ),
        );

        clearSubcategoryStagedWrites(harness);
      },
    );

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });
});
