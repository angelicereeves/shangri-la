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

import { COLLECTIONS } from "@/config/database";

import {
  loadGrowthDomain,
  loadGrowthCategory,
  loadGrowthSubcategory,
  loadGrowthTag,
} from "./organizationDocuments";

import type {
  GrowthDocumentLoadingPolicy,
} from "./documentLoadingContracts";

import {
  createGrowthEntityMetadata,
} from "@/features/growth/persistence/entityMetadata";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

vi.mock("server-only", () => ({}));

/* =========================================================
   Fixtures
========================================================= */

const USER_ID = "user-001";
const ENTITY_ID = "entity-001";
const TIMESTAMP = "2026-01-01T10:00:00.000Z";
const ARCHIVED_AT = "2026-01-02T10:00:00.000Z";

const metadata = createGrowthEntityMetadata({
  documentId: ENTITY_ID,
  userId: USER_ID,
  timestamp: TIMESTAMP,
});

function createDomain() {
  return {
    ...metadata,
    kind: "domain" as const,
    name: "Development",
    normalizedName: "development",
    order: 0,
  };
}

function createCategory() {
  return {
    ...metadata,
    kind: "category" as const,
    domainId: "domain-001",
    name: "Programming",
    normalizedName: "programming",
    order: 0,
  };
}

function createSubcategory() {
  return {
    ...metadata,
    kind: "subcategory" as const,
    categoryId: "category-001",
    name: "TypeScript",
    normalizedName: "typescript",
    order: 0,
  };
}

function createTag() {
  return {
    ...metadata,
    name: "Frontend",
    normalizedName: "frontend",
  };
}

function archive<Entity extends object>(
  entity: Entity,
) {
  return {
    ...entity,
    archivedAt: ARCHIVED_AT,
    updatedAt: ARCHIVED_AT,
  };
}

const loaders = [
  {
    name: "domain",
    collection: COLLECTIONS.GROWTH_DOMAINS,
    load: loadGrowthDomain,
    create: createDomain,
  },
  {
    name: "category",
    collection: COLLECTIONS.GROWTH_CATEGORIES,
    load: loadGrowthCategory,
    create: createCategory,
  },
  {
    name: "subcategory",
    collection: COLLECTIONS.GROWTH_CATEGORIES,
    load: loadGrowthSubcategory,
    create: createSubcategory,
  },
  {
    name: "tag",
    collection: COLLECTIONS.GROWTH_TAGS,
    load: loadGrowthTag,
    create: createTag,
  },
] as const;

/* =========================================================
   Loading policies
========================================================= */

function targetPolicy(
  expectedVersion = 1,
  archive: "any" | "active" | "archived" = "any",
): GrowthDocumentLoadingPolicy {
  return {
    purpose: "target",
    expectedVersion,
    archive,
  };
}

function referencePolicy(
  archive: "any" | "active" | "archived" = "active",
): GrowthDocumentLoadingPolicy {
  return {
    purpose: "reference",
    archive,
  };
}

/* =========================================================
   Transaction harness
========================================================= */

function createHarness(
  stored: unknown,
  exists = true,
) {
  const reference = {
    id: ENTITY_ID,
  };

  const snapshot = {
    id: reference.id,
    ref: reference,
    exists,
    data: vi.fn(() => stored),
  };

  const transaction = {
    get: vi.fn().mockResolvedValue(snapshot),
    create: vi.fn(),
    set: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };

  const database = {
    doc: vi.fn(() => reference),
    runTransaction: vi.fn(),
  };

  const context = {
    userId: USER_ID,
    database: database as unknown as Firestore,
    transaction:
      transaction as unknown as Transaction,
  };

  return {
    context,
    reference,
    snapshot,
    transaction,
    database,
  };
}

function expectNoWrites(
  harness: ReturnType<typeof createHarness>,
) {
  expect(harness.transaction.create).not.toHaveBeenCalled();
  expect(harness.transaction.set).not.toHaveBeenCalled();
  expect(harness.transaction.update).not.toHaveBeenCalled();
  expect(harness.transaction.delete).not.toHaveBeenCalled();
  expect(harness.database.runTransaction).not.toHaveBeenCalled();
}

/* =========================================================
   Successful authoritative loading
========================================================= */

