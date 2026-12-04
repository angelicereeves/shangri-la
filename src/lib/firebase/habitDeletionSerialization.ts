import {
  HABIT_DELETION_LIMITS,
} from "@/config/habitDeletion";

import {
  Timestamp,
  serverTimestamp,
  type DocumentData,
  type DocumentSnapshot,
} from "firebase/firestore";

import {
  prepareFirestoreData,
  assertDocumentSize,
} from "./serialization";

import { toISOString } from "./timestamps";

import {
  habitEntityIdSchema,
} from "@/lib/validation/habits";

import {
  habitDeletionLockSchema,
} from "@/lib/validation/habitDeletion";

import {
  HabitDeletionIntegrityError,
} from "@/features/habits/utils/deletion";

import type {
  EntityId,
  UserId,
} from "@/types/common";

import type {
  HabitDeletionLock,
} from "@/types/habitDeletion";

/* =========================================================
   Firestore Timestamp Validation
========================================================= */

function requireFirestoreTimestamp(
  value: unknown,
  fieldName: string
): Timestamp {
  if (!(value instanceof Timestamp)) {
    throw new HabitDeletionIntegrityError(
      `Invalid Firestore timestamp for ${fieldName}.`
    );
  }

  return value;
}

/* =========================================================
   Timestamp Deserialization
========================================================= */

function deserializeTimestamp(
  value: unknown,
  fieldName: string
): string {
  return toISOString(
    requireFirestoreTimestamp(
      value,
      fieldName
    )
  );
}

/* =========================================================
   Preserve Original Firestore Timestamp

   Preserve the original native Timestamp rather than
   reconstructing it from an ISO string.
========================================================= */

function preserveOriginalTimestamp(
  expectedTimestamp: string,
  originalTimestamp: unknown,
  fieldName: string
): Timestamp {
  const timestamp =
    requireFirestoreTimestamp(
      originalTimestamp,
      fieldName
    );

  if (
    expectedTimestamp !==
    toISOString(timestamp)
  ) {
    throw new HabitDeletionIntegrityError(
      `The original ${fieldName} timestamp cannot be changed.`
    );
  }

  return timestamp;
}

/* =========================================================
   Deletion Lock Identity
========================================================= */

export function assertHabitDeletionLockIdentity(
  lock: HabitDeletionLock,
  uid: UserId,
  habitId: EntityId
): void {
  const validatedLock =
    habitDeletionLockSchema.parse(lock);

  const validatedUid =
    habitEntityIdSchema.parse(uid);

  const validatedHabitId =
    habitEntityIdSchema.parse(habitId);

  if (
    validatedLock.userId !== validatedUid
  ) {
    throw new HabitDeletionIntegrityError(
      "The deletion lock belongs to a different user."
    );
  }

  if (
    validatedLock.id !== validatedHabitId ||
    validatedLock.habitId !== validatedHabitId
  ) {
    throw new HabitDeletionIntegrityError(
      "The deletion lock belongs to a different habit."
    );
  }
}

/* =========================================================
   Deserialize Persistent Deletion Lock
========================================================= */

export function deserializeHabitDeletionLock(
  snapshot: DocumentSnapshot<DocumentData>,
  uid: UserId
): HabitDeletionLock {
  if (!snapshot.exists()) {
    throw new HabitDeletionIntegrityError(
      "The requested habit deletion lock does not exist."
    );
  }

  const data = snapshot.data();

  const lock = habitDeletionLockSchema.parse({
    ...data,

    habitCreatedAt: deserializeTimestamp(
      data.habitCreatedAt,
      "habitCreatedAt"
    ),

    createdAt: deserializeTimestamp(
      data.createdAt,
      "createdAt"
    ),

    updatedAt: deserializeTimestamp(
      data.updatedAt,
      "updatedAt"
    ),
  });

  assertHabitDeletionLockIdentity(
    lock,
    uid,
    snapshot.id
  );

  return lock;
}

/* =========================================================
   Serialize Initial Deletion Lock

   The habit's original creation timestamp must come
   directly from the existing Firestore habit document.
========================================================= */

export function serializeNewHabitDeletionLock(
  lock: HabitDeletionLock,
  originalHabitCreatedAt: unknown
) {
  const validatedLock =
    habitDeletionLockSchema.parse(lock);

  if (validatedLock.version !== 1) {
    throw new HabitDeletionIntegrityError(
      "A new deletion lock must begin at version one."
    );
  }

  if (
    validatedLock.phase !== "records" ||
    validatedLock.deletedRecords !== 0 ||
    validatedLock.deletedRevisions !== 0
  ) {
    throw new HabitDeletionIntegrityError(
      "A new deletion lock must begin with zero cleanup progress."
    );
  }

  if (
    validatedLock.createdAt !==
    validatedLock.updatedAt
  ) {
    throw new HabitDeletionIntegrityError(
      "A new deletion lock must have matching creation and update timestamps."
    );
  }

  const habitCreatedAt =
    preserveOriginalTimestamp(
      validatedLock.habitCreatedAt,
      originalHabitCreatedAt,
      "habitCreatedAt"
    );

  assertDocumentSize(validatedLock);

  return prepareFirestoreData({
    ...validatedLock,

    habitCreatedAt,

    createdAt: serverTimestamp(),

    updatedAt: serverTimestamp(),
  });
}

