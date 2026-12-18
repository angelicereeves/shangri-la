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
  handleGrowthMoveSubcategory,
} from "./moveSubcategory";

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

const SOURCE_DOMAIN_ID = "domain-source";
const DESTINATION_DOMAIN_ID = "domain-destination";

const SOURCE_CATEGORY_ID = "category-source";
const DESTINATION_CATEGORY_ID = "category-destination";

const ENTITY_ID = "subcategory-001";
const OPERATION_ID = "operation-001";

const CREATED_AT = "2026-12-13T12:00:00.000Z";
const UPDATED_AT = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.moveSubcategory" as const;

type ExecutionContext =
  GrowthOrganizationExecutionContext<typeof OPERATION>;

type Payload =
  ExecutionContext["request"]["payload"];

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
   Authoritative subcategory movement fixture
========================================================= */

function createHarness(
  options: {
    userId?: string;
    entityId?: string;
    operationId?: string;
    sameDomain?: boolean;
    timestamp?: string;
    payload?: Partial<Payload>;
  } = {},
) {
  const userId = options.userId ?? USER_ID;
  const entityId = options.entityId ?? ENTITY_ID;
  const operationId = options.operationId ?? OPERATION_ID;

  const sourceDomainId = SOURCE_DOMAIN_ID;

  const destinationDomainId = options.sameDomain
    ? SOURCE_DOMAIN_ID
    : DESTINATION_DOMAIN_ID;

  const sourceCategoryId = SOURCE_CATEGORY_ID;
  const destinationCategoryId = DESTINATION_CATEGORY_ID;

  const sourceDomain = createGrowthDomainCandidate(
    {
      userId,
      generatedEntityId: sourceDomainId,
      timestamp: CREATED_AT,
    },
    {
      name: "Professional development",
      order: 0,
    },
  );

  const destinationDomain = options.sameDomain
    ? sourceDomain
    : createGrowthDomainCandidate(
        {
          userId,
          generatedEntityId: destinationDomainId,
          timestamp: CREATED_AT,
        },
        {
          name: "Personal development",
          order: 1,
        },
      );

  const sourceCategory = createGrowthCategoryCandidate(
    {
      userId,
      generatedEntityId: sourceCategoryId,
      timestamp: CREATED_AT,
    },
    {
      domainId: sourceDomainId,
      name: "Software development",
      order: 2,
    },
  );

  const destinationCategory =
    createGrowthCategoryCandidate(
      {
        userId,
        generatedEntityId: destinationCategoryId,
        timestamp: CREATED_AT,
      },
      {
        domainId: destinationDomainId,
        name: "Creative development",
        order: 3,
      },
    );

  const stored = createGrowthSubcategoryCandidate(
    {
      userId,
      generatedEntityId: entityId,
      timestamp: CREATED_AT,
    },
    {
      categoryId: sourceCategoryId,
      name: "Frontend development",
      description: "Original description",
      color: "#123456",
      icon: "code",
      order: 4,
    },
  );

  const sourceIdentity =
    deriveGrowthEntityReservationIdentity({
      kind: "subcategory",
      entity: stored.entity,
    });

  const destinationIdentity =
    deriveGrowthEntityReservationIdentity({
      kind: "subcategory",
      entity: {
        ...stored.entity,
        categoryId: destinationCategoryId,
      },
    });

  const sourceReservationId =
    deriveGrowthOrganizationNameReservationId(
      sourceIdentity,
    );

  const destinationReservationId =
    deriveGrowthOrganizationNameReservationId(
      destinationIdentity,
    );

  const userPath =
    `${COLLECTIONS.USERS}/${userId}`;

  const entityPath =
    `${userPath}/${COLLECTIONS.GROWTH_CATEGORIES}/${entityId}`;

  const sourceCategoryPath =
    `${userPath}/${COLLECTIONS.GROWTH_CATEGORIES}/${sourceCategoryId}`;

  const destinationCategoryPath =
    `${userPath}/${COLLECTIONS.GROWTH_CATEGORIES}/${destinationCategoryId}`;

  const sourceDomainPath =
    `${userPath}/${COLLECTIONS.GROWTH_DOMAINS}/${sourceDomainId}`;

  const destinationDomainPath =
    `${userPath}/${COLLECTIONS.GROWTH_DOMAINS}/${destinationDomainId}`;

  const sourceReservationPath =
    `${userPath}/${COLLECTIONS.GROWTH_UNIQUE_KEYS}/${sourceReservationId}`;

  const destinationReservationPath =
    `${userPath}/${COLLECTIONS.GROWTH_UNIQUE_KEYS}/${destinationReservationId}`;

  const sourceReservation = {
    id: sourceReservationId,
    userId,
    entityId,
    scope: sourceIdentity.scope,
    normalizedName: sourceIdentity.normalizedName,
    createdAt: CREATED_AT,
  };

  const documents =
    new Map<string, Record<string, unknown>>([
      [
        entityPath,
        structuredClone(stored.document),
      ],
      [
        sourceCategoryPath,
        structuredClone(sourceCategory.document),
      ],
      [
        destinationCategoryPath,
        structuredClone(destinationCategory.document),
      ],
      [
        sourceDomainPath,
        structuredClone(sourceDomain.document),
      ],
      [
        destinationDomainPath,
        structuredClone(destinationDomain.document),
      ],
      [
        sourceReservationPath,
        structuredClone(sourceReservation),
      ],
    ]);

  const events: string[] = [];

  const get = vi.fn(
    async (ref: DocumentReference) => {
      events.push(`get:${ref.path}`);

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
    (ref: DocumentReference, document: unknown) => {
      void document;
      events.push(`create:${ref.path}`);
    },
  );

  const set = vi.fn(
    (ref: DocumentReference, document: unknown) => {
      void document;
      events.push(`set:${ref.path}`);
    },
  );

  const update = vi.fn(
    (ref: DocumentReference, document: unknown) => {
      void document;
      events.push(`update:${ref.path}`);
    },
  );

  const remove = vi.fn(
    (ref: DocumentReference) => {
      events.push(`delete:${ref.path}`);
    },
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
    timestamp: options.timestamp ?? UPDATED_AT,

    request: {
      operationId,
      operationType: OPERATION,

      payload: {
        entityId,
        expectedVersion: 1,
        categoryId: destinationCategoryId,
        ...options.payload,
      },
    },
  };

  function execute() {
    return handleGrowthMoveSubcategory(context);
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
    operationId,
    sourceDomainId,
    destinationDomainId,
    sourceCategoryId,
    destinationCategoryId,
    sourceDomain,
    destinationDomain,
    sourceCategory,
    destinationCategory,
    stored,
    sourceIdentity,
    destinationIdentity,
    sourceReservation,
    sourceReservationId,
    destinationReservationId,
    entityPath,
    sourceCategoryPath,
    destinationCategoryPath,
    sourceDomainPath,
    destinationDomainPath,
    sourceReservationPath,
    destinationReservationPath,
    documents,
    events,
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
   Authoritative subcategory movement runner harness
========================================================= */

import {
  runGrowthOrganizationTransaction,
} from "../transactionRunner";

function createRunnerHarness(
  options: Parameters<typeof createHarness>[0] = {},
) {
  const harness = createHarness(options);

  const events = harness.events;

  let writesStarted = false;

  const originalGet =
    harness.get.getMockImplementation()!;

  const originalCreate =
    harness.create.getMockImplementation()!;

  const originalSet =
    harness.set.getMockImplementation()!;

  const originalUpdate =
    harness.update.getMockImplementation()!;

  const originalRemove =
    harness.remove.getMockImplementation()!;

  harness.get.mockImplementation(
    async (ref) => {
      if (writesStarted) {
        throw new Error(
          "Read attempted after writes started.",
        );
      }

      return originalGet(ref);
    },
  );

  harness.create.mockImplementation(
    (ref, document) => {
      writesStarted = true;

      return originalCreate(ref, document);
    },
  );

  harness.set.mockImplementation(
    (ref, document) => {
      writesStarted = true;

      return originalSet(ref, document);
    },
  );

  harness.update.mockImplementation(
    (ref, document) => {
      writesStarted = true;

      return originalUpdate(ref, document);
    },
  );

  harness.remove.mockImplementation(
    (ref) => {
      writesStarted = true;

      return originalRemove(ref);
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
    () => options.timestamp ?? UPDATED_AT,
  );

  const generateEntityId = vi.fn(
    () => "unexpected-generated-id",
  );

  const handler = vi.fn(
    handleGrowthMoveSubcategory,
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
   Runner fixture verification
========================================================= */

describe(
  "Subcategory movement runner fixture",
  () => {
    it.each([false, true])(
      "constructs the authoritative hierarchy (sameDomain=%s)",
      (sameDomain) => {
        const harness = createRunnerHarness({
          sameDomain,
        });

        expect(harness.documents.size)
          .toBe(sameDomain ? 5 : 6);

        expect(
          harness.documents.get(
            harness.entityPath,
          ),
        ).toStrictEqual(
          harness.stored.document,
        );

        expect(
          harness.documents.get(
            harness.sourceCategoryPath,
          ),
        ).toStrictEqual(
          harness.sourceCategory.document,
        );

        expect(
          harness.documents.get(
            harness.destinationCategoryPath,
          ),
        ).toStrictEqual(
          harness.destinationCategory.document,
        );

        expect(
          harness.documents.get(
            harness.sourceDomainPath,
          ),
        ).toStrictEqual(
          harness.sourceDomain.document,
        );

        expect(
          harness.documents.get(
            harness.destinationDomainPath,
          ),
        ).toStrictEqual(
          harness.destinationDomain.document,
        );

        expect(
          harness.documents.get(
            harness.sourceReservationPath,
          ),
        ).toStrictEqual(
          harness.sourceReservation,
        );

        expect(
          harness.documents.has(
            harness.destinationReservationPath,
          ),
        ).toBe(false);

        if (sameDomain) {
          expect(harness.sourceDomainId)
            .toBe(harness.destinationDomainId);
        } else {
          expect(harness.sourceDomainId)
            .not.toBe(harness.destinationDomainId);
        }

        expect(harness.sourceCategoryId)
          .not.toBe(harness.destinationCategoryId);

        expect(harness.sourceReservationId)
          .not.toBe(harness.destinationReservationId);

        expect(harness.events)
          .toStrictEqual([]);

        expect(harness.get)
          .not.toHaveBeenCalled();

        expect(harness.handler)
          .not.toHaveBeenCalled();

        expect(harness.runTransaction)
          .not.toHaveBeenCalled();

        expect(harness.createTimestamp)
          .not.toHaveBeenCalled();

        expect(harness.generateEntityId)
          .not.toHaveBeenCalled();

        harness.expectNoWrites();
      },
    );

    it("constructs the default movement request", () => {
      const harness = createRunnerHarness();

      expect(harness.request)
        .toStrictEqual({
          operationId: OPERATION_ID,
          operationType: OPERATION,
          payload: {
            entityId: ENTITY_ID,
            expectedVersion: 1,
            categoryId: DESTINATION_CATEGORY_ID,
          },
        });
    });

    it("supports alternative authoritative execution identifiers", () => {
      const harness = createRunnerHarness({
        userId: "alternative-user",
        entityId: "alternative-subcategory",
        operationId: "alternative-operation",
      });

      expect(harness.userId)
        .toBe("alternative-user");

      expect(harness.entityId)
        .toBe("alternative-subcategory");

      expect(harness.request.operationId)
        .toBe("alternative-operation");

      expect(harness.request.payload.entityId)
        .toBe("alternative-subcategory");

      expect(harness.entityPath)
        .toBe(
          `${COLLECTIONS.USERS}/alternative-user/${COLLECTIONS.GROWTH_CATEGORIES}/alternative-subcategory`,
        );

      expect(harness.sourceReservation.entityId)
        .toBe("alternative-subcategory");

      expect(harness.sourceReservation.userId)
        .toBe("alternative-user");
    });

    it("supports a same-parent movement request", () => {
      const harness = createRunnerHarness({
        payload: {
          categoryId: SOURCE_CATEGORY_ID,
        },
      });

      expect(harness.request.payload)
        .toStrictEqual({
          entityId: ENTITY_ID,
          expectedVersion: 1,
          categoryId: SOURCE_CATEGORY_ID,
        });
    });

    it("isolates independent runner fixtures", () => {
      const first = createRunnerHarness();
      const second = createRunnerHarness();

      expect(first.documents)
        .toStrictEqual(second.documents);

      expect(first.documents)
        .not.toBe(second.documents);

      expect(first.request)
        .not.toBe(second.request);

      expect(first.request.payload)
        .not.toBe(second.request.payload);

      expect(first.transaction)
        .not.toBe(second.transaction);

      expect(first.database)
        .not.toBe(second.database);

      expect(first.events)
        .not.toBe(second.events);

      first.documents.delete(first.entityPath);

      expect(second.documents.has(second.entityPath))
        .toBe(true);
    });

    it("supports a server-controlled timestamp", () => {
      const harness = createRunnerHarness({
        timestamp: CREATED_AT,
      });

      expect(harness.createTimestamp())
        .toBe(CREATED_AT);

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(harness.runTransaction)
        .not.toHaveBeenCalled();
    });
  },
);

/* =========================================================
   Runner transaction safeguards
========================================================= */

describe.each([false, true])(
  "Subcategory movement runner transaction safeguards (sameDomain=%s)",
  (sameDomain) => {
    it.each([
      "create",
      "set",
      "update",
      "delete",
    ] as const)(
      "rejects reads following a staged %s",
      async (method) => {
        const harness = createRunnerHarness({
          sameDomain,
        });

        const originalDocuments =
          structuredClone(harness.documents);

        const ref = reference(
          harness.entityPath,
        ) as unknown as DocumentReference;

        const document =
          structuredClone(harness.stored.document);

        await harness.runTransaction(
          async () => {
            const snapshot =
              await harness.get(ref);

            expect(snapshot.exists)
              .toBe(true);

            expect(snapshot.data())
              .toStrictEqual(document);

            switch (method) {
              case "create":
                harness.create(ref, document);
                break;

              case "set":
                harness.set(ref, document);
                break;

              case "update":
                harness.update(ref, document);
                break;

              case "delete":
                harness.remove(ref);
                break;
            }

            await expect(
              harness.get(ref),
            ).rejects.toThrow(
              "Read attempted after writes started.",
            );
          },
        );

        expect(harness.events)
          .toStrictEqual([
            `get:${harness.entityPath}`,
            `${method}:${harness.entityPath}`,
          ]);

        expect(harness.get)
          .toHaveBeenCalledTimes(2);

        expect(harness.create)
          .toHaveBeenCalledTimes(
            method === "create" ? 1 : 0,
          );

        expect(harness.set)
          .toHaveBeenCalledTimes(
            method === "set" ? 1 : 0,
          );

        expect(harness.update)
          .toHaveBeenCalledTimes(
            method === "update" ? 1 : 0,
          );

        expect(harness.remove)
          .toHaveBeenCalledTimes(
            method === "delete" ? 1 : 0,
          );

        expect(harness.documents)
          .toStrictEqual(originalDocuments);

        expect(harness.handler)
          .not.toHaveBeenCalled();

        expect(harness.createTimestamp)
          .not.toHaveBeenCalled();

        expect(harness.generateEntityId)
          .not.toHaveBeenCalled();
      },
    );

    it.each([
      "create",
      "set",
      "update",
      "delete",
    ] as const)(
      "resets the read safeguard after a previous %s",
      async (method) => {
        const harness = createRunnerHarness({
          sameDomain,
        });

        const originalDocuments =
          structuredClone(harness.documents);

        const ref = reference(
          harness.entityPath,
        ) as unknown as DocumentReference;

        const document =
          structuredClone(harness.stored.document);

        await harness.runTransaction(
          async () => {
            await harness.get(ref);

            switch (method) {
              case "create":
                harness.create(ref, document);
                break;

              case "set":
                harness.set(ref, document);
                break;

              case "update":
                harness.update(ref, document);
                break;

              case "delete":
                harness.remove(ref);
                break;
            }
          },
        );

        await harness.runTransaction(
          async () => {
            const snapshot =
              await harness.get(ref);

            expect(snapshot.exists)
              .toBe(true);

            expect(snapshot.data())
              .toStrictEqual(document);
          },
        );

        expect(harness.runTransaction)
          .toHaveBeenCalledTimes(2);

        expect(harness.get)
          .toHaveBeenCalledTimes(2);

        expect(harness.events)
          .toStrictEqual([
            `get:${harness.entityPath}`,
            `${method}:${harness.entityPath}`,
            `get:${harness.entityPath}`,
          ]);

        expect(harness.documents)
          .toStrictEqual(originalDocuments);

        expect(harness.handler)
          .not.toHaveBeenCalled();
      },
    );

    it("returns independent authoritative document snapshots", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      const originalDocuments =
        structuredClone(harness.documents);

      const ref = reference(
        harness.entityPath,
      ) as unknown as DocumentReference;

      await harness.runTransaction(
        async () => {
          const first =
            await harness.get(ref);

          const firstData = first.data()!;

          firstData.name = "Modified snapshot";
          firstData.version = 100;

          const second =
            await harness.get(ref);

          expect(second.data())
            .toStrictEqual(
              harness.stored.document,
            );

          expect(first.data())
            .toStrictEqual(
              harness.stored.document,
            );

          expect(firstData)
            .not.toBe(second.data());
        },
      );

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(harness.events)
        .toStrictEqual([
          `get:${harness.entityPath}`,
          `get:${harness.entityPath}`,
        ]);

      harness.expectNoWrites();
    });

    it("isolates transaction ordering between independent harnesses", async () => {
      const first = createRunnerHarness({
        sameDomain,
      });

      const second = createRunnerHarness({
        sameDomain,
      });

      const firstRef = reference(
        first.entityPath,
      ) as unknown as DocumentReference;

      const secondRef = reference(
        second.entityPath,
      ) as unknown as DocumentReference;

      await first.runTransaction(
        async () => {
          first.set(
            firstRef,
            first.stored.document,
          );

          await second.runTransaction(
            async () => {
              const snapshot =
                await second.get(secondRef);

              expect(snapshot.data())
                .toStrictEqual(
                  second.stored.document,
                );
            },
          );

          await expect(
            first.get(firstRef),
          ).rejects.toThrow(
            "Read attempted after writes started.",
          );
        },
      );

      expect(first.events)
        .toStrictEqual([
          `set:${first.entityPath}`,
        ]);

      expect(second.events)
        .toStrictEqual([
          `get:${second.entityPath}`,
        ]);

      second.expectNoWrites();
    });
  },
);

/* =========================================================
   Successful changed-parent runner execution
========================================================= */

describe.each([false, true])(
  "Subcategory movement runner successful changed-parent execution (sameDomain=%s)",
  (sameDomain) => {
    type Harness = ReturnType<typeof createRunnerHarness>;

    function receiptPath(harness: Harness) {
      return (
        `${COLLECTIONS.USERS}/${harness.userId}/` +
        `${COLLECTIONS.GROWTH_OPERATION_RECEIPTS}/` +
        harness.operationId
      );
    }

    function expectedReads(harness: Harness) {
      return [
        receiptPath(harness),
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.destinationCategoryPath,
        harness.destinationDomainPath,
        harness.sourceReservationPath,
        harness.destinationReservationPath,
      ];
    }

    function expectedEvents(harness: Harness) {
      return [
        ...expectedReads(harness).map(
          (path) => `get:${path}`,
        ),
        `create:${harness.destinationReservationPath}`,
        `delete:${harness.sourceReservationPath}`,
        `set:${harness.entityPath}`,
        `create:${receiptPath(harness)}`,
      ];
    }

    it("returns the exact successful movement result", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: harness.entityId,
        version: 2,
        changed: true,
      });
    });

    it("executes the real movement handler exactly once", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      await harness.execute();

      expect(harness.handler)
        .toHaveBeenCalledTimes(1);

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);
    });

    it("supplies the exact authoritative execution context", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      await harness.execute();

      expect(harness.handler)
        .toHaveBeenCalledExactlyOnceWith({
          userId: harness.userId,
          operationType: OPERATION,
          request: harness.request,
          timestamp: UPDATED_AT,
          database: harness.database,
          transaction: harness.transaction,
        });

      const context =
        harness.handler.mock.calls[0][0];

      expect(context)
        .not.toHaveProperty("generatedEntityId");
    });

    it("supplies an independently validated request instance", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      await harness.execute();

      const context =
        harness.handler.mock.calls[0][0];

      expect(context.request)
        .toStrictEqual(harness.request);

      expect(context.request)
        .not.toBe(harness.request);

      expect(context.request.payload)
        .not.toBe(harness.request.payload);
    });

    it("allocates the trusted timestamp exactly once", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      await harness.execute();

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(
        harness.handler.mock.calls[0][0].timestamp,
      ).toBe(UPDATED_AT);
    });

    it("does not allocate a replacement entity identifier", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      await harness.execute();

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();
    });

    it("performs exactly eight authoritative reads", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      await harness.execute();

      expect(harness.get)
        .toHaveBeenCalledTimes(8);

      expect(harness.readPaths())
        .toStrictEqual(
          expectedReads(harness),
        );
    });

    it("resolves the operation receipt before reading the entity", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      await harness.execute();

      expect(
        harness.readPaths()[0],
      ).toBe(receiptPath(harness));

      expect(
        harness.readPaths()[1],
      ).toBe(harness.entityPath);

      expect(
        harness.get.mock.invocationCallOrder[0],
      ).toBeLessThan(
        harness.handler.mock.invocationCallOrder[0],
      );
    });

    it("stages the complete transaction in authoritative order", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      await harness.execute();

      expect(harness.events)
        .toStrictEqual(
          expectedEvents(harness),
        );
    });

    it("stages exactly four writes including the receipt", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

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

    it("persists the exact canonical moved subcategory", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      await harness.execute();

      expect(harness.set)
        .toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({
            path: harness.entityPath,
          }),
          {
            ...harness.stored.document,
            categoryId:
              harness.destinationCategoryId,
            version: 2,
            updatedAt: UPDATED_AT,
          },
        );
    });

    it("preserves the original entity identity and creation metadata", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      await harness.execute();

      const document =
        harness.set.mock.calls[0][1];

      expect(document)
        .toMatchObject({
          id: harness.entityId,
          userId: harness.userId,
          kind: "subcategory",
          createdAt: CREATED_AT,
          updatedAt: UPDATED_AT,
          version: 2,
        });
    });

    it("preserves presentation and ordering metadata", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      await harness.execute();

      const document =
        harness.set.mock.calls[0][1];

      expect(document)
        .toMatchObject({
          name: harness.stored.entity.name,
          normalizedName:
            harness.stored.entity.normalizedName,
          description:
            harness.stored.entity.description,
          color: harness.stored.entity.color,
          icon: harness.stored.entity.icon,
          order: harness.stored.entity.order,
        });
    });

    it("does not persist derived domain or archival metadata", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      await harness.execute();

      const document =
        harness.set.mock.calls[0][1];

      expect(document)
        .not.toHaveProperty("domainId");

      expect(document)
        .not.toHaveProperty("archivedAt");
    });

    it("creates the exact canonical destination reservation", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      await harness.execute();

      expect(harness.create)
        .toHaveBeenNthCalledWith(
          1,
          expect.objectContaining({
            path: harness.destinationReservationPath,
          }),
          {
            id: harness.destinationReservationId,
            userId: harness.userId,
            entityId: harness.entityId,
            scope:
              harness.destinationIdentity.scope,
            normalizedName:
              harness.destinationIdentity.normalizedName,
            createdAt: UPDATED_AT,
          },
        );
    });

    it("releases only the original name reservation", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      await harness.execute();

      expect(harness.remove)
        .toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({
            path: harness.sourceReservationPath,
          }),
        );
    });

    it("stages the receipt after all movement writes", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      await harness.execute();

      expect(
        harness.create.mock.calls[1][0].path,
      ).toBe(receiptPath(harness));

      expect(
        harness.create.mock.invocationCallOrder[1],
      ).toBeGreaterThan(
        harness.set.mock.invocationCallOrder[0],
      );

      expect(
        harness.create.mock.invocationCallOrder[1],
      ).toBeGreaterThan(
        harness.remove.mock.invocationCallOrder[0],
      );
    });

    it("does not rewrite source or destination hierarchy documents", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      await harness.execute();

      const hierarchyPaths = [
        harness.sourceCategoryPath,
        harness.destinationCategoryPath,
        harness.sourceDomainPath,
        harness.destinationDomainPath,
      ];

      const writePaths = [
        ...harness.create.mock.calls.map(
          ([ref]) => ref.path,
        ),
        ...harness.set.mock.calls.map(
          ([ref]) => ref.path,
        ),
        ...harness.update.mock.calls.map(
          ([ref]) => ref.path,
        ),
        ...harness.remove.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ];

      for (const path of hierarchyPaths) {
        expect(writePaths)
          .not.toContain(path);
      }
    });

    it("does not mutate the caller's request", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      const originalRequest =
        structuredClone(harness.request);

      await harness.execute();

      expect(harness.request)
        .toStrictEqual(originalRequest);
    });

    it("does not directly mutate authoritative fixture documents", async () => {
      const harness = createRunnerHarness({
        sameDomain,
      });

      const originalDocuments =
        structuredClone(harness.documents);

      await harness.execute();

      expect(harness.documents)
        .toStrictEqual(originalDocuments);
    });

    it("supports alternative authoritative identifiers", async () => {
      const harness = createRunnerHarness({
        sameDomain,
        userId: "alternative-user",
        entityId: "alternative-subcategory",
        operationId: "alternative-operation",
      });

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: "alternative-subcategory",
        version: 2,
        changed: true,
      });

      expect(harness.events)
        .toStrictEqual(
          expectedEvents(harness),
        );

      expect(
        harness.create.mock.calls[1][0].path,
      ).toBe(receiptPath(harness));

      expect(
        harness.set.mock.calls[0][1],
      ).toMatchObject({
        id: "alternative-subcategory",
        userId: "alternative-user",
        categoryId:
          harness.destinationCategoryId,
      });
    });

    it("uses the supplied server timestamp throughout execution", async () => {
      const timestamp =
        "2026-12-16T12:00:00.000Z";

      const harness = createRunnerHarness({
        sameDomain,
        timestamp,
      });

      await harness.execute();

      expect(
        harness.handler.mock.calls[0][0].timestamp,
      ).toBe(timestamp);

      expect(
        harness.set.mock.calls[0][1],
      ).toMatchObject({
        updatedAt: timestamp,
        createdAt: CREATED_AT,
      });

      expect(
        harness.create.mock.calls[0][1],
      ).toMatchObject({
        createdAt: timestamp,
      });

      expect(
        harness.create.mock.calls[1][1],
      ).toMatchObject({
        completedAt: timestamp,
      });

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);
    });

    it("produces deterministic results and staged documents", async () => {
      const first = createRunnerHarness({
        sameDomain,
      });

      const second = createRunnerHarness({
        sameDomain,
      });

      const firstResult =
        await first.execute();

      const secondResult =
        await second.execute();

      expect(firstResult)
        .toStrictEqual(secondResult);

      expect(first.events)
        .toStrictEqual(second.events);

      expect(
        first.create.mock.calls.map(
          ([ref, document]) => ({
            path: ref.path,
            document,
          }),
        ),
      ).toStrictEqual(
        second.create.mock.calls.map(
          ([ref, document]) => ({
            path: ref.path,
            document,
          }),
        ),
      );

      expect(
        first.set.mock.calls[0][1],
      ).toStrictEqual(
        second.set.mock.calls[0][1],
      );
    });
  },
);

