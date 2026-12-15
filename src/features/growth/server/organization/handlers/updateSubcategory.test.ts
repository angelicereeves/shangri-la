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

describe("Subcategory update execution", () => {
  it("returns the canonical successful result", async () => {
    const harness = createHarness();

    await expect(harness.execute()).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });
  });

  it("reads the complete authoritative hierarchy and reservation", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.readPaths()).toStrictEqual([
      harness.entityPath,
      harness.parentPath,
      harness.domainPath,
      harness.reservationPath,
    ]);
  });

  it("stages exactly one canonical document replacement", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.set).toHaveBeenCalledTimes(1);

    expect(harness.set).toHaveBeenCalledWith(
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

  it("does not rewrite an unchanged name reservation", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.create).not.toHaveBeenCalled();
    expect(harness.remove).not.toHaveBeenCalled();
    expect(harness.update).not.toHaveBeenCalled();
  });

  it("does not modify either ancestor", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.set).toHaveBeenCalledTimes(1);

    expect(harness.set.mock.calls[0]?.[0].path)
      .toBe(harness.entityPath);
  });

  it.each([
    "id",
    "userId",
    "kind",
    "categoryId",
    "order",
    "createdAt",
    "name",
    "normalizedName",
    "color",
    "icon",
  ] as const)(
    "preserves the stored %s field",
    async (field) => {
      const harness = createHarness();

      await harness.execute();

      const document =
        harness.set.mock.calls[0]?.[1] as
          Record<string, unknown>;

      expect(document[field]).toStrictEqual(
        harness.stored.document[field],
      );
    },
  );

  it("does not mutate the supplied request", async () => {
    const harness = createHarness();

    const original =
      structuredClone(harness.context.request);

    await harness.execute();

    expect(harness.context.request)
      .toStrictEqual(original);
  });

  it("does not mutate the loaded fixture documents", async () => {
    const harness = createHarness();

    const original =
      structuredClone(harness.documents);

    await harness.execute();

    expect(harness.documents).toStrictEqual(original);
  });

  it("scopes every authoritative read to the supplied user", async () => {
    const harness = createHarness({
      userId: "user-002",
    });

    await harness.execute();

    for (const path of harness.readPaths()) {
      expect(path.startsWith(
        `${COLLECTIONS.USERS}/user-002/`,
      )).toBe(true);
    }

    expect(harness.set.mock.calls[0]?.[0].path)
      .toBe(harness.entityPath);
  });

  it("produces deterministic results across independent contexts", async () => {
    const first = createHarness();
    const second = createHarness();

    expect(await first.execute())
      .toStrictEqual(await second.execute());

    expect(first.set).toHaveBeenCalledTimes(1);
    expect(second.set).toHaveBeenCalledTimes(1);

    expect(
      first.set.mock.calls.map(([ref, document]) => ({
        path: ref.path,
        document,
      })),
    ).toStrictEqual(
      second.set.mock.calls.map(([ref, document]) => ({
        path: ref.path,
        document,
      })),
    );

    expect(first.readPaths())
      .toStrictEqual(second.readPaths());
  });
});

/* =========================================================
   Editable field behavior
========================================================= */

describe("Subcategory editable fields", () => {
  it.each([
    {
      changes: {
        description: "A new description",
      },
      expected: {
        description: "A new description",
      },
    },
    {
      changes: {
        color: "#ABCDEF",
      },
      expected: {
        color: "#ABCDEF",
      },
    },
    {
      changes: {
        icon: "book-open",
      },
      expected: {
        icon: "book-open",
      },
    },
    {
      changes: {
        name: "FRONTEND DEVELOPMENT",
      },
      expected: {
        name: "FRONTEND DEVELOPMENT",
      },
    },
    {
      changes: {
        description: "New description",
        color: "#654321",
        icon: "book-open",
      },
      expected: {
        description: "New description",
        color: "#654321",
        icon: "book-open",
      },
    },
  ])(
    "persists permitted changes: $changes",
    async ({ changes, expected }) => {
      const harness = createHarness({
        payload: { changes },
      });

      await expect(harness.execute())
        .resolves.toStrictEqual({
          entityId: ENTITY_ID,
          version: 2,
          changed: true,
        });

      expect(harness.set).toHaveBeenCalledWith(
        expect.objectContaining({
          path: harness.entityPath,
        }),
        {
          ...harness.stored.document,
          ...expected,
          version: 2,
          updatedAt: UPDATED_AT,
        },
      );

      expect(harness.create).not.toHaveBeenCalled();
      expect(harness.remove).not.toHaveBeenCalled();
    },
  );
});

/* =========================================================
   Unchanged updates
========================================================= */

