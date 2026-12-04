import {
  getDocFromServer,
  getDocsFromServer,
} from "firebase/firestore";

import {
  habitDeletionLockDocument,
  habitDeletionLocksCollection,
} from "@/lib/firebase/habitDeletionReferences";

import {
  deserializeHabitDeletionLock,
} from "@/lib/firebase/habitDeletionSerialization";

import {
  habitEntityIdSchema,
} from "@/lib/validation/habits";

import {
  resumeHabitDeletionSchema,
} from "@/lib/validation/habitDeletion";

import {
  throwIfRequestCancelled,
  type RequestCancellationOptions,
} from "@/lib/utils/requestCancellation";

import {
  HabitDeletionIntegrityError,
  assertHabitDeletionOperation,
  getHabitDeletionProgress,
} from "@/features/habits/utils/deletion";

import type {
  EntityId,
  UserId,
} from "@/types/common";

import type {
  ResumeHabitDeletionParameters,
  HabitDeletionLock,
  HabitDeletionProgress,
} from "@/types/habitDeletion";

/* =========================================================
   Errors
========================================================= */

export class HabitDeletionLockNotFoundError extends Error {
  readonly habitId: EntityId;

  constructor(habitId: EntityId) {
    super(
      "No permanent deletion operation exists for this habit."
    );

    this.name = "HabitDeletionLockNotFoundError";

    this.habitId = habitId;
  }
}

/* =========================================================
   Retrieve Persistent Deletion Lock
========================================================= */

export async function getHabitDeletionLock(
  uid: UserId,
  habitId: EntityId
): Promise<HabitDeletionLock | null> {
  const validatedUid =
    habitEntityIdSchema.parse(uid);

  const validatedHabitId =
    habitEntityIdSchema.parse(habitId);

  const reference =
    habitDeletionLockDocument(
      validatedUid,
      validatedHabitId
    );

  const snapshot =
    await getDocFromServer(reference);

  if (!snapshot.exists()) {
    return null;
  }

  return deserializeHabitDeletionLock(
    snapshot,
    validatedUid
  );
}

/* =========================================================
   Retrieve All Persistent Deletion Locks

   Retrieves existing deletion locks within one account
   using a single server-fresh collection query.

   Every returned lock must pass schema, ownership,
   timestamp, and document identity validation.

   Cancelled or invalid requests never return partial
   deletion lock collections.
========================================================= */

export async function listHabitDeletionLocks(
  uid: UserId,
  options: RequestCancellationOptions = {}
): Promise<HabitDeletionLock[]> {
  const { signal } = options;

  throwIfRequestCancelled(signal);

  const validatedUid =
    habitEntityIdSchema.parse(uid);

  const reference =
    habitDeletionLocksCollection(
      validatedUid
    );

  throwIfRequestCancelled(signal);

  const snapshot =
    await getDocsFromServer(reference);

  throwIfRequestCancelled(signal);

  const locks: HabitDeletionLock[] = [];

  const seenHabitIds =
    new Set<EntityId>();

  for (const document of snapshot.docs) {
    throwIfRequestCancelled(signal);

    const lock =
      deserializeHabitDeletionLock(
        document,
        validatedUid
      );

    if (seenHabitIds.has(lock.habitId)) {
      throw new HabitDeletionIntegrityError(
        "Duplicate habit deletion locks were returned."
      );
    }

    seenHabitIds.add(lock.habitId);

    locks.push(lock);
  }

  throwIfRequestCancelled(signal);

  return locks;
}

/* =========================================================
   Require Persistent Deletion Lock
========================================================= */

export async function requireHabitDeletionLock(
  uid: UserId,
  habitId: EntityId
): Promise<HabitDeletionLock> {
  const validatedUid =
    habitEntityIdSchema.parse(uid);

  const validatedHabitId =
    habitEntityIdSchema.parse(habitId);

  const lock =
    await getHabitDeletionLock(
      validatedUid,
      validatedHabitId
    );

  if (lock === null) {
    throw new HabitDeletionLockNotFoundError(
      validatedHabitId
    );
  }

  return lock;
}

/* =========================================================
   Verify Persisted Deletion Operation
========================================================= */

export function assertCreatedHabitDeletionLockMatches(
  expected: HabitDeletionLock,
  actual: HabitDeletionLock
): void {
  if (
    actual.id !== expected.id ||
    actual.userId !== expected.userId ||
    actual.habitId !== expected.habitId ||
    actual.operationId !== expected.operationId ||
    actual.habitVersion !== expected.habitVersion ||
    actual.habitCreatedAt !== expected.habitCreatedAt
  ) {
    throw new HabitDeletionIntegrityError(
      "The persisted deletion lock does not match the expected deletion operation."
    );
  }

  if (actual.version < expected.version) {
    throw new HabitDeletionIntegrityError(
      "The persisted deletion lock version is invalid."
    );
  }
}

/* =========================================================
   Retrieve Existing Deletion Operation

   All deletion mutations are handled exclusively
   through habitDeletionApiService.ts.
========================================================= */

export async function getHabitDeletionOperation(
  uid: UserId,
  parameters: ResumeHabitDeletionParameters
): Promise<HabitDeletionLock> {
  const validatedUid =
    habitEntityIdSchema.parse(uid);

  const validatedParameters =
    resumeHabitDeletionSchema.parse(parameters);

  const lock =
    await requireHabitDeletionLock(
      validatedUid,
      validatedParameters.habitId
    );

  assertHabitDeletionOperation(
    lock,
    validatedParameters.operationId
  );

  return lock;
}

/* =========================================================
   Retrieve Deletion Progress
========================================================= */

export async function getHabitDeletionOperationProgress(
  uid: UserId,
  parameters: ResumeHabitDeletionParameters
): Promise<HabitDeletionProgress> {
  const lock =
    await getHabitDeletionOperation(
      uid,
      parameters
    );

  return getHabitDeletionProgress(lock);
}