/* =========================================================
   Successful same-parent runner execution
========================================================= */

describe.each([false, true])(
  "Subcategory movement runner successful same-parent execution (sameDomain=%s)",
  (sameDomain) => {
    type Harness = ReturnType<typeof createRunnerHarness>;

    function createUnchangedHarness(
      options: Parameters<typeof createRunnerHarness>[0] = {},
    ) {
      return createRunnerHarness({
        ...options,
        sameDomain,
        payload: {
          ...options.payload,
          categoryId: SOURCE_CATEGORY_ID,
        },
      });
    }

    function receiptPath(harness: Harness) {
      return (
        `${COLLECTIONS.USERS}/${harness.userId}/` +
        `${COLLECTIONS.GROWTH_OPERATION_RECEIPTS}/` +
        harness.operationId
      );
    }

    function expectedReads(harness: Harness) {
      return [
        receiptPath(harness),
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.sourceReservationPath,
      ];
    }

    function expectedEvents(harness: Harness) {
      return [
        ...expectedReads(harness).map(
          (path) => `get:${path}`,
        ),
        `create:${receiptPath(harness)}`,
      ];
    }

    function expectReceiptOnly(harness: Harness) {
      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(
        harness.create.mock.calls[0][0].path,
      ).toBe(receiptPath(harness));

      expect(harness.set)
        .not.toHaveBeenCalled();

      expect(harness.update)
        .not.toHaveBeenCalled();

      expect(harness.remove)
        .not.toHaveBeenCalled();
    }

    it("returns the exact unchanged movement result", async () => {
      const harness = createUnchangedHarness();

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: harness.entityId,
        version: 1,
        changed: false,
      });
    });

    it("executes the real handler exactly once", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      expect(harness.handler)
        .toHaveBeenCalledTimes(1);

      expect(harness.runTransaction)
        .toHaveBeenCalledTimes(1);
    });

    it("supplies the exact authoritative execution context", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      expect(harness.handler)
        .toHaveBeenCalledExactlyOnceWith({
          userId: harness.userId,
          operationType: OPERATION,
          request: harness.request,
          timestamp: UPDATED_AT,
          database: harness.database,
          transaction: harness.transaction,
        });

      expect(
        harness.handler.mock.calls[0][0],
      ).not.toHaveProperty("generatedEntityId");
    });

    it("supplies an independently validated request", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      const context =
        harness.handler.mock.calls[0][0];

      expect(context.request)
        .toStrictEqual(harness.request);

      expect(context.request)
        .not.toBe(harness.request);

      expect(context.request.payload)
        .not.toBe(harness.request.payload);
    });

    it("allocates the trusted timestamp exactly once", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      expect(harness.createTimestamp)
        .toHaveBeenCalledTimes(1);

      expect(
        harness.handler.mock.calls[0][0].timestamp,
      ).toBe(UPDATED_AT);
    });

    it("does not allocate a replacement entity identifier", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      expect(harness.generateEntityId)
        .not.toHaveBeenCalled();
    });

    it("performs exactly five authoritative reads", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      expect(harness.get)
        .toHaveBeenCalledTimes(5);

      expect(harness.readPaths())
        .toStrictEqual(
          expectedReads(harness),
        );
    });

    it("resolves the receipt before invoking the handler", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      expect(
        harness.readPaths()[0],
      ).toBe(receiptPath(harness));

      expect(
        harness.get.mock.invocationCallOrder[0],
      ).toBeLessThan(
        harness.handler.mock.invocationCallOrder[0],
      );
    });

    it("stages the exact unchanged transaction sequence", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      expect(harness.events)
        .toStrictEqual(
          expectedEvents(harness),
        );

      expectReceiptOnly(harness);
    });

    it("creates only the successful operation receipt", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      expectReceiptOnly(harness);

      expect(
        harness.create.mock.calls[0][1],
      ).toMatchObject({
        id: harness.operationId,
        userId: harness.userId,
        operationType: OPERATION,
        completedAt: UPDATED_AT,
        result: {
          entityId: harness.entityId,
          version: 1,
          changed: false,
        },
      });
    });

    it("does not consult the alternative destination category", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      expect(harness.readPaths())
        .not.toContain(
          harness.destinationCategoryPath,
        );

      expect(harness.readPaths())
        .not.toContain(
          harness.destinationReservationPath,
        );

      if (!sameDomain) {
        expect(harness.readPaths())
          .not.toContain(
            harness.destinationDomainPath,
          );
      }

      expectReceiptOnly(harness);
    });

    it("reads the shared source domain only once", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      expect(
        harness.readPaths().filter(
          (path) =>
            path === harness.sourceDomainPath,
        ),
      ).toHaveLength(1);
    });

    it("preserves the original entity document", async () => {
      const harness = createUnchangedHarness();

      const originalDocument =
        structuredClone(
          harness.documents.get(
            harness.entityPath,
          ),
        );

      await harness.execute();

      expect(
        harness.documents.get(
          harness.entityPath,
        ),
      ).toStrictEqual(originalDocument);

      expectReceiptOnly(harness);
    });

    it("preserves the original name reservation", async () => {
      const harness = createUnchangedHarness();

      const originalReservation =
        structuredClone(
          harness.documents.get(
            harness.sourceReservationPath,
          ),
        );

      await harness.execute();

      expect(
        harness.documents.get(
          harness.sourceReservationPath,
        ),
      ).toStrictEqual(originalReservation);

      expect(
        harness.documents.has(
          harness.destinationReservationPath,
        ),
      ).toBe(false);

      expectReceiptOnly(harness);
    });

    it("does not directly mutate authoritative documents", async () => {
      const harness = createUnchangedHarness();

      const originalDocuments =
        structuredClone(harness.documents);

      await harness.execute();

      expect(harness.documents)
        .toStrictEqual(originalDocuments);
    });

    it("does not mutate the caller's request", async () => {
      const harness = createUnchangedHarness();

      const originalRequest =
        structuredClone(harness.request);

      await harness.execute();

      expect(harness.request)
        .toStrictEqual(originalRequest);
    });

    it.each([
      2,
      10,
      100,
      Number.MAX_SAFE_INTEGER,
    ])(
      "preserves the existing version %s",
      async (version) => {
        const harness = createUnchangedHarness({
          payload: {
            expectedVersion: version,
          },
        });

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

        await expect(
          harness.execute(),
        ).resolves.toStrictEqual({
          entityId: harness.entityId,
          version,
          changed: false,
        });

        expect(harness.events)
          .toStrictEqual(
            expectedEvents(harness),
          );

        expect(
          harness.create.mock.calls[0][1],
        ).toMatchObject({
          result: {
            entityId: harness.entityId,
            version,
            changed: false,
          },
        });

        expectReceiptOnly(harness);

        expect(harness.documents)
          .toStrictEqual(originalDocuments);
      },
    );

    it("supports alternative authoritative identifiers", async () => {
      const harness = createUnchangedHarness({
        userId: "alternative-user",
        entityId: "alternative-subcategory",
        operationId: "alternative-operation",
      });

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: "alternative-subcategory",
        version: 1,
        changed: false,
      });

      expect(harness.events)
        .toStrictEqual(
          expectedEvents(harness),
        );

      expectReceiptOnly(harness);

      expect(
        harness.create.mock.calls[0][1],
      ).toMatchObject({
        id: "alternative-operation",
        userId: "alternative-user",
        result: {
          entityId: "alternative-subcategory",
          version: 1,
          changed: false,
        },
      });
    });

    it("uses the server timestamp for the receipt without rewriting the entity", async () => {
      const timestamp =
        "2026-12-16T12:00:00.000Z";

      const harness = createUnchangedHarness({
        timestamp,
      });

      const originalDocuments =
        structuredClone(harness.documents);

      await harness.execute();

      expect(
        harness.handler.mock.calls[0][0].timestamp,
      ).toBe(timestamp);

      expect(
        harness.create.mock.calls[0][1],
      ).toMatchObject({
        completedAt: timestamp,
      });

      expectReceiptOnly(harness);

      expect(harness.documents)
        .toStrictEqual(originalDocuments);
    });

    it("produces deterministic unchanged results and receipts", async () => {
      const first = createUnchangedHarness();
      const second = createUnchangedHarness();

      const firstResult =
        await first.execute();

      const secondResult =
        await second.execute();

      expect(firstResult)
        .toStrictEqual(secondResult);

      expect(first.events)
        .toStrictEqual(second.events);

      expect(
        first.create.mock.calls[0][1],
      ).toStrictEqual(
        second.create.mock.calls[0][1],
      );

      expectReceiptOnly(first);
      expectReceiptOnly(second);
    });
  },
);

