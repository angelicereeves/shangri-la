import "server-only";

import type {
  DocumentSnapshot,
  QueryDocumentSnapshot,
  Transaction,
} from "firebase-admin/firestore";
import { Timestamp } from "firebase-admin/firestore";

import { COLLECTIONS } from "@/config/database";
import { HABIT_LIMITS } from "@/config/habits";
import { getFirebaseAdminFirestore } from "@/lib/firebase/admin";
import {
  habitEntityIdSchema,
  habitRecordSchema,
  habitRevisionSchema,
  habitSchema,
} from "@/lib/validation/habits";
import {
  habitDeletionLockSchema,
} from "@/lib/validation/habitDeletion";
import type {
  Habit,
  HabitRecord,
  HabitRevision,
} from "@/types/habits";
import type { HabitDeletionLock } from "@/types/habitDeletion";
import {
  getHabitConfigurationChanges,
  getLatestHabitRevision,
  validateHabitRevisionHistory,
} from "@/features/habits/utils/revisions";
import {
  HabitDeletionIntegrityError,
  assertHabitDeletionLockOwnership,
  assertHabitNotBeingDeleted,
} from "@/features/habits/utils/deletion";
import { resourceIntegrityFailure } from "./adapterUtilities";

export function normalizeHabitTimestamp(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }

  if (typeof value === "string" && Number.isFinite(Date.parse(value))) {
    return new Date(value).toISOString();
  }

  return resourceIntegrityFailure();
}

function ownedData(
  snapshot: DocumentSnapshot,
  ownerUserId: string,
): Record<string, unknown> {
  if (!snapshot.exists) {
    throw new Error("missing");
  }

  const data = snapshot.data();

  if (
    !data ||
    data.userId !== ownerUserId ||
    (data.id !== undefined && data.id !== snapshot.id)
  ) {
    return resourceIntegrityFailure();
  }

  return {
    ...data,
    id: snapshot.id,
  };
}

export function readHabitSnapshot(
  snapshot: DocumentSnapshot,
  ownerUserId: string,
): Habit {
  const data = ownedData(snapshot, ownerUserId);
  return habitSchema.parse({
    ...data,
    createdAt: normalizeHabitTimestamp(data.createdAt),
    updatedAt: normalizeHabitTimestamp(data.updatedAt),
  });
}

export function readHabitRevisionSnapshot(
  snapshot: QueryDocumentSnapshot,
  ownerUserId: string,
): HabitRevision {
  const data = ownedData(snapshot, ownerUserId);
  return habitRevisionSchema.parse({
    ...data,
    createdAt: normalizeHabitTimestamp(data.createdAt),
  });
}

export function readHabitRecordSnapshot(
  snapshot: DocumentSnapshot,
  ownerUserId: string,
): HabitRecord {
  const data = ownedData(snapshot, ownerUserId);
  return habitRecordSchema.parse({
    ...data,
    createdAt: normalizeHabitTimestamp(data.createdAt),
    updatedAt: normalizeHabitTimestamp(data.updatedAt),
  });
}

export function readHabitDeletionLockSnapshot(
  snapshot: DocumentSnapshot,
  ownerUserId: string,
): HabitDeletionLock {
  const data = ownedData(snapshot, ownerUserId);
  return habitDeletionLockSchema.parse({
    ...data,
    habitCreatedAt: normalizeHabitTimestamp(data.habitCreatedAt),
    createdAt: normalizeHabitTimestamp(data.createdAt),
    updatedAt: normalizeHabitTimestamp(data.updatedAt),
  });
}

export function habitReference(ownerUserId: string, habitId: string) {
  return getFirebaseAdminFirestore()
    .collection(COLLECTIONS.USERS)
    .doc(habitEntityIdSchema.parse(ownerUserId))
    .collection(COLLECTIONS.HABITS)
    .doc(habitEntityIdSchema.parse(habitId));
}

export function habitRecordReference(
  ownerUserId: string,
  recordId: string,
) {
  return getFirebaseAdminFirestore()
    .collection(COLLECTIONS.USERS)
    .doc(habitEntityIdSchema.parse(ownerUserId))
    .collection(COLLECTIONS.HABIT_RECORDS)
    .doc(habitEntityIdSchema.parse(recordId));
}