/* =========================================================
   Immutable Deletion Lock Fields
========================================================= */

export function assertHabitDeletionLockImmutableFields(
  previous: HabitDeletionLock,
  next: HabitDeletionLock
): void {
  const previousLock =
    habitDeletionLockSchema.parse(previous);

  const nextLock =
    habitDeletionLockSchema.parse(next);

  if (
    previousLock.id !== nextLock.id ||
    previousLock.userId !== nextLock.userId ||
    previousLock.habitId !== nextLock.habitId ||
    previousLock.operationId !== nextLock.operationId ||
    previousLock.habitVersion !== nextLock.habitVersion ||
    previousLock.habitCreatedAt !== nextLock.habitCreatedAt ||
    previousLock.createdAt !== nextLock.createdAt
  ) {
    throw new HabitDeletionIntegrityError(
      "Immutable deletion lock fields cannot be changed."
    );
  }
}

/* =========================================================
   Validate Deletion Lock Update
========================================================= */

export function assertHabitDeletionLockUpdate(
  previous: HabitDeletionLock,
  next: HabitDeletionLock
): void {
  const previousLock =
    habitDeletionLockSchema.parse(previous);

  const nextLock =
    habitDeletionLockSchema.parse(next);

  assertHabitDeletionLockImmutableFields(
    previousLock,
    nextLock
  );

  if (
    previousLock.version >= Number.MAX_SAFE_INTEGER ||
    nextLock.version !== previousLock.version + 1
  ) {
    throw new HabitDeletionIntegrityError(
      "The deletion lock version must increment exactly once."
    );
  }

  if (
    Date.parse(nextLock.updatedAt) <
    Date.parse(previousLock.updatedAt)
  ) {
    throw new HabitDeletionIntegrityError(
      "Deletion progress cannot move backward in time."
    );
  }

  if (
    nextLock.deletedRecords <
      previousLock.deletedRecords ||
    nextLock.deletedRevisions <
      previousLock.deletedRevisions
  ) {
    throw new HabitDeletionIntegrityError(
      "Deletion counters cannot decrease."
    );
  }

  const recordIncrement =
    nextLock.deletedRecords -
    previousLock.deletedRecords;

  const revisionIncrement =
    nextLock.deletedRevisions -
    previousLock.deletedRevisions;

  if (previousLock.phase === "finalizing") {
    throw new HabitDeletionIntegrityError(
      "A finalizing deletion lock cannot be updated."
    );
  }

  if (previousLock.phase === "records") {
    if (nextLock.phase === "records") {
      if (
        recordIncrement < 1 ||
        revisionIncrement !== 0
      ) {
        throw new HabitDeletionIntegrityError(
          "Invalid record cleanup progress."
        );
      }
    } else if (nextLock.phase === "revisions") {
      if (
        recordIncrement !== 0 ||
        revisionIncrement !== 0
      ) {
        throw new HabitDeletionIntegrityError(
          "Phase advancement cannot modify deletion counters."
        );
      }
    } else {
      throw new HabitDeletionIntegrityError(
        "The record cleanup phase cannot be skipped."
      );
    }
  }

  if (previousLock.phase === "revisions") {
    if (nextLock.phase === "revisions") {
      if (
        revisionIncrement < 1 ||
        recordIncrement !== 0
      ) {
        throw new HabitDeletionIntegrityError(
          "Invalid revision cleanup progress."
        );
      }
    } else if (nextLock.phase === "finalizing") {
      if (
        recordIncrement !== 0 ||
        revisionIncrement !== 0
      ) {
        throw new HabitDeletionIntegrityError(
          "Phase advancement cannot modify deletion counters."
        );
      }
    } else {
      throw new HabitDeletionIntegrityError(
        "Deletion phases cannot move backward."
      );
    }
  }

  if (
    recordIncrement > HABIT_DELETION_LIMITS.MAX_BATCH_SIZE ||
    revisionIncrement > HABIT_DELETION_LIMITS.MAX_BATCH_SIZE
  ) {
    throw new HabitDeletionIntegrityError(
      "The deletion batch exceeds the supported limit."
    );
  }
}

/* =========================================================
   Original Firestore Timestamps
========================================================= */

export interface HabitDeletionOriginalTimestamps {
  createdAt: unknown;

  habitCreatedAt: unknown;
}

/* =========================================================
   Serialize Updated Deletion Lock
========================================================= */

export function serializeUpdatedHabitDeletionLock(
  previous: HabitDeletionLock,
  next: HabitDeletionLock,
  originalTimestamps: HabitDeletionOriginalTimestamps
) {
  const previousLock =
    habitDeletionLockSchema.parse(previous);

  const nextLock =
    habitDeletionLockSchema.parse(next);

  assertHabitDeletionLockUpdate(
    previousLock,
    nextLock
  );

  const createdAt =
    preserveOriginalTimestamp(
      nextLock.createdAt,
      originalTimestamps.createdAt,
      "createdAt"
    );

  const habitCreatedAt =
    preserveOriginalTimestamp(
      nextLock.habitCreatedAt,
      originalTimestamps.habitCreatedAt,
      "habitCreatedAt"
    );

  assertDocumentSize(nextLock);

  return prepareFirestoreData({
    ...nextLock,

    habitCreatedAt,

    createdAt,

    updatedAt: serverTimestamp(),
  });
}