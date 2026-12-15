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

import {
  COLLECTIONS,
} from "@/config/database";

import type {
  GrowthOrganizationExecutionContext,
} from "../transactionContracts";

vi.mock("server-only", () => ({}));

import {
  handleGrowthCreateTag,
} from "./createTag";

/* =========================================================
   Shared test fixtures
========================================================= */

const USER_ID = "user-001";

const ENTITY_ID = "generated-entity-001";

const OPERATION_ID = "operation-001";

const TIMESTAMP = "2026-12-15T12:00:00.000Z";

const OPERATION = "organization.createTag" as const;

type ExecutionContext =
  GrowthOrganizationExecutionContext<typeof OPERATION>;

type Payload = ExecutionContext["request"]["payload"];

const DEFAULT_PAYLOAD: Payload = {
  name: "Frontend",
};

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

describe("Tag creation handler foundation", () => {
  it("exports the authoritative mutation handler", () => {
    expect(handleGrowthCreateTag).toBeTypeOf("function");
  });

  it("uses the dedicated Growth tag collection", () => {
    expect(COLLECTIONS.GROWTH_TAGS).toBeTruthy();
  });

  it("supports a minimal tag creation payload", () => {
    expect(DEFAULT_PAYLOAD).toEqual({
      name: "Frontend",
    });
  });
});

/* =========================================================
   Transaction harness
========================================================= */

import type {
  DocumentReference,
} from "firebase-admin/firestore";

import {
  createGrowthTagCandidate,
} from "../entityConstruction";

import {
  deriveGrowthEntityReservationIdentity,
} from "../entityReservationIdentity";

import {
  deriveGrowthOrganizationNameReservationId,
} from "../nameReservationIdentity";

function createHarness(
  payload: Payload = DEFAULT_PAYLOAD,
  userId = USER_ID,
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
    userId,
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

  const constructed =
    createGrowthTagCandidate(context, payload);

  const identity =
    deriveGrowthEntityReservationIdentity({
      kind: "tag",
      entity: constructed.entity,
    });

  const reservationId =
    deriveGrowthOrganizationNameReservationId(
      identity,
    );

  const reservationPath = [
    COLLECTIONS.USERS,
    userId,
    COLLECTIONS.GROWTH_UNIQUE_KEYS,
    reservationId,
  ].join("/");

  const entityPath = [
    COLLECTIONS.USERS,
    userId,
    COLLECTIONS.GROWTH_TAGS,
    ENTITY_ID,
  ].join("/");

  get.mockImplementation(
    async (ref: DocumentReference) => {
      expect(ref.path).toBe(reservationPath);

      return {
        id: reservationId,
        exists: false,
        ref,
        data: () => undefined,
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
    return handleGrowthCreateTag(context);
  }

  return {
    context,
    constructed,
    identity,
    reservationId,
    reservationPath,
    entityPath,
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

describe("Tag creation handler result", () => {
  it("returns the exact successful result", async () => {
    const harness = createHarness();

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: true,
    });
  });

  it("returns the trusted generated identifier", async () => {
    const harness = createHarness();

    const result = await harness.execute();

    expect(result.entityId).toBe(
      harness.context.generatedEntityId,
    );
  });

  it("returns initial version one", async () => {
    const harness = createHarness();

    const result = await harness.execute();

    expect(result.version).toBe(1);
  });

  it("reports creation as a meaningful change", async () => {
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
   Canonical tag persistence
========================================================= */

describe("Tag creation handler persistence", () => {
  it("stages exactly two creation operations", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.create).toHaveBeenCalledTimes(2);
  });

  it("creates the tag in the authenticated user's collection", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.create).toHaveBeenCalledWith(
      expect.objectContaining({
        id: ENTITY_ID,
        path: harness.entityPath,
      }),
      expect.anything(),
    );
  });

  it("persists the canonical constructed document", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.create).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.entityPath,
      }),
      harness.constructed.document,
    );
  });

  it("persists trusted creation metadata", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.create).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.entityPath,
      }),
      expect.objectContaining({
        id: ENTITY_ID,
        userId: USER_ID,
        version: 1,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
      }),
    );
  });

  it("persists the display name", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.create.mock.calls[1][1].name,
    ).toBe("Frontend");
  });

  it("persists the normalized name", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.create.mock.calls[1][1].normalizedName,
    ).toBe("frontend");
  });

  it("persists an optional description", async () => {
    const harness = createHarness({
      name: "Frontend",
      description: "Frontend development skills",
    });

    await harness.execute();

    expect(
      harness.create.mock.calls[1][1].description,
    ).toBe("Frontend development skills");
  });

  it("persists an optional color", async () => {
    const harness = createHarness({
      name: "Frontend",
      color: "#123456",
    });

    await harness.execute();

    expect(
      harness.create.mock.calls[1][1].color,
    ).toBe("#123456");
  });

  it.each([
    "description",
    "color",
    "archivedAt",
    "kind",
    "order",
    "icon",
    "domainId",
    "categoryId",
  ])(
    "omits the absent or unsupported field %s",
    async (field) => {
      const harness = createHarness();

      await harness.execute();

      const document =
        harness.create.mock.calls[1][1];

      expect(
        Object.hasOwn(document, field),
      ).toBe(false);
    },
  );

  it("does not overwrite existing documents", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.set).not.toHaveBeenCalled();
  });

  it("does not stage update operations", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.update).not.toHaveBeenCalled();
  });

  it("does not stage deletion operations", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.remove).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Canonical reservation persistence
