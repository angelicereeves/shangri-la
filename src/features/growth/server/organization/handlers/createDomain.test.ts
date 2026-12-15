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
  createGrowthDomainCandidate,
} from "../entityConstruction";

import {
  deriveGrowthEntityReservationIdentity,
} from "../entityReservationIdentity";

import {
  deriveGrowthOrganizationNameReservationId,
} from "../nameReservationIdentity";

vi.mock("server-only", () => ({}));

import {
  handleGrowthCreateDomain,
} from "./createDomain";

/* =========================================================
   Shared test fixtures
========================================================= */

const USER_ID = "user-001";

const ENTITY_ID = "generated-entity-001";

const OPERATION_ID = "operation-001";

const TIMESTAMP = "2026-12-15T12:00:00.000Z";

const OPERATION =
  "organization.createDomain" as const;

type ExecutionContext =
  GrowthOrganizationExecutionContext<
    typeof OPERATION
  >;

type Payload =
  ExecutionContext["request"]["payload"];

const DEFAULT_PAYLOAD: Payload = {
  name: "Professional development",
  order: 0,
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

  const constructed =
    createGrowthDomainCandidate(
      context,
      payload,
    );

  const identity =
    deriveGrowthEntityReservationIdentity({
      kind: "domain",
      entity: constructed.entity,
    });

  const reservationId =
    deriveGrowthOrganizationNameReservationId(
      identity,
    );

  const reservationPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_UNIQUE_KEYS,
    reservationId,
  ].join("/");

  const entityPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_DOMAINS,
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
    return handleGrowthCreateDomain(context);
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
   Successful creation result
========================================================= */

describe("Domain creation handler result", () => {
  it("returns the exact successful creation result", async () => {
    const harness = createHarness();

    await expect(
      harness.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: true,
    });
  });

  it("returns the server-generated entity identifier", async () => {
    const harness = createHarness();

    const result = await harness.execute();

    expect(result.entityId).toBe(
      harness.context.generatedEntityId,
    );
  });

  it("returns the initial entity version", async () => {
    const harness = createHarness();

    const result = await harness.execute();

    expect(result.version).toBe(1);
  });

  it("reports creation as a meaningful change", async () => {
    const harness = createHarness();

    const result = await harness.execute();

    expect(result.changed).toBe(true);
  });

  it("does not expose internal persistence data in the result", async () => {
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
   Canonical domain persistence
========================================================= */

describe("Domain creation handler persistence", () => {
  it("stages exactly two creation operations", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.create).toHaveBeenCalledTimes(2);
  });

  it("creates the domain in the authenticated user's collection", async () => {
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

  it("persists trusted ownership and creation metadata", async () => {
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

  it("persists the canonical domain discriminator", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.create).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.entityPath,
      }),
      expect.objectContaining({
        kind: "domain",
      }),
    );
  });

  it("does not create an archived domain", async () => {
    const harness = createHarness();

    await harness.execute();

    const document =
      harness.create.mock.calls[1][1];

    expect(
      Object.hasOwn(document, "archivedAt"),
    ).toBe(false);
  });

  it("does not overwrite existing documents through set", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.set).not.toHaveBeenCalled();
  });

  it("does not stage partial document updates", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(harness.update).not.toHaveBeenCalled();
  });

  it("does not delete any documents", async () => {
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

    expect(
      harness.context.request,
    ).toStrictEqual(original);
  });
});

/* =========================================================
   Presentation field persistence
========================================================= */