describe("Subcategory no-op updates", () => {
  it.each([
    { name: "Frontend development" },
    { description: "Original description" },
    { color: "#123456" },
    { icon: "code" },
    {
      name: "Frontend development",
      description: "Original description",
      color: "#123456",
      icon: "code",
    },
  ])(
    "preserves the stored version for unchanged fields: %j",
    async (changes) => {
      const harness = createHarness({
        payload: { changes },
      });

      await expect(harness.execute())
        .resolves.toStrictEqual({
          entityId: ENTITY_ID,
          version: 1,
          changed: false,
        });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
        harness.parentPath,
        harness.domainPath,
        harness.reservationPath,
      ]);

      harness.expectNoWrites();
    },
  );

  it("does not mutate stored metadata during a no-op", async () => {
    const harness = createHarness({
      payload: {
        changes: {
          description: "Original description",
        },
      },
    });

    const original =
      structuredClone(harness.documents);

    await harness.execute();

    expect(harness.documents).toStrictEqual(original);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Nullable editable fields
========================================================= */

describe("Subcategory nullable field updates", () => {
  it.each([
    "description",
    "color",
    "icon",
  ] as const)(
    "removes the optional %s field when explicitly cleared",
    async (field) => {
      const harness = createHarness({
        payload: {
          changes: {
            [field]: null,
          },
        },
      });

      await expect(harness.execute())
        .resolves.toStrictEqual({
          entityId: ENTITY_ID,
          version: 2,
          changed: true,
        });

      const expected: Record<string, unknown> = {
        ...harness.stored.document,
        version: 2,
        updatedAt: UPDATED_AT,
      };

      delete expected[field];

      expect(harness.set).toHaveBeenCalledTimes(1);

      expect(harness.set).toHaveBeenCalledWith(
        expect.objectContaining({
          path: harness.entityPath,
        }),
        expected,
      );

      const document =
        harness.set.mock.calls[0]?.[1] as
          Record<string, unknown>;

      expect(document).not.toHaveProperty(field);

      expect(harness.create).not.toHaveBeenCalled();
      expect(harness.remove).not.toHaveBeenCalled();
    },
  );

  it("removes all optional editable fields together", async () => {
    const harness = createHarness({
      payload: {
        changes: {
          description: null,
          color: null,
          icon: null,
        },
      },
    });

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

    const expected: Record<string, unknown> = {
      ...harness.stored.document,
      version: 2,
      updatedAt: UPDATED_AT,
    };

    delete expected.description;
    delete expected.color;
    delete expected.icon;

    expect(harness.set).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.entityPath,
      }),
      expected,
    );
  });

  it.each([
    "description",
    "color",
    "icon",
  ] as const)(
    "treats clearing an already absent %s field as unchanged",
    async (field) => {
      const harness = createHarness({
        payload: {
          changes: {
            [field]: null,
          },
        },
      });

      const document =
        harness.documents.get(harness.entityPath)!;

      delete document[field];

      await expect(harness.execute())
        .resolves.toStrictEqual({
          entityId: ENTITY_ID,
          version: 1,
          changed: false,
        });

      harness.expectNoWrites();
    },
  );

  it("treats clearing all absent optional fields as unchanged", async () => {
    const harness = createHarness({
      payload: {
        changes: {
          description: null,
          color: null,
          icon: null,
        },
      },
    });

    const document =
      harness.documents.get(harness.entityPath)!;

    delete document.description;
    delete document.color;
    delete document.icon;

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 1,
        changed: false,
      });

    harness.expectNoWrites();
  });

  it("combines field removal with ordinary field updates", async () => {
    const harness = createHarness({
      payload: {
        changes: {
          description: null,
          color: "#654321",
          icon: "book-open",
        },
      },
    });

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

    const expected: Record<string, unknown> = {
      ...harness.stored.document,
      color: "#654321",
      icon: "book-open",
      version: 2,
      updatedAt: UPDATED_AT,
    };

    delete expected.description;

    expect(harness.set).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.entityPath,
      }),
      expected,
    );
  });

  it("preserves omitted optional fields", async () => {
    const harness = createHarness({
      payload: {
        changes: {
          description: "New description",
        },
      },
    });

    await harness.execute();

    const document =
      harness.set.mock.calls[0]?.[1] as
        Record<string, unknown>;

    expect(document.color).toBe("#123456");
    expect(document.icon).toBe("code");
  });

  it("does not introduce absent optional fields", async () => {
    const harness = createHarness();

    const stored =
      harness.documents.get(harness.entityPath)!;

    delete stored.color;
    delete stored.icon;

    await harness.execute();

    const document =
      harness.set.mock.calls[0]?.[1] as
        Record<string, unknown>;

    expect(document).not.toHaveProperty("color");
    expect(document).not.toHaveProperty("icon");
  });

  it("increments the version only once for multiple changes", async () => {
    const harness = createHarness({
      payload: {
        changes: {
          name: "FRONTEND DEVELOPMENT",
          description: null,
          color: "#654321",
          icon: null,
        },
      },
    });

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

    expect(harness.set).toHaveBeenCalledTimes(1);
    expect(harness.create).not.toHaveBeenCalled();
    expect(harness.remove).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Protected subcategory fields
========================================================= */

describe("Subcategory protected fields", () => {
  it.each([
    ["id", "subcategory-002"],
    ["userId", "user-002"],
    ["kind", "category"],
    ["categoryId", "category-002"],
    ["domainId", "domain-002"],
    ["order", 99],
    ["version", 99],
    ["createdAt", UPDATED_AT],
    ["updatedAt", CREATED_AT],
    ["archivedAt", UPDATED_AT],
    ["normalizedName", "unauthorized name"],
  ])(
    "rejects attempts to modify protected field %s",
    async (field, value) => {
      const harness = createHarness({
        payload: {
          changes: {
            description: "Updated description",
            [field]: value,
          } as Payload["changes"],
        },
      });

      const original =
        structuredClone(harness.documents);

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

      harness.expectNoWrites();

      expect(harness.documents)
        .toStrictEqual(original);
    },
  );

  it("rejects a protected field even when its value is unchanged", async () => {
    const harness = createHarness({
      payload: {
        changes: {
          description: "Updated description",
          categoryId: CATEGORY_ID,
        } as Payload["changes"],
      },
    });

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

    harness.expectNoWrites();
  });

  it("rejects simultaneous parent and order modifications", async () => {
    const harness = createHarness({
      payload: {
        changes: {
          description: "Updated description",
          categoryId: "category-002",
          order: 10,
        } as Payload["changes"],
      },
    });

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

    harness.expectNoWrites();
  });

  it("rejects an empty changes object", async () => {
    const harness = createHarness({
      payload: {
        changes: {},
      },
    });

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

    harness.expectNoWrites();
  });

  it("rejects changes containing only undefined fields", async () => {
    const harness = createHarness({
      payload: {
        changes: {
          description: undefined,
        },
      },
    });

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

    harness.expectNoWrites();
  });

  it("rejects clearing the required name field", async () => {
    const harness = createHarness({
      payload: {
        changes: {
          name: null,
        } as unknown as Payload["changes"],
      },
    });

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

    harness.expectNoWrites();
  });
});

/* =========================================================
   Authoritative target validation
========================================================= */

describe("Subcategory target integrity", () => {
  it("rejects a missing target subcategory", async () => {
    const harness = createHarness();

    harness.documents.delete(harness.entityPath);

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "NOT_FOUND",
      });

    expect(harness.readPaths()).toStrictEqual([
      harness.entityPath,
    ]);

    harness.expectNoWrites();
  });

  it.each([
    ["id", "subcategory-002"],
    ["userId", "user-002"],
    ["kind", "category"],
    ["version", 0],
    ["order", -1],
    ["categoryId", ""],
    ["categoryId", ENTITY_ID],
    ["normalizedName", "incorrect normalized name"],
  ])(
    "rejects a corrupted target %s field",
    async (field, value) => {
      const harness = createHarness();

      const document =
        harness.documents.get(harness.entityPath)!;

      document[field] = value;

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

      harness.expectNoWrites();
    },
  );

  it("rejects a mismatched target snapshot identifier", async () => {
    const harness = createHarness();

    const originalGet =
      harness.get.getMockImplementation()!;

    harness.get.mockImplementation(async (ref) => {
      const snapshot = await originalGet(ref);

      if (ref.path === harness.entityPath) {
        return {
          ...snapshot,
          id: "subcategory-incorrect",
        };
      }

      return snapshot;
    });

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });

  it("rejects a category document stored at the target path", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.parent.document,
        id: ENTITY_ID,
      },
    );

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });
});

