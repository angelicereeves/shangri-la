import {
  afterAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  initializeApp,
  deleteApp,
} from "firebase-admin/app";

import {
  getFirestore,
  type Transaction,
} from "firebase-admin/firestore";

import { COLLECTIONS } from "@/config/database";

import type {
  CollaborativeMutationContext,
} from "@/types/relationship/collaboration";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthCollaborativeMutationIdentity,
} from "./growthMutationIdentity";

import {
  createGrowthCollaborativeReceiptFingerprint,
} from "./growthReceiptFingerprint";

import {
  prepareGrowthOperationReceipt,
  type GrowthReceiptPreparationOptions,
} from "./growthReceiptPersistence";

const app = initializeApp(
  {
    projectId: "demo-growth-receipt-persistence",
  },
  "growth-receipt-persistence-tests",
);

const database = getFirestore(app);

afterAll(async () => {
  await deleteApp(app);
});

const BASE_CONTEXT: CollaborativeMutationContext = {
  mutationId: "mutation-a",
  actorUserId: "collaborator-a",
  ownerUserId: "owner-a",
  connectionId: "connection-a",
  grantId: "grant-a",
  grantRevision: 1,
  resource: {
    module: "growth",
    resourceType: "skill",
    resourceId: "skill-a",
    ownerUserId: "owner-a",
  },
  operation: "configuration.edit",
  capability: "configuration.edit",
  occurredAt: "2026-12-29T10:00:00.000Z",
};

const BASE_PAYLOAD = {
  entityId: "skill-a",
  expectedVersion: 1,
  changes: {
    title: "Updated skill",
  },
};

const BASE_RESULT = {
  entityId: "skill-a",
  version: 2,
  changed: true,
};

function createFixture(exists = false) {
  const get = vi.fn().mockResolvedValue({
    exists,
  });

  const create = vi.fn();
  const set = vi.fn();
  const update = vi.fn();
  const deleteDocument = vi.fn();

  const transaction = {
    get,
    create,
    set,
    update,
    delete: deleteDocument,
  } as unknown as Transaction;

  const options: GrowthReceiptPreparationOptions = {
    database,
    transaction,
    context: structuredClone(BASE_CONTEXT),
    operationType: "skill.updateSkill",
    payload: structuredClone(BASE_PAYLOAD),
    result: structuredClone(BASE_RESULT),
  };

  return {
    transaction,
    options,
    get,
    create,
    set,
    update,
    deleteDocument,

    prepare(
      overrides: Partial<
        GrowthReceiptPreparationOptions
      > = {},
    ) {
      return prepareGrowthOperationReceipt({
        ...options,
        ...overrides,
      });
    },
  };
}

function expectNoWrites(
  fixture: ReturnType<typeof createFixture>,
): void {
  expect(fixture.create).not.toHaveBeenCalled();
  expect(fixture.set).not.toHaveBeenCalled();
  expect(fixture.update).not.toHaveBeenCalled();
  expect(fixture.deleteDocument).not.toHaveBeenCalled();
}

function expectIntegrityFailure(
  action: () => unknown,
): void {
  let capturedError: unknown;

  try {
    action();
  } catch (error) {
    capturedError = error;
  }

  expect(capturedError)
    .toBeInstanceOf(GrowthDomainError);

  expect(capturedError).toMatchObject({
    code: "INTEGRITY_ERROR",
  });
}

/* =========================================================
   Preparation and persistence
========================================================= */

