import {
  afterAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  initializeApp,
  deleteApp,
} from "firebase-admin/app";

import {
  getFirestore,
  type Transaction,
} from "firebase-admin/firestore";

vi.mock("server-only", () => ({}));

import { COLLECTIONS } from "@/config/database";

import {
  growthAdminCollection,
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  createGrowthTransactionStaging,
} from "./growthTransactionStaging";

const app = initializeApp(
  { projectId: "demo-growth-staging" },
  "growth-staging-tests",
);

const otherApp = initializeApp(
  { projectId: "demo-growth-staging" },
  "growth-staging-other-tests",
);

const database = getFirestore(app);
const otherDatabase = getFirestore(otherApp);

const OWNER = "owner-a";
const ITEM = "learning-item-a";

afterAll(async () => {
  await Promise.all([
    deleteApp(app),
    deleteApp(otherApp),
  ]);
});

function itemReference(
  owner = OWNER,
  id = ITEM,
) {
  return growthAdminDocument(
    database,
    owner,
    COLLECTIONS.GROWTH_LEARNING_ITEMS,
    id,
  );
}

function unitsQuery(item = ITEM) {
  return growthAdminCollection(
    database,
    OWNER,
    COLLECTIONS.GROWTH_LEARNING_UNITS,
  ).where("learningItemId", "==", item);
}

function fixture() {
  const native = {
    get: vi.fn(),
    create: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
    update: vi.fn(),
    getAll: vi.fn(),
  };

  const nativeTransaction =
    native as unknown as Transaction;

  const authorizeWrite = vi.fn();

  const staging = createGrowthTransactionStaging({
    database,
    transaction: nativeTransaction,
    authorizeWrite,
    readScope: {
      ownerUserId: OWNER,
      documents: [
        {
          collection:
            COLLECTIONS.GROWTH_LEARNING_ITEMS,
          documentId: ITEM,
        },
      ],
      queries: [
        {
          collection:
            COLLECTIONS.GROWTH_LEARNING_UNITS,
          kind: "equality",
          field: "learningItemId",
          value: ITEM,
        },
      ],
    },
  });

  return {
    native,
    nativeTransaction,
    authorizeWrite,
    staging,
    transaction: staging.transaction,
  };
}

