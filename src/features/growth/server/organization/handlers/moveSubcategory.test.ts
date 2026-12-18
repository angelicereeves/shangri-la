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
   Fixture verification
========================================================= */

describe("Subcategory movement fixture", () => {
  it.each([false, true])(
    "constructs an authoritative hierarchy (sameDomain=%s)",
    (sameDomain) => {
      const harness = createHarness({ sameDomain });

      expect(harness.documents.size)
        .toBe(sameDomain ? 5 : 6);

      expect(harness.stored.entity.categoryId)
        .toBe(harness.sourceCategoryId);

      expect(harness.sourceCategory.entity.domainId)
        .toBe(harness.sourceDomainId);

      expect(harness.destinationCategory.entity.domainId)
        .toBe(harness.destinationDomainId);

      expect(
        harness.sourceDomainPath ===
          harness.destinationDomainPath,
      ).toBe(sameDomain);

      expect(harness.sourceReservationId)
        .not.toBe(harness.destinationReservationId);

      expect(
        harness.documents.has(
          harness.destinationReservationPath,
        ),
      ).toBe(false);

      expect(harness.events).toStrictEqual([]);

      harness.expectNoWrites();
    },
  );

  it.each([false, true])(
    "executes a valid movement (sameDomain=%s)",
    async (sameDomain) => {
      const harness = createHarness({ sameDomain });

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

      expect(harness.create).toHaveBeenCalledTimes(1);
      expect(harness.remove).toHaveBeenCalledTimes(1);
      expect(harness.set).toHaveBeenCalledTimes(1);
      expect(harness.update).not.toHaveBeenCalled();
    },
  );

  it("executes a valid same-parent movement", async () => {
    const harness = createHarness({
      payload: {
        categoryId: SOURCE_CATEGORY_ID,
      },
    });

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: false,
    });

    expect(harness.readPaths()).toStrictEqual([
      harness.entityPath,
      harness.sourceCategoryPath,
      harness.sourceDomainPath,
      harness.sourceReservationPath,
    ]);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Successful subcategory movements
========================================================= */

describe.each([false, true])(
  "Successful subcategory movement (sameDomain=%s)",
  (sameDomain) => {
    it("returns the canonical successful result", async () => {
      const harness = createHarness({ sameDomain });

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: harness.entityId,
        version: 2,
        changed: true,
      });
    });

    it("stages exactly one canonical entity replacement", async () => {
      const harness = createHarness({ sameDomain });

      await harness.execute();

      expect(harness.set).toHaveBeenCalledTimes(1);

      expect(harness.set).toHaveBeenCalledWith(
        expect.objectContaining({
          path: harness.entityPath,
        }),
        {
          ...harness.stored.document,
          categoryId: harness.destinationCategoryId,
          version: 2,
          updatedAt: UPDATED_AT,
        },
      );
    });

    it("acquires the canonical destination reservation", async () => {
      const harness = createHarness({ sameDomain });

      await harness.execute();

      expect(harness.create).toHaveBeenCalledTimes(1);

      expect(harness.create).toHaveBeenCalledWith(
        expect.objectContaining({
          path: harness.destinationReservationPath,
        }),
        {
          id: harness.destinationReservationId,
          userId: harness.userId,
          entityId: harness.entityId,
          scope: harness.destinationIdentity.scope,
          normalizedName:
            harness.destinationIdentity.normalizedName,
          createdAt: UPDATED_AT,
        },
      );
    });

    it("releases exactly the original reservation", async () => {
      const harness = createHarness({ sameDomain });

      await harness.execute();

      expect(harness.remove).toHaveBeenCalledTimes(1);

      expect(harness.remove).toHaveBeenCalledWith(
        expect.objectContaining({
          path: harness.sourceReservationPath,
        }),
      );
    });

    it("resolves both authoritative hierarchies", async () => {
      const harness = createHarness({ sameDomain });

      await harness.execute();

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.destinationCategoryPath,
        harness.destinationDomainPath,
        harness.sourceReservationPath,
        harness.destinationReservationPath,
      ]);
    });

    it("completes all authoritative reads before staging writes", async () => {
      const harness = createHarness({ sameDomain });

      await harness.execute();

      expect(harness.events).toStrictEqual([
        `get:${harness.entityPath}`,
        `get:${harness.sourceCategoryPath}`,
        `get:${harness.sourceDomainPath}`,
        `get:${harness.destinationCategoryPath}`,
        `get:${harness.destinationDomainPath}`,
        `get:${harness.sourceReservationPath}`,
        `get:${harness.destinationReservationPath}`,
        `create:${harness.destinationReservationPath}`,
        `delete:${harness.sourceReservationPath}`,
        `set:${harness.entityPath}`,
      ]);
    });

    it("stages exactly three persistence writes", async () => {
      const harness = createHarness({ sameDomain });

      await harness.execute();

      expect(harness.create).toHaveBeenCalledTimes(1);
      expect(harness.remove).toHaveBeenCalledTimes(1);
      expect(harness.set).toHaveBeenCalledTimes(1);
      expect(harness.update).not.toHaveBeenCalled();
    });

    it("does not stage writes against either hierarchy", async () => {
      const harness = createHarness({ sameDomain });

      await harness.execute();

      const writes = harness.events.filter(
        (event) => !event.startsWith("get:"),
      );

      for (const path of [
        harness.sourceCategoryPath,
        harness.destinationCategoryPath,
        harness.sourceDomainPath,
        harness.destinationDomainPath,
      ]) {
        expect(
          writes.some(
            (event) => event.endsWith(`:${path}`),
          ),
        ).toBe(false);
      }
    });

    it.each([
      "id",
      "userId",
      "kind",
      "schemaVersion",
      "name",
      "normalizedName",
      "description",
      "color",
      "icon",
      "order",
      "createdAt",
      "archivedAt",
    ] as const)(
      "preserves the stored %s field",
      async (field) => {
        const harness = createHarness({ sameDomain });

        await harness.execute();

        const document =
          harness.set.mock.calls[0]?.[1] as
            Record<string, unknown>;

        const original =
          harness.stored.document as
            Record<string, unknown>;

        expect(document[field]).toStrictEqual(
          original[field],
        );

        expect(
          Object.hasOwn(document, field),
        ).toBe(
          Object.hasOwn(original, field),
        );
      },
    );

    it("does not introduce a persisted domain relationship", async () => {
      const harness = createHarness({ sameDomain });

      await harness.execute();

      const document =
        harness.set.mock.calls[0]?.[1];

      expect(document).not.toHaveProperty("domainId");
    });

    it("does not mutate the supplied request", async () => {
      const harness = createHarness({ sameDomain });

      const original =
        structuredClone(harness.context.request);

      await harness.execute();

      expect(harness.context.request)
        .toStrictEqual(original);
    });

    it("does not mutate the loaded fixture documents", async () => {
      const harness = createHarness({ sameDomain });

      const original =
        structuredClone(harness.documents);

      await harness.execute();

      expect(harness.documents)
        .toStrictEqual(original);
    });

    it("uses the supplied authoritative timestamp", async () => {
      const timestamp =
        "2026-12-15T18:30:00.000Z";

      const harness = createHarness({
        sameDomain,
        timestamp,
      });

      await harness.execute();

      expect(harness.set.mock.calls[0]?.[1])
        .toMatchObject({
          updatedAt: timestamp,
        });

      expect(harness.create.mock.calls[0]?.[1])
        .toMatchObject({
          createdAt: timestamp,
        });
    });

    it("uses the supplied authoritative entity identifier", async () => {
      const harness = createHarness({
        sameDomain,
        entityId: "subcategory-alternative",
      });

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: "subcategory-alternative",
        version: 2,
        changed: true,
      });

      expect(harness.set.mock.calls[0]?.[1])
        .toMatchObject({
          id: "subcategory-alternative",
        });

      expect(harness.create.mock.calls[0]?.[1])
        .toMatchObject({
          entityId: "subcategory-alternative",
        });
    });

    it("scopes every authoritative read and write to the supplied user", async () => {
      const harness = createHarness({
        sameDomain,
        userId: "user-002",
      });

      await harness.execute();

      const prefix =
        `${COLLECTIONS.USERS}/user-002/`;

      for (const event of harness.events) {
        const path =
          event.slice(event.indexOf(":") + 1);

        expect(path.startsWith(prefix)).toBe(true);
      }

      expect(harness.set.mock.calls[0]?.[1])
        .toMatchObject({
          userId: "user-002",
        });

      expect(harness.create.mock.calls[0]?.[1])
        .toMatchObject({
          userId: "user-002",
        });
    });

    it("produces deterministic results across independent contexts", async () => {
      const first = createHarness({ sameDomain });
      const second = createHarness({ sameDomain });

      expect(await first.execute())
        .toStrictEqual(await second.execute());

      expect(first.events)
        .toStrictEqual(second.events);

      expect(first.set.mock.calls[0]?.[1])
        .toStrictEqual(second.set.mock.calls[0]?.[1]);

      expect(first.create.mock.calls[0]?.[1])
        .toStrictEqual(second.create.mock.calls[0]?.[1]);
    });
  },
);

/* =========================================================
   Unchanged subcategory movements
========================================================= */

describe.each([false, true])(
  "Unchanged subcategory movement (sameDomain=%s)",
  (sameDomain) => {
    function createUnchangedHarness(
      options: {
        userId?: string;
        entityId?: string;
        timestamp?: string;
      } = {},
    ) {
      return createHarness({
        ...options,
        sameDomain,
        payload: {
          categoryId: SOURCE_CATEGORY_ID,
        },
      });
    }

    it("returns the canonical unchanged result", async () => {
      const harness = createUnchangedHarness();

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: harness.entityId,
        version: 1,
        changed: false,
      });
    });

    it("resolves the complete source hierarchy", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.sourceReservationPath,
      ]);
    });

    it("does not resolve the unused destination category", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      expect(harness.readPaths()).not.toContain(
        harness.destinationCategoryPath,
      );
    });

    it("does not redundantly resolve the source category", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      expect(
        harness.readPaths().filter(
          (path) => path === harness.sourceCategoryPath,
        ),
      ).toHaveLength(1);
    });

    it("does not redundantly resolve the source domain", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      expect(
        harness.readPaths().filter(
          (path) => path === harness.sourceDomainPath,
        ),
      ).toHaveLength(1);
    });

    it("validates the existing name reservation", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      expect(
        harness.readPaths().filter(
          (path) =>
            path === harness.sourceReservationPath,
        ),
      ).toHaveLength(1);
    });

    it("does not resolve the unused destination reservation", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      expect(harness.readPaths()).not.toContain(
        harness.destinationReservationPath,
      );
    });

    it("stages no persistence writes", async () => {
      const harness = createUnchangedHarness();

      await harness.execute();

      harness.expectNoWrites();

      expect(harness.events).toStrictEqual([
        `get:${harness.entityPath}`,
        `get:${harness.sourceCategoryPath}`,
        `get:${harness.sourceDomainPath}`,
        `get:${harness.sourceReservationPath}`,
      ]);
    });

    it("preserves every loaded document", async () => {
      const harness = createUnchangedHarness();

      const original =
        structuredClone(harness.documents);

      await harness.execute();

      expect(harness.documents)
        .toStrictEqual(original);

      harness.expectNoWrites();
    });

    it("preserves the supplied request", async () => {
      const harness = createUnchangedHarness();

      const original =
        structuredClone(harness.context.request);

      await harness.execute();

      expect(harness.context.request)
        .toStrictEqual(original);
    });

    it("does not update metadata when the execution timestamp changes", async () => {
      const harness = createUnchangedHarness({
        timestamp: "2026-12-16T18:30:00.000Z",
      });

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: harness.entityId,
        version: 1,
        changed: false,
      });

      harness.expectNoWrites();
    });

    it("preserves an alternative authoritative entity identifier", async () => {
      const harness = createUnchangedHarness({
        entityId: "subcategory-alternative",
      });

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: "subcategory-alternative",
        version: 1,
        changed: false,
      });

      harness.expectNoWrites();
    });

    it("scopes every authoritative read to the supplied user", async () => {
      const harness = createUnchangedHarness({
        userId: "user-002",
      });

      await harness.execute();

      for (const path of harness.readPaths()) {
        expect(
          path.startsWith(
            `${COLLECTIONS.USERS}/user-002/`,
          ),
        ).toBe(true);
      }

      harness.expectNoWrites();
    });

    it("produces deterministic results across independent contexts", async () => {
      const first = createUnchangedHarness();
      const second = createUnchangedHarness();

      expect(await first.execute())
        .toStrictEqual(await second.execute());

      expect(first.events)
        .toStrictEqual(second.events);

      first.expectNoWrites();
      second.expectNoWrites();
    });

    it("does not depend on the unused destination category", async () => {
      const harness = createUnchangedHarness();

      harness.documents.delete(
        harness.destinationCategoryPath,
      );

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: harness.entityId,
        version: 1,
        changed: false,
      });

      harness.expectNoWrites();
    });

    it("does not depend on an unused destination reservation", async () => {
      const harness = createUnchangedHarness();

      harness.documents.set(
        harness.destinationReservationPath,
        {
          invalid: true,
        },
      );

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: harness.entityId,
        version: 1,
        changed: false,
      });

      expect(harness.readPaths()).not.toContain(
        harness.destinationReservationPath,
      );

      harness.expectNoWrites();
    });
  },
);

/* =========================================================
   Subcategory movement target validation
========================================================= */

describe.each([false, true])(
  "Subcategory movement target validation (sameParent=%s)",
  (sameParent) => {
    function createTargetHarness(
      payload: Partial<Payload> = {},
    ) {
      return createHarness({
        payload: {
          categoryId: sameParent
            ? SOURCE_CATEGORY_ID
            : DESTINATION_CATEGORY_ID,
          ...payload,
        },
      });
    }

    it("rejects a missing target subcategory", async () => {
      const harness = createTargetHarness();

      harness.documents.delete(harness.entityPath);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
      ]);

      harness.expectNoWrites();
    });

    it("rejects a target owned by another user", async () => {
      const harness = createTargetHarness();

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          userId: "foreign-user",
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
      ]);

      harness.expectNoWrites();
    });

    it("rejects a mismatched persisted entity identifier", async () => {
      const harness = createTargetHarness();

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          id: "subcategory-incorrect",
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
      ]);

      harness.expectNoWrites();
    });

    it("rejects a malformed target document", async () => {
      const harness = createTargetHarness();

      harness.documents.set(
        harness.entityPath,
        {
          invalid: true,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
      ]);

      harness.expectNoWrites();
    });

    it.each([2, 3, 10, 100])(
      "rejects a mismatched expected version of %s",
      async (expectedVersion) => {
        const harness = createTargetHarness({
          expectedVersion,
        });

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

        expect(harness.readPaths()).toStrictEqual([
          harness.entityPath,
        ]);

        harness.expectNoWrites();
      },
    );

    it.each([2, 5, 10, 100])(
      "rejects an outdated request against stored version %s",
      async (version) => {
        const harness = createTargetHarness({
          expectedVersion: 1,
        });

        harness.documents.set(
          harness.entityPath,
          {
            ...harness.stored.document,
            version,
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

        expect(harness.readPaths()).toStrictEqual([
          harness.entityPath,
        ]);

        harness.expectNoWrites();
      },
    );

    it.each([2, 5, 10, 100])(
      "accepts a matching stored version of %s",
      async (version) => {
        const harness = createTargetHarness({
          expectedVersion: version,
        });

        harness.documents.set(
          harness.entityPath,
          {
            ...harness.stored.document,
            version,
          },
        );

        await expect(
          harness.execute(),
        ).resolves.toStrictEqual({
          entityId: harness.entityId,
          version: sameParent
            ? version
            : version + 1,
          changed: !sameParent,
        });

        if (sameParent) {
          harness.expectNoWrites();
        } else {
          expect(harness.set)
            .toHaveBeenCalledTimes(1);

          expect(harness.set.mock.calls[0]?.[1])
            .toStrictEqual({
              ...harness.stored.document,
              categoryId:
                harness.destinationCategoryId,
              version: version + 1,
              updatedAt: UPDATED_AT,
            });

          expect(harness.create)
            .toHaveBeenCalledTimes(1);

          expect(harness.remove)
            .toHaveBeenCalledTimes(1);

          expect(harness.update)
            .not.toHaveBeenCalled();
        }
      },
    );
  },
);

/* =========================================================
   Target lifecycle and entity-kind validation
========================================================= */

describe.each([false, true])(
  "Subcategory movement target lifecycle (sameParent=%s)",
  (sameParent) => {
    function createLifecycleHarness(
      payload: Partial<Payload> = {},
    ) {
      return createHarness({
        payload: {
          categoryId: sameParent
            ? SOURCE_CATEGORY_ID
            : DESTINATION_CATEGORY_ID,
          ...payload,
        },
      });
    }

    it("rejects an archived target subcategory", async () => {
      const harness = createLifecycleHarness();

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          archivedAt: CREATED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INVALID_TRANSITION",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
      ]);

      harness.expectNoWrites();
    });

    it.each([2, 5, 10])(
      "rejects an archived target at matching version %s",
      async (version) => {
        const harness = createLifecycleHarness({
          expectedVersion: version,
        });

        harness.documents.set(
          harness.entityPath,
          {
            ...harness.stored.document,
            version,
            archivedAt: CREATED_AT,
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INVALID_TRANSITION",
        });

        expect(harness.readPaths()).toStrictEqual([
          harness.entityPath,
        ]);

        harness.expectNoWrites();
      },
    );

    it("rejects a category document occupying the target path", async () => {
      const harness = createLifecycleHarness();

      const category =
        createGrowthCategoryCandidate(
          {
            userId: harness.userId,
            generatedEntityId: harness.entityId,
            timestamp: CREATED_AT,
          },
          {
            domainId: harness.sourceDomainId,
            name: "Unexpected category",
            order: 4,
          },
        );

      harness.documents.set(
        harness.entityPath,
        structuredClone(category.document),
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
      ]);

      harness.expectNoWrites();
    });

    it("rejects a domain document occupying the target path", async () => {
      const harness = createLifecycleHarness();

      const domain =
        createGrowthDomainCandidate(
          {
            userId: harness.userId,
            generatedEntityId: harness.entityId,
            timestamp: CREATED_AT,
          },
          {
            name: "Unexpected domain",
            order: 4,
          },
        );

      harness.documents.set(
        harness.entityPath,
        structuredClone(domain.document),
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
      ]);

      harness.expectNoWrites();
    });

    it.each([
      "category",
      "domain",
      "tag",
      "unknown",
      "",
      null,
    ])(
      "rejects an incorrect target discriminator: %s",
      async (kind) => {
        const harness = createLifecycleHarness();

        harness.documents.set(
          harness.entityPath,
          {
            ...harness.stored.document,
            kind,
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.readPaths()).toStrictEqual([
          harness.entityPath,
        ]);

        harness.expectNoWrites();
      },
    );

    it("rejects a target without its entity discriminator", async () => {
      const harness = createLifecycleHarness();

      const document: Record<string, unknown> =
        structuredClone(harness.stored.document);

      delete document.kind;

      harness.documents.set(
        harness.entityPath,
        document,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
      ]);

      harness.expectNoWrites();
    });

    it("preserves every document when lifecycle validation fails", async () => {
      const harness = createLifecycleHarness();

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          archivedAt: CREATED_AT,
        },
      );

      const original =
        structuredClone(harness.documents);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INVALID_TRANSITION",
      });

      expect(harness.documents)
        .toStrictEqual(original);

      harness.expectNoWrites();
    });
  },
);

/* =========================================================
   Source hierarchy existence and integrity
========================================================= */

describe.each([false, true])(
  "Subcategory movement source hierarchy integrity (sameParent=%s)",
  (sameParent) => {
    function createSourceHarness() {
      return createHarness({
        payload: {
          categoryId: sameParent
            ? SOURCE_CATEGORY_ID
            : DESTINATION_CATEGORY_ID,
        },
      });
    }

    it("rejects a missing persisted source category", async () => {
      const harness = createSourceHarness();

      harness.documents.delete(
        harness.sourceCategoryPath,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
      ]);

      harness.expectNoWrites();
    });

    it("rejects a missing persisted source domain", async () => {
      const harness = createSourceHarness();

      harness.documents.delete(
        harness.sourceDomainPath,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
      ]);

      harness.expectNoWrites();
    });

    describe.each(["category", "domain"] as const)(
      "Source %s integrity",
      (ancestor) => {
        function resolveAncestor(
          harness: ReturnType<typeof createHarness>,
        ) {
          return ancestor === "category"
            ? {
                path: harness.sourceCategoryPath,
                document: harness.sourceCategory.document,
              }
            : {
                path: harness.sourceDomainPath,
                document: harness.sourceDomain.document,
              };
        }

        function expectedReads(
          harness: ReturnType<typeof createHarness>,
        ) {
          return ancestor === "category"
            ? [
                harness.entityPath,
                harness.sourceCategoryPath,
              ]
            : [
                harness.entityPath,
                harness.sourceCategoryPath,
                harness.sourceDomainPath,
              ];
        }

        it.each([
          [
            "foreign ownership",
            { userId: "foreign-user" },
          ],
          [
            "incorrect identifier",
            { id: "incorrect-ancestor" },
          ],
          [
            "invalid discriminator",
            { kind: "unknown" },
          ],
          [
            "invalid version",
            { version: 0 },
          ],
          [
            "invalid name",
            { name: "" },
          ],
          [
            "invalid creation timestamp",
            { createdAt: "invalid-timestamp" },
          ],
        ] as const)(
          "rejects %s",
          async (_label, corruption) => {
            const harness = createSourceHarness();

            const target = resolveAncestor(harness);

            harness.documents.set(
              target.path,
              {
                ...target.document,
                ...corruption,
              },
            );

            const original =
              structuredClone(harness.documents);

            await expect(
              harness.execute(),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            expect(harness.readPaths())
              .toStrictEqual(expectedReads(harness));

            expect(harness.documents)
              .toStrictEqual(original);

            harness.expectNoWrites();
          },
        );

        it("rejects a completely malformed ancestor", async () => {
          const harness = createSourceHarness();

          const target = resolveAncestor(harness);

          harness.documents.set(
            target.path,
            {
              invalid: true,
            },
          );

          await expect(
            harness.execute(),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(harness.readPaths())
            .toStrictEqual(expectedReads(harness));

          harness.expectNoWrites();
        });
      },
    );

    it("rejects a subcategory occupying the persisted source category path", async () => {
      const harness = createSourceHarness();

      const incorrectParent =
        createGrowthSubcategoryCandidate(
          {
            userId: harness.userId,
            generatedEntityId:
              harness.sourceCategoryId,
            timestamp: CREATED_AT,
          },
          {
            categoryId:
              harness.destinationCategoryId,
            name: "Unexpected subcategory",
            order: 0,
          },
        );

      harness.documents.set(
        harness.sourceCategoryPath,
        structuredClone(incorrectParent.document),
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
      ]);

      harness.expectNoWrites();
    });

    it("rejects a category occupying the persisted source domain path", async () => {
      const harness = createSourceHarness();

      const incorrectDomain =
        createGrowthCategoryCandidate(
          {
            userId: harness.userId,
            generatedEntityId:
              harness.sourceDomainId,
            timestamp: CREATED_AT,
          },
          {
            domainId:
              harness.destinationDomainId,
            name: "Unexpected category",
            order: 0,
          },
        );

      harness.documents.set(
        harness.sourceDomainPath,
        structuredClone(incorrectDomain.document),
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
      ]);

      harness.expectNoWrites();
    });

    it("rejects a broken persisted category relationship", async () => {
      const harness = createSourceHarness();

      const missingCategoryId =
        "missing-source-category";

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          categoryId: missingCategoryId,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_CATEGORIES}/${missingCategoryId}`,
      ]);

      harness.expectNoWrites();
    });

    it("rejects a broken persisted domain relationship", async () => {
      const harness = createSourceHarness();

      const missingDomainId =
        "missing-source-domain";

      harness.documents.set(
        harness.sourceCategoryPath,
        {
          ...harness.sourceCategory.document,
          domainId: missingDomainId,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_DOMAINS}/${missingDomainId}`,
      ]);

      harness.expectNoWrites();
    });
  },
);

/* =========================================================
   Source hierarchy availability
========================================================= */

