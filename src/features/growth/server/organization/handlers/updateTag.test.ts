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

import {
  COLLECTIONS,
} from "@/config/database";

import type {
  GrowthOrganizationExecutionContext,
} from "../transactionContracts";

import {
  createGrowthTagCandidate,
} from "../entityConstruction";

import {
  deriveGrowthEntityReservationIdentity,
} from "../entityReservationIdentity";

import {
  deriveGrowthOrganizationNameReservationId,
} from "../nameReservationIdentity";

vi.mock("server-only", () => ({}));

import {
  handleGrowthUpdateTag,
} from "./updateTag";

/* =========================================================
   Shared constants
========================================================= */

const USER_ID = "user-001";

const ENTITY_ID = "tag-001";

const OPERATION_ID = "operation-001";

const CREATED_AT = "2026-12-13T12:00:00.000Z";

const UPDATED_AT = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.updateTag" as const;

type ExecutionContext =
  GrowthOrganizationExecutionContext<
    typeof OPERATION
  >;

type Payload =
  ExecutionContext["request"]["payload"];

type Changes = Payload["changes"];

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
   Authoritative stored tag fixture
========================================================= */

function createStoredTag() {
  return createGrowthTagCandidate(
    {
      userId: USER_ID,
      generatedEntityId: ENTITY_ID,
      timestamp: CREATED_AT,
    },
    {
      name: "Professional Development",
      description: "Original description",
      color: "#123456",
    },
  );
}

/* =========================================================
   Direct handler harness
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

    timestamp: UPDATED_AT,

    operationType: OPERATION,

    request: {
      operationId: OPERATION_ID,
      operationType: OPERATION,
      payload: structuredClone(payload),
    },

    database,

    transaction,
  };

  const stored = createStoredTag();

  const sourceIdentity =
    deriveGrowthEntityReservationIdentity({
      kind: "tag",
      entity: stored.entity,
    });

  const sourceId =
    deriveGrowthOrganizationNameReservationId(
      sourceIdentity,
    );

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

  const documents = new Map<string, unknown>([
    [entityPath, stored.document],
    [sourcePath, sourceReservation],
  ]);

  get.mockImplementation(
    async (ref: DocumentReference) => {
      const exists = documents.has(ref.path);

      return {
        id: ref.id,
        exists,
        ref,
        data: () =>
          exists
            ? structuredClone(documents.get(ref.path))
            : undefined,
      };
    },
  );

  function expectNoWrites() {
    expect(create).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  }

  function execute() {
    return handleGrowthUpdateTag(context);
  }

  return {
    context,
    stored,
    documents,
    entityPath,
    sourceIdentity,
    sourceId,
    sourcePath,
    sourceReservation,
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
   Successful operation result
========================================================= */

describe("Tag update handler result", () => {
  it("returns the exact successful update result", async () => {
    const harness = createHarness();

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });
  });

  it("returns the authoritative target identifier", async () => {
    const harness = createHarness();

    const result = await harness.execute();

    expect(result.entityId).toBe(ENTITY_ID);
  });

  it("advances the entity version exactly once", async () => {
    const harness = createHarness();

    const result = await harness.execute();

    expect(result.version).toBe(
      harness.stored.entity.version + 1,
    );
  });

  it("reports a meaningful update as changed", async () => {
    const harness = createHarness();

    const result = await harness.execute();

    expect(result.changed).toBe(true);
  });

  it("does not expose internal persistence data", async () => {
    const harness = createHarness();

    const result = await harness.execute();

    expect(Object.keys(result).sort()).toEqual([
      "changed",
      "entityId",
      "version",
    ]);
  });
});

/* =========================================================
   Canonical entity persistence
========================================================= */

describe("Tag update handler persistence", () => {
  it("stages exactly one entity replacement", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.set).toHaveBeenCalledTimes(1);
  });

  it("writes to the authenticated user's tag collection", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.set).toHaveBeenCalledWith(
      expect.objectContaining({
        id: ENTITY_ID,
        path: harness.entityPath,
      }),
      expect.anything(),
    );
  });

  it("persists the exact canonical updated document", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.set.mock.calls[0][1])
      .toStrictEqual({
        ...harness.stored.document,
        description: "Updated description",
        version: 2,
        updatedAt: UPDATED_AT,
      });
  });

  it("preserves the authoritative entity identifier", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.set.mock.calls[0][1].id)
      .toBe(ENTITY_ID);
  });

  it("preserves authoritative ownership", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.set.mock.calls[0][1].userId)
      .toBe(USER_ID);
  });

  it("preserves the original creation timestamp", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.set.mock.calls[0][1].createdAt)
      .toBe(CREATED_AT);
  });

  it("uses the trusted operation timestamp", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.set.mock.calls[0][1].updatedAt)
      .toBe(UPDATED_AT);
  });

  it.each([
    "kind",
    "order",
    "icon",
    "domainId",
    "categoryId",
  ])("does not persist unsupported tag field %s", async (field) => {
    const harness = createHarness();

    await harness.execute();

    expect(
      Object.hasOwn(
        harness.set.mock.calls[0][1],
        field,
      ),
    ).toBe(false);
  });

  it("preserves active lifecycle state", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      Object.hasOwn(
        harness.set.mock.calls[0][1],
        "archivedAt",
      ),
    ).toBe(false);
  });

  it("does not create additional documents", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.create).not.toHaveBeenCalled();
  });

  it("does not stage partial updates", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.update).not.toHaveBeenCalled();
  });

  it("does not delete existing documents", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.remove).not.toHaveBeenCalled();
  });

  it("does not mutate the supplied request", async () => {
    const harness = createHarness();

    const original = structuredClone(
      harness.context.request,
    );

    await harness.execute();

    expect(harness.context.request)
      .toStrictEqual(original);
  });

  it("does not mutate the stored document fixture", async () => {
    const harness = createHarness();

    const original = structuredClone(
      harness.stored.document,
    );

    await harness.execute();

    expect(harness.stored.document)
      .toStrictEqual(original);
  });

  it("does not mutate the existing reservation fixture", async () => {
    const harness = createHarness();

    const original = structuredClone(
      harness.sourceReservation,
    );

    await harness.execute();

    expect(harness.sourceReservation)
      .toStrictEqual(original);
  });
});

describe("Tag update handler presentation fields", () => {
  const cases: Array<{
    label: string;
    changes: Changes;
    expected: Record<string, unknown>;
  }> = [
    {
      label: "description",
      changes: {
        description: "New description",
      },
      expected: {
        description: "New description",
        color: "#123456",
      },
    },
    {
      label: "color",
      changes: {
        color: "#654321",
      },
      expected: {
        description: "Original description",
        color: "#654321",
      },
    },
    {
      label: "multiple presentation fields",
      changes: {
        description: "New description",
        color: "#654321",
      },
      expected: {
        description: "New description",
        color: "#654321",
      },
    },
    {
      label: "display name with unchanged normalized identity",
      changes: {
        name: "PROFESSIONAL DEVELOPMENT",
      },
      expected: {
        name: "PROFESSIONAL DEVELOPMENT",
        normalizedName: "professional development",
      },
    },
  ];

  it.each(cases)(
    "persists $label",
    async ({ changes, expected }) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        changes,
      });

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

      expect(harness.set.mock.calls[0][1])
        .toEqual(
          expect.objectContaining(expected),
        );
    },
  );

  it.each(cases)(
    "preserves the existing reservation when updating $label",
    async ({ changes }) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        changes,
      });

      await harness.execute();

      expect(harness.create).not.toHaveBeenCalled();
      expect(harness.remove).not.toHaveBeenCalled();
      expect(harness.set).toHaveBeenCalledTimes(1);
    },
  );
});

/* =========================================================
   Authoritative read sequencing
========================================================= */

describe("Tag update handler authoritative reads", () => {
  it("loads the target tag before its reservation", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.entityPath,
      harness.sourcePath,
    ]);
  });

  it("performs exactly two reads for a non-identity update", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.get).toHaveBeenCalledTimes(2);
  });

  it("completes authoritative reads before staging writes", async () => {
    const harness = createHarness();

    await harness.execute();

    const reads =
      harness.get.mock.invocationCallOrder;

    const writes =
      harness.set.mock.invocationCallOrder;

    expect(Math.max(...reads))
      .toBeLessThan(Math.min(...writes));
  });

  it("loads the reservation from the authenticated user's collection", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.get).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        id: harness.sourceId,
        path: harness.sourcePath,
      }),
    );
  });
});

/* =========================================================
   Unchanged update behavior
========================================================= */

