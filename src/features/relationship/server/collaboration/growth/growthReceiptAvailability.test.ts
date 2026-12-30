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

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  createGrowthCollaborativeMutationIdentity,
} from "./growthMutationIdentity";

import {
  assertGrowthCollaborativeReceiptAvailable,
} from "./growthReceiptAvailability";

const app = initializeApp(
  {
    projectId: "demo-growth-receipt-availability",
  },
  "growth-receipt-availability-tests",
);

const database = getFirestore(app);

afterAll(async () => {
  await deleteApp(app);
});

const BASE_IDENTITY = {
  actorUserId: "collaborator-a",
  ownerUserId: "owner-a",
  mutationId: "mutation-a",
};

function createFixture(
  snapshot: {
    exists: boolean;
    data?: () => unknown;
  } = {
    exists: false,
  },
) {
  const get = vi.fn().mockResolvedValue(snapshot);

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

  return {
    transaction,
    get,
    create,
    set,
    update,
    deleteDocument,
  };
}

async function expectReceiptConflict(
  action: () => Promise<unknown>,
): Promise<void> {
  let capturedError: unknown;

  try {
    await action();
  } catch (error) {
    capturedError = error;
  }

  expect(capturedError)
    .toBeInstanceOf(GrowthDomainError);

  expect(capturedError).toMatchObject({
    code: "OPERATION_ID_CONFLICT",
    message:
      "Collaborative Growth operation identity is unavailable.",
  });
}

/* =========================================================
   Transactional receipt availability
========================================================= */