describe.each([false, true])(
  "Subcategory movement source availability (sameParent=%s)",
  (sameParent) => {
    function createAvailabilityHarness(
      sameDomain = false,
    ) {
      return createHarness({
        sameDomain,
        payload: {
          categoryId: sameParent
            ? SOURCE_CATEGORY_ID
            : DESTINATION_CATEGORY_ID,
        },
      });
    }

    it.each([
      "category",
      "domain",
      "both",
    ] as const)(
      "rejects an archived source %s",
      async (ancestor) => {
        const harness =
          createAvailabilityHarness();

        if (
          ancestor === "category" ||
          ancestor === "both"
        ) {
          harness.documents.set(
            harness.sourceCategoryPath,
            {
              ...harness.sourceCategory.document,
              archivedAt: CREATED_AT,
            },
          );
        }

        if (
          ancestor === "domain" ||
          ancestor === "both"
        ) {
          harness.documents.set(
            harness.sourceDomainPath,
            {
              ...harness.sourceDomain.document,
              archivedAt: CREATED_AT,
            },
          );
        }

        const original =
          structuredClone(harness.documents);

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "REFERENCE_ARCHIVED",
        });

        expect(harness.readPaths()).toStrictEqual([
          harness.entityPath,
          harness.sourceCategoryPath,
          harness.sourceDomainPath,
        ]);

        expect(harness.documents)
          .toStrictEqual(original);

        harness.expectNoWrites();
      },
    );

    it("rejects an archived source category within a shared domain", async () => {
      const harness =
        createAvailabilityHarness(true);

      harness.documents.set(
        harness.sourceCategoryPath,
        {
          ...harness.sourceCategory.document,
          archivedAt: CREATED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
      ]);

      harness.expectNoWrites();
    });

    it("rejects an archived shared source domain", async () => {
      const harness =
        createAvailabilityHarness(true);

      harness.documents.set(
        harness.sourceDomainPath,
        {
          ...harness.sourceDomain.document,
          archivedAt: CREATED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
      ]);

      harness.expectNoWrites();
    });

    it("does not bypass an archived source category when the destination is available", async () => {
      const harness =
        createAvailabilityHarness();

      harness.documents.set(
        harness.sourceCategoryPath,
        {
          ...harness.sourceCategory.document,
          archivedAt: CREATED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      expect(harness.readPaths()).not.toContain(
        harness.destinationCategoryPath,
      );

      expect(harness.readPaths()).not.toContain(
        harness.destinationDomainPath,
      );

      expect(harness.readPaths()).not.toContain(
        harness.sourceReservationPath,
      );

      expect(harness.readPaths()).not.toContain(
        harness.destinationReservationPath,
      );

      harness.expectNoWrites();
    });

    it("does not bypass an archived source domain when the destination is available", async () => {
      const harness =
        createAvailabilityHarness();

      harness.documents.set(
        harness.sourceDomainPath,
        {
          ...harness.sourceDomain.document,
          archivedAt: CREATED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      expect(harness.readPaths()).not.toContain(
        harness.destinationCategoryPath,
      );

      expect(harness.readPaths()).not.toContain(
        harness.destinationDomainPath,
      );

      expect(harness.readPaths()).not.toContain(
        harness.sourceReservationPath,
      );

      expect(harness.readPaths()).not.toContain(
        harness.destinationReservationPath,
      );

      harness.expectNoWrites();
    });

    it.each([2, 5, 10])(
      "accepts active source ancestors at version %s",
      async (version) => {
        const harness =
          createAvailabilityHarness();

        harness.documents.set(
          harness.sourceCategoryPath,
          {
            ...harness.sourceCategory.document,
            version,
          },
        );

        harness.documents.set(
          harness.sourceDomainPath,
          {
            ...harness.sourceDomain.document,
            version,
          },
        );

        await expect(
          harness.execute(),
        ).resolves.toStrictEqual({
          entityId: harness.entityId,
          version: sameParent ? 1 : 2,
          changed: !sameParent,
        });

        if (sameParent) {
          harness.expectNoWrites();
        } else {
          expect(harness.set)
            .toHaveBeenCalledTimes(1);

          expect(harness.set.mock.calls[0]?.[0].path)
            .toBe(harness.entityPath);

          expect(harness.create)
            .toHaveBeenCalledTimes(1);

          expect(harness.remove)
            .toHaveBeenCalledTimes(1);

          expect(harness.update)
            .not.toHaveBeenCalled();
        }
      },
    );

    it("ignores an unrelated archived category", async () => {
      const harness =
        createAvailabilityHarness();

      const unrelatedCategoryId =
        "category-unrelated";

      const unrelatedCategory =
        createGrowthCategoryCandidate(
          {
            userId: harness.userId,
            generatedEntityId:
              unrelatedCategoryId,
            timestamp: CREATED_AT,
          },
          {
            domainId: harness.sourceDomainId,
            name: "Unrelated category",
            order: 10,
          },
        );

      const unrelatedPath =
        `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_CATEGORIES}/${unrelatedCategoryId}`;

      harness.documents.set(
        unrelatedPath,
        {
          ...unrelatedCategory.document,
          archivedAt: CREATED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: harness.entityId,
        version: sameParent ? 1 : 2,
        changed: !sameParent,
      });

      expect(harness.readPaths())
        .not.toContain(unrelatedPath);

      expect(
        harness.events.some(
          (event) =>
            event.endsWith(`:${unrelatedPath}`),
        ),
      ).toBe(false);
    });

    it("ignores an unrelated archived domain", async () => {
      const harness =
        createAvailabilityHarness();

      const unrelatedDomainId =
        "domain-unrelated";

      const unrelatedDomain =
        createGrowthDomainCandidate(
          {
            userId: harness.userId,
            generatedEntityId:
              unrelatedDomainId,
            timestamp: CREATED_AT,
          },
          {
            name: "Unrelated domain",
            order: 10,
          },
        );

      const unrelatedPath =
        `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_DOMAINS}/${unrelatedDomainId}`;

      harness.documents.set(
        unrelatedPath,
        {
          ...unrelatedDomain.document,
          archivedAt: CREATED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: harness.entityId,
        version: sameParent ? 1 : 2,
        changed: !sameParent,
      });

      expect(harness.readPaths())
        .not.toContain(unrelatedPath);

      expect(
        harness.events.some(
          (event) =>
            event.endsWith(`:${unrelatedPath}`),
        ),
      ).toBe(false);
    });
  },
);

/* =========================================================
   Destination hierarchy existence and integrity
========================================================= */

describe.each([false, true])(
  "Subcategory movement destination integrity (sameDomain=%s)",
  (sameDomain) => {
    function createDestinationHarness() {
      return createHarness({ sameDomain });
    }

    it("rejects a missing requested destination category", async () => {
      const harness = createDestinationHarness();

      harness.documents.delete(
        harness.destinationCategoryPath,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.destinationCategoryPath,
      ]);

      harness.expectNoWrites();
    });

    it("rejects a broken persisted destination domain relationship", async () => {
      const harness = createDestinationHarness();

      const missingDomainId =
        "missing-destination-domain";

      harness.documents.set(
        harness.destinationCategoryPath,
        {
          ...harness.destinationCategory.document,
          domainId: missingDomainId,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.destinationCategoryPath,
        `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_DOMAINS}/${missingDomainId}`,
      ]);

      harness.expectNoWrites();
    });

    it.each([
      [
        "foreign ownership",
        { userId: "foreign-user" },
      ],
      [
        "incorrect identifier",
        { id: "incorrect-destination" },
      ],
      [
        "invalid discriminator",
        { kind: "unknown" },
      ],
      [
        "invalid version",
        { version: 0 },
      ],
      [
        "invalid name",
        { name: "" },
      ],
      [
        "invalid creation timestamp",
        { createdAt: "invalid-timestamp" },
      ],
    ] as const)(
      "rejects destination category %s",
      async (_label, corruption) => {
        const harness = createDestinationHarness();

        harness.documents.set(
          harness.destinationCategoryPath,
          {
            ...harness.destinationCategory.document,
            ...corruption,
          },
        );

        const original =
          structuredClone(harness.documents);

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.readPaths()).toStrictEqual([
          harness.entityPath,
          harness.sourceCategoryPath,
          harness.sourceDomainPath,
          harness.destinationCategoryPath,
        ]);

        expect(harness.documents)
          .toStrictEqual(original);

        harness.expectNoWrites();
      },
    );

    it("rejects a completely malformed destination category", async () => {
      const harness = createDestinationHarness();

      harness.documents.set(
        harness.destinationCategoryPath,
        {
          invalid: true,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.destinationCategoryPath,
      ]);

      harness.expectNoWrites();
    });

    it("rejects a subcategory occupying the destination category path", async () => {
      const harness = createDestinationHarness();

      const incorrectDestination =
        createGrowthSubcategoryCandidate(
          {
            userId: harness.userId,
            generatedEntityId:
              harness.destinationCategoryId,
            timestamp: CREATED_AT,
          },
          {
            categoryId: harness.sourceCategoryId,
            name: "Unexpected subcategory",
            order: 0,
          },
        );

      harness.documents.set(
        harness.destinationCategoryPath,
        structuredClone(
          incorrectDestination.document,
        ),
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.destinationCategoryPath,
      ]);

      harness.expectNoWrites();
    });

    it("does not resolve reservations when destination integrity fails", async () => {
      const harness = createDestinationHarness();

      harness.documents.delete(
        harness.destinationCategoryPath,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(harness.readPaths()).not.toContain(
        harness.sourceReservationPath,
      );

      expect(harness.readPaths()).not.toContain(
        harness.destinationReservationPath,
      );

      harness.expectNoWrites();
    });
  },
);

/* =========================================================
   Independent destination domain integrity
========================================================= */

describe(
  "Subcategory movement independent destination domain integrity",
  () => {
    it("rejects a missing destination domain", async () => {
      const harness = createHarness();

      harness.documents.delete(
        harness.destinationDomainPath,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.destinationCategoryPath,
        harness.destinationDomainPath,
      ]);

      harness.expectNoWrites();
    });

    it.each([
      [
        "foreign ownership",
        { userId: "foreign-user" },
      ],
      [
        "incorrect identifier",
        { id: "incorrect-domain" },
      ],
      [
        "invalid discriminator",
        { kind: "unknown" },
      ],
      [
        "invalid version",
        { version: 0 },
      ],
      [
        "invalid name",
        { name: "" },
      ],
      [
        "invalid creation timestamp",
        { createdAt: "invalid-timestamp" },
      ],
    ] as const)(
      "rejects destination domain %s",
      async (_label, corruption) => {
        const harness = createHarness();

        harness.documents.set(
          harness.destinationDomainPath,
          {
            ...harness.destinationDomain.document,
            ...corruption,
          },
        );

        const original =
          structuredClone(harness.documents);

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.readPaths()).toStrictEqual([
          harness.entityPath,
          harness.sourceCategoryPath,
          harness.sourceDomainPath,
          harness.destinationCategoryPath,
          harness.destinationDomainPath,
        ]);

        expect(harness.documents)
          .toStrictEqual(original);

        harness.expectNoWrites();
      },
    );

    it("rejects a completely malformed destination domain", async () => {
      const harness = createHarness();

      harness.documents.set(
        harness.destinationDomainPath,
        {
          invalid: true,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.destinationCategoryPath,
        harness.destinationDomainPath,
      ]);

      harness.expectNoWrites();
    });

    it("rejects a category occupying the destination domain path", async () => {
      const harness = createHarness();

      const incorrectDomain =
        createGrowthCategoryCandidate(
          {
            userId: harness.userId,
            generatedEntityId:
              harness.destinationDomainId,
            timestamp: CREATED_AT,
          },
          {
            domainId: harness.sourceDomainId,
            name: "Unexpected category",
            order: 0,
          },
        );

      harness.documents.set(
        harness.destinationDomainPath,
        structuredClone(incorrectDomain.document),
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.destinationCategoryPath,
        harness.destinationDomainPath,
      ]);

      harness.expectNoWrites();
    });

    it("does not resolve reservations when destination domain integrity fails", async () => {
      const harness = createHarness();

      harness.documents.delete(
        harness.destinationDomainPath,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).not.toContain(
        harness.sourceReservationPath,
      );

      expect(harness.readPaths()).not.toContain(
        harness.destinationReservationPath,
      );

      harness.expectNoWrites();
    });
  },
);

/* =========================================================
   Destination hierarchy availability
========================================================= */

describe.each([false, true])(
  "Subcategory movement destination availability (sameDomain=%s)",
  (sameDomain) => {
    it("rejects an archived destination category", async () => {
      const harness = createHarness({ sameDomain });

      harness.documents.set(
        harness.destinationCategoryPath,
        {
          ...harness.destinationCategory.document,
          archivedAt: CREATED_AT,
        },
      );

      const original =
        structuredClone(harness.documents);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.destinationCategoryPath,
        harness.destinationDomainPath,
      ]);

      expect(harness.documents)
        .toStrictEqual(original);

      harness.expectNoWrites();
    });

    it("does not resolve reservations for an archived destination category", async () => {
      const harness = createHarness({ sameDomain });

      harness.documents.set(
        harness.destinationCategoryPath,
        {
          ...harness.destinationCategory.document,
          archivedAt: CREATED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      expect(harness.readPaths()).not.toContain(
        harness.sourceReservationPath,
      );

      expect(harness.readPaths()).not.toContain(
        harness.destinationReservationPath,
      );

      harness.expectNoWrites();
    });

    it.each([2, 5, 10, 100])(
      "accepts an active destination category at version %s",
      async (version) => {
        const harness = createHarness({ sameDomain });

        harness.documents.set(
          harness.destinationCategoryPath,
          {
            ...harness.destinationCategory.document,
            version,
          },
        );

        await expect(
          harness.execute(),
        ).resolves.toStrictEqual({
          entityId: harness.entityId,
          version: 2,
          changed: true,
        });

        expect(harness.set)
          .toHaveBeenCalledTimes(1);

        expect(harness.set.mock.calls[0]?.[0].path)
          .toBe(harness.entityPath);

        expect(harness.create)
          .toHaveBeenCalledTimes(1);

        expect(harness.remove)
          .toHaveBeenCalledTimes(1);

        expect(harness.update)
          .not.toHaveBeenCalled();
      },
    );

    it.each([2, 5, 10, 100])(
      "accepts an active destination domain at version %s",
      async (version) => {
        const harness = createHarness({ sameDomain });

        harness.documents.set(
          harness.destinationDomainPath,
          {
            ...harness.destinationDomain.document,
            version,
          },
        );

        await expect(
          harness.execute(),
        ).resolves.toStrictEqual({
          entityId: harness.entityId,
          version: 2,
          changed: true,
        });

        expect(harness.set)
          .toHaveBeenCalledTimes(1);

        expect(harness.set.mock.calls[0]?.[0].path)
          .toBe(harness.entityPath);

        expect(harness.create)
          .toHaveBeenCalledTimes(1);

        expect(harness.remove)
          .toHaveBeenCalledTimes(1);

        expect(harness.update)
          .not.toHaveBeenCalled();
      },
    );

    it("ignores an archived alternative category during a same-parent operation", async () => {
      const harness = createHarness({
        sameDomain,
        payload: {
          categoryId: SOURCE_CATEGORY_ID,
        },
      });

      harness.documents.set(
        harness.destinationCategoryPath,
        {
          ...harness.destinationCategory.document,
          archivedAt: CREATED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: harness.entityId,
        version: 1,
        changed: false,
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.sourceReservationPath,
      ]);

      harness.expectNoWrites();
    });
  },
);

/* =========================================================
   Independent destination domain availability
========================================================= */

describe(
  "Subcategory movement independent destination availability",
  () => {
    it.each([
      "domain",
      "both",
    ] as const)(
      "rejects archived destination ancestors: %s",
      async (ancestor) => {
        const harness = createHarness();

        harness.documents.set(
          harness.destinationDomainPath,
          {
            ...harness.destinationDomain.document,
            archivedAt: CREATED_AT,
          },
        );

        if (ancestor === "both") {
          harness.documents.set(
            harness.destinationCategoryPath,
            {
              ...harness.destinationCategory.document,
              archivedAt: CREATED_AT,
            },
          );
        }

        const original =
          structuredClone(harness.documents);

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "REFERENCE_ARCHIVED",
        });

        expect(harness.readPaths()).toStrictEqual([
          harness.entityPath,
          harness.sourceCategoryPath,
          harness.sourceDomainPath,
          harness.destinationCategoryPath,
          harness.destinationDomainPath,
        ]);

        expect(harness.documents)
          .toStrictEqual(original);

        harness.expectNoWrites();
      },
    );

    it("does not resolve reservations for an archived destination domain", async () => {
      const harness = createHarness();

      harness.documents.set(
        harness.destinationDomainPath,
        {
          ...harness.destinationDomain.document,
          archivedAt: CREATED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      expect(harness.readPaths()).not.toContain(
        harness.sourceReservationPath,
      );

      expect(harness.readPaths()).not.toContain(
        harness.destinationReservationPath,
      );

      harness.expectNoWrites();
    });

    it.each([
      "domain",
      "both",
    ] as const)(
      "ignores archived alternative ancestors during a same-parent operation: %s",
      async (ancestor) => {
        const harness = createHarness({
          payload: {
            categoryId: SOURCE_CATEGORY_ID,
          },
        });

        harness.documents.set(
          harness.destinationDomainPath,
          {
            ...harness.destinationDomain.document,
            archivedAt: CREATED_AT,
          },
        );

        if (ancestor === "both") {
          harness.documents.set(
            harness.destinationCategoryPath,
            {
              ...harness.destinationCategory.document,
              archivedAt: CREATED_AT,
            },
          );
        }

        await expect(
          harness.execute(),
        ).resolves.toStrictEqual({
          entityId: harness.entityId,
          version: 1,
          changed: false,
        });

        expect(harness.readPaths()).toStrictEqual([
          harness.entityPath,
          harness.sourceCategoryPath,
          harness.sourceDomainPath,
          harness.sourceReservationPath,
        ]);

        harness.expectNoWrites();
      },
    );
  },
);

/* =========================================================
   Source reservation existence and integrity
========================================================= */