describe("Tag update handler no-op behavior", () => {
  const cases: Array<{
    label: string;
    changes: Changes;
  }> = [
    {
      label: "identical name",
      changes: {
        name: "Professional Development",
      },
    },
    {
      label: "identical description",
      changes: {
        description: "Original description",
      },
    },
    {
      label: "identical color",
      changes: {
        color: "#123456",
      },
    },
    {
      label: "all identical presentation fields",
      changes: {
        name: "Professional Development",
        description: "Original description",
        color: "#123456",
      },
    },
  ];

  it.each(cases)(
    "returns an unchanged result for $label",
    async ({ changes }) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        changes,
      });

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 1,
        changed: false,
      });
    },
  );

  it.each(cases)(
    "stages no writes for $label",
    async ({ changes }) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        changes,
      });

      await harness.execute();

      harness.expectNoWrites();
    },
  );

  it.each(cases)(
    "verifies reservation ownership for $label",
    async ({ changes }) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        changes,
      });

      await harness.execute();

      expect(
        harness.get.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual([
        harness.entityPath,
        harness.sourcePath,
      ]);
    },
  );

  it("preserves the original entity document", async () => {
    const harness = createHarness({
      ...DEFAULT_PAYLOAD,
      changes: {
        name: "Professional Development",
      },
    });

    const original = structuredClone(
      harness.documents.get(harness.entityPath),
    );

    await harness.execute();

    harness.expectNoWrites();

    expect(
      harness.documents.get(harness.entityPath),
    ).toStrictEqual(original);
  });

  it("preserves the original reservation document", async () => {
    const harness = createHarness({
      ...DEFAULT_PAYLOAD,
      changes: {
        description: "Original description",
      },
    });

    const original = structuredClone(
      harness.documents.get(harness.sourcePath),
    );

    await harness.execute();

    harness.expectNoWrites();

    expect(
      harness.documents.get(harness.sourcePath),
    ).toStrictEqual(original);
  });

  it("does not mutate the unchanged request", async () => {
    const harness = createHarness({
      ...DEFAULT_PAYLOAD,
      changes: {
        color: "#123456",
      },
    });

    const original = structuredClone(
      harness.context.request,
    );

    await harness.execute();

    expect(harness.context.request)
      .toStrictEqual(original);
  });
});

describe("Tag update handler optional field removal", () => {
  const cases: Array<{
    label: string;
    changes: Changes;
    removed: Array<"description" | "color">;
  }> = [
    {
      label: "description",
      changes: {
        description: null,
      },
      removed: ["description"],
    },
    {
      label: "color",
      changes: {
        color: null,
      },
      removed: ["color"],
    },
    {
      label: "description and color",
      changes: {
        description: null,
        color: null,
      },
      removed: ["description", "color"],
    },
  ];

  it.each(cases)(
    "reports removal of $label as changed",
    async ({ changes }) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        changes,
      });

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });
    },
  );

  it.each(cases)(
    "omits removed fields when removing $label",
    async ({ changes, removed }) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        changes,
      });

      await harness.execute();

      const document =
        harness.set.mock.calls[0][1];

      for (const field of removed) {
        expect(
          Object.hasOwn(document, field),
        ).toBe(false);
      }
    },
  );

  it.each(cases)(
    "persists the exact canonical document after removing $label",
    async ({ changes, removed }) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        changes,
      });

      await harness.execute();

      const expected: Record<string, unknown> = {
        ...harness.stored.document,
        version: 2,
        updatedAt: UPDATED_AT,
      };

      for (const field of removed) {
        delete expected[field];
      }

      expect(harness.set.mock.calls[0][1])
        .toStrictEqual(expected);
    },
  );

  it.each(cases)(
    "does not transfer reservations when removing $label",
    async ({ changes }) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        changes,
      });

      await harness.execute();

      expect(harness.set).toHaveBeenCalledTimes(1);
      expect(harness.create).not.toHaveBeenCalled();
      expect(harness.remove).not.toHaveBeenCalled();
      expect(harness.update).not.toHaveBeenCalled();
    },
  );

  it.each(cases)(
    "uses full document replacement when removing $label",
    async ({ changes }) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        changes,
      });

      await harness.execute();

      expect(harness.set.mock.calls[0])
        .toHaveLength(2);
    },
  );

  it.each(cases)(
    "performs exactly two authoritative reads when removing $label",
    async ({ changes }) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        changes,
      });

      await harness.execute();

      expect(
        harness.get.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual([
        harness.entityPath,
        harness.sourcePath,
      ]);
    },
  );
});

/* =========================================================
   Already absent optional fields
========================================================= */

describe("Tag update handler absent optional fields", () => {
  const cases: Array<{
    label: string;
    changes: Changes;
    absent: Array<"description" | "color">;
  }> = [
    {
      label: "absent description",
      changes: {
        description: null,
      },
      absent: ["description"],
    },
    {
      label: "absent color",
      changes: {
        color: null,
      },
      absent: ["color"],
    },
    {
      label: "both absent fields",
      changes: {
        description: null,
        color: null,
      },
      absent: ["description", "color"],
    },
  ];

  it.each(cases)(
    "treats removal of $label as unchanged",
    async ({ changes, absent }) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        changes,
      });

      const document: Record<string, unknown> = {
        ...harness.stored.document,
      };

      for (const field of absent) {
        delete document[field];
      }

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

      expect(harness.get).toHaveBeenCalledTimes(2);
    },
  );

  it("can add a previously absent description", async () => {
    const harness = createHarness({
      ...DEFAULT_PAYLOAD,
      changes: {
        description: "New description",
      },
    });

    const document: Record<string, unknown> = {
      ...harness.stored.document,
    };

    delete document.description;

    harness.documents.set(
      harness.entityPath,
      document,
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });

    expect(harness.set.mock.calls[0][1])
      .toStrictEqual({
        ...document,
        description: "New description",
        version: 2,
        updatedAt: UPDATED_AT,
      });
  });

  it("can add a previously absent color", async () => {
    const harness = createHarness({
      ...DEFAULT_PAYLOAD,
      changes: {
        color: "#654321",
      },
    });

    const document: Record<string, unknown> = {
      ...harness.stored.document,
    };

    delete document.color;

    harness.documents.set(
      harness.entityPath,
      document,
    );

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });

    expect(harness.set.mock.calls[0][1])
      .toStrictEqual({
        ...document,
        color: "#654321",
        version: 2,
        updatedAt: UPDATED_AT,
      });
  });
});

/* =========================================================
   Mixed changed and unchanged fields
========================================================= */

describe("Tag update handler mixed field changes", () => {
  it("advances the version once when only one supplied field changes", async () => {
    const harness = createHarness({
      ...DEFAULT_PAYLOAD,
      changes: {
        name: "Professional Development",
        description: "Updated description",
        color: "#123456",
      },
    });

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });

    expect(harness.set).toHaveBeenCalledTimes(1);

    expect(harness.set.mock.calls[0][1])
      .toStrictEqual({
        ...harness.stored.document,
        description: "Updated description",
        version: 2,
        updatedAt: UPDATED_AT,
      });
  });

  it("supports simultaneous removal and replacement", async () => {
    const harness = createHarness({
      ...DEFAULT_PAYLOAD,
      changes: {
        description: null,
        color: "#654321",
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
      color: "#654321",
      version: 2,
      updatedAt: UPDATED_AT,
    };

    delete expected.description;

    expect(harness.set.mock.calls[0][1])
      .toStrictEqual(expected);
  });

  it("preserves an omitted description", async () => {
    const harness = createHarness({
      ...DEFAULT_PAYLOAD,
      changes: {
        color: "#654321",
      },
    });

    await harness.execute();

    expect(harness.set.mock.calls[0][1].description)
      .toBe("Original description");
  });

  it("preserves an omitted color", async () => {
    const harness = createHarness({
      ...DEFAULT_PAYLOAD,
      changes: {
        description: "Updated description",
      },
    });

    await harness.execute();

    expect(harness.set.mock.calls[0][1].color)
      .toBe("#123456");
  });

  it("preserves an omitted optional field that was already absent", async () => {
    const harness = createHarness({
      ...DEFAULT_PAYLOAD,
      changes: {
        color: "#654321",
      },
    });

    const document: Record<string, unknown> = {
      ...harness.stored.document,
    };

    delete document.description;

    harness.documents.set(
      harness.entityPath,
      document,
    );

    await harness.execute();

    expect(
      Object.hasOwn(
        harness.set.mock.calls[0][1],
        "description",
      ),
    ).toBe(false);
  });

  it("advances metadata only once when multiple fields change", async () => {
    const harness = createHarness({
      ...DEFAULT_PAYLOAD,
      changes: {
        name: "PROFESSIONAL DEVELOPMENT",
        description: "Updated description",
        color: "#654321",
      },
    });

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });

    expect(harness.set).toHaveBeenCalledTimes(1);

    expect(harness.set.mock.calls[0][1])
      .toStrictEqual({
        ...harness.stored.document,
        name: "PROFESSIONAL DEVELOPMENT",
        description: "Updated description",
        color: "#654321",
        version: 2,
        updatedAt: UPDATED_AT,
      });

    expect(harness.create).not.toHaveBeenCalled();
    expect(harness.remove).not.toHaveBeenCalled();
  });
});