========================================================= */

describe("Tag creation reservation persistence", () => {
  it("reads exactly one name reservation", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.get).toHaveBeenCalledTimes(1);

    expect(harness.get).toHaveBeenCalledWith(
      expect.objectContaining({
        id: harness.reservationId,
        path: harness.reservationPath,
      }),
    );
  });

  it("uses the dedicated tag reservation scope", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.create.mock.calls[0][1].scope,
    ).toStrictEqual({
      kind: "tag",
    });
  });

  it("creates the exact canonical reservation document", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.create).toHaveBeenCalledWith(
      expect.objectContaining({
        id: harness.reservationId,
        path: harness.reservationPath,
      }),
      {
        id: harness.reservationId,
        userId: USER_ID,
        entityId: ENTITY_ID,
        scope: { kind: "tag" },
        normalizedName: "frontend",
        createdAt: TIMESTAMP,
      },
    );
  });

  it("links the reservation to the created tag", async () => {
    const harness = createHarness();

    await harness.execute();

    const reservation =
      harness.create.mock.calls[0][1];

    const entity =
      harness.create.mock.calls[1][1];

    expect(reservation.entityId).toBe(entity.id);
    expect(reservation.userId).toBe(entity.userId);

    expect(reservation.normalizedName).toBe(
      entity.normalizedName,
    );
  });

  it("uses the same trusted timestamp for both documents", async () => {
    const harness = createHarness();

    await harness.execute();

    const reservation =
      harness.create.mock.calls[0][1];

    const entity =
      harness.create.mock.calls[1][1];

    expect(reservation.createdAt).toBe(TIMESTAMP);
    expect(entity.createdAt).toBe(TIMESTAMP);
  });

  it("completes reservation reads before staging writes", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.get.mock.invocationCallOrder[0],
    ).toBeLessThan(
      harness.create.mock.invocationCallOrder[0],
    );
  });

  it("stages the reservation before the tag document", async () => {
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

  it("isolates document paths between users", async () => {
    const first = createHarness();
    const second = createHarness(
      DEFAULT_PAYLOAD,
      "user-002",
    );

    await Promise.all([
      first.execute(),
      second.execute(),
    ]);

    expect(first.entityPath).not.toBe(
      second.entityPath,
    );

    expect(first.reservationPath).not.toBe(
      second.reservationPath,
    );

    expect(
      second.create.mock.calls[1][1].userId,
    ).toBe("user-002");

    expect(
      second.create.mock.calls[0][1].userId,
    ).toBe("user-002");
  });
});

/* =========================================================
   Occupied reservation fixtures
========================================================= */

const HOLDER_ID = "existing-tag-001";