/* =========================================================
   Optimistic concurrency
========================================================= */

describe("Subcategory update version enforcement", () => {
  it.each([2, 3, 10, 100])(
    "rejects an incorrect expected version of %s",
    async (expectedVersion) => {
      const harness = createHarness({
        payload: {
          expectedVersion,
        },
      });

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "VERSION_CONFLICT",
        });

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
      ]);

      harness.expectNoWrites();
    },
  );

  it("rejects an update against a newer stored version", async () => {
    const harness = createHarness();

    harness.documents.get(
      harness.entityPath,
    )!.version = 2;

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

    harness.expectNoWrites();
  });

  it("rejects stale versions even for unchanged updates", async () => {
    const harness = createHarness({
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

  it("increments an arbitrary valid current version", async () => {
    const harness = createHarness({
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

    expect(harness.set).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.entityPath,
      }),
      expect.objectContaining({
        version: 8,
        updatedAt: UPDATED_AT,
      }),
    );
  });

  it("preserves an arbitrary current version for a no-op", async () => {
    const harness = createHarness({
      payload: {
        expectedVersion: 7,
        changes: {
          description: "Original description",
        },
      },
    });

    harness.documents.get(
      harness.entityPath,
    )!.version = 7;

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 7,
        changed: false,
      });

    harness.expectNoWrites();
  });
});

/* =========================================================
   Persisted parent category integrity
========================================================= */

describe("Subcategory parent category integrity", () => {
  it("rejects a missing persisted parent category", async () => {
    const harness = createHarness();

    harness.documents.delete(harness.parentPath);

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    expect(harness.readPaths()).toStrictEqual([
      harness.entityPath,
      harness.parentPath,
    ]);

    harness.expectNoWrites();
  });

  it.each([
    ["id", "category-incorrect"],
    ["userId", "user-002"],
    ["kind", "subcategory"],
    ["version", 0],
    ["order", -1],
    ["domainId", ""],
    ["domainId", CATEGORY_ID],
    ["normalizedName", "incorrect normalized name"],
  ])(
    "rejects a corrupted parent category %s field",
    async (field, value) => {
      const harness = createHarness();

      harness.documents.get(
        harness.parentPath,
      )![field] = value;

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

      harness.expectNoWrites();
    },
  );

  it("rejects a subcategory masquerading as its parent category", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.parentPath,
      {
        ...harness.stored.document,
        id: CATEGORY_ID,
        categoryId: "category-other",
      },
    );

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });

  it("rejects a mismatched parent category snapshot identifier", async () => {
    const harness = createHarness();

    const originalGet =
      harness.get.getMockImplementation()!;

    harness.get.mockImplementation(async (ref) => {
      const snapshot = await originalGet(ref);

      if (ref.path === harness.parentPath) {
        return {
          ...snapshot,
          id: "category-incorrect",
        };
      }

      return snapshot;
    });

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });

  it("does not substitute an unrelated category for a missing parent", async () => {
    const harness = createHarness();

    harness.documents.delete(harness.parentPath);

    const unrelated = createGrowthCategoryCandidate(
      {
        userId: USER_ID,
        generatedEntityId: "category-other",
        timestamp: CREATED_AT,
      },
      {
        domainId: DOMAIN_ID,
        name: "Unrelated category",
        order: 5,
      },
    );

    const unrelatedPath =
      `${COLLECTIONS.USERS}/${USER_ID}/${COLLECTIONS.GROWTH_CATEGORIES}/category-other`;

    harness.documents.set(
      unrelatedPath,
      structuredClone(unrelated.document),
    );

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    expect(harness.readPaths())
      .not.toContain(unrelatedPath);

    harness.expectNoWrites();
  });

  it("accepts an independently versioned parent category", async () => {
    const harness = createHarness();

    harness.documents.get(
      harness.parentPath,
    )!.version = 15;

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

    expect(harness.set).toHaveBeenCalledTimes(1);

    expect(harness.set.mock.calls[0]?.[0].path)
      .toBe(harness.entityPath);
  });
});