describe("Tag update handler missing target", () => {
  it("rejects a missing target tag", async () => {
    const harness = createHarness();

    harness.documents.delete(harness.entityPath);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    harness.expectNoWrites();
  });

  it("does not load reservations for a missing target", async () => {
    const harness = createHarness();

    harness.documents.delete(harness.entityPath);

    await expect(harness.execute()).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    expect(
      harness.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.entityPath,
    ]);
  });

  it("rejects a missing target even for an otherwise unchanged request", async () => {
    const harness = createHarness({
      ...DEFAULT_PAYLOAD,
      changes: {
        name: "Professional Development",
      },
    });

    harness.documents.delete(harness.entityPath);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    harness.expectNoWrites();

    expect(harness.get).toHaveBeenCalledTimes(1);
  });
});

/* =========================================================
   Stored target identity and canonical integrity
========================================================= */

describe("Tag update handler target integrity", () => {
  const cases: Array<{
    label: string;
    overrides: Record<string, unknown>;
  }> = [
    {
      label: "different entity identifier",
      overrides: {
        id: "different-tag",
      },
    },
    {
      label: "different owner",
      overrides: {
        userId: "different-user",
      },
    },
    {
      label: "invalid owner",
      overrides: {
        userId: "",
      },
    },
    {
      label: "invalid entity identifier",
      overrides: {
        id: "",
      },
    },
    {
      label: "unexpected category discriminator",
      overrides: {
        kind: "category",
      },
    },
    {
      label: "unknown entity discriminator",
      overrides: {
        kind: "unknown",
      },
    },
    {
      label: "invalid name",
      overrides: {
        name: "",
      },
    },
    {
      label: "inconsistent normalized name",
      overrides: {
        normalizedName: "unrelated name",
      },
    },
    {
      label: "invalid normalized name",
      overrides: {
        normalizedName: "",
      },
    },
    {
      label: "zero version",
      overrides: {
        version: 0,
      },
    },
    {
      label: "negative version",
      overrides: {
        version: -1,
      },
    },
    {
      label: "fractional version",
      overrides: {
        version: 1.5,
      },
    },
    {
      label: "string version",
      overrides: {
        version: "1",
      },
    },
    {
      label: "invalid creation timestamp",
      overrides: {
        createdAt: "invalid-timestamp",
      },
    },
    {
      label: "invalid update timestamp",
      overrides: {
        updatedAt: "invalid-timestamp",
      },
    },
    {
      label: "invalid archival timestamp",
      overrides: {
        archivedAt: "invalid-timestamp",
      },
    },
    {
      label: "invalid schema version",
      overrides: {
        schemaVersion: -1,
      },
    },
    {
      label: "unexpected order",
      overrides: {
        order: 4,
      },
    },
    {
      label: "unexpected fractional order",
      overrides: {
        order: 1.5,
      },
    },
    {
      label: "unexpected tag discriminator",
      overrides: {
        kind: "tag",
      },
    },
    {
      label: "unexpected icon",
      overrides: {
        icon: "book-open",
      },
    },
    {
      label: "unexpected domain identifier",
      overrides: {
        domainId: "domain-001",
      },
    },
    {
      label: "unexpected category identifier",
      overrides: {
        categoryId: "category-001",
      },
    },
    {
      label: "invalid color",
      overrides: {
        color: "not-a-color",
      },
    },
    {
      label: "invalid description type",
      overrides: {
        description: 123,
      },
    },
    {
      label: "unexpected persisted field",
      overrides: {
        unexpectedField: true,
      },
    },
  ];

  it.each(cases)(
    "rejects a target containing $label",
    async ({ overrides }) => {
      const harness = createHarness();

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          ...overrides,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();

      expect(harness.get).toHaveBeenCalledTimes(1);
    },
  );

  const requiredFields = [
    "id",
    "userId",
    "name",
    "normalizedName",
    "schemaVersion",
    "version",
    "createdAt",
    "updatedAt",
  ] as const;

  it.each(requiredFields)(
    "rejects a target missing required field %s",
    async (field) => {
      const harness = createHarness();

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
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();

      expect(harness.get).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    null,
    undefined,
    [],
    "invalid document",
    123,
    true,
  ])(
    "rejects malformed stored document %j",
    async (document) => {
      const harness = createHarness();

      harness.documents.set(
        harness.entityPath,
        document,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();

      expect(harness.get).toHaveBeenCalledTimes(1);
    },
  );

  it("rejects a snapshot identifier that disagrees with its reference", async () => {
    const harness = createHarness();

    harness.get.mockResolvedValueOnce({
      id: "different-tag",
      exists: true,
      data: () =>
        structuredClone(harness.stored.document),
    });

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();

    expect(harness.get).toHaveBeenCalledTimes(1);
  });
});

describe("Tag update handler lifecycle restrictions", () => {
  const ARCHIVED_AT =
    "2026-12-14T12:00:00.000Z";

  const cases: Array<{
    label: string;
    changes: Changes;
  }> = [
    {
      label: "description update",
      changes: {
        description: "Updated description",
      },
    },
    {
      label: "color update",
      changes: {
        color: "#654321",
      },
    },
    {
      label: "normalized name change",
      changes: {
        name: "Personal Development",
      },
    },
    {
      label: "display name change",
      changes: {
        name: "PROFESSIONAL DEVELOPMENT",
      },
    },
    {
      label: "optional field removal",
      changes: {
        description: null,
      },
    },
    {
      label: "otherwise unchanged request",
      changes: {
        name: "Professional Development",
      },
    },
  ];

  it.each(cases)(
    "rejects $label against an archived tag",
    async ({ changes }) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        expectedVersion: 2,
        changes,
      });

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          version: 2,
          updatedAt: ARCHIVED_AT,
          archivedAt: ARCHIVED_AT,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INVALID_TRANSITION",
      });

      harness.expectNoWrites();

      expect(
        harness.get.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual([
        harness.entityPath,
      ]);
    },
  );

  it("does not implicitly restore an archived tag", async () => {
    const harness = createHarness({
      ...DEFAULT_PAYLOAD,
      expectedVersion: 2,
    });

    const archivedDocument = {
      ...harness.stored.document,
      version: 2,
      updatedAt: ARCHIVED_AT,
      archivedAt: ARCHIVED_AT,
    };

    harness.documents.set(
      harness.entityPath,
      archivedDocument,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    harness.expectNoWrites();

    expect(
      harness.documents.get(harness.entityPath),
    ).toStrictEqual(archivedDocument);
  });
});

/* =========================================================
   Optimistic concurrency enforcement
========================================================= */

describe("Tag update handler optimistic concurrency", () => {
  const cases: Array<{
    label: string;
    storedVersion: number;
    expectedVersion: number;
    changes: Changes;
  }> = [
    {
      label: "stale description update",
      storedVersion: 2,
      expectedVersion: 1,
      changes: {
        description: "Updated description",
      },
    },
    {
      label: "stale normalized rename",
      storedVersion: 3,
      expectedVersion: 2,
      changes: {
        name: "Personal Development",
      },
    },
    {
      label: "stale optional field removal",
      storedVersion: 4,
      expectedVersion: 3,
      changes: {
        description: null,
      },
    },
    {
      label: "stale unchanged name",
      storedVersion: 2,
      expectedVersion: 1,
      changes: {
        name: "Professional Development",
      },
    },
    {
      label: "stale unchanged description",
      storedVersion: 2,
      expectedVersion: 1,
      changes: {
        description: "Original description",
      },
    },
    {
      label: "future expected version",
      storedVersion: 1,
      expectedVersion: 2,
      changes: {
        description: "Updated description",
      },
    },
    {
      label: "substantially stale expected version",
      storedVersion: 100,
      expectedVersion: 1,
      changes: {
        description: "Updated description",
      },
    },
  ];

  it.each(cases)(
    "rejects $label",
    async ({
      storedVersion,
      expectedVersion,
      changes,
    }) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        expectedVersion,
        changes,
      });

      harness.documents.set(
        harness.entityPath,
        {
          ...harness.stored.document,
          version: storedVersion,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VERSION_CONFLICT",
      });

      harness.expectNoWrites();

      expect(harness.get).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    2,
    5,
    10,
    100,
  ])(
    "advances matching stored version %i exactly once",
    async (version) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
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
        entityId: ENTITY_ID,
        version: version + 1,
        changed: true,
      });

      expect(harness.set).toHaveBeenCalledTimes(1);

      expect(harness.set.mock.calls[0][1].version)
        .toBe(version + 1);
    },
  );

  it.each([
    2,
    5,
    10,
    100,
  ])(
    "preserves matching stored version %i for an unchanged update",
    async (version) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        expectedVersion: version,
        changes: {
          description: "Original description",
        },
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
        entityId: ENTITY_ID,
        version,
        changed: false,
      });

      harness.expectNoWrites();

      expect(harness.get).toHaveBeenCalledTimes(2);
    },
  );
});

/* =========================================================
   Validation precedence
========================================================= */

