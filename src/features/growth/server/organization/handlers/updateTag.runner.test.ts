import { createHash } from "node:crypto";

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
  handleGrowthUpdateTag,
} from "./updateTag";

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
   Integration constants
========================================================= */

const USER_ID = "user-001";
const ENTITY_ID = "tag-001";
const OPERATION_ID = "operation-001";

const CREATED_AT = "2026-12-13T12:00:00.000Z";
const UPDATED_AT = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.updateTag" as const;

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
    createGrowthTagCandidate(
      {
        userId: USER_ID,
        generatedEntityId: ENTITY_ID,
        timestamp: CREATED_AT,
      },
      {
        name: "Professional development",
        description: "Original description",
        color: "#123456",
      },
    );

  const sourceIdentity =
    deriveGrowthEntityReservationIdentity({
      kind: "tag",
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
    COLLECTIONS.GROWTH_TAGS,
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
    handleGrowthUpdateTag,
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

describe("Tag update runner foundation", () => {
  it("uses the authoritative tag update operation", () => {
    expect(OPERATION).toBe("organization.updateTag");
  });

  it("uses the production tag update handler", () => {
    expect(handleGrowthUpdateTag).toBeTypeOf("function");
  });

  it("constructs the integration harness", () => {
    const harness = createHarness();

    expect(harness).toBeDefined();

    expect(harness.sourceIdentity.scope).toStrictEqual({
      kind: "tag",
    });

    expect(harness.entityPath).toBe(
      [
        COLLECTIONS.USERS,
        USER_ID,
        COLLECTIONS.GROWTH_TAGS,
        ENTITY_ID,
      ].join("/"),
    );

    expect(harness.documents.size).toBe(2);

    expect(
      harness.documents.get(harness.entityPath),
    ).toStrictEqual(harness.stored.document);

    expect(
      harness.documents.get(harness.sourcePath),
    ).toStrictEqual(harness.sourceReservation);

    expect(
      harness.documents.has(harness.receiptPath),
    ).toBe(false);

    for (const field of [
      "kind",
      "order",
      "icon",
      "domainId",
      "categoryId",
    ]) {
      expect(harness.stored.document)
        .not.toHaveProperty(field);
    }

    expect(harness.events).toStrictEqual([]);

    harness.expectNoWrites();
  });

  it("constructs the expected successful update result", () => {
    expect(expectedResult()).toStrictEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });
  });
});

