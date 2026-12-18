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
  runGrowthOrganizationTransaction,
} from "../transactionRunner";

import {
  handleGrowthUpdateDomain,
} from "./updateDomain";

import {
  createGrowthDomainCandidate,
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
   Integration constants
========================================================= */

const USER_ID = "user-001";
const ENTITY_ID = "domain-001";
const OPERATION_ID = "operation-001";

const CREATED_AT = "2026-12-13T12:00:00.000Z";
const UPDATED_AT = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.updateDomain" as const;

function createRequest() {
  return {
    operationId: OPERATION_ID,

    operationType: OPERATION,

    payload: {
      entityId: ENTITY_ID,

      expectedVersion: 1,

      changes: {
        description: "Updated description",
      },
    },
  };
}

function expectedResult() {
  return {
    entityId: ENTITY_ID,
    version: 2,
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
   Transaction integration harness

   Records authoritative reads and staged writes.

   Actual commit and rollback behavior is verified
   separately through Firestore emulator integration.
========================================================= */

function createHarness() {
  const request = createRequest();

  const stored =
    createGrowthDomainCandidate(
      {
        userId: USER_ID,
        generatedEntityId: ENTITY_ID,
        timestamp: CREATED_AT,
      },
      {
        name: "Professional development",
        description: "Original description",
        color: "#123456",
        order: 4,
      },
    );

  const sourceIdentity =
    deriveGrowthEntityReservationIdentity({
      kind: "domain",
      entity: stored.entity,
    });

  const sourceId =
    deriveGrowthOrganizationNameReservationId(
      sourceIdentity,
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
    COLLECTIONS.GROWTH_DOMAINS,
    ENTITY_ID,
  ].join("/");

  const sourcePath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_UNIQUE_KEYS,
    sourceId,
  ].join("/");

  const sourceReservation = {
    id: sourceId,
    userId: USER_ID,
    entityId: ENTITY_ID,
    scope: sourceIdentity.scope,
    normalizedName: sourceIdentity.normalizedName,
    createdAt: CREATED_AT,
  };

  const documents =
    new Map<string, unknown>([
      [entityPath, stored.document],
      [sourcePath, sourceReservation],
    ]);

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

  const set = vi.fn(
    (
      ref: DocumentReference,
      document: unknown,
    ) => {
      writesStarted = true;

      events.push(`set:${ref.path}`);

      return document;
    },
  );

  const update = vi.fn();

  const remove = vi.fn(
    (ref: DocumentReference) => {
      writesStarted = true;

      events.push(`delete:${ref.path}`);
    },
  );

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
    () => UPDATED_AT,
  );

  const generateEntityId = vi.fn(
    () => "unexpected-generated-id",
  );

  const dependencies:
    GrowthOrganizationTransactionDependencies = {
      database:
        database as unknown as Firestore,

      createTimestamp,

      generateEntityId,
    };

  const handler = vi.fn(
    handleGrowthUpdateDomain,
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
    stored,
    sourceIdentity,
    sourceId,
    sourcePath,
    sourceReservation,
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

describe("Domain update runner integration", () => {
  it("returns the verified update result", async () => {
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
  });

  it("uses exactly one outer transaction", async () => {
    const harness = createHarness();

    await harness.execute();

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
      timestamp: UPDATED_AT,
      database: harness.dependencies.database,
      transaction: harness.transaction,
    });
  });

  it("allocates the operation timestamp once", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.createTimestamp,
    ).toHaveBeenCalledTimes(1);
  });

  it("does not generate a replacement entity identifier", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.generateEntityId,
    ).not.toHaveBeenCalled();
  });

  it("reads the receipt before the target entity", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.get,
    ).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        path: harness.receiptPath,
      }),
    );

    expect(
      harness.get,
    ).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        path: harness.entityPath,
      }),
    );
  });

  it("verifies the existing name reservation", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.get,
    ).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        path: harness.sourcePath,
      }),
    );
  });

  it("performs exactly three authoritative reads", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.get,
    ).toHaveBeenCalledTimes(3);
  });

  it("stages exactly one entity replacement", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.set,
    ).toHaveBeenCalledTimes(1);
  });

  it("stages exactly one receipt creation", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.create,
    ).toHaveBeenCalledTimes(1);

    expect(
      harness.create,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.receiptPath,
      }),
      expect.any(Object),
    );
  });

  it("does not stage partial entity updates", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.update,
    ).not.toHaveBeenCalled();
  });

  it("does not delete the unchanged reservation", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.remove,
    ).not.toHaveBeenCalled();
  });

  it("completes all reads before staging writes", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.events,
    ).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.sourcePath}`,
      `set:${harness.entityPath}`,
      `create:${harness.receiptPath}`,
    ]);
  });

  it("persists the canonical updated domain", async () => {
    const harness = createHarness();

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

  it("preserves the caller request", async () => {
    const harness = createHarness();

    const original =
      structuredClone(harness.request);

    await harness.execute();

    expect(
      harness.request,
    ).toStrictEqual(original);
  });

  it("preserves the original stored document", async () => {
    const harness = createHarness();

    const original =
      structuredClone(harness.stored.document);

    await harness.execute();

    expect(
      harness.stored.document,
    ).toStrictEqual(original);

    expect(
      harness.documents.get(harness.entityPath),
    ).toStrictEqual(original);
  });

  it("preserves the original reservation document", async () => {
    const harness = createHarness();

    const original =
      structuredClone(harness.sourceReservation);

    await harness.execute();

    expect(
      harness.sourceReservation,
    ).toStrictEqual(original);

    expect(
      harness.documents.get(harness.sourcePath),
    ).toStrictEqual(original);
  });

  it("produces deterministic results across independent executions", async () => {
    const first = createHarness();
    const second = createHarness();

    const firstResult = await first.execute();
    const secondResult = await second.execute();

    expect(firstResult).toStrictEqual(secondResult);

    expect(first.events).toStrictEqual(second.events);

    expect(
      first.set.mock.calls,
    ).toStrictEqual(
      second.set.mock.calls.map(
        ([ref, document]) => [
          expect.objectContaining({
            id: ref.id,
            path: ref.path,
          }),
          document,
        ],
      ),
    );
  });
});

/* =========================================================
   No-op update integration
========================================================= */

describe("Domain update runner no-op integration", () => {
  it.each([
    { name: "Professional development" },
    { description: "Original description" },
    { color: "#123456" },
    { icon: null },
    {
      name: "Professional development",
      description: "Original description",
      color: "#123456",
    },
  ])(
    "returns an unchanged result for %j",
    async (changes) => {
      const harness = createHarness();

      await expect(
        harness.execute({
          ...harness.request,
          payload: {
            ...harness.request.payload,
            changes,
          },
        }),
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
        .toHaveBeenCalledTimes(3);

      expect(harness.set)
        .not.toHaveBeenCalled();

      expect(harness.update)
        .not.toHaveBeenCalled();

      expect(harness.remove)
        .not.toHaveBeenCalled();

      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(harness.create)
        .toHaveBeenCalledWith(
          expect.objectContaining({
            path: harness.receiptPath,
          }),
          expect.any(Object),
        );
    },
  );

  it("completes all authoritative reads before creating a no-op receipt", async () => {
    const harness = createHarness();

    await harness.execute({
      ...harness.request,
      payload: {
        ...harness.request.payload,
        changes: {
          description: "Original description",
        },
      },
    });

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.sourcePath}`,
      `create:${harness.receiptPath}`,
    ]);
  });

  it("does not allocate an entity identifier for a no-op", async () => {
    const harness = createHarness();

    await harness.execute({
      ...harness.request,
      payload: {
        ...harness.request.payload,
        changes: {
          description: "Original description",
        },
      },
    });

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();
  });

  it("rejects a no-op when reservation ownership cannot be verified", async () => {
    const harness = createHarness();

    harness.documents.delete(harness.sourcePath);

    await expect(
      harness.execute({
        ...harness.request,
        payload: {
          ...harness.request.payload,
          changes: {
            description: "Original description",
          },
        },
      }),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();
  });
});

