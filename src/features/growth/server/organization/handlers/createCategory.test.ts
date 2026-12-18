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
  handleGrowthCreateCategory,
} from "./createCategory";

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

const DOMAIN_ID = "parent-domain-001";

const ENTITY_ID = "generated-category-001";

const OPERATION_ID = "operation-001";

const TIMESTAMP = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.createCategory" as const;

type ExecutionContext =
  GrowthOrganizationExecutionContext<
    typeof OPERATION
  >;

type Payload =
  ExecutionContext["request"]["payload"];

const DEFAULT_PAYLOAD: Payload = {
  domainId: DOMAIN_ID,
  name: "Software development",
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
   Category creation harness
========================================================= */

function createHarness(
  payload: Payload = DEFAULT_PAYLOAD,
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

  const parent =
    createGrowthDomainCandidate(
      {
        userId: USER_ID,

        generatedEntityId: payload.domainId,

        timestamp: TIMESTAMP,
      },
      {
        name: "Professional development",

        order: 0,
      },
    );

  const constructed =
    createGrowthCategoryCandidate(
      context,
      payload,
    );

  const identity =
    deriveGrowthEntityReservationIdentity({
      kind: "category",

      entity: constructed.entity,
    });

  const reservationId =
    deriveGrowthOrganizationNameReservationId(
      identity,
    );

  const parentPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_DOMAINS,
    payload.domainId,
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
          id: payload.domainId,

          exists: true,

          ref,

          data: () =>
            structuredClone(parent.document),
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
    return handleGrowthCreateCategory(context);
  }

  return {
    context,
    parent,
    constructed,
    identity,
    reservationId,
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
   Successful category creation
========================================================= */

describe("Category creation handler", () => {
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
     Canonical category persistence
  ======================================================= */

  describe("canonical category persistence", () => {
    it("persists the exact canonical category document", async () => {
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
      ["kind", "category"],
      ["domainId", DOMAIN_ID],
      ["version", 1],
      ["createdAt", TIMESTAMP],
      ["updatedAt", TIMESTAMP],
      ["name", "Software development"],
      ["normalizedName", "software development"],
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

    it("creates an active category", async () => {
      const harness = createHarness();

      await harness.execute();

      const document =
        harness.create.mock.calls[1][1];

      expect(document).not.toHaveProperty(
        "archivedAt",
      );
    });

    it("does not persist a subcategory parent field", async () => {
      const harness = createHarness();

      await harness.execute();

      const document =
        harness.create.mock.calls[1][1];

      expect(document).not.toHaveProperty(
        "categoryId",
      );
    });

    it("does not modify the parent domain", async () => {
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
  });

  /* =======================================================
     Presentation field persistence
  ======================================================= */

  describe("presentation fields", () => {
    it.each([
      "Frontend development",
      "Backend development",
      "SOFTWARE DEVELOPMENT",
      "Software Development",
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
      "preserves category order %i",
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

        description: "Technical learning and practice",
      });

      await harness.execute();

      expect(
        harness.create.mock.calls[1][1],
      ).toMatchObject({
        description:
          "Technical learning and practice",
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
     Parent and reservation sequencing
  ======================================================= */

  describe("authoritative persistence sequencing", () => {
    it("reads the parent before the reservation", async () => {
      const harness = createHarness();

      await harness.execute();

      expect(
        harness.get.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual([
        harness.parentPath,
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

    it("creates the reservation before the category", async () => {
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

    it("derives different reservation identifiers for different parents", async () => {
      const first = createHarness();

      const second = createHarness({
        ...DEFAULT_PAYLOAD,

        domainId: "parent-domain-002",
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

        name: "SOFTWARE DEVELOPMENT",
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
   Parent validation and hierarchy integrity
========================================================= */

type CategoryHarness =
  ReturnType<typeof createHarness>;

interface ParentSnapshotOptions {
  readonly missing?: boolean;

  readonly changes?: Record<string, unknown>;
}

function queueParentSnapshot(
  harness: CategoryHarness,
  options: ParentSnapshotOptions = {},
) {
  const document = {
    ...structuredClone(harness.parent.document),

    ...options.changes,
  };

  harness.get.mockImplementationOnce(
    async (ref: DocumentReference) => {
      expect(ref.path).toBe(
        harness.parentPath,
      );

      return {
        id: harness.context.request.payload.domainId,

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

function expectOnlyParentRead(
  harness: CategoryHarness,
) {
  expect(harness.get).toHaveBeenCalledTimes(1);

  expect(
    harness.get.mock.calls[0][0].path,
  ).toBe(harness.parentPath);

  harness.expectNoWrites();
}

/* =========================================================
   Valid parent references
========================================================= */

describe("Category creation parent validation", () => {
  describe("available parent domains", () => {
    it.each([
      "parent-domain-001",
      "parent-domain-002",
      "another-domain",
      "professional-development",
      "personal-development",
    ])(
      "accepts available parent %s",
      async (domainId) => {
        const harness = createHarness({
          ...DEFAULT_PAYLOAD,
          domainId,
        });

        await expect(
          harness.execute(),
        ).resolves.toStrictEqual({
          entityId: ENTITY_ID,
          version: 1,
          changed: true,
        });

        expect(
          harness.create.mock.calls[1][1].domainId,
        ).toBe(domainId);

        expect(
          harness.get.mock.calls[0][0].path,
        ).toBe(harness.parentPath);
      },
    );

    it.each([1, 2, 5, 25])(
      "accepts an active parent at version %i",
      async (version) => {
        const harness = createHarness();

        queueParentSnapshot(harness, {
          changes: {
            version,
          },
        });

        await expect(
          harness.execute(),
        ).resolves.toStrictEqual({
          entityId: ENTITY_ID,
          version: 1,
          changed: true,
        });

        expect(
          harness.create.mock.calls[1][1].version,
        ).toBe(1);
      },
    );

    it("does not require the parent to share the category name", async () => {
      const harness = createHarness();

      queueParentSnapshot(harness, {
        changes: {
          name: "Independent parent",
          normalizedName: "independent parent",
        },
      });

      await expect(
        harness.execute(),
      ).resolves.toMatchObject({
        changed: true,
      });
    });

    it("does not inherit presentation fields from the parent", async () => {
      const harness = createHarness();

      queueParentSnapshot(harness, {
        changes: {
          description: "Parent description",
          color: "#123456",
          order: 25,
        },
      });

      await harness.execute();

      const category =
        harness.create.mock.calls[1][1];

      expect(category.order).toBe(0);

      expect(category).not.toHaveProperty(
        "description",
      );

      expect(category).not.toHaveProperty(
        "color",
      );
    });
  });

  /* =======================================================
     Missing parent references
  ======================================================= */

  describe("missing parent domains", () => {
    it.each([
      "parent-domain-001",
      "missing-domain",
      "another-missing-domain",
    ])(
      "rejects missing parent %s",
      async (domainId) => {
        const harness = createHarness({
          ...DEFAULT_PAYLOAD,
          domainId,
        });

        queueParentSnapshot(harness, {
          missing: true,
        });

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "REFERENCE_NOT_FOUND",
        });

        expectOnlyParentRead(harness);
      },
    );

    it("does not read the name reservation when the parent is missing", async () => {
      const harness = createHarness();

      queueParentSnapshot(harness, {
        missing: true,
      });

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(
        harness.get.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).not.toContain(
        harness.reservationPath,
      );

      harness.expectNoWrites();
    });
  });

  /* =======================================================
     Archived parent references
  ======================================================= */

  describe("archived parent domains", () => {
    it.each([1, 2, 5, 25])(
      "rejects an archived parent at version %i",
      async (version) => {
        const harness = createHarness();

        queueParentSnapshot(harness, {
          changes: {
            archivedAt: TIMESTAMP,
            version,
          },
        });

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "REFERENCE_ARCHIVED",
        });

        expectOnlyParentRead(harness);
      },
    );

    it("rejects an archived parent regardless of category presentation fields", async () => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,

        name: "Independent category",

        description: "Category description",

        color: "#123456",

        order: 10,
      });

      queueParentSnapshot(harness, {
        changes: {
          archivedAt: TIMESTAMP,
        },
      });

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      expectOnlyParentRead(harness);
    });

    it("rejects an archived parent before checking reservation availability", async () => {
      const harness = createHarness();

      queueParentSnapshot(harness, {
        changes: {
          archivedAt: TIMESTAMP,
        },
      });

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_ARCHIVED",
      });

      expectOnlyParentRead(harness);
    });
  });

  /* =======================================================
     Parent ownership and document integrity
  ======================================================= */

  describe("corrupted parent documents", () => {
    const corruptions: Array<
      [string, Record<string, unknown>]
    > = [
      [
        "incorrect document identifier",
        { id: "unrelated-domain" },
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
        "incorrect subcategory kind",
        { kind: "subcategory" },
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
        "unexpected category parent",
        { domainId: "unrelated-domain" },
      ],
      [
        "unexpected subcategory parent",
        { categoryId: "unrelated-category" },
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

    it.each(corruptions)(
      "rejects parent corruption: %s",
      async (_label, changes) => {
        const harness = createHarness();

        queueParentSnapshot(harness, {
          changes,
        });

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "INTEGRITY_ERROR",
        });

        expectOnlyParentRead(harness);
      },
    );

    it("rejects a parent owned by another user even when its identifier matches", async () => {
      const harness = createHarness();

      queueParentSnapshot(harness, {
        changes: {
          id: DOMAIN_ID,
          userId: "another-user",
        },
      });

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectOnlyParentRead(harness);
    });

    it("prioritizes corrupted parent integrity over archival availability", async () => {
      const harness = createHarness();

      queueParentSnapshot(harness, {
        changes: {
          userId: "another-user",
          archivedAt: TIMESTAMP,
        },
      });

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectOnlyParentRead(harness);
    });
  });

  /* =======================================================
     Invalid construction before authoritative reads
  ======================================================= */

  describe("construction failures before parent resolution", () => {
    it("rejects a generated identifier matching the parent identifier", async () => {
      const harness = createHarness();

      const context: ExecutionContext = {
        ...harness.context,

        generatedEntityId: DOMAIN_ID,
      };

      await expect(
        handleGrowthCreateCategory(context),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.get).not.toHaveBeenCalled();

      harness.expectNoWrites();
    });

    const invalidPayloads: Array<
      [string, Record<string, unknown>]
    > = [
      [
        "empty parent identifier",
        { domainId: "" },
      ],
      [
        "null parent identifier",
        { domainId: null },
      ],
      [
        "undefined parent identifier",
        { domainId: undefined },
      ],
      [
        "numeric parent identifier",
        { domainId: 123 },
      ],
      [
        "empty category name",
        { name: "" },
      ],
      [
        "negative order",
        { order: -1 },
      ],
      [
        "unexpected payload field",
        { unexpectedField: true },
      ],
    ];

    it.each(invalidPayloads)(
      "rejects invalid payload before parent resolution: %s",
      async (_label, changes) => {
        const harness = createHarness();

        const context: ExecutionContext = {
          ...harness.context,

          request: {
            ...harness.context.request,

            payload: {
              ...harness.context.request.payload,
              ...changes,
            } as Payload,
          },
        };

        await expect(
          handleGrowthCreateCategory(context),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(harness.get).not.toHaveBeenCalled();

        harness.expectNoWrites();
      },
    );
  });

  /* =======================================================
     Parent infrastructure failures
  ======================================================= */

  describe("parent read failures", () => {
    it.each([
      "Firestore unavailable",
      "Transaction interrupted",
      "Parent read failed",
    ])(
      "propagates the original infrastructure error: %s",
      async (message) => {
        const harness = createHarness();

        const failure = new Error(message);

        harness.get.mockRejectedValueOnce(
          failure,
        );

        await expect(
          harness.execute(),
        ).rejects.toBe(failure);

        expectOnlyParentRead(harness);
      },
    );

    it("preserves the original request following parent validation failure", async () => {
      const harness = createHarness();

      const original =
        structuredClone(harness.context.request);

      queueParentSnapshot(harness, {
        missing: true,
      });

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "REFERENCE_NOT_FOUND",
      });

      expect(
        harness.context.request,
      ).toStrictEqual(original);

      expectOnlyParentRead(harness);
    });
  });
});

/* =========================================================
   Category reservation holder fixtures
========================================================= */

interface OccupiedCategoryReservationOptions {
  readonly holderId?: string;

  readonly holderName?: string;

  readonly holderDomainId?: string;

  readonly archived?: boolean;

  readonly missingHolder?: boolean;

  readonly missingHolderParent?: boolean;

  readonly reservationChanges?: Record<string, unknown>;

  readonly holderChanges?: Record<string, unknown>;

  readonly holderParentChanges?: Record<string, unknown>;
}

function queueOccupiedCategoryReservation(
  harness: CategoryHarness,
  options: OccupiedCategoryReservationOptions = {},
) {
  const holderId =
    options.holderId ?? "existing-category-001";

  const holderDomainId =
    options.holderDomainId ??
    harness.context.request.payload.domainId;

  const holder =
    createGrowthCategoryCandidate(
      {
        userId: USER_ID,

        generatedEntityId: holderId,

        timestamp: TIMESTAMP,
      },
      {
        ...harness.context.request.payload,

        domainId: holderDomainId,

        name:
          options.holderName ??
          harness.context.request.payload.name,
      },
    );

  const holderPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_CATEGORIES,
    holderId,
  ].join("/");

  const holderParent =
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

  const holderParentPath = [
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

  queueParentSnapshot(harness);

  harness.get.mockImplementationOnce(
    async (ref: DocumentReference) => {
      expect(ref.path).toBe(
        harness.reservationPath,
      );

      return {
        id: harness.reservationId,

        exists: true,

        ref,

        data: () =>
          structuredClone(reservationDocument),
      };
    },
  );

  harness.get.mockImplementationOnce(
    async (ref: DocumentReference) => {
      expect(ref.path).toBe(holderPath);

      return {
        id: holderId,

        exists: !options.missingHolder,

        ref,

        data: () =>
          options.missingHolder
            ? undefined
            : structuredClone(holderDocument),
      };
    },
  );

  harness.get.mockImplementationOnce(
    async (ref: DocumentReference) => {
      expect(ref.path).toBe(holderParentPath);

      return {
        id: holderDomainId,

        exists: !options.missingHolderParent,

        ref,

        data: () =>
          options.missingHolderParent
            ? undefined
            : structuredClone(holderParentDocument),
      };
    },
  );

  return {
    holderId,
    holderPath,
    holderParentPath,
    reservationDocument,
    holderDocument,
    holderParentDocument,
  };
}

function expectReservationReadCount(
  harness: CategoryHarness,
  count: number,
) {
  expect(harness.get).toHaveBeenCalledTimes(count);

  expect(
    harness.get.mock.calls[0][0].path,
  ).toBe(harness.parentPath);

  expect(
    harness.get.mock.calls[1][0].path,
  ).toBe(harness.reservationPath);

  harness.expectNoWrites();
}

/* =========================================================
   Legitimate category naming conflicts
========================================================= */

describe("Category creation name reservations", () => {
  describe("legitimate naming conflicts", () => {
    it("rejects a name held by an active category", async () => {
      const harness = createHarness();

      queueOccupiedCategoryReservation(harness);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expectReservationReadCount(harness, 4);
    });

    it("rejects a name held by an archived category", async () => {
      const harness = createHarness();

      queueOccupiedCategoryReservation(harness, {
        archived: true,
      });

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expectReservationReadCount(harness, 4);
    });

    it.each([
      "SOFTWARE DEVELOPMENT",
      "Software Development",
      "software development",
      "sOfTwArE dEvElOpMeNt",
    ])(
      "rejects a case-equivalent holder name: %s",
      async (holderName) => {
        const harness = createHarness();

        queueOccupiedCategoryReservation(harness, {
          holderName,
        });

        await expect(
          harness.execute(),
        ).rejects.toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expectReservationReadCount(harness, 4);
      },
    );

    it("resolves the complete holder hierarchy before rejecting a duplicate", async () => {
      const harness = createHarness();

      const occupied =
        queueOccupiedCategoryReservation(harness);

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
        harness.reservationPath,
        occupied.holderPath,
        occupied.holderParentPath,
      ]);

      harness.expectNoWrites();
    });

    it("preserves the original request following a naming conflict", async () => {
      const harness = createHarness();

      const original =
        structuredClone(harness.context.request);

      queueOccupiedCategoryReservation(harness);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(
        harness.context.request,
      ).toStrictEqual(original);

      expectReservationReadCount(harness, 4);
    });
  });
});

/* =========================================================
   Category reservation holder integrity
========================================================= */

describe("Category reservation holder integrity", () => {
  it("rejects a reservation with a missing category holder", async () => {
    const harness = createHarness();

    queueOccupiedCategoryReservation(harness, {
      missingHolder: true,
    });

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectReservationReadCount(harness, 3);
  });

  it("rejects a holder with an unrelated canonical name", async () => {
    const harness = createHarness();

    queueOccupiedCategoryReservation(harness, {
      holderName: "Unrelated category",
    });

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectReservationReadCount(harness, 4);
  });

  it("rejects a holder belonging to a different domain", async () => {
    const harness = createHarness();

    queueOccupiedCategoryReservation(harness, {
      holderDomainId: "another-domain",
    });

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectReservationReadCount(harness, 4);
  });

  it("rejects a holder referencing a missing persisted parent", async () => {
    const harness = createHarness();

    queueOccupiedCategoryReservation(harness, {
      holderDomainId: "missing-domain",

      missingHolderParent: true,
    });

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectReservationReadCount(harness, 4);
  });

  it("rejects a reservation already owned by the generated entity", async () => {
    const harness = createHarness();

    queueOccupiedCategoryReservation(harness, {
      holderId: ENTITY_ID,
    });

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectReservationReadCount(harness, 4);
  });

  const holderCorruptions: Array<
    [string, Record<string, unknown>]
  > = [
    [
      "incorrect identifier",
      { id: "unrelated-category" },
    ],
    [
      "incorrect owner",
      { userId: "another-user" },
    ],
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
      "zero version",
      { version: 0 },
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
      "unexpected subcategory parent",
      { categoryId: "unrelated-category" },
    ],
    [
      "explicit undefined description",
      { description: undefined },
    ],
  ];

  it.each(holderCorruptions)(
    "rejects holder corruption: %s",
    async (_label, changes) => {
      const harness = createHarness();

      queueOccupiedCategoryReservation(harness, {
        holderChanges: changes,
      });

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectReservationReadCount(harness, 3);
    },
  );

  const parentCorruptions: Array<
    [string, Record<string, unknown>]
  > = [
    [
      "incorrect identifier",
      { id: "unrelated-domain" },
    ],
    [
      "incorrect owner",
      { userId: "another-user" },
    ],
    [
      "incorrect kind",
      { kind: "category" },
    ],
    [
      "zero version",
      { version: 0 },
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
      "invalid timestamp",
      { createdAt: "invalid" },
    ],
    [
      "unexpected field",
      { unexpectedField: true },
    ],
  ];

  it.each(parentCorruptions)(
    "rejects corrupted holder ancestor: %s",
    async (_label, changes) => {
      const harness = createHarness();

      queueOccupiedCategoryReservation(harness, {
        holderDomainId: "another-domain",

        holderParentChanges: changes,
      });

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectReservationReadCount(harness, 4);
    },
  );
});

/* =========================================================
   Category reservation document integrity
========================================================= */

describe("Category reservation document integrity", () => {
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
      "incorrect normalized name",
      { normalizedName: "unrelated name" },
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

      queueOccupiedCategoryReservation(harness, {
        reservationChanges: changes,
      });

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expectReservationReadCount(harness, 2);
    },
  );

  it("rejects a valid reservation scope belonging to another domain", async () => {
    const harness = createHarness();

    const other = createHarness({
      ...DEFAULT_PAYLOAD,

      domainId: "another-domain",
    });

    queueOccupiedCategoryReservation(harness, {
      reservationChanges: {
        scope: other.identity.scope,
      },
    });

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectReservationReadCount(harness, 2);
  });

  it("rejects a valid domain reservation scope for a category", async () => {
    const harness = createHarness();

    const domainIdentity =
      deriveGrowthEntityReservationIdentity({
        kind: "domain",

        entity: harness.parent.entity,
      });

    queueOccupiedCategoryReservation(harness, {
      reservationChanges: {
        scope: domainIdentity.scope,
      },
    });

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectReservationReadCount(harness, 2);
  });
});

/* =========================================================
   Reservation infrastructure failures
========================================================= */

describe("Category reservation infrastructure failures", () => {
  it("propagates a reservation read failure", async () => {
    const harness = createHarness();

    const failure =
      new Error("Reservation read failed");

    queueParentSnapshot(harness);

    harness.get.mockRejectedValueOnce(failure);

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expectReservationReadCount(harness, 2);
  });

  it("propagates a holder read failure", async () => {
    const harness = createHarness();

    const failure =
      new Error("Holder read failed");

    queueOccupiedCategoryReservation(harness);

    const implementations =
      harness.get.getMockImplementation();

    harness.get.mockReset();

    if (implementations) {
      harness.get.mockImplementation(
        implementations,
      );
    }

    queueParentSnapshot(harness);

    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => ({
        id: harness.reservationId,

        exists: true,

        ref,

        data: () => ({
          id: harness.reservationId,

          userId: USER_ID,

          entityId: "existing-category-001",

          scope: harness.identity.scope,

          normalizedName:
            harness.identity.normalizedName,

          createdAt: TIMESTAMP,
        }),
      }),
    );

    harness.get.mockRejectedValueOnce(failure);

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expectReservationReadCount(harness, 3);
  });
});

/* =========================================================
   Asynchronous transaction sequencing
========================================================= */

describe("Category creation transaction sequencing", () => {
  it("does not stage writes while the parent read is pending", async () => {
    const harness = createHarness();

    let release!: () => void;

    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => {
        expect(ref.path).toBe(harness.parentPath);

        await gate;

        return {
          id: DOMAIN_ID,
          exists: true,
          ref,
          data: () =>
            structuredClone(harness.parent.document),
        };
      },
    );

    const execution = harness.execute();

    try {
      expect(harness.get).toHaveBeenCalledTimes(1);

      harness.expectNoWrites();
    } finally {
      release();

      await execution;
    }

    expect(harness.get).toHaveBeenCalledTimes(2);

    expect(harness.create).toHaveBeenCalledTimes(2);
  });

  it("does not stage writes while the reservation read is pending", async () => {
    const harness = createHarness();

    let release!: () => void;

    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    queueParentSnapshot(harness);

    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => {
        expect(ref.path).toBe(
          harness.reservationPath,
        );

        await gate;

        return {
          id: harness.reservationId,
          exists: false,
          ref,
          data: () => undefined,
        };
      },
    );

    const execution = harness.execute();

    try {
      await vi.waitFor(() => {
        expect(harness.get).toHaveBeenCalledTimes(2);
      });

      harness.expectNoWrites();
    } finally {
      release();

      await execution;
    }

    expect(harness.create).toHaveBeenCalledTimes(2);
  });

  it("does not stage writes while an occupied reservation holder is pending", async () => {
    const harness = createHarness();

    let release!: () => void;

    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const holderId = "existing-category-001";

    const holder = createGrowthCategoryCandidate(
      {
        userId: USER_ID,
        generatedEntityId: holderId,
        timestamp: TIMESTAMP,
      },
      DEFAULT_PAYLOAD,
    );

    queueParentSnapshot(harness);

    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => ({
        id: harness.reservationId,
        exists: true,
        ref,
        data: () => ({
          id: harness.reservationId,
          userId: USER_ID,
          entityId: holderId,
          scope: harness.identity.scope,
          normalizedName:
            harness.identity.normalizedName,
          createdAt: TIMESTAMP,
        }),
      }),
    );

    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => {
        await gate;

        return {
          id: holderId,
          exists: true,
          ref,
          data: () =>
            structuredClone(holder.document),
        };
      },
    );

    queueParentSnapshot(harness);

    const execution = harness.execute();

    const outcome = expect(
      execution,
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    try {
      await vi.waitFor(() => {
        expect(harness.get).toHaveBeenCalledTimes(3);
      });

      harness.expectNoWrites();
    } finally {
      release();

      await outcome;
    }

    expectReservationReadCount(harness, 4);
  });

  it("does not stage writes while the holder ancestor read is pending", async () => {
    const harness = createHarness();

    let release!: () => void;

    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const holderId = "existing-category-001";

    const holder = createGrowthCategoryCandidate(
      {
        userId: USER_ID,
        generatedEntityId: holderId,
        timestamp: TIMESTAMP,
      },
      DEFAULT_PAYLOAD,
    );

    queueParentSnapshot(harness);

    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => ({
        id: harness.reservationId,
        exists: true,
        ref,
        data: () => ({
          id: harness.reservationId,
          userId: USER_ID,
          entityId: holderId,
          scope: harness.identity.scope,
          normalizedName:
            harness.identity.normalizedName,
          createdAt: TIMESTAMP,
        }),
      }),
    );

    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => ({
        id: holderId,
        exists: true,
        ref,
        data: () =>
          structuredClone(holder.document),
      }),
    );

    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => {
        expect(ref.path).toBe(harness.parentPath);

        await gate;

        return {
          id: DOMAIN_ID,
          exists: true,
          ref,
          data: () =>
            structuredClone(harness.parent.document),
        };
      },
    );

    const execution = harness.execute();

    const outcome = expect(
      execution,
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    try {
      await vi.waitFor(() => {
        expect(harness.get).toHaveBeenCalledTimes(4);
      });

      harness.expectNoWrites();
    } finally {
      release();

      await outcome;
    }

    expectReservationReadCount(harness, 4);
  });

  it("never performs a database read after staging its first write", async () => {
    const harness = createHarness();

    const originalGet =
      harness.get.getMockImplementation();

    if (!originalGet) {
      throw new Error("Missing read implementation.");
    }

    let writesStarted = false;

    harness.get.mockImplementation(
      async (ref: DocumentReference) => {
        if (writesStarted) {
          throw new Error(
            "Database read attempted after writes started.",
          );
        }

        return originalGet(ref);
      },
    );

    harness.create.mockImplementation(() => {
      writesStarted = true;
    });

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: true,
    });

    expect(harness.get).toHaveBeenCalledTimes(2);

    expect(harness.create).toHaveBeenCalledTimes(2);
  });

  it("returns success only after both creation writes are staged", async () => {
    const harness = createHarness();

    const events: string[] = [];

    harness.create.mockImplementation(
      (ref: DocumentReference) => {
        events.push(ref.path);
      },
    );

    const result = await harness.execute();

    events.push("result");

    expect(events).toStrictEqual([
      harness.reservationPath,
      harness.entityPath,
      "result",
    ]);

    expect(result).toStrictEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: true,
    });
  });
});

/* =========================================================
   Persistence failure propagation
========================================================= */

describe("Category creation persistence failures", () => {
  it.each([
    "Reservation write rejected",
    "Reservation identifier collision",
    "Transaction unavailable",
    "Reservation persistence interrupted",
  ])(
    "propagates reservation staging failure: %s",
    async (message) => {
      const harness = createHarness();

      const failure = new Error(message);

      harness.create.mockImplementationOnce(() => {
        throw failure;
      });

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.get).toHaveBeenCalledTimes(2);

      expect(harness.create).toHaveBeenCalledTimes(1);

      expect(
        harness.create.mock.calls[0][0].path,
      ).toBe(harness.reservationPath);

      expect(harness.set).not.toHaveBeenCalled();

      expect(harness.update).not.toHaveBeenCalled();

      expect(harness.remove).not.toHaveBeenCalled();
    },
  );

  it.each([
    "Category write rejected",
    "Category identifier collision",
    "Category persistence interrupted",
    "Transaction staging failed",
  ])(
    "propagates category staging failure: %s",
    async (message) => {
      const harness = createHarness();

      const failure = new Error(message);

      harness.create.mockImplementationOnce(
        () => undefined,
      );

      harness.create.mockImplementationOnce(() => {
        throw failure;
      });

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.get).toHaveBeenCalledTimes(2);

      expect(
        harness.create.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual([
        harness.reservationPath,
        harness.entityPath,
      ]);

      expect(harness.set).not.toHaveBeenCalled();

      expect(harness.update).not.toHaveBeenCalled();

      expect(harness.remove).not.toHaveBeenCalled();
    },
  );

  it("does not attempt compensating reservation deletion", async () => {
    const harness = createHarness();

    const failure =
      new Error("Category staging failed");

    harness.create.mockImplementationOnce(
      () => undefined,
    );

    harness.create.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.create).toHaveBeenCalledTimes(2);

    expect(harness.remove).not.toHaveBeenCalled();

    expect(harness.update).not.toHaveBeenCalled();

    expect(harness.set).not.toHaveBeenCalled();
  });

  it("does not independently retry a failed persistence operation", async () => {
    const harness = createHarness();

    const failure =
      new Error("Persistence interrupted");

    harness.create.mockImplementation(() => {
      throw failure;
    });

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.get).toHaveBeenCalledTimes(2);

    expect(harness.create).toHaveBeenCalledTimes(1);
  });

  it("preserves the request following persistence failure", async () => {
    const harness = createHarness();

    const original =
      structuredClone(harness.context.request);

    const failure =
      new Error("Persistence failed");

    harness.create.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(
      harness.context.request,
    ).toStrictEqual(original);
  });

  it("propagates a holder ancestor infrastructure failure", async () => {
    const harness = createHarness();

    const failure =
      new Error("Holder ancestor read failed");

    const holderId = "existing-category-001";

    const holder = createGrowthCategoryCandidate(
      {
        userId: USER_ID,
        generatedEntityId: holderId,
        timestamp: TIMESTAMP,
      },
      DEFAULT_PAYLOAD,
    );

    queueParentSnapshot(harness);

    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => ({
        id: harness.reservationId,
        exists: true,
        ref,
        data: () => ({
          id: harness.reservationId,
          userId: USER_ID,
          entityId: holderId,
          scope: harness.identity.scope,
          normalizedName:
            harness.identity.normalizedName,
          createdAt: TIMESTAMP,
        }),
      }),
    );

    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => ({
        id: holderId,
        exists: true,
        ref,
        data: () =>
          structuredClone(holder.document),
      }),
    );

    harness.get.mockRejectedValueOnce(failure);

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expectReservationReadCount(harness, 4);
  });
});