describe("Growth restricted transaction staging", () => {
  it("forwards authorized document reads", async () => {
    const f = fixture();
    const reference = itemReference();

    const snapshot = {
      exists: true,
      id: ITEM,
    };

    f.native.get.mockResolvedValueOnce(snapshot);

    await expect(
      f.transaction.get(reference),
    ).resolves.toBe(snapshot);

    expect(f.native.get)
      .toHaveBeenCalledExactlyOnceWith(reference);
  });

  it("forwards authorized query reads", async () => {
    const f = fixture();
    const query = unitsQuery();
    const snapshot = { docs: [] };

    f.native.get.mockResolvedValueOnce(snapshot);

    await expect(
      f.transaction.get(query),
    ).resolves.toBe(snapshot);

    expect(f.native.get)
      .toHaveBeenCalledExactlyOnceWith(query);
  });

  it("rejects unauthorized document reads before native access", async () => {
    const f = fixture();

    await expect(
      f.transaction.get(
        itemReference(OWNER, "other-item"),
      ),
    ).rejects.toThrow(
      "Growth read is outside the authorized collaboration scope.",
    );

    expect(f.native.get).not.toHaveBeenCalled();
    expect(() => f.staging.prepare()).toThrow();
  });

  it("rejects cross-account document reads", async () => {
    const f = fixture();

    await expect(
      f.transaction.get(
        itemReference("owner-b"),
      ),
    ).rejects.toThrow();

    expect(f.native.get).not.toHaveBeenCalled();
  });

  it("rejects unauthorized queries before native access", async () => {
    const f = fixture();

    await expect(
      f.transaction.get(
        unitsQuery("other-item"),
      ),
    ).rejects.toThrow();

    expect(f.native.get).not.toHaveBeenCalled();
    expect(() => f.staging.prepare()).toThrow();
  });

  it("rejects aggregate queries", async () => {
    const f = fixture();

    await expect(
      f.transaction.get(unitsQuery().count()),
    ).rejects.toThrow(
      "Unsupported collaborative Growth read operation.",
    );

    expect(f.native.get).not.toHaveBeenCalled();
    expect(() => f.staging.prepare()).toThrow();
  });

  it("rejects Journal reads", async () => {
    const f = fixture();

    await expect(
      f.transaction.get(
        database.doc(
          `users/${OWNER}/journalEntries/private-a`,
        ),
      ),
    ).rejects.toThrow();

    expect(f.native.get).not.toHaveBeenCalled();
  });

  it("defers document replacement", () => {
    const f = fixture();
    const reference = itemReference();

    f.transaction.set(reference, {
      version: 2,
    });

    expect(f.native.set).not.toHaveBeenCalled();

    const prepared = f.staging.prepare();

    expect(prepared.writeCount).toBe(1);

    prepared.apply(f.nativeTransaction);

    expect(f.native.set)
      .toHaveBeenCalledExactlyOnceWith(
        reference,
        { version: 2 },
      );
  });

  it("defers document creation", () => {
    const f = fixture();

    const reference = growthAdminDocument(
      database,
      OWNER,
      COLLECTIONS.GROWTH_LEARNING_UNITS,
      "unit-a",
    );

    f.transaction.create(reference, {
      version: 1,
    });

    expect(f.native.create).not.toHaveBeenCalled();

    f.staging.prepare().apply(f.nativeTransaction);

    expect(f.native.create)
      .toHaveBeenCalledExactlyOnceWith(
        reference,
        { version: 1 },
      );
  });

  it("permits authoritative reads after staging writes", async () => {
    const f = fixture();
    const reference = itemReference();

    f.transaction.set(reference, {
      version: 2,
    });

    f.native.get.mockResolvedValueOnce({
      docs: [],
    });

    await f.transaction.get(unitsQuery());

    expect(f.native.get).toHaveBeenCalledTimes(1);
    expect(f.native.set).not.toHaveBeenCalled();

    f.staging.prepare().apply(f.nativeTransaction);

    expect(
      f.native.get.mock.invocationCallOrder[0],
    ).toBeLessThan(
      f.native.set.mock.invocationCallOrder[0],
    );
  });

  it("discards staged writes after an unauthorized read", async () => {
    const f = fixture();

    f.transaction.set(itemReference(), {
      version: 2,
    });

    await expect(
      f.transaction.get(
        itemReference("owner-b"),
      ),
    ).rejects.toThrow();

    expect(() => f.staging.prepare()).toThrow();

    expect(f.native.set).not.toHaveBeenCalled();
    expect(f.native.create).not.toHaveBeenCalled();
  });

  it("discards staged writes after a native read failure", async () => {
    const f = fixture();

    f.transaction.set(itemReference(), {
      version: 2,
    });

    f.native.get.mockRejectedValueOnce(
      new Error("Native read failure."),
    );

    await expect(
      f.transaction.get(itemReference()),
    ).rejects.toThrow("Native read failure.");

    expect(() => f.staging.prepare()).toThrow();
    expect(f.native.set).not.toHaveBeenCalled();
  });

  it("rejects writes from another database instance", () => {
    const f = fixture();

    const reference = growthAdminDocument(
      otherDatabase,
      OWNER,
      COLLECTIONS.GROWTH_LEARNING_ITEMS,
      ITEM,
    );

    expect(() =>
      f.transaction.set(reference, {
        version: 2,
      }),
    ).toThrow(
      "Invalid staged Growth document reference.",
    );

    expect(f.authorizeWrite).not.toHaveBeenCalled();
    expect(f.native.set).not.toHaveBeenCalled();
    expect(() => f.staging.prepare()).toThrow();
  });

  it("delegates resource-specific write authorization", () => {
    const f = fixture();
    const reference = itemReference();

    f.transaction.set(reference, {
      version: 2,
    });

    expect(f.authorizeWrite)
      .toHaveBeenCalledExactlyOnceWith({
        kind: "set",
        reference,
        data: { version: 2 },
      });
  });

  it("discards writes when write authorization fails", () => {
    const f = fixture();

    f.transaction.set(itemReference(), {
      version: 2,
    });

    f.authorizeWrite.mockImplementationOnce(() => {
      throw new Error("Unauthorized write.");
    });

    expect(() =>
      f.transaction.set(
        itemReference(OWNER, "other-item"),
        { version: 2 },
      ),
    ).toThrow("Unauthorized write.");

    expect(() => f.staging.prepare()).toThrow();
    expect(f.native.set).not.toHaveBeenCalled();
  });

  it("rejects document deletion", () => {
    const f = fixture();

    expect(() =>
      f.transaction.delete(itemReference()),
    ).toThrow(
      "Collaborative Growth document deletion is prohibited.",
    );

    expect(f.native.delete).not.toHaveBeenCalled();
    expect(() => f.staging.prepare()).toThrow();
  });

  describe("runtime write argument enforcement", () => {
    it.each([
      { merge: true },
      { merge: false },
      { mergeFields: ["title"] },
      { unexpected: true },
      undefined,
      null,
      true,
      "unexpected",
      123,
    ])(
      "rejects unsupported replacement arguments: %j",
      (options) => {
        const f = fixture();

        expect(() =>
          Reflect.apply(
            f.transaction.set,
            f.transaction,
            [
              itemReference(),
              { version: 2 },
              options,
            ],
          ),
        ).toThrow(
          "Unsupported collaborative Growth set arguments.",
        );

        expect(f.authorizeWrite).not.toHaveBeenCalled();
        expect(f.native.set).not.toHaveBeenCalled();
        expect(f.native.create).not.toHaveBeenCalled();
        expect(f.native.delete).not.toHaveBeenCalled();

        expect(() => f.staging.prepare()).toThrow();
      },
    );

    it("rejects multiple additional replacement arguments", () => {
      const f = fixture();

      expect(() =>
        Reflect.apply(
          f.transaction.set,
          f.transaction,
          [
            itemReference(),
            { version: 2 },
            { merge: true },
            "unexpected",
          ],
        ),
      ).toThrow(
        "Unsupported collaborative Growth set arguments.",
      );

      expect(f.authorizeWrite).not.toHaveBeenCalled();
      expect(f.native.set).not.toHaveBeenCalled();
      expect(() => f.staging.prepare()).toThrow();
    });

    it("rejects replacement with missing arguments", () => {
      const f = fixture();

      expect(() =>
        Reflect.apply(
          f.transaction.set,
          f.transaction,
          [itemReference()],
        ),
      ).toThrow(
        "Unsupported collaborative Growth set arguments.",
      );

      expect(f.authorizeWrite).not.toHaveBeenCalled();
      expect(f.native.set).not.toHaveBeenCalled();
      expect(() => f.staging.prepare()).toThrow();
    });

    it("rejects additional creation arguments", () => {
      const f = fixture();

      expect(() =>
        Reflect.apply(
          f.transaction.create,
          f.transaction,
          [
            itemReference(),
            { version: 1 },
            { unexpected: true },
          ],
        ),
      ).toThrow(
        "Unsupported collaborative Growth create arguments.",
      );

      expect(f.authorizeWrite).not.toHaveBeenCalled();
      expect(f.native.create).not.toHaveBeenCalled();
      expect(() => f.staging.prepare()).toThrow();
    });

    it("rejects creation with missing arguments", () => {
      const f = fixture();

      expect(() =>
        Reflect.apply(
          f.transaction.create,
          f.transaction,
          [itemReference()],
        ),
      ).toThrow(
        "Unsupported collaborative Growth create arguments.",
      );

      expect(f.authorizeWrite).not.toHaveBeenCalled();
      expect(f.native.create).not.toHaveBeenCalled();
      expect(() => f.staging.prepare()).toThrow();
    });

    it("rejects additional deletion arguments", () => {
      const f = fixture();

      expect(() =>
        Reflect.apply(
          f.transaction.delete,
          f.transaction,
          [
            itemReference(),
            { unexpected: true },
          ],
        ),
      ).toThrow(
        "Unsupported collaborative Growth delete arguments.",
      );

      expect(f.native.delete).not.toHaveBeenCalled();
      expect(() => f.staging.prepare()).toThrow();
    });

    it("discards earlier writes after an invalid replacement call", () => {
      const f = fixture();

      f.transaction.set(itemReference(), {
        version: 2,
      });

      expect(() =>
        Reflect.apply(
          f.transaction.set,
          f.transaction,
          [
            itemReference(OWNER, "other-item"),
            { version: 3 },
            { merge: true },
          ],
        ),
      ).toThrow(
        "Unsupported collaborative Growth set arguments.",
      );

      expect(f.authorizeWrite).toHaveBeenCalledTimes(1);

      expect(() => f.staging.prepare()).toThrow();

      expect(f.native.set).not.toHaveBeenCalled();
      expect(f.native.create).not.toHaveBeenCalled();
      expect(f.native.delete).not.toHaveBeenCalled();
    });

    it("cannot recover after an invalid replacement call", () => {
      const f = fixture();

      expect(() =>
        Reflect.apply(
          f.transaction.set,
          f.transaction,
          [
            itemReference(),
            { version: 2 },
            { merge: true },
          ],
        ),
      ).toThrow();

      expect(() =>
        f.transaction.set(itemReference(), {
          version: 3,
        }),
      ).toThrow();

      expect(() => f.staging.prepare()).toThrow();
      expect(f.native.set).not.toHaveBeenCalled();
    });
  });

  it("does not expose unsupported native methods", () => {
    const f = fixture();

    expect(
      Object.keys(f.transaction).sort(),
    ).toEqual([
      "create",
      "delete",
      "get",
      "set",
    ]);

    expect(Object.isFrozen(f.transaction)).toBe(true);
  });

  it("does not expose native transaction return values", () => {
    const f = fixture();

    expect(
      f.transaction.set(itemReference(), {
        version: 2,
      }),
    ).toBeUndefined();
  });

  it("rejects preparation while reads remain pending", async () => {
    const f = fixture();

    let resolveRead!: (value: unknown) => void;

    f.native.get.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRead = resolve;
      }),
    );

    const pending =
      f.transaction.get(itemReference());

    const rejected = expect(pending).rejects.toThrow();

    expect(() => f.staging.prepare()).toThrow(
      "Growth preparation cannot finish with pending reads.",
    );

    resolveRead({ exists: true });

    await rejected;

    expect(() => f.staging.prepare()).toThrow();
    expect(f.native.set).not.toHaveBeenCalled();
  });

  it("permits preparation after concurrent reads finish", async () => {
    const f = fixture();

    f.native.get
      .mockResolvedValueOnce({ exists: true })
      .mockResolvedValueOnce({ docs: [] });

    await Promise.all([
      f.transaction.get(itemReference()),
      f.transaction.get(unitsQuery()),
    ]);

    expect(f.staging.prepare().writeCount).toBe(0);
  });

  it("rejects reads after preparation", async () => {
    const f = fixture();

    f.staging.prepare();

    await expect(
      f.transaction.get(itemReference()),
    ).rejects.toThrow();

    expect(f.native.get).not.toHaveBeenCalled();
  });

  it("rejects writes after preparation", () => {
    const f = fixture();

    f.staging.prepare();

    expect(() =>
      f.transaction.set(itemReference(), {
        version: 2,
      }),
    ).toThrow();

    expect(f.native.set).not.toHaveBeenCalled();
  });

  it("rejects reads after explicit discard", async () => {
    const f = fixture();

    f.staging.discard();

    await expect(
      f.transaction.get(itemReference()),
    ).rejects.toThrow();

    expect(f.native.get).not.toHaveBeenCalled();
  });

  it("rejects writes after explicit discard", () => {
    const f = fixture();

    f.staging.discard();

    expect(() =>
      f.transaction.set(itemReference(), {
        version: 2,
      }),
    ).toThrow();
  });

  it("invalidates prepared writes after discard", () => {
    const f = fixture();

    f.transaction.set(itemReference(), {
      version: 2,
    });

    const prepared = f.staging.prepare();

    f.staging.discard();

    expect(() =>
      prepared.apply(f.nativeTransaction),
    ).toThrow();

    expect(f.native.set).not.toHaveBeenCalled();
  });

  it("keeps independent staging operations isolated", async () => {
    const first = fixture();
    const second = fixture();

    first.transaction.set(itemReference(), {
      version: 2,
    });

    second.transaction.set(itemReference(), {
      version: 3,
    });

    await expect(
      first.transaction.get(
        itemReference("owner-b"),
      ),
    ).rejects.toThrow();

    expect(() => first.staging.prepare()).toThrow();

    second.staging
      .prepare()
      .apply(second.nativeTransaction);

    expect(first.native.set).not.toHaveBeenCalled();

    expect(second.native.set)
      .toHaveBeenCalledExactlyOnceWith(
        itemReference(),
        { version: 3 },
      );
  });
});