/* =========================================================
   Canonical movement receipt capture
========================================================= */

async function captureSubcategoryMovementReceipt(
  options: Parameters<typeof createRunnerHarness>[0] = {},
) {
  const harness = createRunnerHarness(options);

  const result = await harness.execute();

  const receiptPath =
    `${COLLECTIONS.USERS}/${harness.userId}/` +
    `${COLLECTIONS.GROWTH_OPERATION_RECEIPTS}/` +
    harness.operationId;

  const receiptCalls =
    harness.create.mock.calls.filter(
      ([ref]) => ref.path === receiptPath,
    );

  expect(receiptCalls).toHaveLength(1);

  const receipt = structuredClone(
    receiptCalls[0][1],
  ) as Record<string, unknown>;

  return {
    ...harness,
    result,
    receiptPath,
    receipt,
  };
}

/* =========================================================
   Canonical movement receipt construction
========================================================= */

describe.each([false, true])(
  "Subcategory movement runner canonical receipt construction (sameDomain=%s)",
  (sameDomain) => {
    describe.each([false, true])(
      "sameParent=%s",
      (sameParent) => {
        function capture(
          options: Parameters<
            typeof createRunnerHarness
          >[0] = {},
        ) {
          return captureSubcategoryMovementReceipt({
            ...options,
            sameDomain,
            payload: {
              ...options.payload,
              categoryId: sameParent
                ? SOURCE_CATEGORY_ID
                : DESTINATION_CATEGORY_ID,
            },
          });
        }

        it("constructs the exact authoritative receipt document", async () => {
          const {
            prepareGrowthOrganizationRequestFor,
          } = await import(
            "@/features/growth/persistence/organizationRequests"
          );

          const {
            GROWTH_SCHEMA_VERSION,
          } = await import("@/config/growth");

          const harness = await capture();

          const prepared =
            prepareGrowthOrganizationRequestFor(
              OPERATION,
              harness.request,
            );

          expect(harness.receipt)
            .toStrictEqual({
              id: harness.operationId,
              userId: harness.userId,
              schemaVersion: GROWTH_SCHEMA_VERSION,
              operationType: OPERATION,
              requestFingerprint:
                prepared.requestFingerprint,
              completedAt: UPDATED_AT,
              result: {
                entityId: harness.entityId,
                version: sameParent ? 1 : 2,
                changed: !sameParent,
              },
            });
        });

        it("contains exactly the canonical receipt fields", async () => {
          const harness = await capture();

          expect(
            Object.keys(harness.receipt).sort(),
          ).toStrictEqual([
            "completedAt",
            "id",
            "operationType",
            "requestFingerprint",
            "result",
            "schemaVersion",
            "userId",
          ]);

          expect(
            Object.keys(
              harness.receipt.result as object,
            ).sort(),
          ).toStrictEqual([
            "changed",
            "entityId",
            "version",
          ]);
        });

        it("uses the authoritative receipt document reference", async () => {
          const harness = await capture();

          const receiptCall =
            harness.create.mock.calls.at(-1)!;

          expect(receiptCall[0].path)
            .toBe(harness.receiptPath);

          expect(receiptCall[0].id)
            .toBe(harness.operationId);

          expect(harness.receipt.id)
            .toBe(receiptCall[0].id);

          expect(harness.readPaths()[0])
            .toBe(harness.receiptPath);

          expect(
            harness.events.at(-1),
          ).toBe(
            `create:${harness.receiptPath}`,
          );
        });

        it("persists a canonical lowercase SHA-256 fingerprint", async () => {
          const harness = await capture();

          expect(
            harness.receipt.requestFingerprint,
          ).toMatch(/^[a-f0-9]{64}$/);

          expect(
            typeof harness.receipt.requestFingerprint,
          ).toBe("string");
        });

        it("records the exact successful runner result", async () => {
          const harness = await capture();

          expect(harness.receipt.result)
            .toStrictEqual(harness.result);

          expect(harness.result)
            .toStrictEqual({
              entityId: harness.entityId,
              version: sameParent ? 1 : 2,
              changed: !sameParent,
            });
        });

        it("matches the authoritative organization receipt constructor", async () => {
          const {
            prepareGrowthOrganizationRequestFor,
          } = await import(
            "@/features/growth/persistence/organizationRequests"
          );

          const {
            createGrowthOrganizationReceiptFor,
          } = await import(
            "@/features/growth/persistence/organizationReceipts"
          );

          const harness = await capture();

          const prepared =
            prepareGrowthOrganizationRequestFor(
              OPERATION,
              harness.request,
            );

          const expected =
            createGrowthOrganizationReceiptFor(
              OPERATION,
              {
                userId: harness.userId,
                prepared,
                result: {
                  entityId: harness.entityId,
                  version: sameParent ? 1 : 2,
                  changed: !sameParent,
                },
                completedAt: UPDATED_AT,
              },
            );

          expect(harness.receipt)
            .toStrictEqual(expected);
        });

        it("constructs the exact receipt for alternative authoritative identifiers", async () => {
          const {
            prepareGrowthOrganizationRequestFor,
          } = await import(
            "@/features/growth/persistence/organizationRequests"
          );

          const {
            GROWTH_SCHEMA_VERSION,
          } = await import("@/config/growth");

          const timestamp =
            "2026-12-16T12:00:00.000Z";

          const harness = await capture({
            userId: "alternative-user",
            entityId: "alternative-subcategory",
            operationId: "alternative-operation",
            timestamp,
          });

          const prepared =
            prepareGrowthOrganizationRequestFor(
              OPERATION,
              harness.request,
            );

          expect(harness.receipt)
            .toStrictEqual({
              id: "alternative-operation",
              userId: "alternative-user",
              schemaVersion: GROWTH_SCHEMA_VERSION,
              operationType: OPERATION,
              requestFingerprint:
                prepared.requestFingerprint,
              completedAt: timestamp,
              result: {
                entityId: "alternative-subcategory",
                version: sameParent ? 1 : 2,
                changed: !sameParent,
              },
            });

          expect(harness.receiptPath)
            .toBe(
              `${COLLECTIONS.USERS}/alternative-user/` +
              `${COLLECTIONS.GROWTH_OPERATION_RECEIPTS}/` +
              "alternative-operation",
            );
        });

        it("produces identical canonical receipts for independent identical requests", async () => {
          const first = await capture();
          const second = await capture();

          expect(first.receipt)
            .toStrictEqual(second.receipt);

          expect(first.receipt)
            .not.toBe(second.receipt);

          expect(first.receipt.result)
            .not.toBe(second.receipt.result);

          expect(first.receiptPath)
            .toBe(second.receiptPath);

          expect(first.result)
            .toStrictEqual(second.result);

          expect(first.events)
            .toStrictEqual(second.events);
        });
      },
    );
  },
);

