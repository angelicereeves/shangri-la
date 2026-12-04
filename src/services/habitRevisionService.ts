import {
  getDocFromServer,
  getDocsFromServer,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  type DocumentData,
  type QueryDocumentSnapshot,
  type QueryConstraint,
} from "firebase/firestore";

import {
  habitDocument,
  habitRevisionDocument,
  habitRevisionsCollection,
} from "@/lib/firebase/habitReferences";

import {
  deserializeHabit,
  deserializeHabitRevision,
} from "@/lib/firebase/habitSerialization";

import {
  habitSchema,
  habitEntityIdSchema,
  habitDateKeySchema,
  habitPageSizeSchema,
} from "@/lib/validation/habits";

import {
  validateHabitRevisionHistory,
  getLatestHabitRevision,
  getHabitRevisionForDate,
  getHabitConfigurationChanges,
} from "@/features/habits/utils/revisions";

import { HABIT_LIMITS } from "@/config/habits";

import {
  throwIfRequestCancelled,
  type RequestCancellationOptions,
} from "@/lib/utils/requestCancellation";

import type {
  DateKey,
  EntityId,
  UserId,
} from "@/types/common";

import type {
  Habit,
  HabitRevision,
} from "@/types/habits";

/* =========================================================
   Revision pagination
========================================================= */

export type HabitRevisionPageCursor =
  QueryDocumentSnapshot<DocumentData>;

export interface HabitRevisionsPage {
  revisions: HabitRevision[];

  cursor: HabitRevisionPageCursor | null;

  hasMore: boolean;
}

/* =========================================================
   Revision history integrity error
========================================================= */

export class HabitRevisionIntegrityError extends Error {
  constructor(message: string) {
    super(message);

    this.name = "HabitRevisionIntegrityError";
  }
}

/* =========================================================
   Revision history conflict error

   A habit may change while its revision history is being
   retrieved across multiple Firestore queries.
========================================================= */

export class HabitRevisionReadConflictError extends Error {
  constructor() {
    super(
      "The habit changed while its revision history was " +
        "being retrieved. Please try again."
    );

    this.name = "HabitRevisionReadConflictError";
  }
}

/* =========================================================
   Validate complete persisted revision history
========================================================= */

export function assertCompleteHabitRevisionHistory(
  habit: Habit,
  revisions: readonly HabitRevision[]
): HabitRevision[] {
  const validatedHabit = habitSchema.parse(habit);

  let validatedRevisions: HabitRevision[];

  try {
    validatedRevisions = validateHabitRevisionHistory(
      validatedHabit,
      revisions
    );
  } catch (error) {
    throw new HabitRevisionIntegrityError(
      error instanceof Error
        ? error.message
        : "The habit revision history is invalid."
    );
  }

  if (validatedRevisions.length === 0) {
    throw new HabitRevisionIntegrityError(
      "The habit is missing its initial revision."
    );
  }

  const numberedRevisions = [
    ...validatedRevisions,
  ].sort(
    (first, second) =>
      first.revisionNumber - second.revisionNumber
  );

  for (
    let index = 0;
    index < numberedRevisions.length;
    index += 1
  ) {
    const revision = numberedRevisions[index];

    const expectedNumber = index + 1;

    if (revision.revisionNumber !== expectedNumber) {
      throw new HabitRevisionIntegrityError(
        `The habit revision history is missing ` +
          `revision ${expectedNumber}.`
      );
    }

    if (
      revision.effectiveFrom <
      validatedHabit.startDate
    ) {
      throw new HabitRevisionIntegrityError(
        "A habit revision cannot become effective " +
          "before the original habit starting date."
      );
    }
  }

  const initialRevision = numberedRevisions[0];

  if (
    initialRevision.effectiveFrom !==
    validatedHabit.startDate
  ) {
    throw new HabitRevisionIntegrityError(
      "The initial habit revision must become " +
        "effective on the original starting date."
    );
  }

  const latestRevision =
    getLatestHabitRevision(validatedRevisions);

  if (
    latestRevision === null ||
    latestRevision.id !==
      validatedHabit.currentRevisionId
  ) {
    throw new HabitRevisionIntegrityError(
      "The habit does not reference its latest " +
        "saved revision."
    );
  }

  const changes = getHabitConfigurationChanges(
    latestRevision,
    validatedHabit,
    latestRevision.status,
    validatedHabit.status
  );

  if (changes.any) {
    throw new HabitRevisionIntegrityError(
      "The habit configuration does not match " +
        "its latest saved revision."
    );
  }

  return validatedRevisions;
}