/* =========================================================
   Persisted ancestor domain integrity
========================================================= */

describe("Subcategory ancestor domain integrity", () => {
  it("rejects a missing persisted ancestor domain", async () => {
    const harness = createHarness();

    harness.documents.delete(harness.domainPath);

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    expect(harness.readPaths()).toStrictEqual([
      harness.entityPath,
      harness.parentPath,
      harness.domainPath,
    ]);

    harness.expectNoWrites();
  });

  it.each([
    ["id", "domain-incorrect"],
    ["userId", "user-002"],
    ["kind", "category"],
    ["version", 0],
    ["order", -1],
    ["normalizedName", "incorrect normalized name"],
  ])(
    "rejects a corrupted ancestor domain %s field",
    async (field, value) => {
      const harness = createHarness();

      harness.documents.get(
        harness.domainPath,
      )![field] = value;

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

      harness.expectNoWrites();
    },
  );

  it("rejects a mismatched ancestor domain snapshot identifier", async () => {
    const harness = createHarness();

    const originalGet =
      harness.get.getMockImplementation()!;

    harness.get.mockImplementation(async (ref) => {
      const snapshot = await originalGet(ref);

      if (ref.path === harness.domainPath) {
        return {
          ...snapshot,
          id: "domain-incorrect",
        };
      }

      return snapshot;
    });

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });

  it("does not substitute an unrelated domain for a missing ancestor", async () => {
    const harness = createHarness();

    harness.documents.delete(harness.domainPath);

    const unrelated = createGrowthDomainCandidate(
      {
        userId: USER_ID,
        generatedEntityId: "domain-other",
        timestamp: CREATED_AT,
      },
      {
        name: "Unrelated domain",
        order: 5,
      },
    );

    const unrelatedPath =
      `${COLLECTIONS.USERS}/${USER_ID}/${COLLECTIONS.GROWTH_DOMAINS}/domain-other`;

    harness.documents.set(
      unrelatedPath,
      structuredClone(unrelated.document),
    );

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    expect(harness.readPaths())
      .not.toContain(unrelatedPath);

    harness.expectNoWrites();
  });

  it("accepts an independently versioned ancestor domain", async () => {
    const harness = createHarness();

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
  });

  it("accepts independently versioned ancestors simultaneously", async () => {
    const harness = createHarness();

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
  });
});

/* =========================================================
   Hierarchy integrity during unchanged updates
========================================================= */

