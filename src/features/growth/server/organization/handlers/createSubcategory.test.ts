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
  handleGrowthCreateSubcategory,
} from "./createSubcategory";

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

const DOMAIN_ID = "parent-domain-001";

const CATEGORY_ID = "parent-category-001";

const ENTITY_ID = "generated-subcategory-001";

const OPERATION_ID = "operation-001";

const TIMESTAMP = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.createSubcategory" as const;

type ExecutionContext =
  GrowthOrganizationExecutionContext<
    typeof OPERATION
  >;

type Payload =
  ExecutionContext["request"]["payload"];

const DEFAULT_PAYLOAD: Payload = {
  categoryId: CATEGORY_ID,
  name: "TypeScript",
  order: 0,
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
   Subcategory creation harness
========================================================= */

function createHarness(
  payload: Payload = DEFAULT_PAYLOAD,
  domainId: string = DOMAIN_ID,
) {
  const database = {
    collection,
    doc: reference,
  } as unknown as Firestore;

  const get = vi.fn();

  const create = vi.fn();

  const set = vi.fn();

  const update = vi.fn();

  const remove = vi.fn();

  const transaction = {
    get,
    create,
    set,
    update,
    delete: remove,
  } as unknown as Transaction;

  const context: ExecutionContext = {
    userId: USER_ID,

    generatedEntityId: ENTITY_ID,

    timestamp: TIMESTAMP,

    operationType: OPERATION,

    request: {
      operationId: OPERATION_ID,

      operationType: OPERATION,

      payload: structuredClone(payload),
    },

    database,

    transaction,
  };

  const domain =
    createGrowthDomainCandidate(
      {
        userId: USER_ID,

        generatedEntityId: domainId,

        timestamp: TIMESTAMP,
      },
      {
        name: "Professional development",

        order: 0,
      },
    );

  const parent =
    createGrowthCategoryCandidate(
      {
        userId: USER_ID,

        generatedEntityId: payload.categoryId,

        timestamp: TIMESTAMP,
      },
      {
        domainId,

        name: "Software development",

        order: 0,
      },
    );

  const constructed =
    createGrowthSubcategoryCandidate(
      context,
      payload,
    );

  const identity =
    deriveGrowthEntityReservationIdentity({
      kind: "subcategory",

      entity: constructed.entity,
    });

  const reservationId =
    deriveGrowthOrganizationNameReservationId(
      identity,
    );

  const domainPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_DOMAINS,
    domainId,
  ].join("/");

  const parentPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_CATEGORIES,
    payload.categoryId,
  ].join("/");

  const entityPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_CATEGORIES,
    ENTITY_ID,
  ].join("/");

  const reservationPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_UNIQUE_KEYS,
    reservationId,
  ].join("/");

  get.mockImplementation(
    async (ref: DocumentReference) => {
      if (ref.path === parentPath) {
        return {
          id: payload.categoryId,

          exists: true,

          ref,

          data: () =>
            structuredClone(parent.document),
        };
      }

      if (ref.path === domainPath) {
        return {
          id: domainId,

          exists: true,

          ref,

          data: () =>
            structuredClone(domain.document),
        };
      }

      if (ref.path === reservationPath) {
        return {
          id: reservationId,

          exists: false,

          ref,

          data: () => undefined,
        };
      }

      throw new Error(
        `Unexpected Firestore read: ${ref.path}`,
      );
    },
  );

  function expectNoWrites() {
    expect(create).not.toHaveBeenCalled();

    expect(set).not.toHaveBeenCalled();

    expect(update).not.toHaveBeenCalled();

    expect(remove).not.toHaveBeenCalled();
  }

  function execute() {
    return handleGrowthCreateSubcategory(
      context,
    );
  }

  return {
    context,
    domain,
    parent,
    constructed,
    identity,
    reservationId,
    domainPath,
    parentPath,
    entityPath,
    reservationPath,
    get,
    create,
    set,
    update,
    remove,
    expectNoWrites,
    execute,
  };
}

/* =========================================================
   Successful subcategory creation
========================================================= */