function queueOccupiedReservation(
  harness: ReturnType<typeof createHarness>,
  options: {
    holderId?: string;
    holderChanges?: Record<string, unknown>;
    reservationChanges?: Record<string, unknown>;
    holderExists?: boolean;
  } = {},
) {
  const holderId = options.holderId ?? HOLDER_ID;

  const holder = createGrowthTagCandidate(
    {
      userId: harness.context.userId,
      generatedEntityId: holderId,
      timestamp: TIMESTAMP,
    },
    harness.context.request.payload,
  );

  const holderPath = [
    COLLECTIONS.USERS,
    harness.context.userId,
    COLLECTIONS.GROWTH_TAGS,
    holderId,
  ].join("/");

  const reservation = {
    id: harness.reservationId,
    userId: harness.context.userId,
    entityId: holderId,
    scope: harness.identity.scope,
    normalizedName: harness.identity.normalizedName,
    createdAt: TIMESTAMP,
    ...options.reservationChanges,
  };

  harness.get.mockImplementationOnce(
    async (ref: DocumentReference) => {
      expect(ref.path).toBe(
        harness.reservationPath,
      );

      return {
        id: harness.reservationId,
        exists: true,
        ref,
        data: () => structuredClone(reservation),
      };
    },
  );

  harness.get.mockImplementationOnce(
    async (ref: DocumentReference) => {
      expect(ref.path).toBe(holderPath);

      return {
        id: holderId,
        exists: options.holderExists ?? true,
        ref,
        data: () =>
          options.holderExists === false
            ? undefined
            : {
                ...holder.document,
                ...options.holderChanges,
              },
      };
    },
  );

  return {
    holder,
    holderPath,
    reservation,
  };
}

/* =========================================================
   Name uniqueness
========================================================= */