/* =========================================================
   Retrieve an individual revision
========================================================= */

export async function getHabitRevision(
  uid: UserId,
  revisionId: EntityId
): Promise<HabitRevision | null> {
  const reference = habitRevisionDocument(
    uid,
    revisionId
  );

  const snapshot = await getDocFromServer(reference);

  if (!snapshot.exists()) {
    return null;
  }

  return deserializeHabitRevision(snapshot, uid);
}

/* =========================================================
   Retrieve a bounded page of habit revisions

   Revisions are ordered by revision number rather than
   effective date so pagination follows creation order.
========================================================= */

export async function getHabitRevisionsPage(
  uid: UserId,
  habitId: EntityId,
  pageSize: number = HABIT_LIMITS.PAGE_SIZE,
  cursor: HabitRevisionPageCursor | null = null,
  options: RequestCancellationOptions = {}
): Promise<HabitRevisionsPage> {
  throwIfRequestCancelled(options.signal);

  const validatedHabitId =
    habitEntityIdSchema.parse(habitId);

  const validatedPageSize =
    habitPageSizeSchema.parse(pageSize);

  const reference = habitRevisionsCollection(uid);

  const constraints: QueryConstraint[] = [
    where("habitId", "==", validatedHabitId),

    orderBy("revisionNumber", "asc"),
  ];

  if (cursor !== null) {
    if (
      cursor.ref.parent.path !== reference.path
    ) {
      throw new Error(
        "The habit revision pagination cursor is invalid."
      );
    }

    const cursorRevision =
      deserializeHabitRevision(cursor, uid);

    if (
      cursorRevision.habitId !== validatedHabitId
    ) {
      throw new Error(
        "The pagination cursor belongs to another habit."
      );
    }

    constraints.push(startAfter(cursor));
  }

  constraints.push(limit(validatedPageSize + 1));

  const revisionsQuery = query(
    reference,
    ...constraints
  );

  throwIfRequestCancelled(options.signal);

  const snapshot = await getDocsFromServer(
    revisionsQuery
  );

  throwIfRequestCancelled(options.signal);

  const hasMore =
    snapshot.docs.length > validatedPageSize;

  const documents = snapshot.docs.slice(
    0,
    validatedPageSize
  );

  const revisions = documents.map((document) => {
    const revision = deserializeHabitRevision(
      document,
      uid
    );

    if (revision.habitId !== validatedHabitId) {
      throw new HabitRevisionIntegrityError(
        "The retrieved revision belongs to another habit."
      );
    }

    return revision;
  });

  throwIfRequestCancelled(options.signal);

  return {
    revisions,

    cursor:
      documents.length > 0
        ? documents[documents.length - 1]
        : null,

    hasMore,
  };
}

/* =========================================================
   Retrieve complete revision history

   Individual queries remain bounded even when a habit
   has accumulated a large revision history.
========================================================= */

export async function listHabitRevisions(
  uid: UserId,
  habitId: EntityId,
  options: RequestCancellationOptions = {}
): Promise<HabitRevision[]> {
  throwIfRequestCancelled(options.signal);

  const revisions: HabitRevision[] = [];

  let cursor: HabitRevisionPageCursor | null = null;

  let hasMore = true;

  while (hasMore) {
    throwIfRequestCancelled(options.signal);

    const page = await getHabitRevisionsPage(
      uid,
      habitId,
      HABIT_LIMITS.MAX_PAGE_SIZE,
      cursor,
      options
    );

    throwIfRequestCancelled(options.signal);

    revisions.push(...page.revisions);

    if (
      page.hasMore &&
      (
        page.cursor === null ||
        page.cursor.id === cursor?.id
      )
    ) {
      throw new HabitRevisionIntegrityError(
        "Habit revision pagination failed to advance."
      );
    }

    cursor = page.cursor;

    hasMore = page.hasMore;
  }

  throwIfRequestCancelled(options.signal);

  return revisions;
}