describe("Subcategory creation handler", () => {
  describe("successful operation result", () => {
    it("returns the exact creation result", async () => {
      const harness = createHarness();

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 1,
        changed: true,
      });
    });

    it("returns the trusted generated entity identifier", async () => {
      const harness = createHarness();

      const result = await harness.execute();

      expect(result.entityId).toBe(ENTITY_ID);
    });

    it("returns initial entity version one", async () => {
      const harness = createHarness();

      const result = await harness.execute();

      expect(result.version).toBe(1);
    });

    it("reports successful creation as a change", async () => {
      const harness = createHarness();

      const result = await harness.execute();

      expect(result.changed).toBe(true);
    });

    it("preserves the original request", async () => {
      const harness = createHarness();

      const original =
        structuredClone(harness.context.request);

      await harness.execute();

      expect(
        harness.context.request,
      ).toStrictEqual(original);
    });
  });

  /* =======================================================
     Canonical subcategory persistence
  ======================================================= */

  describe("canonical subcategory persistence", () => {
    it("persists the exact canonical subcategory document", async () => {
      const harness = createHarness();

      await harness.execute();

      expect(harness.create).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          path: harness.entityPath,
        }),
        harness.constructed.document,
      );
    });

    it.each([
      ["id", ENTITY_ID],
      ["userId", USER_ID],
      ["kind", "subcategory"],
      ["categoryId", CATEGORY_ID],
      ["version", 1],
      ["createdAt", TIMESTAMP],
      ["updatedAt", TIMESTAMP],
      ["name", "TypeScript"],
      ["normalizedName", "typescript"],
      ["order", 0],
    ])(
      "persists canonical field %s",
      async (field, expected) => {
        const harness = createHarness();

        await harness.execute();

        const document =
          harness.create.mock.calls[1][1];

        expect(document[field]).toBe(expected);
      },
    );

    it("creates an active subcategory", async () => {
      const harness = createHarness();

      await harness.execute();

      expect(
        harness.create.mock.calls[1][1],
      ).not.toHaveProperty("archivedAt");
    });

    it("does not persist a redundant domain identifier", async () => {
      const harness = createHarness();

      await harness.execute();

      expect(
        harness.create.mock.calls[1][1],
      ).not.toHaveProperty("domainId");
    });

    it("persists subcategories in the shared category collection", async () => {
      const harness = createHarness();

      await harness.execute();

      expect(
        harness.create.mock.calls[1][0].path,
      ).toBe(
        [
          COLLECTIONS.USERS,
          USER_ID,
          COLLECTIONS.GROWTH_CATEGORIES,
          ENTITY_ID,
        ].join("/"),
      );
    });

    it("does not modify the parent category", async () => {
      const harness = createHarness();

      const original =
        structuredClone(harness.parent.document);

      await harness.execute();

      expect(
        harness.parent.document,
      ).toStrictEqual(original);

      for (const [ref] of harness.create.mock.calls) {
        expect(ref.path).not.toBe(
          harness.parentPath,
        );
      }

      expect(harness.set).not.toHaveBeenCalled();

      expect(harness.update).not.toHaveBeenCalled();

      expect(harness.remove).not.toHaveBeenCalled();
    });

    it("does not modify the ancestor domain", async () => {
      const harness = createHarness();

      const original =
        structuredClone(harness.domain.document);

      await harness.execute();

      expect(
        harness.domain.document,
      ).toStrictEqual(original);

      for (const [ref] of harness.create.mock.calls) {
        expect(ref.path).not.toBe(
          harness.domainPath,
        );
      }

      expect(harness.set).not.toHaveBeenCalled();

      expect(harness.update).not.toHaveBeenCalled();

      expect(harness.remove).not.toHaveBeenCalled();
    });
  });

  /* =======================================================
     Presentation field persistence
  ======================================================= */

  describe("presentation fields", () => {
    it.each([
      "TypeScript",
      "TYPESCRIPT",
      "React",
      "Frontend development",
      "Backend Development",
    ])(
      "preserves the supplied display name %s",
      async (name) => {
        const harness = createHarness({
          ...DEFAULT_PAYLOAD,
          name,
        });

        await harness.execute();

        expect(
          harness.create.mock.calls[1][1].name,
        ).toBe(name);
      },
    );

    it.each([0, 1, 5, 25])(
      "preserves subcategory order %i",
      async (order) => {
        const harness = createHarness({
          ...DEFAULT_PAYLOAD,
          order,
        });

        await harness.execute();

        expect(
          harness.create.mock.calls[1][1].order,
        ).toBe(order);
      },
    );

    it("persists optional description", async () => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,

        description: "Typed JavaScript development",
      });

      await harness.execute();

      expect(
        harness.create.mock.calls[1][1],
      ).toMatchObject({
        description:
          "Typed JavaScript development",
      });
    });

    it("persists optional color", async () => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,

        color: "#123456",
      });

      await harness.execute();

      expect(
        harness.create.mock.calls[1][1],
      ).toMatchObject({
        color: "#123456",
      });
    });

    it("persists optional icon", async () => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,

        icon: "code",
      });

      await harness.execute();

      expect(
        harness.create.mock.calls[1][1],
      ).toMatchObject({
        icon: "code",
      });
    });

    it("omits absent optional presentation fields", async () => {
      const harness = createHarness();

      await harness.execute();

      const document =
        harness.create.mock.calls[1][1];

      expect(document).not.toHaveProperty(
        "description",
      );

      expect(document).not.toHaveProperty(
        "color",
      );

      expect(document).not.toHaveProperty(
        "icon",
      );
    });
  });

  /* =======================================================
     Authoritative persistence sequencing
  ======================================================= */

  describe("authoritative persistence sequencing", () => {
    it("reads the complete parent hierarchy before the reservation", async () => {
      const harness = createHarness();

      await harness.execute();

      expect(
        harness.get.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual([
        harness.parentPath,
        harness.domainPath,
        harness.reservationPath,
      ]);
    });

    it("completes all reads before staging writes", async () => {
      const harness = createHarness();

      await harness.execute();

      const lastRead = Math.max(
        ...harness.get.mock.invocationCallOrder,
      );

      const firstWrite = Math.min(
        ...harness.create.mock.invocationCallOrder,
      );

      expect(lastRead).toBeLessThan(firstWrite);
    });

    it("creates the reservation before the subcategory", async () => {
      const harness = createHarness();

      await harness.execute();

      expect(
        harness.create.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual([
        harness.reservationPath,
        harness.entityPath,
      ]);
    });

    it("stages exactly two create-only writes", async () => {
      const harness = createHarness();

      await harness.execute();

      expect(harness.create).toHaveBeenCalledTimes(2);

      expect(harness.set).not.toHaveBeenCalled();

      expect(harness.update).not.toHaveBeenCalled();

      expect(harness.remove).not.toHaveBeenCalled();
    });

    it("persists the exact scoped reservation document", async () => {
      const harness = createHarness();

      await harness.execute();

      expect(
        harness.create.mock.calls[0][1],
      ).toStrictEqual({
        id: harness.reservationId,

        userId: USER_ID,

        entityId: ENTITY_ID,

        scope: harness.identity.scope,

        normalizedName:
          harness.identity.normalizedName,

        createdAt: TIMESTAMP,
      });
    });

    it("derives different reservation identifiers for different parent categories", async () => {
      const first = createHarness();

      const second = createHarness({
        ...DEFAULT_PAYLOAD,

        categoryId: "parent-category-002",
      });

      await first.execute();

      await second.execute();

      expect(first.reservationId).not.toBe(
        second.reservationId,
      );

      expect(first.identity.scope).not.toStrictEqual(
        second.identity.scope,
      );

      expect(first.identity.normalizedName).toBe(
        second.identity.normalizedName,
      );
    });

    it("derives identical reservation identifiers for equivalent names within one parent", async () => {
      const first = createHarness();

      const second = createHarness({
        ...DEFAULT_PAYLOAD,

        name: "TYPESCRIPT",
      });

      await first.execute();

      await second.execute();

      expect(first.reservationId).toBe(
        second.reservationId,
      );

      expect(first.identity).toStrictEqual(
        second.identity,
      );
    });
  });
});

/* =========================================================
   Hierarchy validation fixtures
========================================================= */

type SubcategoryHarness =
  ReturnType<typeof createHarness>;

type HierarchyLevel =
  | "category"
  | "domain";

interface HierarchySnapshotOptions {
  readonly missing?: boolean;

  readonly changes?: Record<string, unknown>;
}

function queueHierarchySnapshot(
  harness: SubcategoryHarness,
  level: HierarchyLevel,
  options: HierarchySnapshotOptions = {},
) {
  const source =
    level === "category"
      ? harness.parent.document
      : harness.domain.document;

  const path =
    level === "category"
      ? harness.parentPath
      : harness.domainPath;

  const document = {
    ...structuredClone(source),

    ...options.changes,
  };

  harness.get.mockImplementationOnce(
    async (ref: DocumentReference) => {
      expect(ref.path).toBe(path);

      return {
        id: path.split("/").at(-1),

        exists: !options.missing,

        ref,

        data: () =>
          options.missing
            ? undefined
            : structuredClone(document),
      };
    },
  );
}

function expectHierarchyRejection(
  harness: SubcategoryHarness,
  expectedReads: readonly string[],
) {
  expect(
    harness.get.mock.calls.map(
      ([ref]) => ref.path,
    ),
  ).toStrictEqual(expectedReads);

  expect(
    harness.get.mock.calls.map(
      ([ref]) => ref.path,
    ),
  ).not.toContain(harness.reservationPath);

  harness.expectNoWrites();
}

/* =========================================================
   Missing hierarchy references
========================================================= */