describe("Tag update handler validation precedence", () => {
  it("rejects corrupted ownership before checking version", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        userId: "different-user",
        version: 2,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();

    expect(harness.get).toHaveBeenCalledTimes(1);
  });

  it("rejects corrupted identity before checking version", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        id: "different-tag",
        version: 2,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();

    expect(harness.get).toHaveBeenCalledTimes(1);
  });

  it("rejects stale versions before evaluating archived state", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        version: 2,
        updatedAt: "2026-12-14T12:00:00.000Z",
        archivedAt: "2026-12-14T12:00:00.000Z",
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    harness.expectNoWrites();

    expect(harness.get).toHaveBeenCalledTimes(1);
  });

  it("rejects corrupted target documents before checking reservations", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        normalizedName: "incorrect name",
      },
    );

    harness.documents.delete(harness.sourcePath);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();

    expect(
      harness.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.entityPath,
    ]);
  });

  it("rejects stale versions before checking missing reservations", async () => {
    const harness = createHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        version: 2,
      },
    );

    harness.documents.delete(harness.sourcePath);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    harness.expectNoWrites();

    expect(harness.get).toHaveBeenCalledTimes(1);
  });
});

const RENAMED_TAG = "Personal Development";

function createRenameHarness(
  name = RENAMED_TAG,
) {
  const harness = createHarness({
    ...DEFAULT_PAYLOAD,
    changes: {
      name,
    },
  });

  const destination = createGrowthTagCandidate(
    {
      userId: USER_ID,
      generatedEntityId: ENTITY_ID,
      timestamp: CREATED_AT,
    },
    {
      name,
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

  return {
    ...harness,
    destination,
    destinationIdentity,
    destinationId,
    destinationPath,
  };
}

/* =========================================================
   Successful normalized name transitions
========================================================= */

describe("Tag update handler normalized name transitions", () => {
  it("reports a normalized rename as changed", async () => {
    const harness = createRenameHarness();

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 2,
      changed: true,
    });
  });

  it("derives a different destination reservation identifier", () => {
    const harness = createRenameHarness();

    expect(harness.destinationId)
      .not.toBe(harness.sourceId);

    expect(harness.destinationPath)
      .not.toBe(harness.sourcePath);
  });

  it("loads the target, source and destination in order", async () => {
    const harness = createRenameHarness();

    await harness.execute();

    expect(
      harness.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.entityPath,
      harness.sourcePath,
      harness.destinationPath,
    ]);
  });

  it("acquires exactly one destination reservation", async () => {
    const harness = createRenameHarness();

    await harness.execute();

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.create.mock.calls[0][0].path)
      .toBe(harness.destinationPath);
  });

  it("persists the exact destination reservation", async () => {
    const harness = createRenameHarness();

    await harness.execute();

    expect(harness.create.mock.calls[0][1])
      .toStrictEqual({
        id: harness.destinationId,
        userId: USER_ID,
        entityId: ENTITY_ID,
        scope: harness.destinationIdentity.scope,
        normalizedName:
          harness.destinationIdentity.normalizedName,
        createdAt: UPDATED_AT,
      });
  });

  it("releases exactly one source reservation", async () => {
    const harness = createRenameHarness();

    await harness.execute();

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);

    expect(harness.remove.mock.calls[0][0].path)
      .toBe(harness.sourcePath);
  });

  it("persists exactly one updated entity", async () => {
    const harness = createRenameHarness();

    await harness.execute();

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.set.mock.calls[0][0].path)
      .toBe(harness.entityPath);
  });

  it("persists the canonical renamed tag", async () => {
    const harness = createRenameHarness();

    await harness.execute();

    expect(harness.set.mock.calls[0][1])
      .toStrictEqual({
        ...harness.stored.document,
        name: RENAMED_TAG,
        normalizedName:
          harness.destinationIdentity.normalizedName,
        version: 2,
        updatedAt: UPDATED_AT,
      });
  });

  it("does not perform partial document updates", async () => {
    const harness = createRenameHarness();

    await harness.execute();

    expect(harness.update)
      .not.toHaveBeenCalled();

    expect(harness.set.mock.calls[0])
      .toHaveLength(2);
  });

  it("completes all authoritative reads before staging writes", async () => {
    const harness = createRenameHarness();

    await harness.execute();

    const lastRead = Math.max(
      ...harness.get.mock.invocationCallOrder,
    );

    const firstWrite = Math.min(
      ...harness.create.mock.invocationCallOrder,
      ...harness.remove.mock.invocationCallOrder,
      ...harness.set.mock.invocationCallOrder,
    );

    expect(lastRead).toBeLessThan(firstWrite);
  });

  it("stages destination acquisition before source release", async () => {
    const harness = createRenameHarness();

    await harness.execute();

    expect(
      harness.create.mock.invocationCallOrder[0],
    ).toBeLessThan(
      harness.remove.mock.invocationCallOrder[0],
    );
  });

  it("stages the entity replacement after reservation transfer", async () => {
    const harness = createRenameHarness();

    await harness.execute();

    expect(
      harness.remove.mock.invocationCallOrder[0],
    ).toBeLessThan(
      harness.set.mock.invocationCallOrder[0],
    );
  });

  it("preserves the original creation timestamp", async () => {
    const harness = createRenameHarness();

    await harness.execute();

    expect(harness.set.mock.calls[0][1].createdAt)
      .toBe(CREATED_AT);
  });

  it("preserves the original entity identifier and owner", async () => {
    const harness = createRenameHarness();

    await harness.execute();

    expect(harness.set.mock.calls[0][1].id)
      .toBe(ENTITY_ID);

    expect(harness.set.mock.calls[0][1].userId)
      .toBe(USER_ID);
  });

  it("preserves the tag reservation namespace during rename", async () => {
    const harness = createRenameHarness();

    await harness.execute();

    expect(harness.sourceIdentity.scope)
      .toStrictEqual({
        kind: "tag",
      });

    expect(harness.destinationIdentity.scope)
      .toStrictEqual({
        kind: "tag",
      });

    expect(harness.create.mock.calls[0][1].scope)
      .toStrictEqual({
        kind: "tag",
      });

    expect(
      Object.hasOwn(
        harness.set.mock.calls[0][1],
        "kind",
      ),
    ).toBe(false);
  });

  it("does not mutate the source reservation fixture", async () => {
    const harness = createRenameHarness();

    const original = structuredClone(
      harness.sourceReservation,
    );

    await harness.execute();

    expect(harness.sourceReservation)
      .toStrictEqual(original);
  });

  it("does not mutate the original entity fixture", async () => {
    const harness = createRenameHarness();

    const original = structuredClone(
      harness.stored.document,
    );

    await harness.execute();

    expect(harness.stored.document)
      .toStrictEqual(original);
  });

  it("does not mutate the rename request", async () => {
    const harness = createRenameHarness();

    const original = structuredClone(
      harness.context.request,
    );

    await harness.execute();

    expect(harness.context.request)
      .toStrictEqual(original);
  });
});

/* =========================================================
   Alternative normalized name transitions
========================================================= */

describe("Tag update handler alternative renames", () => {
  it.each([
    "Learning",
    "Career Growth",
    "Creative Development",
    "PERSONAL DEVELOPMENT",
    "Long Term Development",
  ])(
    "transfers reservations correctly when renamed to %s",
    async (name) => {
      const harness = createRenameHarness(name);

      await expect(
        harness.execute(),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      });

      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(harness.remove)
        .toHaveBeenCalledTimes(1);

      expect(harness.set)
        .toHaveBeenCalledTimes(1);

      expect(harness.create.mock.calls[0][0].path)
        .toBe(harness.destinationPath);

      expect(harness.remove.mock.calls[0][0].path)
        .toBe(harness.sourcePath);

      expect(harness.set.mock.calls[0][1].name)
        .toBe(name);

      expect(
        harness.set.mock.calls[0][1].normalizedName,
      ).toBe(
        harness.destinationIdentity.normalizedName,
      );
    },
  );
});