/* =========================================================
   Independent movement fingerprint expectations
========================================================= */

function expectedSubcategoryMovementCanonicalRequest(
  payload: Payload,
): string {
  return JSON.stringify({
    fingerprintVersion: 1,
    operationType: "organization.moveSubcategory",
    payload: {
      categoryId: payload.categoryId,
      entityId: payload.entityId,
      expectedVersion: payload.expectedVersion,
    },
  });
}

async function expectedSubcategoryMovementFingerprint(
  payload: Payload,
): Promise<string> {
  const { createHash } = await import("node:crypto");

  return createHash("sha256")
    .update(
      expectedSubcategoryMovementCanonicalRequest(
        payload,
      ),
      "utf8",
    )
    .digest("hex");
}

/* =========================================================
   Independent fingerprint verification
========================================================= */

describe.each([false, true])(
  "Subcategory movement runner independent fingerprint verification (sameDomain=%s)",
  (sameDomain) => {
    describe.each([false, true])(
      "sameParent=%s",
      (sameParent) => {
        function capture(
          options: Parameters<
            typeof createRunnerHarness
          >[0] = {},
        ) {
          return captureSubcategoryMovementReceipt({
            ...options,
            sameDomain,
            payload: {
              ...options.payload,
              categoryId: sameParent
                ? SOURCE_CATEGORY_ID
                : DESTINATION_CATEGORY_ID,
            },
          });
        }

        it("matches the independently constructed canonical request", async () => {
          const {
            canonicalizeGrowthMutationRequest,
          } = await import(
            "@/features/growth/persistence/requestFingerprint"
          );

          const harness = await capture();

          const expected =
            expectedSubcategoryMovementCanonicalRequest(
              harness.request.payload,
            );

          expect(
            canonicalizeGrowthMutationRequest(
              OPERATION,
              harness.request.payload,
            ),
          ).toBe(expected);
        });

        it("matches an explicitly constructed canonical JSON representation", async () => {
          const harness = await capture();

          const categoryId = sameParent
            ? SOURCE_CATEGORY_ID
            : DESTINATION_CATEGORY_ID;

          const expected =
            '{"fingerprintVersion":1,' +
            '"operationType":"organization.moveSubcategory",' +
            '"payload":{' +
            `"categoryId":${JSON.stringify(categoryId)},` +
            `"entityId":${JSON.stringify(ENTITY_ID)},` +
            '"expectedVersion":1}}';

          expect(
            expectedSubcategoryMovementCanonicalRequest(
              harness.request.payload,
            ),
          ).toBe(expected);
        });

        it("persists the independently calculated SHA-256 digest", async () => {
          const harness = await capture();

          const expected =
            await expectedSubcategoryMovementFingerprint(
              harness.request.payload,
            );

          expect(
            harness.receipt.requestFingerprint,
          ).toBe(expected);
        });

        it("matches the production fingerprint utility independently", async () => {
          const {
            createGrowthRequestFingerprint,
          } = await import(
            "@/features/growth/persistence/requestFingerprint"
          );

          const harness = await capture();

          const expected =
            await expectedSubcategoryMovementFingerprint(
              harness.request.payload,
            );

          expect(
            createGrowthRequestFingerprint(
              OPERATION,
              harness.request.payload,
            ),
          ).toBe(expected);

          expect(
            harness.receipt.requestFingerprint,
          ).toBe(expected);
        });

        it("matches the independently calculated digest for alternative identifiers", async () => {
          const harness = await capture({
            userId: "alternative-user",
            entityId: "alternative-subcategory",
            operationId: "alternative-operation",
          });

          const expected =
            await expectedSubcategoryMovementFingerprint(
              harness.request.payload,
            );

          expect(
            harness.receipt.requestFingerprint,
          ).toBe(expected);

          expect(
            harness.receipt.result,
          ).toStrictEqual({
            entityId: "alternative-subcategory",
            version: sameParent ? 1 : 2,
            changed: !sameParent,
          });
        });

        it("excludes envelope and execution metadata from canonical JSON", async () => {
          const harness = await capture();

          const canonical =
            expectedSubcategoryMovementCanonicalRequest(
              harness.request.payload,
            );

          const parsed = JSON.parse(canonical);

          expect(parsed)
            .toStrictEqual({
              fingerprintVersion: 1,
              operationType: OPERATION,
              payload: {
                categoryId: sameParent
                  ? SOURCE_CATEGORY_ID
                  : DESTINATION_CATEGORY_ID,
                entityId: harness.entityId,
                expectedVersion: 1,
              },
            });

          for (const property of [
            "operationId",
            "userId",
            "schemaVersion",
            "completedAt",
            "timestamp",
            "result",
            "domainId",
            "generatedEntityId",
          ]) {
            expect(parsed)
              .not.toHaveProperty(property);

            expect(parsed.payload)
              .not.toHaveProperty(property);
          }

          expect(
            harness.receipt.requestFingerprint,
          ).toBe(
            await expectedSubcategoryMovementFingerprint(
              harness.request.payload,
            ),
          );
        });

        it("produces the same independent digest across repeated executions", async () => {
          const first = await capture();

          const expected =
            await expectedSubcategoryMovementFingerprint(
              first.request.payload,
            );

          for (let index = 0; index < 5; index++) {
            const next = await capture();

            expect(
              next.receipt.requestFingerprint,
            ).toBe(expected);

            expect(next.receipt)
              .toStrictEqual(first.receipt);

            expect(next.result)
              .toStrictEqual(first.result);
          }
        });

        it("matches the independent digest for a higher authoritative version", async () => {
          const harness = createRunnerHarness({
            sameDomain,
            payload: {
              categoryId: sameParent
                ? SOURCE_CATEGORY_ID
                : DESTINATION_CATEGORY_ID,
              expectedVersion: 10,
            },
          });

          harness.documents.set(
            harness.entityPath,
            {
              ...harness.stored.document,
              version: 10,
              updatedAt: CREATED_AT,
            },
          );

          const originalDocuments =
            structuredClone(harness.documents);

          const expected =
            await expectedSubcategoryMovementFingerprint(
              harness.request.payload,
            );

          await expect(
            harness.execute(),
          ).resolves.toStrictEqual({
            entityId: harness.entityId,
            version: sameParent ? 10 : 11,
            changed: !sameParent,
          });

          expect(
            harness.create.mock.calls.at(-1)![1],
          ).toMatchObject({
            requestFingerprint: expected,
            result: {
              entityId: harness.entityId,
              version: sameParent ? 10 : 11,
              changed: !sameParent,
            },
          });

          expect(harness.documents)
            .toStrictEqual(originalDocuments);
        });
      },
    );
  },
);