describe("Subcategory creation hierarchy validation", () => {
  describe("missing hierarchy references", () => {
    it.each([
      "missing-category",
      "another-missing-category",
      "unknown-category",
    ])(
      "rejects missing requested category %s",
      async (categoryId) => {
        const harness = createHarness({
          ...DEFAULT_PAYLOAD,
          categoryId,
        });

        queueHierarchySnapshot(
          harness,
          "category",
          {
            missing: true,
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "REFERENCE_NOT_FOUND",
        });

        expectHierarchyRejection(
          harness,
          [harness.parentPath],
        );
      },
    );

    it.each([
      "missing-domain",
      "another-missing-domain",
      "unknown-domain",
    ])(
      "rejects missing persisted ancestor %s as an integrity violation",
      async (domainId) => {
        const harness = createHarness(
          DEFAULT_PAYLOAD,
          domainId,
        );

        queueHierarchySnapshot(
          harness,
          "category",
        );

        queueHierarchySnapshot(
          harness,
          "domain",
          {
            missing: true,
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expectHierarchyRejection(
          harness,
          [
            harness.parentPath,
            harness.domainPath,
          ],
        );
      },
    );
  });

  /* =======================================================
     Archived hierarchy references
  ======================================================= */

  describe("archived hierarchy references", () => {
    const archivedCases = [
      [true, false],
      [false, true],
      [true, true],
    ] as const;

    it.each(archivedCases)(
      "rejects category archived=%s domain archived=%s",
      async (
        categoryArchived,
        domainArchived,
      ) => {
        const harness = createHarness();

        queueHierarchySnapshot(
          harness,
          "category",
          {
            changes: categoryArchived
              ? { archivedAt: TIMESTAMP }
              : {},
          },
        );

        queueHierarchySnapshot(
          harness,
          "domain",
          {
            changes: domainArchived
              ? { archivedAt: TIMESTAMP }
              : {},
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "REFERENCE_ARCHIVED",
        });

        expectHierarchyRejection(
          harness,
          [
            harness.parentPath,
            harness.domainPath,
          ],
        );
      },
    );

    it.each([1, 2, 5, 25])(
      "rejects an archived category at version %i",
      async (version) => {
        const harness = createHarness();

        queueHierarchySnapshot(
          harness,
          "category",
          {
            changes: {
              archivedAt: TIMESTAMP,
              version,
            },
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "REFERENCE_ARCHIVED",
        });

        expectHierarchyRejection(
          harness,
          [
            harness.parentPath,
            harness.domainPath,
          ],
        );
      },
    );

    it.each([1, 2, 5, 25])(
      "rejects an archived ancestor domain at version %i",
      async (version) => {
        const harness = createHarness();

        queueHierarchySnapshot(
          harness,
          "category",
        );

        queueHierarchySnapshot(
          harness,
          "domain",
          {
            changes: {
              archivedAt: TIMESTAMP,
              version,
            },
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "REFERENCE_ARCHIVED",
        });

        expectHierarchyRejection(
          harness,
          [
            harness.parentPath,
            harness.domainPath,
          ],
        );
      },
    );
  });

  /* =======================================================
     Persisted hierarchy integrity
  ======================================================= */

  describe("persisted hierarchy integrity", () => {
    const commonCorruptions: Array<
      [string, Record<string, unknown>]
    > = [
      [
        "incorrect identifier",
        { id: "unrelated-entity" },
      ],
      [
        "incorrect owner",
        { userId: "another-user" },
      ],
      [
        "empty owner",
        { userId: "" },
      ],
      [
        "zero version",
        { version: 0 },
      ],
      [
        "negative version",
        { version: -1 },
      ],
      [
        "fractional version",
        { version: 1.5 },
      ],
      [
        "unsupported schema version",
        { schemaVersion: 999 },
      ],
      [
        "incorrect normalized name",
        { normalizedName: "unrelated name" },
      ],
      [
        "empty name",
        { name: "" },
      ],
      [
        "invalid creation timestamp",
        { createdAt: "invalid" },
      ],
      [
        "invalid update timestamp",
        { updatedAt: "invalid" },
      ],
      [
        "invalid archival timestamp",
        { archivedAt: "invalid" },
      ],
      [
        "unexpected field",
        { unexpectedField: true },
      ],
      [
        "explicit undefined description",
        { description: undefined },
      ],
      [
        "explicit undefined archive timestamp",
        { archivedAt: undefined },
      ],
    ];

    const categoryCorruptions: Array<
      [string, Record<string, unknown>]
    > = [
      ...commonCorruptions,
      [
        "incorrect domain kind",
        { kind: "domain" },
      ],
      [
        "incorrect subcategory kind",
        { kind: "subcategory" },
      ],
      [
        "empty domain identifier",
        { domainId: "" },
      ],
      [
        "undefined domain identifier",
        { domainId: undefined },
      ],
      [
        "null domain identifier",
        { domainId: null },
      ],
      [
        "unexpected category parent",
        { categoryId: "another-category" },
      ],
    ];

    const domainCorruptions: Array<
      [string, Record<string, unknown>]
    > = [
      ...commonCorruptions,
      [
        "incorrect category kind",
        { kind: "category" },
      ],
      [
        "incorrect subcategory kind",
        { kind: "subcategory" },
      ],
      [
        "unexpected domain parent",
        { domainId: "another-domain" },
      ],
      [
        "unexpected category parent",
        { categoryId: "another-category" },
      ],
    ];

    it.each(categoryCorruptions)(
      "rejects corrupted parent category: %s",
      async (_label, changes) => {
        const harness = createHarness();

        queueHierarchySnapshot(
          harness,
          "category",
          { changes },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expectHierarchyRejection(
          harness,
          [harness.parentPath],
        );
      },
    );

    it.each(domainCorruptions)(
      "rejects corrupted ancestor domain: %s",
      async (_label, changes) => {
        const harness = createHarness();

        queueHierarchySnapshot(
          harness,
          "category",
        );

        queueHierarchySnapshot(
          harness,
          "domain",
          { changes },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expectHierarchyRejection(
          harness,
          [
            harness.parentPath,
            harness.domainPath,
          ],
        );
      },
    );
  });

  /* =======================================================
     Hierarchy integrity precedence
  ======================================================= */

  describe("hierarchy integrity precedence", () => {
    it("rejects an archived category with a missing ancestor as corrupted", async () => {
      const harness = createHarness();

      queueHierarchySnapshot(
        harness,
        "category",
        {
          changes: {
            archivedAt: TIMESTAMP,
          },
        },
      );

      queueHierarchySnapshot(
        harness,
        "domain",
        {
          missing: true,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectHierarchyRejection(
        harness,
        [
          harness.parentPath,
          harness.domainPath,
        ],
      );
    });

    it("rejects an archived category with a corrupted ancestor", async () => {
      const harness = createHarness();

      queueHierarchySnapshot(
        harness,
        "category",
        {
          changes: {
            archivedAt: TIMESTAMP,
          },
        },
      );

      queueHierarchySnapshot(
        harness,
        "domain",
        {
          changes: {
            userId: "another-user",
          },
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectHierarchyRejection(
        harness,
        [
          harness.parentPath,
          harness.domainPath,
        ],
      );
    });

    it("rejects corrupted category ownership even when the category is archived", async () => {
      const harness = createHarness();

      queueHierarchySnapshot(
        harness,
        "category",
        {
          changes: {
            archivedAt: TIMESTAMP,

            userId: "another-user",
          },
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectHierarchyRejection(
        harness,
        [harness.parentPath],
      );
    });

    it("rejects corrupted domain ownership even when the domain is archived", async () => {
      const harness = createHarness();

      queueHierarchySnapshot(
        harness,
        "category",
      );

      queueHierarchySnapshot(
        harness,
        "domain",
        {
          changes: {
            archivedAt: TIMESTAMP,

            userId: "another-user",
          },
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectHierarchyRejection(
        harness,
        [
          harness.parentPath,
          harness.domainPath,
        ],
      );
    });
  });

  /* =======================================================
     Infrastructure failures
  ======================================================= */

  describe("hierarchy infrastructure failures", () => {
    it("propagates a failed parent category read", async () => {
      const harness = createHarness();

      const failure = new Error(
        "Category read unavailable",
      );

      harness.get.mockRejectedValueOnce(
        failure,
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expectHierarchyRejection(
        harness,
        [harness.parentPath],
      );
    });

    it("propagates a failed ancestor domain read", async () => {
      const harness = createHarness();

      const failure = new Error(
        "Domain read unavailable",
      );

      queueHierarchySnapshot(
        harness,
        "category",
      );

      harness.get.mockRejectedValueOnce(
        failure,
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expectHierarchyRejection(
        harness,
        [
          harness.parentPath,
          harness.domainPath,
        ],
      );
    });
  });
});

/* =========================================================
   Invalid subcategory construction
========================================================= */

describe("Subcategory creation construction validation", () => {
  const invalidPayloads: Array<
    [string, Record<string, unknown>]
  > = [
    ["empty name", { name: "" }],
    ["whitespace name", { name: "   " }],
    ["undefined name", { name: undefined }],
    ["null name", { name: null }],
    ["numeric name", { name: 123 }],
    ["empty category identifier", { categoryId: "" }],
    ["undefined category identifier", { categoryId: undefined }],
    ["null category identifier", { categoryId: null }],
    ["negative order", { order: -1 }],
    ["fractional order", { order: 1.5 }],
    ["null order", { order: null }],
    ["unexpected domain identifier", { domainId: DOMAIN_ID }],
    ["unexpected entity identifier", { id: ENTITY_ID }],
    ["unexpected owner", { userId: USER_ID }],
    ["unexpected version", { version: 1 }],
    ["unexpected normalized name", { normalizedName: "typescript" }],
    ["unexpected archival timestamp", { archivedAt: TIMESTAMP }],
    ["unexpected creation timestamp", { createdAt: TIMESTAMP }],
    ["unexpected update timestamp", { updatedAt: TIMESTAMP }],
    ["unexpected field", { unexpectedField: true }],
  ];

  it.each(invalidPayloads)(
    "rejects invalid payload before hierarchy resolution: %s",
    async (_label, changes) => {
      const harness = createHarness();

      const invalidContext = {
        ...harness.context,

        request: {
          ...harness.context.request,

          payload: {
            ...harness.context.request.payload,

            ...changes,
          },
        },
      } as ExecutionContext;

      await expect(
        handleGrowthCreateSubcategory(
          invalidContext,
        ),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(harness.get).not.toHaveBeenCalled();

      harness.expectNoWrites();
    },
  );

  it("rejects a generated identifier matching the parent category", async () => {
    const harness = createHarness();

    await expect(
      handleGrowthCreateSubcategory({
        ...harness.context,

        generatedEntityId: CATEGORY_ID,
      }),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.get).not.toHaveBeenCalled();

    harness.expectNoWrites();
  });
});

/* =========================================================
   Occupied subcategory reservation fixtures
========================================================= */

interface OccupiedSubcategoryReservationOptions {
  readonly holderId?: string;

  readonly holderName?: string;

  readonly holderCategoryId?: string;

  readonly holderDomainId?: string;

  readonly archived?: boolean;

  readonly missingHolder?: boolean;

  readonly missingHolderParent?: boolean;

  readonly missingHolderDomain?: boolean;

  readonly reservationChanges?: Record<string, unknown>;

  readonly holderChanges?: Record<string, unknown>;

  readonly holderParentChanges?: Record<string, unknown>;

  readonly holderDomainChanges?: Record<string, unknown>;
}

function queueOccupiedSubcategoryReservation(
  harness: SubcategoryHarness,
  options: OccupiedSubcategoryReservationOptions = {},
) {
  const holderId =
    options.holderId ??
    "existing-subcategory-001";

  const holderCategoryId =
    options.holderCategoryId ??
    harness.context.request.payload.categoryId;

  const holderDomainId =
    options.holderDomainId ??
    harness.parent.entity.domainId;

  const holder =
    createGrowthSubcategoryCandidate(
      {
        userId: USER_ID,

        generatedEntityId: holderId,

        timestamp: TIMESTAMP,
      },
      {
        ...harness.context.request.payload,

        categoryId: holderCategoryId,

        name:
          options.holderName ??
          harness.context.request.payload.name,
      },
    );

  const holderParent =
    createGrowthCategoryCandidate(
      {
        userId: USER_ID,

        generatedEntityId: holderCategoryId,

        timestamp: TIMESTAMP,
      },
      {
        domainId: holderDomainId,

        name: "Software development",

        order: 0,
      },
    );

  const holderDomain =
    createGrowthDomainCandidate(
      {
        userId: USER_ID,

        generatedEntityId: holderDomainId,

        timestamp: TIMESTAMP,
      },
      {
        name: "Professional development",

        order: 0,
      },
    );

  const holderPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_CATEGORIES,
    holderId,
  ].join("/");

  const holderParentPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_CATEGORIES,
    holderCategoryId,
  ].join("/");

  const holderDomainPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_DOMAINS,
    holderDomainId,
  ].join("/");

  const reservationDocument = {
    id: harness.reservationId,

    userId: USER_ID,

    entityId: holderId,

    scope: harness.identity.scope,

    normalizedName:
      harness.identity.normalizedName,

    createdAt: TIMESTAMP,

    ...options.reservationChanges,
  };

  const holderDocument = {
    ...holder.document,

    ...(options.archived
      ? { archivedAt: TIMESTAMP }
      : {}),

    ...options.holderChanges,
  };

  const holderParentDocument = {
    ...holderParent.document,

    ...options.holderParentChanges,
  };

  const holderDomainDocument = {
    ...holderDomain.document,

    ...options.holderDomainChanges,
  };

  queueHierarchySnapshot(
    harness,
    "category",
  );

  queueHierarchySnapshot(
    harness,
    "domain",
  );

  function queueSnapshot(
    path: string,
    document: Record<string, unknown>,
    missing = false,
  ) {
    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => {
        expect(ref.path).toBe(path);

        return {
          id: path.split("/").at(-1),

          exists: !missing,

          ref,

          data: () =>
            missing
              ? undefined
              : structuredClone(document),
        };
      },
    );
  }

  queueSnapshot(
    harness.reservationPath,
    reservationDocument,
  );

  queueSnapshot(
    holderPath,
    holderDocument,
    options.missingHolder,
  );

  queueSnapshot(
    holderParentPath,
    holderParentDocument,
    options.missingHolderParent,
  );

  queueSnapshot(
    holderDomainPath,
    holderDomainDocument,
    options.missingHolderDomain,
  );

  return {
    holderId,
    holderCategoryId,
    holderDomainId,
    holderPath,
    holderParentPath,
    holderDomainPath,
    reservationDocument,
    holderDocument,
    holderParentDocument,
    holderDomainDocument,
  };
}

function expectSubcategoryReservationReadCount(
  harness: SubcategoryHarness,
  count: number,
) {
  expect(harness.get).toHaveBeenCalledTimes(count);

  expect(
    harness.get.mock.calls
      .slice(0, 3)
      .map(([ref]) => ref.path),
  ).toStrictEqual([
    harness.parentPath,
    harness.domainPath,
    harness.reservationPath,
  ]);

  harness.expectNoWrites();
}

/* =========================================================
   Legitimate subcategory naming conflicts
========================================================= */

describe("Subcategory creation name reservations", () => {
  it("rejects a name held by an active subcategory", async () => {
    const harness = createHarness();

    queueOccupiedSubcategoryReservation(harness);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expectSubcategoryReservationReadCount(
      harness,
      6,
    );
  });

  it("rejects a name held by an archived subcategory", async () => {
    const harness = createHarness();

    queueOccupiedSubcategoryReservation(
      harness,
      {
        archived: true,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expectSubcategoryReservationReadCount(
      harness,
      6,
    );
  });

  it.each([
    "TYPESCRIPT",
    "Typescript",
    "typescript",
    "tYpEsCrIpT",
  ])(
    "rejects a case-equivalent holder name: %s",
    async (holderName) => {
      const harness = createHarness();

      queueOccupiedSubcategoryReservation(
        harness,
        {
          holderName,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expectSubcategoryReservationReadCount(
        harness,
        6,
      );
    },
  );

  it("resolves the complete holder hierarchy before rejecting a duplicate", async () => {
    const harness = createHarness();

    const occupied =
      queueOccupiedSubcategoryReservation(
        harness,
      );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(
      harness.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.parentPath,
      harness.domainPath,
      harness.reservationPath,
      occupied.holderPath,
      occupied.holderParentPath,
      occupied.holderDomainPath,
    ]);

    harness.expectNoWrites();
  });

  it("preserves the original request following a naming conflict", async () => {
    const harness = createHarness();

    const original =
      structuredClone(harness.context.request);

    queueOccupiedSubcategoryReservation(harness);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(
      harness.context.request,
    ).toStrictEqual(original);

    expectSubcategoryReservationReadCount(
      harness,
      6,
    );
  });
});

/* =========================================================
   Reservation document integrity
========================================================= */

describe("Subcategory reservation document integrity", () => {
  const corruptions: Array<
    [string, Record<string, unknown>]
  > = [
    [
      "incorrect identifier",
      { id: "unrelated-reservation" },
    ],
    [
      "incorrect owner",
      { userId: "another-user" },
    ],
    [
      "empty holder identifier",
      { entityId: "" },
    ],
    [
      "missing holder identifier",
      { entityId: undefined },
    ],
    [
      "incorrect normalized name",
      { normalizedName: "unrelated name" },
    ],
    [
      "missing normalized name",
      { normalizedName: undefined },
    ],
    [
      "invalid scope",
      { scope: "invalid" },
    ],
    [
      "missing scope",
      { scope: undefined },
    ],
    [
      "null scope",
      { scope: null },
    ],
    [
      "invalid creation timestamp",
      { createdAt: "invalid" },
    ],
    [
      "missing creation timestamp",
      { createdAt: undefined },
    ],
    [
      "unexpected field",
      { unexpectedField: true },
    ],
  ];

  it.each(corruptions)(
    "rejects reservation corruption: %s",
    async (_label, changes) => {
      const harness = createHarness();

      queueOccupiedSubcategoryReservation(
        harness,
        {
          reservationChanges: changes,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectSubcategoryReservationReadCount(
        harness,
        3,
      );
    },
  );

  it("rejects a valid subcategory reservation scope belonging to another category", async () => {
    const harness = createHarness();

    const other = createHarness({
      ...DEFAULT_PAYLOAD,

      categoryId: "another-category",
    });

    queueOccupiedSubcategoryReservation(
      harness,
      {
        reservationChanges: {
          scope: other.identity.scope,
        },
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectSubcategoryReservationReadCount(
      harness,
      3,
    );
  });

  it("rejects a valid category reservation scope", async () => {
    const harness = createHarness();

    const categoryIdentity =
      deriveGrowthEntityReservationIdentity({
        kind: "category",

        entity: harness.parent.entity,
      });

    queueOccupiedSubcategoryReservation(
      harness,
      {
        reservationChanges: {
          scope: categoryIdentity.scope,
        },
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectSubcategoryReservationReadCount(
      harness,
      3,
    );
  });

  it("rejects a valid domain reservation scope", async () => {
    const harness = createHarness();

    const domainIdentity =
      deriveGrowthEntityReservationIdentity({
        kind: "domain",

        entity: harness.domain.entity,
      });

    queueOccupiedSubcategoryReservation(
      harness,
      {
        reservationChanges: {
          scope: domainIdentity.scope,
        },
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectSubcategoryReservationReadCount(
      harness,
      3,
    );
  });
});

/* =========================================================
   Reservation holder integrity
========================================================= */

describe("Subcategory reservation holder integrity", () => {
  describe("missing reservation holder references", () => {
    it("rejects a reservation whose holder does not exist", async () => {
      const harness = createHarness();

      queueOccupiedSubcategoryReservation(
        harness,
        {
          missingHolder: true,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectSubcategoryReservationReadCount(
        harness,
        4,
      );
    });

    it("rejects a holder whose parent category does not exist", async () => {
      const harness = createHarness();

      queueOccupiedSubcategoryReservation(
        harness,
        {
          missingHolderParent: true,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectSubcategoryReservationReadCount(
        harness,
        5,
      );
    });

    it("rejects a holder whose ancestor domain does not exist", async () => {
      const harness = createHarness();

      queueOccupiedSubcategoryReservation(
        harness,
        {
          missingHolderDomain: true,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectSubcategoryReservationReadCount(
        harness,
        6,
      );
    });
  });

  /* =======================================================
     Holder document corruption
  ======================================================= */

  describe("holder document corruption", () => {
    const corruptions: Array<
      [string, Record<string, unknown>]
    > = [
      [
        "incorrect identifier",
        { id: "unrelated-subcategory" },
      ],
      [
        "incorrect owner",
        { userId: "another-user" },
      ],
      [
        "empty owner",
        { userId: "" },
      ],
      [
        "incorrect category kind",
        { kind: "category" },
      ],
      [
        "incorrect domain kind",
        { kind: "domain" },
      ],
      [
        "missing kind",
        { kind: undefined },
      ],
      [
        "empty category identifier",
        { categoryId: "" },
      ],
      [
        "missing category identifier",
        { categoryId: undefined },
      ],
      [
        "null category identifier",
        { categoryId: null },
      ],
      [
        "unexpected domain identifier",
        { domainId: DOMAIN_ID },
      ],
      [
        "zero version",
        { version: 0 },
      ],
      [
        "negative version",
        { version: -1 },
      ],
      [
        "fractional version",
        { version: 1.5 },
      ],
      [
        "unsupported schema version",
        { schemaVersion: 999 },
      ],
      [
        "empty display name",
        { name: "" },
      ],
      [
        "incorrect normalized name",
        { normalizedName: "unrelated-name" },
      ],
      [
        "missing normalized name",
        { normalizedName: undefined },
      ],
      [
        "negative order",
        { order: -1 },
      ],
      [
        "fractional order",
        { order: 1.5 },
      ],
      [
        "invalid creation timestamp",
        { createdAt: "invalid" },
      ],
      [
        "invalid update timestamp",
        { updatedAt: "invalid" },
      ],
      [
        "invalid archival timestamp",
        { archivedAt: "invalid" },
      ],
      [
        "explicit undefined description",
        { description: undefined },
      ],
      [
        "explicit undefined archival timestamp",
        { archivedAt: undefined },
      ],
      [
        "unexpected field",
        { unexpectedField: true },
      ],
    ];

    it.each(corruptions)(
      "rejects corrupted holder document: %s",
      async (_label, changes) => {
        const harness = createHarness();

        queueOccupiedSubcategoryReservation(
          harness,
          {
            holderChanges: changes,
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expectSubcategoryReservationReadCount(
          harness,
          4,
        );
      },
    );
  });

  /* =======================================================
     Holder identity consistency
  ======================================================= */

  describe("holder reservation identity consistency", () => {
    it.each([
      "JavaScript",
      "Python",
      "React",
      "Unrelated subcategory",
    ])(
      "rejects a valid holder with an unrelated name: %s",
      async (holderName) => {
        const harness = createHarness();

        queueOccupiedSubcategoryReservation(
          harness,
          {
            holderName,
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

    it.each([
      "another-category",
      "unrelated-category",
      "different-parent",
    ])(
      "rejects a valid holder belonging to another category: %s",
      async (holderCategoryId) => {
        const harness = createHarness();

        queueOccupiedSubcategoryReservation(
          harness,
          {
            holderCategoryId,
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

    it("rejects an archived holder with an unrelated name", async () => {
      const harness = createHarness();

      queueOccupiedSubcategoryReservation(
        harness,
        {
          archived: true,

          holderName: "JavaScript",
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();
    });

    it("rejects an archived holder belonging to another category", async () => {
      const harness = createHarness();

      queueOccupiedSubcategoryReservation(
        harness,
        {
          archived: true,

          holderCategoryId:
            "unrelated-category",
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

  /* =======================================================
     Holder hierarchy corruption
  ======================================================= */

  describe("holder hierarchy corruption", () => {
    const commonCorruptions: Array<
      [string, Record<string, unknown>]
    > = [
      [
        "incorrect identifier",
        { id: "unrelated-entity" },
      ],
      [
        "incorrect owner",
        { userId: "another-user" },
      ],
      [
        "empty owner",
        { userId: "" },
      ],
      [
        "zero version",
        { version: 0 },
      ],
      [
        "negative version",
        { version: -1 },
      ],
      [
        "fractional version",
        { version: 1.5 },
      ],
      [
        "unsupported schema version",
        { schemaVersion: 999 },
      ],
      [
        "incorrect normalized name",
        { normalizedName: "unrelated-name" },
      ],
      [
        "empty name",
        { name: "" },
      ],
      [
        "invalid creation timestamp",
        { createdAt: "invalid" },
      ],
      [
        "invalid update timestamp",
        { updatedAt: "invalid" },
      ],
      [
        "invalid archival timestamp",
        { archivedAt: "invalid" },
      ],
      [
        "unexpected field",
        { unexpectedField: true },
      ],
    ];

    const parentCorruptions: Array<
      [string, Record<string, unknown>]
    > = [
      ...commonCorruptions,
      [
        "incorrect domain kind",
        { kind: "domain" },
      ],
      [
        "incorrect subcategory kind",
        { kind: "subcategory" },
      ],
      [
        "empty domain identifier",
        { domainId: "" },
      ],
      [
        "missing domain identifier",
        { domainId: undefined },
      ],
      [
        "null domain identifier",
        { domainId: null },
      ],
      [
        "unexpected category identifier",
        { categoryId: "another-category" },
      ],
    ];

    const domainCorruptions: Array<
      [string, Record<string, unknown>]
    > = [
      ...commonCorruptions,
      [
        "incorrect category kind",
        { kind: "category" },
      ],
      [
        "incorrect subcategory kind",
        { kind: "subcategory" },
      ],
      [
        "unexpected domain identifier",
        { domainId: "another-domain" },
      ],
      [
        "unexpected category identifier",
        { categoryId: "another-category" },
      ],
    ];

    it.each(parentCorruptions)(
      "rejects corrupted holder parent category: %s",
      async (_label, changes) => {
        const harness = createHarness();

        queueOccupiedSubcategoryReservation(
          harness,
          {
            holderParentChanges: changes,
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expectSubcategoryReservationReadCount(
          harness,
          5,
        );
      },
    );

    it.each(domainCorruptions)(
      "rejects corrupted holder ancestor domain: %s",
      async (_label, changes) => {
        const harness = createHarness();

        queueOccupiedSubcategoryReservation(
          harness,
          {
            holderDomainChanges: changes,
          },
        );

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expectSubcategoryReservationReadCount(
          harness,
          6,
        );
      },
    );
  });

  /* =======================================================
     Archived holder integrity
  ======================================================= */

  describe("archived holder integrity", () => {
    it("rejects an archived holder with corrupted ownership", async () => {
      const harness = createHarness();

      queueOccupiedSubcategoryReservation(
        harness,
        {
          archived: true,

          holderChanges: {
            userId: "another-user",
          },
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectSubcategoryReservationReadCount(
        harness,
        4,
      );
    });

    it("rejects an archived holder with a missing parent category", async () => {
      const harness = createHarness();

      queueOccupiedSubcategoryReservation(
        harness,
        {
          archived: true,

          missingHolderParent: true,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectSubcategoryReservationReadCount(
        harness,
        5,
      );
    });

    it("rejects an archived holder with a missing ancestor domain", async () => {
      const harness = createHarness();

      queueOccupiedSubcategoryReservation(
        harness,
        {
          archived: true,

          missingHolderDomain: true,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectSubcategoryReservationReadCount(
        harness,
        6,
      );
    });

    it("rejects an archived holder with a corrupted parent category", async () => {
      const harness = createHarness();

      queueOccupiedSubcategoryReservation(
        harness,
        {
          archived: true,

          holderParentChanges: {
            userId: "another-user",
          },
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectSubcategoryReservationReadCount(
        harness,
        5,
      );
    });

    it("rejects an archived holder with a corrupted ancestor domain", async () => {
      const harness = createHarness();

      queueOccupiedSubcategoryReservation(
        harness,
        {
          archived: true,

          holderDomainChanges: {
            userId: "another-user",
          },
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectSubcategoryReservationReadCount(
        harness,
        6,
      );
    });
  });
});

/* =========================================================
   Deferred transaction read fixture
========================================================= */

function createSubcategoryDeferred<T>() {
  let resolve!: (value: T) => void;

  let reject!: (reason: unknown) => void;

  const promise = new Promise<T>(
    (resolvePromise, rejectPromise) => {
      resolve = resolvePromise;

      reject = rejectPromise;
    },
  );

  return {
    promise,
    resolve,
    reject,
  };
}

/* =========================================================
   Asynchronous transaction sequencing
========================================================= */

describe("Subcategory creation asynchronous sequencing", () => {
  it.each([
    ["parent category", 0],
    ["ancestor domain", 1],
    ["name reservation", 2],
  ] as const)(
    "waits for the %s read before proceeding",
    async (_label, blockedReadIndex) => {
      const harness = createHarness();

      const originalGet =
        harness.get.getMockImplementation()!;

      const deferred =
        createSubcategoryDeferred<void>();

      let readIndex = 0;

      harness.get.mockImplementation(
        async (ref: DocumentReference) => {
          const currentIndex = readIndex++;

          if (
            currentIndex === blockedReadIndex
          ) {
            await deferred.promise;
          }

          return originalGet(ref);
        },
      );

      const execution = harness.execute();

      try {
        await vi.waitFor(() => {
          expect(
            harness.get,
          ).toHaveBeenCalledTimes(
            blockedReadIndex + 1,
          );
        });

        harness.expectNoWrites();

        expect(
          harness.get,
        ).toHaveBeenCalledTimes(
          blockedReadIndex + 1,
        );
      } finally {
        deferred.resolve(undefined);

        await execution;
      }

      expect(harness.get).toHaveBeenCalledTimes(
        3,
      );

      expect(
        harness.create,
      ).toHaveBeenCalledTimes(2);

      expect(
        Math.max(
          ...harness.get.mock.invocationCallOrder,
        ),
      ).toBeLessThan(
        Math.min(
          ...harness.create.mock.invocationCallOrder,
        ),
      );
    },
  );

  it("does not stage writes while the reservation holder read is pending", async () => {
    const harness = createHarness();

    const occupied =
      queueOccupiedSubcategoryReservation(
        harness,
      );

    const deferred =
      createSubcategoryDeferred<void>();

    /*
     * Replace the queued implementations so that
     * the holder read can be independently gated.
     */

    harness.get.mockReset();

    const snapshots = [
      {
        path: harness.parentPath,
        document: harness.parent.document,
      },
      {
        path: harness.domainPath,
        document: harness.domain.document,
      },
      {
        path: harness.reservationPath,
        document: occupied.reservationDocument,
      },
      {
        path: occupied.holderPath,
        document: occupied.holderDocument,
      },
      {
        path: occupied.holderParentPath,
        document: occupied.holderParentDocument,
      },
      {
        path: occupied.holderDomainPath,
        document: occupied.holderDomainDocument,
      },
    ];

    let index = 0;

    harness.get.mockImplementation(
      async (ref: DocumentReference) => {
        const currentIndex = index++;

        const snapshot =
          snapshots[currentIndex];

        expect(ref.path).toBe(snapshot.path);

        if (currentIndex === 3) {
          await deferred.promise;
        }

        return {
          id: ref.id,

          ref,

          exists: true,

          data: () =>
            structuredClone(snapshot.document),
        };
      },
    );

    const execution = harness.execute();

    const rejection = expect(
      execution,
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    try {
      await vi.waitFor(() => {
        expect(
          harness.get,
        ).toHaveBeenCalledTimes(4);
      });

      harness.expectNoWrites();
    } finally {
      deferred.resolve(undefined);

      await rejection;
    }

    expectSubcategoryReservationReadCount(
      harness,
      6,
    );
  });
});

/* =========================================================
   Reservation infrastructure failures
========================================================= */

describe("Subcategory reservation infrastructure failures", () => {
  it("propagates the original reservation read failure", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Reservation read unavailable",
    );

    queueHierarchySnapshot(
      harness,
      "category",
    );

    queueHierarchySnapshot(
      harness,
      "domain",
    );

    harness.get.mockRejectedValueOnce(
      failure,
    );

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expectSubcategoryReservationReadCount(
      harness,
      3,
    );
  });

  it.each([
    ["reservation holder", 3],
    ["holder parent category", 4],
    ["holder ancestor domain", 5],
  ] as const)(
    "propagates the original %s read failure",
    async (_label, failureIndex) => {
      const harness = createHarness();

      const occupied =
        queueOccupiedSubcategoryReservation(
          harness,
        );

      const failure = new Error(
        `Infrastructure failure at read ${failureIndex}`,
      );

      harness.get.mockReset();

      const snapshots = [
        {
          path: harness.parentPath,
          document: harness.parent.document,
        },
        {
          path: harness.domainPath,
          document: harness.domain.document,
        },
        {
          path: harness.reservationPath,
          document: occupied.reservationDocument,
        },
        {
          path: occupied.holderPath,
          document: occupied.holderDocument,
        },
        {
          path: occupied.holderParentPath,
          document: occupied.holderParentDocument,
        },
        {
          path: occupied.holderDomainPath,
          document: occupied.holderDomainDocument,
        },
      ];

      let index = 0;

      harness.get.mockImplementation(
        async (ref: DocumentReference) => {
          const currentIndex = index++;

          const snapshot =
            snapshots[currentIndex];

          expect(ref.path).toBe(snapshot.path);

          if (
            currentIndex === failureIndex
          ) {
            throw failure;
          }

          return {
            id: ref.id,

            ref,

            exists: true,

            data: () =>
              structuredClone(
                snapshot.document,
              ),
          };
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expectSubcategoryReservationReadCount(
        harness,
        failureIndex + 1,
      );
    },
  );
});

/* =========================================================
   Transaction write staging failures
========================================================= */

describe("Subcategory creation write staging failures", () => {
  it("propagates reservation creation staging failures", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Reservation staging failed",
    );

    harness.create.mockImplementationOnce(
      () => {
        throw failure;
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(
      harness.get,
    ).toHaveBeenCalledTimes(3);

    expect(
      harness.create,
    ).toHaveBeenCalledTimes(1);

    expect(
      harness.create.mock.calls[0][0].path,
    ).toBe(harness.reservationPath);

    expect(
      harness.set,
    ).not.toHaveBeenCalled();

    expect(
      harness.update,
    ).not.toHaveBeenCalled();

    expect(
      harness.remove,
    ).not.toHaveBeenCalled();
  });

  it("propagates entity creation staging failures", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Subcategory staging failed",
    );

    harness.create
      .mockImplementationOnce(
        () => harness.context.transaction,
      )
      .mockImplementationOnce(
        () => {
          throw failure;
        },
      );

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(
      harness.get,
    ).toHaveBeenCalledTimes(3);

    expect(
      harness.create.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.reservationPath,
      harness.entityPath,
    ]);

    expect(
      harness.set,
    ).not.toHaveBeenCalled();

    expect(
      harness.update,
    ).not.toHaveBeenCalled();

    expect(
      harness.remove,
    ).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Execution isolation
========================================================= */

describe("Subcategory creation execution isolation", () => {
  it("isolates independent successful executions", async () => {
    const first = createHarness({
      ...DEFAULT_PAYLOAD,

      name: "TypeScript",
    });

    const second = createHarness({
      ...DEFAULT_PAYLOAD,

      name: "JavaScript",
    });

    const results = await Promise.all([
      first.execute(),
      second.execute(),
    ]);

    expect(results).toStrictEqual([
      {
        entityId: ENTITY_ID,
        version: 1,
        changed: true,
      },
      {
        entityId: ENTITY_ID,
        version: 1,
        changed: true,
      },
    ]);

    expect(
      first.create.mock.calls[1][1].name,
    ).toBe("TypeScript");

    expect(
      second.create.mock.calls[1][1].name,
    ).toBe("JavaScript");

    expect(
      first.reservationId,
    ).not.toBe(second.reservationId);

    expect(
      first.create,
    ).toHaveBeenCalledTimes(2);

    expect(
      second.create,
    ).toHaveBeenCalledTimes(2);
  });

  it("isolates independent parent category scopes", async () => {
    const first = createHarness();

    const second = createHarness({
      ...DEFAULT_PAYLOAD,

      categoryId: "another-category",
    });

    await Promise.all([
      first.execute(),
      second.execute(),
    ]);

    expect(
      first.create.mock.calls[1][1].categoryId,
    ).toBe(CATEGORY_ID);

    expect(
      second.create.mock.calls[1][1].categoryId,
    ).toBe("another-category");

    expect(
      first.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      first.parentPath,
      first.domainPath,
      first.reservationPath,
    ]);

    expect(
      second.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      second.parentPath,
      second.domainPath,
      second.reservationPath,
    ]);

    expect(
      first.reservationId,
    ).not.toBe(second.reservationId);
  });

  it("isolates independent ancestor domain resolution", async () => {
    const first = createHarness(
      {
        ...DEFAULT_PAYLOAD,

        categoryId: "first-category",
      },
      "first-domain",
    );

    const second = createHarness(
      {
        ...DEFAULT_PAYLOAD,

        categoryId: "second-category",
      },
      "second-domain",
    );

    await Promise.all([
      first.execute(),
      second.execute(),
    ]);

    expect(
      first.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      first.parentPath,
      first.domainPath,
      first.reservationPath,
    ]);

    expect(
      second.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      second.parentPath,
      second.domainPath,
      second.reservationPath,
    ]);

    expect(
      first.create.mock.calls[1][1],
    ).not.toHaveProperty("domainId");

    expect(
      second.create.mock.calls[1][1],
    ).not.toHaveProperty("domainId");
  });

  it("does not allow a naming conflict to contaminate an independent successful execution", async () => {
    const conflicting = createHarness();

    queueOccupiedSubcategoryReservation(
      conflicting,
    );

    const successful = createHarness({
      ...DEFAULT_PAYLOAD,

      name: "React",
    });

    await Promise.all([
      expect(
        conflicting.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      }),

      expect(
        successful.execute(),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 1,
        changed: true,
      }),
    ]);

    conflicting.expectNoWrites();

    expect(
      successful.create,
    ).toHaveBeenCalledTimes(2);

    expect(
      successful.create.mock.calls[1][1].name,
    ).toBe("React");
  });

  it("does not allow corrupted hierarchy state to contaminate an independent successful execution", async () => {
    const corrupted = createHarness();

    queueHierarchySnapshot(
      corrupted,
      "category",
      {
        changes: {
          userId: "another-user",
        },
      },
    );

    const successful = createHarness();

    await Promise.all([
      expect(
        corrupted.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      }),

      expect(
        successful.execute(),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 1,
        changed: true,
      }),
    ]);

    corrupted.expectNoWrites();

    expect(
      successful.create,
    ).toHaveBeenCalledTimes(2);
  });

  it("does not retain failure state between sequential executions", async () => {
    const failed = createHarness();

    queueOccupiedSubcategoryReservation(
      failed,
    );

    await expect(
      failed.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    failed.expectNoWrites();

    const successful = createHarness();

    await expect(
      successful.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: true,
    });

    expect(
      successful.create,
    ).toHaveBeenCalledTimes(2);
  });
});

/* =========================================================
   Deterministic handler execution
========================================================= */

describe("Subcategory creation deterministic execution", () => {
  it("produces identical results for identical execution inputs", async () => {
    const first = createHarness();

    const second = createHarness();

    const firstResult =
      await first.execute();

    const secondResult =
      await second.execute();

    expect(firstResult).toStrictEqual(
      secondResult,
    );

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
  });

  it("does not mutate authoritative hierarchy fixtures", async () => {
    const harness = createHarness();

    const originalParent =
      structuredClone(harness.parent.document);

    const originalDomain =
      structuredClone(harness.domain.document);

    await harness.execute();

    expect(
      harness.parent.document,
    ).toStrictEqual(originalParent);

    expect(
      harness.domain.document,
    ).toStrictEqual(originalDomain);
  });

  it("does not mutate the occupied reservation fixtures", async () => {
    const harness = createHarness();

    const occupied =
      queueOccupiedSubcategoryReservation(
        harness,
      );

    const original =
      structuredClone(occupied);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(occupied).toStrictEqual(original);

    harness.expectNoWrites();
  });
});
