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
  createHabitRecordId,
} from "@/lib/utils/habitIdentifiers";

import {
  parseHabitRecord,
} from "@/lib/validation/parseHabitRecord";

import {
  HabitRecordIntegrityError,
} from "@/lib/errors/habitRecordErrors";

import {
  habitSchema,
  habitRevisionSchema,
  habitEntityIdSchema,
} from "@/lib/validation/habits";

import type {
  EntityId,
  UserId,
} from "@/types/common";

import type {
  Habit,
  HabitRevision,
  HabitRecord,
} from "@/types/habits";

/* =========================================================
   Firestore document validation
========================================================= */

function requireDocumentData(
  snapshot: DocumentSnapshot<DocumentData>,
  entityName: string
): DocumentData {
  if (!snapshot.exists()) {
    throw new Error(
      `The requested ${entityName} does not exist.`
    );
  }

  return snapshot.data();
}

/* =========================================================
   Firestore timestamp validation
========================================================= */

function requireFirestoreTimestamp(
  value: unknown,
  fieldName: string
): Timestamp {
  if (!(value instanceof Timestamp)) {
    throw new Error(
      `Invalid Firestore timestamp for ${fieldName}.`
    );
  }

  return value;
}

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
   Shared document identity validation
========================================================= */

function assertDocumentIdentity(
  entity: {
    id: EntityId;
    userId: UserId;
  },
  snapshot: DocumentSnapshot<DocumentData>,
  uid: UserId,
  entityName: string
): void {
  const validatedUid =
    habitEntityIdSchema.parse(uid);

  if (
    entity.id !== snapshot.id ||
    entity.userId !== validatedUid
  ) {
    throw new Error(
      `The ${entityName} ownership or identity is invalid.`
    );
  }
}

/* =========================================================
   Habit record identity validation
========================================================= */

export function assertHabitRecordIdentity(
  record: HabitRecord
): void {
  const expectedId = createHabitRecordId(
    record.habitId,
    record.dateKey
  );

  if (record.id !== expectedId) {
    throw new HabitRecordIntegrityError(
      "The habit record identifier does not match " +
        "its habit and calendar date."
    );
  }
}

/* =========================================================
   Deserialize habit definition
========================================================= */

export function deserializeHabit(
  snapshot: DocumentSnapshot<DocumentData>,
  uid: UserId
): Habit {
  const data = requireDocumentData(
    snapshot,
    "habit"
  );

  const habit = habitSchema.parse({
    ...data,

    createdAt: deserializeTimestamp(
      data.createdAt,
      "createdAt"
    ),

    updatedAt: deserializeTimestamp(
      data.updatedAt,
      "updatedAt"
    ),
  });

  assertDocumentIdentity(
    habit,
    snapshot,
    uid,
    "habit"
  );

  return habit;
}

/* =========================================================
   Deserialize historical habit revision
========================================================= */

export function deserializeHabitRevision(
  snapshot: DocumentSnapshot<DocumentData>,
  uid: UserId
): HabitRevision {
  const data = requireDocumentData(
    snapshot,
    "habit revision"
  );

  const revision = habitRevisionSchema.parse({
    ...data,

    createdAt: deserializeTimestamp(
      data.createdAt,
      "createdAt"
    ),
  });

  assertDocumentIdentity(
    revision,
    snapshot,
    uid,
    "habit revision"
  );

  return revision;
}

/* =========================================================
   Deserialize habit record
========================================================= */

export function deserializeHabitRecord(
  snapshot: DocumentSnapshot<DocumentData>,
  uid: UserId
): HabitRecord {
  const data = requireDocumentData(
    snapshot,
    "habit record"
  );

  const record = parseHabitRecord({
    ...data,

    createdAt: deserializeTimestamp(
      data.createdAt,
      "createdAt"
    ),

    updatedAt: deserializeTimestamp(
      data.updatedAt,
      "updatedAt"
    ),
  });

  const validatedUid =
    habitEntityIdSchema.parse(uid);

  if (
    record.id !== snapshot.id ||
    record.userId !== validatedUid
  ) {
    throw new HabitRecordIntegrityError(
      "The habit record ownership or identity is invalid."
    );
  }

  assertHabitRecordIdentity(record);

  return record;
}

/* =========================================================
   Serialize new habit definition
========================================================= */

export function serializeNewHabit(
  habit: Habit
) {
  const validatedHabit =
    habitSchema.parse(habit);

  if (validatedHabit.version !== 1) {
    throw new Error(
      "A new habit must begin at version one."
    );
  }

  assertDocumentSize(validatedHabit);

  return prepareFirestoreData({
    ...validatedHabit,

    createdAt: serverTimestamp(),

    updatedAt: serverTimestamp(),
  });
}

/* =========================================================
   Serialize updated habit definition

   The original Firestore creation timestamp is
   preserved exactly, including its precision.
========================================================= */

export function serializeUpdatedHabit(
  habit: Habit,
  originalCreatedAt: unknown
) {
  const validatedHabit =
    habitSchema.parse(habit);

  if (validatedHabit.version < 2) {
    throw new Error(
      "An updated habit must have an incremented version."
    );
  }

  const createdAt =
    requireFirestoreTimestamp(
      originalCreatedAt,
      "createdAt"
    );

  if (
    validatedHabit.createdAt !==
    toISOString(createdAt)
  ) {
    throw new Error(
      "The original habit creation timestamp cannot be changed."
    );
  }

  assertDocumentSize(validatedHabit);

  return prepareFirestoreData({
    ...validatedHabit,

    createdAt,

    updatedAt: serverTimestamp(),
  });
}

/* =========================================================
   Serialize immutable habit revision

   Revisions are created once and are not updated
   through ordinary application operations.
========================================================= */

export function serializeNewHabitRevision(
  revision: HabitRevision
) {
  const validatedRevision =
    habitRevisionSchema.parse(revision);

  assertDocumentSize(validatedRevision);

  return prepareFirestoreData({
    ...validatedRevision,

    createdAt: serverTimestamp(),
  });
}

/* =========================================================
   Serialize new habit record
========================================================= */

export function serializeNewHabitRecord(
  record: HabitRecord
) {
  const validatedRecord =
    parseHabitRecord(record);

  assertHabitRecordIdentity(
    validatedRecord
  );

  if (validatedRecord.version !== 1) {
    throw new Error(
      "A new habit record must begin at version one."
    );
  }

  assertDocumentSize(validatedRecord);

  return prepareFirestoreData({
    ...validatedRecord,

    createdAt: serverTimestamp(),

    updatedAt: serverTimestamp(),
  });
}

/* =========================================================
   Serialize updated habit record
========================================================= */

export function serializeUpdatedHabitRecord(
  record: HabitRecord,
  originalCreatedAt: unknown
) {
  const validatedRecord =
    parseHabitRecord(record);

  assertHabitRecordIdentity(
    validatedRecord
  );

  if (validatedRecord.version < 2) {
    throw new Error(
      "An updated habit record must have an incremented version."
    );
  }

  const createdAt =
    requireFirestoreTimestamp(
      originalCreatedAt,
      "createdAt"
    );

  if (
    validatedRecord.createdAt !==
    toISOString(createdAt)
  ) {
    throw new Error(
      "The original habit record creation timestamp cannot be changed."
    );
  }

  assertDocumentSize(validatedRecord);

  return prepareFirestoreData({
    ...validatedRecord,

    createdAt,

    updatedAt: serverTimestamp(),
  });
}