/* =========================================================
   Movement fingerprint payload differentiation
========================================================= */

describe.each([false, true])(
  "Subcategory movement runner fingerprint payload differentiation (sameDomain=%s)",
  (sameDomain) => {
    it("distinguishes source and destination category identifiers", async () => {
      const unchanged =
        await captureSubcategoryMovementReceipt({
          sameDomain,
          payload: {
            categoryId: SOURCE_CATEGORY_ID,
          },
        });

      const changed =
        await captureSubcategoryMovementReceipt({
          sameDomain,
          payload: {
            categoryId: DESTINATION_CATEGORY_ID,
          },
        });

      expect(unchanged.request.operationId)
        .toBe(changed.request.operationId);

      expect(unchanged.userId)
        .toBe(changed.userId);

      expect(unchanged.request.payload)
        .toStrictEqual({
          ...changed.request.payload,
          categoryId: SOURCE_CATEGORY_ID,
        });

      expect(
        unchanged.receipt.requestFingerprint,
      ).not.toBe(
        changed.receipt.requestFingerprint,
      );

      expect(
        unchanged.receipt.requestFingerprint,
      ).toBe(
        await expectedSubcategoryMovementFingerprint(
          unchanged.request.payload,
        ),
      );

      expect(
        changed.receipt.requestFingerprint,
      ).toBe(
        await expectedSubcategoryMovementFingerprint(
          changed.request.payload,
        ),
      );
    });

    describe.each([false, true])(
      "sameParent=%s",
      (sameParent) => {
        const categoryId = sameParent
          ? SOURCE_CATEGORY_ID
          : DESTINATION_CATEGORY_ID;

        function capture(
          options: Parameters<
            typeof createRunnerHarness
          >[0] = {},
        ) {
          return captureSubcategoryMovementReceipt({
            ...options,
            sameDomain,
            payload: {
              ...options.payload,
              categoryId,
            },
          });
        }

        it.each([
          "alternative-subcategory",
          "subcategory-002",
          "subcategory-001-alternative",
        ])(
          "distinguishes entity identifier %s",
          async (entityId) => {
            const baseline = await capture();

            const alternative = await capture({
              entityId,
            });

            expect(
              baseline.request.operationId,
            ).toBe(
              alternative.request.operationId,
            );

            expect(
              alternative.request.payload,
            ).toStrictEqual({
              ...baseline.request.payload,
              entityId,
            });

            expect(
              alternative.receipt.requestFingerprint,
            ).not.toBe(
              baseline.receipt.requestFingerprint,
            );

            expect(
              alternative.receipt.requestFingerprint,
            ).toBe(
              await expectedSubcategoryMovementFingerprint(
                alternative.request.payload,
              ),
            );

            expect(alternative.result)
              .toStrictEqual({
                entityId,
                version: sameParent ? 1 : 2,
                changed: !sameParent,
              });
          },
        );

        it.each([
          2,
          10,
          100,
          Number.MAX_SAFE_INTEGER - 1,
        ])(
          "distinguishes expected version %s",
          async (expectedVersion) => {
            const baseline = await capture();

            const harness = createRunnerHarness({
              sameDomain,
              payload: {
                categoryId,
                expectedVersion,
              },
            });

            harness.documents.set(
              harness.entityPath,
              {
                ...harness.stored.document,
                version: expectedVersion,
                updatedAt: CREATED_AT,
              },
            );

            const originalDocuments =
              structuredClone(harness.documents);

            const originalRequest =
              structuredClone(harness.request);

            const result = await harness.execute();

            const receipt =
              harness.create.mock.calls.at(-1)![1];

            expect(harness.request.payload)
              .toStrictEqual({
                ...baseline.request.payload,
                expectedVersion,
              });

            expect(receipt)
              .toMatchObject({
                requestFingerprint:
                  await expectedSubcategoryMovementFingerprint(
                    harness.request.payload,
                  ),
                result: {
                  entityId: harness.entityId,
                  version: sameParent
                    ? expectedVersion
                    : expectedVersion + 1,
                  changed: !sameParent,
                },
              });

            expect(receipt)
              .not.toMatchObject({
                requestFingerprint:
                  baseline.receipt.requestFingerprint,
              });

            expect(result)
              .toStrictEqual({
                entityId: harness.entityId,
                version: sameParent
                  ? expectedVersion
                  : expectedVersion + 1,
                changed: !sameParent,
              });

            expect(harness.documents)
              .toStrictEqual(originalDocuments);

            expect(harness.request)
              .toStrictEqual(originalRequest);
          },
        );

        it("distinguishes every combination of entity and destination identifiers", async () => {
          const fingerprints = new Set<unknown>();

          for (const entityId of [
            ENTITY_ID,
            "alternative-subcategory",
            "subcategory-002",
          ]) {
            for (const destinationId of [
              SOURCE_CATEGORY_ID,
              DESTINATION_CATEGORY_ID,
            ]) {
              const harness =
                await captureSubcategoryMovementReceipt({
                  sameDomain,
                  entityId,
                  payload: {
                    categoryId: destinationId,
                  },
                });

              const fingerprint =
                harness.receipt.requestFingerprint;

              expect(fingerprint)
                .toBe(
                  await expectedSubcategoryMovementFingerprint(
                    harness.request.payload,
                  ),
                );

              expect(fingerprints.has(fingerprint))
                .toBe(false);

              fingerprints.add(fingerprint);
            }
          }

          expect(fingerprints.size).toBe(6);
        });

        it("distinguishes the operation type independently of payload contents", async () => {
          const {
            createGrowthRequestFingerprint,
          } = await import(
            "@/features/growth/persistence/requestFingerprint"
          );

          const { createHash } =
            await import("node:crypto");

          const harness = await capture();

          const alternativeOperation =
            "organization.moveCategory" as const;

          const payload = harness.request.payload;

          const alternativeFingerprint =
            createGrowthRequestFingerprint(
              alternativeOperation,
              payload,
            );

          const alternativeCanonical =
            JSON.stringify({
              fingerprintVersion: 1,
              operationType: alternativeOperation,
              payload: {
                categoryId: payload.categoryId,
                entityId: payload.entityId,
                expectedVersion:
                  payload.expectedVersion,
              },
            });

          const expected = createHash("sha256")
            .update(alternativeCanonical, "utf8")
            .digest("hex");

          expect(alternativeFingerprint)
            .toBe(expected);

          expect(alternativeFingerprint)
            .not.toBe(
              harness.receipt.requestFingerprint,
            );
        });

        it("distinguishes maximum supported unchanged and changed version boundaries", async () => {
          const versions = [
            Number.MAX_SAFE_INTEGER - 2,
            Number.MAX_SAFE_INTEGER - 1,
          ];

          const fingerprints = new Set<unknown>();

          for (const expectedVersion of versions) {
            const harness = createRunnerHarness({
              sameDomain,
              payload: {
                categoryId,
                expectedVersion,
              },
            });

            harness.documents.set(
              harness.entityPath,
              {
                ...harness.stored.document,
                version: expectedVersion,
                updatedAt: CREATED_AT,
              },
            );

            await expect(
              harness.execute(),
            ).resolves.toStrictEqual({
              entityId: harness.entityId,
              version: sameParent
                ? expectedVersion
                : expectedVersion + 1,
              changed: !sameParent,
            });

            const expected =
              await expectedSubcategoryMovementFingerprint(
                harness.request.payload,
              );

            expect(
              harness.create.mock.calls.at(-1)![1],
            ).toMatchObject({
              requestFingerprint: expected,
            });

            expect(fingerprints.has(expected))
              .toBe(false);

            fingerprints.add(expected);
          }

          expect(fingerprints.size).toBe(2);
        });
      },
    );
  },
);