describe("Subcategory no-op hierarchy integrity", () => {
  it.each([
    "parentPath",
    "domainPath",
  ] as const)(
    "rejects a no-op when %s is missing",
    async (pathKey) => {
      const harness = createHarness({
        payload: {
          changes: {
            description: "Original description",
          },
        },
      });

      harness.documents.delete(harness[pathKey]);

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
    "rejects a no-op when %s has invalid ownership",
    async (pathKey) => {
      const harness = createHarness({
        payload: {
          changes: {
            description: "Original description",
          },
        },
      });

      harness.documents.get(
        harness[pathKey],
      )!.userId = "user-incorrect";

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

      harness.expectNoWrites();
    },
  );
});

/* =========================================================
   Archive availability
========================================================= */

describe("Subcategory update archive availability", () => {
  const changeCases: Array<{
    label: string;
    changes: Payload["changes"];
  }> = [
    {
      label: "ordinary update",
      changes: {
        description: "Updated description",
      },
    },
    {
      label: "unchanged update",
      changes: {
        description: "Original description",
      },
    },
    {
      label: "normalized rename",
      changes: {
        name: "Web development",
      },
    },
  ];

  it.each(changeCases)(
    "rejects $label against an archived target",
    async ({ changes }) => {
      const harness = createHarness({
        payload: { changes },
      });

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

      expect(harness.readPaths()).toStrictEqual([
        harness.entityPath,
      ]);

      harness.expectNoWrites();
    },
  );

  it.each(changeCases)(
    "rejects $label beneath an archived parent category",
    async ({ changes }) => {
      const harness = createHarness({
        payload: { changes },
      });

      Object.assign(
        harness.documents.get(harness.parentPath)!,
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

  it.each(changeCases)(
    "rejects $label beneath an archived ancestor domain",
    async ({ changes }) => {
      const harness = createHarness({
        payload: { changes },
      });

      Object.assign(
        harness.documents.get(harness.domainPath)!,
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

  it("rejects an update when both ancestors are archived", async () => {
    const harness = createHarness();

    for (const path of [
      harness.parentPath,
      harness.domainPath,
    ]) {
      Object.assign(
        harness.documents.get(path)!,
        {
          archivedAt: UPDATED_AT,
          updatedAt: UPDATED_AT,
        },
      );
    }

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

    harness.expectNoWrites();
  });

  it("enforces target version before archive availability", async () => {
    const harness = createHarness({
      payload: {
        expectedVersion: 2,
      },
    });

    Object.assign(
      harness.documents.get(harness.entityPath)!,
      {
        archivedAt: UPDATED_AT,
        updatedAt: UPDATED_AT,
      },
    );

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

    harness.expectNoWrites();
  });
});

/* =========================================================
   Scoped rename fixtures
========================================================= */

const SUBCATEGORY_RENAME = "Web development";

function createSubcategoryRenameHarness() {
  const harness = createHarness({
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

function createOccupiedSubcategoryRenameHarness() {
  const harness =
    createSubcategoryRenameHarness();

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
   Successful scoped name transitions
========================================================= */

describe("Subcategory scoped name transitions", () => {
  it("returns a successful normalized rename result", async () => {
    const harness =
      createSubcategoryRenameHarness();

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });
  });

  it("reads the complete hierarchy and both reservations", async () => {
    const harness =
      createSubcategoryRenameHarness();

    await harness.execute();

    expect(harness.readPaths()).toStrictEqual([
      harness.entityPath,
      harness.parentPath,
      harness.domainPath,
      harness.reservationPath,
      harness.destinationPath,
    ]);
  });

  it("creates the canonical destination reservation", async () => {
    const harness =
      createSubcategoryRenameHarness();

    await harness.execute();

    expect(harness.create).toHaveBeenCalledTimes(1);

    expect(harness.create).toHaveBeenCalledWith(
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

  it("releases the previous name reservation", async () => {
    const harness =
      createSubcategoryRenameHarness();

    await harness.execute();

    expect(harness.remove).toHaveBeenCalledTimes(1);

    expect(harness.remove).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.reservationPath,
      }),
    );
  });

  it("persists the canonical renamed subcategory", async () => {
    const harness =
      createSubcategoryRenameHarness();

    await harness.execute();

    expect(harness.set).toHaveBeenCalledTimes(1);

    expect(harness.set).toHaveBeenCalledWith(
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

  it("preserves the original category scope during renaming", async () => {
    const harness =
      createSubcategoryRenameHarness();

    await harness.execute();

    expect(harness.destinationIdentity.scope)
      .toStrictEqual({
        kind: "subcategory",
        categoryId: CATEGORY_ID,
      });

    expect(harness.set.mock.calls[0]?.[1])
      .toMatchObject({
        categoryId: CATEGORY_ID,
        order: 4,
        createdAt: CREATED_AT,
      });
  });

  it("does not transfer reservations for a display-only rename", async () => {
    const harness = createHarness({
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

    expect(harness.readPaths()).toStrictEqual([
      harness.entityPath,
      harness.parentPath,
      harness.domainPath,
      harness.reservationPath,
    ]);

    expect(harness.create).not.toHaveBeenCalled();
    expect(harness.remove).not.toHaveBeenCalled();

    expect(harness.set.mock.calls[0]?.[1])
      .toMatchObject({
        name: "FRONTEND DEVELOPMENT",
        normalizedName:
          harness.stored.entity.normalizedName,
      });
  });
});

/* =========================================================
   Category-scoped name uniqueness
========================================================= */

describe("Subcategory name uniqueness", () => {
  it("rejects a name already owned within the same category", async () => {
    const harness =
      createOccupiedSubcategoryRenameHarness();

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

    expect(harness.readPaths()).toContain(
      harness.holderPath,
    );

    harness.expectNoWrites();
  });

  it("preserves name ownership for archived sibling subcategories", async () => {
    const harness =
      createOccupiedSubcategoryRenameHarness();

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

  it("permits identical names in different categories within the same domain", async () => {
    const harness =
      createSubcategoryRenameHarness();

    const otherCategoryId = "category-other";
    const otherEntityId = "subcategory-other";

    const otherCategory =
      createGrowthCategoryCandidate(
        {
          userId: USER_ID,
          generatedEntityId: otherCategoryId,
          timestamp: CREATED_AT,
        },
        {
          domainId: DOMAIN_ID,
          name: "Other category",
          order: 5,
        },
      );

    const otherSubcategory =
      createGrowthSubcategoryCandidate(
        {
          userId: USER_ID,
          generatedEntityId: otherEntityId,
          timestamp: CREATED_AT,
        },
        {
          categoryId: otherCategoryId,
          name: SUBCATEGORY_RENAME,
          order: 0,
        },
      );

    const otherIdentity =
      deriveGrowthEntityReservationIdentity({
        kind: "subcategory",
        entity: otherSubcategory.entity,
      });

    const otherReservationId =
      deriveGrowthOrganizationNameReservationId(
        otherIdentity,
      );

    const userPath =
      `${COLLECTIONS.USERS}/${USER_ID}`;

    const otherCategoryPath =
      `${userPath}/${COLLECTIONS.GROWTH_CATEGORIES}/${otherCategoryId}`;

    const otherEntityPath =
      `${userPath}/${COLLECTIONS.GROWTH_CATEGORIES}/${otherEntityId}`;

    const otherReservationPath =
      `${userPath}/${COLLECTIONS.GROWTH_UNIQUE_KEYS}/${otherReservationId}`;

    harness.documents.set(
      otherCategoryPath,
      structuredClone(otherCategory.document),
    );

    harness.documents.set(
      otherEntityPath,
      structuredClone(otherSubcategory.document),
    );

    harness.documents.set(
      otherReservationPath,
      {
        id: otherReservationId,
        userId: USER_ID,
        entityId: otherEntityId,
        scope: otherIdentity.scope,
        normalizedName:
          otherIdentity.normalizedName,
        createdAt: CREATED_AT,
      },
    );

    expect(otherReservationId)
      .not.toBe(harness.destinationId);

    await expect(harness.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

    expect(harness.readPaths())
      .not.toContain(otherReservationPath);

    expect(harness.readPaths())
      .not.toContain(otherEntityPath);

    expect(harness.remove).toHaveBeenCalledTimes(1);

    expect(harness.remove).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.reservationPath,
      }),
    );
  });

  it("does not modify documents when a sibling owns the requested name", async () => {
    const harness =
      createOccupiedSubcategoryRenameHarness();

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
   Source reservation integrity
========================================================= */

describe("Subcategory source reservation integrity", () => {
  it("rejects an update without its source reservation", async () => {
    const harness = createHarness();

    harness.documents.delete(harness.reservationPath);

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });

  it("rejects a no-op without its source reservation", async () => {
    const harness = createHarness({
      payload: {
        changes: {
          description: "Original description",
        },
      },
    });

    harness.documents.delete(harness.reservationPath);

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });

  it("rejects a rename without its source reservation", async () => {
    const harness =
      createSubcategoryRenameHarness();

    harness.documents.delete(harness.reservationPath);

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    expect(harness.readPaths())
      .not.toContain(harness.destinationPath);

    harness.expectNoWrites();
  });

  it.each([
    ["id", "incorrect-reservation"],
    ["userId", "user-incorrect"],
    ["entityId", "subcategory-incorrect"],
    ["normalizedName", "incorrect name"],
    ["createdAt", "invalid-timestamp"],
    [
      "scope",
      {
        kind: "subcategory",
        categoryId: "category-incorrect",
      },
    ],
    [
      "scope",
      {
        kind: "category",
        domainId: DOMAIN_ID,
      },
    ],
  ])(
    "rejects a corrupted source reservation %s field",
    async (field, value) => {
      const harness = createHarness();

      harness.documents.get(
        harness.reservationPath,
      )![field as string] = value;

      const original =
        structuredClone(harness.documents);

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

      expect(harness.documents)
        .toStrictEqual(original);

      harness.expectNoWrites();
    },
  );

  it("rejects a source reservation with missing scope", async () => {
    const harness = createHarness();

    delete harness.documents.get(
      harness.reservationPath,
    )!.scope;

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });

  it("rejects a source reservation with missing ownership", async () => {
    const harness = createHarness();

    delete harness.documents.get(
      harness.reservationPath,
    )!.entityId;

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });

  it("does not bypass corrupted source ownership for a no-op", async () => {
    const harness = createHarness({
      payload: {
        changes: {
          description: "Original description",
        },
      },
    });

    harness.documents.get(
      harness.reservationPath,
    )!.entityId = "subcategory-incorrect";

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });
});

/* =========================================================
   Destination reservation integrity
========================================================= */

describe("Subcategory destination reservation integrity", () => {
  it.each([
    ["id", "incorrect-reservation"],
    ["userId", "user-incorrect"],
    ["normalizedName", "incorrect name"],
    ["createdAt", "invalid-timestamp"],
    [
      "scope",
      {
        kind: "subcategory",
        categoryId: "category-incorrect",
      },
    ],
    [
      "scope",
      {
        kind: "category",
        domainId: DOMAIN_ID,
      },
    ],
  ])(
    "rejects a corrupted destination reservation %s field",
    async (field, value) => {
      const harness =
        createOccupiedSubcategoryRenameHarness();

      harness.documents.get(
        harness.destinationPath,
      )![field as string] = value;

      const original =
        structuredClone(harness.documents);

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

      expect(harness.documents)
        .toStrictEqual(original);

      harness.expectNoWrites();
    },
  );

  it("rejects a destination reservation without an owner", async () => {
    const harness =
      createOccupiedSubcategoryRenameHarness();

    delete harness.documents.get(
      harness.destinationPath,
    )!.entityId;

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });

  it("rejects an unexpected destination reservation owned by the target itself", async () => {
    const harness =
      createSubcategoryRenameHarness();

    harness.documents.set(
      harness.destinationPath,
      {
        id: harness.destinationId,
        userId: harness.userId,
        entityId: harness.entityId,
        scope: harness.destinationIdentity.scope,
        normalizedName:
          harness.destinationIdentity.normalizedName,
        createdAt: CREATED_AT,
      },
    );

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });

  it("preserves the source reservation when the destination is corrupted", async () => {
    const harness =
      createOccupiedSubcategoryRenameHarness();

    harness.documents.get(
      harness.destinationPath,
    )!.userId = "user-incorrect";

    const originalSource =
      structuredClone(
        harness.documents.get(
          harness.reservationPath,
        ),
      );

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    expect(
      harness.documents.get(harness.reservationPath),
    ).toStrictEqual(originalSource);

    expect(harness.remove).not.toHaveBeenCalled();

    harness.expectNoWrites();
  });
});

/* =========================================================
   Destination reservation holder integrity
========================================================= */

describe("Subcategory destination holder integrity", () => {
  it("rejects a destination reservation with a missing holder", async () => {
    const harness =
      createOccupiedSubcategoryRenameHarness();

    harness.documents.delete(harness.holderPath);

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    expect(harness.readPaths())
      .toContain(harness.holderPath);

    harness.expectNoWrites();
  });

  it.each([
    ["id", "subcategory-incorrect"],
    ["userId", "user-incorrect"],
    ["kind", "category"],
    ["version", 0],
    ["order", -1],
    ["categoryId", "category-incorrect"],
    ["normalizedName", "incorrect name"],
  ])(
    "rejects a corrupted destination holder %s field",
    async (field, value) => {
      const harness =
        createOccupiedSubcategoryRenameHarness();

      harness.documents.get(
        harness.holderPath,
      )![field] = value;

      const original =
        structuredClone(harness.documents);

      await expect(harness.execute())
        .rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

      expect(harness.documents)
        .toStrictEqual(original);

      harness.expectNoWrites();
    },
  );

  it("rejects a valid category document masquerading as a subcategory holder", async () => {
    const harness =
      createOccupiedSubcategoryRenameHarness();

    const incorrectHolder =
      createGrowthCategoryCandidate(
        {
          userId: harness.userId,
          generatedEntityId: harness.holderId,
          timestamp: CREATED_AT,
        },
        {
          domainId: harness.domainId,
          name: SUBCATEGORY_RENAME,
          order: 5,
        },
      );

    harness.documents.set(
      harness.holderPath,
      structuredClone(incorrectHolder.document),
    );

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });

  it("rejects a valid holder whose current name differs from the reservation", async () => {
    const harness =
      createOccupiedSubcategoryRenameHarness();

    const incorrectHolder =
      createGrowthSubcategoryCandidate(
        {
          userId: harness.userId,
          generatedEntityId: harness.holderId,
          timestamp: CREATED_AT,
        },
        {
          categoryId: harness.categoryId,
          name: "Different development",
          order: 5,
        },
      );

    harness.documents.set(
      harness.holderPath,
      structuredClone(incorrectHolder.document),
    );

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });

  it("rejects a valid holder belonging to another category", async () => {
    const harness =
      createOccupiedSubcategoryRenameHarness();

    const incorrectHolder =
      createGrowthSubcategoryCandidate(
        {
          userId: harness.userId,
          generatedEntityId: harness.holderId,
          timestamp: CREATED_AT,
        },
        {
          categoryId: "category-other",
          name: SUBCATEGORY_RENAME,
          order: 5,
        },
      );

    harness.documents.set(
      harness.holderPath,
      structuredClone(incorrectHolder.document),
    );

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });

  it("rejects a mismatched holder snapshot identifier", async () => {
    const harness =
      createOccupiedSubcategoryRenameHarness();

    const originalGet =
      harness.get.getMockImplementation()!;

    harness.get.mockImplementation(async (ref) => {
      const snapshot = await originalGet(ref);

      if (ref.path === harness.holderPath) {
        return {
          ...snapshot,
          id: "subcategory-incorrect",
        };
      }

      return snapshot;
    });

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });

  it("distinguishes a legitimate name conflict from corrupted ownership", async () => {
    const harness =
      createOccupiedSubcategoryRenameHarness();

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

    harness.documents.get(
      harness.holderPath,
    )!.categoryId = "category-incorrect";

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    harness.expectNoWrites();
  });
});

/* =========================================================
   Transaction execution ordering
========================================================= */

function instrumentSubcategoryExecution(
  harness: ReturnType<typeof createHarness>,
) {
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

  harness.update.mockImplementation((ref) => {
    writesStarted = true;
    events.push(`update:${ref.path}`);

    return undefined;
  });

  harness.remove.mockImplementation((ref) => {
    writesStarted = true;
    events.push(`delete:${ref.path}`);

    return undefined;
  });

  return events;
}

describe("Subcategory update transaction ordering", () => {
  it("completes all authoritative reads before an ordinary update", async () => {
    const harness = createHarness();

    const events =
      instrumentSubcategoryExecution(harness);

    await harness.execute();

    expect(events).toStrictEqual([
      `read:${harness.entityPath}`,
      `read:${harness.parentPath}`,
      `read:${harness.domainPath}`,
      `read:${harness.reservationPath}`,
      `set:${harness.entityPath}`,
    ]);
  });

  it("completes all authoritative reads before transferring a reservation", async () => {
    const harness =
      createSubcategoryRenameHarness();

    const events =
      instrumentSubcategoryExecution(harness);

    await harness.execute();

    expect(events).toStrictEqual([
      `read:${harness.entityPath}`,
      `read:${harness.parentPath}`,
      `read:${harness.domainPath}`,
      `read:${harness.reservationPath}`,
      `read:${harness.destinationPath}`,
      `create:${harness.destinationPath}`,
      `delete:${harness.reservationPath}`,
      `set:${harness.entityPath}`,
    ]);
  });

  it("performs only authoritative reads during a no-op", async () => {
    const harness = createHarness({
      payload: {
        changes: {
          description: "Original description",
        },
      },
    });

    const events =
      instrumentSubcategoryExecution(harness);

    await harness.execute();

    expect(events).toStrictEqual([
      `read:${harness.entityPath}`,
      `read:${harness.parentPath}`,
      `read:${harness.domainPath}`,
      `read:${harness.reservationPath}`,
    ]);

    harness.expectNoWrites();
  });

  it("does not stage writes while resolving an occupied destination", async () => {
    const harness =
      createOccupiedSubcategoryRenameHarness();

    const events =
      instrumentSubcategoryExecution(harness);

    await expect(harness.execute())
      .rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

    expect(events).toStrictEqual([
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

  it("does not mutate loaded documents during a reservation transfer", async () => {
    const harness =
      createSubcategoryRenameHarness();

    const original =
      structuredClone(harness.documents);

    await harness.execute();

    expect(harness.documents)
      .toStrictEqual(original);
  });

  it("does not mutate the supplied rename request", async () => {
    const harness =
      createSubcategoryRenameHarness();

    const original =
      structuredClone(harness.context.request);

    await harness.execute();

    expect(harness.context.request)
      .toStrictEqual(original);
  });
});

/* =========================================================
   Authoritative read failure propagation
========================================================= */

describe("Subcategory update read failures", () => {
  it.each([
    "entityPath",
    "parentPath",
    "domainPath",
    "reservationPath",
  ] as const)(
    "propagates an infrastructure failure at %s",
    async (pathKey) => {
      const harness = createHarness();

      const failure =
        new Error(`Read failed at ${pathKey}`);

      const originalGet =
        harness.get.getMockImplementation()!;

      harness.get.mockImplementation(async (ref) => {
        if (ref.path === harness[pathKey]) {
          throw failure;
        }

        return originalGet(ref);
      });

      await expect(harness.execute())
        .rejects.toBe(failure);

      harness.expectNoWrites();
    },
  );

  it("propagates a destination reservation read failure", async () => {
    const harness =
      createSubcategoryRenameHarness();

    const failure =
      new Error("Destination reservation read failed.");

    const originalGet =
      harness.get.getMockImplementation()!;

    harness.get.mockImplementation(async (ref) => {
      if (ref.path === harness.destinationPath) {
        throw failure;
      }

      return originalGet(ref);
    });

    await expect(harness.execute())
      .rejects.toBe(failure);

    harness.expectNoWrites();
  });

  it("propagates a destination holder read failure", async () => {
    const harness =
      createOccupiedSubcategoryRenameHarness();

    const failure =
      new Error("Destination holder read failed.");

    const originalGet =
      harness.get.getMockImplementation()!;

    harness.get.mockImplementation(async (ref) => {
      if (ref.path === harness.holderPath) {
        throw failure;
      }

      return originalGet(ref);
    });

    await expect(harness.execute())
      .rejects.toBe(failure);

    harness.expectNoWrites();
  });

  it("does not continue reading after an ancestor domain failure", async () => {
    const harness = createHarness();

    const failure =
      new Error("Ancestor domain read failed.");

    const originalGet =
      harness.get.getMockImplementation()!;

    harness.get.mockImplementation(async (ref) => {
      if (ref.path === harness.domainPath) {
        throw failure;
      }

      return originalGet(ref);
    });

    await expect(harness.execute())
      .rejects.toBe(failure);

    expect(harness.readPaths()).toStrictEqual([
      harness.entityPath,
      harness.parentPath,
      harness.domainPath,
    ]);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Transaction write failure propagation
========================================================= */

describe("Subcategory update write failures", () => {
  it("propagates an ordinary entity write failure", async () => {
    const harness = createHarness();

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
    expect(harness.update).not.toHaveBeenCalled();
  });

  it("does not release the source when destination creation fails", async () => {
    const harness =
      createSubcategoryRenameHarness();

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
    expect(harness.update).not.toHaveBeenCalled();
  });

  it("does not replace the entity when source release fails", async () => {
    const harness =
      createSubcategoryRenameHarness();

    const failure =
      new Error("Source reservation release failed.");

    harness.remove.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(harness.execute())
      .rejects.toBe(failure);

    expect(harness.create).toHaveBeenCalledTimes(1);
    expect(harness.remove).toHaveBeenCalledTimes(1);
    expect(harness.set).not.toHaveBeenCalled();
    expect(harness.update).not.toHaveBeenCalled();
  });

  it("propagates a renamed entity replacement failure", async () => {
    const harness =
      createSubcategoryRenameHarness();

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
    expect(harness.update).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Independent execution isolation
========================================================= */

describe("Subcategory update execution isolation", () => {
  it("isolates a failed execution from an independent successful execution", async () => {
    const failed =
      createSubcategoryRenameHarness();

    const successful =
      createSubcategoryRenameHarness();

    failed.documents.delete(
      failed.reservationPath,
    );

    await expect(failed.execute())
      .rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

    failed.expectNoWrites();

    await expect(successful.execute())
      .resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

    expect(successful.create)
      .toHaveBeenCalledTimes(1);

    expect(successful.remove)
      .toHaveBeenCalledTimes(1);

    expect(successful.set)
      .toHaveBeenCalledTimes(1);
  });

  it("isolates concurrent executions belonging to different users", async () => {
    const first = createHarness({
      userId: "user-001",
    });

    const second = createHarness({
      userId: "user-002",
    });

    const results = await Promise.all([
      first.execute(),
      second.execute(),
    ]);

    expect(results).toStrictEqual([
      {
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      },
      {
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      },
    ]);

    expect(first.set.mock.calls[0]?.[0].path)
      .toBe(first.entityPath);

    expect(second.set.mock.calls[0]?.[0].path)
      .toBe(second.entityPath);

    expect(first.entityPath)
      .not.toBe(second.entityPath);

    expect(first.reservationPath)
      .not.toBe(second.reservationPath);

    expect(first.set.mock.calls[0]?.[1])
      .toMatchObject({
        userId: "user-001",
      });

    expect(second.set.mock.calls[0]?.[1])
      .toMatchObject({
        userId: "user-002",
      });

    expect(first.readPaths())
      .not.toContain(second.entityPath);

    expect(second.readPaths())
      .not.toContain(first.entityPath);
  });
});