/* =========================================================
   Normalized rename integration fixtures
========================================================= */

const RENAMED_DOMAIN = "Personal development";

function createRenameHarness() {
  const harness = createHarness();

  const destination =
    createGrowthDomainCandidate(
      {
        userId: USER_ID,
        generatedEntityId: ENTITY_ID,
        timestamp: CREATED_AT,
      },
      {
        name: RENAMED_DOMAIN,
        description: "Original description",
        color: "#123456",
        order: 4,
      },
    );

  const destinationIdentity =
    deriveGrowthEntityReservationIdentity({
      kind: "domain",
      entity: destination.entity,
    });

  const destinationId =
    deriveGrowthOrganizationNameReservationId(
      destinationIdentity,
    );

  const destinationPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_UNIQUE_KEYS,
    destinationId,
  ].join("/");

  const renameRequest = {
    ...harness.request,
    payload: {
      ...harness.request.payload,
      changes: {
        name: RENAMED_DOMAIN,
      },
    },
  };

  function executeRename() {
    return harness.execute(renameRequest);
  }

  return {
    ...harness,
    destination,
    destinationIdentity,
    destinationId,
    destinationPath,
    renameRequest,
    executeRename,
  };
}

/* =========================================================
   Normalized rename runner integration
========================================================= */

describe("Domain update runner reservation transfers", () => {
  it("returns the successful normalized rename result", async () => {
    const harness = createRenameHarness();

    await expect(
      harness.executeRename(),
    ).resolves.toStrictEqual(expectedResult());
  });

  it("uses one transaction for the complete reservation transfer", async () => {
    const harness = createRenameHarness();

    await harness.executeRename();

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);
  });

  it("performs exactly four authoritative reads", async () => {
    const harness = createRenameHarness();

    await harness.executeRename();

    expect(harness.get)
      .toHaveBeenCalledTimes(4);
  });

  it("completes every read before staging reservation and entity writes", async () => {
    const harness = createRenameHarness();

    await harness.executeRename();

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.sourcePath}`,
      `read:${harness.destinationPath}`,
      `create:${harness.destinationPath}`,
      `delete:${harness.sourcePath}`,
      `set:${harness.entityPath}`,
      `create:${harness.receiptPath}`,
    ]);
  });

  it("creates the canonical destination reservation", async () => {
    const harness = createRenameHarness();

    await harness.executeRename();

    expect(harness.create)
      .toHaveBeenNthCalledWith(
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

  it("deletes only the original name reservation", async () => {
    const harness = createRenameHarness();

    await harness.executeRename();

    expect(harness.remove)
      .toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          path: harness.sourcePath,
        }),
      );
  });

  it("stages the canonical renamed domain", async () => {
    const harness = createRenameHarness();

    await harness.executeRename();

    expect(harness.set)
      .toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          path: harness.entityPath,
        }),
        {
          ...harness.stored.document,
          name: RENAMED_DOMAIN,
          normalizedName:
            harness.destinationIdentity.normalizedName,
          version: 2,
          updatedAt: UPDATED_AT,
        },
      );
  });

  it("creates the operation receipt after all mutation writes", async () => {
    const harness = createRenameHarness();

    await harness.executeRename();

    expect(harness.create)
      .toHaveBeenCalledTimes(2);

    expect(harness.create)
      .toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          path: harness.receiptPath,
        }),
        expect.any(Object),
      );

    expect(harness.events.at(-1))
      .toBe(`create:${harness.receiptPath}`);
  });

  it("does not use partial document updates", async () => {
    const harness = createRenameHarness();

    await harness.executeRename();

    expect(harness.update)
      .not.toHaveBeenCalled();
  });

  it("does not allocate a new entity identifier", async () => {
    const harness = createRenameHarness();

    await harness.executeRename();

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();
  });

  it("preserves the original request and fixture documents", async () => {
    const harness = createRenameHarness();

    const request =
      structuredClone(harness.renameRequest);

    const documents =
      structuredClone(harness.documents);

    await harness.executeRename();

    expect(harness.renameRequest)
      .toStrictEqual(request);

    expect(harness.documents)
      .toStrictEqual(documents);
  });

  it("does not transfer reservations for a display-only name change", async () => {
    const harness = createHarness();

    await expect(
      harness.execute({
        ...harness.request,
        payload: {
          ...harness.request.payload,
          changes: {
            name: "PROFESSIONAL DEVELOPMENT",
          },
        },
      }),
    ).resolves.toStrictEqual(expectedResult());

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.sourcePath}`,
      `set:${harness.entityPath}`,
      `create:${harness.receiptPath}`,
    ]);

    expect(harness.remove)
      .not.toHaveBeenCalled();

    expect(harness.set.mock.calls[0][1])
      .toStrictEqual({
        ...harness.stored.document,
        name: "PROFESSIONAL DEVELOPMENT",
        version: 2,
        updatedAt: UPDATED_AT,
      });
  });
});