describe.each([false, true])(
  "Subcategory movement source reservation integrity (sameParent=%s)",
  (sameParent) => {
    function createReservationHarness(
      sameDomain = false,
    ) {
      return createHarness({
        sameDomain,
        payload: {
          categoryId: sameParent
            ? SOURCE_CATEGORY_ID
            : DESTINATION_CATEGORY_ID,
        },
      });
    }

    function expectedReads(
      harness: ReturnType<typeof createHarness>,
    ) {
      return [
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        ...(
          sameParent
            ? []
            : [
                harness.destinationCategoryPath,
                harness.destinationDomainPath,
              ]
        ),
        harness.sourceReservationPath,
      ];
    }

    describe.each([false, true])(
      "Reservation validation (sameDomain=%s)",
      (sameDomain) => {
        it("rejects a missing source reservation", async () => {
          const harness =
            createReservationHarness(sameDomain);

          harness.documents.delete(
            harness.sourceReservationPath,
          );

          const original =
            structuredClone(harness.documents);

          await expect(
            harness.execute(),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(harness.readPaths())
            .toStrictEqual(expectedReads(harness));

          expect(harness.documents)
            .toStrictEqual(original);

          harness.expectNoWrites();
        });

        it.each([
          [
            "foreign ownership",
            { userId: "foreign-user" },
          ],
          [
            "incorrect reservation identifier",
            { id: "incorrect-reservation" },
          ],
          [
            "incorrect entity identifier",
            { entityId: "incorrect-subcategory" },
          ],
          [
            "incorrect normalized name",
            { normalizedName: "unrelated name" },
          ],
          [
            "empty normalized name",
            { normalizedName: "" },
          ],
          [
            "invalid creation timestamp",
            { createdAt: "invalid-timestamp" },
          ],
          [
            "invalid reservation scope",
            { scope: { kind: "unknown" } },
          ],
          [
            "incorrect reservation kind",
            { scope: { kind: "domain" } },
          ],
          [
            "incorrect category scope",
            {
              scope: {
                kind: "subcategory",
                categoryId: "incorrect-category",
              },
            },
          ],
        ] as const)(
          "rejects %s",
          async (_label, corruption) => {
            const harness =
              createReservationHarness(sameDomain);

            harness.documents.set(
              harness.sourceReservationPath,
              {
                ...harness.sourceReservation,
                ...corruption,
              },
            );

            const original =
              structuredClone(harness.documents);

            await expect(
              harness.execute(),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            expect(harness.readPaths())
              .toStrictEqual(expectedReads(harness));

            expect(harness.documents)
              .toStrictEqual(original);

            harness.expectNoWrites();
          },
        );

        it.each([
          "id",
          "userId",
          "entityId",
          "scope",
          "normalizedName",
          "createdAt",
        ] as const)(
          "rejects a reservation missing %s",
          async (field) => {
            const harness =
              createReservationHarness(sameDomain);

            const document: Record<string, unknown> =
              structuredClone(
                harness.sourceReservation,
              );

            delete document[field];

            harness.documents.set(
              harness.sourceReservationPath,
              document,
            );

            await expect(
              harness.execute(),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            expect(harness.readPaths())
              .toStrictEqual(expectedReads(harness));

            harness.expectNoWrites();
          },
        );

        it("rejects a completely malformed reservation", async () => {
          const harness =
            createReservationHarness(sameDomain);

          harness.documents.set(
            harness.sourceReservationPath,
            {
              invalid: true,
            },
          );

          await expect(
            harness.execute(),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(harness.readPaths())
            .toStrictEqual(expectedReads(harness));

          harness.expectNoWrites();
        });

        it("does not resolve the destination reservation when the source reservation is missing", async () => {
          const harness =
            createReservationHarness(sameDomain);

          harness.documents.delete(
            harness.sourceReservationPath,
          );

          await expect(
            harness.execute(),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(harness.readPaths())
            .not.toContain(
              harness.destinationReservationPath,
            );

          harness.expectNoWrites();
        });
      },
    );
  },
);

/* =========================================================
   Source reservation ownership and scope boundaries
========================================================= */

describe.each([false, true])(
  "Subcategory movement source reservation boundaries (sameParent=%s)",
  (sameParent) => {
    describe.each([false, true])(
      "Source reservation scope (sameDomain=%s)",
      (sameDomain) => {
        function createBoundaryHarness() {
          return createHarness({
            sameDomain,
            payload: {
              categoryId: sameParent
                ? SOURCE_CATEGORY_ID
                : DESTINATION_CATEGORY_ID,
            },
          });
        }

        function expectedReads(
          harness: ReturnType<typeof createHarness>,
        ) {
          return [
            harness.entityPath,
            harness.sourceCategoryPath,
            harness.sourceDomainPath,
            ...(
              sameParent
                ? []
                : [
                    harness.destinationCategoryPath,
                    harness.destinationDomainPath,
                  ]
            ),
            harness.sourceReservationPath,
          ];
        }

        it.each([false, true])(
          "rejects a reservation owned by another existing subcategory (archived=%s)",
          async (archived) => {
            const harness =
              createBoundaryHarness();

            const otherEntityId =
              "subcategory-other";

            const other =
              createGrowthSubcategoryCandidate(
                {
                  userId: harness.userId,
                  generatedEntityId: otherEntityId,
                  timestamp: CREATED_AT,
                },
                {
                  categoryId: harness.sourceCategoryId,
                  name: harness.stored.entity.name,
                  order: 10,
                },
              );

            const otherPath =
              `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_CATEGORIES}/${otherEntityId}`;

            harness.documents.set(
              otherPath,
              {
                ...other.document,
                ...(archived
                  ? { archivedAt: CREATED_AT }
                  : {}),
              },
            );

            harness.documents.set(
              harness.sourceReservationPath,
              {
                ...harness.sourceReservation,
                entityId: otherEntityId,
              },
            );

            const original =
              structuredClone(harness.documents);

            await expect(
              harness.execute(),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            expect(harness.readPaths())
              .toStrictEqual(expectedReads(harness));

            expect(harness.readPaths())
              .not.toContain(otherPath);

            expect(harness.documents)
              .toStrictEqual(original);

            harness.expectNoWrites();
          },
        );

        it("rejects a reservation assigned to the source category itself", async () => {
          const harness =
            createBoundaryHarness();

          harness.documents.set(
            harness.sourceReservationPath,
            {
              ...harness.sourceReservation,
              entityId: harness.sourceCategoryId,
            },
          );

          await expect(
            harness.execute(),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(harness.readPaths())
            .toStrictEqual(expectedReads(harness));

          harness.expectNoWrites();
        });

        it("rejects a reservation assigned to the source domain itself", async () => {
          const harness =
            createBoundaryHarness();

          harness.documents.set(
            harness.sourceReservationPath,
            {
              ...harness.sourceReservation,
              entityId: harness.sourceDomainId,
            },
          );

          await expect(
            harness.execute(),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(harness.readPaths())
            .toStrictEqual(expectedReads(harness));

          harness.expectNoWrites();
        });

        it("rejects a reservation using the destination category scope", async () => {
          const harness =
            createBoundaryHarness();

          harness.documents.set(
            harness.sourceReservationPath,
            {
              ...harness.sourceReservation,
              scope: harness.destinationIdentity.scope,
            },
          );

          await expect(
            harness.execute(),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(harness.readPaths())
            .toStrictEqual(expectedReads(harness));

          harness.expectNoWrites();
        });

        it("rejects a reservation using a category-level scope", async () => {
          const harness =
            createBoundaryHarness();

          harness.documents.set(
            harness.sourceReservationPath,
            {
              ...harness.sourceReservation,
              scope: {
                kind: "category",
                domainId: harness.sourceDomainId,
              },
            },
          );

          await expect(
            harness.execute(),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(harness.readPaths())
            .toStrictEqual(expectedReads(harness));

          harness.expectNoWrites();
        });

        it("rejects a reservation with an unexpected scope property", async () => {
          const harness =
            createBoundaryHarness();

          harness.documents.set(
            harness.sourceReservationPath,
            {
              ...harness.sourceReservation,
              scope: {
                ...harness.sourceIdentity.scope,
                domainId: harness.sourceDomainId,
              },
            },
          );

          await expect(
            harness.execute(),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(harness.readPaths())
            .toStrictEqual(expectedReads(harness));

          harness.expectNoWrites();
        });

        it("rejects a destination reservation substituted at the source path", async () => {
          const harness =
            createBoundaryHarness();

          harness.documents.set(
            harness.sourceReservationPath,
            {
              ...harness.sourceReservation,
              id: harness.destinationReservationId,
              scope: harness.destinationIdentity.scope,
              normalizedName:
                harness.destinationIdentity.normalizedName,
            },
          );

          await expect(
            harness.execute(),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(harness.readPaths())
            .toStrictEqual(expectedReads(harness));

          harness.expectNoWrites();
        });

        it("does not substitute an available destination reservation for a missing source reservation", async () => {
          const harness =
            createBoundaryHarness();

          harness.documents.delete(
            harness.sourceReservationPath,
          );

          harness.documents.set(
            harness.destinationReservationPath,
            {
              ...harness.sourceReservation,
              id: harness.destinationReservationId,
              scope: harness.destinationIdentity.scope,
              normalizedName:
                harness.destinationIdentity.normalizedName,
            },
          );

          const original =
            structuredClone(harness.documents);

          await expect(
            harness.execute(),
          ).rejects.toMatchObject({
            code: "INTEGRITY_ERROR",
          });

          expect(harness.readPaths())
            .toStrictEqual(expectedReads(harness));

          expect(harness.documents)
            .toStrictEqual(original);

          harness.expectNoWrites();
        });

        it("accepts a canonical source reservation", async () => {
          const harness =
            createBoundaryHarness();

          await expect(
            harness.execute(),
          ).resolves.toStrictEqual({
            entityId: harness.entityId,
            version: sameParent ? 1 : 2,
            changed: !sameParent,
          });

          if (sameParent) {
            harness.expectNoWrites();
          } else {
            expect(harness.create)
              .toHaveBeenCalledTimes(1);

            expect(harness.remove)
              .toHaveBeenCalledTimes(1);

            expect(harness.set)
              .toHaveBeenCalledTimes(1);

            expect(harness.update)
              .not.toHaveBeenCalled();
          }
        });
      },
    );
  },
);

/* =========================================================
   Destination reservation name conflicts
========================================================= */

describe.each([false, true])(
  "Subcategory movement destination name conflicts (sameDomain=%s)",
  (sameDomain) => {
    function seedDestinationHolder(
      harness: ReturnType<typeof createHarness>,
      archived = false,
    ) {
      const holderId = "subcategory-holder";

      const holder =
        createGrowthSubcategoryCandidate(
          {
            userId: harness.userId,
            generatedEntityId: holderId,
            timestamp: CREATED_AT,
          },
          {
            categoryId:
              harness.destinationCategoryId,
            name: harness.stored.entity.name,
            order: 10,
          },
        );

      const holderPath =
        `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_CATEGORIES}/${holderId}`;

      const holderDocument = {
        ...holder.document,
        ...(archived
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
        holderDocument,
      );

      harness.documents.set(
        harness.destinationReservationPath,
        reservation,
      );

      return {
        holderId,
        holderPath,
        holderDocument,
        reservation,
      };
    }

    it.each([false, true])(
      "rejects a legitimate destination name conflict (archived=%s)",
      async (archived) => {
        const harness = createHarness({ sameDomain });

        seedDestinationHolder(harness, archived);

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        harness.expectNoWrites();
      },
    );

    it.each([false, true])(
      "resolves the authoritative reservation holder (archived=%s)",
      async (archived) => {
        const harness = createHarness({ sameDomain });

        const holder =
          seedDestinationHolder(harness, archived);

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(harness.readPaths()).toStrictEqual([
          harness.entityPath,
          harness.sourceCategoryPath,
          harness.sourceDomainPath,
          harness.destinationCategoryPath,
          harness.destinationDomainPath,
          harness.sourceReservationPath,
          harness.destinationReservationPath,
          holder.holderPath,
          harness.destinationCategoryPath,
          harness.destinationDomainPath,
        ]);

        harness.expectNoWrites();
      },
    );

    it.each([false, true])(
      "preserves every document following a name conflict (archived=%s)",
      async (archived) => {
        const harness = createHarness({ sameDomain });

        seedDestinationHolder(harness, archived);

        const original =
          structuredClone(harness.documents);

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(harness.documents)
          .toStrictEqual(original);

        harness.expectNoWrites();
      },
    );

    it.each([false, true])(
      "preserves the original source reservation following a name conflict (archived=%s)",
      async (archived) => {
        const harness = createHarness({ sameDomain });

        seedDestinationHolder(harness, archived);

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(
          harness.documents.get(
            harness.sourceReservationPath,
          ),
        ).toStrictEqual(
          harness.sourceReservation,
        );

        harness.expectNoWrites();
      },
    );

    it.each([false, true])(
      "preserves the destination holder and reservation (archived=%s)",
      async (archived) => {
        const harness = createHarness({ sameDomain });

        const holder =
          seedDestinationHolder(harness, archived);

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(
          harness.documents.get(holder.holderPath),
        ).toStrictEqual(holder.holderDocument);

        expect(
          harness.documents.get(
            harness.destinationReservationPath,
          ),
        ).toStrictEqual(holder.reservation);

        harness.expectNoWrites();
      },
    );

    it.each([false, true])(
      "ignores an occupied alternative destination during a same-parent operation (archived=%s)",
      async (archived) => {
        const harness = createHarness({
          sameDomain,
          payload: {
            categoryId: SOURCE_CATEGORY_ID,
          },
        });

        const holder =
          seedDestinationHolder(harness, archived);

        const original =
          structuredClone(harness.documents);

        await expect(
          harness.execute(),
        ).resolves.toStrictEqual({
          entityId: harness.entityId,
          version: 1,
          changed: false,
        });

        expect(harness.readPaths()).toStrictEqual([
          harness.entityPath,
          harness.sourceCategoryPath,
          harness.sourceDomainPath,
          harness.sourceReservationPath,
        ]);

        expect(harness.readPaths())
          .not.toContain(holder.holderPath);

        expect(harness.documents)
          .toStrictEqual(original);

        harness.expectNoWrites();
      },
    );

    it.each([false, true])(
      "permits movement when the same name is reserved in an unrelated category (archived=%s)",
      async (archived) => {
        const harness = createHarness({ sameDomain });

        const unrelatedCategoryId =
          "category-unrelated";

        const unrelatedEntityId =
          "subcategory-unrelated";

        const unrelatedCategory =
          createGrowthCategoryCandidate(
            {
              userId: harness.userId,
              generatedEntityId:
                unrelatedCategoryId,
              timestamp: CREATED_AT,
            },
            {
              domainId: harness.destinationDomainId,
              name: "Unrelated category",
              order: 10,
            },
          );

        const unrelated =
          createGrowthSubcategoryCandidate(
            {
              userId: harness.userId,
              generatedEntityId:
                unrelatedEntityId,
              timestamp: CREATED_AT,
            },
            {
              categoryId: unrelatedCategoryId,
              name: harness.stored.entity.name,
              order: 10,
            },
          );

        const identity =
          deriveGrowthEntityReservationIdentity({
            kind: "subcategory",
            entity: unrelated.entity,
          });

        const reservationId =
          deriveGrowthOrganizationNameReservationId(
            identity,
          );

        const userPath =
          `${COLLECTIONS.USERS}/${harness.userId}`;

        const categoryPath =
          `${userPath}/${COLLECTIONS.GROWTH_CATEGORIES}/${unrelatedCategoryId}`;

        const entityPath =
          `${userPath}/${COLLECTIONS.GROWTH_CATEGORIES}/${unrelatedEntityId}`;

        const reservationPath =
          `${userPath}/${COLLECTIONS.GROWTH_UNIQUE_KEYS}/${reservationId}`;

        harness.documents.set(
          categoryPath,
          structuredClone(
            unrelatedCategory.document,
          ),
        );

        harness.documents.set(
          entityPath,
          {
            ...unrelated.document,
            ...(archived
              ? { archivedAt: CREATED_AT }
              : {}),
          },
        );

        harness.documents.set(
          reservationPath,
          {
            id: reservationId,
            userId: harness.userId,
            entityId: unrelatedEntityId,
            scope: identity.scope,
            normalizedName:
              identity.normalizedName,
            createdAt: CREATED_AT,
          },
        );

        expect(reservationId).not.toBe(
          harness.destinationReservationId,
        );

        expect(reservationId).not.toBe(
          harness.sourceReservationId,
        );

        await expect(
          harness.execute(),
        ).resolves.toStrictEqual({
          entityId: harness.entityId,
          version: 2,
          changed: true,
        });

        for (const path of [
          categoryPath,
          entityPath,
          reservationPath,
        ]) {
          expect(harness.readPaths())
            .not.toContain(path);

          expect(
            harness.events.some(
              (event) => event.endsWith(`:${path}`),
            ),
          ).toBe(false);
        }

        expect(harness.create)
          .toHaveBeenCalledTimes(1);

        expect(harness.remove)
          .toHaveBeenCalledTimes(1);

        expect(harness.set)
          .toHaveBeenCalledTimes(1);

        expect(harness.update)
          .not.toHaveBeenCalled();
      },
    );
  },
);

/* =========================================================
   Destination reservation document corruption
========================================================= */

describe.each([false, true])(
  "Subcategory movement destination reservation corruption (sameDomain=%s)",
  (sameDomain) => {
    function createCorruptionHarness() {
      const harness = createHarness({ sameDomain });

      const holderId = "subcategory-holder";

      const holder =
        createGrowthSubcategoryCandidate(
          {
            userId: harness.userId,
            generatedEntityId: holderId,
            timestamp: CREATED_AT,
          },
          {
            categoryId:
              harness.destinationCategoryId,
            name: harness.stored.entity.name,
            order: 10,
          },
        );

      const holderPath =
        `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_CATEGORIES}/${holderId}`;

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
        structuredClone(holder.document),
      );

      harness.documents.set(
        harness.destinationReservationPath,
        structuredClone(reservation),
      );

      return {
        harness,
        holderId,
        holderPath,
        holder,
        reservation,
      };
    }

    function expectedReads(
      harness: ReturnType<typeof createHarness>,
    ) {
      return [
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.destinationCategoryPath,
        harness.destinationDomainPath,
        harness.sourceReservationPath,
        harness.destinationReservationPath,
      ];
    }

    async function expectCorruptionRejected(
      fixture: ReturnType<
        typeof createCorruptionHarness
      >,
    ) {
      const { harness, holderPath } = fixture;

      const original =
        structuredClone(harness.documents);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths())
        .toStrictEqual(expectedReads(harness));

      expect(harness.readPaths())
        .not.toContain(holderPath);

      expect(harness.documents)
        .toStrictEqual(original);

      expect(
        harness.documents.get(
          harness.sourceReservationPath,
        ),
      ).toStrictEqual(
        harness.sourceReservation,
      );

      harness.expectNoWrites();
    }

    it.each([
      [
        "foreign ownership",
        { userId: "foreign-user" },
      ],
      [
        "incorrect reservation identifier",
        { id: "incorrect-reservation" },
      ],
      [
        "incorrect normalized name",
        { normalizedName: "unrelated name" },
      ],
      [
        "empty normalized name",
        { normalizedName: "" },
      ],
      [
        "invalid creation timestamp",
        { createdAt: "invalid-timestamp" },
      ],
      [
        "invalid reservation scope",
        { scope: { kind: "unknown" } },
      ],
      [
        "incorrect reservation kind",
        { scope: { kind: "domain" } },
      ],
      [
        "incorrect category scope",
        {
          scope: {
            kind: "subcategory",
            categoryId: "incorrect-category",
          },
        },
      ],
      [
        "empty holder identifier",
        { entityId: "" },
      ],
      [
        "invalid holder identifier",
        { entityId: "invalid/holder" },
      ],
      [
        "null holder identifier",
        { entityId: null },
      ],
    ] as const)(
      "rejects %s",
      async (_label, corruption) => {
        const fixture =
          createCorruptionHarness();

        fixture.harness.documents.set(
          fixture.harness.destinationReservationPath,
          {
            ...fixture.reservation,
            ...corruption,
          },
        );

        await expectCorruptionRejected(fixture);
      },
    );

    it.each([
      "id",
      "userId",
      "entityId",
      "scope",
      "normalizedName",
      "createdAt",
    ] as const)(
      "rejects a destination reservation missing %s",
      async (field) => {
        const fixture =
          createCorruptionHarness();

        const document: Record<string, unknown> =
          structuredClone(fixture.reservation);

        delete document[field];

        fixture.harness.documents.set(
          fixture.harness.destinationReservationPath,
          document,
        );

        await expectCorruptionRejected(fixture);
      },
    );

    it("rejects a completely malformed destination reservation", async () => {
      const fixture =
        createCorruptionHarness();

      fixture.harness.documents.set(
        fixture.harness.destinationReservationPath,
        {
          invalid: true,
        },
      );

      await expectCorruptionRejected(fixture);
    });

    it("rejects a reservation using the source category scope", async () => {
      const fixture =
        createCorruptionHarness();

      const { harness } = fixture;

      harness.documents.set(
        harness.destinationReservationPath,
        {
          ...fixture.reservation,
          scope: harness.sourceIdentity.scope,
        },
      );

      await expectCorruptionRejected(fixture);
    });

    it("rejects a reservation using a category-level scope", async () => {
      const fixture =
        createCorruptionHarness();

      const { harness } = fixture;

      harness.documents.set(
        harness.destinationReservationPath,
        {
          ...fixture.reservation,
          scope: {
            kind: "category",
            domainId:
              harness.destinationDomainId,
          },
        },
      );

      await expectCorruptionRejected(fixture);
    });

    it("rejects a reservation containing an unexpected scope property", async () => {
      const fixture =
        createCorruptionHarness();

      const { harness } = fixture;

      harness.documents.set(
        harness.destinationReservationPath,
        {
          ...fixture.reservation,
          scope: {
            ...harness.destinationIdentity.scope,
            domainId:
              harness.destinationDomainId,
          },
        },
      );

      await expectCorruptionRejected(fixture);
    });

    it("rejects a source reservation substituted at the destination path", async () => {
      const fixture =
        createCorruptionHarness();

      const { harness } = fixture;

      harness.documents.set(
        harness.destinationReservationPath,
        structuredClone(
          harness.sourceReservation,
        ),
      );

      await expectCorruptionRejected(fixture);
    });

    it("ignores a malformed alternative reservation during a same-parent operation", async () => {
      const harness = createHarness({
        sameDomain,
        payload: {
          categoryId: SOURCE_CATEGORY_ID,
        },
      });

      harness.documents.set(
        harness.destinationReservationPath,
        {
          invalid: true,
        },
      );

      const original =
        structuredClone(harness.documents);

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: harness.entityId,
        version: 1,
        changed: false,
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.sourceReservationPath,
      ]);

      expect(harness.documents)
        .toStrictEqual(original);

      harness.expectNoWrites();
    });

    it("permits movement when the destination reservation is absent", async () => {
      const harness = createHarness({ sameDomain });

      expect(
        harness.documents.has(
          harness.destinationReservationPath,
        ),
      ).toBe(false);

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: harness.entityId,
        version: 2,
        changed: true,
      });

      expect(harness.readPaths())
        .toStrictEqual(expectedReads(harness));

      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(harness.remove)
        .toHaveBeenCalledTimes(1);

      expect(harness.set)
        .toHaveBeenCalledTimes(1);

      expect(harness.update)
        .not.toHaveBeenCalled();
    });
  },
);

/* =========================================================
   Destination reservation holder integrity
========================================================= */

describe.each([false, true])(
  "Subcategory movement reservation holder integrity (sameDomain=%s)",
  (sameDomain) => {
    function createHolderHarness(
      archived = false,
    ) {
      const harness = createHarness({ sameDomain });

      const holderId = "subcategory-holder";

      const holder =
        createGrowthSubcategoryCandidate(
          {
            userId: harness.userId,
            generatedEntityId: holderId,
            timestamp: CREATED_AT,
          },
          {
            categoryId:
              harness.destinationCategoryId,
            name: harness.stored.entity.name,
            order: 10,
          },
        );

      const holderPath =
        `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_CATEGORIES}/${holderId}`;

      const holderDocument = {
        ...holder.document,
        ...(archived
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
        harness,
        holderId,
        holderPath,
        holderDocument,
        reservation,
      };
    }

    function expectedHolderReads(
      fixture: ReturnType<
        typeof createHolderHarness
      >,
    ) {
      const { harness, holderPath } = fixture;

      return [
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.destinationCategoryPath,
        harness.destinationDomainPath,
        harness.sourceReservationPath,
        harness.destinationReservationPath,
        holderPath,
      ];
    }

    async function expectHolderIntegrityFailure(
      fixture: ReturnType<
        typeof createHolderHarness
      >,
      expectedReads: string[],
    ) {
      const { harness } = fixture;

      const original =
        structuredClone(harness.documents);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths())
        .toStrictEqual(expectedReads);

      expect(harness.documents)
        .toStrictEqual(original);

      expect(
        harness.documents.get(
          harness.sourceReservationPath,
        ),
      ).toStrictEqual(
        harness.sourceReservation,
      );

      expect(
        harness.documents.get(
          harness.destinationReservationPath,
        ),
      ).toStrictEqual(
        fixture.reservation,
      );

      harness.expectNoWrites();
    }

    it("rejects an orphaned destination reservation", async () => {
      const fixture = createHolderHarness();

      fixture.harness.documents.delete(
        fixture.holderPath,
      );

      await expectHolderIntegrityFailure(
        fixture,
        expectedHolderReads(fixture),
      );
    });

    describe.each([false, true])(
      "Holder document integrity (archived=%s)",
      (archived) => {
        it.each([
          [
            "foreign ownership",
            { userId: "foreign-user" },
          ],
          [
            "incorrect identifier",
            { id: "incorrect-holder" },
          ],
          [
            "invalid discriminator",
            { kind: "unknown" },
          ],
          [
            "invalid version",
            { version: 0 },
          ],
          [
            "invalid name",
            { name: "" },
          ],
          [
            "invalid creation timestamp",
            { createdAt: "invalid-timestamp" },
          ],
        ] as const)(
          "rejects %s",
          async (_label, corruption) => {
            const fixture =
              createHolderHarness(archived);

            fixture.harness.documents.set(
              fixture.holderPath,
              {
                ...fixture.holderDocument,
                ...corruption,
              },
            );

            await expectHolderIntegrityFailure(
              fixture,
              expectedHolderReads(fixture),
            );
          },
        );

        it("rejects a completely malformed holder", async () => {
          const fixture =
            createHolderHarness(archived);

          fixture.harness.documents.set(
            fixture.holderPath,
            {
              invalid: true,
            },
          );

          await expectHolderIntegrityFailure(
            fixture,
            expectedHolderReads(fixture),
          );
        });

        it("rejects a category occupying the holder path", async () => {
          const fixture =
            createHolderHarness(archived);

          const { harness } = fixture;

          const incorrectHolder =
            createGrowthCategoryCandidate(
              {
                userId: harness.userId,
                generatedEntityId:
                  fixture.holderId,
                timestamp: CREATED_AT,
              },
              {
                domainId:
                  harness.destinationDomainId,
                name: harness.stored.entity.name,
                order: 10,
              },
            );

          harness.documents.set(
            fixture.holderPath,
            {
              ...incorrectHolder.document,
              ...(archived
                ? { archivedAt: CREATED_AT }
                : {}),
            },
          );

          await expectHolderIntegrityFailure(
            fixture,
            expectedHolderReads(fixture),
          );
        });

        it("rejects a holder with a different canonical name", async () => {
          const fixture =
            createHolderHarness(archived);

          const { harness } = fixture;

          const incorrectHolder =
            createGrowthSubcategoryCandidate(
              {
                userId: harness.userId,
                generatedEntityId:
                  fixture.holderId,
                timestamp: CREATED_AT,
              },
              {
                categoryId:
                  harness.destinationCategoryId,
                name: "Different subcategory name",
                order: 10,
              },
            );

          harness.documents.set(
            fixture.holderPath,
            {
              ...incorrectHolder.document,
              ...(archived
                ? { archivedAt: CREATED_AT }
                : {}),
            },
          );

          await expectHolderIntegrityFailure(
            fixture,
            [
              ...expectedHolderReads(fixture),
              harness.destinationCategoryPath,
              harness.destinationDomainPath,
            ],
          );
        });

        it("rejects a holder belonging to the source category", async () => {
          const fixture =
            createHolderHarness(archived);

          const { harness } = fixture;

          harness.documents.set(
            fixture.holderPath,
            {
              ...fixture.holderDocument,
              categoryId:
                harness.sourceCategoryId,
            },
          );

          await expectHolderIntegrityFailure(
            fixture,
            [
              ...expectedHolderReads(fixture),
              harness.sourceCategoryPath,
              harness.sourceDomainPath,
            ],
          );
        });

        it("rejects a holder with a missing persisted category", async () => {
          const fixture =
            createHolderHarness(archived);

          const { harness } = fixture;

          const missingCategoryId =
            "missing-holder-category";

          harness.documents.set(
            fixture.holderPath,
            {
              ...fixture.holderDocument,
              categoryId: missingCategoryId,
            },
          );

          await expectHolderIntegrityFailure(
            fixture,
            [
              ...expectedHolderReads(fixture),
              `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_CATEGORIES}/${missingCategoryId}`,
            ],
          );
        });

        it("rejects a holder whose category has a missing persisted domain", async () => {
          const fixture =
            createHolderHarness(archived);

          const { harness } = fixture;

          const categoryId =
            "category-holder-alternative";

          const missingDomainId =
            "missing-holder-domain";

          const category =
            createGrowthCategoryCandidate(
              {
                userId: harness.userId,
                generatedEntityId: categoryId,
                timestamp: CREATED_AT,
              },
              {
                domainId: missingDomainId,
                name: "Alternative holder category",
                order: 10,
              },
            );

          const categoryPath =
            `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_CATEGORIES}/${categoryId}`;

          harness.documents.set(
            categoryPath,
            structuredClone(category.document),
          );

          harness.documents.set(
            fixture.holderPath,
            {
              ...fixture.holderDocument,
              categoryId,
            },
          );

          await expectHolderIntegrityFailure(
            fixture,
            [
              ...expectedHolderReads(fixture),
              categoryPath,
              `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_DOMAINS}/${missingDomainId}`,
            ],
          );
        });

        it("classifies a canonical holder as a legitimate name conflict", async () => {
          const fixture =
            createHolderHarness(archived);

          const { harness } = fixture;

          const original =
            structuredClone(harness.documents);

          await expect(
            harness.execute(),
          ).rejects.toMatchObject({
            code: "VALIDATION_FAILED",
          });

          expect(harness.readPaths())
            .toStrictEqual([
              ...expectedHolderReads(fixture),
              harness.destinationCategoryPath,
              harness.destinationDomainPath,
            ]);

          expect(harness.documents)
            .toStrictEqual(original);

          harness.expectNoWrites();
        });
      },
    );
  },
);

/* =========================================================
   Timestamp boundaries
========================================================= */

describe.each([false, true])(
  "Subcategory movement timestamp boundaries (sameDomain=%s)",
  (sameDomain) => {
    it("allows a changed movement with an equal update timestamp", async () => {
      const harness = createHarness({
        sameDomain,
        timestamp: UPDATED_AT,
      });

      const original = {
        ...harness.stored.document,
        updatedAt: UPDATED_AT,
      };

      harness.documents.set(
        harness.entityPath,
        original,
      );

      await expect(
        harness.execute(),
      ).resolves.toEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

      expect(harness.set).toHaveBeenCalledTimes(1);

      expect(harness.set.mock.calls[0][1])
        .toStrictEqual({
          ...original,
          categoryId: harness.destinationCategoryId,
          version: 2,
          updatedAt: UPDATED_AT,
        });

      expect(harness.create).toHaveBeenCalledTimes(1);
      expect(harness.remove).toHaveBeenCalledTimes(1);
      expect(harness.update).not.toHaveBeenCalled();
    });

    it("rejects a changed movement preceding the previous update", async () => {
      const harness = createHarness({
        sameDomain,
        timestamp: CREATED_AT,
      });

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          updatedAt: UPDATED_AT,
        },
      );

      const original = structuredClone(
        harness.documents,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.destinationCategoryPath,
        harness.destinationDomainPath,
      ]);

      harness.expectNoWrites();

      expect(harness.documents)
        .toStrictEqual(original);
    });

    it("preserves metadata for an unchanged movement with an earlier timestamp", async () => {
      const harness = createHarness({
        sameDomain,
        timestamp: CREATED_AT,
        payload: {
          categoryId: SOURCE_CATEGORY_ID,
        },
      });

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          updatedAt: UPDATED_AT,
        },
      );

      const original = structuredClone(
        harness.documents,
      );

      await expect(
        harness.execute(),
      ).resolves.toEqual({
        entityId: ENTITY_ID,
        version: 1,
        changed: false,
      });

      expect(harness.readPaths()).toEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.sourceReservationPath,
      ]);

      harness.expectNoWrites();

      expect(harness.documents)
        .toStrictEqual(original);
    });
  },
);

/* =========================================================
   Version advancement and overflow boundaries
========================================================= */

