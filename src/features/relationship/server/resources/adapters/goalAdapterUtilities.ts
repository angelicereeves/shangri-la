import "server-only";

import type {
  DocumentSnapshot,
} from "firebase-admin/firestore";

import { COLLECTIONS } from "@/config/database";
import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";
import { goalDocumentSchema } from "@/lib/validation/goalDocument";

import {
  resourceIntegrityFailure,
} from "./adapterUtilities";

export type StoredGoal = ReturnType<
  typeof goalDocumentSchema.parse
>;

export function goalCollection(ownerUserId: string) {
  return getFirebaseAdminFirestore()
    .collection(COLLECTIONS.USERS)
    .doc(ownerUserId)
    .collection(COLLECTIONS.GOALS);
}

export function goalReference(
  ownerUserId: string,
  goalId: string,
) {
  return goalCollection(ownerUserId).doc(goalId);
}

export function readGoalSnapshot(
  snapshot: DocumentSnapshot,
  ownerUserId: string,
): StoredGoal | null {
  if (!snapshot.exists) {
    return null;
  }

  const parsed = goalDocumentSchema.safeParse(
    snapshot.data(),
  );

  if (
    !parsed.success ||
    parsed.data.id !== snapshot.id ||
    parsed.data.userId !== ownerUserId
  ) {
    return resourceIntegrityFailure();
  }

  return parsed.data;
}
