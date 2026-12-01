import {
  getDocFromServer,
  serverTimestamp,
  type Transaction,
  type DocumentData,
  type DocumentSnapshot,
  type DocumentReference,
} from "firebase/firestore";

import {
  scheduleRevisionDocument,
} from "@/lib/firebase/scheduleRevisionReference";

import {
  toISOString,
} from "@/lib/firebase/timestamps";

import {
  SCHEDULE_REVISION_LIMITS,
} from "@/config/scheduleRevision";

import {
  scheduleRevisionSchema,
  scheduleRevisionSnapshotSchema,
  scheduleRevisionNumberSchema,
  storedScheduleRevisionNumberSchema,
} from "@/lib/validation/scheduleRevision";

import {
  scheduleEntityIdSchema,
} from "@/lib/validation/schedule";

import {
  ScheduleReconciliationError,
} from "@/features/schedule/utils/reconciliationErrors";

import type {
  UserId,
} from "@/types/common";

import type {
  ScheduleRevision,
  ScheduleRevisionSnapshot,
} from "@/types/scheduleRevision";

/* =========================================================
   Transactional revision state
========================================================= */

export interface TransactionalScheduleRevision {
  userId: UserId;

  reference: DocumentReference<DocumentData>;

  snapshot: DocumentSnapshot<DocumentData>;

  current: ScheduleRevisionSnapshot;
}

/* =========================================================
   Deserialize a stored revision
========================================================= */

function deserializeScheduleRevision(
  snapshot: DocumentSnapshot<DocumentData>,
  uid: UserId
): ScheduleRevision | null {
  if (!snapshot.exists()) {
    return null;
  }

  const data = snapshot.data();

  const revision =
    scheduleRevisionSchema.parse({
      ...data,

      createdAt: toISOString(
        data.createdAt
      ),

      updatedAt: toISOString(
        data.updatedAt
      ),
    });

  if (revision.userId !== uid) {
    throw new Error(
      "The schedule revision ownership is invalid."
    );
  }

  return revision;
}

/* =========================================================
   Convert a stored revision into a snapshot
========================================================= */

function createRevisionSnapshot(
  revision: ScheduleRevision | null
): ScheduleRevisionSnapshot {
  return scheduleRevisionSnapshotSchema.parse({
    exists: revision !== null,

    revision:
      revision?.revision ??
      SCHEDULE_REVISION_LIMITS.initialRevision,
  });
}

/* =========================================================
   Retrieve the complete schedule revision
========================================================= */

export async function getScheduleRevision(
  uid: UserId
): Promise<ScheduleRevision | null> {
  const validatedUid =
    scheduleEntityIdSchema.parse(uid);

  const reference =
    scheduleRevisionDocument(
      validatedUid
    );

  const snapshot =
    await getDocFromServer(reference);

  return deserializeScheduleRevision(
    snapshot,
    validatedUid
  );
}

/* =========================================================
   Retrieve the current revision snapshot
========================================================= */

export async function getScheduleRevisionSnapshot(
  uid: UserId
): Promise<ScheduleRevisionSnapshot> {
  const revision =
    await getScheduleRevision(uid);

  return createRevisionSnapshot(
    revision
  );
}

/* =========================================================
   Read a revision inside an existing transaction

   All transaction reads must occur before
   any transaction writes.
========================================================= */

export async function readScheduleRevisionInTransaction(
  transaction: Transaction,
  uid: UserId
): Promise<TransactionalScheduleRevision> {
  const validatedUid =
    scheduleEntityIdSchema.parse(uid);

  const reference =
    scheduleRevisionDocument(
      validatedUid
    );

  const snapshot =
    await transaction.get(reference);

  const revision =
    deserializeScheduleRevision(
      snapshot,
      validatedUid
    );

  return {
    userId: validatedUid,

    reference,

    snapshot,

    current: createRevisionSnapshot(
      revision
    ),
  };
}

/* =========================================================
   Validate an expected schedule revision
========================================================= */

export function assertScheduleRevisionMatches(
  current: ScheduleRevisionSnapshot,
  expectedRevision: number
): void {
  const validatedCurrent =
    scheduleRevisionSnapshotSchema.parse(
      current
    );

  const validatedExpected =
    scheduleRevisionNumberSchema.parse(
      expectedRevision
    );

  if (
    validatedCurrent.revision !==
    validatedExpected
  ) {
    throw new ScheduleReconciliationError(
      "record-conflict",

      "Your schedule has changed since this edit was opened. " +
        "Please refresh the schedule before continuing."
    );
  }
}

/* =========================================================
   Compare two revision snapshots
========================================================= */

export function areScheduleRevisionsEqual(
  first: ScheduleRevisionSnapshot,
  second: ScheduleRevisionSnapshot
): boolean {
  const validatedFirst =
    scheduleRevisionSnapshotSchema.parse(
      first
    );

  const validatedSecond =
    scheduleRevisionSnapshotSchema.parse(
      second
    );

  return (
    validatedFirst.exists ===
      validatedSecond.exists &&

    validatedFirst.revision ===
      validatedSecond.revision
  );
}

/* =========================================================
   Calculate the next schedule revision
========================================================= */

export function getNextScheduleRevision(
  currentRevision: number
): number {
  const validatedRevision =
    scheduleRevisionNumberSchema.parse(
      currentRevision
    );

  if (
    validatedRevision >=
    SCHEDULE_REVISION_LIMITS.maximumRevision
  ) {
    throw new Error(
      "The maximum schedule revision has been reached."
    );
  }

  return storedScheduleRevisionNumberSchema.parse(
    validatedRevision + 1
  );
}

/* =========================================================
   Increment a revision inside a transaction

   This function does not perform additional reads.

   Call exactly once per structural transaction,
   after completing all required transaction reads.
========================================================= */

export function incrementScheduleRevisionInTransaction(
  transaction: Transaction,
  state: TransactionalScheduleRevision
): ScheduleRevisionSnapshot {
  const validatedUid =
    scheduleEntityIdSchema.parse(
      state.userId
    );

  const expectedReference =
    scheduleRevisionDocument(
      validatedUid
    );

  if (
    state.reference.path !==
      expectedReference.path ||

    state.snapshot.ref.path !==
      expectedReference.path
  ) {
    throw new Error(
      "The schedule revision reference is invalid."
    );
  }

  const storedRevision =
    deserializeScheduleRevision(
      state.snapshot,
      validatedUid
    );

  const actualSnapshot =
    createRevisionSnapshot(
      storedRevision
    );

  if (
    !areScheduleRevisionsEqual(
      actualSnapshot,
      state.current
    )
  ) {
    throw new Error(
      "The transactional schedule revision state is invalid."
    );
  }

  const nextRevision =
    getNextScheduleRevision(
      actualSnapshot.revision
    );

  if (state.snapshot.exists()) {
    transaction.update(
      state.reference,
      {
        revision: nextRevision,

        updatedAt: serverTimestamp(),
      }
    );
  } else {
    transaction.set(
      state.reference,
      {
        userId: validatedUid,

        revision: nextRevision,

        createdAt: serverTimestamp(),

        updatedAt: serverTimestamp(),
      }
    );
  }

  return scheduleRevisionSnapshotSchema.parse({
    exists: true,

    revision: nextRevision,
  });
}