describe.each([false, true])(
  "Subcategory movement version boundaries (sameDomain=%s)",
  (sameDomain) => {
    const maximumVersion = Number.MAX_SAFE_INTEGER;

    function createVersionHarness(
      storedVersion: number,
      expectedVersion: number,
      sameParent = false,
    ) {
      const harness = createHarness({
        sameDomain,
        payload: {
          expectedVersion,
          categoryId: sameParent
            ? SOURCE_CATEGORY_ID
            : DESTINATION_CATEGORY_ID,
        },
      });

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          version: storedVersion,
        },
      );

      return harness;
    }

    it("advances from the penultimate version to the maximum version", async () => {
      const harness = createVersionHarness(
        maximumVersion - 1,
        maximumVersion - 1,
      );

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: harness.entityId,
        version: maximumVersion,
        changed: true,
      });

      expect(harness.set)
        .toHaveBeenCalledTimes(1);

      expect(harness.set.mock.calls[0][1])
        .toStrictEqual({
          ...harness.stored.document,
          categoryId:
            harness.destinationCategoryId,
          version: maximumVersion,
          updatedAt: UPDATED_AT,
        });

      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(harness.remove)
        .toHaveBeenCalledTimes(1);

      expect(harness.update)
        .not.toHaveBeenCalled();
    });

    it("rejects changed movement at the maximum version", async () => {
      const harness = createVersionHarness(
        maximumVersion,
        maximumVersion,
      );

      const original =
        structuredClone(harness.documents);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "LIMIT_EXCEEDED",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.destinationCategoryPath,
        harness.destinationDomainPath,
      ]);

      expect(harness.documents)
        .toStrictEqual(original);

      harness.expectNoWrites();
    });

    it("preserves the maximum version during unchanged movement", async () => {
      const harness = createVersionHarness(
        maximumVersion,
        maximumVersion,
        true,
      );

      const original =
        structuredClone(harness.documents);

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: harness.entityId,
        version: maximumVersion,
        changed: false,
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.sourceReservationPath,
      ]);

      expect(harness.documents)
        .toStrictEqual(original);

      harness.expectNoWrites();
    });

    it("preserves the penultimate version during unchanged movement", async () => {
      const harness = createVersionHarness(
        maximumVersion - 1,
        maximumVersion - 1,
        true,
      );

      const original =
        structuredClone(harness.documents);

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: harness.entityId,
        version: maximumVersion - 1,
        changed: false,
      });

      expect(harness.documents)
        .toStrictEqual(original);

      harness.expectNoWrites();
    });

    describe.each([false, true])(
      "Version integrity (sameParent=%s)",
      (sameParent) => {
        it.each([
          1,
          maximumVersion - 2,
          maximumVersion - 1,
        ])(
          "rejects stale expected version %s at the ceiling",
          async (expectedVersion) => {
            const harness =
              createVersionHarness(
                maximumVersion,
                expectedVersion,
                sameParent,
              );

            const original =
              structuredClone(harness.documents);

            await expect(
              harness.execute(),
            ).rejects.toMatchObject({
              code: "VERSION_CONFLICT",
            });

            expect(harness.readPaths())
              .toStrictEqual([
                harness.entityPath,
              ]);

            expect(harness.documents)
              .toStrictEqual(original);

            harness.expectNoWrites();
          },
        );

        it.each([
          0,
          -1,
          1.5,
          maximumVersion + 1,
          Number.POSITIVE_INFINITY,
          Number.NEGATIVE_INFINITY,
          Number.NaN,
        ])(
          "rejects invalid persisted version %s",
          async (storedVersion) => {
            const harness =
              createVersionHarness(
                storedVersion,
                1,
                sameParent,
              );

            const original =
              structuredClone(harness.documents);

            await expect(
              harness.execute(),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            expect(harness.readPaths())
              .toStrictEqual([
                harness.entityPath,
              ]);

            expect(harness.documents)
              .toStrictEqual(original);

            harness.expectNoWrites();
          },
        );

        it("rejects a future expected version at the penultimate version", async () => {
          const harness =
            createVersionHarness(
              maximumVersion - 1,
              maximumVersion,
              sameParent,
            );

          await expect(
            harness.execute(),
          ).rejects.toMatchObject({
            code: "VERSION_CONFLICT",
          });

          expect(harness.readPaths())
            .toStrictEqual([
              harness.entityPath,
            ]);

          harness.expectNoWrites();
        });
      },
    );

    it("still requires a valid source reservation for an unchanged movement at the ceiling", async () => {
      const harness = createVersionHarness(
        maximumVersion,
        maximumVersion,
        true,
      );

      harness.documents.delete(
        harness.sourceReservationPath,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.sourceReservationPath,
      ]);

      harness.expectNoWrites();
    });

    it("rejects version overflow before resolving reservations", async () => {
      const harness = createVersionHarness(
        maximumVersion,
        maximumVersion,
      );

      harness.documents.delete(
        harness.sourceReservationPath,
      );

      harness.documents.set(
        harness.destinationReservationPath,
        { invalid: true },
      );

      const original =
        structuredClone(harness.documents);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "LIMIT_EXCEEDED",
      });

      expect(harness.readPaths())
        .not.toContain(
          harness.sourceReservationPath,
        );

      expect(harness.readPaths())
        .not.toContain(
          harness.destinationReservationPath,
        );

      expect(harness.documents)
        .toStrictEqual(original);

      harness.expectNoWrites();
    });
  },
);

/* =========================================================
   Destination identifier validation boundaries
========================================================= */

describe.each([false, true])(
  "Subcategory movement destination identifier validation (sameDomain=%s)",
  (sameDomain) => {
    it.each([
      ["empty identifier", ""],
      ["whitespace-only identifier", "   "],
      ["leading whitespace", " category"],
      ["trailing whitespace", "category "],
      ["document path", "category/child"],
      ["single dot", "."],
      ["double dot", ".."],
      ["reserved identifier", "__reserved__"],
      ["embedded null character", "category\u0000child"],
      ["embedded newline", "category\nchild"],
      ["embedded tab", "category\tchild"],
      ["delete control character", "category\u007fchild"],
      ["undefined identifier", undefined],
      ["null identifier", null],
      ["numeric identifier", 123],
      ["boolean identifier", true],
      ["object identifier", { id: "category" }],
      ["array identifier", ["category"]],
    ] as const)(
      "rejects %s before destination resolution",
      async (_label, destination) => {
        const harness = createHarness({
          sameDomain,
          payload: {
            categoryId:
              destination as unknown as string,
          },
        });

        const originalDocuments =
          structuredClone(harness.documents);

        const originalRequest =
          structuredClone(harness.context.request);

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
          message:
            "Invalid organization movement destination identifier.",
        });

        expect(harness.readPaths())
          .toStrictEqual([
            harness.entityPath,
            harness.sourceCategoryPath,
            harness.sourceDomainPath,
          ]);

        expect(harness.documents)
          .toStrictEqual(originalDocuments);

        expect(harness.context.request)
          .toStrictEqual(originalRequest);

        harness.expectNoWrites();
      },
    );

    it("rejects the subcategory becoming its own parent", async () => {
      const harness = createHarness({
        sameDomain,
        payload: {
          categoryId: ENTITY_ID,
        },
      });

      const original =
        structuredClone(harness.documents);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        message:
          "An organization entity cannot be its own parent.",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
      ]);

      expect(harness.documents)
        .toStrictEqual(original);

      harness.expectNoWrites();
    });

    it("rejects self-parenting with an alternative entity identifier", async () => {
      const entityId = "alternative-subcategory";

      const harness = createHarness({
        sameDomain,
        entityId,
        payload: {
          categoryId: entityId,
        },
      });

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        message:
          "An organization entity cannot be its own parent.",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
      ]);

      harness.expectNoWrites();
    });

    it("distinguishes a valid nonexistent destination from a malformed identifier", async () => {
      const destinationId =
        "nonexistent-category";

      const harness = createHarness({
        sameDomain,
        payload: {
          categoryId: destinationId,
        },
      });

      const destinationPath =
        `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_CATEGORIES}/${destinationId}`;

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        destinationPath,
      ]);

      harness.expectNoWrites();
    });

    it("does not mistake the current parent for a self-parenting operation", async () => {
      const harness = createHarness({
        sameDomain,
        payload: {
          categoryId: SOURCE_CATEGORY_ID,
        },
      });

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: harness.entityId,
        version: 1,
        changed: false,
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.sourceReservationPath,
      ]);

      harness.expectNoWrites();
    });

    it("rejects malformed destinations before checking reservation integrity", async () => {
      const harness = createHarness({
        sameDomain,
        payload: {
          categoryId: "invalid/category",
        },
      });

      harness.documents.delete(
        harness.sourceReservationPath,
      );

      harness.documents.set(
        harness.destinationReservationPath,
        { invalid: true },
      );

      const original =
        structuredClone(harness.documents);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
      ]);

      expect(harness.documents)
        .toStrictEqual(original);

      harness.expectNoWrites();
    });

    it("prioritizes authoritative source integrity over malformed destination validation", async () => {
      const harness = createHarness({
        sameDomain,
        payload: {
          categoryId: "invalid/category",
        },
      });

      harness.documents.delete(
        harness.sourceCategoryPath,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.sourceCategoryPath,
      ]);

      harness.expectNoWrites();
    });
  },
);

/* =========================================================
   Optional presentation field preservation
========================================================= */

describe.each([false, true])(
  "Subcategory movement optional presentation preservation (sameDomain=%s)",
  (sameDomain) => {
    describe.each([false, true])(
      "Presentation combinations (sameParent=%s)",
      (sameParent) => {
        const combinations = [
          [],
          ["description"],
          ["color"],
          ["icon"],
          ["description", "color"],
          ["description", "icon"],
          ["color", "icon"],
          ["description", "color", "icon"],
        ] as const;

        it.each(
          combinations.map(
            (fields) => ({
              label:
                fields.length === 0
                  ? "none"
                  : fields.join(", "),
              fields,
            }),
          ),
        )(
          "preserves presentation with omitted fields: $label",
          async ({ fields }) => {
            const harness = createHarness({
              sameDomain,
              payload: {
                categoryId: sameParent
                  ? SOURCE_CATEGORY_ID
                  : DESTINATION_CATEGORY_ID,
              },
            });

            const document:
              Record<string, unknown> = {
                ...harness.stored.document,
              };

            for (const field of fields) {
              delete document[field];
            }

            harness.documents.set(
              harness.entityPath,
              document,
            );

            const original =
              structuredClone(harness.documents);

            const originalRequest =
              structuredClone(
                harness.context.request,
              );

            await expect(
              harness.execute(),
            ).resolves.toStrictEqual({
              entityId: harness.entityId,
              version: sameParent ? 1 : 2,
              changed: !sameParent,
            });

            if (sameParent) {
              harness.expectNoWrites();

              expect(harness.readPaths())
                .toStrictEqual([
                  harness.entityPath,
                  harness.sourceCategoryPath,
                  harness.sourceDomainPath,
                  harness.sourceReservationPath,
                ]);
            } else {
              expect(harness.set)
                .toHaveBeenCalledTimes(1);

              const written =
                harness.set.mock.calls[0][1] as
                  Record<string, unknown>;

              expect(written).toStrictEqual({
                ...document,
                categoryId:
                  harness.destinationCategoryId,
                version: 2,
                updatedAt: UPDATED_AT,
              });

              for (const field of [
                "description",
                "color",
                "icon",
              ] as const) {
                expect(
                  Object.hasOwn(written, field),
                ).toBe(
                  Object.hasOwn(document, field),
                );

                expect(written[field])
                  .toStrictEqual(document[field]);
              }

              expect(written)
                .not.toHaveProperty("domainId");

              expect(written)
                .not.toHaveProperty("archivedAt");

              expect(harness.create)
                .toHaveBeenCalledTimes(1);

              expect(harness.remove)
                .toHaveBeenCalledTimes(1);

              expect(harness.update)
                .not.toHaveBeenCalled();

              expect(harness.readPaths())
                .toStrictEqual([
                  harness.entityPath,
                  harness.sourceCategoryPath,
                  harness.sourceDomainPath,
                  harness.destinationCategoryPath,
                  harness.destinationDomainPath,
                  harness.sourceReservationPath,
                  harness.destinationReservationPath,
                ]);
            }

            expect(harness.documents)
              .toStrictEqual(original);

            expect(harness.context.request)
              .toStrictEqual(originalRequest);
          },
        );

        it.each([
          {
            description: "",
          },
          {
            description:
              "A different presentation description.",
          },
          {
            color: "#ABCDEF",
          },
          {
            color: "#000000",
          },
          {
            color: "#ffffff",
          },
          {
            icon: "book-open",
          },
          {
            icon: "a",
          },
          {
            icon: "a".repeat(100),
          },
          {
            order: 0,
          },
          {
            order: Number.MAX_SAFE_INTEGER,
          },
          {
            description: "",
            color: "#ABCDEF",
            icon: "book-open",
            order: Number.MAX_SAFE_INTEGER,
          },
        ])(
          "preserves alternative presentation values %j",
          async (changes) => {
            const harness = createHarness({
              sameDomain,
              payload: {
                categoryId: sameParent
                  ? SOURCE_CATEGORY_ID
                  : DESTINATION_CATEGORY_ID,
              },
            });

            const document = {
              ...harness.stored.document,
              ...changes,
            };

            harness.documents.set(
              harness.entityPath,
              document,
            );

            const original =
              structuredClone(harness.documents);

            await expect(
              harness.execute(),
            ).resolves.toStrictEqual({
              entityId: harness.entityId,
              version: sameParent ? 1 : 2,
              changed: !sameParent,
            });

            if (sameParent) {
              harness.expectNoWrites();
            } else {
              expect(harness.set)
                .toHaveBeenCalledTimes(1);

              expect(harness.set.mock.calls[0][1])
                .toStrictEqual({
                  ...document,
                  categoryId:
                    harness.destinationCategoryId,
                  version: 2,
                  updatedAt: UPDATED_AT,
                });

              expect(harness.create)
                .toHaveBeenCalledTimes(1);

              expect(harness.remove)
                .toHaveBeenCalledTimes(1);

              expect(harness.update)
                .not.toHaveBeenCalled();
            }

            expect(harness.documents)
              .toStrictEqual(original);
          },
        );
      },
    );
  },
);

/* =========================================================
   Noncanonical persisted presentation integrity
========================================================= */

describe.each([false, true])(
  "Subcategory movement noncanonical presentation integrity (sameDomain=%s)",
  (sameDomain) => {
    describe.each([false, true])(
      "Persisted presentation integrity (sameParent=%s)",
      (sameParent) => {
        function createPresentationHarness() {
          return createHarness({
            sameDomain,
            payload: {
              categoryId: sameParent
                ? SOURCE_CATEGORY_ID
                : DESTINATION_CATEGORY_ID,
            },
          });
        }

        const corruptions: [
          string,
          string,
          unknown,
        ][] = [
          // Description integrity
          ["undefined description", "description", undefined],
          ["null description", "description", null],
          ["numeric description", "description", 123],
          ["boolean description", "description", true],
          ["object description", "description", {}],
          ["array description", "description", ["text"]],
          ["leading description whitespace", "description", " text"],
          ["trailing description whitespace", "description", "text "],
          ["whitespace-only description", "description", "   "],
          ["oversized description", "description", "a".repeat(5001)],

          // Color integrity
          ["undefined color", "color", undefined],
          ["null color", "color", null],
          ["numeric color", "color", 123456],
          ["boolean color", "color", false],
          ["empty color", "color", ""],
          ["short hexadecimal color", "color", "#abc"],
          ["missing color prefix", "color", "123456"],
          ["invalid hexadecimal color", "color", "#GGGGGG"],
          ["eight-digit color", "color", "#12345678"],
          ["color whitespace", "color", " #123456"],

          // Icon integrity
          ["undefined icon", "icon", undefined],
          ["null icon", "icon", null],
          ["numeric icon", "icon", 123],
          ["empty icon", "icon", ""],
          ["uppercase icon", "icon", "Book"],
          ["icon with spaces", "icon", "book open"],
          ["icon with underscore", "icon", "book_open"],
          ["leading icon hyphen", "icon", "-book"],
          ["trailing icon hyphen", "icon", "book-"],
          ["consecutive icon hyphens", "icon", "book--open"],
          ["numeric initial icon", "icon", "1book"],
          ["oversized icon", "icon", "a".repeat(101)],

          // Ordering integrity
          ["undefined order", "order", undefined],
          ["null order", "order", null],
          ["negative order", "order", -1],
          ["fractional order", "order", 1.5],
          ["string order", "order", "4"],
          ["boolean order", "order", true],
          ["unsafe integer order", "order", Number.MAX_SAFE_INTEGER + 1],
          ["infinite order", "order", Number.POSITIVE_INFINITY],
          ["NaN order", "order", Number.NaN],

          // Name integrity
          ["undefined name", "name", undefined],
          ["null name", "name", null],
          ["empty name", "name", ""],
          ["whitespace-only name", "name", "   "],
          ["noncanonical leading name whitespace", "name", " Frontend development"],
          ["noncanonical trailing name whitespace", "name", "Frontend development "],
          ["oversized name", "name", "a".repeat(101)],
          ["undefined normalized name", "normalizedName", undefined],
          ["null normalized name", "normalizedName", null],
          ["empty normalized name", "normalizedName", ""],
          ["mismatched normalized name", "normalizedName", "unrelated name"],

          // Strict persisted document shape
          ["unexpected presentation property", "subtitle", "Unexpected"],
          ["unexpected undefined property", "subtitle", undefined],
          ["unexpected domain relationship", "domainId", SOURCE_DOMAIN_ID],
          ["undefined archival timestamp", "archivedAt", undefined],
        ];

        it.each(corruptions)(
          "rejects %s without repairing persisted data",
          async (_label, field, value) => {
            const harness =
              createPresentationHarness();

            const document:
              Record<string, unknown> = {
                ...harness.stored.document,
                [field]: value,
              };

            harness.documents.set(
              harness.entityPath,
              document,
            );

            const original =
              structuredClone(harness.documents);

            const originalRequest =
              structuredClone(
                harness.context.request,
              );

            await expect(
              harness.execute(),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            expect(harness.readPaths())
              .toStrictEqual([
                harness.entityPath,
              ]);

            expect(harness.documents)
              .toStrictEqual(original);

            expect(harness.context.request)
              .toStrictEqual(originalRequest);

            harness.expectNoWrites();
          },
        );

        it.each([
          "name",
          "normalizedName",
          "order",
        ] as const)(
          "rejects a missing required %s field",
          async (field) => {
            const harness =
              createPresentationHarness();

            const document:
              Record<string, unknown> = {
                ...harness.stored.document,
              };

            delete document[field];

            harness.documents.set(
              harness.entityPath,
              document,
            );

            const original =
              structuredClone(harness.documents);

            await expect(
              harness.execute(),
            ).rejects.toMatchObject({
              code: "INTEGRITY_ERROR",
            });

            expect(harness.readPaths())
              .toStrictEqual([
                harness.entityPath,
              ]);

            expect(harness.documents)
              .toStrictEqual(original);

            harness.expectNoWrites();
          },
        );

        it("preserves a description at the maximum supported length", async () => {
          const harness =
            createPresentationHarness();

          const description = "a".repeat(5000);

          const document = {
            ...harness.stored.document,
            description,
          };

          harness.documents.set(
            harness.entityPath,
            document,
          );

          const original =
            structuredClone(harness.documents);

          await expect(
            harness.execute(),
          ).resolves.toStrictEqual({
            entityId: harness.entityId,
            version: sameParent ? 1 : 2,
            changed: !sameParent,
          });

          if (sameParent) {
            harness.expectNoWrites();
          } else {
            expect(harness.set)
              .toHaveBeenCalledTimes(1);

            expect(harness.set.mock.calls[0][1])
              .toStrictEqual({
                ...document,
                categoryId:
                  harness.destinationCategoryId,
                version: 2,
                updatedAt: UPDATED_AT,
              });

            expect(harness.create)
              .toHaveBeenCalledTimes(1);

            expect(harness.remove)
              .toHaveBeenCalledTimes(1);

            expect(harness.update)
              .not.toHaveBeenCalled();
          }

          expect(harness.documents)
            .toStrictEqual(original);
        });
      },
    );
  },
);

/* =========================================================
   Destination identifier length boundaries
========================================================= */

describe.each([false, true])(
  "Subcategory movement destination identifier length boundaries (sameDomain=%s)",
  (sameDomain) => {
    it.each([151, 152, 300])(
      "rejects a destination identifier of length %s",
      async (length) => {
        const harness = createHarness({
          sameDomain,
          payload: {
            categoryId: "a".repeat(length),
          },
        });

        const original =
          structuredClone(harness.documents);

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
          message:
            "Invalid organization movement destination identifier.",
        });

        expect(harness.readPaths())
          .toStrictEqual([
            harness.entityPath,
            harness.sourceCategoryPath,
            harness.sourceDomainPath,
          ]);

        expect(harness.documents)
          .toStrictEqual(original);

        harness.expectNoWrites();
      },
    );

    it.each([1, 149, 150])(
      "accepts a structurally valid destination identifier of length %s",
      async (length) => {
        const destinationId =
          "a".repeat(length);

        const harness = createHarness({
          sameDomain,
          payload: {
            categoryId: destinationId,
          },
        });

        const destinationPath =
          `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_CATEGORIES}/${destinationId}`;

        const original =
          structuredClone(harness.documents);

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "REFERENCE_NOT_FOUND",
        });

        expect(harness.readPaths())
          .toStrictEqual([
            harness.entityPath,
            harness.sourceCategoryPath,
            harness.sourceDomainPath,
            destinationPath,
          ]);

        expect(harness.documents)
          .toStrictEqual(original);

        harness.expectNoWrites();
      },
    );
  },
);

/* =========================================================
   Strict authoritative transaction ordering
========================================================= */

describe.each([false, true])(
  "Subcategory movement strict transaction ordering (sameDomain=%s)",
  (sameDomain) => {
    describe.each([false, true])(
      "Transaction boundaries (sameParent=%s)",
      (sameParent) => {
        function createOrderingHarness() {
          return createHarness({
            sameDomain,
            payload: {
              categoryId: sameParent
                ? SOURCE_CATEGORY_ID
                : DESTINATION_CATEGORY_ID,
            },
          });
        }

        function expectedReadPaths(
          harness: ReturnType<typeof createHarness>,
        ) {
          return [
            harness.entityPath,
            harness.sourceCategoryPath,
            harness.sourceDomainPath,
            ...(
              sameParent
                ? []
                : [
                    harness.destinationCategoryPath,
                    harness.destinationDomainPath,
                  ]
            ),
            harness.sourceReservationPath,
            ...(
              sameParent
                ? []
                : [
                    harness.destinationReservationPath,
                  ]
            ),
          ];
        }

        it("completes every authoritative read before staging writes", async () => {
          const harness =
            createOrderingHarness();

          const expectedReads =
            expectedReadPaths(harness);

          const originalDocuments =
            structuredClone(harness.documents);

          const originalRequest =
            structuredClone(harness.context.request);

          const originalGet =
            harness.get.getMockImplementation()!;

          const originalCreate =
            harness.create.getMockImplementation()!;

          const originalRemove =
            harness.remove.getMockImplementation()!;

          const originalSet =
            harness.set.getMockImplementation()!;

          const completedReads: string[] = [];

          let writesStarted = false;

          harness.get.mockImplementation(
            async (ref) => {
              expect(writesStarted).toBe(false);

              const snapshot =
                await originalGet(ref);

              completedReads.push(ref.path);

              return snapshot;
            },
          );

          function assertWriteBoundary() {
            expect(sameParent).toBe(false);

            expect(completedReads)
              .toStrictEqual(expectedReads);

            writesStarted = true;
          }

          harness.create.mockImplementation(
            (ref, document) => {
              assertWriteBoundary();

              expect(harness.remove)
                .not.toHaveBeenCalled();

              expect(harness.set)
                .not.toHaveBeenCalled();

              return originalCreate(ref, document);
            },
          );

          harness.remove.mockImplementation(
            (ref) => {
              assertWriteBoundary();

              expect(harness.create)
                .toHaveBeenCalledTimes(1);

              expect(harness.set)
                .not.toHaveBeenCalled();

              return originalRemove(ref);
            },
          );

          harness.set.mockImplementation(
            (ref, document) => {
              assertWriteBoundary();

              expect(harness.create)
                .toHaveBeenCalledTimes(1);

              expect(harness.remove)
                .toHaveBeenCalledTimes(1);

              return originalSet(ref, document);
            },
          );

          harness.update.mockImplementation(
            () => {
              throw new Error(
                "Unexpected partial document update.",
              );
            },
          );

          await expect(
            harness.execute(),
          ).resolves.toStrictEqual({
            entityId: harness.entityId,
            version: sameParent ? 1 : 2,
            changed: !sameParent,
          });

          expect(completedReads)
            .toStrictEqual(expectedReads);

          expect(harness.readPaths())
            .toStrictEqual(expectedReads);

          expect(writesStarted)
            .toBe(!sameParent);

          expect(harness.events)
            .toStrictEqual([
              ...expectedReads.map(
                (path) => `get:${path}`,
              ),
              ...(
                sameParent
                  ? []
                  : [
                      `create:${harness.destinationReservationPath}`,
                      `delete:${harness.sourceReservationPath}`,
                      `set:${harness.entityPath}`,
                    ]
              ),
            ]);

          if (sameParent) {
            harness.expectNoWrites();
          } else {
            expect(harness.create)
              .toHaveBeenCalledTimes(1);

            expect(harness.remove)
              .toHaveBeenCalledTimes(1);

            expect(harness.set)
              .toHaveBeenCalledTimes(1);

            expect(harness.update)
              .not.toHaveBeenCalled();
          }

          expect(harness.documents)
            .toStrictEqual(originalDocuments);

          expect(harness.context.request)
            .toStrictEqual(originalRequest);
        });

        it.each(
          Array.from(
            { length: sameParent ? 4 : 7 },
            (_, index) => index,
          ),
        )(
          "waits for authoritative read %i before continuing",
          async (blockedReadIndex) => {
            const harness =
              createOrderingHarness();

            const expectedReads =
              expectedReadPaths(harness);

            const originalDocuments =
              structuredClone(harness.documents);

            const originalGet =
              harness.get.getMockImplementation()!;

            let signalReadStarted!: () => void;
            let releaseRead!: () => void;

            const readStarted =
              new Promise<void>((resolve) => {
                signalReadStarted = resolve;
              });

            const readGate =
              new Promise<void>((resolve) => {
                releaseRead = resolve;
              });

            let readIndex = 0;
            let executionSettled = false;

            harness.get.mockImplementation(
              async (ref) => {
                const currentIndex =
                  readIndex++;

                if (
                  currentIndex === blockedReadIndex
                ) {
                  signalReadStarted();

                  await readGate;
                }

                return originalGet(ref);
              },
            );

            const execution =
              harness.execute().then(
                (result) => {
                  executionSettled = true;
                  return result;
                },
                (error: unknown) => {
                  executionSettled = true;
                  throw error;
                },
              );

            try {
              await Promise.race([
                readStarted,
                execution.then(() => {
                  throw new Error(
                    "Execution completed before the expected read.",
                  );
                }),
              ]);

              expect(executionSettled)
                .toBe(false);

              expect(harness.readPaths())
                .toStrictEqual(
                  expectedReads.slice(
                    0,
                    blockedReadIndex + 1,
                  ),
                );

              expect(harness.events)
                .toStrictEqual(
                  expectedReads
                    .slice(0, blockedReadIndex)
                    .map(
                      (path) => `get:${path}`,
                    ),
                );

              expect(harness.documents)
                .toStrictEqual(originalDocuments);

              harness.expectNoWrites();
            } finally {
              releaseRead();

              await execution;
            }

            await expect(execution)
              .resolves.toStrictEqual({
                entityId: harness.entityId,
                version: sameParent ? 1 : 2,
                changed: !sameParent,
              });

            expect(executionSettled)
              .toBe(true);

            expect(harness.readPaths())
              .toStrictEqual(expectedReads);

            expect(harness.events)
              .toStrictEqual([
                ...expectedReads.map(
                  (path) => `get:${path}`,
                ),
                ...(
                  sameParent
                    ? []
                    : [
                        `create:${harness.destinationReservationPath}`,
                        `delete:${harness.sourceReservationPath}`,
                        `set:${harness.entityPath}`,
                      ]
                ),
              ]);

            if (sameParent) {
              harness.expectNoWrites();
            } else {
              expect(harness.create)
                .toHaveBeenCalledTimes(1);

              expect(harness.remove)
                .toHaveBeenCalledTimes(1);

              expect(harness.set)
                .toHaveBeenCalledTimes(1);

              expect(harness.update)
                .not.toHaveBeenCalled();
            }

            expect(harness.documents)
              .toStrictEqual(originalDocuments);
          },
        );
      },
    );
  },
);