describe("Collaborative Growth receipt availability", () => {
  it("allows an unoccupied operation identifier", async () => {
    const fixture = createFixture();

    await expect(
      assertGrowthCollaborativeReceiptAvailable({
        database,
        transaction: fixture.transaction,
        identity: BASE_IDENTITY,
      }),
    ).resolves.toBeUndefined();

    expect(fixture.get).toHaveBeenCalledTimes(1);
  });

  it("reads the exact canonical owner receipt path", async () => {
    const fixture = createFixture();

    const identity =
      createGrowthCollaborativeMutationIdentity(
        BASE_IDENTITY,
      );

    await assertGrowthCollaborativeReceiptAvailable({
      database,
      transaction: fixture.transaction,
      identity: BASE_IDENTITY,
    });

    const reference = fixture.get.mock.calls[0][0];

    expect(reference.path).toBe([
      COLLECTIONS.USERS,
      BASE_IDENTITY.ownerUserId,
      COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
      identity.operationId,
    ].join("/"));

    expect(reference.firestore).toBe(database);
  });

  it("does not read a collaborator-owned receipt", async () => {
    const fixture = createFixture();

    await assertGrowthCollaborativeReceiptAvailable({
      database,
      transaction: fixture.transaction,
      identity: BASE_IDENTITY,
    });

    const reference = fixture.get.mock.calls[0][0];

    expect(reference.path.split("/")[1])
      .toBe(BASE_IDENTITY.ownerUserId);

    expect(reference.path.split("/")[1])
      .not.toBe(BASE_IDENTITY.actorUserId);
  });

  it("does not perform any transaction writes", async () => {
    const fixture = createFixture();

    await assertGrowthCollaborativeReceiptAvailable({
      database,
      transaction: fixture.transaction,
      identity: BASE_IDENTITY,
    });

    expect(fixture.create).not.toHaveBeenCalled();
    expect(fixture.set).not.toHaveBeenCalled();
    expect(fixture.update).not.toHaveBeenCalled();
    expect(fixture.deleteDocument).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Existing receipt rejection
========================================================= */

describe("Collaborative Growth occupied receipt rejection", () => {
  it.each([
    {
      description: "owner-generated receipt",
      data: {
        userId: "owner-a",
        operationType: "skill.updateSkill",
        requestFingerprint: "a".repeat(64),
      },
    },
    {
      description: "collaborative receipt",
      data: {
        userId: "owner-a",
        operationType: "skill.updateSkill",
        requestFingerprint: "b".repeat(64),
      },
    },
    {
      description: "malformed receipt",
      data: {
        invalid: true,
      },
    },
    {
      description: "empty receipt",
      data: {},
    },
    {
      description: "unexpected owner receipt",
      data: {
        userId: "another-owner",
      },
    },
    {
      description: "unexpected operation receipt",
      data: {
        operationType: "skill.archiveSkill",
      },
    },
    {
      description: "undefined receipt data",
      data: undefined,
    },
  ])("rejects $description", async ({ data }) => {
    const fixture = createFixture({
      exists: true,
      data: () => data,
    });

    await expectReceiptConflict(() =>
      assertGrowthCollaborativeReceiptAvailable({
        database,
        transaction: fixture.transaction,
        identity: BASE_IDENTITY,
      }),
    );

    expect(fixture.get).toHaveBeenCalledTimes(1);

    expect(fixture.create).not.toHaveBeenCalled();
    expect(fixture.set).not.toHaveBeenCalled();
    expect(fixture.update).not.toHaveBeenCalled();
    expect(fixture.deleteDocument).not.toHaveBeenCalled();
  });

  it("does not inspect private existing receipt content", async () => {
    const data = vi.fn(() => {
      throw new Error(
        "Existing receipt content must not be accessed.",
      );
    });

    const fixture = createFixture({
      exists: true,
      data,
    });

    await expectReceiptConflict(() =>
      assertGrowthCollaborativeReceiptAvailable({
        database,
        transaction: fixture.transaction,
        identity: BASE_IDENTITY,
      }),
    );

    expect(data).not.toHaveBeenCalled();
  });

  it("does not inspect data on a missing receipt", async () => {
    const data = vi.fn();

    const fixture = createFixture({
      exists: false,
      data,
    });

    await assertGrowthCollaborativeReceiptAvailable({
      database,
      transaction: fixture.transaction,
      identity: BASE_IDENTITY,
    });

    expect(data).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Account and mutation isolation
========================================================= */

describe("Collaborative Growth receipt availability isolation", () => {
  it.each([
    {
      actorUserId: "collaborator-b",
    },
    {
      ownerUserId: "owner-b",
    },
    {
      mutationId: "mutation-b",
    },
  ])("isolates changed identity %j", async (overrides) => {
    const first = createFixture();
    const second = createFixture();

    await assertGrowthCollaborativeReceiptAvailable({
      database,
      transaction: first.transaction,
      identity: BASE_IDENTITY,
    });

    await assertGrowthCollaborativeReceiptAvailable({
      database,
      transaction: second.transaction,
      identity: {
        ...BASE_IDENTITY,
        ...overrides,
      },
    });

    expect(first.get.mock.calls[0][0].path)
      .not.toBe(second.get.mock.calls[0][0].path);
  });

  it("uses the same receipt path across repeated attempts", async () => {
    const fixture = createFixture();

    for (let attempt = 0; attempt < 10; attempt++) {
      await assertGrowthCollaborativeReceiptAvailable({
        database,
        transaction: fixture.transaction,
        identity: BASE_IDENTITY,
      });
    }

    const paths = fixture.get.mock.calls.map(
      ([reference]) => reference.path,
    );

    expect(new Set(paths).size).toBe(1);
    expect(fixture.get).toHaveBeenCalledTimes(10);
  });

  it("checks availability again on every attempt", async () => {
    const fixture = createFixture();

    await assertGrowthCollaborativeReceiptAvailable({
      database,
      transaction: fixture.transaction,
      identity: BASE_IDENTITY,
    });

    fixture.get.mockResolvedValue({
      exists: true,
    });

    await expectReceiptConflict(() =>
      assertGrowthCollaborativeReceiptAvailable({
        database,
        transaction: fixture.transaction,
        identity: BASE_IDENTITY,
      }),
    );

    expect(fixture.get).toHaveBeenCalledTimes(2);
  });
});

/* =========================================================
   Failure handling
========================================================= */

describe("Collaborative Growth receipt availability failures", () => {
  it.each([
    { actorUserId: "" },
    { ownerUserId: "invalid/path" },
    { mutationId: "" },
    { actorUserId: BASE_IDENTITY.ownerUserId },
  ])("rejects invalid identity before reading %j", async (overrides) => {
    const fixture = createFixture();

    await expect(
      assertGrowthCollaborativeReceiptAvailable({
        database,
        transaction: fixture.transaction,
        identity: {
          ...BASE_IDENTITY,
          ...overrides,
        },
      }),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(fixture.get).not.toHaveBeenCalled();
  });

  it("propagates transaction read failures", async () => {
    const fixture = createFixture();

    const failure = new Error(
      "Firestore transaction read failed.",
    );

    fixture.get.mockRejectedValue(failure);

    await expect(
      assertGrowthCollaborativeReceiptAvailable({
        database,
        transaction: fixture.transaction,
        identity: BASE_IDENTITY,
      }),
    ).rejects.toBe(failure);

    expect(fixture.create).not.toHaveBeenCalled();
    expect(fixture.set).not.toHaveBeenCalled();
    expect(fixture.update).not.toHaveBeenCalled();
    expect(fixture.deleteDocument).not.toHaveBeenCalled();
  });

  it("does not retry failed transaction reads independently", async () => {
    const fixture = createFixture();

    fixture.get.mockRejectedValue(
      new Error("Transaction failure."),
    );

    await expect(
      assertGrowthCollaborativeReceiptAvailable({
        database,
        transaction: fixture.transaction,
        identity: BASE_IDENTITY,
      }),
    ).rejects.toThrow("Transaction failure.");

    expect(fixture.get).toHaveBeenCalledTimes(1);
  });
});
