import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import type { Firestore, Transaction as AdminTransaction } from "firebase-admin/firestore";
import type {
  CollectionReference, DocumentReference, DocumentSnapshot,
  QuerySnapshot, Transaction,
} from "firebase/firestore";
import { registerServerGoalStore, type GoalStore } from "@/lib/firebase/goalStore";

const transactions = new AsyncLocalStorage<GoalStore>();
const goalCollections = new Set([
  "goals", "goalRecurringDefinitions", "goalOrganizationOrder",
  "goalCategories", "goalVisions", "goalValues", "goalAspirations",
]);

function assertAccountPath(path: string, uid: string) {
  const [root, account, collection] = path.split("/");
  if (root !== "users" || account !== uid || !goalCollections.has(collection)) {
    throw new Error("Goal transaction attempted to access an unrelated path.");
  }
  return path;
}

registerServerGoalStore(() => transactions.getStore());

function createTransactionStore(database: Firestore, transaction: AdminTransaction, uid: string): GoalStore {
  const documents = new Map<string, Promise<DocumentSnapshot>>();
  const collections = new Map<string, Promise<QuerySnapshot>>();

  function getDocument(reference: DocumentReference) {
    const path = assertAccountPath(reference.path, uid);
    const cached = documents.get(path);
    if (cached) return cached;

    const read = transaction.get(database.doc(path)).then((snapshot) => ({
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
        throw new Error("Goal transactions only support collection reads.");
      }
      const path = assertAccountPath((query as CollectionReference).path, uid);
      const cached = collections.get(path);
      if (cached) return cached;

      const read = transaction.get(database.collection(path)).then((snapshot) => ({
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
      // The service's local transaction joins the server transaction so earlier
      // history and association reads also participate in conflict detection.
      const adapter = {
        get: getDocument,
        set(reference: DocumentReference, data: FirebaseFirestore.DocumentData) {
          transaction.set(database.doc(assertAccountPath(reference.path, uid)), data);
          return adapter;
        },
      };
      return operation(adapter as unknown as Transaction);
    },
  };
}

export function runServerGoalTransaction<T>(
  database: Firestore,
  uid: string,
  operation: () => Promise<T>,
) {
  return database.runTransaction((transaction) =>
    transactions.run(createTransactionStore(database, transaction, uid), operation),
  );
}