/* =========================================================
   Source hierarchy infrastructure failures
========================================================= */

describe.each([false, true])(
  "Subcategory movement source hierarchy infrastructure failures (sameDomain=%s)",
  (sameDomain) => {
    describe.each([false, true])(
      "Source read failures (sameParent=%s)",
      (sameParent) => {
        describe.each([
          "synchronous",
          "asynchronous",
        ] as const)(
          "Failure delivery (%s)",
          (failureMode) => {
            it.each([
              ["target subcategory", 0],
              ["source category", 1],
              ["source domain", 2],
            ] as const)(
              "propagates failure while reading the %s",
              async (label, failureIndex) => {
                const harness = createHarness({
                  sameDomain,
                  payload: {
                    categoryId: sameParent
                      ? SOURCE_CATEGORY_ID
                      : DESTINATION_CATEGORY_ID,
                  },
                });

                const failure = new Error(
                  `Infrastructure failure: ${label}`,
                );

                const originalDocuments =
                  structuredClone(harness.documents);

                const originalRequest =
                  structuredClone(
                    harness.context.request,
                  );

                const originalGet =
                  harness.get.getMockImplementation()!;

                const expectedReads = [
                  harness.entityPath,
                  harness.sourceCategoryPath,
                  harness.sourceDomainPath,
                ];

                let readIndex = 0;

                harness.get.mockImplementation(
                  (ref) => {
                    const currentIndex =
                      readIndex++;

                    if (
                      currentIndex === failureIndex
                    ) {
                      if (
                        failureMode === "synchronous"
                      ) {
                        throw failure;
                      }

                      return Promise.reject(failure);
                    }

                    return originalGet(ref);
                  },
                );

                await expect(
                  harness.execute(),
                ).rejects.toBe(failure);

                expect(harness.readPaths())
                  .toStrictEqual(
                    expectedReads.slice(
                      0,
                      failureIndex + 1,
                    ),
                  );

                expect(harness.get)
                  .toHaveBeenCalledTimes(
                    failureIndex + 1,
                  );

                expect(harness.events)
                  .toStrictEqual(
                    expectedReads
                      .slice(0, failureIndex)
                      .map(
                        (path) => `get:${path}`,
                      ),
                  );

                expect(harness.documents)
                  .toStrictEqual(originalDocuments);

                expect(harness.context.request)
                  .toStrictEqual(originalRequest);

                harness.expectNoWrites();
              },
            );
          },
        );

        it.each([
          ["target subcategory", 0],
          ["source category", 1],
          ["source domain", 2],
        ] as const)(
          "propagates a delayed rejection from the %s",
          async (label, failureIndex) => {
            const harness = createHarness({
              sameDomain,
              payload: {
                categoryId: sameParent
                  ? SOURCE_CATEGORY_ID
                  : DESTINATION_CATEGORY_ID,
              },
            });

            const failure = new Error(
              `Delayed infrastructure failure: ${label}`,
            );

            const originalDocuments =
              structuredClone(harness.documents);

            const originalRequest =
              structuredClone(
                harness.context.request,
              );

            const originalGet =
              harness.get.getMockImplementation()!;

            const expectedReads = [
              harness.entityPath,
              harness.sourceCategoryPath,
              harness.sourceDomainPath,
            ];

            let signalReadStarted!: () => void;
            let rejectRead!: (error: Error) => void;

            const readStarted =
              new Promise<void>((resolve) => {
                signalReadStarted = resolve;
              });

            const readGate =
              new Promise<never>((_resolve, reject) => {
                rejectRead = reject;
              });

            // Prevent an unhandled rejection if a
            // regression skips the expected read.
            void readGate.catch(() => {});

            let readIndex = 0;
            let executionSettled = false;

            harness.get.mockImplementation(
              async (ref) => {
                const currentIndex =
                  readIndex++;

                if (
                  currentIndex === failureIndex
                ) {
                  signalReadStarted();

                  return readGate;
                }

                return originalGet(ref);
              },
            );

            const execution =
              harness.execute().then(
                (result) => {
                  executionSettled = true;

                  return {
                    status: "fulfilled" as const,
                    result,
                  };
                },
                (error: unknown) => {
                  executionSettled = true;

                  return {
                    status: "rejected" as const,
                    error,
                  };
                },
              );

            try {
              await Promise.race([
                readStarted,
                execution.then(() => {
                  throw new Error(
                    "Execution settled before the expected read.",
                  );
                }),
              ]);

              expect(executionSettled)
                .toBe(false);

              expect(harness.readPaths())
                .toStrictEqual(
                  expectedReads.slice(
                    0,
                    failureIndex + 1,
                  ),
                );

              expect(harness.documents)
                .toStrictEqual(originalDocuments);

              harness.expectNoWrites();
            } finally {
              rejectRead(failure);

              await execution;
            }

            const outcome = await execution;

            expect(outcome.status)
              .toBe("rejected");

            if (outcome.status !== "rejected") {
              throw new Error(
                "Expected rejected movement execution.",
              );
            }

            expect(outcome.error)
              .toBe(failure);

            expect(executionSettled)
              .toBe(true);

            expect(harness.readPaths())
              .toStrictEqual(
                expectedReads.slice(
                  0,
                  failureIndex + 1,
                ),
              );

            expect(harness.events)
              .toStrictEqual(
                expectedReads
                  .slice(0, failureIndex)
                  .map(
                    (path) => `get:${path}`,
                  ),
              );

            expect(harness.documents)
              .toStrictEqual(originalDocuments);

            expect(harness.context.request)
              .toStrictEqual(originalRequest);

            harness.expectNoWrites();
          },
        );
      },
    );
  },
);

/* =========================================================
   Destination hierarchy infrastructure failures
========================================================= */

describe.each([false, true])(
  "Subcategory movement destination hierarchy infrastructure failures (sameDomain=%s)",
  (sameDomain) => {
    describe.each([
      "synchronous",
      "asynchronous",
    ] as const)(
      "Failure delivery (%s)",
      (failureMode) => {
        it.each([
          ["destination category", 3],
          ["destination domain", 4],
        ] as const)(
          "propagates failure while reading the %s",
          async (label, failureIndex) => {
            const harness = createHarness({
              sameDomain,
            });

            const failure = new Error(
              `Infrastructure failure: ${label}`,
            );

            const originalDocuments =
              structuredClone(harness.documents);

            const originalRequest =
              structuredClone(
                harness.context.request,
              );

            const originalGet =
              harness.get.getMockImplementation()!;

            const expectedReads = [
              harness.entityPath,
              harness.sourceCategoryPath,
              harness.sourceDomainPath,
              harness.destinationCategoryPath,
              harness.destinationDomainPath,
            ];

            let readIndex = 0;

            harness.get.mockImplementation(
              (ref) => {
                const currentIndex =
                  readIndex++;

                if (
                  currentIndex === failureIndex
                ) {
                  if (
                    failureMode === "synchronous"
                  ) {
                    throw failure;
                  }

                  return Promise.reject(failure);
                }

                return originalGet(ref);
              },
            );

            await expect(
              harness.execute(),
            ).rejects.toBe(failure);

            expect(harness.readPaths())
              .toStrictEqual(
                expectedReads.slice(
                  0,
                  failureIndex + 1,
                ),
              );

            expect(harness.get)
              .toHaveBeenCalledTimes(
                failureIndex + 1,
              );

            expect(harness.events)
              .toStrictEqual(
                expectedReads
                  .slice(0, failureIndex)
                  .map(
                    (path) => `get:${path}`,
                  ),
              );

            expect(harness.readPaths())
              .not.toContain(
                harness.sourceReservationPath,
              );

            expect(harness.readPaths())
              .not.toContain(
                harness.destinationReservationPath,
              );

            expect(harness.documents)
              .toStrictEqual(originalDocuments);

            expect(harness.context.request)
              .toStrictEqual(originalRequest);

            harness.expectNoWrites();
          },
        );
      },
    );

    it.each([
      ["destination category", 3],
      ["destination domain", 4],
    ] as const)(
      "propagates a delayed rejection from the %s",
      async (label, failureIndex) => {
        const harness = createHarness({
          sameDomain,
        });

        const failure = new Error(
          `Delayed infrastructure failure: ${label}`,
        );

        const originalDocuments =
          structuredClone(harness.documents);

        const originalRequest =
          structuredClone(
            harness.context.request,
          );

        const originalGet =
          harness.get.getMockImplementation()!;

        const expectedReads = [
          harness.entityPath,
          harness.sourceCategoryPath,
          harness.sourceDomainPath,
          harness.destinationCategoryPath,
          harness.destinationDomainPath,
        ];

        let signalReadStarted!: () => void;
        let rejectRead!: (error: Error) => void;

        const readStarted =
          new Promise<void>((resolve) => {
            signalReadStarted = resolve;
          });

        const readGate =
          new Promise<never>((_resolve, reject) => {
            rejectRead = reject;
          });

        // Prevent an unhandled rejection if a
        // regression skips the expected read.
        void readGate.catch(() => {});

        let readIndex = 0;
        let executionSettled = false;

        harness.get.mockImplementation(
          async (ref) => {
            const currentIndex =
              readIndex++;

            if (
              currentIndex === failureIndex
            ) {
              signalReadStarted();

              return readGate;
            }

            return originalGet(ref);
          },
        );

        const execution =
          harness.execute().then(
            (result) => {
              executionSettled = true;

              return {
                status: "fulfilled" as const,
                result,
              };
            },
            (error: unknown) => {
              executionSettled = true;

              return {
                status: "rejected" as const,
                error,
              };
            },
          );

        try {
          await Promise.race([
            readStarted,
            execution.then(() => {
              throw new Error(
                "Execution settled before the expected destination read.",
              );
            }),
          ]);

          expect(executionSettled)
            .toBe(false);

          expect(harness.readPaths())
            .toStrictEqual(
              expectedReads.slice(
                0,
                failureIndex + 1,
              ),
            );

          expect(harness.events)
            .toStrictEqual(
              expectedReads
                .slice(0, failureIndex)
                .map(
                  (path) => `get:${path}`,
                ),
            );

          expect(harness.documents)
            .toStrictEqual(originalDocuments);

          harness.expectNoWrites();
        } finally {
          rejectRead(failure);

          await execution;
        }

        const outcome = await execution;

        expect(outcome.status)
          .toBe("rejected");

        if (outcome.status !== "rejected") {
          throw new Error(
            "Expected rejected movement execution.",
          );
        }

        expect(outcome.error)
          .toBe(failure);

        expect(executionSettled)
          .toBe(true);

        expect(harness.readPaths())
          .toStrictEqual(
            expectedReads.slice(
              0,
              failureIndex + 1,
            ),
          );

        expect(harness.events)
          .toStrictEqual(
            expectedReads
              .slice(0, failureIndex)
              .map(
                (path) => `get:${path}`,
              ),
          );

        expect(harness.readPaths())
          .not.toContain(
            harness.sourceReservationPath,
          );

        expect(harness.readPaths())
          .not.toContain(
            harness.destinationReservationPath,
          );

        expect(harness.documents)
          .toStrictEqual(originalDocuments);

        expect(harness.context.request)
          .toStrictEqual(originalRequest);

        harness.expectNoWrites();
      },
    );

    it("does not access unused destination hierarchy references during unchanged movement", async () => {
      const harness = createHarness({
        sameDomain,
        payload: {
          categoryId: SOURCE_CATEGORY_ID,
        },
      });

      const failure = new Error(
        "Unexpected destination hierarchy access.",
      );

      const originalGet =
        harness.get.getMockImplementation()!;

      const originalDocuments =
        structuredClone(harness.documents);

      let domainReads = 0;

      harness.get.mockImplementation(
        async (ref) => {
          if (
            ref.path ===
              harness.destinationCategoryPath
          ) {
            throw failure;
          }

          if (
            ref.path === harness.sourceDomainPath
          ) {
            domainReads++;

            if (domainReads > 1) {
              throw failure;
            }
          }

          if (
            !sameDomain &&
            ref.path ===
              harness.destinationDomainPath
          ) {
            throw failure;
          }

          return originalGet(ref);
        },
      );

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: harness.entityId,
        version: 1,
        changed: false,
      });

      expect(domainReads).toBe(1);

      expect(harness.readPaths())
        .toStrictEqual([
          harness.entityPath,
          harness.sourceCategoryPath,
          harness.sourceDomainPath,
          harness.sourceReservationPath,
        ]);

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      harness.expectNoWrites();
    });
  },
);

/* =========================================================
   Reservation infrastructure failures
========================================================= */

describe.each([false, true])(
  "Subcategory movement reservation infrastructure failures (sameDomain=%s)",
  (sameDomain) => {
    describe.each([false, true])(
      "Reservation read boundaries (sameParent=%s)",
      (sameParent) => {
        function createReservationHarness() {
          return createHarness({
            sameDomain,
            payload: {
              categoryId: sameParent
                ? SOURCE_CATEGORY_ID
                : DESTINATION_CATEGORY_ID,
            },
          });
        }

        function expectedReadPaths(
          harness: ReturnType<typeof createHarness>,
        ) {
          return [
            harness.entityPath,
            harness.sourceCategoryPath,
            harness.sourceDomainPath,
            ...(
              sameParent
                ? []
                : [
                    harness.destinationCategoryPath,
                    harness.destinationDomainPath,
                  ]
            ),
            harness.sourceReservationPath,
            ...(
              sameParent
                ? []
                : [
                    harness.destinationReservationPath,
                  ]
            ),
          ];
        }

        const reservationTargets = sameParent
          ? ["source"] as const
          : ["source", "destination"] as const;

        describe.each(reservationTargets)(
          "Reservation target (%s)",
          (target) => {
            it.each([
              "synchronous",
              "asynchronous",
            ] as const)(
              "propagates a %s reservation read failure",
              async (failureMode) => {
                const harness =
                  createReservationHarness();

                const failure = new Error(
                  `${target} reservation infrastructure failure`,
                );

                const failurePath =
                  target === "source"
                    ? harness.sourceReservationPath
                    : harness.destinationReservationPath;

                const expectedReads =
                  expectedReadPaths(harness);

                const failureIndex =
                  expectedReads.indexOf(failurePath);

                const originalDocuments =
                  structuredClone(harness.documents);

                const originalRequest =
                  structuredClone(
                    harness.context.request,
                  );

                const originalGet =
                  harness.get.getMockImplementation()!;

                harness.get.mockImplementation(
                  (ref) => {
                    if (ref.path === failurePath) {
                      if (
                        failureMode === "synchronous"
                      ) {
                        throw failure;
                      }

                      return Promise.reject(failure);
                    }

                    return originalGet(ref);
                  },
                );

                await expect(
                  harness.execute(),
                ).rejects.toBe(failure);

                expect(harness.readPaths())
                  .toStrictEqual(
                    expectedReads.slice(
                      0,
                      failureIndex + 1,
                    ),
                  );

                expect(harness.get)
                  .toHaveBeenCalledTimes(
                    failureIndex + 1,
                  );

                expect(harness.events)
                  .toStrictEqual(
                    expectedReads
                      .slice(0, failureIndex)
                      .map(
                        (path) => `get:${path}`,
                      ),
                  );

                expect(harness.documents)
                  .toStrictEqual(originalDocuments);

                expect(harness.context.request)
                  .toStrictEqual(originalRequest);

                harness.expectNoWrites();
              },
            );

            it("propagates a delayed reservation read rejection", async () => {
              const harness =
                createReservationHarness();

              const failure = new Error(
                `Delayed ${target} reservation failure`,
              );

              const failurePath =
                target === "source"
                  ? harness.sourceReservationPath
                  : harness.destinationReservationPath;

              const expectedReads =
                expectedReadPaths(harness);

              const failureIndex =
                expectedReads.indexOf(failurePath);

              const originalDocuments =
                structuredClone(harness.documents);

              const originalRequest =
                structuredClone(
                  harness.context.request,
                );

              const originalGet =
                harness.get.getMockImplementation()!;

              let signalReadStarted!: () => void;

              let rejectRead!:
                (error: Error) => void;

              const readStarted =
                new Promise<void>((resolve) => {
                  signalReadStarted = resolve;
                });

              const readGate =
                new Promise<never>(
                  (_resolve, reject) => {
                    rejectRead = reject;
                  },
                );

              // Prevent an unhandled rejection if a
              // regression skips the expected read.
              void readGate.catch(() => {});

              let executionSettled = false;

              harness.get.mockImplementation(
                async (ref) => {
                  if (ref.path === failurePath) {
                    signalReadStarted();

                    return readGate;
                  }

                  return originalGet(ref);
                },
              );

              const execution =
                harness.execute().then(
                  (result) => {
                    executionSettled = true;

                    return {
                      status: "fulfilled" as const,
                      result,
                    };
                  },
                  (error: unknown) => {
                    executionSettled = true;

                    return {
                      status: "rejected" as const,
                      error,
                    };
                  },
                );

              try {
                await Promise.race([
                  readStarted,
                  execution.then(() => {
                    throw new Error(
                      "Execution settled before the expected reservation read.",
                    );
                  }),
                ]);

                expect(executionSettled)
                  .toBe(false);

                expect(harness.readPaths())
                  .toStrictEqual(
                    expectedReads.slice(
                      0,
                      failureIndex + 1,
                    ),
                  );

                expect(harness.events)
                  .toStrictEqual(
                    expectedReads
                      .slice(0, failureIndex)
                      .map(
                        (path) => `get:${path}`,
                      ),
                  );

                expect(harness.documents)
                  .toStrictEqual(originalDocuments);

                harness.expectNoWrites();
              } finally {
                rejectRead(failure);

                await execution;
              }

              const outcome = await execution;

              expect(outcome.status)
                .toBe("rejected");

              if (outcome.status !== "rejected") {
                throw new Error(
                  "Expected rejected movement execution.",
                );
              }

              expect(outcome.error)
                .toBe(failure);

              expect(executionSettled)
                .toBe(true);

              expect(harness.readPaths())
                .toStrictEqual(
                  expectedReads.slice(
                    0,
                    failureIndex + 1,
                  ),
                );

              expect(harness.events)
                .toStrictEqual(
                  expectedReads
                    .slice(0, failureIndex)
                    .map(
                      (path) => `get:${path}`,
                    ),
                );

              expect(harness.documents)
                .toStrictEqual(originalDocuments);

              expect(harness.context.request)
                .toStrictEqual(originalRequest);

              harness.expectNoWrites();
            });
          },
        );
      },
    );

    it.each([
      "synchronous",
      "asynchronous",
    ] as const)(
      "ignores an unused destination reservation with a %s failure",
      async (failureMode) => {
        const harness = createHarness({
          sameDomain,
          payload: {
            categoryId: SOURCE_CATEGORY_ID,
          },
        });

        const failure = new Error(
          "Unexpected destination reservation access.",
        );

        const originalDocuments =
          structuredClone(harness.documents);

        const originalGet =
          harness.get.getMockImplementation()!;

        harness.get.mockImplementation(
          (ref) => {
            if (
              ref.path ===
                harness.destinationReservationPath
            ) {
              if (
                failureMode === "synchronous"
              ) {
                throw failure;
              }

              return Promise.reject(failure);
            }

            return originalGet(ref);
          },
        );

        await expect(
          harness.execute(),
        ).resolves.toStrictEqual({
          entityId: harness.entityId,
          version: 1,
          changed: false,
        });

        expect(harness.readPaths())
          .toStrictEqual([
            harness.entityPath,
            harness.sourceCategoryPath,
            harness.sourceDomainPath,
            harness.sourceReservationPath,
          ]);

        expect(harness.readPaths())
          .not.toContain(
            harness.destinationReservationPath,
          );

        expect(harness.documents)
          .toStrictEqual(originalDocuments);

        harness.expectNoWrites();
      },
    );
  },
);

/* =========================================================
   Destination reservation holder infrastructure failures
========================================================= */