describe("Domain creation presentation fields", () => {
  it("persists the supplied domain name", async () => {
    const harness = createHarness({
      name: "Personal Growth",
      order: 0,
    });

    await harness.execute();

    expect(harness.create).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.entityPath,
      }),
      expect.objectContaining({
        name: "Personal Growth",
        normalizedName: "personal growth",
      }),
    );
  });

  it("persists a supplied description", async () => {
    const harness = createHarness({
      ...DEFAULT_PAYLOAD,
      description: "Professional learning goals",
    });

    await harness.execute();

    expect(harness.create).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.entityPath,
      }),
      expect.objectContaining({
        description: "Professional learning goals",
      }),
    );
  });

  it("persists a supplied color", async () => {
    const harness = createHarness({
      ...DEFAULT_PAYLOAD,
      color: "#123456",
    });

    await harness.execute();

    expect(harness.create).toHaveBeenCalledWith(
      expect.objectContaining({
        path: harness.entityPath,
      }),
      expect.objectContaining({
        color: "#123456",
      }),
    );
  });

  it.each([0, 1, 5, 100])(
    "persists the supplied order %i",
    async (order) => {
      const harness = createHarness({
        ...DEFAULT_PAYLOAD,
        order,
      });

      await harness.execute();

      expect(harness.create).toHaveBeenCalledWith(
        expect.objectContaining({
          path: harness.entityPath,
        }),
        expect.objectContaining({
          order,
        }),
      );
    },
  );

  it.each([
    "description",
    "color",
    "icon",
  ])(
    "omits the absent optional field %s",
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
});

/* =========================================================
   Name reservation persistence
========================================================= */

describe("Domain creation reservation persistence", () => {
  it("reads exactly one available name reservation", async () => {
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

  it("creates the canonical reservation document", async () => {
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
        scope: harness.identity.scope,
        normalizedName:
          harness.identity.normalizedName,
        createdAt: TIMESTAMP,
      },
    );
  });

  it("links the reservation to the created domain", async () => {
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

    expect(reservation.createdAt).toBe(
      entity.createdAt,
    );

    expect(entity.createdAt).toBe(TIMESTAMP);
  });

  it("completes the reservation read before staging writes", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.get.mock.invocationCallOrder[0],
    ).toBeLessThan(
      harness.create.mock.invocationCallOrder[0],
    );
  });

  it("stages the reservation before the domain document", async () => {
    const harness = createHarness();

    await harness.execute();

    expect(
      harness.create.mock.calls[0][0],
    ).toEqual(
      expect.objectContaining({
        path: harness.reservationPath,
      }),
    );

    expect(
      harness.create.mock.calls[1][0],
    ).toEqual(
      expect.objectContaining({
        path: harness.entityPath,
      }),
    );
  });
});

/* =========================================================
   Occupied reservation fixtures
========================================================= */

const HOLDER_ID = "existing-domain-001";

type DomainHarness = ReturnType<typeof createHarness>;

interface OccupiedReservationOptions {
  readonly holderId?: string;

  readonly holderName?: string;

  readonly archived?: boolean;

  readonly missingHolder?: boolean;

  readonly reservationChanges?: Record<string, unknown>;

  readonly holderChanges?: Record<string, unknown>;
}