describe("Prepared Growth receipt persistence", () => {
  it("prepares a receipt without writing documents", async () => {
    const fixture = createFixture();

    const prepared = await fixture.prepare();

    expect(typeof prepared.persist).toBe("function");
    expect(fixture.get).toHaveBeenCalledTimes(1);

    expectNoWrites(fixture);
  });

  it("returns a frozen persistence contract", async () => {
    const fixture = createFixture();

    const prepared = await fixture.prepare();

    expect(Object.isFrozen(prepared)).toBe(true);
  });

  it("creates exactly one canonical Growth receipt", async () => {
    const fixture = createFixture();

    const prepared = await fixture.prepare();

    prepared.persist(fixture.transaction);

    expect(fixture.create).toHaveBeenCalledTimes(1);

    expect(fixture.set).not.toHaveBeenCalled();
    expect(fixture.update).not.toHaveBeenCalled();
    expect(fixture.deleteDocument).not.toHaveBeenCalled();
  });

  it("uses the exact owner-scoped receipt reference", async () => {
    const fixture = createFixture();

    const identity =
      createGrowthCollaborativeMutationIdentity(
        BASE_CONTEXT,
      );

    const prepared = await fixture.prepare();

    prepared.persist(fixture.transaction);

    const [reference] =
      fixture.create.mock.calls[0];

    expect(reference.path).toBe([
      COLLECTIONS.USERS,
      BASE_CONTEXT.ownerUserId,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
      identity.operationId,
    ].join("/"));

    expect(reference.firestore).toBe(database);
  });

  it("reads and creates the same receipt document", async () => {
    const fixture = createFixture();

    const prepared = await fixture.prepare();

    prepared.persist(fixture.transaction);

    const [readReference] =
      fixture.get.mock.calls[0];

    const [writeReference] =
      fixture.create.mock.calls[0];

    expect(
      readReference.isEqual(writeReference),
    ).toBe(true);
  });

  it("persists the expected canonical receipt data", async () => {
    const fixture = createFixture();

    const identity =
      createGrowthCollaborativeMutationIdentity(
        BASE_CONTEXT,
      );

    const fingerprint =
      createGrowthCollaborativeReceiptFingerprint({
        actorUserId: BASE_CONTEXT.actorUserId,
        ownerUserId: BASE_CONTEXT.ownerUserId,
        mutationId: BASE_CONTEXT.mutationId,
        operationType: "skill.updateSkill",
        payload: BASE_PAYLOAD,
      });

    const prepared = await fixture.prepare();

    prepared.persist(fixture.transaction);

    const [, data] =
      fixture.create.mock.calls[0];

    expect(data).toMatchObject({
      id: identity.operationId,
      userId: BASE_CONTEXT.ownerUserId,
      operationType: "skill.updateSkill",
      requestFingerprint: fingerprint,
      completedAt: BASE_CONTEXT.occurredAt,
      result: BASE_RESULT,
    });

    expect(data).not.toHaveProperty("payload");
    expect(data).not.toHaveProperty("actorUserId");
    expect(data).not.toHaveProperty("mutationId");
  });

  it("performs all receipt reads before persistence", async () => {
    const fixture = createFixture();

    const prepared = await fixture.prepare();

    prepared.persist(fixture.transaction);

    expect(fixture.get).toHaveBeenCalledTimes(1);

    expect(
      fixture.get.mock.invocationCallOrder[0],
    ).toBeLessThan(
      fixture.create.mock.invocationCallOrder[0],
    );
  });
});

/* =========================================================
   Successful no-op receipts
========================================================= */