describe.each([false, true])(
  "Subcategory movement holder infrastructure failures (sameDomain=%s)",
  (sameDomain) => {
    describe.each([false, true])(
      "Reservation holder lifecycle (archived=%s)",
      (archived) => {
        function createHolderFailureHarness() {
          const harness = createHarness({
            sameDomain,
          });

          const holderId = "subcategory-holder";

          const holder =
            createGrowthSubcategoryCandidate(
              {
                userId: harness.userId,
                generatedEntityId: holderId,
                timestamp: CREATED_AT,
              },
              {
                categoryId:
                  harness.destinationCategoryId,
                name: harness.stored.entity.name,
                order: 10,
              },
            );

          const holderDocument = {
            ...holder.document,
            ...(
              archived
                ? { archivedAt: CREATED_AT }
                : {}
            ),
          };

          const holderPath =
            `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_CATEGORIES}/${holderId}`;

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
            holderDocument,
          );

          harness.documents.set(
            harness.destinationReservationPath,
            reservation,
          );

          const expectedReads = [
            harness.entityPath,
            harness.sourceCategoryPath,
            harness.sourceDomainPath,
            harness.destinationCategoryPath,
            harness.destinationDomainPath,
            harness.sourceReservationPath,
            harness.destinationReservationPath,
            holderPath,
            harness.destinationCategoryPath,
            harness.destinationDomainPath,
          ];

          return {
            harness,
            holderPath,
            holderDocument,
            reservation,
            expectedReads,
          };
        }

        it("confirms the occupied destination fixture is authoritative", async () => {
          const {
            harness,
            expectedReads,
          } = createHolderFailureHarness();

          const original =
            structuredClone(harness.documents);

          await expect(
            harness.execute(),
          ).rejects.toMatchObject({
            code: "VALIDATION_FAILED",
          });

          expect(harness.readPaths())
            .toStrictEqual(expectedReads);

          expect(harness.documents)
            .toStrictEqual(original);

          harness.expectNoWrites();
        });

        describe.each([
          ["holder subcategory", 7],
          ["holder category", 8],
          ["holder domain", 9],
        ] as const)(
          "Holder read target: %s",
          (label, failureIndex) => {
            it.each([
              "synchronous",
              "asynchronous",
            ] as const)(
              "propagates a %s infrastructure failure",
              async (failureMode) => {
                const {
                  harness,
                  expectedReads,
                  holderPath,
                  holderDocument,
                  reservation,
                } = createHolderFailureHarness();

                const failure = new Error(
                  `Infrastructure failure: ${label}`,
                );

                const originalDocuments =
                  structuredClone(harness.documents);

                const originalRequest =
                  structuredClone(
                    harness.context.request,
                  );

                const originalGet =
                  harness.get.getMockImplementation()!;

                let readIndex = 0;

                harness.get.mockImplementation(
                  (ref) => {
                    const currentIndex =
                      readIndex++;

                    if (
                      currentIndex === failureIndex
                    ) {
                      if (
                        failureMode === "synchronous"
                      ) {
                        throw failure;
                      }

                      return Promise.reject(failure);
                    }

                    return originalGet(ref);
                  },
                );

                await expect(
                  harness.execute(),
                ).rejects.toBe(failure);

                expect(harness.readPaths())
                  .toStrictEqual(
                    expectedReads.slice(
                      0,
                      failureIndex + 1,
                    ),
                  );

                expect(harness.events)
                  .toStrictEqual(
                    expectedReads
                      .slice(0, failureIndex)
                      .map(
                        (path) => `get:${path}`,
                      ),
                  );

                expect(harness.documents)
                  .toStrictEqual(originalDocuments);

                expect(harness.documents.get(
                  holderPath,
                )).toStrictEqual(holderDocument);

                expect(harness.documents.get(
                  harness.destinationReservationPath,
                )).toStrictEqual(reservation);

                expect(harness.documents.get(
                  harness.sourceReservationPath,
                )).toStrictEqual(
                  harness.sourceReservation,
                );

                expect(harness.context.request)
                  .toStrictEqual(originalRequest);

                harness.expectNoWrites();
              },
            );

            it("propagates a delayed infrastructure rejection", async () => {
              const {
                harness,
                expectedReads,
              } = createHolderFailureHarness();

              const failure = new Error(
                `Delayed infrastructure failure: ${label}`,
              );

              const originalDocuments =
                structuredClone(harness.documents);

              const originalRequest =
                structuredClone(
                  harness.context.request,
                );

              const originalGet =
                harness.get.getMockImplementation()!;

              let signalReadStarted!: () => void;

              let rejectRead!:
                (error: Error) => void;

              const readStarted =
                new Promise<void>((resolve) => {
                  signalReadStarted = resolve;
                });

              const readGate =
                new Promise<never>(
                  (_resolve, reject) => {
                    rejectRead = reject;
                  },
                );

              void readGate.catch(() => {});

              let readIndex = 0;
              let executionSettled = false;

              harness.get.mockImplementation(
                async (ref) => {
                  const currentIndex =
                    readIndex++;

                  if (
                    currentIndex === failureIndex
                  ) {
                    signalReadStarted();

                    return readGate;
                  }

                  return originalGet(ref);
                },
              );

              const execution =
                harness.execute().then(
                  (result) => {
                    executionSettled = true;

                    return {
                      status: "fulfilled" as const,
                      result,
                    };
                  },
                  (error: unknown) => {
                    executionSettled = true;

                    return {
                      status: "rejected" as const,
                      error,
                    };
                  },
                );

              try {
                await Promise.race([
                  readStarted,
                  execution.then(() => {
                    throw new Error(
                      "Execution settled before the expected holder read.",
                    );
                  }),
                ]);

                expect(executionSettled)
                  .toBe(false);

                expect(harness.readPaths())
                  .toStrictEqual(
                    expectedReads.slice(
                      0,
                      failureIndex + 1,
                    ),
                  );

                expect(harness.events)
                  .toStrictEqual(
                    expectedReads
                      .slice(0, failureIndex)
                      .map(
                        (path) => `get:${path}`,
                      ),
                  );

                expect(harness.documents)
                  .toStrictEqual(originalDocuments);

                harness.expectNoWrites();
              } finally {
                rejectRead(failure);

                await execution;
              }

              const outcome = await execution;

              expect(outcome.status)
                .toBe("rejected");

              if (outcome.status !== "rejected") {
                throw new Error(
                  "Expected rejected movement execution.",
                );
              }

              expect(outcome.error)
                .toBe(failure);

              expect(executionSettled)
                .toBe(true);

              expect(harness.readPaths())
                .toStrictEqual(
                  expectedReads.slice(
                    0,
                    failureIndex + 1,
                  ),
                );

              expect(harness.events)
                .toStrictEqual(
                  expectedReads
                    .slice(0, failureIndex)
                    .map(
                      (path) => `get:${path}`,
                    ),
                );

              expect(harness.documents)
                .toStrictEqual(originalDocuments);

              expect(harness.context.request)
                .toStrictEqual(originalRequest);

              harness.expectNoWrites();
            });
          },
        );
      },
    );
  },
);

/* =========================================================
   Destination reservation creation failures
========================================================= */

describe.each([false, true])(
  "Subcategory movement reservation creation failures (sameDomain=%s)",
  (sameDomain) => {
    describe.each([
      "before-staging",
      "after-staging",
    ] as const)(
      "Failure boundary (%s)",
      (failureBoundary) => {
        it.each([
          "standard",
          "alternative",
        ] as const)(
          "terminates execution for %s identifiers",
          async (identifierMode) => {
            const harness = createHarness({
              sameDomain,
              ...(
                identifierMode === "alternative"
                  ? {
                      userId: "user-alternative",
                      entityId: "subcategory-alternative",
                      operationId: "operation-alternative",
                    }
                  : {}
              ),
            });

            const failure = new Error(
              `Destination reservation creation failed: ${failureBoundary}`,
            );

            const originalDocuments =
              structuredClone(harness.documents);

            const originalRequest =
              structuredClone(harness.context.request);

            const originalCreate =
              harness.create.getMockImplementation()!;

            const expectedReads = [
              harness.entityPath,
              harness.sourceCategoryPath,
              harness.sourceDomainPath,
              harness.destinationCategoryPath,
              harness.destinationDomainPath,
              harness.sourceReservationPath,
              harness.destinationReservationPath,
            ];

            const expectedReservation = {
              id: harness.destinationReservationId,
              userId: harness.userId,
              entityId: harness.entityId,
              scope: harness.destinationIdentity.scope,
              normalizedName:
                harness.destinationIdentity.normalizedName,
              createdAt: UPDATED_AT,
            };

            harness.create.mockImplementation(
              (ref, document) => {
                expect(harness.readPaths())
                  .toStrictEqual(expectedReads);

                expect(harness.events)
                  .toStrictEqual(
                    expectedReads.map(
                      (path) => `get:${path}`,
                    ),
                  );

                expect(ref.path)
                  .toBe(
                    harness.destinationReservationPath,
                  );

                expect(document)
                  .toStrictEqual(expectedReservation);

                expect(harness.remove)
                  .not.toHaveBeenCalled();

                expect(harness.set)
                  .not.toHaveBeenCalled();

                expect(harness.update)
                  .not.toHaveBeenCalled();

                if (
                  failureBoundary === "after-staging"
                ) {
                  originalCreate(ref, document);
                }

                throw failure;
              },
            );

            await expect(
              harness.execute(),
            ).rejects.toBe(failure);

            expect(harness.readPaths())
              .toStrictEqual(expectedReads);

            expect(harness.get)
              .toHaveBeenCalledTimes(7);

            expect(harness.create)
              .toHaveBeenCalledTimes(1);

            expect(harness.create)
              .toHaveBeenCalledWith(
                expect.objectContaining({
                  path:
                    harness.destinationReservationPath,
                }),
                expectedReservation,
              );

            expect(harness.remove)
              .not.toHaveBeenCalled();

            expect(harness.set)
              .not.toHaveBeenCalled();

            expect(harness.update)
              .not.toHaveBeenCalled();

            expect(harness.events)
              .toStrictEqual([
                ...expectedReads.map(
                  (path) => `get:${path}`,
                ),
                ...(
                  failureBoundary === "after-staging"
                    ? [
                        `create:${harness.destinationReservationPath}`,
                      ]
                    : []
                ),
              ]);

            expect(harness.documents)
              .toStrictEqual(originalDocuments);

            expect(harness.documents.get(
              harness.entityPath,
            )).toStrictEqual(
              harness.stored.document,
            );

            expect(harness.documents.get(
              harness.sourceReservationPath,
            )).toStrictEqual(
              harness.sourceReservation,
            );

            expect(harness.documents.has(
              harness.destinationReservationPath,
            )).toBe(false);

            expect(harness.context.request)
              .toStrictEqual(originalRequest);
          },
        );

        it("preserves the original exception and its cause", async () => {
          const harness = createHarness({
            sameDomain,
          });

          const cause = new Error(
            "Underlying transaction infrastructure failure.",
          );

          const failure = new Error(
            "Destination reservation creation failed.",
            { cause },
          );

          const originalCreate =
            harness.create.getMockImplementation()!;

          const originalDocuments =
            structuredClone(harness.documents);

          const expectedReads = [
            harness.entityPath,
            harness.sourceCategoryPath,
            harness.sourceDomainPath,
            harness.destinationCategoryPath,
            harness.destinationDomainPath,
            harness.sourceReservationPath,
            harness.destinationReservationPath,
          ];

          harness.create.mockImplementation(
            (ref, document) => {
              if (
                failureBoundary === "after-staging"
              ) {
                originalCreate(ref, document);
              }

              throw failure;
            },
          );

          const outcome =
            await harness.execute().then(
              (result) => ({
                status: "fulfilled" as const,
                result,
              }),
              (error: unknown) => ({
                status: "rejected" as const,
                error,
              }),
            );

          expect(outcome.status)
            .toBe("rejected");

          if (outcome.status !== "rejected") {
            throw new Error(
              "Expected rejected movement execution.",
            );
          }

          expect(outcome.error)
            .toBe(failure);

          expect(outcome.error)
            .toHaveProperty("cause", cause);

          expect(harness.readPaths())
            .toStrictEqual(expectedReads);

          expect(harness.create)
            .toHaveBeenCalledTimes(1);

          expect(harness.remove)
            .not.toHaveBeenCalled();

          expect(harness.set)
            .not.toHaveBeenCalled();

          expect(harness.update)
            .not.toHaveBeenCalled();

          expect(harness.events)
            .toStrictEqual([
              ...expectedReads.map(
                (path) => `get:${path}`,
              ),
              ...(
                failureBoundary === "after-staging"
                  ? [
                      `create:${harness.destinationReservationPath}`,
                    ]
                  : []
              ),
            ]);

          expect(harness.documents)
            .toStrictEqual(originalDocuments);
        });
      },
    );
  },
);

/* =========================================================
   Source reservation deletion failures
========================================================= */

describe.each([false, true])(
  "Subcategory movement reservation deletion failures (sameDomain=%s)",
  (sameDomain) => {
    describe.each([
      "before-staging",
      "after-staging",
    ] as const)(
      "Failure boundary (%s)",
      (failureBoundary) => {
        it.each([
          "standard",
          "alternative",
        ] as const)(
          "terminates execution for %s identifiers",
          async (identifierMode) => {
            const harness = createHarness({
              sameDomain,
              ...(
                identifierMode === "alternative"
                  ? {
                      userId: "user-alternative",
                      entityId: "subcategory-alternative",
                      operationId: "operation-alternative",
                    }
                  : {}
              ),
            });

            const failure = new Error(
              `Source reservation deletion failed: ${failureBoundary}`,
            );

            const originalDocuments =
              structuredClone(harness.documents);

            const originalRequest =
              structuredClone(harness.context.request);

            const originalRemove =
              harness.remove.getMockImplementation()!;

            const expectedReads = [
              harness.entityPath,
              harness.sourceCategoryPath,
              harness.sourceDomainPath,
              harness.destinationCategoryPath,
              harness.destinationDomainPath,
              harness.sourceReservationPath,
              harness.destinationReservationPath,
            ];

            const expectedReservation = {
              id: harness.destinationReservationId,
              userId: harness.userId,
              entityId: harness.entityId,
              scope: harness.destinationIdentity.scope,
              normalizedName:
                harness.destinationIdentity.normalizedName,
              createdAt: UPDATED_AT,
            };

            harness.remove.mockImplementation(
              (ref) => {
                expect(harness.readPaths())
                  .toStrictEqual(expectedReads);

                expect(harness.events)
                  .toStrictEqual([
                    ...expectedReads.map(
                      (path) => `get:${path}`,
                    ),
                    `create:${harness.destinationReservationPath}`,
                  ]);

                expect(ref.path)
                  .toBe(harness.sourceReservationPath);

                expect(harness.create)
                  .toHaveBeenCalledTimes(1);

                expect(harness.create)
                  .toHaveBeenCalledWith(
                    expect.objectContaining({
                      path:
                        harness.destinationReservationPath,
                    }),
                    expectedReservation,
                  );

                expect(harness.set)
                  .not.toHaveBeenCalled();

                expect(harness.update)
                  .not.toHaveBeenCalled();

                if (
                  failureBoundary === "after-staging"
                ) {
                  originalRemove(ref);
                }

                throw failure;
              },
            );

            await expect(
              harness.execute(),
            ).rejects.toBe(failure);

            expect(harness.readPaths())
              .toStrictEqual(expectedReads);

            expect(harness.get)
              .toHaveBeenCalledTimes(7);

            expect(harness.create)
              .toHaveBeenCalledTimes(1);

            expect(harness.create)
              .toHaveBeenCalledWith(
                expect.objectContaining({
                  path:
                    harness.destinationReservationPath,
                }),
                expectedReservation,
              );

            expect(harness.remove)
              .toHaveBeenCalledTimes(1);

            expect(harness.remove)
              .toHaveBeenCalledWith(
                expect.objectContaining({
                  path: harness.sourceReservationPath,
                }),
              );

            expect(harness.set)
              .not.toHaveBeenCalled();

            expect(harness.update)
              .not.toHaveBeenCalled();

            expect(harness.events)
              .toStrictEqual([
                ...expectedReads.map(
                  (path) => `get:${path}`,
                ),
                `create:${harness.destinationReservationPath}`,
                ...(
                  failureBoundary === "after-staging"
                    ? [
                        `delete:${harness.sourceReservationPath}`,
                      ]
                    : []
                ),
              ]);

            expect(harness.documents)
              .toStrictEqual(originalDocuments);

            expect(harness.documents.get(
              harness.entityPath,
            )).toStrictEqual(
              harness.stored.document,
            );

            expect(harness.documents.get(
              harness.sourceReservationPath,
            )).toStrictEqual(
              harness.sourceReservation,
            );

            expect(harness.documents.has(
              harness.destinationReservationPath,
            )).toBe(false);

            expect(harness.context.request)
              .toStrictEqual(originalRequest);
          },
        );

        it("preserves the original deletion exception and its cause", async () => {
          const harness = createHarness({
            sameDomain,
          });

          const cause = new Error(
            "Underlying transaction infrastructure failure.",
          );

          const failure = new Error(
            "Source reservation deletion failed.",
            { cause },
          );

          const originalRemove =
            harness.remove.getMockImplementation()!;

          const originalDocuments =
            structuredClone(harness.documents);

          const originalRequest =
            structuredClone(harness.context.request);

          const expectedReads = [
            harness.entityPath,
            harness.sourceCategoryPath,
            harness.sourceDomainPath,
            harness.destinationCategoryPath,
            harness.destinationDomainPath,
            harness.sourceReservationPath,
            harness.destinationReservationPath,
          ];

          harness.remove.mockImplementation(
            (ref) => {
              if (
                failureBoundary === "after-staging"
              ) {
                originalRemove(ref);
              }

              throw failure;
            },
          );

          const outcome =
            await harness.execute().then(
              (result) => ({
                status: "fulfilled" as const,
                result,
              }),
              (error: unknown) => ({
                status: "rejected" as const,
                error,
              }),
            );

          expect(outcome.status)
            .toBe("rejected");

          if (outcome.status !== "rejected") {
            throw new Error(
              "Expected rejected movement execution.",
            );
          }

          expect(outcome.error)
            .toBe(failure);

          expect(outcome.error)
            .toHaveProperty("cause", cause);

          expect(harness.readPaths())
            .toStrictEqual(expectedReads);

          expect(harness.create)
            .toHaveBeenCalledTimes(1);

          expect(harness.remove)
            .toHaveBeenCalledTimes(1);

          expect(harness.set)
            .not.toHaveBeenCalled();

          expect(harness.update)
            .not.toHaveBeenCalled();

          expect(harness.events)
            .toStrictEqual([
              ...expectedReads.map(
                (path) => `get:${path}`,
              ),
              `create:${harness.destinationReservationPath}`,
              ...(
                failureBoundary === "after-staging"
                  ? [
                      `delete:${harness.sourceReservationPath}`,
                    ]
                  : []
              ),
            ]);

          expect(harness.documents)
            .toStrictEqual(originalDocuments);

          expect(harness.context.request)
            .toStrictEqual(originalRequest);
        });
      },
    );
  },
);

/* =========================================================
   Subcategory document replacement failures
========================================================= */

describe.each([false, true])(
  "Subcategory movement document replacement failures (sameDomain=%s)",
  (sameDomain) => {
    describe.each([
      "before-staging",
      "after-staging",
    ] as const)(
      "Failure boundary (%s)",
      (failureBoundary) => {
        it.each([
          "standard",
          "alternative",
          "absent-presentation",
        ] as const)(
          "terminates execution for %s documents",
          async (fixtureMode) => {
            const harness = createHarness({
              sameDomain,
              ...(
                fixtureMode === "alternative"
                  ? {
                      userId: "user-alternative",
                      entityId: "subcategory-alternative",
                      operationId: "operation-alternative",
                    }
                  : {}
              ),
            });

            const storedDocument:
              Record<string, unknown> = {
                ...harness.stored.document,
              };

            if (
              fixtureMode === "absent-presentation"
            ) {
              delete storedDocument.description;
              delete storedDocument.color;
              delete storedDocument.icon;

              harness.documents.set(
                harness.entityPath,
                storedDocument,
              );
            }

            const cause = new Error(
              "Underlying transaction infrastructure failure.",
            );

            const failure = new Error(
              `Subcategory replacement failed: ${failureBoundary}`,
              { cause },
            );

            const originalDocuments =
              structuredClone(harness.documents);

            const originalRequest =
              structuredClone(harness.context.request);

            const originalSet =
              harness.set.getMockImplementation()!;

            const expectedReads = [
              harness.entityPath,
              harness.sourceCategoryPath,
              harness.sourceDomainPath,
              harness.destinationCategoryPath,
              harness.destinationDomainPath,
              harness.sourceReservationPath,
              harness.destinationReservationPath,
            ];

            const expectedReservation = {
              id: harness.destinationReservationId,
              userId: harness.userId,
              entityId: harness.entityId,
              scope: harness.destinationIdentity.scope,
              normalizedName:
                harness.destinationIdentity.normalizedName,
              createdAt: UPDATED_AT,
            };

            const expectedDocument = {
              ...storedDocument,
              categoryId:
                harness.destinationCategoryId,
              version: 2,
              updatedAt: UPDATED_AT,
            };

            const expectedEvents = [
              ...expectedReads.map(
                (path) => `get:${path}`,
              ),
              `create:${harness.destinationReservationPath}`,
              `delete:${harness.sourceReservationPath}`,
            ];

            harness.set.mockImplementation(
              (ref, document) => {
                expect(harness.readPaths())
                  .toStrictEqual(expectedReads);

                expect(harness.events)
                  .toStrictEqual(expectedEvents);

                expect(ref.path)
                  .toBe(harness.entityPath);

                expect(document)
                  .toStrictEqual(expectedDocument);

                expect(harness.create)
                  .toHaveBeenCalledTimes(1);

                expect(harness.create)
                  .toHaveBeenCalledWith(
                    expect.objectContaining({
                      path:
                        harness.destinationReservationPath,
                    }),
                    expectedReservation,
                  );

                expect(harness.remove)
                  .toHaveBeenCalledTimes(1);

                expect(harness.remove)
                  .toHaveBeenCalledWith(
                    expect.objectContaining({
                      path:
                        harness.sourceReservationPath,
                    }),
                  );

                expect(harness.update)
                  .not.toHaveBeenCalled();

                if (
                  failureBoundary === "after-staging"
                ) {
                  originalSet(ref, document);
                }

                throw failure;
              },
            );

            const outcome =
              await harness.execute().then(
                (result) => ({
                  status: "fulfilled" as const,
                  result,
                }),
                (error: unknown) => ({
                  status: "rejected" as const,
                  error,
                }),
              );

            expect(outcome.status)
              .toBe("rejected");

            if (outcome.status !== "rejected") {
              throw new Error(
                "Expected rejected movement execution.",
              );
            }

            expect(outcome.error)
              .toBe(failure);

            expect(outcome.error)
              .toHaveProperty("cause", cause);

            expect(harness.readPaths())
              .toStrictEqual(expectedReads);

            expect(harness.get)
              .toHaveBeenCalledTimes(7);

            expect(harness.create)
              .toHaveBeenCalledTimes(1);

            expect(harness.create)
              .toHaveBeenCalledWith(
                expect.objectContaining({
                  path:
                    harness.destinationReservationPath,
                }),
                expectedReservation,
              );

            expect(harness.remove)
              .toHaveBeenCalledTimes(1);

            expect(harness.remove)
              .toHaveBeenCalledWith(
                expect.objectContaining({
                  path:
                    harness.sourceReservationPath,
                }),
              );

            expect(harness.set)
              .toHaveBeenCalledTimes(1);

            expect(harness.set)
              .toHaveBeenCalledWith(
                expect.objectContaining({
                  path: harness.entityPath,
                }),
                expectedDocument,
              );

            expect(harness.update)
              .not.toHaveBeenCalled();

            expect(harness.events)
              .toStrictEqual([
                ...expectedEvents,
                ...(
                  failureBoundary === "after-staging"
                    ? [
                        `set:${harness.entityPath}`,
                      ]
                    : []
                ),
              ]);

            expect(harness.documents)
              .toStrictEqual(originalDocuments);

            expect(harness.documents.get(
              harness.entityPath,
            )).toStrictEqual(storedDocument);

            expect(harness.documents.get(
              harness.sourceReservationPath,
            )).toStrictEqual(
              harness.sourceReservation,
            );

            expect(harness.documents.has(
              harness.destinationReservationPath,
            )).toBe(false);

            expect(harness.context.request)
              .toStrictEqual(originalRequest);
          },
        );
      },
    );
  },
);

/* =========================================================
   Unchanged movement write isolation
========================================================= */

describe.each([false, true])(
  "Subcategory movement unchanged write isolation (sameDomain=%s)",
  (sameDomain) => {
    function prohibitWrites(
      harness: ReturnType<typeof createHarness>,
    ) {
      harness.create.mockImplementation(() => {
        throw new Error(
          "Unexpected reservation creation.",
        );
      });

      harness.remove.mockImplementation(() => {
        throw new Error(
          "Unexpected reservation deletion.",
        );
      });

      harness.set.mockImplementation(() => {
        throw new Error(
          "Unexpected document replacement.",
        );
      });

      harness.update.mockImplementation(() => {
        throw new Error(
          "Unexpected document update.",
        );
      });
    }

    function expectedReads(
      harness: ReturnType<typeof createHarness>,
    ) {
      return [
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.sourceReservationPath,
      ];
    }

    describe.each([
      1,
      2,
      10,
      Number.MAX_SAFE_INTEGER,
    ])(
      "Stored version (%s)",
      (version) => {
        it.each([
          "standard",
          "alternative",
          "absent-presentation",
        ] as const)(
          "remains write-free for %s documents",
          async (fixtureMode) => {
            const harness = createHarness({
              sameDomain,
              ...(
                fixtureMode === "alternative"
                  ? {
                      userId: "user-alternative",
                      entityId: "subcategory-alternative",
                      operationId: "operation-alternative",
                    }
                  : {}
              ),
              payload: {
                categoryId: SOURCE_CATEGORY_ID,
                expectedVersion: version,
              },
            });

            const storedDocument:
              Record<string, unknown> = {
                ...harness.stored.document,
                version,
              };

            if (
              fixtureMode === "absent-presentation"
            ) {
              delete storedDocument.description;
              delete storedDocument.color;
              delete storedDocument.icon;
            }

            harness.documents.set(
              harness.entityPath,
              storedDocument,
            );

            const originalDocuments =
              structuredClone(harness.documents);

            const originalRequest =
              structuredClone(harness.context.request);

            prohibitWrites(harness);

            await expect(
              harness.execute(),
            ).resolves.toStrictEqual({
              entityId: harness.entityId,
              version,
              changed: false,
            });

            expect(harness.readPaths())
              .toStrictEqual(
                expectedReads(harness),
              );

            expect(harness.get)
              .toHaveBeenCalledTimes(4);

            expect(harness.events)
              .toStrictEqual(
                expectedReads(harness).map(
                  (path) => `get:${path}`,
                ),
              );

            expect(harness.documents)
              .toStrictEqual(originalDocuments);

            expect(harness.documents.get(
              harness.entityPath,
            )).toStrictEqual(storedDocument);

            expect(harness.documents.get(
              harness.sourceReservationPath,
            )).toStrictEqual(
              harness.sourceReservation,
            );

            expect(harness.documents.has(
              harness.destinationReservationPath,
            )).toBe(false);

            expect(harness.context.request)
              .toStrictEqual(originalRequest);

            harness.expectNoWrites();
          },
        );
      },
    );

    it.each([
      "missing",
      "incorrect-owner",
      "incorrect-holder",
      "incorrect-name",
    ] as const)(
      "still validates a %s source reservation",
      async (corruption) => {
        const harness = createHarness({
          sameDomain,
          payload: {
            categoryId: SOURCE_CATEGORY_ID,
          },
        });

        if (corruption === "missing") {
          harness.documents.delete(
            harness.sourceReservationPath,
          );
        } else {
          const reservation = {
            ...harness.sourceReservation,
          };

          switch (corruption) {
            case "incorrect-owner":
              reservation.userId =
                "foreign-user";
              break;

            case "incorrect-holder":
              reservation.entityId =
                "different-subcategory";
              break;

            case "incorrect-name":
              reservation.normalizedName =
                "different name";
              break;
          }

          harness.documents.set(
            harness.sourceReservationPath,
            reservation,
          );
        }

        const originalDocuments =
          structuredClone(harness.documents);

        const originalRequest =
          structuredClone(harness.context.request);

        prohibitWrites(harness);

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expect(harness.readPaths())
          .toStrictEqual(
            expectedReads(harness),
          );

        expect(harness.get)
          .toHaveBeenCalledTimes(4);

        expect(harness.events)
          .toStrictEqual(
            expectedReads(harness).map(
              (path) => `get:${path}`,
            ),
          );

        expect(harness.documents)
          .toStrictEqual(originalDocuments);

        expect(harness.context.request)
          .toStrictEqual(originalRequest);

        harness.expectNoWrites();
      },
    );

    it("remains write-free across repeated unchanged executions", async () => {
      const harness = createHarness({
        sameDomain,
        payload: {
          categoryId: SOURCE_CATEGORY_ID,
        },
      });

      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(harness.context.request);

      prohibitWrites(harness);

      for (let iteration = 0; iteration < 3; iteration++) {
        harness.get.mockClear();
        harness.events.length = 0;

        await expect(
          harness.execute(),
        ).resolves.toStrictEqual({
          entityId: harness.entityId,
          version: 1,
          changed: false,
        });

        expect(harness.readPaths())
          .toStrictEqual(
            expectedReads(harness),
          );

        expect(harness.events)
          .toStrictEqual(
            expectedReads(harness).map(
              (path) => `get:${path}`,
            ),
          );

        expect(harness.documents)
          .toStrictEqual(originalDocuments);

        expect(harness.context.request)
          .toStrictEqual(originalRequest);

        harness.expectNoWrites();
      }
    });
  },
);