function queueOccupiedReservation(
  harness: DomainHarness,
  options: OccupiedReservationOptions = {},
) {
  const holderId =
    options.holderId ?? HOLDER_ID;

  const holder =
    createGrowthDomainCandidate(
      {
        userId: USER_ID,
        generatedEntityId: holderId,
        timestamp: TIMESTAMP,
      },
      {
        name:
          options.holderName ??
          harness.context.request.payload.name,

        order: 0,
      },
    );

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

  const holderPath = [
    COLLECTIONS.USERS,
    USER_ID,
    COLLECTIONS.GROWTH_DOMAINS,
    holderId,
  ].join("/");

  harness.get.mockImplementationOnce(
    async (ref: DocumentReference) => {
      expect(ref.id).toBe(
        harness.reservationId,
      );

      expect(ref.path).toBe(
        harness.reservationPath,
      );

      return {
        id: harness.reservationId,

        exists: true,

        ref,

        data: () =>
          structuredClone(
            reservationDocument,
          ),
      };
    },
  );

  harness.get.mockImplementationOnce(
    async (ref: DocumentReference) => {
      expect(ref.id).toBe(holderId);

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

  return {
    holderId,
    holderPath,
    holderDocument,
    reservationDocument,
  };
}

/* =========================================================
   Legitimate naming conflicts
========================================================= */

describe("Domain creation naming conflicts", () => {
  it("rejects a name owned by an active domain", async () => {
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

  it("rejects a name owned by an archived domain", async () => {
    const harness = createHarness();

    queueOccupiedReservation(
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

    expect(harness.get).toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });

  it.each([
    "PROFESSIONAL DEVELOPMENT",
    "professional development",
    "Professional Development",
  ])(
    "rejects a capitalization-equivalent name: %s",
    async (holderName) => {
      const harness = createHarness();

      queueOccupiedReservation(
        harness,
        { holderName },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(harness.get).toHaveBeenCalledTimes(2);

      harness.expectNoWrites();
    },
  );

  it("loads the authoritative reservation holder", async () => {
    const harness = createHarness();

    const occupied =
      queueOccupiedReservation(harness);

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(harness.get).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        path: harness.reservationPath,
      }),
    );

    expect(harness.get).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        id: occupied.holderId,
        path: occupied.holderPath,
      }),
    );

    harness.expectNoWrites();
  });

  it("does not mutate the supplied request after a conflict", async () => {
    const harness = createHarness();

    queueOccupiedReservation(harness);

    const original = structuredClone(
      harness.context.request,
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(
      harness.context.request,
    ).toStrictEqual(original);

    harness.expectNoWrites();
  });
});

/* =========================================================
   Reservation holder integrity
========================================================= */

describe("Domain creation holder integrity", () => {
  it("classifies a missing reservation holder as corruption", async () => {
    const harness = createHarness();

    queueOccupiedReservation(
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

    expect(harness.get).toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });

  it("rejects a holder with a different canonical name", async () => {
    const harness = createHarness();

    queueOccupiedReservation(
      harness,
      {
        holderName: "Unrelated Domain",
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.get).toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });

  it("rejects an existing reservation owned by the generated entity", async () => {
    const harness = createHarness();

    queueOccupiedReservation(
      harness,
      {
        holderId: ENTITY_ID,
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(harness.get).toHaveBeenCalledTimes(2);

    harness.expectNoWrites();
  });

  it.each([
    [
      "incorrect identifier",
      { id: "incorrect-domain" },
    ],
    [
      "incorrect owner",
      { userId: "different-user" },
    ],
    [
      "incorrect discriminator",
      { kind: "category" },
    ],
    [
      "invalid version",
      { version: 0 },
    ],
    [
      "fractional version",
      { version: 1.5 },
    ],
    [
      "invalid schema version",
      { schemaVersion: 999 },
    ],
    [
      "invalid normalized name",
      { normalizedName: "incorrect-name" },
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
      "unknown persistence field",
      { unexpectedField: true },
    ],
    [
      "explicit undefined field",
      { description: undefined },
    ],
  ] as const)(
    "rejects a persisted holder with an %s",
    async (_label, holderChanges) => {
      const harness = createHarness();

      queueOccupiedReservation(
        harness,
        { holderChanges },
      );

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
   Stored reservation integrity
========================================================= */

describe("Domain creation reservation integrity", () => {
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
      "invalid holder identifier",
      { entityId: "" },
    ],
    [
      "incorrect normalized name",
      { normalizedName: "incorrect-name" },
    ],
    [
      "incorrect scope",
      { scope: { kind: "tag" } },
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
    "rejects a reservation with an %s",
    async (_label, reservationChanges) => {
      const harness = createHarness();

      queueOccupiedReservation(
        harness,
        { reservationChanges },
      );

      await expect(
        harness.execute(),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(harness.get).toHaveBeenCalledTimes(1);

      harness.expectNoWrites();
    },
  );
});

/* =========================================================
   Infrastructure read failures
========================================================= */

describe("Domain creation read failure propagation", () => {
  it("propagates reservation read failures unchanged", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Reservation read failed",
    );

    harness.get.mockRejectedValueOnce(
      failure,
    );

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

    harness.get.mockRejectedValueOnce(
      failure,
    );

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

describe("Domain creation transaction sequencing", () => {
  it("does not stage writes while the reservation read is pending", async () => {
    const harness = createHarness();

    let releaseRead!: () => void;

    const pendingRead = new Promise<void>(
      (resolve) => {
        releaseRead = resolve;
      },
    );

    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => {
        await pendingRead;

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
      expect(harness.get).toHaveBeenCalledTimes(1);

      harness.expectNoWrites();
    } finally {
      releaseRead();

      await execution;
    }

    expect(harness.create).toHaveBeenCalledTimes(2);
  });

  it("does not stage writes while holder validation is pending", async () => {
    const harness = createHarness();

    const occupied =
      queueOccupiedReservation(harness);

    let releaseHolder!: () => void;

    let signalHolderRead!: () => void;

    const pendingHolder = new Promise<void>(
      (resolve) => {
        releaseHolder = resolve;
      },
    );

    const holderReadStarted = new Promise<void>(
      (resolve) => {
        signalHolderRead = resolve;
      },
    );

    harness.get.mockReset();

    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => ({
        id: harness.reservationId,
        exists: true,
        ref,
        data: () =>
          structuredClone(
            occupied.reservationDocument,
          ),
      }),
    );

    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => {
        signalHolderRead();

        await pendingHolder;

        return {
          id: occupied.holderId,
          exists: true,
          ref,
          data: () =>
            structuredClone(
              occupied.holderDocument,
            ),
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
      await Promise.race([
        holderReadStarted,
        execution,
      ]);

      expect(harness.get).toHaveBeenCalledTimes(2);

      harness.expectNoWrites();
    } finally {
      releaseHolder();

      await outcome;
    }

    harness.expectNoWrites();
  });

  it("performs no additional reads after staging the first write", async () => {
    const harness = createHarness();

    let writesStarted = false;

    harness.get.mockImplementation(
      async (ref: DocumentReference) => {
        expect(writesStarted).toBe(false);

        return {
          id: harness.reservationId,
          exists: false,
          ref,
          data: () => undefined,
        };
      },
    );

    harness.create.mockImplementation(() => {
      writesStarted = true;
    });

    await harness.execute();

    expect(harness.get).toHaveBeenCalledTimes(1);

    expect(harness.create).toHaveBeenCalledTimes(2);
  });

  it("stages writes only after the reservation snapshot has been consumed", async () => {
    const harness = createHarness();

    let snapshotConsumed = false;

    harness.get.mockImplementationOnce(
      async (ref: DocumentReference) => ({
        id: harness.reservationId,

        get exists() {
          snapshotConsumed = true;

          return false;
        },

        ref,

        data: () => undefined,
      }),
    );

    harness.create.mockImplementation(() => {
      expect(snapshotConsumed).toBe(true);
    });

    await harness.execute();

    expect(snapshotConsumed).toBe(true);

    expect(harness.create).toHaveBeenCalledTimes(2);
  });

  it("returns success only after both writes have been staged", async () => {
    const harness = createHarness();

    const events: string[] = [];

    harness.create.mockImplementation(
      (ref: DocumentReference) => {
        events.push(ref.path);
      },
    );

    const result = await harness.execute();

    events.push("result");

    expect(events).toEqual([
      harness.reservationPath,
      harness.entityPath,
      "result",
    ]);

    expect(result.changed).toBe(true);
  });
});

/* =========================================================
   Persistence failure propagation
========================================================= */

describe("Domain creation persistence failures", () => {
  it.each([
    "Permission denied",
    "Reservation already exists",
    "Transaction is no longer active",
    "Firestore unavailable",
  ])(
    "propagates reservation staging failure: %s",
    async (message) => {
      const harness = createHarness();

      const failure = new Error(message);

      harness.create.mockImplementationOnce(
        () => {
          throw failure;
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.create).toHaveBeenCalledTimes(1);

      expect(harness.create).toHaveBeenCalledWith(
        expect.objectContaining({
          path: harness.reservationPath,
        }),
        expect.anything(),
      );

      expect(harness.set).not.toHaveBeenCalled();

      expect(harness.update).not.toHaveBeenCalled();

      expect(harness.remove).not.toHaveBeenCalled();
    },
  );

  it.each([
    "Permission denied",
    "Generated entity already exists",
    "Transaction is no longer active",
    "Firestore unavailable",
  ])(
    "propagates entity staging failure: %s",
    async (message) => {
      const harness = createHarness();

      const failure = new Error(message);

      harness.create.mockImplementationOnce(
        () => undefined,
      );

      harness.create.mockImplementationOnce(
        () => {
          throw failure;
        },
      );

      await expect(
        harness.execute(),
      ).rejects.toBe(failure);

      expect(harness.create).toHaveBeenCalledTimes(2);

      expect(harness.create).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          path: harness.entityPath,
        }),
        expect.anything(),
      );

      expect(harness.set).not.toHaveBeenCalled();

      expect(harness.update).not.toHaveBeenCalled();

      expect(harness.remove).not.toHaveBeenCalled();
    },
  );

  it("does not attempt compensating writes after a staging failure", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Entity staging failed",
    );

    harness.create
      .mockImplementationOnce(() => undefined)
      .mockImplementationOnce(() => {
        throw failure;
      });

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.create).toHaveBeenCalledTimes(2);

    expect(harness.remove).not.toHaveBeenCalled();

    expect(harness.set).not.toHaveBeenCalled();

    expect(harness.update).not.toHaveBeenCalled();
  });

  it("does not retry a failed write within the handler", async () => {
    const harness = createHarness();

    const failure = new Error(
      "Transient transaction failure",
    );

    harness.create.mockImplementationOnce(
      () => {
        throw failure;
      },
    );

    await expect(
      harness.execute(),
    ).rejects.toBe(failure);

    expect(harness.get).toHaveBeenCalledTimes(1);

    expect(harness.create).toHaveBeenCalledTimes(1);
  });

  it("does not mutate the request after a persistence failure", async () => {
    const harness = createHarness();

    const original = structuredClone(
      harness.context.request,
    );

    const failure = new Error(
      "Persistence failed",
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
      harness.context.request,
    ).toStrictEqual(original);
  });
});

/* =========================================================
   Independent execution isolation
========================================================= */

describe("Domain creation execution isolation", () => {
  it("isolates independent transaction executions", async () => {
    const first = createHarness({
      name: "First Domain",
      order: 0,
    });

    const second = createHarness({
      name: "Second Domain",
      order: 1,
    });

    await Promise.all([
      first.execute(),
      second.execute(),
    ]);

    expect(first.get).toHaveBeenCalledTimes(1);

    expect(second.get).toHaveBeenCalledTimes(1);

    expect(first.create).toHaveBeenCalledTimes(2);

    expect(second.create).toHaveBeenCalledTimes(2);

    expect(first.reservationId).not.toBe(
      second.reservationId,
    );

    expect(first.create).toHaveBeenCalledWith(
      expect.objectContaining({
        path: first.entityPath,
      }),
      expect.objectContaining({
        name: "First Domain",
      }),
    );

    expect(second.create).toHaveBeenCalledWith(
      expect.objectContaining({
        path: second.entityPath,
      }),
      expect.objectContaining({
        name: "Second Domain",
      }),
    );
  });

  it("does not leak a naming conflict into another execution", async () => {
    const conflicting = createHarness();

    const available = createHarness();

    queueOccupiedReservation(conflicting);

    await Promise.all([
      expect(
        conflicting.execute(),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      }),

      expect(
        available.execute(),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 1,
        changed: true,
      }),
    ]);

    conflicting.expectNoWrites();

    expect(
      available.create,
    ).toHaveBeenCalledTimes(2);
  });

  it("does not leak a persistence failure into another execution", async () => {
    const failing = createHarness();

    const successful = createHarness();

    const failure = new Error(
      "First transaction failed",
    );

    failing.create.mockImplementationOnce(
      () => {
        throw failure;
      },
    );

    await Promise.all([
      expect(
        failing.execute(),
      ).rejects.toBe(failure),

      expect(
        successful.execute(),
      ).resolves.toStrictEqual({
        entityId: ENTITY_ID,
        version: 1,
        changed: true,
      }),
    ]);

    expect(failing.create).toHaveBeenCalledTimes(1);

    expect(successful.create).toHaveBeenCalledTimes(2);
  });

  it("allows a fresh execution after a previous read failure", async () => {
    const first = createHarness();

    const failure = new Error(
      "Temporary read failure",
    );

    first.get.mockRejectedValueOnce(failure);

    await expect(
      first.execute(),
    ).rejects.toBe(failure);

    first.expectNoWrites();

    const second = createHarness();

    await expect(
      second.execute(),
    ).resolves.toStrictEqual({
      entityId: ENTITY_ID,
      version: 1,
      changed: true,
    });

    expect(second.create).toHaveBeenCalledTimes(2);
  });
});
