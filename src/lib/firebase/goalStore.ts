import {
  getDocFromServer as getWebDocument,
  getDocsFromServer as getWebDocuments,
  type DocumentReference,
  type DocumentSnapshot,
  type Query,
  type QuerySnapshot,
  type Transaction,
} from "firebase/firestore";

export interface GoalStore {
  getDocument(reference: DocumentReference): Promise<DocumentSnapshot>;
  getCollection(query: Query): Promise<QuerySnapshot>;
  transaction<T>(operation: (transaction: Transaction) => Promise<T>): Promise<T>;
}

let serverStore: (() => GoalStore | undefined) | undefined;

export function registerServerGoalStore(getStore: () => GoalStore | undefined) {
  serverStore = getStore;
}

export function getDocFromServer(reference: DocumentReference) {
  return serverStore?.()?.getDocument(reference) ?? getWebDocument(reference);
}

export function getDocsFromServer(query: Query) {
  return serverStore?.()?.getCollection(query) ?? getWebDocuments(query);
}

export function runTransaction<T>(
  operation: (transaction: Transaction) => Promise<T>,
) {
  const store = serverStore?.();
  if (!store) throw new Error("Goal mutations require an authenticated server transaction.");
  return store.transaction(operation);
}