describe("Prepared Growth no-op receipts", () => {
  it("prepares and persists a successful no-op receipt", async () => {
    const fixture = createFixture();

    const result = {
      entityId: "skill-a",
      version: 1,
      changed: false,
    };

    const prepared = await fixture.prepare({
      result,
    });

    expectNoWrites(fixture);

    prepared.persist(fixture.transaction);

    expect(fixture.create).toHaveBeenCalledTimes(1);

    expect(
      fixture.create.mock.calls[0][1].result,
    ).toEqual(result);
  });

  it("does not perform resource updates for a no-op receipt", async () => {
    const fixture = createFixture();

    const prepared = await fixture.prepare({
      result: {
        entityId: "skill-a",
        version: 1,
        changed: false,
      },
    });

    prepared.persist(fixture.transaction);

    expect(fixture.set).not.toHaveBeenCalled();
    expect(fixture.update).not.toHaveBeenCalled();
    expect(fixture.deleteDocument).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Transaction binding and single-use protection
========================================================= */

describe("Prepared Growth receipt transaction isolation", () => {
  it("rejects persistence through a different transaction", async () => {
    const fixture = createFixture();
    const other = createFixture();

    const prepared = await fixture.prepare();

    expectIntegrityFailure(() =>
      prepared.persist(other.transaction),
    );

    expectNoWrites(fixture);
    expectNoWrites(other);
  });

  it("allows the original transaction after a wrong-transaction attempt", async () => {
    const fixture = createFixture();
    const other = createFixture();

    const prepared = await fixture.prepare();

    expectIntegrityFailure(() =>
      prepared.persist(other.transaction),
    );

    prepared.persist(fixture.transaction);

    expect(fixture.create).toHaveBeenCalledTimes(1);
    expectNoWrites(other);
  });

  it("rejects duplicate persistence", async () => {
    const fixture = createFixture();

    const prepared = await fixture.prepare();

    prepared.persist(fixture.transaction);

    expectIntegrityFailure(() =>
      prepared.persist(fixture.transaction),
    );

    expect(fixture.create).toHaveBeenCalledTimes(1);
  });

  it("rejects reuse after a persistence failure", async () => {
    const fixture = createFixture();

    const failure = new Error(
      "Receipt creation failed.",
    );

    fixture.create.mockImplementation(() => {
      throw failure;
    });

    const prepared = await fixture.prepare();

    expect(() =>
      prepared.persist(fixture.transaction),
    ).toThrow(failure);

    expectIntegrityFailure(() =>
      prepared.persist(fixture.transaction),
    );

    expect(fixture.create).toHaveBeenCalledTimes(1);
  });

  it("supports independent preparation on transaction retry", async () => {
    const first = createFixture();
    const second = createFixture();

    const firstPrepared = await first.prepare();
    const secondPrepared = await second.prepare();

    firstPrepared.persist(first.transaction);
    secondPrepared.persist(second.transaction);

    const [firstReference, firstData] =
      first.create.mock.calls[0];

    const [secondReference, secondData] =
      second.create.mock.calls[0];

    expect(firstReference.isEqual(secondReference))
      .toBe(true);

    expect(firstData).toEqual(secondData);
  });
});

/* =========================================================
   Existing receipt collision protection
========================================================= */

describe("Prepared Growth receipt collision protection", () => {
  it("rejects an occupied operation receipt", async () => {
    const fixture = createFixture(true);

    await expect(
      fixture.prepare(),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expectNoWrites(fixture);
  });

  it("does not inspect occupied receipt contents", async () => {
    const fixture = createFixture();

    const data = vi.fn(() => {
      throw new Error("Private receipt content.");
    });

    fixture.get.mockResolvedValue({
      exists: true,
      data,
    });

    await expect(
      fixture.prepare(),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(data).not.toHaveBeenCalled();

    expectNoWrites(fixture);
  });

  it("checks receipt availability again on retry", async () => {
    const fixture = createFixture();

    await fixture.prepare();

    fixture.get.mockResolvedValue({
      exists: true,
    });

    await expect(
      fixture.prepare(),
    ).rejects.toMatchObject({
      code: "OPERATION_ID_CONFLICT",
    });

    expect(fixture.get).toHaveBeenCalledTimes(2);

    expectNoWrites(fixture);
  });

  it("propagates receipt read failures", async () => {
    const fixture = createFixture();

    const failure = new Error(
      "Firestore read failed.",
    );

    fixture.get.mockRejectedValue(failure);

    await expect(
      fixture.prepare(),
    ).rejects.toBe(failure);

    expectNoWrites(fixture);
  });
});

/* =========================================================
   Context and metadata validation
========================================================= */

describe("Prepared Growth receipt context validation", () => {
  it.each([
    {
      actorUserId: "",
    },
    {
      actorUserId: BASE_CONTEXT.ownerUserId,
    },
    {
      ownerUserId: "different-owner",
    },
    {
      mutationId: "invalid/path",
    },
    {
      grantRevision: 0,
    },
    {
      occurredAt: "invalid",
    },
    {
      occurredAt: "2026-12-29",
    },
  ])("rejects invalid context %j", async (overrides) => {
    const fixture = createFixture();

    await expect(
      fixture.prepare({
        context: {
          ...BASE_CONTEXT,
          ...overrides,
        },
      }),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(fixture.get).not.toHaveBeenCalled();

    expectNoWrites(fixture);
  });

  it("rejects non-Growth resource contexts", async () => {
    const fixture = createFixture();

    await expect(
      fixture.prepare({
        context: {
          ...BASE_CONTEXT,
          resource: {
            ...BASE_CONTEXT.resource,
            module: "goals",
            resourceType: "goal",
          },
        },
      }),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(fixture.get).not.toHaveBeenCalled();

    expectNoWrites(fixture);
  });

  it("uses the trusted context timestamp", async () => {
    const fixture = createFixture();

    const occurredAt =
      "2026-12-29T14:30:00.000Z";

    const prepared = await fixture.prepare({
      context: {
        ...BASE_CONTEXT,
        occurredAt,
      },
    });

    prepared.persist(fixture.transaction);

    expect(
      fixture.create.mock.calls[0][1].completedAt,
    ).toBe(occurredAt);
  });
});

/* =========================================================
   Canonical mutation target validation
========================================================= */

describe("Prepared Growth receipt target validation", () => {
  it("rejects a result targeting another entity", async () => {
    const fixture = createFixture();

    await expect(
      fixture.prepare({
        result: {
          ...BASE_RESULT,
          entityId: "different-skill",
        },
      }),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(fixture.get).not.toHaveBeenCalled();

    expectNoWrites(fixture);
  });

  it("rejects a mismatched canonical payload target", async () => {
    const fixture = createFixture();

    await expect(
      fixture.prepare({
        payload: {
          ...BASE_PAYLOAD,
          entityId: "different-skill",
        },
      }),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectNoWrites(fixture);
  });

  it.each([
    null,
    undefined,
    {},
    {
      entityId: "skill-a",
      version: 0,
      changed: true,
    },
    {
      entityId: "skill-a",
      version: 2,
      changed: "true",
    },
    {
      ...BASE_RESULT,
      privateNotes: "Private owner information",
    },
  ])("rejects invalid mutation results %#", async (result) => {
    const fixture = createFixture();

    await expect(
      fixture.prepare({ result }),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(fixture.get).not.toHaveBeenCalled();

    expectNoWrites(fixture);
  });
});

/* =========================================================
   Canonical serialization
========================================================= */

describe("Prepared Growth receipt canonical serialization", () => {
  it.each([
    null,
    undefined,
    "invalid",
    {
      ...BASE_PAYLOAD,
      unused: undefined,
    },
    {
      ...BASE_PAYLOAD,
      value: NaN,
    },
    {
      ...BASE_PAYLOAD,
      value: Infinity,
    },
    {
      ...BASE_PAYLOAD,
      value: new Date(),
    },
    {
      ...BASE_PAYLOAD,
      value: () => undefined,
    },
  ])("rejects noncanonical payloads %#", async (payload) => {
    const fixture = createFixture();

    await expect(
      fixture.prepare({ payload }),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(fixture.get).not.toHaveBeenCalled();

    expectNoWrites(fixture);
  });

  it("rejects circular payloads", async () => {
    const fixture = createFixture();

    const payload: Record<string, unknown> = {
      ...BASE_PAYLOAD,
    };

    payload.circular = payload;

    await expect(
      fixture.prepare({ payload }),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectNoWrites(fixture);
  });

  it("rejects accessors without invoking them", async () => {
    const fixture = createFixture();

    const getter = vi.fn(() => "private");

    const payload = {
      ...BASE_PAYLOAD,
    };

    Object.defineProperty(payload, "private", {
      enumerable: true,
      get: getter,
    });

    await expect(
      fixture.prepare({ payload }),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(getter).not.toHaveBeenCalled();

    expectNoWrites(fixture);
  });
});

/* =========================================================
   Mutable input isolation
========================================================= */

describe("Prepared Growth receipt input isolation", () => {
  it("does not retain mutable context references", async () => {
    const fixture = createFixture();

    const context =
      structuredClone(BASE_CONTEXT);

    const prepared = await fixture.prepare({
      context,
    });

    Object.assign(context, {
      ownerUserId: "different-owner",
      mutationId: "different-mutation",
      occurredAt: "2026-12-30T10:00:00.000Z",
    });

    prepared.persist(fixture.transaction);

    const [reference, data] =
      fixture.create.mock.calls[0];

    expect(reference.path.split("/")[1])
      .toBe(BASE_CONTEXT.ownerUserId);

    expect(data.userId)
      .toBe(BASE_CONTEXT.ownerUserId);

    expect(data.completedAt)
      .toBe(BASE_CONTEXT.occurredAt);
  });

  it("does not retain mutable result references", async () => {
    const fixture = createFixture();

    const result = structuredClone(BASE_RESULT);

    const prepared = await fixture.prepare({
      result,
    });

    result.entityId = "different-skill";
    result.version = 999;
    result.changed = false;

    prepared.persist(fixture.transaction);

    expect(
      fixture.create.mock.calls[0][1].result,
    ).toEqual(BASE_RESULT);
  });

  it("does not retain mutable payload references", async () => {
    const fixture = createFixture();

    const payload = structuredClone(BASE_PAYLOAD);

    const expectedFingerprint =
      createGrowthCollaborativeReceiptFingerprint({
        actorUserId: BASE_CONTEXT.actorUserId,
        ownerUserId: BASE_CONTEXT.ownerUserId,
        mutationId: BASE_CONTEXT.mutationId,
        operationType: "skill.updateSkill",
        payload,
      });

    const prepared = await fixture.prepare({
      payload,
    });

    payload.entityId = "different-skill";
    payload.expectedVersion = 999;
    payload.changes.title = "Different title";

    prepared.persist(fixture.transaction);

    expect(
      fixture.create.mock.calls[0][1]
        .requestFingerprint,
    ).toBe(expectedFingerprint);
  });

  it("does not modify supplied preparation inputs", async () => {
    const fixture = createFixture();

    const context = structuredClone(BASE_CONTEXT);
    const payload = structuredClone(BASE_PAYLOAD);
    const result = structuredClone(BASE_RESULT);

    const prepared = await fixture.prepare({
      context,
      payload,
      result,
    });

    prepared.persist(fixture.transaction);

    expect(context).toEqual(BASE_CONTEXT);
    expect(payload).toEqual(BASE_PAYLOAD);
    expect(result).toEqual(BASE_RESULT);
  });
});