/* =========================================================
   Recovery following transient read failures
========================================================= */

describe.each([false, true])(
  "Subcategory movement recovery following read failures (sameDomain=%s)",
  (sameDomain) => {
    describe.each([false, true])(
      "Movement configuration (sameParent=%s)",
      (sameParent) => {
        const readTargets: [string, number][] = sameParent
          ? [
              ["entity", 0],
              ["source category", 1],
              ["source domain", 2],
              ["source reservation", 3],
            ]
          : [
              ["entity", 0],
              ["source category", 1],
              ["source domain", 2],
              ["destination category", 3],
              ["destination domain", 4],
              ["source reservation", 5],
              ["destination reservation", 6],
            ];

        describe.each(readTargets)(
          "Transient failure target: %s",
          (label, failureIndex) => {
            it.each([1, 3])(
              "recovers following %s failed executions",
              async (failureCount) => {
                const harness = createHarness({
                  sameDomain,
                  payload: {
                    categoryId: sameParent
                      ? SOURCE_CATEGORY_ID
                      : DESTINATION_CATEGORY_ID,
                  },
                });

                const baseline = createHarness({
                  sameDomain,
                  payload: {
                    categoryId: sameParent
                      ? SOURCE_CATEGORY_ID
                      : DESTINATION_CATEGORY_ID,
                  },
                });

                const baselineResult =
                  await baseline.execute();

                const originalDocuments =
                  structuredClone(harness.documents);

                const originalRequest =
                  structuredClone(harness.context.request);

                const originalGet =
                  harness.get.getMockImplementation()!;

                const expectedReads = [
                  harness.entityPath,
                  harness.sourceCategoryPath,
                  harness.sourceDomainPath,
                  ...(
                    sameParent
                      ? []
                      : [
                          harness.destinationCategoryPath,
                          harness.destinationDomainPath,
                        ]
                  ),
                  harness.sourceReservationPath,
                  ...(
                    sameParent
                      ? []
                      : [
                          harness.destinationReservationPath,
                        ]
                  ),
                ];

                for (
                  let attempt = 0;
                  attempt < failureCount;
                  attempt++
                ) {
                  const failure = new Error(
                    `Transient ${label} failure: ${attempt}`,
                  );

                  let readIndex = 0;

                  harness.get.mockClear();
                  harness.events.length = 0;

                  harness.get.mockImplementation(
                    (ref) => {
                      const currentIndex =
                        readIndex++;

                      if (
                        currentIndex === failureIndex
                      ) {
                        return Promise.reject(failure);
                      }

                      return originalGet(ref);
                    },
                  );

                  await expect(
                    harness.execute(),
                  ).rejects.toBe(failure);

                  expect(harness.readPaths())
                    .toStrictEqual(
                      expectedReads.slice(
                        0,
                        failureIndex + 1,
                      ),
                    );

                  expect(harness.events)
                    .toStrictEqual(
                      expectedReads
                        .slice(0, failureIndex)
                        .map(
                          (path) => `get:${path}`,
                        ),
                    );

                  expect(harness.documents)
                    .toStrictEqual(originalDocuments);

                  expect(harness.context.request)
                    .toStrictEqual(originalRequest);

                  harness.expectNoWrites();
                }

                harness.get.mockImplementation(
                  originalGet,
                );

                harness.get.mockClear();
                harness.events.length = 0;

                const recoveredResult =
                  await harness.execute();

                expect(recoveredResult)
                  .toStrictEqual(baselineResult);

                expect(recoveredResult)
                  .toStrictEqual({
                    entityId: harness.entityId,
                    version: sameParent ? 1 : 2,
                    changed: !sameParent,
                  });

                expect(harness.readPaths())
                  .toStrictEqual(expectedReads);

                expect(harness.events)
                  .toStrictEqual(baseline.events);

                expect(harness.get)
                  .toHaveBeenCalledTimes(
                    expectedReads.length,
                  );

                expect(
                  harness.create.mock.calls.map(
                    ([ref, document]) => ({
                      path: ref.path,
                      document,
                    }),
                  ),
                ).toStrictEqual(
                  baseline.create.mock.calls.map(
                    ([ref, document]) => ({
                      path: ref.path,
                      document,
                    }),
                  ),
                );

                expect(
                  harness.remove.mock.calls.map(
                    ([ref]) => ref.path,
                  ),
                ).toStrictEqual(
                  baseline.remove.mock.calls.map(
                    ([ref]) => ref.path,
                  ),
                );

                expect(
                  harness.set.mock.calls.map(
                    ([ref, document]) => ({
                      path: ref.path,
                      document,
                    }),
                  ),
                ).toStrictEqual(
                  baseline.set.mock.calls.map(
                    ([ref, document]) => ({
                      path: ref.path,
                      document,
                    }),
                  ),
                );

                expect(harness.update)
                  .not.toHaveBeenCalled();

                if (sameParent) {
                  harness.expectNoWrites();
                } else {
                  expect(harness.create)
                    .toHaveBeenCalledTimes(1);

                  expect(harness.remove)
                    .toHaveBeenCalledTimes(1);

                  expect(harness.set)
                    .toHaveBeenCalledTimes(1);

                  expect(harness.create)
                    .toHaveBeenCalledWith(
                      expect.objectContaining({
                        path:
                          harness.destinationReservationPath,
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

                  expect(harness.remove)
                    .toHaveBeenCalledWith(
                      expect.objectContaining({
                        path:
                          harness.sourceReservationPath,
                      }),
                    );

                  expect(harness.set)
                    .toHaveBeenCalledWith(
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
                }

                expect(harness.documents)
                  .toStrictEqual(originalDocuments);

                expect(harness.context.request)
                  .toStrictEqual(originalRequest);
              },
            );
          },
        );
      },
    );
  },
);

/* =========================================================
   Recovery following transient write failures
========================================================= */

describe.each([false, true])(
  "Subcategory movement recovery following write failures (sameDomain=%s)",
  (sameDomain) => {
    describe.each([
      "create",
      "delete",
      "set",
    ] as const)(
      "Transient write failure target (%s)",
      (target) => {
        describe.each([
          "before-staging",
          "after-staging",
        ] as const)(
          "Failure boundary (%s)",
          (failureBoundary) => {
            it.each([1, 3])(
              "recovers following %s failed executions",
              async (failureCount) => {
                const harness = createHarness({
                  sameDomain,
                });

                const baseline = createHarness({
                  sameDomain,
                });

                const baselineResult =
                  await baseline.execute();

                const originalDocuments =
                  structuredClone(harness.documents);

                const originalRequest =
                  structuredClone(harness.context.request);

                const originalCreate =
                  harness.create.getMockImplementation()!;

                const originalRemove =
                  harness.remove.getMockImplementation()!;

                const originalSet =
                  harness.set.getMockImplementation()!;

                const expectedReads = [
                  harness.entityPath,
                  harness.sourceCategoryPath,
                  harness.sourceDomainPath,
                  harness.destinationCategoryPath,
                  harness.destinationDomainPath,
                  harness.sourceReservationPath,
                  harness.destinationReservationPath,
                ];

                const expectedReadEvents =
                  expectedReads.map(
                    (path) => `get:${path}`,
                  );

                const expectedReservation = {
                  id: harness.destinationReservationId,
                  userId: harness.userId,
                  entityId: harness.entityId,
                  scope:
                    harness.destinationIdentity.scope,
                  normalizedName:
                    harness.destinationIdentity.normalizedName,
                  createdAt: UPDATED_AT,
                };

                const expectedDocument = {
                  ...harness.stored.document,
                  categoryId:
                    harness.destinationCategoryId,
                  version: 2,
                  updatedAt: UPDATED_AT,
                };

                const expectedWriteEvents = [
                  `create:${harness.destinationReservationPath}`,
                  `delete:${harness.sourceReservationPath}`,
                  `set:${harness.entityPath}`,
                ];

                const targetIndex =
                  target === "create"
                    ? 0
                    : target === "delete"
                      ? 1
                      : 2;

                function resetAttempt() {
                  harness.get.mockClear();
                  harness.create.mockClear();
                  harness.remove.mockClear();
                  harness.set.mockClear();
                  harness.update.mockClear();

                  harness.events.length = 0;

                  harness.create.mockImplementation(
                    originalCreate,
                  );

                  harness.remove.mockImplementation(
                    originalRemove,
                  );

                  harness.set.mockImplementation(
                    originalSet,
                  );
                }

                for (
                  let attempt = 0;
                  attempt < failureCount;
                  attempt++
                ) {
                  resetAttempt();

                  const failure = new Error(
                    `Transient ${target} failure: ${attempt}`,
                  );

                  if (target === "create") {
                    harness.create.mockImplementation(
                      (ref, document) => {
                        if (
                          failureBoundary === "after-staging"
                        ) {
                          originalCreate(ref, document);
                        }

                        throw failure;
                      },
                    );
                  }

                  if (target === "delete") {
                    harness.remove.mockImplementation(
                      (ref) => {
                        if (
                          failureBoundary === "after-staging"
                        ) {
                          originalRemove(ref);
                        }

                        throw failure;
                      },
                    );
                  }

                  if (target === "set") {
                    harness.set.mockImplementation(
                      (ref, document) => {
                        if (
                          failureBoundary === "after-staging"
                        ) {
                          originalSet(ref, document);
                        }

                        throw failure;
                      },
                    );
                  }

                  await expect(
                    harness.execute(),
                  ).rejects.toBe(failure);

                  expect(harness.readPaths())
                    .toStrictEqual(expectedReads);

                  expect(harness.get)
                    .toHaveBeenCalledTimes(7);

                  expect(harness.create)
                    .toHaveBeenCalledTimes(1);

                  expect(harness.remove)
                    .toHaveBeenCalledTimes(
                      targetIndex >= 1 ? 1 : 0,
                    );

                  expect(harness.set)
                    .toHaveBeenCalledTimes(
                      targetIndex >= 2 ? 1 : 0,
                    );

                  expect(harness.update)
                    .not.toHaveBeenCalled();

                  expect(harness.create)
                    .toHaveBeenCalledWith(
                      expect.objectContaining({
                        path:
                          harness.destinationReservationPath,
                      }),
                      expectedReservation,
                    );

                  if (targetIndex >= 1) {
                    expect(harness.remove)
                      .toHaveBeenCalledWith(
                        expect.objectContaining({
                          path:
                            harness.sourceReservationPath,
                        }),
                      );
                  }

                  if (targetIndex >= 2) {
                    expect(harness.set)
                      .toHaveBeenCalledWith(
                        expect.objectContaining({
                          path: harness.entityPath,
                        }),
                        expectedDocument,
                      );
                  }

                  expect(harness.events)
                    .toStrictEqual([
                      ...expectedReadEvents,
                      ...expectedWriteEvents.slice(
                        0,
                        targetIndex +
                          (
                            failureBoundary === "after-staging"
                              ? 1
                              : 0
                          ),
                      ),
                    ]);

                  expect(harness.documents)
                    .toStrictEqual(originalDocuments);

                  expect(harness.documents.get(
                    harness.entityPath,
                  )).toStrictEqual(
                    harness.stored.document,
                  );

                  expect(harness.documents.get(
                    harness.sourceReservationPath,
                  )).toStrictEqual(
                    harness.sourceReservation,
                  );

                  expect(harness.documents.has(
                    harness.destinationReservationPath,
                  )).toBe(false);

                  expect(harness.context.request)
                    .toStrictEqual(originalRequest);
                }

                resetAttempt();

                const recoveredResult =
                  await harness.execute();

                expect(recoveredResult)
                  .toStrictEqual(baselineResult);

                expect(recoveredResult)
                  .toStrictEqual({
                    entityId: harness.entityId,
                    version: 2,
                    changed: true,
                  });

                expect(harness.readPaths())
                  .toStrictEqual(expectedReads);

                expect(harness.get)
                  .toHaveBeenCalledTimes(7);

                expect(harness.events)
                  .toStrictEqual(baseline.events);

                expect(harness.events)
                  .toStrictEqual([
                    ...expectedReadEvents,
                    ...expectedWriteEvents,
                  ]);

                expect(harness.create)
                  .toHaveBeenCalledTimes(1);

                expect(harness.remove)
                  .toHaveBeenCalledTimes(1);

                expect(harness.set)
                  .toHaveBeenCalledTimes(1);

                expect(harness.update)
                  .not.toHaveBeenCalled();

                expect(harness.create)
                  .toHaveBeenCalledWith(
                    expect.objectContaining({
                      path:
                        harness.destinationReservationPath,
                    }),
                    expectedReservation,
                  );

                expect(harness.remove)
                  .toHaveBeenCalledWith(
                    expect.objectContaining({
                      path:
                        harness.sourceReservationPath,
                    }),
                  );

                expect(harness.set)
                  .toHaveBeenCalledWith(
                    expect.objectContaining({
                      path: harness.entityPath,
                    }),
                    expectedDocument,
                  );

                expect(
                  harness.create.mock.calls.map(
                    ([ref, document]) => ({
                      path: ref.path,
                      document,
                    }),
                  ),
                ).toStrictEqual(
                  baseline.create.mock.calls.map(
                    ([ref, document]) => ({
                      path: ref.path,
                      document,
                    }),
                  ),
                );

                expect(
                  harness.remove.mock.calls.map(
                    ([ref]) => ref.path,
                  ),
                ).toStrictEqual(
                  baseline.remove.mock.calls.map(
                    ([ref]) => ref.path,
                  ),
                );

                expect(
                  harness.set.mock.calls.map(
                    ([ref, document]) => ({
                      path: ref.path,
                      document,
                    }),
                  ),
                ).toStrictEqual(
                  baseline.set.mock.calls.map(
                    ([ref, document]) => ({
                      path: ref.path,
                      document,
                    }),
                  ),
                );

                expect(harness.documents)
                  .toStrictEqual(originalDocuments);

                expect(harness.context.request)
                  .toStrictEqual(originalRequest);
              },
            );
          },
        );
      },
    );
  },
);

/* =========================================================
   Recovery following holder resolution failures
========================================================= */

describe.each([false, true])(
  "Subcategory movement holder resolution recovery (sameDomain=%s)",
  (sameDomain) => {
    describe.each([false, true])(
      "Holder lifecycle (archived=%s)",
      (archived) => {
        const readTargets: [string, number][] = [
          ["holder subcategory", 7],
          ["holder category", 8],
          ["holder domain", 9],
        ];

        describe.each(readTargets)(
          "Transient failure target: %s",
          (label, failureIndex) => {
            it.each([1, 3])(
              "recovers following %s failed executions",
              async (failureCount) => {
                const harness = createHarness({
                  sameDomain,
                });

                const holderId =
                  "subcategory-holder";

                const holder =
                  createGrowthSubcategoryCandidate(
                    {
                      userId: harness.userId,
                      generatedEntityId: holderId,
                      timestamp: CREATED_AT,
                    },
                    {
                      categoryId:
                        harness.destinationCategoryId,
                      name: harness.stored.entity.name,
                      order: 10,
                    },
                  );

                const holderPath =
                  `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_CATEGORIES}/${holderId}`;

                const holderDocument = {
                  ...holder.document,
                  ...(archived
                    ? { archivedAt: CREATED_AT }
                    : {}),
                };

                const holderReservation = {
                  id: harness.destinationReservationId,
                  userId: harness.userId,
                  entityId: holderId,
                  scope:
                    harness.destinationIdentity.scope,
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
                  structuredClone(holderReservation),
                );

                const originalDocuments =
                  structuredClone(harness.documents);

                const originalRequest =
                  structuredClone(harness.context.request);

                const originalGet =
                  harness.get.getMockImplementation()!;

                const movementReads = [
                  harness.entityPath,
                  harness.sourceCategoryPath,
                  harness.sourceDomainPath,
                  harness.destinationCategoryPath,
                  harness.destinationDomainPath,
                  harness.sourceReservationPath,
                  harness.destinationReservationPath,
                ];

                const occupiedReads = [
                  ...movementReads,
                  holderPath,
                  harness.destinationCategoryPath,
                  harness.destinationDomainPath,
                ];

                function resetReads() {
                  harness.get.mockClear();
                  harness.events.length = 0;
                }

                function expectOccupiedState() {
                  expect(harness.documents)
                    .toStrictEqual(originalDocuments);

                  expect(harness.documents.get(
                    holderPath,
                  )).toStrictEqual(holderDocument);

                  expect(harness.documents.get(
                    harness.destinationReservationPath,
                  )).toStrictEqual(holderReservation);

                  expect(harness.documents.get(
                    harness.sourceReservationPath,
                  )).toStrictEqual(
                    harness.sourceReservation,
                  );

                  expect(harness.context.request)
                    .toStrictEqual(originalRequest);

                  harness.expectNoWrites();
                }

                /*
                 * Phase 1:
                 * Repeated infrastructure failures.
                 */

                for (
                  let attempt = 0;
                  attempt < failureCount;
                  attempt++
                ) {
                  resetReads();

                  const failure = new Error(
                    `Transient ${label} failure: ${attempt}`,
                  );

                  let readIndex = 0;

                  harness.get.mockImplementation(
                    (ref) => {
                      const currentIndex =
                        readIndex++;

                      if (
                        currentIndex === failureIndex
                      ) {
                        return Promise.reject(failure);
                      }

                      return originalGet(ref);
                    },
                  );

                  await expect(
                    harness.execute(),
                  ).rejects.toBe(failure);

                  expect(harness.readPaths())
                    .toStrictEqual(
                      occupiedReads.slice(
                        0,
                        failureIndex + 1,
                      ),
                    );

                  expect(harness.get)
                    .toHaveBeenCalledTimes(
                      failureIndex + 1,
                    );

                  expect(harness.events)
                    .toStrictEqual(
                      occupiedReads
                        .slice(0, failureIndex)
                        .map(
                          (path) => `get:${path}`,
                        ),
                    );

                  expectOccupiedState();
                }

                /*
                 * Phase 2:
                 * Infrastructure recovers, but the
                 * destination remains occupied.
                 */

                harness.get.mockImplementation(
                  originalGet,
                );

                for (
                  let iteration = 0;
                  iteration < 2;
                  iteration++
                ) {
                  resetReads();

                  await expect(
                    harness.execute(),
                  ).rejects.toMatchObject({
                    code: "VALIDATION_FAILED",
                    message:
                      "This name is already in use within the selected organization scope.",
                  });

                  expect(harness.readPaths())
                    .toStrictEqual(occupiedReads);

                  expect(harness.get)
                    .toHaveBeenCalledTimes(10);

                  expect(harness.events)
                    .toStrictEqual(
                      occupiedReads.map(
                        (path) => `get:${path}`,
                      ),
                    );

                  expectOccupiedState();
                }

                /*
                 * Phase 3:
                 * A separate authoritative fixture
                 * represents a renamed holder.
                 *
                 * The holder retains its identity,
                 * parent, and archive state.
                 */

                const available = createHarness({
                  sameDomain,
                });

                const renamedHolder =
                  createGrowthSubcategoryCandidate(
                    {
                      userId: available.userId,
                      generatedEntityId: holderId,
                      timestamp: CREATED_AT,
                    },
                    {
                      categoryId:
                        available.destinationCategoryId,
                      name: "Renamed destination holder",
                      order: 10,
                    },
                  );

                const renamedHolderDocument = {
                  ...renamedHolder.document,
                  version: 2,
                  updatedAt: UPDATED_AT,
                  ...(archived
                    ? { archivedAt: CREATED_AT }
                    : {}),
                };

                const renamedIdentity =
                  deriveGrowthEntityReservationIdentity({
                    kind: "subcategory",
                    entity: renamedHolder.entity,
                  });

                const renamedReservationId =
                  deriveGrowthOrganizationNameReservationId(
                    renamedIdentity,
                  );

                const renamedReservationPath =
                  `${COLLECTIONS.USERS}/${available.userId}/${COLLECTIONS.GROWTH_UNIQUE_KEYS}/${renamedReservationId}`;

                const renamedReservation = {
                  id: renamedReservationId,
                  userId: available.userId,
                  entityId: holderId,
                  scope: renamedIdentity.scope,
                  normalizedName:
                    renamedIdentity.normalizedName,
                  createdAt: UPDATED_AT,
                };

                expect(renamedReservationId)
                  .not.toBe(
                    available.destinationReservationId,
                  );

                expect(renamedReservationId)
                  .not.toBe(
                    available.sourceReservationId,
                  );

                available.documents.set(
                  holderPath,
                  structuredClone(
                    renamedHolderDocument,
                  ),
                );

                available.documents.set(
                  renamedReservationPath,
                  structuredClone(
                    renamedReservation,
                  ),
                );

                expect(available.documents.has(
                  available.destinationReservationPath,
                )).toBe(false);

                expect(available.context.request)
                  .toStrictEqual(originalRequest);

                const availableDocuments =
                  structuredClone(available.documents);

                await expect(
                  available.execute(),
                ).resolves.toStrictEqual({
                  entityId: available.entityId,
                  version: 2,
                  changed: true,
                });

                expect(available.readPaths())
                  .toStrictEqual(movementReads);

                expect(available.get)
                  .toHaveBeenCalledTimes(7);

                expect(available.events)
                  .toStrictEqual([
                    ...movementReads.map(
                      (path) => `get:${path}`,
                    ),
                    `create:${available.destinationReservationPath}`,
                    `delete:${available.sourceReservationPath}`,
                    `set:${available.entityPath}`,
                  ]);

                expect(available.create)
                  .toHaveBeenCalledTimes(1);

                expect(available.create)
                  .toHaveBeenCalledWith(
                    expect.objectContaining({
                      path:
                        available.destinationReservationPath,
                    }),
                    {
                      id:
                        available.destinationReservationId,
                      userId: available.userId,
                      entityId: available.entityId,
                      scope:
                        available.destinationIdentity.scope,
                      normalizedName:
                        available.destinationIdentity.normalizedName,
                      createdAt: UPDATED_AT,
                    },
                  );

                expect(available.remove)
                  .toHaveBeenCalledTimes(1);

                expect(available.remove)
                  .toHaveBeenCalledWith(
                    expect.objectContaining({
                      path:
                        available.sourceReservationPath,
                    }),
                  );

                expect(available.set)
                  .toHaveBeenCalledTimes(1);

                expect(available.set)
                  .toHaveBeenCalledWith(
                    expect.objectContaining({
                      path: available.entityPath,
                    }),
                    {
                      ...available.stored.document,
                      categoryId:
                        available.destinationCategoryId,
                      version: 2,
                      updatedAt: UPDATED_AT,
                    },
                  );

                expect(available.update)
                  .not.toHaveBeenCalled();

                expect(available.documents)
                  .toStrictEqual(availableDocuments);

                expect(available.documents.get(
                  holderPath,
                )).toStrictEqual(
                  renamedHolderDocument,
                );

                expect(available.documents.get(
                  renamedReservationPath,
                )).toStrictEqual(
                  renamedReservation,
                );

                expect(available.context.request)
                  .toStrictEqual(originalRequest);

                /*
                 * The original occupied fixture must
                 * remain completely unaffected.
                 */

                expectOccupiedState();
              },
            );
          },
        );
      },
    );
  },
);

/* =========================================================
   Authoritative target and source error precedence
========================================================= */

describe.each([false, true])(
  "Subcategory movement target and source error precedence (sameDomain=%s)",
  (sameDomain) => {
    describe.each([false, true])(
      "Movement configuration (sameParent=%s)",
      (sameParent) => {
        function createPrecedenceHarness() {
          return createHarness({
            sameDomain,
            payload: {
              categoryId: sameParent
                ? SOURCE_CATEGORY_ID
                : DESTINATION_CATEGORY_ID,
            },
          });
        }

        type Harness =
          ReturnType<typeof createPrecedenceHarness>;

        async function expectPrecedenceFailure(
          harness: Harness,
          code: string,
          expectedReads: string[],
        ) {
          const originalDocuments =
            structuredClone(harness.documents);

          const originalRequest =
            structuredClone(harness.context.request);

          await expect(
            harness.execute(),
          ).rejects.toMatchObject({
            code,
          });

          expect(harness.readPaths())
            .toStrictEqual(expectedReads);

          expect(harness.get)
            .toHaveBeenCalledTimes(
              expectedReads.length,
            );

          expect(harness.events)
            .toStrictEqual(
              expectedReads.map(
                (path) => `get:${path}`,
              ),
            );

          expect(harness.documents)
            .toStrictEqual(originalDocuments);

          expect(harness.context.request)
            .toStrictEqual(originalRequest);

          harness.expectNoWrites();
        }

        it("prioritizes target integrity over version conflict and archival", async () => {
          const harness =
            createPrecedenceHarness();

          harness.documents.set(
            harness.entityPath,
            {
              ...harness.stored.document,
              userId: "incorrect-user",
              version: 2,
              archivedAt: CREATED_AT,
            },
          );

          await expectPrecedenceFailure(
            harness,
            "INTEGRITY_ERROR",
            [harness.entityPath],
          );
        });

        it("prioritizes version conflict over target archival", async () => {
          const harness =
            createPrecedenceHarness();

          harness.documents.set(
            harness.entityPath,
            {
              ...harness.stored.document,
              version: 2,
              archivedAt: CREATED_AT,
            },
          );

          await expectPrecedenceFailure(
            harness,
            "VERSION_CONFLICT",
            [harness.entityPath],
          );
        });

        it("prioritizes a missing target over missing source hierarchy", async () => {
          const harness =
            createPrecedenceHarness();

          harness.documents.delete(
            harness.entityPath,
          );

          harness.documents.delete(
            harness.sourceCategoryPath,
          );

          harness.documents.delete(
            harness.sourceDomainPath,
          );

          await expectPrecedenceFailure(
            harness,
            "NOT_FOUND",
            [harness.entityPath],
          );
        });

        it("prioritizes version conflict over missing source hierarchy", async () => {
          const harness =
            createPrecedenceHarness();

          harness.documents.set(
            harness.entityPath,
            {
              ...harness.stored.document,
              version: 2,
            },
          );

          harness.documents.delete(
            harness.sourceCategoryPath,
          );

          harness.documents.delete(
            harness.sourceDomainPath,
          );

          await expectPrecedenceFailure(
            harness,
            "VERSION_CONFLICT",
            [harness.entityPath],
          );
        });

        it("prioritizes target archival over missing source hierarchy", async () => {
          const harness =
            createPrecedenceHarness();

          harness.documents.set(
            harness.entityPath,
            {
              ...harness.stored.document,
              archivedAt: CREATED_AT,
            },
          );

          harness.documents.delete(
            harness.sourceCategoryPath,
          );

          harness.documents.delete(
            harness.sourceDomainPath,
          );

          await expectPrecedenceFailure(
            harness,
            "INVALID_TRANSITION",
            [harness.entityPath],
          );
        });

        it("prioritizes source category integrity over source domain integrity", async () => {
          const harness =
            createPrecedenceHarness();

          harness.documents.set(
            harness.sourceCategoryPath,
            {
              ...harness.sourceCategory.document,
              userId: "incorrect-user",
            },
          );

          harness.documents.delete(
            harness.sourceDomainPath,
          );

          await expectPrecedenceFailure(
            harness,
            "INTEGRITY_ERROR",
            [
              harness.entityPath,
              harness.sourceCategoryPath,
            ],
          );
        });

        it("prioritizes missing source domain integrity over source category archival", async () => {
          const harness =
            createPrecedenceHarness();

          harness.documents.set(
            harness.sourceCategoryPath,
            {
              ...harness.sourceCategory.document,
              archivedAt: CREATED_AT,
            },
          );

          harness.documents.delete(
            harness.sourceDomainPath,
          );

          await expectPrecedenceFailure(
            harness,
            "INTEGRITY_ERROR",
            [
              harness.entityPath,
              harness.sourceCategoryPath,
              harness.sourceDomainPath,
            ],
          );
        });

        it("prioritizes malformed source domain integrity over source category archival", async () => {
          const harness =
            createPrecedenceHarness();

          harness.documents.set(
            harness.sourceCategoryPath,
            {
              ...harness.sourceCategory.document,
              archivedAt: CREATED_AT,
            },
          );

          harness.documents.set(
            harness.sourceDomainPath,
            {
              invalid: true,
            },
          );

          await expectPrecedenceFailure(
            harness,
            "INTEGRITY_ERROR",
            [
              harness.entityPath,
              harness.sourceCategoryPath,
              harness.sourceDomainPath,
            ],
          );
        });

        it("prioritizes source category archival over missing source reservation", async () => {
          const harness =
            createPrecedenceHarness();

          harness.documents.set(
            harness.sourceCategoryPath,
            {
              ...harness.sourceCategory.document,
              archivedAt: CREATED_AT,
            },
          );

          harness.documents.delete(
            harness.sourceReservationPath,
          );

          await expectPrecedenceFailure(
            harness,
            "REFERENCE_ARCHIVED",
            [
              harness.entityPath,
              harness.sourceCategoryPath,
              harness.sourceDomainPath,
            ],
          );
        });

        it("prioritizes source domain archival over missing source reservation", async () => {
          const harness =
            createPrecedenceHarness();

          harness.documents.set(
            harness.sourceDomainPath,
            {
              ...harness.sourceDomain.document,
              archivedAt: CREATED_AT,
            },
          );

          harness.documents.delete(
            harness.sourceReservationPath,
          );

          await expectPrecedenceFailure(
            harness,
            "REFERENCE_ARCHIVED",
            [
              harness.entityPath,
              harness.sourceCategoryPath,
              harness.sourceDomainPath,
            ],
          );
        });
      },
    );
  },
);

describe.each([false, true])(
  "Subcategory movement source precedence over destination validation (sameDomain=%s)",
  (sameDomain) => {
    it.each([
      "invalid/category",
      ENTITY_ID,
    ])(
      "prioritizes source archival over invalid destination %s",
      async (categoryId) => {
        const harness = createHarness({
          sameDomain,
          payload: {
            categoryId,
          },
        });

        harness.documents.set(
          harness.sourceCategoryPath,
          {
            ...harness.sourceCategory.document,
            archivedAt: CREATED_AT,
          },
        );

        const originalDocuments =
          structuredClone(harness.documents);

        const originalRequest =
          structuredClone(harness.context.request);

        const expectedReads = [
          harness.entityPath,
          harness.sourceCategoryPath,
          harness.sourceDomainPath,
        ];

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "REFERENCE_ARCHIVED",
        });

        expect(harness.readPaths())
          .toStrictEqual(expectedReads);

        expect(harness.get)
          .toHaveBeenCalledTimes(3);

        expect(harness.events)
          .toStrictEqual(
            expectedReads.map(
              (path) => `get:${path}`,
            ),
          );

        expect(harness.documents)
          .toStrictEqual(originalDocuments);

        expect(harness.context.request)
          .toStrictEqual(originalRequest);

        harness.expectNoWrites();
      },
    );

    it("prioritizes source hierarchy failure over missing destination category", async () => {
      const harness = createHarness({
        sameDomain,
      });

      harness.documents.delete(
        harness.sourceCategoryPath,
      );

      harness.documents.delete(
        harness.destinationCategoryPath,
      );

      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(harness.context.request);

      const expectedReads = [
        harness.entityPath,
        harness.sourceCategoryPath,
      ];

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.readPaths())
        .toStrictEqual(expectedReads);

      expect(harness.get)
        .toHaveBeenCalledTimes(2);

      expect(harness.events)
        .toStrictEqual(
          expectedReads.map(
            (path) => `get:${path}`,
          ),
        );

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(harness.context.request)
        .toStrictEqual(originalRequest);

      harness.expectNoWrites();
    });
  },
);

/* =========================================================
   Destination hierarchy and metadata error precedence
========================================================= */

describe.each([false, true])(
  "Subcategory movement destination and metadata error precedence (sameDomain=%s)",
  (sameDomain) => {
    type Harness = ReturnType<typeof createHarness>;

    function sourceReads(harness: Harness) {
      return [
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
      ];
    }

    function destinationReads(harness: Harness) {
      return [
        ...sourceReads(harness),
        harness.destinationCategoryPath,
        harness.destinationDomainPath,
      ];
    }

    function createMaximumVersionHarness(
      timestamp = UPDATED_AT,
    ) {
      const harness = createHarness({
        sameDomain,
        timestamp,
        payload: {
          expectedVersion: Number.MAX_SAFE_INTEGER,
        },
      });

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          version: Number.MAX_SAFE_INTEGER,
          updatedAt: UPDATED_AT,
        },
      );

      return harness;
    }

    function createEarlierTimestampHarness() {
      const harness = createHarness({
        sameDomain,
        timestamp: CREATED_AT,
      });

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          updatedAt: UPDATED_AT,
        },
      );

      return harness;
    }

    async function expectPrecedenceFailure(
      harness: Harness,
      code: string,
      expectedReads: string[],
    ) {
      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(harness.context.request);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code,
      });

      expect(harness.readPaths())
        .toStrictEqual(expectedReads);

      expect(harness.get)
        .toHaveBeenCalledTimes(
          expectedReads.length,
        );

      expect(harness.events)
        .toStrictEqual(
          expectedReads.map(
            (path) => `get:${path}`,
          ),
        );

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(harness.context.request)
        .toStrictEqual(originalRequest);

      harness.expectNoWrites();
    }

    it("prioritizes a missing destination category over version overflow", async () => {
      const harness =
        createMaximumVersionHarness();

      harness.documents.delete(
        harness.destinationCategoryPath,
      );

      await expectPrecedenceFailure(
        harness,
        "REFERENCE_NOT_FOUND",
        [
          ...sourceReads(harness),
          harness.destinationCategoryPath,
        ],
      );
    });

    it("prioritizes destination category integrity over version overflow", async () => {
      const harness =
        createMaximumVersionHarness();

      harness.documents.set(
        harness.destinationCategoryPath,
        {
          ...harness.destinationCategory.document,
          userId: "incorrect-user",
        },
      );

      await expectPrecedenceFailure(
        harness,
        "INTEGRITY_ERROR",
        [
          ...sourceReads(harness),
          harness.destinationCategoryPath,
        ],
      );
    });

    it("prioritizes destination category archival over version overflow", async () => {
      const harness =
        createMaximumVersionHarness();

      harness.documents.set(
        harness.destinationCategoryPath,
        {
          ...harness.destinationCategory.document,
          archivedAt: CREATED_AT,
        },
      );

      await expectPrecedenceFailure(
        harness,
        "REFERENCE_ARCHIVED",
        destinationReads(harness),
      );
    });

    it("prioritizes a missing destination category over timestamp regression", async () => {
      const harness =
        createEarlierTimestampHarness();

      harness.documents.delete(
        harness.destinationCategoryPath,
      );

      await expectPrecedenceFailure(
        harness,
        "REFERENCE_NOT_FOUND",
        [
          ...sourceReads(harness),
          harness.destinationCategoryPath,
        ],
      );
    });

    it("prioritizes destination category archival over timestamp regression", async () => {
      const harness =
        createEarlierTimestampHarness();

      harness.documents.set(
        harness.destinationCategoryPath,
        {
          ...harness.destinationCategory.document,
          archivedAt: CREATED_AT,
        },
      );

      await expectPrecedenceFailure(
        harness,
        "REFERENCE_ARCHIVED",
        destinationReads(harness),
      );
    });

    it("prioritizes destination category integrity over timestamp regression", async () => {
      const harness =
        createEarlierTimestampHarness();

      harness.documents.set(
        harness.destinationCategoryPath,
        {
          invalid: true,
        },
      );

      await expectPrecedenceFailure(
        harness,
        "INTEGRITY_ERROR",
        [
          ...sourceReads(harness),
          harness.destinationCategoryPath,
        ],
      );
    });

    it("prioritizes version overflow over timestamp regression", async () => {
      const harness =
        createMaximumVersionHarness(CREATED_AT);

      await expectPrecedenceFailure(
        harness,
        "LIMIT_EXCEEDED",
        destinationReads(harness),
      );
    });

    it("prioritizes timestamp regression over missing source reservation", async () => {
      const harness =
        createEarlierTimestampHarness();

      harness.documents.delete(
        harness.sourceReservationPath,
      );

      await expectPrecedenceFailure(
        harness,
        "INTEGRITY_ERROR",
        destinationReads(harness),
      );
    });

    it("prioritizes timestamp regression over malformed destination reservation", async () => {
      const harness =
        createEarlierTimestampHarness();

      harness.documents.set(
        harness.destinationReservationPath,
        {
          invalid: true,
        },
      );

      await expectPrecedenceFailure(
        harness,
        "INTEGRITY_ERROR",
        destinationReads(harness),
      );
    });

    it("prioritizes destination identifier validation over version overflow", async () => {
      const harness = createHarness({
        sameDomain,
        payload: {
          expectedVersion: Number.MAX_SAFE_INTEGER,
          categoryId: "invalid/category",
        },
      });

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          version: Number.MAX_SAFE_INTEGER,
        },
      );

      await expectPrecedenceFailure(
        harness,
        "VALIDATION_FAILED",
        sourceReads(harness),
      );
    });

    it("prioritizes destination archival over reservation corruption", async () => {
      const harness = createHarness({
        sameDomain,
      });

      harness.documents.set(
        harness.destinationCategoryPath,
        {
          ...harness.destinationCategory.document,
          archivedAt: CREATED_AT,
        },
      );

      harness.documents.set(
        harness.sourceReservationPath,
        {
          invalid: true,
        },
      );

      harness.documents.set(
        harness.destinationReservationPath,
        {
          invalid: true,
        },
      );

      await expectPrecedenceFailure(
        harness,
        "REFERENCE_ARCHIVED",
        destinationReads(harness),
      );
    });

    it("prioritizes a missing destination category over missing source reservation", async () => {
      const harness = createHarness({
        sameDomain,
      });

      harness.documents.delete(
        harness.destinationCategoryPath,
      );

      harness.documents.delete(
        harness.sourceReservationPath,
      );

      await expectPrecedenceFailure(
        harness,
        "REFERENCE_NOT_FOUND",
        [
          ...sourceReads(harness),
          harness.destinationCategoryPath,
        ],
      );
    });
  },
);