/* =========================================================
   Historical execution fixtures
========================================================= */

async function createHistoricalUpdate(
  mode: "changed" | "unchanged" | "rename" = "changed",
) {
  const harness = createRenameHarness();

  const request =
    mode === "rename"
      ? harness.renameRequest
      : mode === "unchanged"
        ? {
            ...harness.request,
            payload: {
              ...harness.request.payload,
              changes: {
                description: "Original description",
              },
            },
          }
        : harness.request;

  const result = await harness.execute(request);

  const receiptWrite =
    harness.create.mock.calls.find(
      ([ref]) => ref.path === harness.receiptPath,
    );

  if (!receiptWrite) {
    throw new Error(
      "Historical execution did not stage a receipt.",
    );
  }

  return {
    request,
    result,
    receipt: structuredClone(
      receiptWrite[1],
    ) as Record<string, unknown>,
  };
}

/* =========================================================
   Receipt persistence
========================================================= */

describe("Domain update runner receipt persistence", () => {
  it.each([
    "changed",
    "unchanged",
    "rename",
  ] as const)(
    "persists authoritative receipt metadata for %s updates",
    async (mode) => {
      const historical =
        await createHistoricalUpdate(mode);

      expect(historical.receipt)
        .toMatchObject({
          userId: USER_ID,
          operationType: OPERATION,
          completedAt: UPDATED_AT,
          result: historical.result,
        });

      expect(
        historical.receipt.requestFingerprint,
      ).toEqual(expect.any(String));

      expect(
        historical.receipt.requestFingerprint,
      ).not.toBe("");
    },
  );

  it("records the advanced version for a changed update", async () => {
    const historical =
      await createHistoricalUpdate("changed");

    expect(historical.receipt.result)
      .toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });
  });

  it("records the original version for an unchanged update", async () => {
    const historical =
      await createHistoricalUpdate("unchanged");

    expect(historical.receipt.result)
      .toStrictEqual({
        entityId: ENTITY_ID,
        version: 1,
        changed: false,
      });
  });

  it("produces deterministic receipts for identical requests", async () => {
    const first =
      await createHistoricalUpdate();

    const second =
      await createHistoricalUpdate();

    expect(first.receipt)
      .toStrictEqual(second.receipt);
  });

  it("produces different fingerprints for different update requests", async () => {
    const changed =
      await createHistoricalUpdate("changed");

    const unchanged =
      await createHistoricalUpdate("unchanged");

    const rename =
      await createHistoricalUpdate("rename");

    const fingerprints = new Set([
      changed.receipt.requestFingerprint,
      unchanged.receipt.requestFingerprint,
      rename.receipt.requestFingerprint,
    ]);

    expect(fingerprints.size).toBe(3);
  });
});