describe("Tag update handler missing source reservation", () => {
  const cases: Array<{
    label: string;
    changes: Changes;
  }> = [
    {
      label: "description change",
      changes: {
        description: "Updated description",
      },
    },
    {
      label: "color change",
      changes: {
        color: "#654321",
      },
    },
    {
      label: "normalized rename",
      changes: {
        name: RENAMED_TAG,
      },
    },
    {
      label: "case-only rename",
      changes: {
        name: "PROFESSIONAL DEVELOPMENT",
      },
    },
    {
      label: "optional field removal",
      changes: {
        description: null,
      },
    },
    {
      label: "unchanged name",
      changes: {
        name: "Professional Development",
      },
    },
    {
      label: "unchanged description",
      changes: {
        description: "Original description",
      },
    },
  ];

  it.each(cases)(
    "rejects $label when the source reservation is missing",
    async ({ changes }) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        changes,
      });

      harness.documents.delete(harness.sourcePath);

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();

      expect(
        harness.get.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual([
        harness.entityPath,
        harness.sourcePath,
      ]);
    },
  );

  it("does not silently recreate a missing source reservation", async () => {
    const harness = createRenameHarness();

    harness.documents.delete(harness.sourcePath);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.create)
      .not.toHaveBeenCalled();

    expect(harness.documents.has(harness.sourcePath))
      .toBe(false);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Corrupted source reservation
========================================================= */

describe("Tag update handler source reservation integrity", () => {
  const cases: Array<{
    label: string;
    overrides: Record<string, unknown>;
  }> = [
    {
      label: "incorrect reservation identifier",
      overrides: {
        id: "different-reservation",
      },
    },
    {
      label: "incorrect owner",
      overrides: {
        userId: "different-user",
      },
    },
    {
      label: "incorrect holder",
      overrides: {
        entityId: "different-tag",
      },
    },
    {
      label: "invalid holder identifier",
      overrides: {
        entityId: "",
      },
    },
    {
      label: "incorrect normalized name",
      overrides: {
        normalizedName: "unrelated name",
      },
    },
    {
      label: "empty normalized name",
      overrides: {
        normalizedName: "",
      },
    },
    {
      label: "invalid creation timestamp",
      overrides: {
        createdAt: "invalid-timestamp",
      },
    },
    {
      label: "invalid scope",
      overrides: {
        scope: null,
      },
    },
    {
      label: "domain reservation scope",
      overrides: {
        scope: {
          kind: "domain",
        },
      },
    },
    {
      label: "category reservation scope",
      overrides: {
        scope: {
          kind: "category",
          domainId: "domain-001",
        },
      },
    },
    {
      label: "subcategory reservation scope",
      overrides: {
        scope: {
          kind: "subcategory",
          categoryId: "category-001",
        },
      },
    },
    {
      label: "unknown reservation scope",
      overrides: {
        scope: {
          kind: "unknown",
        },
      },
    },
    {
      label: "string reservation scope",
      overrides: {
        scope: "tag",
      },
    },
    {
      label: "tag scope containing a parent identifier",
      overrides: {
        scope: {
          kind: "tag",
          domainId: "domain-001",
        },
      },
    },
    {
      label: "unexpected persisted field",
      overrides: {
        unexpectedField: true,
      },
    },
  ];

  it.each(cases)(
    "rejects a rename with $label in the source reservation",
    async ({ overrides }) => {
      const harness = createRenameHarness();

      harness.documents.set(
        harness.sourcePath,
        {
          ...harness.sourceReservation,
          ...overrides,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();

      expect(
        harness.get.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual([
        harness.entityPath,
        harness.sourcePath,
      ]);
    },
  );

  it.each(cases)(
    "rejects an unchanged update with $label in the source reservation",
    async ({ overrides }) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        changes: {
          name: "Professional Development",
        },
      });

      harness.documents.set(
        harness.sourcePath,
        {
          ...harness.sourceReservation,
          ...overrides,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();

      expect(harness.get)
        .toHaveBeenCalledTimes(2);
    },
  );

  it.each([
    "id",
    "userId",
    "entityId",
    "scope",
    "normalizedName",
    "createdAt",
  ])(
    "rejects a source reservation missing %s",
    async (field) => {
      const harness = createRenameHarness();

      const reservation: Record<string, unknown> = {
        ...harness.sourceReservation,
      };

      delete reservation[field];

      harness.documents.set(
        harness.sourcePath,
        reservation,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();

      expect(harness.get)
        .toHaveBeenCalledTimes(2);
    },
  );

  it.each([
    null,
    undefined,
    [],
    {},
    "invalid reservation",
    123,
  ])(
    "rejects malformed source reservation %j",
    async (reservation) => {
      const harness = createRenameHarness();

      harness.documents.set(
        harness.sourcePath,
        reservation,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();

      expect(harness.get)
        .toHaveBeenCalledTimes(2);
    },
  );
});

const HOLDER_ID = "tag-002";

function createOccupiedDestinationHarness() {
  const harness = createRenameHarness();

  const holder = createGrowthTagCandidate(
    {
      userId: USER_ID,
      generatedEntityId: HOLDER_ID,
      timestamp: CREATED_AT,
    },
    {
      name: RENAMED_TAG,
      description: "Existing tag",
      color: "#654321",
    },
  );

  const holderPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_TAGS,
    HOLDER_ID,
  ].join("/");

  const destinationReservation = {
    id: harness.destinationId,
    userId: USER_ID,
    entityId: HOLDER_ID,
    scope: harness.destinationIdentity.scope,
    normalizedName:
      harness.destinationIdentity.normalizedName,
    createdAt: CREATED_AT,
  };

  harness.documents.set(
    holderPath,
    holder.document,
  );

  harness.documents.set(
    harness.destinationPath,
    destinationReservation,
  );

  return {
    ...harness,
    holder,
    holderPath,
    destinationReservation,
  };
}

/* =========================================================
   Corrupted destination reservations
========================================================= */

describe("Tag update handler destination reservation integrity", () => {
  const cases: Array<{
    label: string;
    overrides: Record<string, unknown>;
  }> = [
    {
      label: "incorrect reservation identifier",
      overrides: {
        id: "different-reservation",
      },
    },
    {
      label: "incorrect reservation owner",
      overrides: {
        userId: "different-user",
      },
    },
    {
      label: "invalid holder identifier",
      overrides: {
        entityId: "",
      },
    },
    {
      label: "invalid holder path",
      overrides: {
        entityId: "invalid/path",
      },
    },
    {
      label: "incorrect normalized name",
      overrides: {
        normalizedName: "unrelated name",
      },
    },
    {
      label: "empty normalized name",
      overrides: {
        normalizedName: "",
      },
    },
    {
      label: "invalid scope",
      overrides: {
        scope: null,
      },
    },
    {
      label: "invalid creation timestamp",
      overrides: {
        createdAt: "invalid-timestamp",
      },
    },
    {
      label: "domain reservation scope",
      overrides: {
        scope: {
          kind: "domain",
        },
      },
    },
    {
      label: "category reservation scope",
      overrides: {
        scope: {
          kind: "category",
          domainId: "domain-001",
        },
      },
    },
    {
      label: "subcategory reservation scope",
      overrides: {
        scope: {
          kind: "subcategory",
          categoryId: "category-001",
        },
      },
    },
    {
      label: "unknown reservation scope",
      overrides: {
        scope: {
          kind: "unknown",
        },
      },
    },
    {
      label: "string reservation scope",
      overrides: {
        scope: "tag",
      },
    },
    {
      label: "tag scope containing a parent identifier",
      overrides: {
        scope: {
          kind: "tag",
          domainId: "domain-001",
        },
      },
    },
    {
      label: "unexpected persisted field",
      overrides: {
        unexpectedField: true,
      },
    },
  ];

  it.each(cases)(
    "rejects a destination reservation containing $label",
    async ({ overrides }) => {
      const harness =
        createOccupiedDestinationHarness();

      harness.documents.set(
        harness.destinationPath,
        {
          ...harness.destinationReservation,
          ...overrides,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();

      expect(
        harness.get.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual([
        harness.entityPath,
        harness.sourcePath,
        harness.destinationPath,
      ]);
    },
  );

  it.each([
    "id",
    "userId",
    "entityId",
    "scope",
    "normalizedName",
    "createdAt",
  ])(
    "rejects a destination reservation missing %s",
    async (field) => {
      const harness =
        createOccupiedDestinationHarness();

      const reservation: Record<string, unknown> = {
        ...harness.destinationReservation,
      };

      delete reservation[field];

      harness.documents.set(
        harness.destinationPath,
        reservation,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();

      expect(harness.get)
        .toHaveBeenCalledTimes(3);
    },
  );

  it.each([
    null,
    undefined,
    [],
    {},
    "invalid reservation",
    123,
  ])(
    "rejects malformed destination reservation %j",
    async (reservation) => {
      const harness =
        createOccupiedDestinationHarness();

      harness.documents.set(
        harness.destinationPath,
        reservation,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();

      expect(harness.get)
        .toHaveBeenCalledTimes(3);
    },
  );
});

describe("Tag update handler missing destination holder", () => {
  it("rejects an orphaned destination reservation", async () => {
    const harness =
      createOccupiedDestinationHarness();

    harness.documents.delete(harness.holderPath);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();
  });

  it("loads the authoritative holder before rejecting an orphaned reservation", async () => {
    const harness =
      createOccupiedDestinationHarness();

    harness.documents.delete(harness.holderPath);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(
      harness.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.entityPath,
      harness.sourcePath,
      harness.destinationPath,
      harness.holderPath,
    ]);
  });

  it("does not automatically reclaim an orphaned reservation", async () => {
    const harness =
      createOccupiedDestinationHarness();

    harness.documents.delete(harness.holderPath);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();

    expect(
      harness.documents.get(
        harness.destinationPath,
      ),
    ).toStrictEqual(
      harness.destinationReservation,
    );
  });

  it("preserves the source reservation when the destination holder is missing", async () => {
    const harness =
      createOccupiedDestinationHarness();

    harness.documents.delete(harness.holderPath);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();

    expect(
      harness.documents.get(harness.sourcePath),
    ).toStrictEqual(
      harness.sourceReservation,
    );
  });
});

/* =========================================================
   Authoritative destination holder integrity
========================================================= */

describe("Tag update handler destination holder integrity", () => {
  const cases: Array<{
    label: string;
    overrides: Record<string, unknown>;
  }> = [
    {
      label: "incorrect entity identifier",
      overrides: {
        id: "different-holder",
      },
    },
    {
      label: "incorrect owner",
      overrides: {
        userId: "different-user",
      },
    },
    {
      label: "unexpected category discriminator",
      overrides: {
        kind: "category",
      },
    },
    {
      label: "unexpected tag discriminator",
      overrides: {
        kind: "tag",
      },
    },
    {
      label: "invalid name",
      overrides: {
        name: "",
      },
    },
    {
      label: "inconsistent normalized name",
      overrides: {
        normalizedName: "unrelated name",
      },
    },
    {
      label: "different canonical name",
      overrides: {
        name: "Different Tag",
        normalizedName: "different tag",
      },
    },
    {
      label: "invalid version",
      overrides: {
        version: 0,
      },
    },
    {
      label: "fractional version",
      overrides: {
        version: 1.5,
      },
    },
    {
      label: "invalid schema version",
      overrides: {
        schemaVersion: -1,
      },
    },
    {
      label: "invalid creation timestamp",
      overrides: {
        createdAt: "invalid-timestamp",
      },
    },
    {
      label: "invalid update timestamp",
      overrides: {
        updatedAt: "invalid-timestamp",
      },
    },
    {
      label: "invalid archival timestamp",
      overrides: {
        archivedAt: "invalid-timestamp",
      },
    },
    {
      label: "unsupported negative order",
      overrides: {
        order: -1,
      },
    },
    {
      label: "unsupported valid order",
      overrides: {
        order: 5,
      },
    },
    {
      label: "unsupported icon",
      overrides: {
        icon: "book-open",
      },
    },
    {
      label: "unsupported domain identifier",
      overrides: {
        domainId: "domain-001",
      },
    },
    {
      label: "unsupported category identifier",
      overrides: {
        categoryId: "category-001",
      },
    },
    {
      label: "invalid color",
      overrides: {
        color: "invalid-color",
      },
    },
    {
      label: "unexpected persisted field",
      overrides: {
        unexpectedField: true,
      },
    },
  ];

  it.each(cases)(
    "rejects a destination holder containing $label",
    async ({ overrides }) => {
      const harness =
        createOccupiedDestinationHarness();

      harness.documents.set(
        harness.holderPath,
        {
          ...harness.holder.document,
          ...overrides,
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();

      expect(
        harness.get.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual([
        harness.entityPath,
        harness.sourcePath,
        harness.destinationPath,
        harness.holderPath,
      ]);
    },
  );

  it.each([
    "id",
    "userId",
    "name",
    "normalizedName",
    "schemaVersion",
    "version",
    "createdAt",
    "updatedAt",
  ])(
    "rejects a destination holder missing %s",
    async (field) => {
      const harness =
        createOccupiedDestinationHarness();

      const document: Record<string, unknown> = {
        ...harness.holder.document,
      };

      delete document[field];

      harness.documents.set(
        harness.holderPath,
        document,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();

      expect(harness.get)
        .toHaveBeenCalledTimes(4);
    },
  );

  it.each([
    null,
    undefined,
    [],
    {},
    "invalid holder",
    123,
  ])(
    "rejects malformed destination holder %j",
    async (document) => {
      const harness =
        createOccupiedDestinationHarness();

      harness.documents.set(
        harness.holderPath,
        document,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      harness.expectNoWrites();

      expect(harness.get)
        .toHaveBeenCalledTimes(4);
    },
  );
});

describe("Tag update handler reservation validation precedence", () => {
  it("rejects a missing source before inspecting an occupied destination", async () => {
    const harness =
      createOccupiedDestinationHarness();

    harness.documents.delete(harness.sourcePath);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();

    expect(
      harness.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.entityPath,
      harness.sourcePath,
    ]);
  });

  it("rejects corrupted source ownership before inspecting the destination", async () => {
    const harness =
      createOccupiedDestinationHarness();

    harness.documents.set(
      harness.sourcePath,
      {
        ...harness.sourceReservation,
        entityId: HOLDER_ID,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();

    expect(harness.get)
      .toHaveBeenCalledTimes(2);
  });

  it("rejects stale target versions before inspecting reservations", async () => {
    const harness =
      createOccupiedDestinationHarness();

    harness.documents.set(
      harness.entityPath,
      {
        ...harness.stored.document,
        version: 2,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VERSION_CONFLICT",
    });

    harness.expectNoWrites();

    expect(harness.get)
      .toHaveBeenCalledTimes(1);
  });

  it("rejects destination corruption before loading its holder", async () => {
    const harness =
      createOccupiedDestinationHarness();

    harness.documents.set(
      harness.destinationPath,
      {
        ...harness.destinationReservation,
        normalizedName: "incorrect name",
      },
    );

    harness.documents.delete(harness.holderPath);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();

    expect(
      harness.get.mock.calls.map(
        ([ref]) => ref.path,
      ),
    ).toStrictEqual([
      harness.entityPath,
      harness.sourcePath,
      harness.destinationPath,
    ]);
  });
});

const NAME_CONFLICT_MESSAGE =
  "This name is already in use within the selected organization scope.";

describe("Tag update handler legitimate destination conflicts", () => {
  it("rejects a name owned by another active tag", async () => {
    const harness =
      createOccupiedDestinationHarness();

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      message: NAME_CONFLICT_MESSAGE,
    });

    harness.expectNoWrites();
  });

  it("validates the authoritative holder before reporting a conflict", async () => {
    const harness =
      createOccupiedDestinationHarness();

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
      harness.entityPath,
      harness.sourcePath,
      harness.destinationPath,
      harness.holderPath,
    ]);

    harness.expectNoWrites();
  });

  it("preserves the original target after a naming conflict", async () => {
    const harness =
      createOccupiedDestinationHarness();

    const original = structuredClone(
      harness.stored.document,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(
      harness.documents.get(harness.entityPath),
    ).toStrictEqual(original);

    harness.expectNoWrites();
  });

  it("preserves the source reservation after a naming conflict", async () => {
    const harness =
      createOccupiedDestinationHarness();

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(
      harness.documents.get(harness.sourcePath),
    ).toStrictEqual(
      harness.sourceReservation,
    );

    harness.expectNoWrites();
  });

  it("preserves the occupied destination reservation", async () => {
    const harness =
      createOccupiedDestinationHarness();

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(
      harness.documents.get(
        harness.destinationPath,
      ),
    ).toStrictEqual(
      harness.destinationReservation,
    );

    harness.expectNoWrites();
  });

  it("preserves the authoritative destination holder", async () => {
    const harness =
      createOccupiedDestinationHarness();

    const original = structuredClone(
      harness.holder.document,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(
      harness.documents.get(harness.holderPath),
    ).toStrictEqual(original);

    harness.expectNoWrites();
  });

  it("does not mutate the rejected request", async () => {
    const harness =
      createOccupiedDestinationHarness();

    const original = structuredClone(
      harness.context.request,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.context.request)
      .toStrictEqual(original);

    harness.expectNoWrites();
  });

  it("does not partially persist accompanying field changes", async () => {
    const harness =
      createOccupiedDestinationHarness();

    harness.context.request.payload.changes = {
      name: RENAMED_TAG,
      description: "Replacement description",
      color: "#ABCDEF",
    };

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      message: NAME_CONFLICT_MESSAGE,
    });

    harness.expectNoWrites();

    expect(
      harness.documents.get(harness.entityPath),
    ).toStrictEqual(
      harness.stored.document,
    );
  });
});

describe("Tag update handler archived destination holders", () => {
  const archivedAt =
    "2026-12-14T12:00:00.000Z";

  function createArchivedHolderHarness() {
    const harness =
      createOccupiedDestinationHarness();

    const archivedHolder = {
      ...harness.holder.document,
      version: 2,
      updatedAt: archivedAt,
      archivedAt,
    };

    harness.documents.set(
      harness.holderPath,
      archivedHolder,
    );

    return {
      ...harness,
      archivedHolder,
    };
  }

  it("rejects a name reserved by an archived tag", async () => {
    const harness =
      createArchivedHolderHarness();

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      message: NAME_CONFLICT_MESSAGE,
    });

    harness.expectNoWrites();
  });

  it("loads the archived holder authoritatively", async () => {
    const harness =
      createArchivedHolderHarness();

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
      harness.entityPath,
      harness.sourcePath,
      harness.destinationPath,
      harness.holderPath,
    ]);

    harness.expectNoWrites();
  });

  it("does not release an archived holder's reservation", async () => {
    const harness =
      createArchivedHolderHarness();

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(
      harness.documents.get(
        harness.destinationPath,
      ),
    ).toStrictEqual(
      harness.destinationReservation,
    );

    harness.expectNoWrites();
  });

  it("does not implicitly restore an archived holder", async () => {
    const harness =
      createArchivedHolderHarness();

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(
      harness.documents.get(harness.holderPath),
    ).toStrictEqual(
      harness.archivedHolder,
    );

    harness.expectNoWrites();
  });

  it("preserves the source reservation when an archived holder conflicts", async () => {
    const harness =
      createArchivedHolderHarness();

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(
      harness.documents.get(harness.sourcePath),
    ).toStrictEqual(
      harness.sourceReservation,
    );

    harness.expectNoWrites();
  });

  it("does not classify a corrupted archived holder as a legitimate conflict", async () => {
    const harness =
      createArchivedHolderHarness();

    harness.documents.set(
      harness.holderPath,
      {
        ...harness.archivedHolder,
        userId: "different-user",
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();
  });

  it("rejects an archived holder with a mismatched canonical identity", async () => {
    const harness =
      createArchivedHolderHarness();

    harness.documents.set(
      harness.holderPath,
      {
        ...harness.archivedHolder,
        name: "Different Tag",
        normalizedName: "different tag",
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

describe("Tag update handler normalized naming conflicts", () => {
  it.each([
    "Personal Development",
    "PERSONAL DEVELOPMENT",
    "personal development",
    "Personal DEVELOPMENT",
    "PERSONAL Development",
  ])(
    "rejects the occupied normalized name %s",
    async (name) => {
      const harness =
        createOccupiedDestinationHarness();

      harness.context.request.payload.changes = {
        name,
      };

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        message: NAME_CONFLICT_MESSAGE,
      });

      expect(
        harness.get.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual([
        harness.entityPath,
        harness.sourcePath,
        harness.destinationPath,
        harness.holderPath,
      ]);

      harness.expectNoWrites();
    },
  );

  it("rejects a collision with a differently capitalized holder", async () => {
    const harness =
      createOccupiedDestinationHarness();

    harness.documents.set(
      harness.holderPath,
      {
        ...harness.holder.document,
        name: "PERSONAL DEVELOPMENT",
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      message: NAME_CONFLICT_MESSAGE,
    });

    harness.expectNoWrites();
  });
});

/* =========================================================
   Inconsistent destination self-ownership
========================================================= */

describe("Tag update handler destination self-ownership", () => {
  it("rejects a second reservation claiming the target entity", async () => {
    const harness = createRenameHarness();

    harness.documents.set(
      harness.destinationPath,
      {
        ...harness.sourceReservation,
        id: harness.destinationId,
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

    harness.expectNoWrites();
  });

  it("does not treat inconsistent self-ownership as idempotent success", async () => {
    const harness = createRenameHarness();

    harness.documents.set(
      harness.destinationPath,
      {
        ...harness.sourceReservation,
        id: harness.destinationId,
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

    expect(harness.set)
      .not.toHaveBeenCalled();

    expect(harness.create)
      .not.toHaveBeenCalled();

    expect(harness.remove)
      .not.toHaveBeenCalled();

    harness.expectNoWrites();
  });

  it("does not silently repair inconsistent self-ownership", async () => {
    const harness = createRenameHarness();

    const inconsistentReservation = {
      ...harness.sourceReservation,
      id: harness.destinationId,
      scope: harness.destinationIdentity.scope,
      normalizedName:
        harness.destinationIdentity.normalizedName,
    };

    harness.documents.set(
      harness.destinationPath,
      inconsistentReservation,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(
      harness.documents.get(
        harness.destinationPath,
      ),
    ).toStrictEqual(
      inconsistentReservation,
    );

    expect(
      harness.documents.get(harness.sourcePath),
    ).toStrictEqual(
      harness.sourceReservation,
    );

    harness.expectNoWrites();
  });
});

describe("Tag update handler infrastructure read failures", () => {
  it.each([
    { label: "target", readIndex: 1 },
    { label: "source reservation", readIndex: 2 },
    { label: "destination reservation", readIndex: 3 },
  ])(
    "preserves infrastructure failures while reading $label",
    async ({ label, readIndex }) => {
      const harness = createRenameHarness();

      const failure = new Error(
        `Infrastructure failure: ${label}`,
      );

      const original =
        harness.get.getMockImplementation();

      if (!original) {
        throw new Error(
          "Missing authoritative read implementation.",
        );
      }

      let reads = 0;

      harness.get.mockImplementation(
        async (ref: DocumentReference) => {
          reads += 1;

          if (reads === readIndex) {
            throw failure;
          }

          return original(ref);
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.get)
        .toHaveBeenCalledTimes(readIndex);

      harness.expectNoWrites();
    },
  );

  it("preserves destination holder read failures", async () => {
    const harness =
      createOccupiedDestinationHarness();

    const failure = new Error(
      "Destination holder unavailable",
    );

    const original =
      harness.get.getMockImplementation();

    if (!original) {
      throw new Error(
        "Missing authoritative read implementation.",
      );
    }

    harness.get.mockImplementation(
      async (ref: DocumentReference) => {
        if (ref.path === harness.holderPath) {
          throw failure;
        }

        return original(ref);
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.get)
      .toHaveBeenCalledTimes(4);

    harness.expectNoWrites();
  });

  it.each([
    { label: "target", readIndex: 1 },
    { label: "source reservation", readIndex: 2 },
    { label: "destination reservation", readIndex: 3 },
    { label: "destination holder", readIndex: 4 },
  ])(
    "preserves snapshot data access failures for $label",
    async ({ label, readIndex }) => {
      const harness =
        createOccupiedDestinationHarness();

      const failure = new Error(
        `Snapshot access failure: ${label}`,
      );

      const original =
        harness.get.getMockImplementation();

      if (!original) {
        throw new Error(
          "Missing authoritative read implementation.",
        );
      }

      let reads = 0;

      harness.get.mockImplementation(
        async (ref: DocumentReference) => {
          reads += 1;

          if (reads === readIndex) {
            return {
              id: ref.id,
              ref,
              exists: true,
              data: () => {
                throw failure;
              },
            };
          }

          return original(ref);
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.get)
        .toHaveBeenCalledTimes(readIndex);

      harness.expectNoWrites();
    },
  );
});

describe("Tag update handler write staging failures", () => {
  it("preserves destination acquisition failures", async () => {
    const harness = createRenameHarness();

    const failure = new Error(
      "Destination acquisition failed",
    );

    harness.create.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.get)
      .toHaveBeenCalledTimes(3);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.remove)
      .not.toHaveBeenCalled();

    expect(harness.set)
      .not.toHaveBeenCalled();

    expect(harness.update)
      .not.toHaveBeenCalled();
  });

  it("preserves source release failures", async () => {
    const harness = createRenameHarness();

    const failure = new Error(
      "Source release failed",
    );

    harness.remove.mockImplementationOnce(() => {
      throw failure;
    });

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

  it("preserves entity replacement failures after reservation staging", async () => {
    const harness = createRenameHarness();

    const failure = new Error(
      "Entity replacement failed",
    );

    harness.set.mockImplementationOnce(() => {
      throw failure;
    });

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

  it("preserves non-rename entity replacement failures", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Entity replacement failed",
    );

    harness.set.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.get)
      .toHaveBeenCalledTimes(2);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.create)
      .not.toHaveBeenCalled();

    expect(harness.remove)
      .not.toHaveBeenCalled();

    expect(harness.update)
      .not.toHaveBeenCalled();
  });

  it("preserves rename fixtures when entity replacement fails", async () => {
    const harness = createRenameHarness();

    const originalEntity = structuredClone(
      harness.stored.document,
    );

    const originalReservation = structuredClone(
      harness.sourceReservation,
    );

    const originalRequest = structuredClone(
      harness.context.request,
    );

    const originalDestination = structuredClone(
      harness.destination.document,
    );

    const failure = new Error(
      "Entity replacement failed after reservation staging",
    );

    harness.set.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.stored.document)
      .toStrictEqual(originalEntity);

    expect(harness.sourceReservation)
      .toStrictEqual(originalReservation);

    expect(harness.context.request)
      .toStrictEqual(originalRequest);

    expect(harness.destination.document)
      .toStrictEqual(originalDestination);

    expect(harness.create)
      .toHaveBeenCalledTimes(1);

    expect(harness.remove)
      .toHaveBeenCalledTimes(1);

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.update)
      .not.toHaveBeenCalled();
  });

  it("preserves non-rename fixtures when entity replacement fails", async () => {
    const harness = createHarness();

    const originalEntity = structuredClone(
      harness.stored.document,
    );

    const originalReservation = structuredClone(
      harness.sourceReservation,
    );

    const originalRequest = structuredClone(
      harness.context.request,
    );

    const failure = new Error(
      "Non-rename entity replacement failed",
    );

    harness.set.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.stored.document)
      .toStrictEqual(originalEntity);

    expect(harness.sourceReservation)
      .toStrictEqual(originalReservation);

    expect(harness.context.request)
      .toStrictEqual(originalRequest);

    expect(harness.create)
      .not.toHaveBeenCalled();

    expect(harness.remove)
      .not.toHaveBeenCalled();

    expect(harness.set)
      .toHaveBeenCalledTimes(1);

    expect(harness.update)
      .not.toHaveBeenCalled();
  });
});

describe("Tag update handler asynchronous read sequencing", () => {
  it.each([
    { label: "target", readIndex: 1 },
    { label: "source reservation", readIndex: 2 },
    { label: "destination reservation", readIndex: 3 },
  ])(
    "does not stage writes while the $label read is pending",
    async ({ readIndex }) => {
      const harness = createRenameHarness();

      const original =
        harness.get.getMockImplementation();

      if (!original) {
        throw new Error(
          "Missing authoritative read implementation.",
        );
      }

      let release!: () => void;
      let signalReached!: () => void;

      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });

      const reached = new Promise<void>((resolve) => {
        signalReached = resolve;
      });

      let reads = 0;

      harness.get.mockImplementation(
        async (ref: DocumentReference) => {
          reads += 1;

          if (reads === readIndex) {
            signalReached();
            await gate;
          }

          return original(ref);
        },
      );

      const execution = harness.execute();

      try {
        await reached;

        harness.expectNoWrites();

        expect(harness.get)
          .toHaveBeenCalledTimes(readIndex);
      } finally {
        release();
      }

      await expect(execution)
        .resolves.toStrictEqual({
          entityId: ENTITY_ID,
          version: 2,
          changed: true,
        });

      expect(harness.create)
        .toHaveBeenCalledTimes(1);

      expect(harness.remove)
        .toHaveBeenCalledTimes(1);

      expect(harness.set)
        .toHaveBeenCalledTimes(1);

      expect(harness.update)
        .not.toHaveBeenCalled();

      expect(
        harness.get.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual([
        harness.entityPath,
        harness.sourcePath,
        harness.destinationPath,
      ]);
    },
  );

  it("does not stage writes while destination holder validation is pending", async () => {
    const harness =
      createOccupiedDestinationHarness();

    const original =
      harness.get.getMockImplementation();

    if (!original) {
      throw new Error(
        "Missing authoritative read implementation.",
      );
    }

    let release!: () => void;
    let signalReached!: () => void;

    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const reached = new Promise<void>((resolve) => {
      signalReached = resolve;
    });

    harness.get.mockImplementation(
      async (ref: DocumentReference) => {
        if (ref.path === harness.holderPath) {
          signalReached();
          await gate;
        }

        return original(ref);
      },
    );

    const execution = harness.execute();

    const rejection = expect(execution)
      .rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

    try {
      await reached;

      harness.expectNoWrites();

      expect(harness.get)
        .toHaveBeenCalledTimes(4);
    } finally {
      release();
    }

    await rejection;

    harness.expectNoWrites();
  });
});

describe("Tag update handler execution isolation", () => {
  it("isolates independent successful renames", async () => {
    const first = createRenameHarness(
      "Personal Development",
    );

    const second = createRenameHarness(
      "Creative Development",
    );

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

    expect(first.create.mock.calls[0][0].path)
      .toBe(first.destinationPath);

    expect(second.create.mock.calls[0][0].path)
      .toBe(second.destinationPath);

    expect(first.destinationPath)
      .not.toBe(second.destinationPath);

    expect(first.set.mock.calls[0][1].name)
      .toBe("Personal Development");

    expect(second.set.mock.calls[0][1].name)
      .toBe("Creative Development");
  });

  it("isolates successful and rejected executions", async () => {
    const successful = createRenameHarness();

    const rejected =
      createOccupiedDestinationHarness();

    const results = await Promise.allSettled([
      successful.execute(),
      rejected.execute(),
    ]);

    expect(results[0]).toStrictEqual({
      status: "fulfilled",
      value: {
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      },
    });

    expect(results[1]).toMatchObject({
      status: "rejected",
      reason: {
        code: "VALIDATION_FAILED",
      },
    });

    expect(successful.create)
      .toHaveBeenCalledTimes(1);

    expect(successful.remove)
      .toHaveBeenCalledTimes(1);

    expect(successful.set)
      .toHaveBeenCalledTimes(1);

    rejected.expectNoWrites();
  });

  it("isolates unchanged and changed executions", async () => {
    const unchanged = createHarness({
      ...DEFAULT_PAYLOAD,
      changes: {
        name: "Professional Development",
      },
    });

    const changed = createRenameHarness();

    const results = await Promise.all([
      unchanged.execute(),
      changed.execute(),
    ]);

    expect(results).toStrictEqual([
      {
        entityId: ENTITY_ID,
        version: 1,
        changed: false,
      },
      {
        entityId: ENTITY_ID,
        version: 2,
        changed: true,
      },
    ]);

    unchanged.expectNoWrites();

    expect(changed.create)
      .toHaveBeenCalledTimes(1);

    expect(changed.remove)
      .toHaveBeenCalledTimes(1);

    expect(changed.set)
      .toHaveBeenCalledTimes(1);
  });

  it("produces deterministic results for equivalent independent executions", async () => {
    const first = createRenameHarness();
    const second = createRenameHarness();

    const firstResult = await first.execute();
    const secondResult = await second.execute();

    expect(firstResult)
      .toStrictEqual(secondResult);

    expect(first.create.mock.calls[0][1])
      .toStrictEqual(
        second.create.mock.calls[0][1],
      );

    expect(first.set.mock.calls[0][1])
      .toStrictEqual(
        second.set.mock.calls[0][1],
      );

    expect(first.remove.mock.calls[0][0].path)
      .toBe(
        second.remove.mock.calls[0][0].path,
      );

    expect(first.context)
      .not.toBe(second.context);

    expect(first.context.transaction)
      .not.toBe(second.context.transaction);

    expect(first.create.mock.calls[0][1])
      .not.toBe(
        second.create.mock.calls[0][1],
      );

    expect(first.set.mock.calls[0][1])
      .not.toBe(
        second.set.mock.calls[0][1],
      );

    for (const harness of [first, second]) {
      expect(harness.get)
        .toHaveBeenCalledTimes(3);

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
});

/* =========================================================
   Defensive tag editable field validation
========================================================= */

describe("Tag update handler invalid editable fields", () => {
  const cases: {
    label: string;
    changes: unknown;
  }[] = [
    {
      label: "empty changes",
      changes: {},
    },
    {
      label: "undefined-only name",
      changes: { name: undefined },
    },
    {
      label: "undefined-only optional fields",
      changes: {
        description: undefined,
        color: undefined,
      },
    },
    {
      label: "null changes",
      changes: null,
    },
    {
      label: "undefined changes",
      changes: undefined,
    },
    {
      label: "array changes",
      changes: [],
    },
    {
      label: "string changes",
      changes: "Updated tag",
    },
    {
      label: "numeric changes",
      changes: 42,
    },
    {
      label: "empty name",
      changes: { name: "" },
    },
    {
      label: "whitespace-only name",
      changes: { name: "   " },
    },
    {
      label: "null name",
      changes: { name: null },
    },
    {
      label: "numeric name",
      changes: { name: 42 },
    },
    {
      label: "numeric description",
      changes: { description: 42 },
    },
    {
      label: "object description",
      changes: { description: {} },
    },
    {
      label: "invalid color",
      changes: { color: "not-a-color" },
    },
    {
      label: "numeric color",
      changes: { color: 42 },
    },
    {
      label: "unsupported icon",
      changes: { icon: "book-open" },
    },
    {
      label: "unsupported icon removal",
      changes: { icon: null },
    },
    {
      label: "unsupported order",
      changes: { order: 4 },
    },
    {
      label: "unsupported kind",
      changes: { kind: "tag" },
    },
    {
      label: "unsupported domain association",
      changes: { domainId: "domain-001" },
    },
    {
      label: "unsupported category association",
      changes: { categoryId: "category-001" },
    },
    {
      label: "controlled normalized name",
      changes: { normalizedName: "different name" },
    },
    {
      label: "immutable entity identifier",
      changes: { id: "tag-002" },
    },
    {
      label: "immutable owner",
      changes: { userId: "user-002" },
    },
    {
      label: "controlled version",
      changes: { version: 2 },
    },
    {
      label: "immutable creation timestamp",
      changes: { createdAt: UPDATED_AT },
    },
    {
      label: "controlled update timestamp",
      changes: { updatedAt: UPDATED_AT },
    },
    {
      label: "controlled archive timestamp",
      changes: { archivedAt: UPDATED_AT },
    },
    {
      label: "valid change mixed with unsupported field",
      changes: {
        name: "Personal Development",
        description: "Updated description",
        icon: "book-open",
      },
    },
  ];

  it.each(cases)(
    "rejects $label without staging writes",
    async ({ changes }) => {
      const harness = createHarness();

      // Deliberately bypass the compile-time request
      // contract to exercise defensive runtime validation.

      harness.context.request.payload.changes =
        changes as Changes;

      const originalRequest = structuredClone(
        harness.context.request,
      );

      const originalEntity = structuredClone(
        harness.stored.document,
      );

      const originalReservation = structuredClone(
        harness.sourceReservation,
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
        message: "Invalid tag editable fields.",
      });

      expect(
        harness.get.mock.calls.map(
          ([ref]) => ref.path,
        ),
      ).toStrictEqual([
        harness.entityPath,
      ]);

      harness.expectNoWrites();

      expect(harness.context.request)
        .toStrictEqual(originalRequest);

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
    },
  );
});