/* =========================================================
   Retrieve and validate complete revision history

   Read the habit before and after retrieving revisions
   to detect concurrent configuration changes.
========================================================= */

export async function getValidatedHabitRevisionHistory(
  uid: UserId,
  habitId: EntityId,
  options: RequestCancellationOptions = {}
): Promise<HabitRevision[]> {
  throwIfRequestCancelled(options.signal);

  const reference = habitDocument(uid, habitId);

  const initialSnapshot =
    await getDocFromServer(reference);

  throwIfRequestCancelled(options.signal);

  if (!initialSnapshot.exists()) {
    throw new Error(
      "The requested habit does not exist."
    );
  }

  const initialHabit = deserializeHabit(
    initialSnapshot,
    uid
  );

  const revisions = await listHabitRevisions(
    uid,
    habitId,
    options
  );

  throwIfRequestCancelled(options.signal);

  const finalSnapshot =
    await getDocFromServer(reference);

  throwIfRequestCancelled(options.signal);

  if (!finalSnapshot.exists()) {
    throw new HabitRevisionReadConflictError();
  }

  const finalHabit = deserializeHabit(
    finalSnapshot,
    uid
  );

  if (
    initialHabit.version !== finalHabit.version ||
    initialHabit.currentRevisionId !==
      finalHabit.currentRevisionId ||
    initialHabit.updatedAt !== finalHabit.updatedAt ||
    initialHabit.createdAt !== finalHabit.createdAt
  ) {
    throw new HabitRevisionReadConflictError();
  }

  const validatedRevisions =
    assertCompleteHabitRevisionHistory(
      finalHabit,
      revisions
    );

  throwIfRequestCancelled(options.signal);

  return validatedRevisions;
}

/* =========================================================
   Retrieve latest saved revision

   The latest saved revision may not yet be effective.
========================================================= */

export async function getLatestSavedHabitRevision(
  uid: UserId,
  habitId: EntityId,
  options: RequestCancellationOptions = {}
): Promise<HabitRevision> {
  throwIfRequestCancelled(options.signal);

  const revisions =
    await getValidatedHabitRevisionHistory(
      uid,
      habitId,
      options
    );

  throwIfRequestCancelled(options.signal);

  const revision = getLatestHabitRevision(revisions);

  if (revision === null) {
    throw new HabitRevisionIntegrityError(
      "The habit is missing its latest saved revision."
    );
  }

  return revision;
}

/* =========================================================
   Retrieve revision effective on a calendar date
========================================================= */

export async function getEffectiveHabitRevision(
  uid: UserId,
  habitId: EntityId,
  dateKey: DateKey,
  options: RequestCancellationOptions = {}
): Promise<HabitRevision | null> {
  throwIfRequestCancelled(options.signal);

  const validatedDate =
    habitDateKeySchema.parse(dateKey);

  const revisions =
    await getValidatedHabitRevisionHistory(
      uid,
      habitId,
      options
    );

  throwIfRequestCancelled(options.signal);

  return getHabitRevisionForDate(
    revisions,
    validatedDate
  );
}

/* =========================================================
   Retrieve currently effective revision

   The caller supplies today's date in the appropriate
   habit timezone rather than relying on browser time.
========================================================= */

export async function getCurrentEffectiveHabitRevision(
  uid: UserId,
  habitId: EntityId,
  today: DateKey,
  options: RequestCancellationOptions = {}
): Promise<HabitRevision | null> {
  throwIfRequestCancelled(options.signal);

  return getEffectiveHabitRevision(
    uid,
    habitId,
    today,
    options
  );
}