/* =========================================================
   Independent destination domain error precedence
========================================================= */

describe(
  "Subcategory movement independent destination domain error precedence",
  () => {
    type Harness = ReturnType<typeof createHarness>;

    function expectedReads(harness: Harness) {
      return [
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.destinationCategoryPath,
        harness.destinationDomainPath,
      ];
    }

    async function expectPrecedenceFailure(
      harness: Harness,
      code: string,
    ) {
      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(harness.context.request);

      const reads = expectedReads(harness);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code,
      });

      expect(harness.readPaths())
        .toStrictEqual(reads);

      expect(harness.get)
        .toHaveBeenCalledTimes(reads.length);

      expect(harness.events)
        .toStrictEqual(
          reads.map(
            (path) => `get:${path}`,
          ),
        );

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(harness.context.request)
        .toStrictEqual(originalRequest);

      harness.expectNoWrites();
    }

    it.each([
      "missing",
      "malformed",
      "incorrect-owner",
    ] as const)(
      "prioritizes %s destination domain integrity over destination category archival",
      async (corruption) => {
        const harness = createHarness({
          sameDomain: false,
        });

        harness.documents.set(
          harness.destinationCategoryPath,
          {
            ...harness.destinationCategory.document,
            archivedAt: CREATED_AT,
          },
        );

        if (corruption === "missing") {
          harness.documents.delete(
            harness.destinationDomainPath,
          );
        } else if (corruption === "malformed") {
          harness.documents.set(
            harness.destinationDomainPath,
            {
              invalid: true,
            },
          );
        } else {
          harness.documents.set(
            harness.destinationDomainPath,
            {
              ...harness.destinationDomain.document,
              userId: "incorrect-user",
            },
          );
        }

        await expectPrecedenceFailure(
          harness,
          "INTEGRITY_ERROR",
        );
      },
    );

    it.each([
      "missing",
      "malformed",
      "archived",
    ] as const)(
      "prioritizes a %s destination domain over version overflow",
      async (condition) => {
        const harness = createHarness({
          sameDomain: false,
          payload: {
            expectedVersion:
              Number.MAX_SAFE_INTEGER,
          },
        });

        harness.documents.set(
          harness.entityPath,
          {
            ...harness.stored.document,
            version: Number.MAX_SAFE_INTEGER,
          },
        );

        if (condition === "missing") {
          harness.documents.delete(
            harness.destinationDomainPath,
          );
        } else if (condition === "malformed") {
          harness.documents.set(
            harness.destinationDomainPath,
            {
              invalid: true,
            },
          );
        } else {
          harness.documents.set(
            harness.destinationDomainPath,
            {
              ...harness.destinationDomain.document,
              archivedAt: CREATED_AT,
            },
          );
        }

        await expectPrecedenceFailure(
          harness,
          condition === "archived"
            ? "REFERENCE_ARCHIVED"
            : "INTEGRITY_ERROR",
        );
      },
    );

    it("prioritizes destination domain archival over timestamp regression", async () => {
      const harness = createHarness({
        sameDomain: false,
        timestamp: CREATED_AT,
      });

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          updatedAt: UPDATED_AT,
        },
      );

      harness.documents.set(
        harness.destinationDomainPath,
        {
          ...harness.destinationDomain.document,
          archivedAt: CREATED_AT,
        },
      );

      await expectPrecedenceFailure(
        harness,
        "REFERENCE_ARCHIVED",
      );
    });

    it("prioritizes destination domain archival over reservation corruption", async () => {
      const harness = createHarness({
        sameDomain: false,
      });

      harness.documents.set(
        harness.destinationDomainPath,
        {
          ...harness.destinationDomain.document,
          archivedAt: CREATED_AT,
        },
      );

      harness.documents.set(
        harness.sourceReservationPath,
        {
          invalid: true,
        },
      );

      harness.documents.set(
        harness.destinationReservationPath,
        {
          invalid: true,
        },
      );

      await expectPrecedenceFailure(
        harness,
        "REFERENCE_ARCHIVED",
      );
    });
  },
);

/* =========================================================
   Reservation and holder error precedence
========================================================= */

describe.each([false, true])(
  "Subcategory movement reservation and holder error precedence (sameDomain=%s)",
  (sameDomain) => {
    type Harness = ReturnType<typeof createHarness>;

    function createOccupiedHarness(
      archived = false,
    ) {
      const harness = createHarness({
        sameDomain,
      });

      const holderId = "subcategory-holder";

      const holder =
        createGrowthSubcategoryCandidate(
          {
            userId: harness.userId,
            generatedEntityId: holderId,
            timestamp: CREATED_AT,
          },
          {
            categoryId:
              harness.destinationCategoryId,
            name: harness.stored.entity.name,
            order: 10,
          },
        );

      const holderPath =
        `${COLLECTIONS.USERS}/${harness.userId}/${COLLECTIONS.GROWTH_CATEGORIES}/${holderId}`;

      const holderDocument = {
        ...holder.document,
        ...(archived
          ? { archivedAt: CREATED_AT }
          : {}),
      };

      const holderReservation = {
        id: harness.destinationReservationId,
        userId: harness.userId,
        entityId: holderId,
        scope:
          harness.destinationIdentity.scope,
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
        structuredClone(holderReservation),
      );

      return {
        harness,
        holderPath,
        holderDocument,
        holderReservation,
      };
    }

    function sourceReservationReads(
      harness: Harness,
    ) {
      return [
        harness.entityPath,
        harness.sourceCategoryPath,
        harness.sourceDomainPath,
        harness.destinationCategoryPath,
        harness.destinationDomainPath,
        harness.sourceReservationPath,
      ];
    }

    function destinationReservationReads(
      harness: Harness,
    ) {
      return [
        ...sourceReservationReads(harness),
        harness.destinationReservationPath,
      ];
    }

    async function expectPrecedenceFailure(
      harness: Harness,
      code: string,
      expectedReads: string[],
    ) {
      const originalDocuments =
        structuredClone(harness.documents);

      const originalRequest =
        structuredClone(harness.context.request);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code,
      });

      expect(harness.readPaths())
        .toStrictEqual(expectedReads);

      expect(harness.get)
        .toHaveBeenCalledTimes(
          expectedReads.length,
        );

      expect(harness.events)
        .toStrictEqual(
          expectedReads.map(
            (path) => `get:${path}`,
          ),
        );

      expect(harness.documents)
        .toStrictEqual(originalDocuments);

      expect(harness.context.request)
        .toStrictEqual(originalRequest);

      harness.expectNoWrites();
    }

    describe.each([false, true])(
      "Destination holder lifecycle (archived=%s)",
      (archived) => {
        it.each([
          "missing",
          "malformed",
          "incorrect-owner",
          "incorrect-holder",
        ] as const)(
          "prioritizes %s source reservation over a legitimate destination name conflict",
          async (corruption) => {
            const {
              harness,
            } = createOccupiedHarness(archived);

            if (corruption === "missing") {
              harness.documents.delete(
                harness.sourceReservationPath,
              );
            } else if (
              corruption === "malformed"
            ) {
              harness.documents.set(
                harness.sourceReservationPath,
                {
                  invalid: true,
                },
              );
            } else {
              harness.documents.set(
                harness.sourceReservationPath,
                {
                  ...harness.sourceReservation,
                  ...(corruption === "incorrect-owner"
                    ? {
                        userId: "incorrect-user",
                      }
                    : {
                        entityId: "incorrect-holder",
                      }),
                },
              );
            }

            await expectPrecedenceFailure(
              harness,
              "INTEGRITY_ERROR",
              sourceReservationReads(harness),
            );
          },
        );

        it("prioritizes missing source reservation over missing destination holder", async () => {
          const {
            harness,
            holderPath,
          } = createOccupiedHarness(archived);

          harness.documents.delete(
            harness.sourceReservationPath,
          );

          harness.documents.delete(
            holderPath,
          );

          await expectPrecedenceFailure(
            harness,
            "INTEGRITY_ERROR",
            sourceReservationReads(harness),
          );
        });

        it("prioritizes source reservation corruption over destination holder corruption", async () => {
          const {
            harness,
            holderPath,
            holderDocument,
          } = createOccupiedHarness(archived);

          harness.documents.set(
            harness.sourceReservationPath,
            {
              invalid: true,
            },
          );

          harness.documents.set(
            holderPath,
            {
              ...holderDocument,
              userId: "incorrect-user",
            },
          );

          await expectPrecedenceFailure(
            harness,
            "INTEGRITY_ERROR",
            sourceReservationReads(harness),
          );
        });

        it("prioritizes destination reservation corruption over missing holder", async () => {
          const {
            harness,
            holderPath,
            holderReservation,
          } = createOccupiedHarness(archived);

          harness.documents.set(
            harness.destinationReservationPath,
            {
              ...holderReservation,
              userId: "incorrect-user",
            },
          );

          harness.documents.delete(
            holderPath,
          );

          await expectPrecedenceFailure(
            harness,
            "INTEGRITY_ERROR",
            destinationReservationReads(harness),
          );
        });

        it("prioritizes destination reservation corruption over malformed holder", async () => {
          const {
            harness,
            holderPath,
          } = createOccupiedHarness(archived);

          harness.documents.set(
            harness.destinationReservationPath,
            {
              invalid: true,
            },
          );

          harness.documents.set(
            holderPath,
            {
              invalid: true,
            },
          );

          await expectPrecedenceFailure(
            harness,
            "INTEGRITY_ERROR",
            destinationReservationReads(harness),
          );
        });

        it("prioritizes holder integrity over name availability", async () => {
          const {
            harness,
            holderPath,
            holderDocument,
          } = createOccupiedHarness(archived);

          harness.documents.set(
            holderPath,
            {
              ...holderDocument,
              userId: "incorrect-user",
            },
          );

          await expectPrecedenceFailure(
            harness,
            "INTEGRITY_ERROR",
            [
              ...destinationReservationReads(
                harness,
              ),
              holderPath,
            ],
          );
        });

        it("rejects a legitimate name conflict only after completing holder resolution", async () => {
          const {
            harness,
            holderPath,
          } = createOccupiedHarness(archived);

          await expectPrecedenceFailure(
            harness,
            "VALIDATION_FAILED",
            [
              ...destinationReservationReads(
                harness,
              ),
              holderPath,
              harness.destinationCategoryPath,
              harness.destinationDomainPath,
            ],
          );
        });
      },
    );

    it("prioritizes missing source reservation over malformed destination reservation", async () => {
      const harness = createHarness({
        sameDomain,
      });

      harness.documents.delete(
        harness.sourceReservationPath,
      );

      harness.documents.set(
        harness.destinationReservationPath,
        {
          invalid: true,
        },
      );

      await expectPrecedenceFailure(
        harness,
        "INTEGRITY_ERROR",
        sourceReservationReads(harness),
      );
    });

    it("prioritizes source reservation corruption over destination reservation corruption", async () => {
      const harness = createHarness({
        sameDomain,
      });

      harness.documents.set(
        harness.sourceReservationPath,
        {
          invalid: true,
        },
      );

      harness.documents.set(
        harness.destinationReservationPath,
        {
          invalid: true,
        },
      );

      await expectPrecedenceFailure(
        harness,
        "INTEGRITY_ERROR",
        sourceReservationReads(harness),
      );
    });
  },
);