/* =========================================================
   Successful receipt replay
========================================================= */

describe("Domain update runner receipt replay", () => {
  it.each([
    "changed",
    "unchanged",
    "rename",
  ] as const)(
    "replays the original %s update result without mutation",
    async (mode) => {
      const historical =
        await createHistoricalUpdate(mode);

      const harness = createHarness();

      harness.documents.set(
        harness.receiptPath,
        historical.receipt,
      );

      await expect(
        harness.execute(historical.request),
      ).resolves.toStrictEqual(
        historical.result,
      );

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.get)
        .toHaveBeenCalledTimes(1);

      expect(harness.events)
        .toStrictEqual([
          `read:${harness.receiptPath}`,
        ]);

      harness.expectNoWrites();

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();
    },
  );

  it("replays successfully after the entity version advances", async () => {
    const historical =
      await createHistoricalUpdate();

    const harness = createHarness();

    harness.documents.set(
      harness.receiptPath,
      historical.receipt,
    );

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        version: 5,
        updatedAt: UPDATED_AT,
      },
    );

    await expect(
      harness.execute(historical.request),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expect(harness.handler)
      .not.toHaveBeenCalled();

    expect(harness.get)
      .toHaveBeenCalledTimes(1);

    harness.expectNoWrites();
  });

  it("replays successfully after the entity is archived", async () => {
    const historical =
      await createHistoricalUpdate();

    const harness = createHarness();

    harness.documents.set(
      harness.receiptPath,
      historical.receipt,
    );

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
        version: 3,
      },
    );

    await expect(
      harness.execute(historical.request),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expect(harness.handler)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("does not require the target document during historical replay", async () => {
    const historical =
      await createHistoricalUpdate();

    const harness = createHarness();

    harness.documents.set(
      harness.receiptPath,
      historical.receipt,
    );

    harness.documents.delete(
      harness.entityPath,
    );

    await expect(
      harness.execute(historical.request),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expect(harness.get)
      .toHaveBeenCalledTimes(1);

    harness.expectNoWrites();
  });

  it("does not revalidate the original reservation during rename replay", async () => {
    const historical =
      await createHistoricalUpdate("rename");

    const harness = createRenameHarness();

    harness.documents.set(
      harness.receiptPath,
      historical.receipt,
    );

    harness.documents.delete(
      harness.sourcePath,
    );

    await expect(
      harness.execute(historical.request),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expect(harness.handler)
      .not.toHaveBeenCalled();

    expect(harness.get)
      .toHaveBeenCalledTimes(1);

    harness.expectNoWrites();
  });

  it("preserves the historical receipt during replay", async () => {
    const historical =
      await createHistoricalUpdate();

    const harness = createHarness();

    const original =
      structuredClone(historical.receipt);

    harness.documents.set(
      harness.receiptPath,
      historical.receipt,
    );

    await harness.execute(historical.request);

    expect(historical.receipt)
      .toStrictEqual(original);

    expect(
      harness.documents.get(harness.receiptPath),
    ).toStrictEqual(original);

    harness.expectNoWrites();
  });

  it("preserves the original request during replay", async () => {
    const historical =
      await createHistoricalUpdate();

    const harness = createHarness();

    const original =
      structuredClone(historical.request);

    harness.documents.set(
      harness.receiptPath,
      historical.receipt,
    );

    await harness.execute(historical.request);

    expect(historical.request)
      .toStrictEqual(original);
  });
});

/* =========================================================
   Operation identifier conflicts
========================================================= */

describe("Domain update runner operation ID conflicts", () => {
  it.each([
    {
      changes: {
        description: "Different description",
      },
    },
    {
      changes: {
        name: "Different domain",
      },
    },
    {
      changes: {
        color: "#654321",
      },
    },
    {
      changes: {
        icon: "book",
      },
    },
    {
      expectedVersion: 2,
    },
    {
      entityId: "different-domain",
    },
  ])(
    "rejects reuse of an operation identifier with %j",
    async (payloadChanges) => {
      const historical =
        await createHistoricalUpdate();

      const harness = createHarness();

      harness.documents.set(
        harness.receiptPath,
        historical.receipt,
      );

      await expect(
        harness.execute({
          ...harness.request,
          payload: {
            ...harness.request.payload,
            ...payloadChanges,
          },
        }),
      ).rejects.toMatchObject({
        code: "OPERATION_ID_CONFLICT",
      });

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.get)
        .toHaveBeenCalledTimes(1);

      harness.expectNoWrites();
    },
  );

  it("prioritizes an operation ID conflict over missing target state", async () => {
    const historical =
      await createHistoricalUpdate();

    const harness = createHarness();

    harness.documents.set(
      harness.receiptPath,
      historical.receipt,
    );

    harness.documents.delete(
      harness.entityPath,
    );

    await expect(
      harness.execute({
        ...harness.request,
        payload: {
          ...harness.request.payload,
          changes: {
            description: "Different description",
          },
        },
      }),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(harness.handler)
      .not.toHaveBeenCalled();

    expect(harness.get)
      .toHaveBeenCalledTimes(1);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Historical receipt integrity
========================================================= */

describe("Domain update runner historical receipt integrity", () => {
  it.each([
    { userId: "another-user" },
    { userId: "" },
    { requestFingerprint: "invalid" },
    { completedAt: "invalid" },
    { operationType: "invalid-operation" },
    { result: null },
    {
      result: {
        entityId: "",
        version: 2,
        changed: true,
      },
    },
    {
      result: {
        entityId: ENTITY_ID,
        version: 0,
        changed: true,
      },
    },
    {
      result: {
        entityId: ENTITY_ID,
        version: 2,
        changed: "true",
      },
    },
    { unexpectedField: true },
  ])(
    "rejects a corrupted historical receipt: %j",
    async (changes) => {
      const historical =
        await createHistoricalUpdate();

      const harness = createHarness();

      harness.documents.set(
        harness.receiptPath,
        {
          ...historical.receipt,
          ...changes,
        },
      );

      await expect(
        harness.execute(historical.request),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.get)
        .toHaveBeenCalledTimes(1);

      harness.expectNoWrites();
    },
  );

  it("rejects a receipt snapshot with missing document data", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.receiptPath,
      undefined,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.handler)
      .not.toHaveBeenCalled();

    expect(harness.get)
      .toHaveBeenCalledTimes(1);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Target failure propagation
========================================================= */

describe("Domain update runner target failures", () => {
  it("propagates a missing target failure", async () => {
    const harness = createHarness();

    harness.documents.delete(harness.entityPath);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(harness.get)
      .toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });

  it.each([2, 3, 10, 100])(
    "rejects a stale expected version against version %s",
    async (version) => {
      const harness = createHarness();

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          version,
          updatedAt: UPDATED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(harness.get)
        .toHaveBeenCalledTimes(2);

      harness.expectNoWrites();
    },
  );

  it("rejects an archived target", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
        version: 2,
      },
    );

    await expect(
      harness.execute({
        ...harness.request,
        payload: {
          ...harness.request.payload,
          expectedVersion: 2,
        },
      }),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    harness.expectNoWrites();
  });

  it.each([
    { userId: "another-user" },
    { id: "different-domain" },
    { normalizedName: "incorrect-name" },
    { version: 0 },
    { unexpectedField: true },
  ])(
    "rejects corrupted target state %j",
    async (changes) => {
      const harness = createHarness();

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          ...changes,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.get)
        .toHaveBeenCalledTimes(2);

      harness.expectNoWrites();
    },
  );
});

/* =========================================================
   Reservation failure propagation
========================================================= */

describe("Domain update runner reservation failures", () => {
  it("rejects a missing source reservation", async () => {
    const harness = createHarness();

    harness.documents.delete(harness.sourcePath);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.get)
      .toHaveBeenCalledTimes(3);

    harness.expectNoWrites();
  });

  it.each([
    { entityId: "different-domain" },
    { userId: "another-user" },
    { normalizedName: "incorrect-name" },
    { createdAt: "invalid" },
  ])(
    "rejects a corrupted source reservation %j",
    async (changes) => {
      const harness = createHarness();

      harness.documents.set(
        harness.sourcePath,
        {
          ...harness.sourceReservation,
          ...changes,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.get)
        .toHaveBeenCalledTimes(3);

      harness.expectNoWrites();
    },
  );

  it("rejects an occupied destination without creating a receipt", async () => {
    const harness = createRenameHarness();

    const holderId = "domain-002";

    const holder = createGrowthDomainCandidate(
      {
        userId: USER_ID,
        generatedEntityId: holderId,
        timestamp: CREATED_AT,
      },
      {
        name: RENAMED_DOMAIN,
        order: 5,
      },
    );

    const holderPath = [
      COLLECTIONS.USERS,
      USER_ID,
      COLLECTIONS.GROWTH_DOMAINS,
      holderId,
    ].join("/");

    harness.documents.set(
      holderPath,
      holder.document,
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

    await expect(
      harness.executeRename(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.sourcePath}`,
      `read:${harness.destinationPath}`,
      `read:${holderPath}`,
    ]);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Infrastructure read failures
========================================================= */

describe("Domain update runner read failures", () => {
  it.each([1, 2, 3, 4])(
    "propagates infrastructure failure at read %s",
    async (failureIndex) => {
      const harness = createRenameHarness();

      const failure =
        new Error("Firestore read failed.");

      const original =
        harness.get.getMockImplementation()!;

      let reads = 0;

      harness.get.mockImplementation(
        async (ref) => {
          reads += 1;

          if (reads === failureIndex) {
            throw failure;
          }

          return original(ref);
        },
      );

      await expect(
        harness.executeRename(),
      ).rejects.toBe(failure);

      expect(harness.get)
        .toHaveBeenCalledTimes(failureIndex);

      harness.expectNoWrites();
    },
  );

  it("does not execute the handler when receipt loading fails", async () => {
    const harness = createHarness();

    const failure =
      new Error("Receipt loading failed.");

    harness.get.mockRejectedValueOnce(failure);

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.handler)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });
});

/* =========================================================
   Infrastructure write failures

   These tests verify staging behavior only.
   Firestore rollback is tested separately.
========================================================= */

describe("Domain update runner write failures", () => {
  it("does not stage a receipt when entity replacement fails", async () => {
    const harness = createHarness();

    const failure =
      new Error("Entity replacement failed.");

    harness.set.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.create)
      .not.toHaveBeenCalled();
  });

  it("does not continue when destination creation fails", async () => {
    const harness = createRenameHarness();

    const failure =
      new Error("Reservation creation failed.");

    harness.create.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.executeRename(),
    ).rejects.toBe(failure);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.remove)
      .not.toHaveBeenCalled();

    expect(harness.set)
      .not.toHaveBeenCalled();
  });

  it("does not stage the entity or receipt when source deletion fails", async () => {
    const harness = createRenameHarness();

    const failure =
      new Error("Reservation deletion failed.");

    harness.remove.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.executeRename(),
    ).rejects.toBe(failure);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .not.toHaveBeenCalled();
  });

  it("does not stage a receipt when renamed entity replacement fails", async () => {
    const harness = createRenameHarness();

    const failure =
      new Error("Renamed entity replacement failed.");

    harness.set.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.executeRename(),
    ).rejects.toBe(failure);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);
  });

  it("propagates receipt staging failure after entity replacement", async () => {
    const harness = createHarness();

    const failure =
      new Error("Receipt creation failed.");

    harness.create.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);
  });

  it("propagates receipt staging failure after reservation transfer", async () => {
    const harness = createRenameHarness();

    const failure =
      new Error("Receipt creation failed.");

    const original =
      harness.create.getMockImplementation()!;

    harness.create.mockImplementation(
      (ref, document) => {
        if (ref.path === harness.receiptPath) {
          throw failure;
        }

        return original(ref, document);
      },
    );

    await expect(
      harness.executeRename(),
    ).rejects.toBe(failure);

    expect(harness.create)
      .toHaveBeenCalledTimes(2);

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Retry simulation

   Reuses the existing transaction harness while
   resetting its read-before-write guard per attempt.

   No simulated attempt is committed automatically.
========================================================= */

type UpdateRunnerHarness =
  ReturnType<typeof createHarness>;

function installUpdateRetrySimulation(
  harness: UpdateRunnerHarness,
  attempts: number,
  beforeAttempt?: (attempt: number) => void,
) {
  const original =
    harness.runTransaction.getMockImplementation()!;

  const attemptEvents: string[][] = [];

  harness.runTransaction.mockImplementation(
    async (callback) => {
      let result: unknown;

      for (
        let attempt = 0;
        attempt < attempts;
        attempt += 1
      ) {
        beforeAttempt?.(attempt);

        const eventStart =
          harness.events.length;

        try {
          result = await original(callback);
        } finally {
          attemptEvents.push(
            harness.events.slice(eventStart),
          );
        }
      }

      return result;
    },
  );

  return { attemptEvents };
}

/* =========================================================
   Successful transaction retries
========================================================= */

describe("Domain update runner transaction retries", () => {
  it.each([2, 3, 4])(
    "revalidates and stages deterministic updates across %s attempts",
    async (attempts) => {
      const harness = createHarness();

      const simulation =
        installUpdateRetrySimulation(
          harness,
          attempts,
        );

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual(
        expectedResult(),
      );

      expect(harness.handler)
        .toHaveBeenCalledTimes(attempts);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      expect(harness.set)
        .toHaveBeenCalledTimes(attempts);

      expect(harness.create)
        .toHaveBeenCalledTimes(attempts);

      expect(simulation.attemptEvents)
        .toHaveLength(attempts);

      for (
        const events of simulation.attemptEvents
      ) {
        expect(events).toStrictEqual([
          `read:${harness.receiptPath}`,
          `read:${harness.entityPath}`,
          `read:${harness.sourcePath}`,
          `set:${harness.entityPath}`,
          `create:${harness.receiptPath}`,
        ]);
      }

      for (
        const [, document] of harness.set.mock.calls
      ) {
        expect(document).toStrictEqual({
          ...harness.stored.document,
          description: "Updated description",
          version: 2,
          updatedAt: UPDATED_AT,
        });
      }
    },
  );

  it("uses a stable receipt across retries", async () => {
    const harness = createHarness();

    installUpdateRetrySimulation(
      harness,
      3,
    );

    await harness.execute();

    const firstReceipt =
      harness.create.mock.calls[0][1];

    for (
      const [, receipt] of harness.create.mock.calls
    ) {
      expect(receipt)
        .toStrictEqual(firstReceipt);
    }
  });

  it("repeats the complete reservation transfer on retry", async () => {
    const harness = createRenameHarness();

    const simulation =
      installUpdateRetrySimulation(
        harness,
        2,
      );

    await expect(
      harness.executeRename(),
    ).resolves.toStrictEqual(
      expectedResult(),
    );

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    expect(harness.create)
      .toHaveBeenCalledTimes(4);

    expect(harness.remove)
      .toHaveBeenCalledTimes(2);

    expect(harness.set)
      .toHaveBeenCalledTimes(2);

    expect(simulation.attemptEvents[0])
      .toStrictEqual(
        simulation.attemptEvents[1],
      );
  });

  it("revalidates unchanged updates on retry", async () => {
    const harness = createHarness();

    installUpdateRetrySimulation(
      harness,
      2,
    );

    await expect(
      harness.execute({
        ...harness.request,
        payload: {
          ...harness.request.payload,
          changes: {
            description: "Original description",
          },
        },
      }),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: false,
    });

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    expect(harness.get)
      .toHaveBeenCalledTimes(6);

    expect(harness.create)
      .toHaveBeenCalledTimes(2);

    expect(harness.set)
      .not.toHaveBeenCalled();

    expect(harness.remove)
      .not.toHaveBeenCalled();
  });
});

/* =========================================================
   Authoritative state changes during retries
========================================================= */

describe("Domain update runner retry state changes", () => {
  it("rejects a newly stale version during a retry", async () => {
    const harness = createHarness();

    const simulation =
      installUpdateRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            harness.documents.set(
              harness.entityPath,
              {
                ...harness.stored.document,
                version: 2,
                updatedAt: UPDATED_AT,
              },
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    expect(simulation.attemptEvents[1])
      .toStrictEqual([
        `read:${harness.receiptPath}`,
        `read:${harness.entityPath}`,
      ]);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);
  });

  it("rejects a missing target discovered during a retry", async () => {
    const harness = createHarness();

    const simulation =
      installUpdateRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            harness.documents.delete(
              harness.entityPath,
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    expect(simulation.attemptEvents[1])
      .toStrictEqual([
        `read:${harness.receiptPath}`,
        `read:${harness.entityPath}`,
      ]);
  });

  it("rejects a missing reservation discovered during a retry", async () => {
    const harness = createHarness();

    const simulation =
      installUpdateRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            harness.documents.delete(
              harness.sourcePath,
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(simulation.attemptEvents[1])
      .toStrictEqual([
        `read:${harness.receiptPath}`,
        `read:${harness.entityPath}`,
        `read:${harness.sourcePath}`,
      ]);
  });

  it.each([
    "changed",
    "unchanged",
    "rename",
  ] as const)(
    "replays a newly discovered %s receipt during retry",
    async (mode) => {
      const historical =
        await createHistoricalUpdate(mode);

      const harness = createHarness();

      const simulation =
        installUpdateRetrySimulation(
          harness,
          2,
          (attempt) => {
            if (attempt === 1) {
              harness.documents.set(
                harness.receiptPath,
                historical.receipt,
              );

              harness.documents.delete(
                harness.entityPath,
              );

              harness.documents.delete(
                harness.sourcePath,
              );
            }
          },
        );

      await expect(
        harness.execute(historical.request),
      ).resolves.toStrictEqual(
        historical.result,
      );

      expect(harness.handler)
        .toHaveBeenCalledTimes(1);

      expect(simulation.attemptEvents[1])
        .toStrictEqual([
          `read:${harness.receiptPath}`,
        ]);
    },
  );

  it("rejects a conflicting receipt discovered during retry", async () => {
    const historical =
      await createHistoricalUpdate("rename");

    const harness = createHarness();

    const simulation =
      installUpdateRetrySimulation(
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
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(simulation.attemptEvents[1])
      .toStrictEqual([
        `read:${harness.receiptPath}`,
      ]);
  });

  it("rejects a corrupted receipt discovered during retry", async () => {
    const historical =
      await createHistoricalUpdate();

    const harness = createHarness();

    const simulation =
      installUpdateRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            harness.documents.set(
              harness.receiptPath,
              {
                ...historical.receipt,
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

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(simulation.attemptEvents[1])
      .toStrictEqual([
        `read:${harness.receiptPath}`,
      ]);
  });
});

/* =========================================================
   Transaction completion boundaries
========================================================= */

describe("Domain update runner commit boundaries", () => {
  it.each([
    "changed",
    "unchanged",
    "rename",
  ] as const)(
    "does not report %s success when transaction completion fails",
    async (mode) => {
      const historical =
        await createHistoricalUpdate(mode);

      const harness = createHarness();

      const failure =
        new Error("Transaction commit failed.");

      harness.runTransaction.mockImplementationOnce(
        async (callback) => {
          await callback(harness.transaction);

          throw failure;
        },
      );

      await expect(
        harness.execute(historical.request),
      ).rejects.toBe(failure);

      expect(harness.handler)
        .toHaveBeenCalledTimes(1);
    },
  );

  it("does not report replay success when transaction completion fails", async () => {
    const historical =
      await createHistoricalUpdate();

    const harness = createHarness();

    harness.documents.set(
      harness.receiptPath,
      historical.receipt,
    );

    const failure =
      new Error("Replay transaction failed.");

    harness.runTransaction.mockImplementationOnce(
      async (callback) => {
        await callback(harness.transaction);

        throw failure;
      },
    );

    await expect(
      harness.execute(historical.request),
    ).rejects.toBe(failure);

    expect(harness.handler)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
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

    harness.runTransaction.mockImplementationOnce(
      async (callback) => {
        const result =
          await callback(harness.transaction);

        signalCallbackCompleted();

        await commitGate;

        return result;
      },
    );

    let resolved = false;

    const execution =
      harness.execute().then((result) => {
        resolved = true;

        return result;
      });

    try {
      await Promise.race([
        callbackCompleted,
        execution.then(() => {
          throw new Error(
            "Operation resolved before commit.",
          );
        }),
      ]);

      expect(resolved).toBe(false);

      expect(harness.set)
        .toHaveBeenCalledTimes(1);

      expect(harness.create)
        .toHaveBeenCalledTimes(1);
    } finally {
      releaseCommit();
    }

    await expect(execution)
      .resolves.toStrictEqual(
        expectedResult(),
      );

    expect(resolved).toBe(true);
  });

  it("preserves the caller request after transaction failure", async () => {
    const harness = createHarness();

    const original =
      structuredClone(harness.request);

    const failure =
      new Error("Transaction commit failed.");

    harness.runTransaction.mockImplementationOnce(
      async (callback) => {
        await callback(harness.transaction);

        throw failure;
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.request)
      .toStrictEqual(original);
  });
});
