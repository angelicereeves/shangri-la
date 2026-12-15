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

describe("Category update canonical persistence", () => {
  it("returns the successful category update result", async () => {
    const harness = createHarness();

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,

      version: 2,

      changed: true,
    });
  });

  it("reads the category, parent, and reservation in order", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.readPaths(),
    ).toStrictEqual([
      harness.entityPath,

      harness.parentPath,

      harness.reservationPath,
    ]);
  });

  it("writes the complete canonical updated category", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(
      harness.set.mock.calls[0][0].path,
    ).toBe(harness.entityPath);

    expect(
      harness.set.mock.calls[0][1],
    ).toStrictEqual({
      ...harness.stored.document,

      description: "Updated description",

      version: 2,

      updatedAt: UPDATED_AT,
    });
  });

  it("does not rewrite an unchanged reservation", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.create)
      .not.toHaveBeenCalled();

    expect(harness.remove)
      .not.toHaveBeenCalled();

    expect(harness.update)
      .not.toHaveBeenCalled();

    expect(harness.set)
      .toHaveBeenCalledTimes(1);
  });

  it("does not modify the parent domain", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.set.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.entityPath,
    ]);

    expect(harness.create)
      .not.toHaveBeenCalled();

    expect(harness.remove)
      .not.toHaveBeenCalled();
  });

  it.each([
    "id",
    "userId",
    "kind",
    "domainId",
    "order",
    "createdAt",
    "name",
    "normalizedName",
    "color",
    "icon",
  ] as const)(
    "preserves the existing %s field",
    async (field) => {
      const harness = createHarness();

      await harness.execute();

      const written =
        harness.set.mock.calls[0][1] as Record<string, unknown>;

      expect(written[field]).toStrictEqual(
        harness.stored.document[field],
      );
    },
  );

  it("preserves the original request", async () => {
    const harness = createHarness();

    const original =
      structuredClone(
        harness.context.request,
      );

    await harness.execute();

    expect(
      harness.context.request,
    ).toStrictEqual(original);
  });

  it("does not mutate the loaded source documents", async () => {
    const harness = createHarness();

    const original =
      structuredClone(harness.documents);

    await harness.execute();

    expect(
      harness.documents,
    ).toStrictEqual(original);
  });
});

/* =========================================================
   Editable field updates
========================================================= */

describe("Category update editable fields", () => {
  const cases: Array<{
    label: string;
    changes: Payload["changes"];
    expected: Record<string, unknown>;
  }> = [
    {
      label: "description",

      changes: {
        description: "New description",
      },

      expected: {
        description: "New description",
      },
    },
    {
      label: "color",

      changes: {
        color: "#abcdef",
      },

      expected: {
        color: "#abcdef",
      },
    },
    {
      label: "icon",

      changes: {
        icon: "book-open",
      },

      expected: {
        icon: "book-open",
      },
    },
    {
      label: "display-only name",

      changes: {
        name: "SOFTWARE DEVELOPMENT",
      },

      expected: {
        name: "SOFTWARE DEVELOPMENT",
      },
    },
    {
      label: "multiple editable fields",

      changes: {
        description: "New description",

        color: "#abcdef",

        icon: "book-open",
      },

      expected: {
        description: "New description",

        color: "#abcdef",

        icon: "book-open",
      },
    },
  ];

  it.each(cases)(
    "updates $label without changing the parent relationship",
    async ({ changes, expected }) => {
      const harness = createHarness({
        payload: {
          changes,
        },
      });

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,

        version: 2,

        changed: true,
      });

      expect(harness.set)
        .toHaveBeenCalledTimes(1);

      expect(
        harness.set.mock.calls[0][1],
      ).toStrictEqual({
        ...harness.stored.document,

        ...expected,

        version: 2,

        updatedAt: UPDATED_AT,
      });

      expect(
        harness.readPaths(),
      ).toStrictEqual([
        harness.entityPath,

        harness.parentPath,

        harness.reservationPath,
      ]);

      expect(harness.create)
        .not.toHaveBeenCalled();

      expect(harness.remove)
        .not.toHaveBeenCalled();
    },
  );
});

/* =========================================================
   Independent update contexts
========================================================= */