/* =========================================================
   Excluded fingerprint metadata independence
========================================================= */

describe.each([false, true])(
  "Subcategory movement runner excluded fingerprint metadata (sameDomain=%s)",
  (sameDomain) => {
    describe.each([false, true])(
      "sameParent=%s",
      (sameParent) => {
        const categoryId = sameParent
          ? SOURCE_CATEGORY_ID
          : DESTINATION_CATEGORY_ID;

        function capture(
          options: Parameters<
            typeof createRunnerHarness
          >[0] = {},
        ) {
          return captureSubcategoryMovementReceipt({
            ...options,
            sameDomain,
            payload: {
              ...options.payload,
              categoryId,
            },
          });
        }

        it.each([
          "alternative-user",
          "user-002",
          "user-independent",
        ])(
          "excludes authenticated user identity %s",
          async (userId) => {
            const baseline = await capture();

            const alternative = await capture({
              userId,
            });

            expect(alternative.request)
              .toStrictEqual(baseline.request);

            expect(
              alternative.receipt.requestFingerprint,
            ).toBe(
              baseline.receipt.requestFingerprint,
            );

            expect(alternative.receipt)
              .toStrictEqual({
                ...baseline.receipt,
                userId,
              });

            expect(alternative.receiptPath)
              .not.toBe(baseline.receiptPath);

            expect(alternative.receiptPath)
              .toBe(
                `${COLLECTIONS.USERS}/${userId}/` +
                `${COLLECTIONS.GROWTH_OPERATION_RECEIPTS}/` +
                alternative.operationId,
              );

            expect(alternative.result)
              .toStrictEqual(baseline.result);
          },
        );

        it.each([
          "alternative-operation",
          "operation-002",
          "operation-independent",
        ])(
          "excludes operation identifier %s",
          async (operationId) => {
            const baseline = await capture();

            const alternative = await capture({
              operationId,
            });

            expect(alternative.request)
              .toStrictEqual({
                ...baseline.request,
                operationId,
              });

            expect(
              alternative.receipt.requestFingerprint,
            ).toBe(
              baseline.receipt.requestFingerprint,
            );

            expect(alternative.receipt)
              .toStrictEqual({
                ...baseline.receipt,
                id: operationId,
              });

            expect(alternative.receiptPath)
              .not.toBe(baseline.receiptPath);

            expect(alternative.receiptPath)
              .toBe(
                `${COLLECTIONS.USERS}/${alternative.userId}/` +
                `${COLLECTIONS.GROWTH_OPERATION_RECEIPTS}/` +
                operationId,
              );

            expect(alternative.result)
              .toStrictEqual(baseline.result);
          },
        );

        it.each([
          "2026-12-15T12:00:00.001Z",
          "2026-12-16T12:00:00.000Z",
          "2027-01-01T00:00:00.000Z",
        ])(
          "excludes server execution timestamp %s",
          async (timestamp) => {
            const baseline = await capture();

            const alternative = await capture({
              timestamp,
            });

            expect(alternative.request)
              .toStrictEqual(baseline.request);

            expect(
              alternative.receipt.requestFingerprint,
            ).toBe(
              baseline.receipt.requestFingerprint,
            );

            expect(alternative.receipt)
              .toStrictEqual({
                ...baseline.receipt,
                completedAt: timestamp,
              });

            expect(alternative.receiptPath)
              .toBe(baseline.receiptPath);

            expect(alternative.result)
              .toStrictEqual(baseline.result);

            expect(alternative.createTimestamp)
              .toHaveBeenCalledTimes(1);

            if (sameParent) {
              expect(alternative.set)
                .not.toHaveBeenCalled();

              expect(alternative.create)
                .toHaveBeenCalledTimes(1);
            } else {
              expect(
                alternative.set.mock.calls[0][1],
              ).toMatchObject({
                updatedAt: timestamp,
                createdAt: CREATED_AT,
              });

              expect(
                alternative.create.mock.calls[0][1],
              ).toMatchObject({
                createdAt: timestamp,
              });
            }
          },
        );

        it("excludes derived domain configuration", async () => {
          const baseline = await capture();

          const alternative =
            await captureSubcategoryMovementReceipt({
              sameDomain: !sameDomain,
              payload: {
                categoryId,
              },
            });

          expect(alternative.request)
            .toStrictEqual(baseline.request);

          expect(alternative.destinationDomainId)
            .not.toBe(
              baseline.destinationDomainId,
            );

          expect(alternative.receipt)
            .toStrictEqual(baseline.receipt);

          expect(alternative.result)
            .toStrictEqual(baseline.result);

          expect(
            alternative.receipt.requestFingerprint,
          ).toBe(
            await expectedSubcategoryMovementFingerprint(
              alternative.request.payload,
            ),
          );
        });

        it.each([
          {
            description: "Alternative description",
          },
          {
            color: "#ABCDEF",
          },
          {
            order: 20,
          },
          {
            description: "Alternative description",
            color: "#ABCDEF",
            order: 20,
          },
        ])(
          "excludes existing entity presentation metadata %j",
          async (changes) => {
            const baseline = await capture();

            const harness = createRunnerHarness({
              sameDomain,
              payload: {
                categoryId,
              },
            });

            const modifiedDocument = {
              ...harness.stored.document,
              ...changes,
            };

            harness.documents.set(
              harness.entityPath,
              modifiedDocument,
            );

            const originalDocuments =
              structuredClone(harness.documents);

            expect(harness.request)
              .toStrictEqual(baseline.request);

            const result = await harness.execute();

            const receipt =
              harness.create.mock.calls.at(-1)![1];

            expect(receipt)
              .toStrictEqual(baseline.receipt);

            expect(result)
              .toStrictEqual(baseline.result);

            if (sameParent) {
              expect(harness.set)
                .not.toHaveBeenCalled();
            } else {
              expect(harness.set)
                .toHaveBeenCalledExactlyOnceWith(
                  expect.objectContaining({
                    path: harness.entityPath,
                  }),
                  {
                    ...modifiedDocument,
                    categoryId,
                    version: 2,
                    updatedAt: UPDATED_AT,
                  },
                );
            }

            expect(harness.documents)
              .toStrictEqual(originalDocuments);
          },
        );

        it("excludes existing entity update timestamp", async () => {
          const baseline = await capture();

          const harness = createRunnerHarness({
            sameDomain,
            payload: {
              categoryId,
            },
          });

          harness.documents.set(
            harness.entityPath,
            {
              ...harness.stored.document,
              updatedAt:
                "2026-12-14T12:00:00.000Z",
            },
          );

          const originalDocuments =
            structuredClone(harness.documents);

          expect(harness.request)
            .toStrictEqual(baseline.request);

          const result = await harness.execute();

          expect(
            harness.create.mock.calls.at(-1)![1],
          ).toStrictEqual(baseline.receipt);

          expect(result)
            .toStrictEqual(baseline.result);

          expect(harness.documents)
            .toStrictEqual(originalDocuments);
        });

        it("excludes simultaneous changes to unrelated execution metadata", async () => {
          const baseline = await capture();

          const alternative =
            await captureSubcategoryMovementReceipt({
              sameDomain: !sameDomain,
              userId: "independent-user",
              operationId: "independent-operation",
              timestamp:
                "2027-01-01T00:00:00.000Z",
              payload: {
                categoryId,
              },
            });

          expect(alternative.request.payload)
            .toStrictEqual(
              baseline.request.payload,
            );

          expect(alternative.receipt)
            .toStrictEqual({
              ...baseline.receipt,
              id: "independent-operation",
              userId: "independent-user",
              completedAt:
                "2027-01-01T00:00:00.000Z",
            });

          expect(
            alternative.receipt.requestFingerprint,
          ).toBe(
            await expectedSubcategoryMovementFingerprint(
              alternative.request.payload,
            ),
          );

          expect(alternative.receiptPath)
            .not.toBe(baseline.receiptPath);

          expect(alternative.result)
            .toStrictEqual(baseline.result);
        });
      },
    );
  },
);