export async function readHabitRevisionsInTransaction(
  transaction: Transaction,
  ownerUserId: string,
  habit: Habit,
): Promise<HabitRevision[]> {
  const owner = getFirebaseAdminFirestore()
    .collection(COLLECTIONS.USERS)
    .doc(ownerUserId);
  const snapshot = await transaction.get(
    owner
      .collection(COLLECTIONS.HABIT_REVISIONS)
      .where("habitId", "==", habit.id)
      .orderBy("revisionNumber", "asc")
      .limit(HABIT_LIMITS.MAX_PAGE_SIZE + 1),
  );

  if (snapshot.size > HABIT_LIMITS.MAX_PAGE_SIZE) {
    throw new HabitDeletionIntegrityError(
      "The habit revision history exceeds the supported collaborative read limit.",
    );
  }

  const revisions = snapshot.docs.map((document) =>
    readHabitRevisionSnapshot(document, ownerUserId),
  );

  const validated = validateHabitRevisionHistory(habit, revisions);
  if (validated.length === 0) {
    throw new HabitDeletionIntegrityError("The habit is missing its initial revision.");
  }
  const ordered = [...validated].sort(
    (first, second) => first.revisionNumber - second.revisionNumber,
  );
  ordered.forEach((revision, index) => {
    if (revision.revisionNumber !== index + 1) {
      throw new HabitDeletionIntegrityError("The habit revision history is incomplete.");
    }
    if (index === 0 && revision.effectiveFrom !== habit.startDate) {
      throw new HabitDeletionIntegrityError("The initial habit revision is invalid.");
    }

    if (
      revision.effectiveFrom < habit.startDate ||
      (
        index > 0 &&
        revision.effectiveFrom < ordered[index - 1].effectiveFrom
      )
    ) {
      throw new HabitDeletionIntegrityError(
        "Habit revision effective dates are inconsistent.",
      );
    }
  });
  const latest = getLatestHabitRevision(validated);
  if (!latest || latest.id !== habit.currentRevisionId) {
    throw new HabitDeletionIntegrityError("The habit does not reference its latest revision.");
  }
  if (getHabitConfigurationChanges(
    latest,
    habit,
    latest.status,
    habit.status,
  ).any) {
    throw new HabitDeletionIntegrityError("The habit configuration is inconsistent with its latest revision.");
  }
  return revisions;
}

export async function readHabitRecordsInTransaction(
  transaction: Transaction,
  ownerUserId: string,
  habitId: string,
  limit: number,
): Promise<HabitRecord[]> {
  const owner = getFirebaseAdminFirestore()
    .collection(COLLECTIONS.USERS)
    .doc(ownerUserId);
  const snapshot = await transaction.get(
    owner
      .collection(COLLECTIONS.HABIT_RECORDS)
      .where("habitId", "==", habitId)
      .orderBy("dateKey", "desc")
      .limit(limit),
  );

  return snapshot.docs.map((document) =>
    readHabitRecordSnapshot(document, ownerUserId),
  );
}

export async function readHabitDeletionLockInAdminTransaction(
  transaction: Transaction,
  ownerUserId: string,
  habitId: string,
): Promise<HabitDeletionLock | null> {
  const reference = getFirebaseAdminFirestore()
    .collection(COLLECTIONS.USERS)
    .doc(ownerUserId)
    .collection(COLLECTIONS.HABIT_DELETION_LOCKS)
    .doc(habitId);
  const snapshot = await transaction.get(reference);

  if (!snapshot.exists) {
    return null;
  }

  return readHabitDeletionLockSnapshot(snapshot, ownerUserId);
}

export function assertHabitAdminMutationAllowed(
  habit: Habit,
  lock: HabitDeletionLock | null,
): void {
  try {
    if (lock !== null) {
      assertHabitDeletionLockOwnership(lock, habit);
    }
    assertHabitNotBeingDeleted(lock);
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }
    throw new HabitDeletionIntegrityError(
      "The habit deletion state is invalid.",
    );
  }
}
