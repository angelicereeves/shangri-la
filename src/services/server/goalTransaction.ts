import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

import type {
  Firestore,
  Transaction as AdminTransaction,
} from "firebase-admin/firestore";

import type {
  CollectionReference,
  DocumentReference,
  DocumentSnapshot,
  QuerySnapshot,
  Transaction,
} from "firebase/firestore";

import {
  registerServerGoalStore,
  type GoalStore,
} from "@/lib/firebase/goalStore";

const transactions = new AsyncLocalStorage<GoalStore>();

const goalCollections = new Set([
  "goals",
  "goalRecurringDefinitions",
  "goalOrganizationOrder",
  "goalCategories",
  "goalVisions",
  "goalValues",
  "goalAspirations",
]);

function assertAccountPath(path: string, uid: string) {
  const [root, account, collection] = path.split("/");

  if (
    root !== "users" ||
    account !== uid ||
    !goalCollections.has(collection)
  ) {
    throw new Error(
      "Goal transaction attempted to access an unrelated path.",
    );
  }

  return path;
}

/**
 * Optional resource-specific restriction for operations
 * prepared on behalf of an authorized collaborator.
 */
export interface PreparedGoalWriteScope {
  readonly goalId: string;
  readonly allowedChildCollections: readonly string[];
}

function assertPreparedGoalWriteScope(
  path: string,
  uid: string,
  scope: PreparedGoalWriteScope,
): void {
  const parts = path.split("/");

  const matchesGoal =
    parts[0] === "users" &&
    parts[1] === uid &&
    parts[2] === "goals" &&
    parts[3] === scope.goalId;

  const isGoalDocument =
    parts.length === 4;

  const isAllowedChildDocument =
    parts.length === 6 &&
    scope.allowedChildCollections.includes(parts[4]) &&
    parts[5].length > 0;

  if (
    !matchesGoal ||
    (!isGoalDocument && !isAllowedChildDocument)
  ) {
    throw new Error(
      "Prepared Goal write is outside the authorized resource scope.",
    );
  }
}

registerServerGoalStore(() => transactions.getStore());

type GoalTransactionWrite = (
  reference: FirebaseFirestore.DocumentReference,
  data: FirebaseFirestore.DocumentData,
) => void;

function createTransactionStore(
  database: Firestore,
  transaction: AdminTransaction,
  uid: string,
  write: GoalTransactionWrite = (reference, data) => {
    transaction.set(reference, data);
  },
): GoalStore {
  const documents = new Map<
    string,
    Promise<DocumentSnapshot>
  >();

  const collections = new Map<
    string,
    Promise<QuerySnapshot>
  >();

  function getDocument(reference: DocumentReference) {
    const path = assertAccountPath(reference.path, uid);
    const cached = documents.get(path);

    if (cached) return cached;

    const read = transaction
      .get(database.doc(path))
      .then((snapshot) => ({
        id: snapshot.id,
        exists: () => snapshot.exists,
        data: () => snapshot.data(),
      } as DocumentSnapshot));

    documents.set(path, read);

    return read;
  }

  return {
    getDocument,

    async getCollection(query) {
      if (query.type !== "collection") {
        throw new Error(
          "Goal transactions only support collection reads.",
        );
      }

      const path = assertAccountPath(
        (query as CollectionReference).path,
        uid,
      );

      const cached = collections.get(path);

      if (cached) return cached;

      const read = transaction
        .get(database.collection(path))
        .then((snapshot) => ({
          docs: snapshot.docs.map((document) => ({
            id: document.id,
            exists: () => true,
            data: () => document.data(),
          })),
        } as unknown as QuerySnapshot));

      collections.set(path, read);

      return read;
    },

    transaction(operation) {
      const adapter = {
        get: getDocument,

        set(
          reference: DocumentReference,
          data: FirebaseFirestore.DocumentData,
        ) {
          write(
            database.doc(
              assertAccountPath(reference.path, uid),
            ),
            data,
          );

          return adapter;
        },
      };

      return operation(
        adapter as unknown as Transaction,
      );
    },
  };
}

export function runServerGoalTransaction<T>(
  database: Firestore,
  uid: string,
  operation: () => Promise<T>,
) {
  if (transactions.getStore()) {
    throw new Error(
      "Nested server Goal transactions are not supported.",
    );
  }

  return database.runTransaction((transaction) =>
    transactions.run(
      createTransactionStore(database, transaction, uid),
      operation,
    ),
  );
}

/**
 * A successfully prepared Goal operation whose writes have
 * not yet been registered against the authoritative transaction.
 */
export interface PreparedServerGoalOperation<T> {
  readonly result: T;
  readonly writeCount: number;

  apply(transaction: AdminTransaction): void;
}

/**
 * Execute existing Goal validation and mutation planning inside
 * an externally owned transaction, without registering writes
 * during preparation.
 *
 * Authorization must be established by the trusted caller.
 */
export async function prepareServerGoalOperation<T>(
  database: Firestore,
  transaction: AdminTransaction,
  uid: string,
  operation: () => Promise<T>,
  writeScope?: PreparedGoalWriteScope,
): Promise<PreparedServerGoalOperation<T>> {
  if (transactions.getStore()) {
    throw new Error(
      "Nested server Goal transactions are not supported.",
    );
  }

  const writes: Array<{
    reference: FirebaseFirestore.DocumentReference;
    data: FirebaseFirestore.DocumentData;
  }> = [];

  const stagedPaths = new Set<string>();

  let preparationComplete = false;
  let applied = false;

  const store = createTransactionStore(
    database,
    transaction,
    uid,
    (reference, data) => {
      if (preparationComplete) {
        throw new Error(
          "Goal transaction preparation has already completed.",
        );
      }

      if (writeScope) {
        assertPreparedGoalWriteScope(
          reference.path,
          uid,
          writeScope,
        );

        if (stagedPaths.has(reference.path)) {
          throw new Error(
            "Duplicate prepared Goal document write.",
          );
        }

        stagedPaths.add(reference.path);
      }

      writes.push({ reference, data });
    },
  );

  let result: T;

  try {
    result = await transactions.run(store, operation);
  } finally {
    preparationComplete = true;
  }

  return {
    result,
    writeCount: writes.length,

    apply(targetTransaction) {
      if (targetTransaction !== transaction) {
        throw new Error(
          "Prepared Goal writes belong to a different transaction.",
        );
      }

      if (applied) {
        throw new Error(
          "Prepared Goal writes have already been applied.",
        );
      }

      applied = true;

      for (const write of writes) {
        targetTransaction.set(
          write.reference,
          write.data,
        );
      }
    },
  };
}