/* =========================================================
   Independent execution isolation
========================================================= */

describe("Category creation execution isolation", () => {
  it("keeps independent category execution contexts isolated", async () => {
    const first = createHarness();

    const second = createHarness({
      ...DEFAULT_PAYLOAD,
      domainId: "another-domain",
    });

    const results = await Promise.all([
      first.execute(),
      second.execute(),
    ]);

    for (const result of results) {
      expect(result).toStrictEqual({
        entityId: ENTITY_ID,
        version: 1,
        changed: true,
      });
    }

    expect(
      first.create.mock.calls[1][1].domainId,
    ).toBe(DOMAIN_ID);

    expect(
      second.create.mock.calls[1][1].domainId,
    ).toBe("another-domain");

    expect(first.reservationId).not.toBe(
      second.reservationId,
    );

    expect(first.create).toHaveBeenCalledTimes(2);

    expect(second.create).toHaveBeenCalledTimes(2);
  });

  it("isolates a missing parent failure from another execution", async () => {
    const first = createHarness();

    const second = createHarness({
      ...DEFAULT_PAYLOAD,
      domainId: "another-domain",
    });

    queueParentSnapshot(first, {
      missing: true,
    });

    const [failed, successful] =
      await Promise.allSettled([
        first.execute(),
        second.execute(),
      ]);

    expect(failed).toMatchObject({
      status: "rejected",
      reason: {
        code: "REFERENCE_NOT_FOUND",
      },
    });

    expect(successful).toStrictEqual({
      status: "fulfilled",
      value: {
        entityId: ENTITY_ID,
        version: 1,
        changed: true,
      },
    });

    expectOnlyParentRead(first);

    expect(second.create).toHaveBeenCalledTimes(2);
  });

  it("isolates an archived parent failure from another execution", async () => {
    const first = createHarness();

    const second = createHarness({
      ...DEFAULT_PAYLOAD,
      domainId: "another-domain",
    });

    queueParentSnapshot(first, {
      changes: {
        archivedAt: TIMESTAMP,
      },
    });

    const [failed, successful] =
      await Promise.allSettled([
        first.execute(),
        second.execute(),
      ]);

    expect(failed).toMatchObject({
      status: "rejected",
      reason: {
        code: "REFERENCE_ARCHIVED",
      },
    });

    expect(successful).toMatchObject({
      status: "fulfilled",
      value: {
        changed: true,
      },
    });

    expectOnlyParentRead(first);

    expect(second.create).toHaveBeenCalledTimes(2);
  });

  it("isolates a naming conflict from creation under another parent", async () => {
    const first = createHarness();

    const second = createHarness({
      ...DEFAULT_PAYLOAD,
      domainId: "another-domain",
    });

    queueOccupiedCategoryReservation(first);

    const [failed, successful] =
      await Promise.allSettled([
        first.execute(),
        second.execute(),
      ]);

    expect(failed).toMatchObject({
      status: "rejected",
      reason: {
        code: "VALIDATION_FAILED",
      },
    });

    expect(successful).toMatchObject({
      status: "fulfilled",
      value: {
        changed: true,
      },
    });

    expectReservationReadCount(first, 4);

    expect(second.create).toHaveBeenCalledTimes(2);
  });

  it("isolates a persistence failure from another execution", async () => {
    const first = createHarness();

    const second = createHarness({
      ...DEFAULT_PAYLOAD,
      domainId: "another-domain",
    });

    const failure =
      new Error("Isolated persistence failure");

    first.create.mockImplementationOnce(() => {
      throw failure;
    });

    const [failed, successful] =
      await Promise.allSettled([
        first.execute(),
        second.execute(),
      ]);

    expect(failed).toStrictEqual({
      status: "rejected",
      reason: failure,
    });

    expect(successful).toStrictEqual({
      status: "fulfilled",
      value: {
        entityId: ENTITY_ID,
        version: 1,
        changed: true,
      },
    });

    expect(first.create).toHaveBeenCalledTimes(1);

    expect(second.create).toHaveBeenCalledTimes(2);
  });

  it("allows a fresh execution after a previous parent read failure", async () => {
    const failed = createHarness();

    const failure =
      new Error("Temporary parent read failure");

    failed.get.mockRejectedValueOnce(failure);

    await expect(
      failed.execute(),
    ).rejects.toBe(failure);

    failed.expectNoWrites();

    const fresh = createHarness();

    await expect(
      fresh.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: true,
    });

    expect(fresh.get).toHaveBeenCalledTimes(2);

    expect(fresh.create).toHaveBeenCalledTimes(2);
  });
});