describe.each(loaders)(
  "Authoritative $name loading",
  ({ collection, load, create }) => {
    it("returns the complete validated entity", async () => {
      const stored = create();
      const harness = createHarness(stored);

      const result = await load(
        harness.context,
        {
          entityId: ENTITY_ID,
          policy: targetPolicy(),
        },
      );

      expect(result.entity).toEqual(stored);
    });

    it("returns the original document reference", async () => {
      const harness = createHarness(create());

      const result = await load(
        harness.context,
        {
          entityId: ENTITY_ID,
          policy: targetPolicy(),
        },
      );

      expect(result.reference).toBe(
        harness.reference,
      );
    });

    it("constructs an owner-scoped document path", async () => {
      const harness = createHarness(create());

      await load(harness.context, {
        entityId: ENTITY_ID,
        policy: targetPolicy(),
      });

      expect(harness.database.doc)
        .toHaveBeenCalledExactlyOnceWith(
          [
            COLLECTIONS.USERS,
            USER_ID,
            collection,
            ENTITY_ID,
          ].join("/"),
        );
    });

    it("reads through the supplied transaction exactly once", async () => {
      const harness = createHarness(create());

      await load(harness.context, {
        entityId: ENTITY_ID,
        policy: targetPolicy(),
      });

      expect(harness.transaction.get)
        .toHaveBeenCalledExactlyOnceWith(
          harness.reference,
        );

      expect(harness.snapshot.data)
        .toHaveBeenCalledTimes(1);
    });

    it("does not perform writes or start transactions", async () => {
      const harness = createHarness(create());

      await load(harness.context, {
        entityId: ENTITY_ID,
        policy: targetPolicy(),
      });

      expectNoWrites(harness);
    });

    it("does not mutate authoritative stored data", async () => {
      const stored = create();
      const original = structuredClone(stored);
      const harness = createHarness(stored);

      const result = await load(
        harness.context,
        {
          entityId: ENTITY_ID,
          policy: targetPolicy(),
        },
      );

      expect(stored).toEqual(original);
      expect(result.entity).not.toBe(stored);
    });
  },
);

/* =========================================================
   Missing and corrupted documents
========================================================= */