describe("Tag creation name uniqueness", () => {
  it("rejects an occupied tag name", async () => {
    const harness = createHarness();

    queueOccupiedReservation(harness);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.get).toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });

  it.each([
    "Frontend",
    "FRONTEND",
    "frontend",
    "FrontEnd",
  ])(
    "rejects the occupied normalized name %s",
    async (name) => {
      const harness = createHarness({ name });

      queueOccupiedReservation(harness, {
        holderChanges: {
          name: "Frontend",
          normalizedName: "frontend",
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

  it("retains name uniqueness for archived tags", async () => {
    const harness = createHarness();

    queueOccupiedReservation(harness, {
      holderChanges: {
        archivedAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
      },
    });

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.get).toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });

  it("loads the authoritative reservation holder", async () => {
    const harness = createHarness();

    const { holderPath } =
      queueOccupiedReservation(harness);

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
      harness.reservationPath,
      holderPath,
    ]);

    harness.expectNoWrites();
  });

  it("does not treat a matching generated identifier as a successful replay", async () => {
    const harness = createHarness();

    queueOccupiedReservation(harness, {
      holderId: ENTITY_ID,
    });

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    harness.expectNoWrites();
  });
});

/* =========================================================
   Reservation namespace isolation
========================================================= */

describe("Tag creation reservation namespace isolation", () => {
  it.each([
    "Frontend",
    "FRONTEND",
    "frontend",
    "FrontEnd",
  ])(
    "derives an identical reservation for %s",
    (name) => {
      const canonical = createHarness();

      const variant = createHarness({ name });

      expect(variant.reservationId).toBe(
        canonical.reservationId,
      );
    },
  );

  it.each([
    "Backend",
    "TypeScript",
    "JavaScript",
    "Accessibility",
  ])(
    "derives an independent reservation for %s",
    (name) => {
      const canonical = createHarness();

      const variant = createHarness({ name });

      expect(variant.reservationId).not.toBe(
        canonical.reservationId,
      );
    },
  );

  it("isolates tag names from domain names", () => {
    const harness = createHarness();

    const domainReservationId =
      deriveGrowthOrganizationNameReservationId({
        ...harness.identity,
        scope: {
          kind: "domain",
        },
      });

    expect(harness.reservationId).not.toBe(
      domainReservationId,
    );
  });

  it("isolates tag names from category names", () => {
    const harness = createHarness();

    const categoryReservationId =
      deriveGrowthOrganizationNameReservationId({
        ...harness.identity,
        scope: {
          kind: "category",
          domainId: "domain-001",
        },
      });

    expect(harness.reservationId).not.toBe(
      categoryReservationId,
    );
  });

  it("isolates tag names from subcategory names", () => {
    const harness = createHarness();

    const subcategoryReservationId =
      deriveGrowthOrganizationNameReservationId({
        ...harness.identity,
        scope: {
          kind: "subcategory",
          categoryId: "category-001",
        },
      });

    expect(harness.reservationId).not.toBe(
      subcategoryReservationId,
    );
  });

  it("allows identical names under independent users", async () => {
    const first = createHarness();

    const second = createHarness(
      DEFAULT_PAYLOAD,
      "user-002",
    );

    await Promise.all([
      first.execute(),
      second.execute(),
    ]);

    expect(first.create).toHaveBeenCalledTimes(2);

    expect(second.create).toHaveBeenCalledTimes(2);

    expect(first.reservationPath).not.toBe(
      second.reservationPath,
    );

    expect(first.entityPath).not.toBe(
      second.entityPath,
    );
  });

  it("isolates independent tag creation executions", async () => {
    const first = createHarness({
      name: "Frontend",
    });

    const second = createHarness({
      name: "Backend",
    });

    await Promise.all([
      first.execute(),
      second.execute(),
    ]);

    expect(first.reservationId).not.toBe(
      second.reservationId,
    );

    expect(
      first.create.mock.calls[1][1].name,
    ).toBe("Frontend");

    expect(
      second.create.mock.calls[1][1].name,
    ).toBe("Backend");

    expect(first.create).toHaveBeenCalledTimes(2);

    expect(second.create).toHaveBeenCalledTimes(2);
  });
});

/* =========================================================
   Stored reservation integrity
========================================================= */

describe("Tag creation reservation integrity", () => {
  it.each([
    [
      "incorrect identifier",
      { id: "incorrect-reservation" },
    ],
    [
      "incorrect owner",
      { userId: "different-user" },
    ],
    [
      "empty holder identifier",
      { entityId: "" },
    ],
    [
      "incorrect normalized name",
      { normalizedName: "incorrect-name" },
    ],
    [
      "incorrect domain scope",
      { scope: { kind: "domain" } },
    ],
    [
      "incorrect category scope",
      {
        scope: {
          kind: "category",
          domainId: "domain-001",
        },
      },
    ],
    [
      "incorrect subcategory scope",
      {
        scope: {
          kind: "subcategory",
          categoryId: "category-001",
        },
      },
    ],
    [
      "invalid scope",
      { scope: { kind: "invalid" } },
    ],
    [
      "invalid creation timestamp",
      { createdAt: "invalid-timestamp" },
    ],
    [
      "unknown persistence field",
      { unexpectedField: true },
    ],
    [
      "explicit undefined field",
      { createdAt: undefined },
    ],
  ] as const)(
    "rejects a reservation with %s",
    async (_label, reservationChanges) => {
      const harness = createHarness();

      queueOccupiedReservation(harness, {
        reservationChanges,
      });

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.get).toHaveBeenCalledTimes(1);

      harness.expectNoWrites();
    },
  );

  it("rejects a reservation with a missing holder", async () => {
    const harness = createHarness();

    queueOccupiedReservation(harness, {
      holderExists: false,
    });

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.get).toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Authoritative holder integrity
========================================================= */

describe("Tag creation reservation holder integrity", () => {
  it.each([
    [
      "incorrect identifier",
      { id: "incorrect-tag" },
    ],
    [
      "incorrect owner",
      { userId: "different-user" },
    ],
    [
      "invalid version",
      { version: 0 },
    ],
    [
      "invalid creation timestamp",
      { createdAt: "invalid-timestamp" },
    ],
    [
      "invalid update timestamp",
      { updatedAt: "invalid-timestamp" },
    ],
    [
      "invalid archive timestamp",
      { archivedAt: "invalid-timestamp" },
    ],
    [
      "empty name",
      { name: "" },
    ],
    [
      "incorrect normalized name",
      { normalizedName: "incorrect-name" },
    ],
    [
      "different canonical name",
      {
        name: "Backend",
        normalizedName: "backend",
      },
    ],
    [
      "invalid color",
      { color: "invalid-color" },
    ],
    [
      "unsupported discriminator",
      { kind: "domain" },
    ],
    [
      "unsupported order",
      { order: 0 },
    ],
    [
      "unsupported icon",
      { icon: "book" },
    ],
    [
      "unsupported domain reference",
      { domainId: "domain-001" },
    ],
    [
      "unsupported category reference",
      { categoryId: "category-001" },
    ],
    [
      "unknown persistence field",
      { unexpectedField: true },
    ],
    [
      "explicit undefined field",
      { description: undefined },
    ],
  ] as const)(
    "rejects a persisted holder with %s",
    async (_label, holderChanges) => {
      const harness = createHarness();

      queueOccupiedReservation(harness, {
        holderChanges,
      });

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.get).toHaveBeenCalledTimes(2);

      harness.expectNoWrites();
    },
  );
});

/* =========================================================
   Malformed creation payloads
========================================================= */

describe("Tag creation payload integrity", () => {
  it.each([
    ["empty name", { name: "" }],
    ["whitespace-only name", { name: "   " }],
    ["numeric name", { name: 123 }],
    ["null name", { name: null }],
    ["missing name", { name: undefined }],
    ["invalid color", { color: "invalid-color" }],
    ["numeric description", { description: 123 }],
    ["unsupported order", { order: 0 }],
    ["unsupported icon", { icon: "book" }],
    ["unsupported domain", { domainId: "domain-001" }],
    [
      "unsupported category",
      { categoryId: "category-001" },
    ],
    ["client-generated identifier", { id: "client-id" }],
    ["client-supplied owner", { userId: "other-user" }],
    ["client-supplied version", { version: 99 }],
    [
      "client-supplied creation timestamp",
      { createdAt: TIMESTAMP },
    ],
    [
      "client-supplied update timestamp",
      { updatedAt: TIMESTAMP },
    ],
    [
      "client-supplied archive timestamp",
      { archivedAt: TIMESTAMP },
    ],
    [
      "client-supplied normalized name",
      { normalizedName: "different-name" },
    ],
    ["unknown field", { unexpectedField: true }],
  ] as const)(
    "rejects a creation payload with %s",
    async (_label, changes) => {
      const harness = createHarness();

      const malformedPayload = {
        ...DEFAULT_PAYLOAD,
        ...changes,
      } as unknown as Payload;

      const malformedContext: ExecutionContext = {
        ...harness.context,
        request: {
          ...harness.context.request,
          payload: malformedPayload,
        },
      };

      await expect(
        handleGrowthCreateTag(malformedContext),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(harness.get).not.toHaveBeenCalled();

      harness.expectNoWrites();
    },
  );
});

/* =========================================================
   Infrastructure read failures
========================================================= */

describe("Tag creation read failure propagation", () => {
  it("propagates reservation read failures unchanged", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Reservation read failed",
    );

    harness.get.mockRejectedValueOnce(failure);

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.get).toHaveBeenCalledTimes(1);

    harness.expectNoWrites();
  });

  it("propagates authoritative holder read failures unchanged", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Holder read failed",
    );

    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => ({
        id: harness.reservationId,
        exists: true,
        ref,

        data: () => ({
          id: harness.reservationId,
          userId: USER_ID,
          entityId: HOLDER_ID,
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

    expect(harness.get).toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Transaction sequencing
========================================================= */

describe("Tag creation transaction sequencing", () => {
  it("does not stage writes while the reservation read is pending", async () => {
    const harness = createHarness();

    let resolveRead!: (snapshot: unknown) => void;

    const pendingRead = new Promise<unknown>(
      (resolve) => {
        resolveRead = resolve;
      },
    );

    harness.get.mockReturnValueOnce(pendingRead);

    const execution = harness.execute();

    expect(harness.get).toHaveBeenCalledTimes(1);

    harness.expectNoWrites();

    resolveRead({
      id: harness.reservationId,
      exists: false,
      ref: reference(harness.reservationPath),
      data: () => undefined,
    });

    await expect(execution).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: true,
    });

    expect(harness.create).toHaveBeenCalledTimes(2);
  });

  it("does not stage writes while the holder read is pending", async () => {
    const harness = createHarness();

    let resolveHolder!: (snapshot: unknown) => void;

    const pendingHolder = new Promise<unknown>(
      (resolve) => {
        resolveHolder = resolve;
      },
    );

    let notifyHolderRead!: () => void;

    const holderReadStarted = new Promise<void>(
      (resolve) => {
        notifyHolderRead = resolve;
      },
    );

    const holder = createGrowthTagCandidate(
      {
        userId: USER_ID,
        generatedEntityId: HOLDER_ID,
        timestamp: TIMESTAMP,
      },
      DEFAULT_PAYLOAD,
    );

    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => ({
        id: harness.reservationId,
        exists: true,
        ref,

        data: () => ({
          id: harness.reservationId,
          userId: USER_ID,
          entityId: HOLDER_ID,
          scope: harness.identity.scope,
          normalizedName:
            harness.identity.normalizedName,
          createdAt: TIMESTAMP,
        }),
      }),
    );

    harness.get.mockImplementationOnce(() => {
      notifyHolderRead();

      return pendingHolder;
    });

    const execution = harness.execute();

    const rejection = expect(
      execution,
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    await holderReadStarted;

    expect(harness.get).toHaveBeenCalledTimes(2);

    harness.expectNoWrites();

    resolveHolder({
      id: HOLDER_ID,
      exists: true,

      ref: reference([
        COLLECTIONS.USERS,
        USER_ID,
        COLLECTIONS.GROWTH_TAGS,
        HOLDER_ID,
      ].join("/")),

      data: () => holder.document,
    });

    await rejection;

    harness.expectNoWrites();
  });

  it("performs no additional reads after staging writes", async () => {
    const harness = createHarness();

    await harness.execute();

    const lastRead = Math.max(
      ...harness.get.mock.invocationCallOrder,
    );

    const firstWrite = Math.min(
      ...harness.create.mock.invocationCallOrder,
    );

    expect(lastRead).toBeLessThan(firstWrite);

    expect(harness.get).toHaveBeenCalledTimes(1);
  });

  it("stages both documents through the supplied transaction", async () => {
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

    expect(harness.set).not.toHaveBeenCalled();

    expect(harness.update).not.toHaveBeenCalled();

    expect(harness.remove).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Write staging failures
========================================================= */

describe("Tag creation write failure propagation", () => {
  it("propagates reservation staging failures unchanged", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Reservation staging failed",
    );

    harness.create.mockImplementationOnce(() => {
      throw failure;
    });

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.get).toHaveBeenCalledTimes(1);

    expect(harness.create).toHaveBeenCalledTimes(1);

    expect(
      harness.create.mock.calls[0][0].path,
    ).toBe(harness.reservationPath);

    expect(harness.set).not.toHaveBeenCalled();

    expect(harness.update).not.toHaveBeenCalled();

    expect(harness.remove).not.toHaveBeenCalled();
  });

  it("propagates tag staging failures unchanged", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Tag staging failed",
    );

    harness.create
      .mockImplementationOnce(
        () => harness.context.transaction,
      )
      .mockImplementationOnce(() => {
        throw failure;
      });

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.get).toHaveBeenCalledTimes(1);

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
  });
});

/* =========================================================
   Failure isolation
========================================================= */

describe("Tag creation failure isolation", () => {
  it("isolates a failed execution from a successful execution", async () => {
    const failed = createHarness({
      name: "Frontend",
    });

    const successful = createHarness({
      name: "Backend",
    });

    const failure = new Error(
      "Independent reservation read failed",
    );

    failed.get.mockRejectedValueOnce(failure);

    const results = await Promise.allSettled([
      failed.execute(),
      successful.execute(),
    ]);

    expect(results).toStrictEqual([
      {
        status: "rejected",
        reason: failure,
      },
      {
        status: "fulfilled",
        value: {
          entityId: ENTITY_ID,
          version: 1,
          changed: true,
        },
      },
    ]);

    failed.expectNoWrites();

    expect(
      successful.create,
    ).toHaveBeenCalledTimes(2);

    expect(
      successful.create.mock.calls[1][1].name,
    ).toBe("Backend");
  });

  it("isolates a name conflict from another user's creation", async () => {
    const occupied = createHarness();

    const available = createHarness(
      DEFAULT_PAYLOAD,
      "user-002",
    );

    queueOccupiedReservation(occupied);

    const results = await Promise.allSettled([
      occupied.execute(),
      available.execute(),
    ]);

    expect(results[0]).toMatchObject({
      status: "rejected",
      reason: {
        code: "VALIDATION_FAILED",
      },
    });

    expect(results[1]).toStrictEqual({
      status: "fulfilled",
      value: {
        entityId: ENTITY_ID,
        version: 1,
        changed: true,
      },
    });

    occupied.expectNoWrites();

    expect(
      available.create,
    ).toHaveBeenCalledTimes(2);

    expect(
      available.create.mock.calls[1][1].userId,
    ).toBe("user-002");
  });
});
