import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  Firestore,
  Transaction as AdminTransaction,
} from "firebase-admin/firestore";

import type {
  DocumentReference,
} from "firebase/firestore";

vi.mock("server-only", () => ({}));

import {
  prepareServerGoalOperation,
  runServerGoalTransaction,
} from "./goalTransaction";

import {
  getDocFromServer,
  runTransaction,
} from "@/lib/firebase/goalStore";

const ownerId = "owner-a";

function reference(path: string): DocumentReference {
  return { path } as DocumentReference;
}

function fixture() {
  const transaction = {
    get: vi.fn(async () => ({
      id: "goal-a",
      exists: true,
      data: () => ({
        title: "Original Goal",
        version: 1,
      }),
    })),
    set: vi.fn(),
  };

  const database = {
    doc: vi.fn((path: string) => ({ path })),
    runTransaction: vi.fn(
      async (
        operation: (
          transaction: AdminTransaction,
        ) => Promise<unknown>,
      ) => operation(
        transaction as unknown as AdminTransaction,
      ),
    ),
  };

  return {
    transaction,
    database,
    adminTransaction:
      transaction as unknown as AdminTransaction,
    firestore:
      database as unknown as Firestore,
    goalReference:
      reference("users/owner-a/goals/goal-a"),
  };
}

describe("prepared server Goal transactions", () => {
  it("stages writes without starting an independent transaction", async () => {
    const f = fixture();

    const prepared = await prepareServerGoalOperation(
      f.firestore,
      f.adminTransaction,
      ownerId,
      async () => {
        const snapshot = await getDocFromServer(
          f.goalReference,
        );

        expect(snapshot.exists()).toBe(true);

        return runTransaction(async (transaction) => {
          transaction.set(f.goalReference, {
            title: "Updated Goal",
            version: 2,
          });

          return "prepared";
        });
      },
    );

    expect(prepared.result).toBe("prepared");
    expect(prepared.writeCount).toBe(1);

    expect(f.database.runTransaction).not.toHaveBeenCalled();
    expect(f.transaction.set).not.toHaveBeenCalled();

    prepared.apply(f.adminTransaction);

    expect(f.transaction.set).toHaveBeenCalledExactlyOnceWith(
      { path: "users/owner-a/goals/goal-a" },
      {
        title: "Updated Goal",
        version: 2,
      },
    );
  });

  it("allows authoritative reads after staging writes", async () => {
    const f = fixture();

    const prepared = await prepareServerGoalOperation(
      f.firestore,
      f.adminTransaction,
      ownerId,
      async () => {
        await runTransaction(async (transaction) => {
          transaction.set(f.goalReference, {
            version: 2,
          });
        });

        const snapshot = await getDocFromServer(
          f.goalReference,
        );

        return snapshot.data();
      },
    );

    expect(prepared.result).toMatchObject({
      version: 1,
    });

    expect(f.transaction.get).toHaveBeenCalledTimes(1);
    expect(f.transaction.set).not.toHaveBeenCalled();
  });

  it("discards staged writes when preparation fails", async () => {
    const f = fixture();

    await expect(
      prepareServerGoalOperation(
        f.firestore,
        f.adminTransaction,
        ownerId,
        async () => {
          await runTransaction(async (transaction) => {
            transaction.set(f.goalReference, {
              version: 2,
            });
          });

          throw new Error("Validation failed");
        },
      ),
    ).rejects.toThrow("Validation failed");

    expect(f.transaction.set).not.toHaveBeenCalled();
  });

  it("rejects writes to unrelated accounts", async () => {
    const f = fixture();

    await expect(
      prepareServerGoalOperation(
        f.firestore,
        f.adminTransaction,
        ownerId,
        () => runTransaction(async (transaction) => {
          transaction.set(
            reference("users/owner-b/goals/goal-b"),
            { version: 2 },
          );
        }),
      ),
    ).rejects.toThrow("unrelated path");

    expect(f.transaction.set).not.toHaveBeenCalled();
  });

  it("rejects reads from unrelated accounts", async () => {
    const f = fixture();

    await expect(
      prepareServerGoalOperation(
        f.firestore,
        f.adminTransaction,
        ownerId,
        async () => getDocFromServer(
          reference("users/owner-b/goals/goal-b"),
        ),
      ),
    ).rejects.toThrow("unrelated path");

    expect(f.transaction.get).not.toHaveBeenCalled();
  });

  it("rejects access to unrelated module collections", async () => {
    const f = fixture();

    await expect(
      prepareServerGoalOperation(
        f.firestore,
        f.adminTransaction,
        ownerId,
        () => runTransaction(async (transaction) => {
          transaction.set(
            reference("users/owner-a/journalEntries/entry-a"),
            { content: "Forbidden" },
          );
        }),
      ),
    ).rejects.toThrow("unrelated path");

    expect(f.transaction.set).not.toHaveBeenCalled();
  });

  it("cannot apply writes to a different transaction", async () => {
    const f = fixture();
    const unrelated = fixture();

    const prepared = await prepareServerGoalOperation(
      f.firestore,
      f.adminTransaction,
      ownerId,
      () => runTransaction(async (transaction) => {
        transaction.set(f.goalReference, {
          version: 2,
        });
      }),
    );

    expect(() =>
      prepared.apply(unrelated.adminTransaction),
    ).toThrow("different transaction");

    expect(unrelated.transaction.set).not.toHaveBeenCalled();

    prepared.apply(f.adminTransaction);

    expect(f.transaction.set).toHaveBeenCalledTimes(1);
  });

  it("cannot apply the same prepared writes twice", async () => {
    const f = fixture();

    const prepared = await prepareServerGoalOperation(
      f.firestore,
      f.adminTransaction,
      ownerId,
      () => runTransaction(async (transaction) => {
        transaction.set(f.goalReference, {
          version: 2,
        });
      }),
    );

    prepared.apply(f.adminTransaction);

    expect(() =>
      prepared.apply(f.adminTransaction),
    ).toThrow("already been applied");

    expect(f.transaction.set).toHaveBeenCalledTimes(1);
  });

  it("rejects nested independent Goal transactions", async () => {
    const f = fixture();

    await expect(
      prepareServerGoalOperation(
        f.firestore,
        f.adminTransaction,
        ownerId,
        () => runServerGoalTransaction(
          f.firestore,
          ownerId,
          async () => undefined,
        ),
      ),
    ).rejects.toThrow("Nested server Goal transactions");

    expect(f.database.runTransaction).not.toHaveBeenCalled();
  });

  it("preserves existing owner transaction behavior", async () => {
    const f = fixture();

    const result = await runServerGoalTransaction(
      f.firestore,
      ownerId,
      () => runTransaction(async (transaction) => {
        transaction.set(f.goalReference, {
          version: 2,
        });

        return "updated";
      }),
    );

    expect(result).toBe("updated");
    expect(f.database.runTransaction).toHaveBeenCalledTimes(1);
    expect(f.transaction.set).toHaveBeenCalledTimes(1);
  });
});