describe("Tag update runner integration", () => {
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

  it("persists the canonical updated tag", async () => {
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

    expect(first.create)
      .toHaveBeenCalledTimes(1);

    expect(second.create)
      .toHaveBeenCalledTimes(1);

    expect(first.create.mock.calls[0][0].path)
      .toBe(first.receiptPath);

    expect(second.create.mock.calls[0][0].path)
      .toBe(second.receiptPath);

    expect(first.create.mock.calls[0][1])
      .toStrictEqual(
        second.create.mock.calls[0][1],
      );

    expect(first.create.mock.calls[0][1])
      .not.toBe(
        second.create.mock.calls[0][1],
      );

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

describe("Tag update runner no-op integration", () => {
  it.each([
    { name: "Professional development" },
    { description: "Original description" },
    { color: "#123456" },
    {
      name: "Professional development",
      description: "Original description",
      color: "#123456",
    },
  ])(
    "returns an unchanged result for %j",
    async (changes) => {
      const harness = createHarness();

      const originalEntity = structuredClone(
        harness.stored.document,
      );

      const originalReservation = structuredClone(
        harness.sourceReservation,
      );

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
          expect.objectContaining({
            id: OPERATION_ID,
            userId: USER_ID,
            operationType: OPERATION,
            schemaVersion: 1,
            requestFingerprint: expect.stringMatching(
              /^[a-f0-9]{64}$/,
            ),
            completedAt: UPDATED_AT,
            result: {
              entityId: ENTITY_ID,
              version: 1,
              changed: false,
            },
          }),
        );

      expect(harness.stored.document)
        .toStrictEqual(originalEntity);

      expect(harness.sourceReservation)
        .toStrictEqual(originalReservation);

      expect(
        harness.documents.get(harness.entityPath),
      ).toStrictEqual(originalEntity);

      expect(
        harness.documents.get(harness.sourcePath),
      ).toStrictEqual(originalReservation);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();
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

const RENAMED_TAG = "Personal development";

function createRenameHarness() {
  const harness = createHarness();

  const destination =
    createGrowthTagCandidate(
      {
        userId: USER_ID,
        generatedEntityId: ENTITY_ID,
        timestamp: CREATED_AT,
      },
      {
        name: RENAMED_TAG,
        description: "Original description",
        color: "#123456",
      },
    );

  const destinationIdentity =
    deriveGrowthEntityReservationIdentity({
      kind: "tag",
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
        name: RENAMED_TAG,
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

describe("Tag update runner reservation transfers", () => {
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

  it("stages the canonical renamed tag", async () => {
    const harness = createRenameHarness();

    await harness.executeRename();

    expect(harness.set)
      .toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          path: harness.entityPath,
        }),
        {
          ...harness.stored.document,
          name: RENAMED_TAG,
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

  it("preserves the tag reservation namespace throughout the transfer", async () => {
    const harness = createRenameHarness();

    expect(harness.sourceIdentity.scope)
      .toStrictEqual({
        kind: "tag",
      });

    expect(harness.destinationIdentity.scope)
      .toStrictEqual({
        kind: "tag",
      });

    await harness.executeRename();

    expect(harness.create.mock.calls[0][1])
      .toMatchObject({
        scope: {
          kind: "tag",
        },
      });

    const persistedTag =
      harness.set.mock.calls[0][1];

    for (const field of [
      "kind",
      "order",
      "icon",
      "domainId",
      "categoryId",
    ]) {
      expect(persistedTag)
        .not.toHaveProperty(field);
    }
  });

  it("uses distinct canonical reservation identities for a normalized rename", async () => {
    const harness = createRenameHarness();

    expect(harness.destinationIdentity.normalizedName)
      .toBe("personal development");

    expect(harness.sourceIdentity.normalizedName)
      .toBe("professional development");

    expect(harness.destinationId)
      .not.toBe(harness.sourceId);

    expect(harness.destinationPath)
      .not.toBe(harness.sourcePath);

    expect(
      harness.documents.has(harness.destinationPath),
    ).toBe(false);

    await harness.executeRename();

    expect(harness.create.mock.calls[0][0].path)
      .toBe(harness.destinationPath);

    expect(harness.remove.mock.calls[0][0].path)
      .toBe(harness.sourcePath);

    expect(harness.create.mock.calls[0][1])
      .toMatchObject({
        id: harness.destinationId,
        userId: USER_ID,
        entityId: ENTITY_ID,
        normalizedName: "personal development",
        scope: {
          kind: "tag",
        },
        createdAt: UPDATED_AT,
      });

    expect(harness.create)
      .toHaveBeenCalledTimes(2);

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.update)
      .not.toHaveBeenCalled();
  });
});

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

describe("Tag update runner receipt persistence", () => {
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
        .toStrictEqual({
          id: OPERATION_ID,
          userId: USER_ID,
          operationType: OPERATION,
          schemaVersion: 1,
          requestFingerprint: expect.stringMatching(
            /^[a-f0-9]{64}$/,
          ),
          completedAt: UPDATED_AT,
          result: historical.result,
        });

      expect(historical.receipt)
        .not.toHaveProperty("operationId");

      expect(historical.receipt.result)
        .toStrictEqual({
          entityId: ENTITY_ID,
          version: mode === "unchanged" ? 1 : 2,
          changed: mode !== "unchanged",
        });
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

    expect(first.receipt)
      .not.toBe(second.receipt);

    expect(first.request)
      .toStrictEqual(second.request);

    expect(first.result)
      .toStrictEqual(second.result);

    expect(first.receipt.requestFingerprint)
      .toBe(second.receipt.requestFingerprint);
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

describe("Tag update runner receipt replay", () => {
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

  it("replays the same historical receipt repeatedly without mutation", async () => {
    const historical =
      await createHistoricalUpdate("rename");

    const harness = createRenameHarness();

    harness.documents.set(
      harness.receiptPath,
      historical.receipt,
    );

    const originalDocuments =
      structuredClone(harness.documents);

    const results = [];

    for (let attempt = 0; attempt < 3; attempt++) {
      results.push(
        await harness.execute(historical.request),
      );
    }

    expect(results).toStrictEqual([
      historical.result,
      historical.result,
      historical.result,
    ]);

    expect(harness.handler)
      .not.toHaveBeenCalled();

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(3);

    expect(harness.get)
      .toHaveBeenCalledTimes(3);

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.receiptPath}`,
      `read:${harness.receiptPath}`,
    ]);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    harness.expectNoWrites();
  });

  it("replays a historical rename with only the receipt remaining", async () => {
    const historical =
      await createHistoricalUpdate("rename");

    const harness = createRenameHarness();

    harness.documents.clear();

    harness.documents.set(
      harness.receiptPath,
      historical.receipt,
    );

    const originalDocuments =
      structuredClone(harness.documents);

    await expect(
      harness.execute(historical.request),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expect(harness.handler)
      .not.toHaveBeenCalled();

    expect(harness.get)
      .toHaveBeenCalledTimes(1);

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
    ]);

    expect(harness.documents.size)
      .toBe(1);

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("isolates returned historical results from the persisted receipt", async () => {
    const historical =
      await createHistoricalUpdate();

    const harness = createHarness();

    harness.documents.set(
      harness.receiptPath,
      historical.receipt,
    );

    const originalReceipt =
      structuredClone(historical.receipt);

    const first =
      await harness.execute(historical.request);

    const second =
      await harness.execute(historical.request);

    expect(first)
      .toStrictEqual(historical.result);

    expect(second)
      .toStrictEqual(historical.result);

    expect(first)
      .not.toBe(second);

    expect(first)
      .not.toBe(historical.receipt.result);

    expect(second)
      .not.toBe(historical.receipt.result);

    expect(historical.receipt)
      .toStrictEqual(originalReceipt);

    expect(
      harness.documents.get(harness.receiptPath),
    ).toStrictEqual(originalReceipt);

    expect(harness.handler)
      .not.toHaveBeenCalled();

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.receiptPath}`,
    ]);

    harness.expectNoWrites();
  });
});

describe("Tag update runner operation ID conflicts", () => {
  it.each([
    {
      changes: {
        description: "Different description",
      },
    },
    {
      changes: {
        name: "Different tag",
      },
    },
    {
      changes: {
        color: "#654321",
      },
    },
    {
      expectedVersion: 2,
    },
    {
      entityId: "different-tag",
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

      const originalDocuments =
        structuredClone(harness.documents);

      const originalReceipt =
        structuredClone(historical.receipt);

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

      expect(harness.events).toStrictEqual([
        `read:${harness.receiptPath}`,
      ]);

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      expect(historical.receipt)
        .toStrictEqual(originalReceipt);

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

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

  it("preserves successful original request replay after an operation ID conflict", async () => {
    const historical =
      await createHistoricalUpdate("rename");

    const harness = createRenameHarness();

    harness.documents.set(
      harness.receiptPath,
      historical.receipt,
    );

    const originalDocuments =
      structuredClone(harness.documents);

    const conflictingRequest = {
      ...historical.request,
      payload: {
        ...historical.request.payload,
        changes: {
          name: "Conflicting tag name",
        },
      },
    };

    await expect(
      harness.execute(conflictingRequest),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    harness.expectNoWrites();

    await expect(
      harness.execute(historical.request),
    ).resolves.toStrictEqual(
      historical.result,
    );

    expect(harness.handler)
      .not.toHaveBeenCalled();

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(2);

    expect(harness.get)
      .toHaveBeenCalledTimes(2);

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.receiptPath}`,
    ]);

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("rejects conflicting requests when only the historical receipt remains", async () => {
    const historical =
      await createHistoricalUpdate("unchanged");

    const harness = createHarness();

    harness.documents.clear();

    harness.documents.set(
      harness.receiptPath,
      historical.receipt,
    );

    const originalDocuments =
      structuredClone(harness.documents);

    await expect(
      harness.execute(harness.request),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(harness.handler)
      .not.toHaveBeenCalled();

    expect(harness.get)
      .toHaveBeenCalledTimes(1);

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
    ]);

    expect(harness.documents.size)
      .toBe(1);

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });
});

describe("Tag update runner historical receipt integrity", () => {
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
    { id: "different-operation" },
    { id: "" },
    { schemaVersion: 999 },
    { requestFingerprint: "" },
    { requestFingerprint: "g".repeat(64) },
    {
      result: {
        entityId: ENTITY_ID,
        version: 1.5,
        changed: true,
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

      const originalDocuments =
        structuredClone(harness.documents);

      const originalReceipt =
        structuredClone(historical.receipt);

      const originalRequest =
        structuredClone(historical.request);

      await expect(
        harness.execute(historical.request),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.get)
        .toHaveBeenCalledTimes(1);

      expect(harness.events).toStrictEqual([
        `read:${harness.receiptPath}`,
      ]);

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(historical.receipt)
        .toStrictEqual(originalReceipt);

      expect(historical.request)
        .toStrictEqual(originalRequest);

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

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
    ]);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(true);

    expect(harness.documents.get(harness.receiptPath))
      .toBeUndefined();

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });
});

describe("Tag update runner target failures", () => {
  it("propagates a missing target failure", async () => {
    const harness = createHarness();

    harness.documents.delete(harness.entityPath);

    const originalDocuments =
      structuredClone(harness.documents);

    const originalRequest =
      structuredClone(harness.request);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(harness.get)
      .toHaveBeenCalledTimes(2);

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
    ]);

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.request)
      .toStrictEqual(originalRequest);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);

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

      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(harness.request);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(harness.get)
        .toHaveBeenCalledTimes(2);

      expect(harness.events).toStrictEqual([
        `read:${harness.receiptPath}`,
        `read:${harness.entityPath}`,
      ]);

      expect(harness.handler)
        .toHaveBeenCalledTimes(1);

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(harness.request)
        .toStrictEqual(originalRequest);

      expect(harness.documents.has(harness.receiptPath))
        .toBe(false);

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

    const originalDocuments =
      structuredClone(harness.documents);

    const originalRequest =
      structuredClone(harness.request);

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

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
    ]);

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.request)
      .toStrictEqual(originalRequest);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);

    harness.expectNoWrites();
  });

  it.each([
    { userId: "another-user" },
    { id: "different-tag" },
    { normalizedName: "incorrect-name" },
    { version: 0 },
    { version: 1.5 },
    { schemaVersion: 999 },
    { createdAt: "invalid" },
    { updatedAt: "invalid" },
    { archivedAt: "invalid" },
    { color: "invalid-color" },
    { kind: "tag" },
    { order: 4 },
    { icon: "book" },
    { domainId: "domain-001" },
    { categoryId: "category-001" },
    { description: 123 },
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

      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(harness.request);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.get)
        .toHaveBeenCalledTimes(2);

      expect(harness.events).toStrictEqual([
        `read:${harness.receiptPath}`,
        `read:${harness.entityPath}`,
      ]);

      expect(harness.handler)
        .toHaveBeenCalledTimes(1);

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(harness.request)
        .toStrictEqual(originalRequest);

      expect(harness.documents.has(harness.receiptPath))
        .toBe(false);

      harness.expectNoWrites();
    },
  );
});

describe("Tag update runner reservation failures", () => {
  it("rejects a missing source reservation", async () => {
    const harness = createHarness();

    harness.documents.delete(harness.sourcePath);

    const originalDocuments =
      structuredClone(harness.documents);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.get)
      .toHaveBeenCalledTimes(3);

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.sourcePath}`,
    ]);

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it.each([
    { entityId: "different-tag" },
    { userId: "another-user" },
    { normalizedName: "incorrect-name" },
    { createdAt: "invalid" },
    { id: "incorrect-reservation" },
    { entityId: "" },
    { userId: "" },
    { normalizedName: "" },
    { scope: { kind: "domain" } },
    { scope: "tag" },
    { unexpectedField: true },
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

      const originalDocuments =
        structuredClone(harness.documents);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.get)
        .toHaveBeenCalledTimes(3);

      expect(harness.events).toStrictEqual([
        `read:${harness.receiptPath}`,
        `read:${harness.entityPath}`,
        `read:${harness.sourcePath}`,
      ]);

      expect(harness.handler)
        .toHaveBeenCalledTimes(1);

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(harness.documents.has(harness.receiptPath))
        .toBe(false);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();
    },
  );

  it("rejects an occupied destination without creating a receipt", async () => {
    const harness = createRenameHarness();

    const holderId = "tag-002";

    const holder = createGrowthTagCandidate(
      {
        userId: USER_ID,
        generatedEntityId: holderId,
        timestamp: CREATED_AT,
      },
      {
        name: RENAMED_TAG,
      },
    );

    const holderPath = [
      COLLECTIONS.USERS,
      USER_ID,
      COLLECTIONS.GROWTH_TAGS,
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

    const originalDocuments =
      structuredClone(harness.documents);

    const originalRequest =
      structuredClone(harness.renameRequest);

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

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.renameRequest)
      .toStrictEqual(originalRequest);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("rejects a destination reservation with an incorrect scope", async () => {
    const harness = createRenameHarness();

    harness.documents.set(
      harness.destinationPath,
      {
        id: harness.destinationId,
        userId: USER_ID,
        entityId: "tag-002",
        scope: {
          kind: "domain",
        },
        normalizedName:
          harness.destinationIdentity.normalizedName,
        createdAt: CREATED_AT,
      },
    );

    const originalDocuments =
      structuredClone(harness.documents);

    await expect(
      harness.executeRename(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.sourcePath}`,
      `read:${harness.destinationPath}`,
    ]);

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);

    harness.expectNoWrites();
  });

  it("rejects a destination reservation referencing a missing holder", async () => {
    const harness = createRenameHarness();

    const holderId = "missing-tag";

    const holderPath = [
      COLLECTIONS.USERS,
      USER_ID,
      COLLECTIONS.GROWTH_TAGS,
      holderId,
    ].join("/");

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

    expect(harness.documents.has(holderPath))
      .toBe(false);

    const originalDocuments =
      structuredClone(harness.documents);

    await expect(
      harness.executeRename(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.sourcePath}`,
      `read:${harness.destinationPath}`,
      `read:${holderPath}`,
    ]);

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);

    harness.expectNoWrites();
  });

  it("rejects a destination reservation incorrectly owned by the target tag", async () => {
    const harness = createRenameHarness();

    harness.documents.set(
      harness.destinationPath,
      {
        id: harness.destinationId,
        userId: USER_ID,
        entityId: ENTITY_ID,
        scope: harness.destinationIdentity.scope,
        normalizedName:
          harness.destinationIdentity.normalizedName,
        createdAt: CREATED_AT,
      },
    );

    const originalDocuments =
      structuredClone(harness.documents);

    await expect(
      harness.executeRename(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });
});

describe("Tag update runner read failures", () => {
  it.each([1, 2, 3, 4])(
    "propagates infrastructure failure at read %s",
    async (failureIndex) => {
      const harness = createRenameHarness();

      const failure =
        new Error("Firestore read failed.");

      const original =
        harness.get.getMockImplementation()!;

      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(harness.renameRequest);

      const expectedReadPaths = [
        harness.receiptPath,
        harness.entityPath,
        harness.sourcePath,
        harness.destinationPath,
      ];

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

      expect(
        harness.get.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual(
        expectedReadPaths.slice(0, failureIndex),
      );

      expect(harness.events).toStrictEqual(
        expectedReadPaths
          .slice(0, failureIndex - 1)
          .map((path) => `read:${path}`),
      );

      expect(harness.handler)
        .toHaveBeenCalledTimes(
          failureIndex === 1 ? 0 : 1,
        );

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(harness.renameRequest)
        .toStrictEqual(originalRequest);

      expect(harness.documents.has(harness.receiptPath))
        .toBe(false);

      harness.expectNoWrites();
    },
  );

  it("does not execute the handler when receipt loading fails", async () => {
    const harness = createHarness();

    const failure =
      new Error("Receipt loading failed.");

    const originalDocuments =
      structuredClone(harness.documents);

    const originalRequest =
      structuredClone(harness.request);

    harness.get.mockRejectedValueOnce(failure);

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.handler)
      .not.toHaveBeenCalled();

    expect(harness.get)
      .toHaveBeenCalledTimes(1);

    expect(
      harness.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.receiptPath,
    ]);

    expect(harness.events).toStrictEqual([]);

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.request)
      .toStrictEqual(originalRequest);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);

    harness.expectNoWrites();
  });

  it("propagates infrastructure failure while loading a destination reservation holder", async () => {
    const harness = createRenameHarness();

    const holderId = "tag-002";

    const holder = createGrowthTagCandidate(
      {
        userId: USER_ID,
        generatedEntityId: holderId,
        timestamp: CREATED_AT,
      },
      {
        name: RENAMED_TAG,
      },
    );

    const holderPath = [
      COLLECTIONS.USERS,
      USER_ID,
      COLLECTIONS.GROWTH_TAGS,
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

    const originalDocuments =
      structuredClone(harness.documents);

    const originalRequest =
      structuredClone(harness.renameRequest);

    const failure =
      new Error("Reservation holder read failed.");

    const original =
      harness.get.getMockImplementation()!;

    harness.get.mockImplementation(
      async (ref) => {
        if (ref.path === holderPath) {
          throw failure;
        }

        return original(ref);
      },
    );

    await expect(
      harness.executeRename(),
    ).rejects.toBe(failure);

    expect(harness.get)
      .toHaveBeenCalledTimes(5);

    expect(
      harness.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.receiptPath,
      harness.entityPath,
      harness.sourcePath,
      harness.destinationPath,
      holderPath,
    ]);

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.sourcePath}`,
      `read:${harness.destinationPath}`,
    ]);

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.renameRequest)
      .toStrictEqual(originalRequest);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);

    harness.expectNoWrites();
  });
});

describe("Tag update runner write failures", () => {
  it("does not stage a receipt when entity replacement fails", async () => {
    const harness = createHarness();

    const failure =
      new Error("Entity replacement failed.");

    harness.set.mockImplementationOnce(() => {
      throw failure;
    });

    const originalDocuments =
      structuredClone(harness.documents);

    const originalRequest =
      structuredClone(harness.request);

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.create)
      .not.toHaveBeenCalled();

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.sourcePath}`,
    ]);

    expect(
      harness.create.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
    ]);

    expect(
      harness.remove.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
    ]);

    expect(
      harness.set.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.entityPath,
    ]);

    expect(harness.get)
      .toHaveBeenCalledTimes(3);

    expect(harness.update)
      .not.toHaveBeenCalled();

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.request)
      .toStrictEqual(originalRequest);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);
  });

  it("does not continue when destination creation fails", async () => {
    const harness = createRenameHarness();

    const failure =
      new Error("Reservation creation failed.");

    harness.create.mockImplementationOnce(() => {
      throw failure;
    });

    const originalDocuments =
      structuredClone(harness.documents);

    const originalRequest =
      structuredClone(harness.renameRequest);

    await expect(
      harness.executeRename(),
    ).rejects.toBe(failure);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.remove)
      .not.toHaveBeenCalled();

    expect(harness.set)
      .not.toHaveBeenCalled();

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.sourcePath}`,
      `read:${harness.destinationPath}`,
    ]);

    expect(
      harness.create.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.destinationPath,
    ]);

    expect(
      harness.remove.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
    ]);

    expect(
      harness.set.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
    ]);

    expect(harness.get)
      .toHaveBeenCalledTimes(4);

    expect(harness.update)
      .not.toHaveBeenCalled();

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.renameRequest)
      .toStrictEqual(originalRequest);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);
  });

  it("does not stage the entity or receipt when source deletion fails", async () => {
    const harness = createRenameHarness();

    const failure =
      new Error("Reservation deletion failed.");

    harness.remove.mockImplementationOnce(() => {
      throw failure;
    });

    const originalDocuments =
      structuredClone(harness.documents);

    const originalRequest =
      structuredClone(harness.renameRequest);

    await expect(
      harness.executeRename(),
    ).rejects.toBe(failure);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .not.toHaveBeenCalled();

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.sourcePath}`,
      `read:${harness.destinationPath}`,
      `create:${harness.destinationPath}`,
    ]);

    expect(
      harness.create.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.destinationPath,
    ]);

    expect(
      harness.remove.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.sourcePath,
    ]);

    expect(
      harness.set.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
    ]);

    expect(harness.get)
      .toHaveBeenCalledTimes(4);

    expect(harness.update)
      .not.toHaveBeenCalled();

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.renameRequest)
      .toStrictEqual(originalRequest);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);
  });

  it("does not stage a receipt when renamed entity replacement fails", async () => {
    const harness = createRenameHarness();

    const failure =
      new Error("Renamed entity replacement failed.");

    harness.set.mockImplementationOnce(() => {
      throw failure;
    });

    const originalDocuments =
      structuredClone(harness.documents);

    const originalRequest =
      structuredClone(harness.renameRequest);

    await expect(
      harness.executeRename(),
    ).rejects.toBe(failure);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.sourcePath}`,
      `read:${harness.destinationPath}`,
      `create:${harness.destinationPath}`,
      `delete:${harness.sourcePath}`,
    ]);

    expect(
      harness.create.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.destinationPath,
    ]);

    expect(
      harness.remove.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.sourcePath,
    ]);

    expect(
      harness.set.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.entityPath,
    ]);

    expect(harness.get)
      .toHaveBeenCalledTimes(4);

    expect(harness.update)
      .not.toHaveBeenCalled();

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.renameRequest)
      .toStrictEqual(originalRequest);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);
  });

  it("propagates receipt staging failure after entity replacement", async () => {
    const harness = createHarness();

    const failure =
      new Error("Receipt creation failed.");

    harness.create.mockImplementationOnce(() => {
      throw failure;
    });

    const originalDocuments =
      structuredClone(harness.documents);

    const originalRequest =
      structuredClone(harness.request);

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.sourcePath}`,
      `set:${harness.entityPath}`,
    ]);

    expect(
      harness.create.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.receiptPath,
    ]);

    expect(
      harness.remove.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
    ]);

    expect(
      harness.set.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.entityPath,
    ]);

    expect(harness.get)
      .toHaveBeenCalledTimes(3);

    expect(harness.update)
      .not.toHaveBeenCalled();

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.request)
      .toStrictEqual(originalRequest);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);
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

    const originalDocuments =
      structuredClone(harness.documents);

    const originalRequest =
      structuredClone(harness.renameRequest);

    await expect(
      harness.executeRename(),
    ).rejects.toBe(failure);

    expect(harness.create)
      .toHaveBeenCalledTimes(2);

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.sourcePath}`,
      `read:${harness.destinationPath}`,
      `create:${harness.destinationPath}`,
      `delete:${harness.sourcePath}`,
      `set:${harness.entityPath}`,
    ]);

    expect(
      harness.create.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.destinationPath,
      harness.receiptPath,
    ]);

    expect(
      harness.remove.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.sourcePath,
    ]);

    expect(
      harness.set.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.entityPath,
    ]);

    expect(harness.get)
      .toHaveBeenCalledTimes(4);

    expect(harness.update)
      .not.toHaveBeenCalled();

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(harness.renameRequest)
      .toStrictEqual(originalRequest);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);
  });

  it("propagates receipt staging failure during a no-op update", async () => {
    const harness = createHarness();

    const request = {
      ...harness.request,
      payload: {
        ...harness.request.payload,
        changes: {
          description: "Original description",
        },
      },
    };

    const originalDocuments =
      structuredClone(harness.documents);

    const originalRequest =
      structuredClone(request);

    const failure =
      new Error("No-op receipt creation failed.");

    harness.create.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.execute(request),
    ).rejects.toBe(failure);

    expect(harness.events).toStrictEqual([
      `read:${harness.receiptPath}`,
      `read:${harness.entityPath}`,
      `read:${harness.sourcePath}`,
    ]);

    expect(harness.get)
      .toHaveBeenCalledTimes(3);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(
      harness.create.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.receiptPath,
    ]);

    expect(harness.set)
      .not.toHaveBeenCalled();

    expect(harness.update)
      .not.toHaveBeenCalled();

    expect(harness.remove)
      .not.toHaveBeenCalled();

    expect(harness.handler)
      .toHaveBeenCalledTimes(1);

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.documents)
      .toStrictEqual(originalDocuments);

    expect(request)
      .toStrictEqual(originalRequest);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);
  });
});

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

describe("Tag update runner transaction retries", () => {
  it.each([2, 3, 4])(
    "revalidates and stages deterministic updates across %s attempts",
    async (attempts) => {
      const harness = createHarness();

      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(harness.request);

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

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.get)
        .toHaveBeenCalledTimes(attempts * 3);

      expect(harness.update)
        .not.toHaveBeenCalled();

      expect(harness.remove)
        .not.toHaveBeenCalled();

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(harness.request)
        .toStrictEqual(originalRequest);

      expect(harness.documents.has(harness.receiptPath))
        .toBe(false);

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

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual(expectedResult());

    expect(harness.create)
      .toHaveBeenCalledTimes(3);

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    const firstReceipt =
      harness.create.mock.calls[0][1];

    expect(firstReceipt).toStrictEqual({
      id: OPERATION_ID,
      userId: USER_ID,
      operationType: OPERATION,
      schemaVersion: 1,
      requestFingerprint:
        expect.stringMatching(/^[a-f0-9]{64}$/),
      completedAt: UPDATED_AT,
      result: expectedResult(),
    });

    for (
      const [, receipt] of harness.create.mock.calls
    ) {
      expect(receipt)
        .toStrictEqual(firstReceipt);
    }
  });

  it.each([2, 3, 4])(
    "repeats the complete reservation transfer across %s attempts",
    async (attempts) => {
      const harness = createRenameHarness();

      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(harness.renameRequest);

      const simulation =
        installUpdateRetrySimulation(
          harness,
          attempts,
        );

      await expect(
        harness.executeRename(),
      ).resolves.toStrictEqual(
        expectedResult(),
      );

      expect(harness.handler)
        .toHaveBeenCalledTimes(attempts);

      expect(harness.create)
        .toHaveBeenCalledTimes(attempts * 2);

      expect(harness.remove)
        .toHaveBeenCalledTimes(attempts);

      expect(harness.set)
        .toHaveBeenCalledTimes(attempts);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.get)
        .toHaveBeenCalledTimes(attempts * 4);

      expect(harness.update)
        .not.toHaveBeenCalled();

      expect(simulation.attemptEvents)
        .toHaveLength(attempts);

      for (const events of simulation.attemptEvents) {
        expect(events).toStrictEqual([
          `read:${harness.receiptPath}`,
          `read:${harness.entityPath}`,
          `read:${harness.sourcePath}`,
          `read:${harness.destinationPath}`,
          `create:${harness.destinationPath}`,
          `delete:${harness.sourcePath}`,
          `set:${harness.entityPath}`,
          `create:${harness.receiptPath}`,
        ]);
      }

      const destinationWrites =
        harness.create.mock.calls.filter(
          ([ref]) => ref.path === harness.destinationPath,
        );

      const receiptWrites =
        harness.create.mock.calls.filter(
          ([ref]) => ref.path === harness.receiptPath,
        );

      expect(destinationWrites)
        .toHaveLength(attempts);

      expect(receiptWrites)
        .toHaveLength(attempts);

      for (const [, document] of destinationWrites) {
        expect(document).toStrictEqual({
          id: harness.destinationId,
          userId: USER_ID,
          entityId: ENTITY_ID,
          scope: harness.destinationIdentity.scope,
          normalizedName:
            harness.destinationIdentity.normalizedName,
          createdAt: UPDATED_AT,
        });
      }

      for (const [, receipt] of receiptWrites) {
        expect(receipt)
          .toStrictEqual(receiptWrites[0][1]);
      }

      for (const [, document] of harness.set.mock.calls) {
        expect(document).toStrictEqual({
          ...harness.stored.document,
          name: RENAMED_TAG,
          normalizedName:
            harness.destinationIdentity.normalizedName,
          version: 2,
          updatedAt: UPDATED_AT,
        });
      }

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(harness.renameRequest)
        .toStrictEqual(originalRequest);

      expect(harness.documents.has(harness.receiptPath))
        .toBe(false);
    },
  );

  it.each([2, 3, 4])(
    "revalidates unchanged updates across %s attempts",
    async (attempts) => {
      const harness = createHarness();

      const originalDocuments =
        structuredClone(harness.documents);

      const request = {
        ...harness.request,
        payload: {
          ...harness.request.payload,
          changes: {
            description: "Original description",
          },
        },
      };

      const originalRequest =
        structuredClone(request);

      const simulation =
        installUpdateRetrySimulation(
          harness,
          attempts,
        );

      await expect(
        harness.execute(request),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 1,
        changed: false,
      });

      expect(harness.handler)
        .toHaveBeenCalledTimes(attempts);

      expect(harness.get)
        .toHaveBeenCalledTimes(attempts * 3);

      expect(harness.create)
        .toHaveBeenCalledTimes(attempts);

      expect(harness.set)
        .not.toHaveBeenCalled();

      expect(harness.remove)
        .not.toHaveBeenCalled();

      expect(harness.update)
        .not.toHaveBeenCalled();

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(simulation.attemptEvents)
        .toHaveLength(attempts);

      for (const events of simulation.attemptEvents) {
        expect(events).toStrictEqual([
          `read:${harness.receiptPath}`,
          `read:${harness.entityPath}`,
          `read:${harness.sourcePath}`,
          `create:${harness.receiptPath}`,
        ]);
      }

      const firstReceipt =
        harness.create.mock.calls[0][1];

      expect(firstReceipt).toStrictEqual({
        id: OPERATION_ID,
        userId: USER_ID,
        operationType: OPERATION,
        schemaVersion: 1,
        requestFingerprint:
          expect.stringMatching(/^[a-f0-9]{64}$/),
        completedAt: UPDATED_AT,
        result: {
          entityId: ENTITY_ID,
          version: 1,
          changed: false,
        },
      });

      for (const [ref, receipt] of harness.create.mock.calls) {
        expect(ref.path)
          .toBe(harness.receiptPath);

        expect(receipt)
          .toStrictEqual(firstReceipt);
      }

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(request)
        .toStrictEqual(originalRequest);

      expect(harness.documents.has(harness.receiptPath))
        .toBe(false);
    },
  );
});

describe("Tag update runner retry state changes", () => {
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

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(simulation.attemptEvents)
      .toHaveLength(2);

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

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(simulation.attemptEvents)
      .toHaveLength(2);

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

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(simulation.attemptEvents)
      .toHaveLength(2);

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

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(simulation.attemptEvents)
        .toHaveLength(2);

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

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(simulation.attemptEvents)
      .toHaveLength(2);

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

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();

    expect(harness.runTransaction)
      .toHaveBeenCalledTimes(1);

    expect(simulation.attemptEvents)
      .toHaveLength(2);

    expect(simulation.attemptEvents[1])
      .toStrictEqual([
        `read:${harness.receiptPath}`,
      ]);
  });

  it("rejects a target archived during a retry without a version change", async () => {
    const harness = createHarness();

    const archivedDocument = {
      ...harness.stored.document,
      archivedAt: UPDATED_AT,
      updatedAt: UPDATED_AT,
    };

    const simulation =
      installUpdateRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            harness.documents.set(
              harness.entityPath,
              archivedDocument,
            );
          }
        },
      );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    expect(simulation.attemptEvents[1])
      .toStrictEqual([
        `read:${harness.receiptPath}`,
        `read:${harness.entityPath}`,
      ]);

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.documents.get(harness.entityPath))
      .toStrictEqual(archivedDocument);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();
  });

  it.each([
    { entityId: "another-tag" },
    { userId: "another-user" },
    { scope: { kind: "domain" } },
  ])(
    "rejects source reservation corruption introduced during retry: %j",
    async (changes) => {
      const harness = createHarness();

      const corruptedReservation = {
        ...harness.sourceReservation,
        ...changes,
      };

      const originalRequest =
        structuredClone(harness.request);

      const simulation =
        installUpdateRetrySimulation(
          harness,
          2,
          (attempt) => {
            if (attempt === 1) {
              harness.documents.set(
                harness.sourcePath,
                corruptedReservation,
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

      expect(harness.handler)
        .toHaveBeenCalledTimes(2);

      expect(harness.set)
        .toHaveBeenCalledTimes(1);

      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(harness.remove)
        .not.toHaveBeenCalled();

      expect(harness.update)
        .not.toHaveBeenCalled();

      expect(harness.documents.get(harness.sourcePath))
        .toStrictEqual(corruptedReservation);

      expect(harness.documents.get(harness.entityPath))
        .toStrictEqual(harness.stored.document);

      expect(harness.documents.has(harness.receiptPath))
        .toBe(false);

      expect(harness.request)
        .toStrictEqual(originalRequest);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();
    },
  );

  it("rejects a destination occupied between retry attempts", async () => {
    const harness = createRenameHarness();

    const holderId = "tag-002";

    const holder = createGrowthTagCandidate(
      {
        userId: USER_ID,
        generatedEntityId: holderId,
        timestamp: CREATED_AT,
      },
      {
        name: RENAMED_TAG,
      },
    );

    const holderPath = [
      COLLECTIONS.USERS,
      USER_ID,
      COLLECTIONS.GROWTH_TAGS,
      holderId,
    ].join("/");

    const destinationReservation = {
      id: harness.destinationId,
      userId: USER_ID,
      entityId: holderId,
      scope: harness.destinationIdentity.scope,
      normalizedName:
        harness.destinationIdentity.normalizedName,
      createdAt: UPDATED_AT,
    };

    const originalRequest =
      structuredClone(harness.renameRequest);

    const simulation =
      installUpdateRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            harness.documents.set(
              holderPath,
              holder.document,
            );

            harness.documents.set(
              harness.destinationPath,
              destinationReservation,
            );
          }
        },
      );

    await expect(
      harness.executeRename(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(simulation.attemptEvents[0])
      .toStrictEqual([
        `read:${harness.receiptPath}`,
        `read:${harness.entityPath}`,
        `read:${harness.sourcePath}`,
        `read:${harness.destinationPath}`,
        `create:${harness.destinationPath}`,
        `delete:${harness.sourcePath}`,
        `set:${harness.entityPath}`,
        `create:${harness.receiptPath}`,
      ]);

    expect(simulation.attemptEvents[1])
      .toStrictEqual([
        `read:${harness.receiptPath}`,
        `read:${harness.entityPath}`,
        `read:${harness.sourcePath}`,
        `read:${harness.destinationPath}`,
        `read:${holderPath}`,
      ]);

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    expect(harness.create)
      .toHaveBeenCalledTimes(2);

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.update)
      .not.toHaveBeenCalled();

    expect(harness.documents.get(holderPath))
      .toStrictEqual(holder.document);

    expect(harness.documents.get(harness.destinationPath))
      .toStrictEqual(destinationReservation);

    expect(harness.documents.get(harness.sourcePath))
      .toStrictEqual(harness.sourceReservation);

    expect(harness.documents.get(harness.entityPath))
      .toStrictEqual(harness.stored.document);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);

    expect(harness.renameRequest)
      .toStrictEqual(originalRequest);

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();
  });

  it("rejects a stale no-op request after an intervening update", async () => {
    const harness = createHarness();

    const request = {
      ...harness.request,
      payload: {
        ...harness.request.payload,
        changes: {
          description: "Original description",
        },
      },
    };

    const originalRequest =
      structuredClone(request);

    const concurrentDocument = {
      ...harness.stored.document,
      description: "Concurrent description",
      version: 2,
      updatedAt: UPDATED_AT,
    };

    const simulation =
      installUpdateRetrySimulation(
        harness,
        2,
        (attempt) => {
          if (attempt === 1) {
            harness.documents.set(
              harness.entityPath,
              concurrentDocument,
            );
          }
        },
      );

    await expect(
      harness.execute(request),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    expect(simulation.attemptEvents[0])
      .toStrictEqual([
        `read:${harness.receiptPath}`,
        `read:${harness.entityPath}`,
        `read:${harness.sourcePath}`,
        `create:${harness.receiptPath}`,
      ]);

    expect(simulation.attemptEvents[1])
      .toStrictEqual([
        `read:${harness.receiptPath}`,
        `read:${harness.entityPath}`,
      ]);

    expect(harness.handler)
      .toHaveBeenCalledTimes(2);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .not.toHaveBeenCalled();

    expect(harness.remove)
      .not.toHaveBeenCalled();

    expect(harness.update)
      .not.toHaveBeenCalled();

    expect(harness.documents.get(harness.entityPath))
      .toStrictEqual(concurrentDocument);

    expect(harness.documents.get(harness.sourcePath))
      .toStrictEqual(harness.sourceReservation);

    expect(harness.documents.has(harness.receiptPath))
      .toBe(false);

    expect(request)
      .toStrictEqual(originalRequest);

    expect(harness.createTimestamp)
      .toHaveBeenCalledTimes(1);

    expect(harness.generateEntityId)
      .not.toHaveBeenCalled();
  });
});

describe("Tag update runner commit boundaries", () => {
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

      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(historical.request);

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

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      const receiptWrites =
        harness.create.mock.calls.filter(
          ([ref]) => ref.path === harness.receiptPath,
        );

      expect(receiptWrites)
        .toHaveLength(1);

      expect(receiptWrites[0][1])
        .toStrictEqual(historical.receipt);

      expect(harness.set)
        .toHaveBeenCalledTimes(
          mode === "unchanged" ? 0 : 1,
        );

      expect(harness.remove)
        .toHaveBeenCalledTimes(
          mode === "rename" ? 1 : 0,
        );

      expect(harness.create)
        .toHaveBeenCalledTimes(
          mode === "rename" ? 2 : 1,
        );

      expect(harness.update)
        .not.toHaveBeenCalled();

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(historical.request)
        .toStrictEqual(originalRequest);

      expect(harness.documents.has(harness.receiptPath))
        .toBe(false);
    },
  );

  it.each([
    "changed",
    "unchanged",
    "rename",
  ] as const)(
    "does not report %s replay success when transaction completion fails",
    async (mode) => {
      const historical =
        await createHistoricalUpdate(mode);

      const harness = createHarness();

      harness.documents.set(
        harness.receiptPath,
        historical.receipt,
      );

      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(historical.request);

      const failure =
        new Error("Replay transaction failed.");

      harness.runTransaction.mockImplementationOnce(
        async (callback) => {
          const result =
            await callback(harness.transaction);

          expect(result)
            .toStrictEqual(historical.result);

          throw failure;
        },
      );

      await expect(
        harness.execute(historical.request),
      ).rejects.toBe(failure);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.events).toStrictEqual([
        `read:${harness.receiptPath}`,
      ]);

      expect(harness.get)
        .toHaveBeenCalledTimes(1);

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(historical.request)
        .toStrictEqual(originalRequest);

      harness.expectNoWrites();
    },
  );

  it.each([
    { mode: "changed", replay: false },
    { mode: "unchanged", replay: false },
    { mode: "rename", replay: false },
    { mode: "changed", replay: true },
    { mode: "unchanged", replay: true },
    { mode: "rename", replay: true },
  ] as const)(
    "waits for outer transaction completion: %j",
    async ({ mode, replay }) => {
      const historical =
        await createHistoricalUpdate(mode);

      const harness = createHarness();

      if (replay) {
        harness.documents.set(
          harness.receiptPath,
          historical.receipt,
        );
      }

      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(historical.request);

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
        harness.execute(historical.request).then(
          (result) => {
            resolved = true;

            return result;
          },
        );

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

        expect(harness.handler)
          .toHaveBeenCalledTimes(
            replay ? 0 : 1,
          );

        expect(harness.set)
          .toHaveBeenCalledTimes(
            replay || mode === "unchanged"
              ? 0
              : 1,
          );

        expect(harness.create)
          .toHaveBeenCalledTimes(
            replay
              ? 0
              : mode === "rename"
                ? 2
                : 1,
          );

        expect(harness.remove)
          .toHaveBeenCalledTimes(
            !replay && mode === "rename"
              ? 1
              : 0,
          );

        expect(harness.update)
          .not.toHaveBeenCalled();

        expect(harness.generateEntityId)
          .not.toHaveBeenCalled();

        if (replay) {
          expect(harness.events).toStrictEqual([
            `read:${harness.receiptPath}`,
          ]);

          harness.expectNoWrites();
        } else {
          const receiptWrites =
            harness.create.mock.calls.filter(
              ([ref]) => ref.path === harness.receiptPath,
            );

          expect(receiptWrites)
            .toHaveLength(1);

          expect(receiptWrites[0][1])
            .toStrictEqual(historical.receipt);
        }

        expect(harness.documents)
          .toStrictEqual(originalDocuments);
      } finally {
        releaseCommit();
      }

      await expect(execution)
        .resolves.toStrictEqual(historical.result);

      expect(resolved).toBe(true);

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(historical.request)
        .toStrictEqual(originalRequest);

      expect(harness.documents)
        .toStrictEqual(originalDocuments);
    },
  );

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

/* =========================================================
   Tag-specific request validation
========================================================= */

describe("Tag update runner request validation", () => {
  it.each([
    { label: "empty changes", changes: {} },
    { label: "undefined changes", changes: undefined },
    { label: "null changes", changes: null },
    { label: "array changes", changes: [] },
    { label: "string changes", changes: "invalid" },

    { label: "undefined-only changes", changes: {
      name: undefined,
      description: undefined,
      color: undefined,
    } },

    { label: "empty name", changes: { name: "" } },
    { label: "whitespace name", changes: { name: "   " } },
    { label: "null name", changes: { name: null } },
    { label: "numeric name", changes: { name: 123 } },
    { label: "object name", changes: { name: {} } },

    { label: "numeric description", changes: { description: 123 } },
    { label: "array description", changes: { description: [] } },
    { label: "object description", changes: { description: {} } },

    { label: "invalid color", changes: { color: "invalid" } },
    { label: "numeric color", changes: { color: 123 } },
    { label: "object color", changes: { color: {} } },

    { label: "unsupported icon", changes: { icon: "book" } },
    { label: "unsupported icon removal", changes: { icon: null } },
    { label: "unsupported order", changes: { order: 2 } },
    { label: "unsupported kind", changes: { kind: "tag" } },
    { label: "unsupported domain", changes: { domainId: "domain-001" } },
    { label: "unsupported category", changes: { categoryId: "category-001" } },

    { label: "immutable identifier", changes: { id: ENTITY_ID } },
    { label: "immutable owner", changes: { userId: USER_ID } },
    { label: "controlled version", changes: { version: 2 } },
    { label: "controlled schema version", changes: { schemaVersion: 1 } },
    { label: "controlled normalized name", changes: { normalizedName: "tag" } },
    { label: "immutable creation timestamp", changes: { createdAt: CREATED_AT } },
    { label: "controlled update timestamp", changes: { updatedAt: UPDATED_AT } },
    { label: "controlled archive timestamp", changes: { archivedAt: UPDATED_AT } },

    { label: "valid change with unknown field", changes: {
      description: "Valid description",
      unexpectedField: true,
    } },
  ])("rejects $label before transaction execution", async ({ changes }) => {
    const harness = createHarness();

    const request = {
      ...harness.request,
      payload: {
        ...harness.request.payload,
        changes,
      },
    };

    const originalRequest = structuredClone(request);
    const originalDocuments = structuredClone(harness.documents);

    await expect(
      harness.execute(request),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.runTransaction).not.toHaveBeenCalled();
    expect(harness.handler).not.toHaveBeenCalled();
    expect(harness.createTimestamp).not.toHaveBeenCalled();
    expect(harness.generateEntityId).not.toHaveBeenCalled();
    expect(harness.get).not.toHaveBeenCalled();

    harness.expectNoWrites();

    expect(harness.events).toStrictEqual([]);
    expect(harness.documents).toStrictEqual(originalDocuments);
    expect(harness.request).toStrictEqual(createRequest());
    expect(request).toStrictEqual(originalRequest);
    expect(harness.documents.has(harness.receiptPath)).toBe(false);
  });
});

/* =========================================================
   Independent request fingerprint verification

   Expected canonical representations are constructed
   explicitly without invoking production fingerprint
   or request preparation utilities.
========================================================= */

function hashExpectedTagUpdatePayload(
  canonicalPayload: string,
): string {
  const canonical =
    '{"fingerprintVersion":1,' +
    '"operationType":"organization.updateTag",' +
    '"payload":' +
    canonicalPayload +
    "}";

  return createHash("sha256")
    .update(canonical, "utf8")
    .digest("hex");
}

describe("Tag update runner independent fingerprints", () => {
  it.each([
    {
      mode: "changed",
      canonicalPayload:
        '{"changes":{"description":"Updated description"},' +
        '"entityId":"tag-001","expectedVersion":1}',
    },
    {
      mode: "unchanged",
      canonicalPayload:
        '{"changes":{"description":"Original description"},' +
        '"entityId":"tag-001","expectedVersion":1}',
    },
    {
      mode: "rename",
      canonicalPayload:
        '{"changes":{"name":"Personal development"},' +
        '"entityId":"tag-001","expectedVersion":1}',
    },
  ] as const)(
    "persists the independently calculated $mode fingerprint",
    async ({ mode, canonicalPayload }) => {
      const historical =
        await createHistoricalUpdate(mode);

      expect(historical.receipt.requestFingerprint)
        .toBe(
          hashExpectedTagUpdatePayload(canonicalPayload),
        );
    },
  );

  it.each([
    {
      label: "description removal",
      changes: { description: null },
      canonicalChanges: '{"description":null}',
    },
    {
      label: "color removal",
      changes: { color: null },
      canonicalChanges: '{"color":null}',
    },
    {
      label: "multiple removals",
      changes: {
        description: null,
        color: null,
      },
      canonicalChanges:
        '{"color":null,"description":null}',
    },
    {
      label: "multiple editable fields",
      changes: {
        name: "Personal development",
        description: "New description",
        color: "#654321",
      },
      canonicalChanges:
        '{"color":"#654321",' +
        '"description":"New description",' +
        '"name":"Personal development"}',
    },
    {
      label: "Unicode description",
      changes: {
        description: "Éducation 🎸",
      },
      canonicalChanges:
        '{"description":"Éducation 🎸"}',
    },
    {
      label: "escaped JSON delimiters",
      changes: {
        description: 'Learn "guitar" \\ practice',
      },
      canonicalChanges:
        '{"description":"Learn \\"guitar\\" \\\\ practice"}',
    },
  ])(
    "persists the correct fingerprint for $label",
    async ({ changes, canonicalChanges }) => {
      const harness = createHarness();

      const request = {
        ...harness.request,
        payload: {
          ...harness.request.payload,
          changes,
        },
      };

      const originalRequest =
        structuredClone(request);

      await expect(
        harness.execute(request),
      ).resolves.toStrictEqual(expectedResult());

      const receiptWrites =
        harness.create.mock.calls.filter(
          ([ref]) => ref.path === harness.receiptPath,
        );

      expect(receiptWrites).toHaveLength(1);

      expect(receiptWrites[0][1])
        .toMatchObject({
          requestFingerprint:
            hashExpectedTagUpdatePayload(
              '{"changes":' +
              canonicalChanges +
              ',"entityId":"tag-001",' +
              '"expectedVersion":1}',
            ),
        });

      expect(request)
        .toStrictEqual(originalRequest);
    },
  );

  it("ignores request and nested property ordering", async () => {
    const first = createHarness();
    const second = createHarness();

    const firstRequest = {
      ...first.request,
      payload: {
        entityId: ENTITY_ID,
        expectedVersion: 1,
        changes: {
          description: "New description",
          color: "#654321",
        },
      },
    };

    const secondRequest = {
      operationType: OPERATION,
      payload: {
        changes: {
          color: "#654321",
          description: "New description",
        },
        expectedVersion: 1,
        entityId: ENTITY_ID,
      },
      operationId: OPERATION_ID,
    };

    await first.execute(firstRequest);
    await second.execute(secondRequest);

    const expected =
      hashExpectedTagUpdatePayload(
        '{"changes":{"color":"#654321",' +
        '"description":"New description"},' +
        '"entityId":"tag-001","expectedVersion":1}',
      );

    expect(first.create.mock.calls[0][1])
      .toMatchObject({
        requestFingerprint: expected,
      });

    expect(second.create.mock.calls[0][1])
      .toMatchObject({
        requestFingerprint: expected,
      });
  });

  it("omits explicitly undefined optional fields", async () => {
    const first = createHarness();
    const second = createHarness();

    await first.execute();

    await second.execute({
      ...second.request,
      payload: {
        ...second.request.payload,
        changes: {
          description: "Updated description",
          name: undefined,
          color: undefined,
        },
      },
    });

    const expected =
      hashExpectedTagUpdatePayload(
        '{"changes":{"description":"Updated description"},' +
        '"entityId":"tag-001","expectedVersion":1}',
      );

    expect(first.create.mock.calls[0][1])
      .toMatchObject({
        requestFingerprint: expected,
      });

    expect(second.create.mock.calls[0][1])
      .toMatchObject({
        requestFingerprint: expected,
      });
  });

  it("distinguishes explicit removal from omitted fields", async () => {
    const first = createHarness();
    const second = createHarness();

    await first.execute();

    await second.execute({
      ...second.request,
      payload: {
        ...second.request.payload,
        changes: {
          description: "Updated description",
          color: null,
        },
      },
    });

    const firstExpected =
      hashExpectedTagUpdatePayload(
        '{"changes":{"description":"Updated description"},' +
        '"entityId":"tag-001","expectedVersion":1}',
      );

    const secondExpected =
      hashExpectedTagUpdatePayload(
        '{"changes":{"color":null,' +
        '"description":"Updated description"},' +
        '"entityId":"tag-001","expectedVersion":1}',
      );

    expect(firstExpected)
      .not.toBe(secondExpected);

    expect(first.create.mock.calls[0][1])
      .toMatchObject({
        requestFingerprint: firstExpected,
      });

    expect(second.create.mock.calls[0][1])
      .toMatchObject({
        requestFingerprint: secondExpected,
      });
  });

  it("excludes the operation identifier from the fingerprint", async () => {
    const first = createHarness();
    const second = createHarness();

    const alternateOperationId =
      "operation-002";

    await first.execute();

    await second.execute({
      ...second.request,
      operationId: alternateOperationId,
    });

    const expected =
      hashExpectedTagUpdatePayload(
        '{"changes":{"description":"Updated description"},' +
        '"entityId":"tag-001","expectedVersion":1}',
      );

    expect(first.create.mock.calls[0][1])
      .toMatchObject({
        id: OPERATION_ID,
        requestFingerprint: expected,
      });

    expect(second.create.mock.calls[0][1])
      .toMatchObject({
        id: alternateOperationId,
        requestFingerprint: expected,
      });
  });
});

/* =========================================================
   Historical receipt semantic integrity

   Structurally valid results must also agree with the
   original authoritative mutation request.
========================================================= */

describe("Tag update runner historical result semantics", () => {
  it.each([
    {
      label: "unexpected entity identifier",
      changes: { entityId: "tag-002" },
    },
    {
      label: "changed result preserving original version",
      changes: { version: 1, changed: true },
    },
    {
      label: "changed result skipping a version",
      changes: { version: 3, changed: true },
    },
    {
      label: "changed result with distant version",
      changes: { version: 100, changed: true },
    },
    {
      label: "unchanged result incrementing version",
      changes: { version: 2, changed: false },
    },
    {
      label: "unchanged result skipping versions",
      changes: { version: 3, changed: false },
    },
    {
      label: "unchanged result with distant version",
      changes: { version: 100, changed: false },
    },
  ])(
    "rejects a historical receipt containing $label",
    async ({ changes }) => {
      const historical =
        await createHistoricalUpdate("changed");

      const harness = createHarness();

      const corruptedReceipt = {
        ...historical.receipt,
        result: {
          ...historical.result,
          ...changes,
        },
      };

      harness.documents.set(
        harness.receiptPath,
        corruptedReceipt,
      );

      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(historical.request);

      await expect(
        harness.execute(historical.request),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.events).toStrictEqual([
        `read:${harness.receiptPath}`,
      ]);

      expect(harness.get)
        .toHaveBeenCalledTimes(1);

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(historical.request)
        .toStrictEqual(originalRequest);

      expect(harness.documents.get(harness.receiptPath))
        .toStrictEqual(corruptedReceipt);
    },
  );

  it.each([
    {
      label: "unexpected entity identifier",
      changes: { entityId: "tag-002" },
    },
    {
      label: "unchanged result with incremented version",
      changes: { version: 2 },
    },
    {
      label: "unchanged result with distant version",
      changes: { version: 100 },
    },
    {
      label: "changed result with original version",
      changes: { changed: true },
    },
  ])(
    "rejects a historical no-op receipt containing $label",
    async ({ changes }) => {
      const historical =
        await createHistoricalUpdate("unchanged");

      const harness = createHarness();

      const corruptedReceipt = {
        ...historical.receipt,
        result: {
          ...historical.result,
          ...changes,
        },
      };

      harness.documents.set(
        harness.receiptPath,
        corruptedReceipt,
      );

      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(historical.request);

      await expect(
        harness.execute(historical.request),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.events).toStrictEqual([
        `read:${harness.receiptPath}`,
      ]);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(historical.request)
        .toStrictEqual(originalRequest);
    },
  );

  it.each([
    {
      label: "unexpected entity identifier",
      changes: { entityId: "tag-002" },
    },
    {
      label: "changed result with original version",
      changes: { version: 1 },
    },
    {
      label: "changed result with skipped version",
      changes: { version: 3 },
    },
    {
      label: "unchanged result with incremented version",
      changes: { changed: false },
    },
  ])(
    "rejects a historical rename receipt containing $label",
    async ({ changes }) => {
      const historical =
        await createHistoricalUpdate("rename");

      const harness = createHarness();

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

      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(historical.request);

      await expect(
        harness.execute(historical.request),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.events).toStrictEqual([
        `read:${harness.receiptPath}`,
      ]);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(historical.request)
        .toStrictEqual(originalRequest);
    },
  );

  it.each([
    { mode: "changed", currentVersion: 10 },
    { mode: "changed", currentVersion: 100 },
    { mode: "changed", currentVersion: 1000 },
    { mode: "unchanged", currentVersion: 10 },
    { mode: "unchanged", currentVersion: 100 },
    { mode: "unchanged", currentVersion: 1000 },
    { mode: "rename", currentVersion: 10 },
    { mode: "rename", currentVersion: 100 },
    { mode: "rename", currentVersion: 1000 },
  ] as const)(
    "preserves $mode historical results at current version $currentVersion",
    async ({ mode, currentVersion }) => {
      const historical =
        await createHistoricalUpdate(mode);

      const harness = createHarness();

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          version: currentVersion,
          updatedAt: UPDATED_AT,
        },
      );

      harness.documents.set(
        harness.receiptPath,
        historical.receipt,
      );

      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(historical.request);

      await expect(
        harness.execute(historical.request),
      ).resolves.toStrictEqual(historical.result);

      expect(harness.events).toStrictEqual([
        `read:${harness.receiptPath}`,
      ]);

      expect(harness.get)
        .toHaveBeenCalledTimes(1);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      harness.expectNoWrites();

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(historical.request)
        .toStrictEqual(originalRequest);
    },
  );
});

/* =========================================================
   Replay allocation behavior
========================================================= */

describe("Tag update runner replay allocation", () => {
  it.each([
    { mode: "changed", timestamp: "2026-12-16T12:00:00.000Z" },
    { mode: "changed", timestamp: "2027-01-01T00:00:00.000Z" },
    { mode: "changed", timestamp: "2028-01-01T00:00:00.000Z" },
    { mode: "unchanged", timestamp: "2026-12-16T12:00:00.000Z" },
    { mode: "unchanged", timestamp: "2027-01-01T00:00:00.000Z" },
    { mode: "unchanged", timestamp: "2028-01-01T00:00:00.000Z" },
    { mode: "rename", timestamp: "2026-12-16T12:00:00.000Z" },
    { mode: "rename", timestamp: "2027-01-01T00:00:00.000Z" },
    { mode: "rename", timestamp: "2028-01-01T00:00:00.000Z" },
  ] as const)(
    "preserves $mode historical results with allocation timestamp $timestamp",
    async ({ mode, timestamp }) => {
      const historical =
        await createHistoricalUpdate(mode);

      const harness = createHarness();

      harness.documents.set(
        harness.receiptPath,
        historical.receipt,
      );

      harness.createTimestamp
        .mockReturnValue(timestamp);

      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(historical.request);

      const originalReceipt =
        structuredClone(historical.receipt);

      await expect(
        harness.execute(historical.request),
      ).resolves.toStrictEqual(historical.result);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.get)
        .toHaveBeenCalledTimes(1);

      expect(harness.events).toStrictEqual([
        `read:${harness.receiptPath}`,
      ]);

      harness.expectNoWrites();

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(historical.request)
        .toStrictEqual(originalRequest);

      expect(historical.receipt)
        .toStrictEqual(originalReceipt);

      expect(harness.documents.get(harness.receiptPath))
        .toMatchObject({
          completedAt: UPDATED_AT,
          result: historical.result,
        });
    },
  );

  it.each([
    "changed",
    "unchanged",
    "rename",
  ] as const)(
    "allocates one timestamp across repeated %s replay attempts",
    async (mode) => {
      const historical =
        await createHistoricalUpdate(mode);

      const harness = createHarness();

      harness.documents.set(
        harness.receiptPath,
        historical.receipt,
      );

      harness.createTimestamp.mockReturnValue(
        "2027-01-01T00:00:00.000Z",
      );

      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(historical.request);

      const { attemptEvents } =
        installUpdateRetrySimulation(
          harness,
          4,
        );

      await expect(
        harness.execute(historical.request),
      ).resolves.toStrictEqual(historical.result);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);

      expect(harness.handler)
        .not.toHaveBeenCalled();

      expect(harness.get)
        .toHaveBeenCalledTimes(4);

      expect(attemptEvents).toStrictEqual(
        Array.from(
          { length: 4 },
          () => [`read:${harness.receiptPath}`],
        ),
      );

      harness.expectNoWrites();

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(historical.request)
        .toStrictEqual(originalRequest);

      expect(harness.documents.get(harness.receiptPath))
        .toMatchObject({
          completedAt: UPDATED_AT,
          result: historical.result,
        });
    },
  );
});