/* =========================================================
   Fingerprint property ordering fixtures
========================================================= */

const movementPayloadPropertyOrders = [
  ["categoryId", "entityId", "expectedVersion"],
  ["categoryId", "expectedVersion", "entityId"],
  ["entityId", "categoryId", "expectedVersion"],
  ["entityId", "expectedVersion", "categoryId"],
  ["expectedVersion", "categoryId", "entityId"],
  ["expectedVersion", "entityId", "categoryId"],
] as const;

const movementEnvelopePropertyOrders = [
  ["operationId", "operationType", "payload"],
  ["operationId", "payload", "operationType"],
  ["operationType", "operationId", "payload"],
  ["operationType", "payload", "operationId"],
  ["payload", "operationId", "operationType"],
  ["payload", "operationType", "operationId"],
] as const;

const movementRequestPropertyOrderCases =
  movementPayloadPropertyOrders.flatMap(
    (payloadOrder) =>
      movementEnvelopePropertyOrders.map(
        (envelopeOrder) => ({
          payloadOrder,
          envelopeOrder,
        }),
      ),
  );

/* =========================================================
   Fingerprint property ordering and determinism
========================================================= */

describe.each([false, true])(
  "Subcategory movement runner fingerprint property ordering (sameDomain=%s)",
  (sameDomain) => {
    describe.each([false, true])(
      "sameParent=%s",
      (sameParent) => {
        const categoryId = sameParent
          ? SOURCE_CATEGORY_ID
          : DESTINATION_CATEGORY_ID;

        function createOrderingHarness() {
          return createRunnerHarness({
            sameDomain,
            payload: {
              categoryId,
            },
          });
        }

        function captureBaseline() {
          return captureSubcategoryMovementReceipt({
            sameDomain,
            payload: {
              categoryId,
            },
          });
        }

        it.each(movementRequestPropertyOrderCases)(
          "preserves fingerprint for payload $payloadOrder and envelope $envelopeOrder",
          async ({
            payloadOrder,
            envelopeOrder,
          }) => {
            const baseline =
              await captureBaseline();

            const harness =
              createOrderingHarness();

            const reorderedPayload =
              Object.fromEntries(
                payloadOrder.map(
                  (key) => [
                    key,
                    harness.request.payload[key],
                  ],
                ),
              );

            const envelopeValues = {
              operationId:
                harness.request.operationId,
              operationType:
                harness.request.operationType,
              payload: reorderedPayload,
            };

            const reorderedRequest =
              Object.fromEntries(
                envelopeOrder.map(
                  (key) => [
                    key,
                    envelopeValues[key],
                  ],
                ),
              );

            expect(
              Object.keys(reorderedPayload),
            ).toStrictEqual([...payloadOrder]);

            expect(
              Object.keys(reorderedRequest),
            ).toStrictEqual([...envelopeOrder]);

            const originalRequest =
              structuredClone(reorderedRequest);

            const originalJson =
              JSON.stringify(reorderedRequest);

            const originalDocuments =
              structuredClone(harness.documents);

            const result = await harness.execute(
              reorderedRequest,
            );

            expect(result)
              .toStrictEqual(baseline.result);

            expect(
              harness.create.mock.calls.at(-1)![1],
            ).toStrictEqual(baseline.receipt);

            expect(harness.events)
              .toStrictEqual(baseline.events);

            expect(harness.readPaths())
              .toStrictEqual(
                baseline.readPaths(),
              );

            expect(harness.handler)
              .toHaveBeenCalledTimes(1);

            expect(harness.runTransaction)
              .toHaveBeenCalledTimes(1);

            expect(harness.createTimestamp)
              .toHaveBeenCalledTimes(1);

            expect(harness.generateEntityId)
              .not.toHaveBeenCalled();

            expect(
              harness.handler.mock.calls[0][0]
                .request,
            ).toStrictEqual(harness.request);

            expect(
              harness.handler.mock.calls[0][0]
                .request,
            ).not.toBe(reorderedRequest);

            expect(
              harness.handler.mock.calls[0][0]
                .request.payload,
            ).not.toBe(reorderedPayload);

            expect(reorderedRequest)
              .toStrictEqual(originalRequest);

            expect(
              JSON.stringify(reorderedRequest),
            ).toBe(originalJson);

            expect(harness.documents)
              .toStrictEqual(originalDocuments);
          },
        );

        it("accepts a frozen request envelope", async () => {
          const baseline =
            await captureBaseline();

          const harness =
            createOrderingHarness();

          const frozenRequest =
            Object.freeze({
              ...harness.request,
            });

          const before =
            JSON.stringify(frozenRequest);

          await expect(
            harness.execute(frozenRequest),
          ).resolves.toStrictEqual(
            baseline.result,
          );

          expect(
            harness.create.mock.calls.at(-1)![1],
          ).toStrictEqual(baseline.receipt);

          expect(
            JSON.stringify(frozenRequest),
          ).toBe(before);

          expect(
            Object.isFrozen(frozenRequest),
          ).toBe(true);
        });

        it("accepts a frozen movement payload", async () => {
          const baseline =
            await captureBaseline();

          const harness =
            createOrderingHarness();

          const frozenPayload =
            Object.freeze({
              ...harness.request.payload,
            });

          const request = {
            ...harness.request,
            payload: frozenPayload,
          };

          const before =
            JSON.stringify(request);

          await expect(
            harness.execute(request),
          ).resolves.toStrictEqual(
            baseline.result,
          );

          expect(
            harness.create.mock.calls.at(-1)![1],
          ).toStrictEqual(baseline.receipt);

          expect(
            JSON.stringify(request),
          ).toBe(before);

          expect(
            Object.isFrozen(frozenPayload),
          ).toBe(true);

          expect(
            harness.handler.mock.calls[0][0]
              .request.payload,
          ).not.toBe(frozenPayload);
        });

        it("accepts a fully frozen reordered request", async () => {
          const baseline =
            await captureBaseline();

          const harness =
            createOrderingHarness();

          const payload = Object.freeze({
            expectedVersion:
              harness.request.payload.expectedVersion,
            entityId:
              harness.request.payload.entityId,
            categoryId:
              harness.request.payload.categoryId,
          });

          const request = Object.freeze({
            payload,
            operationType:
              harness.request.operationType,
            operationId:
              harness.request.operationId,
          });

          const before =
            JSON.stringify(request);

          await expect(
            harness.execute(request),
          ).resolves.toStrictEqual(
            baseline.result,
          );

          expect(
            harness.create.mock.calls.at(-1)![1],
          ).toStrictEqual(baseline.receipt);

          expect(
            JSON.stringify(request),
          ).toBe(before);

          expect(Object.isFrozen(request))
            .toBe(true);

          expect(Object.isFrozen(payload))
            .toBe(true);

          expect(harness.events)
            .toStrictEqual(baseline.events);
        });

        it("preserves deterministic fingerprints across repeated reordered requests", async () => {
          const baseline =
            await captureBaseline();

          const expectedFingerprint =
            await expectedSubcategoryMovementFingerprint(
              baseline.request.payload,
            );

          const fingerprints =
            new Set<unknown>();

          for (
            const {
              payloadOrder,
              envelopeOrder,
            } of movementRequestPropertyOrderCases
          ) {
            const harness =
              createOrderingHarness();

            const payload =
              Object.fromEntries(
                payloadOrder.map(
                  (key) => [
                    key,
                    harness.request.payload[key],
                  ],
                ),
              );

            const values = {
              operationId:
                harness.request.operationId,
              operationType:
                harness.request.operationType,
              payload,
            };

            const request =
              Object.fromEntries(
                envelopeOrder.map(
                  (key) => [
                    key,
                    values[key],
                  ],
                ),
              );

            const result =
              await harness.execute(request);

            const receipt =
              harness.create.mock.calls.at(-1)![1] as Record<
                string,
                unknown
              >;

            fingerprints.add(
              receipt.requestFingerprint,
            );

            expect(receipt)
              .toStrictEqual(baseline.receipt);

            expect(result)
              .toStrictEqual(baseline.result);
          }

          expect(fingerprints.size).toBe(1);

          expect([...fingerprints])
            .toStrictEqual([
              expectedFingerprint,
            ]);
        });
      },
    );
  },
);