describe("resource-scoped prepared Goal transactions", () => {
  const scope = {
    goalId: "goal-a",
    allowedChildCollections: [
      "progressRecords",
      "progressRevisions",
      "historyEvents",
    ],
  };

  const root = "users/owner-a/goals/goal-a";

  it("allows the exact Goal and permitted progress documents", async () => {
    const f = fixture();

    const paths = [
      root,
      `${root}/progressRecords/record-a`,
      `${root}/progressRevisions/revision-a`,
      `${root}/historyEvents/event-a`,
    ];

    const prepared = await prepareServerGoalOperation(
      f.firestore,
      f.adminTransaction,
      ownerId,
      () => runTransaction(async (transaction) => {
        for (const path of paths) {
          transaction.set(reference(path), {
            version: 2,
          });
        }
      }),
      scope,
    );

    expect(prepared.writeCount).toBe(4);
    expect(f.transaction.set).not.toHaveBeenCalled();

    prepared.apply(f.adminTransaction);

    expect(f.transaction.set).toHaveBeenCalledTimes(4);

    for (const path of paths) {
      expect(f.transaction.set).toHaveBeenCalledWith(
        { path },
        { version: 2 },
      );
    }
  });

  it.each([
    "users/owner-a/goals/goal-b",
    "users/owner-a/goals/goal-b/progressRecords/record-a",
    "users/owner-a/goals/goal-ab",
    "users/owner-a/goalRecurringDefinitions/definition-a",
    "users/owner-a/goalCategories/category-a",
    "users/owner-a/goalVisions/vision-a",
    `${root}/progressText/note-a`,
    `${root}/reflections/reflection-a`,
    `${root}/milestones/milestone-a`,
    `${root}/actions/action-a`,
    `${root}/measurementRevisions/revision-a`,
    `${root}/configurationRevisions/revision-a`,
    `${root}/planningRevisions/revision-a`,
    `${root}/structuralRevisions/revision-a`,
    `${root}/derivationEvidence/evidence-a`,
    `${root}/progressRecords/record-a/private/document-a`,
  ])("rejects unauthorized write: %s", async (path) => {
    const f = fixture();

    await expect(
      prepareServerGoalOperation(
        f.firestore,
        f.adminTransaction,
        ownerId,
        () => runTransaction(async (transaction) => {
          transaction.set(
            reference(path),
            { version: 2 },
          );
        }),
        scope,
      ),
    ).rejects.toThrow("authorized resource scope");

    expect(f.transaction.set).not.toHaveBeenCalled();
  });

  it("discards valid staged writes when a later write violates the scope", async () => {
    const f = fixture();

    await expect(
      prepareServerGoalOperation(
        f.firestore,
        f.adminTransaction,
        ownerId,
        () => runTransaction(async (transaction) => {
          transaction.set(
            reference(root),
            { version: 2 },
          );

          transaction.set(
            reference(`${root}/progressText/note-a`),
            { content: "Forbidden" },
          );
        }),
        scope,
      ),
    ).rejects.toThrow("authorized resource scope");

    expect(f.transaction.set).not.toHaveBeenCalled();
  });

  it("rejects duplicate staged document writes", async () => {
    const f = fixture();

    await expect(
      prepareServerGoalOperation(
        f.firestore,
        f.adminTransaction,
        ownerId,
        () => runTransaction(async (transaction) => {
          transaction.set(
            reference(root),
            { version: 2 },
          );

          transaction.set(
            reference(root),
            { version: 3 },
          );
        }),
        scope,
      ),
    ).rejects.toThrow("Duplicate prepared Goal document write");

    expect(f.transaction.set).not.toHaveBeenCalled();
  });
});