describe("Category update context isolation", () => {
  it("scopes all reads and writes to the supplied user", async () => {
    const harness = createHarness({
      userId: "another-user",
    });

    await harness.execute();

    const prefix =
      `${COLLECTIONS.USERS}/another-user/`;

    for (const path of harness.readPaths()) {
      expect(path.startsWith(prefix))
        .toBe(true);
    }

    expect(
      harness.set.mock.calls[0][0].path
        .startsWith(prefix),
    ).toBe(true);
  });

  it("preserves independent parent domain relationships", async () => {
    const first = createHarness();

    const second = createHarness({
      entityId: "category-002",

      domainId: "domain-002",
    });

    await Promise.all([
      first.execute(),

      second.execute(),
    ]);

    expect(
      first.set.mock.calls[0][1],
    ).toMatchObject({
      id: ENTITY_ID,

      domainId: DOMAIN_ID,
    });

    expect(
      second.set.mock.calls[0][1],
    ).toMatchObject({
      id: "category-002",

      domainId: "domain-002",
    });

    expect(first.reservationId)
      .not.toBe(second.reservationId);
  });
});

/* =========================================================
   Unchanged category updates
========================================================= */

describe("Category update no-op behavior", () => {
  const cases: Array<{
    label: string;
    changes: Payload["changes"];
  }> = [
    {
      label: "unchanged name",
      changes: {
        name: "Software development",
      },
    },
    {
      label: "unchanged description",
      changes: {
        description: "Original description",
      },
    },
    {
      label: "unchanged color",
      changes: {
        color: "#123456",
      },
    },
    {
      label: "unchanged icon",
      changes: {
        icon: "code",
      },
    },
    {
      label: "all fields unchanged",
      changes: {
        name: "Software development",
        description: "Original description",
        color: "#123456",
        icon: "code",
      },
    },
  ];

  it.each(cases)(
    "returns an unchanged result for $label",
    async ({ changes }) => {
      const harness = createHarness({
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

      expect(
        harness.readPaths(),
      ).toStrictEqual([
        harness.entityPath,
        harness.parentPath,
        harness.reservationPath,
      ]);

      harness.expectNoWrites();
    },
  );

  it("preserves stored metadata during an unchanged update", async () => {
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

    expect(harness.documents)
      .toStrictEqual(original);

    harness.expectNoWrites();
  });

  it("validates reservation ownership even for unchanged updates", async () => {
    const harness = createHarness({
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
   Optional field removal
========================================================= */

describe("Category update optional field removal", () => {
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

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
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

      expect(harness.set)
        .toHaveBeenCalledTimes(1);

      expect(
        harness.set.mock.calls[0][1],
      ).toStrictEqual(expected);

      expect(
        harness.set.mock.calls[0][1],
      ).not.toHaveProperty(field);

      expect(harness.create)
        .not.toHaveBeenCalled();

      expect(harness.remove)
        .not.toHaveBeenCalled();

      expect(harness.update)
        .not.toHaveBeenCalled();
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

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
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

    expect(
      harness.set.mock.calls[0][1],
    ).toStrictEqual(expected);

    expect(harness.create)
      .not.toHaveBeenCalled();

    expect(harness.remove)
      .not.toHaveBeenCalled();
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

      const document: Record<string, unknown> = {
        ...harness.stored.document,
      };

      delete document[field];

      harness.documents.set(
        harness.entityPath,
        document,
      );

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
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

    const document: Record<string, unknown> = {
      ...harness.stored.document,
    };

    delete document.description;
    delete document.color;
    delete document.icon;

    harness.documents.set(
      harness.entityPath,
      document,
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: false,
    });

    harness.expectNoWrites();
  });
});

/* =========================================================
   Mixed changed and unchanged fields
========================================================= */

describe("Category update mixed editable changes", () => {
  it("increments the version only once for multiple changes", async () => {
    const harness = createHarness({
      payload: {
        changes: {
          name: "SOFTWARE DEVELOPMENT",
          description: "Updated description",
          color: null,
          icon: "book-open",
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

    const expected: Record<string, unknown> = {
      ...harness.stored.document,
      name: "SOFTWARE DEVELOPMENT",
      description: "Updated description",
      icon: "book-open",
      version: 2,
      updatedAt: UPDATED_AT,
    };

    delete expected.color;

    expect(
      harness.set.mock.calls[0][1],
    ).toStrictEqual(expected);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.create)
      .not.toHaveBeenCalled();

    expect(harness.remove)
      .not.toHaveBeenCalled();
  });

  it("persists meaningful changes alongside unchanged values", async () => {
    const harness = createHarness({
      payload: {
        changes: {
          name: "Software development",
          description: "Updated description",
          color: "#123456",
          icon: "code",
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

    expect(
      harness.set.mock.calls[0][1],
    ).toStrictEqual({
      ...harness.stored.document,
      description: "Updated description",
      version: 2,
      updatedAt: UPDATED_AT,
    });
  });
});

/* =========================================================
   Protected category fields
========================================================= */

describe("Category update protected fields", () => {
  const protectedChanges: Array<
    [string, unknown]
  > = [
    ["id", "another-category"],
    ["userId", "another-user"],
    ["kind", "subcategory"],
    ["domainId", "another-domain"],
    ["categoryId", "another-category"],
    ["order", 10],
    ["version", 10],
    ["createdAt", UPDATED_AT],
    ["updatedAt", UPDATED_AT],
    ["archivedAt", UPDATED_AT],
    ["normalizedName", "another-name"],
  ];

  it.each(protectedChanges)(
    "rejects attempts to modify protected field %s",
    async (field, value) => {
      const changes = {
        description: "Updated description",
        [field]: value,
      } as Payload["changes"];

      const harness = createHarness({
        payload: {
          changes,
        },
      });

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      harness.expectNoWrites();
    },
  );
});

/* =========================================================
   Authoritative category target validation
========================================================= */

describe("Category update target validation", () => {
  it("rejects a missing category", async () => {
    const harness = createHarness();

    harness.documents.delete(
      harness.entityPath,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    expect(
      harness.readPaths(),
    ).toStrictEqual([
      harness.entityPath,
    ]);

    harness.expectNoWrites();
  });

  it.each([2, 3, 10, 100])(
    "rejects a mismatched expected version of %s",
    async (expectedVersion) => {
      const harness = createHarness({
        payload: {
          expectedVersion,
        },
      });

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      expect(
        harness.readPaths(),
      ).toStrictEqual([
        harness.entityPath,
      ]);

      harness.expectNoWrites();
    },
  );

  it("rejects a stale expected version", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        version: 2,
        updatedAt: UPDATED_AT,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    harness.expectNoWrites();
  });

  it("rejects a stale version even for an unchanged update", async () => {
    const harness = createHarness({
      payload: {
        changes: {
          name: "Software development",
        },
      },
    });

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        version: 2,
        updatedAt: UPDATED_AT,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    harness.expectNoWrites();
  });

  it("accepts the current authoritative version", async () => {
    const harness = createHarness({
      payload: {
        expectedVersion: 7,
      },
    });

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        version: 7,
      },
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 8,
      changed: true,
    });

    expect(
      harness.set.mock.calls[0][1],
    ).toMatchObject({
      version: 8,
      domainId: DOMAIN_ID,
      description: "Updated description",
    });
  });

  const corruptions: Array<
    [string, Record<string, unknown>]
  > = [
    [
      "incorrect document identity",
      { id: "another-category" },
    ],
    [
      "incorrect ownership",
      { userId: "another-user" },
    ],
    [
      "incorrect entity kind",
      { kind: "domain" },
    ],
    [
      "invalid version",
      { version: -1 },
    ],
    [
      "invalid order",
      { order: -1 },
    ],
    [
      "invalid parent identity",
      { domainId: "" },
    ],
    [
      "inconsistent normalized name",
      { normalizedName: "unrelated name" },
    ],
  ];

  it.each(corruptions)(
    "rejects a category with %s",
    async (_label, corruption) => {
      const harness = createHarness();

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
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

  it("rejects a mismatched category snapshot identifier", async () => {
    const harness = createHarness();

    const originalGet =
      harness.get.getMockImplementation()!;

    harness.get.mockImplementation(
      async (ref) => {
        const snapshot =
          await originalGet(ref);

        if (ref.path === harness.entityPath) {
          return {
            ...snapshot,
            id: "incorrect-snapshot-id",
          };
        }

        return snapshot;
      },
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
   Persisted parent hierarchy integrity
========================================================= */

describe("Category update parent hierarchy integrity", () => {
  it("rejects a missing persisted parent domain", async () => {
    const harness = createHarness();

    harness.documents.delete(
      harness.parentPath,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(
      harness.readPaths(),
    ).toStrictEqual([
      harness.entityPath,
      harness.parentPath,
    ]);

    harness.expectNoWrites();
  });

  it("does not substitute an unrelated available domain", async () => {
    const harness = createHarness();

    harness.documents.delete(
      harness.parentPath,
    );

    const unrelated =
      createGrowthDomainCandidate(
        {
          userId: USER_ID,
          generatedEntityId: "unrelated-domain",
          timestamp: CREATED_AT,
        },
        {
          name: "Unrelated domain",
          order: 0,
        },
      );

    harness.documents.set(
      `${COLLECTIONS.USERS}/${USER_ID}/${COLLECTIONS.GROWTH_DOMAINS}/unrelated-domain`,
      structuredClone(unrelated.document),
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(
      harness.readPaths(),
    ).toStrictEqual([
      harness.entityPath,
      harness.parentPath,
    ]);

    harness.expectNoWrites();
  });

  const corruptions: Array<
    [string, Record<string, unknown>]
  > = [
    [
      "incorrect identity",
      { id: "another-domain" },
    ],
    [
      "incorrect ownership",
      { userId: "another-user" },
    ],
    [
      "incorrect entity kind",
      { kind: "category" },
    ],
    [
      "invalid version",
      { version: -1 },
    ],
    [
      "invalid order",
      { order: -1 },
    ],
    [
      "inconsistent normalized name",
      { normalizedName: "unrelated name" },
    ],
  ];

  it.each(corruptions)(
    "rejects a parent domain with %s",
    async (_label, corruption) => {
      const harness = createHarness();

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

      expect(
        harness.readPaths(),
      ).toStrictEqual([
        harness.entityPath,
        harness.parentPath,
      ]);

      harness.expectNoWrites();
    },
  );

  it("rejects a mismatched parent snapshot identifier", async () => {
    const harness = createHarness();

    const originalGet =
      harness.get.getMockImplementation()!;

    harness.get.mockImplementation(
      async (ref) => {
        const snapshot =
          await originalGet(ref);

        if (ref.path === harness.parentPath) {
          return {
            ...snapshot,
            id: "incorrect-parent-snapshot",
          };
        }

        return snapshot;
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();
  });

  it("does not require the parent version to match the category version", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.parentPath,
      {
        ...harness.parent.document,
        version: 15,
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

    expect(
      harness.set.mock.calls[0][0].path,
    ).toBe(harness.entityPath);
  });

  it("validates the parent hierarchy even for unchanged updates", async () => {
    const harness = createHarness({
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
});

/* =========================================================
   Category and ancestor archive availability
========================================================= */

describe("Category update archive availability", () => {
  it.each([
    {
      description: "Updated description",
    },
    {
      name: "Software development",
    },
    {
      name: "Web development",
    },
  ])(
    "rejects updates to an archived category: %j",
    async (changes) => {
      const harness = createHarness({
        payload: {
          changes,
        },
      });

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

      expect(
        harness.readPaths(),
      ).toStrictEqual([
        harness.entityPath,
      ]);

      harness.expectNoWrites();
    },
  );

  it.each([
    {
      description: "Updated description",
    },
    {
      name: "Software development",
    },
    {
      name: "Web development",
    },
  ])(
    "rejects updates beneath an archived domain: %j",
    async (changes) => {
      const harness = createHarness({
        payload: {
          changes,
        },
      });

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

      expect(
        harness.readPaths(),
      ).toStrictEqual([
        harness.entityPath,
        harness.parentPath,
      ]);

      harness.expectNoWrites();
    },
  );
});

/* =========================================================
   Rename reservation fixtures
========================================================= */

const CATEGORY_RENAME = "Web development";

function createCategoryRenameHarness() {
  const harness = createHarness({
    payload: {
      changes: {
        name: CATEGORY_RENAME,
      },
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
        name: CATEGORY_RENAME,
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
    destinationIdentity,
    destinationId,
    destinationPath,
  };
}

/* =========================================================
   Atomic category name reservation transfers
========================================================= */

describe("Category update name reservation transitions", () => {
  it("returns a successful normalized name change", async () => {
    const harness =
      createCategoryRenameHarness();

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });

    expect(harness.destinationId)
      .not.toBe(harness.reservationId);
  });

  it("loads both source and destination reservations", async () => {
    const harness =
      createCategoryRenameHarness();

    await harness.execute();

    expect(
      harness.readPaths(),
    ).toStrictEqual([
      harness.entityPath,
      harness.parentPath,
      harness.reservationPath,
      harness.destinationPath,
    ]);
  });

  it("creates the canonical destination reservation", async () => {
    const harness =
      createCategoryRenameHarness();

    await harness.execute();

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(
      harness.create.mock.calls[0][0].path,
    ).toBe(harness.destinationPath);

    expect(
      harness.create.mock.calls[0][1],
    ).toStrictEqual({
      id: harness.destinationId,
      userId: USER_ID,
      entityId: ENTITY_ID,
      scope: harness.destinationIdentity.scope,
      normalizedName:
        harness.destinationIdentity.normalizedName,
      createdAt: UPDATED_AT,
    });
  });

  it("releases the previous name reservation", async () => {
    const harness =
      createCategoryRenameHarness();

    await harness.execute();

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);

    expect(
      harness.remove.mock.calls[0][0].path,
    ).toBe(harness.reservationPath);
  });

  it("persists the renamed category without changing its hierarchy", async () => {
    const harness =
      createCategoryRenameHarness();

    await harness.execute();

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(
      harness.set.mock.calls[0][0].path,
    ).toBe(harness.entityPath);

    expect(
      harness.set.mock.calls[0][1],
    ).toStrictEqual({
      ...harness.stored.document,
      name: CATEGORY_RENAME,
      normalizedName:
        harness.destinationIdentity.normalizedName,
      version: 2,
      updatedAt: UPDATED_AT,
    });

    expect(harness.update)
      .not.toHaveBeenCalled();
  });

  it("retains the original domain reservation scope", async () => {
    const harness =
      createCategoryRenameHarness();

    await harness.execute();

    expect(
      harness.destinationIdentity.scope,
    ).toStrictEqual(
      harness.identity.scope,
    );

    expect(
      harness.set.mock.calls[0][1],
    ).toMatchObject({
      domainId: DOMAIN_ID,
      order: 4,
    });
  });

  it("does not transfer reservations for display-only name changes", async () => {
    const harness = createHarness({
      payload: {
        changes: {
          name: "SOFTWARE DEVELOPMENT",
        },
      },
    });

    await harness.execute();

    expect(
      harness.readPaths(),
    ).toStrictEqual([
      harness.entityPath,
      harness.parentPath,
      harness.reservationPath,
    ]);

    expect(harness.create)
      .not.toHaveBeenCalled();

    expect(harness.remove)
      .not.toHaveBeenCalled();

    expect(
      harness.set.mock.calls[0][1],
    ).toMatchObject({
      name: "SOFTWARE DEVELOPMENT",
      normalizedName:
        harness.identity.normalizedName,
      version: 2,
    });
  });
});

/* =========================================================
   Domain-scoped category name uniqueness
========================================================= */

describe("Category update scoped name uniqueness", () => {
  it("rejects a name already reserved by another category in the same domain", async () => {
    const harness =
      createCategoryRenameHarness();

    const holder =
      createGrowthCategoryCandidate(
        {
          userId: USER_ID,
          generatedEntityId: "category-002",
          timestamp: CREATED_AT,
        },
        {
          domainId: DOMAIN_ID,
          name: CATEGORY_RENAME,
          order: 5,
        },
      );

    const holderPath =
      `${COLLECTIONS.USERS}/${USER_ID}/${COLLECTIONS.GROWTH_CATEGORIES}/category-002`;

    harness.documents.set(
      holderPath,
      structuredClone(holder.document),
    );

    harness.documents.set(
      harness.destinationPath,
      {
        id: harness.destinationId,
        userId: USER_ID,
        entityId: "category-002",
        scope: harness.destinationIdentity.scope,
        normalizedName:
          harness.destinationIdentity.normalizedName,
        createdAt: CREATED_AT,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    harness.expectNoWrites();
  });

  it("allows identical category names in different domains", async () => {
    const harness =
      createCategoryRenameHarness();

    const otherDomainId = "domain-002";

    const otherCategoryId = "category-002";

    const otherDomain =
      createGrowthDomainCandidate(
        {
          userId: USER_ID,
          generatedEntityId: otherDomainId,
          timestamp: CREATED_AT,
        },
        {
          name: "Personal development",
          order: 1,
        },
      );

    const otherCategory =
      createGrowthCategoryCandidate(
        {
          userId: USER_ID,
          generatedEntityId: otherCategoryId,
          timestamp: CREATED_AT,
        },
        {
          domainId: otherDomainId,
          name: CATEGORY_RENAME,
          order: 0,
        },
      );

    const otherIdentity =
      deriveGrowthEntityReservationIdentity({
        kind: "category",
        entity: otherCategory.entity,
      });

    const otherReservationId =
      deriveGrowthOrganizationNameReservationId(
        otherIdentity,
      );

    const userPath =
      `${COLLECTIONS.USERS}/${USER_ID}`;

    const otherReservationPath =
      `${userPath}/${COLLECTIONS.GROWTH_UNIQUE_KEYS}/${otherReservationId}`;

    harness.documents.set(
      `${userPath}/${COLLECTIONS.GROWTH_DOMAINS}/${otherDomainId}`,
      structuredClone(otherDomain.document),
    );

    harness.documents.set(
      `${userPath}/${COLLECTIONS.GROWTH_CATEGORIES}/${otherCategoryId}`,
      structuredClone(otherCategory.document),
    );

    harness.documents.set(
      otherReservationPath,
      {
        id: otherReservationId,
        userId: USER_ID,
        entityId: otherCategoryId,
        scope: otherIdentity.scope,
        normalizedName: otherIdentity.normalizedName,
        createdAt: CREATED_AT,
      },
    );

    expect(otherReservationId)
      .not.toBe(harness.destinationId);

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });

    expect(
      harness.readPaths(),
    ).not.toContain(otherReservationPath);

    expect(
      harness.create.mock.calls[0][0].path,
    ).toBe(harness.destinationPath);

    expect(
      harness.remove.mock.calls[0][0].path,
    ).toBe(harness.reservationPath);

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Source reservation integrity
========================================================= */

describe("Category update source reservation integrity", () => {
  it.each([
    { description: "Updated description" },
    { name: "Software development" },
    { name: "Web development" },
  ])(
    "rejects a missing source reservation: %j",
    async (changes) => {
      const harness = createHarness({
        payload: {
          changes,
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
    },
  );

  const corruptions: Array<
    [string, Record<string, unknown>]
  > = [
    [
      "incorrect reservation identifier",
      { id: "incorrect-reservation" },
    ],
    [
      "incorrect user ownership",
      { userId: "another-user" },
    ],
    [
      "incorrect entity ownership",
      { entityId: "another-category" },
    ],
    [
      "incorrect normalized name",
      { normalizedName: "unrelated name" },
    ],
    [
      "invalid creation timestamp",
      { createdAt: "invalid-timestamp" },
    ],
  ];

  it.each(corruptions)(
    "rejects a source reservation with %s",
    async (_label, corruption) => {
      const harness =
        createCategoryRenameHarness();

      harness.documents.set(
        harness.reservationPath,
        {
          ...harness.reservation,
          ...corruption,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        harness.readPaths(),
      ).not.toContain(
        harness.destinationPath,
      );

      harness.expectNoWrites();
    },
  );

  it("rejects a source reservation from another domain scope", async () => {
    const harness =
      createCategoryRenameHarness();

    const other = createHarness({
      domainId: "another-domain",
    });

    harness.documents.set(
      harness.reservationPath,
      {
        ...harness.reservation,
        scope: other.identity.scope,
      },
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
   Occupied destination fixture
========================================================= */

function createOccupiedCategoryRenameHarness() {
  const harness =
    createCategoryRenameHarness();

  const holderId = "category-002";

  const holder =
    createGrowthCategoryCandidate(
      {
        userId: USER_ID,
        generatedEntityId: holderId,
        timestamp: CREATED_AT,
      },
      {
        domainId: DOMAIN_ID,
        name: CATEGORY_RENAME,
        order: 5,
      },
    );

  const holderPath =
    `${COLLECTIONS.USERS}/${USER_ID}/${COLLECTIONS.GROWTH_CATEGORIES}/${holderId}`;

  const destinationReservation = {
    id: harness.destinationId,
    userId: USER_ID,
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
   Destination reservation integrity
========================================================= */

describe("Category update destination reservation integrity", () => {
  const corruptions: Array<
    [string, Record<string, unknown>]
  > = [
    [
      "incorrect reservation identifier",
      { id: "incorrect-reservation" },
    ],
    [
      "incorrect user ownership",
      { userId: "another-user" },
    ],
    [
      "incorrect normalized name",
      { normalizedName: "unrelated name" },
    ],
    [
      "invalid creation timestamp",
      { createdAt: "invalid-timestamp" },
    ],
  ];

  it.each(corruptions)(
    "rejects a destination reservation with %s",
    async (_label, corruption) => {
      const harness =
        createOccupiedCategoryRenameHarness();

      harness.documents.set(
        harness.destinationPath,
        {
          ...harness.destinationReservation,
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

  it("rejects a destination reservation from another domain scope", async () => {
    const harness =
      createOccupiedCategoryRenameHarness();

    const other = createHarness({
      domainId: "another-domain",
    });

    harness.documents.set(
      harness.destinationPath,
      {
        ...harness.destinationReservation,
        scope: other.identity.scope,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();
  });

  it("rejects unexpected self-ownership of the destination reservation", async () => {
    const harness =
      createOccupiedCategoryRenameHarness();

    harness.documents.set(
      harness.destinationPath,
      {
        ...harness.destinationReservation,
        entityId: ENTITY_ID,
      },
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
   Destination reservation holder integrity
========================================================= */

describe("Category update reservation holder integrity", () => {
  it("rejects a destination reservation with a missing holder", async () => {
    const harness =
      createOccupiedCategoryRenameHarness();

    harness.documents.delete(
      harness.holderPath,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(
      harness.readPaths(),
    ).toContain(harness.holderPath);

    harness.expectNoWrites();
  });

  const corruptions: Array<
    [string, Record<string, unknown>]
  > = [
    [
      "incorrect holder identity",
      { id: "another-category" },
    ],
    [
      "incorrect holder ownership",
      { userId: "another-user" },
    ],
    [
      "incorrect holder kind",
      { kind: "domain" },
    ],
    [
      "incorrect holder domain",
      { domainId: "another-domain" },
    ],
    [
      "incorrect holder normalized name",
      { normalizedName: "unrelated name" },
    ],
    [
      "invalid holder version",
      { version: -1 },
    ],
  ];

  it.each(corruptions)(
    "rejects a destination reservation with %s",
    async (_label, corruption) => {
      const harness =
        createOccupiedCategoryRenameHarness();

      harness.documents.set(
        harness.holderPath,
        {
          ...harness.holder.document,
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

  it("rejects a canonical holder whose name no longer matches the reservation", async () => {
    const harness =
      createOccupiedCategoryRenameHarness();

    const renamedHolder =
      createGrowthCategoryCandidate(
        {
          userId: USER_ID,
          generatedEntityId: harness.holderId,
          timestamp: CREATED_AT,
        },
        {
          domainId: DOMAIN_ID,
          name: "Unrelated category",
          order: 5,
        },
      );

    harness.documents.set(
      harness.holderPath,
      structuredClone(renamedHolder.document),
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();
  });

  it("retains name uniqueness when the destination holder is archived", async () => {
    const harness =
      createOccupiedCategoryRenameHarness();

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

  it("preserves all existing documents after a legitimate name conflict", async () => {
    const harness =
      createOccupiedCategoryRenameHarness();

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
  });
});

/* =========================================================
   Transaction read and write sequencing
========================================================= */

describe("Category update transaction sequencing", () => {
  it("completes all authoritative reads before persisting an ordinary update", async () => {
    const harness = createHarness();

    await harness.execute();

    const readOrders =
      harness.get.mock.invocationCallOrder;

    const writeOrders =
      harness.set.mock.invocationCallOrder;

    expect(readOrders).toHaveLength(3);

    expect(writeOrders).toHaveLength(1);

    expect(
      Math.max(...readOrders),
    ).toBeLessThan(
      Math.min(...writeOrders),
    );
  });

  it("completes all reservation reads before performing a rename", async () => {
    const harness =
      createCategoryRenameHarness();

    await harness.execute();

    const readOrders =
      harness.get.mock.invocationCallOrder;

    const writeOrders = [
      ...harness.create.mock.invocationCallOrder,
      ...harness.remove.mock.invocationCallOrder,
      ...harness.set.mock.invocationCallOrder,
    ];

    expect(readOrders).toHaveLength(4);

    expect(writeOrders).toHaveLength(3);

    expect(
      Math.max(...readOrders),
    ).toBeLessThan(
      Math.min(...writeOrders),
    );
  });

  it("acquires the destination before releasing the source reservation", async () => {
    const harness =
      createCategoryRenameHarness();

    await harness.execute();

    expect(
      harness.create.mock.invocationCallOrder[0],
    ).toBeLessThan(
      harness.remove.mock.invocationCallOrder[0],
    );
  });

  it("completes the reservation transfer before persisting the renamed category", async () => {
    const harness =
      createCategoryRenameHarness();

    await harness.execute();

    expect(
      harness.remove.mock.invocationCallOrder[0],
    ).toBeLessThan(
      harness.set.mock.invocationCallOrder[0],
    );
  });

  it("does not perform any writes while resolving an occupied destination", async () => {
    const harness =
      createOccupiedCategoryRenameHarness();

    const originalGet =
      harness.get.getMockImplementation()!;

    harness.get.mockImplementation(
      async (ref) => {
        harness.expectNoWrites();

        return originalGet(ref);
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(
      harness.readPaths(),
    ).toContain(harness.holderPath);

    harness.expectNoWrites();
  });

  it("does not mutate source or destination documents during preparation", async () => {
    const harness =
      createCategoryRenameHarness();

    const original =
      structuredClone(harness.documents);

    await harness.execute();

    expect(harness.documents)
      .toStrictEqual(original);
  });
});

/* =========================================================
   Authoritative read failure propagation
========================================================= */

describe("Category update read failure propagation", () => {
  it.each([
    "category",
    "parent",
    "source reservation",
    "destination reservation",
  ] as const)(
    "propagates an infrastructure failure while reading the %s",
    async (stage) => {
      const harness =
        createCategoryRenameHarness();

      const paths = {
        category: harness.entityPath,
        parent: harness.parentPath,
        "source reservation":
          harness.reservationPath,
        "destination reservation":
          harness.destinationPath,
      };

      const failure =
        new Error(`Firestore read failed: ${stage}`);

      const originalGet =
        harness.get.getMockImplementation()!;

      harness.get.mockImplementation(
        async (ref) => {
          if (ref.path === paths[stage]) {
            throw failure;
          }

          return originalGet(ref);
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      harness.expectNoWrites();
    },
  );

  it("propagates an infrastructure failure while resolving a reservation holder", async () => {
    const harness =
      createOccupiedCategoryRenameHarness();

    const failure =
      new Error("Firestore holder read failed");

    const originalGet =
      harness.get.getMockImplementation()!;

    harness.get.mockImplementation(
      async (ref) => {
        if (ref.path === harness.holderPath) {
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
});

/* =========================================================
   Transaction write failure propagation
========================================================= */

describe("Category update write failure propagation", () => {
  it("propagates an ordinary category persistence failure", async () => {
    const harness = createHarness();

    const failure =
      new Error("Firestore category set failed");

    harness.set.mockImplementationOnce(
      () => {
        throw failure;
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.create)
      .not.toHaveBeenCalled();

    expect(harness.remove)
      .not.toHaveBeenCalled();

    expect(harness.update)
      .not.toHaveBeenCalled();
  });

  it("stops execution when destination reservation acquisition fails", async () => {
    const harness =
      createCategoryRenameHarness();

    const failure =
      new Error("Firestore reservation create failed");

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

    expect(harness.remove)
      .not.toHaveBeenCalled();

    expect(harness.set)
      .not.toHaveBeenCalled();

    expect(harness.update)
      .not.toHaveBeenCalled();
  });

  it("stops execution when source reservation release fails", async () => {
    const harness =
      createCategoryRenameHarness();

    const failure =
      new Error("Firestore reservation delete failed");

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

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .not.toHaveBeenCalled();

    expect(harness.update)
      .not.toHaveBeenCalled();
  });

  it("propagates a category persistence failure after staging the reservation transfer", async () => {
    const harness =
      createCategoryRenameHarness();

    const failure =
      new Error("Firestore renamed category set failed");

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

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.update)
      .not.toHaveBeenCalled();
  });
});