describe.each(loaders)(
  "$name document integrity",
  ({ load, create }) => {
    it("classifies missing mutation targets", async () => {
      const harness = createHarness(
        undefined,
        false,
      );

      await expect(
        load(harness.context, {
          entityId: ENTITY_ID,
          policy: targetPolicy(),
        }),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      expect(harness.snapshot.data)
        .not.toHaveBeenCalled();

      expectNoWrites(harness);
    });

    it("classifies missing references", async () => {
      const harness = createHarness(
        undefined,
        false,
      );

      await expect(
        load(harness.context, {
          entityId: ENTITY_ID,
          policy: referencePolicy(),
        }),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expectNoWrites(harness);
    });

    it.each([
      null,
      undefined,
      {},
      "invalid",
      123,
    ])("rejects malformed stored documents: %j", async (stored) => {
      const harness = createHarness(stored);

      await expect(
        load(harness.context, {
          entityId: ENTITY_ID,
          policy: targetPolicy(),
        }),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectNoWrites(harness);
    });

    it.each([
      { id: "different-entity" },
      { userId: "different-user" },
      { version: 0 },
      { schemaVersion: -1 },
      { createdAt: "invalid" },
      { updatedAt: "invalid" },
      { archivedAt: "invalid" },
      { normalizedName: "incorrect" },
      { name: " Noncanonical name " },
      { description: undefined },
      { unexpected: true },
    ])("rejects corrupted fields: %j", async (changes) => {
      const harness = createHarness({
        ...create(),
        ...changes,
      });

      await expect(
        load(harness.context, {
          entityId: ENTITY_ID,
          policy: targetPolicy(),
        }),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectNoWrites(harness);
    });

    it("preserves infrastructure read failures", async () => {
      const harness = createHarness(create());

      const failure = new Error(
        "Firestore unavailable",
      );

      harness.transaction.get
        .mockRejectedValueOnce(failure);

      await expect(
        load(harness.context, {
          entityId: ENTITY_ID,
          policy: targetPolicy(),
        }),
      ).rejects.toBe(failure);

      expectNoWrites(harness);
    });

    it("preserves snapshot data access failures", async () => {
      const harness = createHarness(create());

      const failure = new Error(
        "Snapshot access failed",
      );

      harness.snapshot.data.mockImplementationOnce(
        () => {
          throw failure;
        },
      );

      await expect(
        load(harness.context, {
          entityId: ENTITY_ID,
          policy: targetPolicy(),
        }),
      ).rejects.toBe(failure);

      expectNoWrites(harness);
    });
  },
);

/* =========================================================
   Archive and concurrency policies
========================================================= */

describe.each(loaders)(
  "$name archive and concurrency enforcement",
  ({ load, create }) => {
    it.each([
      targetPolicy(1, "any"),
      targetPolicy(1, "active"),
      referencePolicy("any"),
      referencePolicy("active"),
    ])("accepts active entities under compatible policies: %j", async (policy) => {
      const stored = create();
      const harness = createHarness(stored);

      const result = await load(
        harness.context,
        {
          entityId: ENTITY_ID,
          policy,
        },
      );

      expect(result.entity).toEqual(stored);
    });

    it.each([
      targetPolicy(1, "any"),
      targetPolicy(1, "archived"),
      referencePolicy("any"),
      referencePolicy("archived"),
    ])("accepts archived entities under compatible policies: %j", async (policy) => {
      const stored = archive(create());
      const harness = createHarness(stored);

      const result = await load(
        harness.context,
        {
          entityId: ENTITY_ID,
          policy,
        },
      );

      expect(result.entity).toEqual(stored);
    });

    it("rejects archived active-only mutation targets", async () => {
      const harness = createHarness(
        archive(create()),
      );

      await expect(
        load(harness.context, {
          entityId: ENTITY_ID,
          policy: targetPolicy(1, "active"),
        }),
      ).rejects.toMatchObject({
        code: "INVALID_TRANSITION",
      });

      expectNoWrites(harness);
    });

    it("rejects archived active-only references", async () => {
      const harness = createHarness(
        archive(create()),
      );

      await expect(
        load(harness.context, {
          entityId: ENTITY_ID,
          policy: referencePolicy("active"),
        }),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });
    });

    it.each([
      targetPolicy(1, "archived"),
      referencePolicy("archived"),
    ])("rejects active entities when archive is required: %j", async (policy) => {
      const harness = createHarness(create());

      await expect(
        load(harness.context, {
          entityId: ENTITY_ID,
          policy,
        }),
      ).rejects.toMatchObject({
        code: "INVALID_TRANSITION",
      });
    });

    it("rejects stale expected versions", async () => {
      const harness = createHarness({
        ...create(),
        version: 3,
      });

      await expect(
        load(harness.context, {
          entityId: ENTITY_ID,
          policy: targetPolicy(2),
        }),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expectNoWrites(harness);
    });

    it("rejects future expected versions", async () => {
      const harness = createHarness(create());

      await expect(
        load(harness.context, {
          entityId: ENTITY_ID,
          policy: targetPolicy(2),
        }),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });
    });

    it("accepts the current authoritative version", async () => {
      const harness = createHarness({
        ...create(),
        version: 5,
      });

      const result = await load(
        harness.context,
        {
          entityId: ENTITY_ID,
          policy: targetPolicy(5),
        },
      );

      expect(result.entity.version).toBe(5);
    });

    it("does not impose expected versions on references", async () => {
      const harness = createHarness({
        ...create(),
        version: 10,
      });

      const result = await load(
        harness.context,
        {
          entityId: ENTITY_ID,
          policy: referencePolicy(),
        },
      );

      expect(result.entity.version).toBe(10);
    });

    it("prioritizes version conflicts over archive conflicts", async () => {
      const harness = createHarness(
        archive(create()),
      );

      await expect(
        load(harness.context, {
          entityId: ENTITY_ID,
          policy: targetPolicy(2, "active"),
        }),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });
    });
  },
);

/* =========================================================
   Entity type distinctions
========================================================= */

describe("Organization entity type integrity", () => {
  for (const target of loaders) {
    for (const source of loaders) {
      if (target.name === source.name) {
        continue;
      }

      it(`rejects ${source.name} documents loaded as ${target.name}`, async () => {
        const harness = createHarness(
          source.create(),
        );

        await expect(
          target.load(harness.context, {
            entityId: ENTITY_ID,
            policy: targetPolicy(),
          }),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expectNoWrites(harness);
      });
    }
  }
});

/* =========================================================
   Invalid loading requests
========================================================= */

describe("Invalid authoritative loading requests", () => {
  it.each([
    "",
    " ",
    ".",
    "..",
    "invalid/path",
    "__reserved__",
  ])("rejects invalid entity identifiers: %j", async (entityId) => {
    const harness = createHarness(
      createDomain(),
    );

    await expect(
      loadGrowthDomain(harness.context, {
        entityId,
        policy: targetPolicy(),
      }),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.database.doc)
      .not.toHaveBeenCalled();

    expect(harness.transaction.get)
      .not.toHaveBeenCalled();
  });

  it.each([
    "",
    " ",
    "invalid/path",
  ])("rejects invalid owner identifiers: %j", async (userId) => {
    const harness = createHarness(
      createDomain(),
    );

    await expect(
      loadGrowthDomain(
        {
          ...harness.context,
          userId,
        },
        {
          entityId: ENTITY_ID,
          policy: targetPolicy(),
        },
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.database.doc)
      .not.toHaveBeenCalled();
  });

  it.each([
    null,
    undefined,
    [],
    {},
    { purpose: "unknown", archive: "any" },
    { purpose: "target", archive: "unknown" },
    { purpose: "target", archive: "any" },
    targetPolicy(0),
    targetPolicy(-1),
    targetPolicy(1.5),
    targetPolicy(Infinity),
    {
      purpose: "reference",
      archive: "any",
      expectedVersion: 1,
    },
  ])("rejects invalid runtime policies: %j", async (policy) => {
    const harness = createHarness(
      createDomain(),
    );

    await expect(
      loadGrowthDomain(harness.context, {
        entityId: ENTITY_ID,
        policy:
          policy as GrowthDocumentLoadingPolicy,
      }),
    ).rejects.toBeInstanceOf(
      GrowthDomainError,
    );

    expect(harness.database.doc)
      .not.toHaveBeenCalled();

    expect(harness.transaction.get)
      .not.toHaveBeenCalled();

    expectNoWrites(harness);
  });
});

/* =========================================================
   Authoritative snapshot identity
========================================================= */

describe.each(loaders)(
  "$name snapshot identity integrity",
  ({ load, create }) => {
    it.each([
      "different-entity",
      "",
      " ",
      "invalid/path",
      "__reserved__",
    ])(
      "rejects an inconsistent snapshot identifier: %j",
      async (snapshotId) => {
        const harness = createHarness(create());

        harness.snapshot.id = snapshotId;

        await expect(
          load(harness.context, {
            entityId: ENTITY_ID,
            policy: targetPolicy(),
          }),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
          message:
            "Growth document snapshot identifier does not match its reference.",
        });

        expect(harness.transaction.get)
          .toHaveBeenCalledTimes(1);

        expect(harness.snapshot.data)
          .not.toHaveBeenCalled();

        expectNoWrites(harness);
      },
    );

    it("rejects a snapshot without an identifier", async () => {
      const harness = createHarness(create());

      harness.transaction.get.mockResolvedValueOnce({
        exists: true,
        ref: harness.reference,
        data: harness.snapshot.data,
      });

      await expect(
        load(harness.context, {
          entityId: ENTITY_ID,
          policy: targetPolicy(),
        }),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
        message:
          "Growth document snapshot identifier does not match its reference.",
      });

      expect(harness.snapshot.data)
        .not.toHaveBeenCalled();

      expectNoWrites(harness);
    });

    it("rejects inconsistent snapshot identifiers for references", async () => {
      const harness = createHarness(create());

      harness.snapshot.id = "different-entity";

      await expect(
        load(harness.context, {
          entityId: ENTITY_ID,
          policy: referencePolicy(),
        }),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
        message:
          "Growth document snapshot identifier does not match its reference.",
      });

      expect(harness.snapshot.data)
        .not.toHaveBeenCalled();

      expectNoWrites(harness);
    });

    it("independently rejects corrupted persisted identifiers", async () => {
      const harness = createHarness({
        ...create(),
        id: "different-entity",
      });

      expect(harness.snapshot.id).toBe(ENTITY_ID);

      await expect(
        load(harness.context, {
          entityId: ENTITY_ID,
          policy: targetPolicy(),
        }),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.snapshot.data)
        .toHaveBeenCalledTimes(1);

      expectNoWrites(harness);
    });

    it("prioritizes snapshot integrity over version conflicts", async () => {
      const harness = createHarness({
        ...create(),
        version: 5,
      });

      harness.snapshot.id = "different-entity";

      await expect(
        load(harness.context, {
          entityId: ENTITY_ID,
          policy: targetPolicy(1),
        }),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
        message:
          "Growth document snapshot identifier does not match its reference.",
      });

      expect(harness.snapshot.data)
        .not.toHaveBeenCalled();

      expectNoWrites(harness);
    });

    it("prioritizes snapshot integrity over archive conflicts", async () => {
      const harness = createHarness(
        archive(create()),
      );

      harness.snapshot.id = "different-entity";

      await expect(
        load(harness.context, {
          entityId: ENTITY_ID,
          policy: targetPolicy(1, "active"),
        }),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
        message:
          "Growth document snapshot identifier does not match its reference.",
      });

      expect(harness.snapshot.data)
        .not.toHaveBeenCalled();

      expectNoWrites(harness);
    });

    it("accepts a matching snapshot and persisted identifier", async () => {
      const stored = create();
      const harness = createHarness(stored);

      expect(harness.snapshot.id)
        .toBe(harness.reference.id);

      const result = await load(
        harness.context,
        {
          entityId: ENTITY_ID,
          policy: targetPolicy(),
        },
      );

      expect(result.entity).toStrictEqual(stored);

      expect(result.reference)
        .toBe(harness.reference);

      expect(harness.snapshot.data)
        .toHaveBeenCalledTimes(1);

      expectNoWrites(harness);
    });
  },
);
