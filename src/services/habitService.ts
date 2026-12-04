import {
  getDocFromServer,
  getDocsFromServer,
  runTransaction,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  type DocumentData,
  type QueryDocumentSnapshot,
  type QueryConstraint,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import {
  assertHabitMutationAllowedFromServer,
  assertHabitMutationAllowedInTransaction,
} from "@/lib/firebase/habitDeletionProtection";

import {
  habitsCollection,
  habitDocument,
  newHabitDocument,
  newHabitRevisionDocument,
  habitRevisionDocument,
} from "@/lib/firebase/habitReferences";

import {
  deserializeHabit,
  deserializeHabitRevision,
  serializeNewHabit,
  serializeUpdatedHabit,
  serializeNewHabitRevision,
} from "@/lib/firebase/habitSerialization";

import {
  createHabitSchema,
  updateHabitSchema,
  habitSchema,
  habitEntityIdSchema,
  habitPageSizeSchema,
  habitStatusSchema,
  habitExpectedVersionSchema,
} from "@/lib/validation/habits";

import {
  createHabitRevisionSnapshot,
  getInitialHabitRevisionDate,
  getHabitConfigurationChanges,
} from "@/features/habits/utils/revisions";

import {
  planHabitUpdate,
  type HabitUpdatePlan,
  type ChangedHabitUpdate,
} from "@/features/habits/utils/updates";

import {
  assertCompleteHabitRevisionHistory,
  getValidatedHabitRevisionHistory,
} from "./habitRevisionService";

import { getDateKey } from "@/lib/utils/datetime";

import {
  HABIT_DEFAULTS,
  HABIT_LIMITS,
} from "@/config/habits";

import type {
  EntityId,
  UserId,
} from "@/types/common";

import type {
  Habit,
  HabitRevision,
  HabitStatus,
  CreateHabitInput,
  UpdateHabitInput,
} from "@/types/habits";

/* =========================================================
   Habit service errors
========================================================= */

export class HabitConflictError extends Error {
  constructor(
    message: string =
      "This habit has changed since it was opened. " +
      "Please refresh and try again."
  ) {
    super(message);

    this.name = "HabitConflictError";
  }
}

export class HabitNotFoundError extends Error {
  constructor() {
    super("The requested habit does not exist.");

    this.name = "HabitNotFoundError";
  }
}

export class HabitCreationVerificationError extends Error {
  readonly habitId: EntityId;

  constructor(habitId: EntityId) {
    super(
      `The habit creation transaction completed, but ` +
        `habit ${habitId} could not be verified. ` +
        "Refresh your habits before attempting to create it again."
    );

    this.name = "HabitCreationVerificationError";

    this.habitId = habitId;
  }
}

export class HabitUpdateVerificationError extends Error {
  readonly habitId: EntityId;

  readonly revisionId: EntityId;

  constructor(
    habitId: EntityId,
    revisionId: EntityId
  ) {
    super(
      "The habit update transaction completed, but " +
        "the updated documents could not be verified. " +
        "Refresh the habit before attempting another update."
    );

    this.name = "HabitUpdateVerificationError";

    this.habitId = habitId;

    this.revisionId = revisionId;
  }
}

/* =========================================================
   Pagination contracts
========================================================= */

export type HabitPageCursor =
  QueryDocumentSnapshot<DocumentData>;

export interface HabitsPage {
  habits: Habit[];

  cursor: HabitPageCursor | null;

  hasMore: boolean;
}

export interface GetHabitsPageOptions {
  pageSize?: number;

  cursor?: HabitPageCursor | null;

  status?: HabitStatus;
}

export interface ListHabitsOptions {
  status?: HabitStatus;
}

/* =========================================================
   Habit creation contracts
========================================================= */

export interface CreateHabitOptions {
  /**
   * Optional source snapshot for duplication.
   *
   * The source habit and its deletion lock must be
   * checked inside the creation transaction.
   */
  sourceHabit?: Habit;
}

export interface CreatedHabitDocuments {
  habit: Habit;

  revision: HabitRevision;
}

export interface BuildInitialHabitDocumentsParameters {
  uid: UserId;

  habitId: EntityId;

  revisionId: EntityId;

  input: CreateHabitInput;

  timestamp: string;
}

/* =========================================================
   Habit update contracts
========================================================= */

export interface UpdateHabitParameters {
  updates: UpdateHabitInput;

  expectedVersion: number;
}

export type HabitUpdateResult = HabitUpdatePlan;

/* =========================================================
   Build initial habit documents

   This function is intentionally independent of Firestore
   reads and writes so that the creation logic can be
   tested without a running emulator.
========================================================= */

export function buildInitialHabitDocuments(
  parameters: BuildInitialHabitDocumentsParameters
): CreatedHabitDocuments {
  const uid = habitEntityIdSchema.parse(
    parameters.uid
  );

  const habitId = habitEntityIdSchema.parse(
    parameters.habitId
  );

  const revisionId = habitEntityIdSchema.parse(
    parameters.revisionId
  );

  const configuration = createHabitSchema.parse(
    parameters.input
  );

  const habit = habitSchema.parse({
    ...configuration,

    id: habitId,

    userId: uid,

    status: HABIT_DEFAULTS.STATUS,

    currentRevisionId: revisionId,

    version: 1,

    createdAt: parameters.timestamp,

    updatedAt: parameters.timestamp,
  });

  const revision = createHabitRevisionSnapshot({
    id: revisionId,

    habit,

    configuration,

    status: habit.status,

    effectiveFrom:
      getInitialHabitRevisionDate(configuration),

    revisionNumber: 1,

    createdAt: parameters.timestamp,
  });

  assertCompleteHabitRevisionHistory(
    habit,
    [revision]
  );

  return {
    habit,
    revision,
  };
}

/* =========================================================
   Retrieve individual habit
========================================================= */

export async function getHabit(
  uid: UserId,
  habitId: EntityId
): Promise<Habit | null> {
  const reference = habitDocument(
    uid,
    habitId
  );

  const snapshot = await getDocFromServer(
    reference
  );

  if (!snapshot.exists()) {
    return null;
  }

  return deserializeHabit(
    snapshot,
    uid
  );
}

/* =========================================================
   Require an existing habit

   Useful for operations that cannot continue without
   a valid persisted habit definition.
========================================================= */

export async function requireHabit(
  uid: UserId,
  habitId: EntityId
): Promise<Habit> {
  const habit = await getHabit(
    uid,
    habitId
  );

  if (habit === null) {
    throw new HabitNotFoundError();
  }

  return habit;
}

/* =========================================================
   Retrieve a bounded page of habits

   Habits are ordered by creation time rather than
   modification time so ordinary edits do not change
   their position within pagination.
========================================================= */

export async function getHabitsPage(
  uid: UserId,
  options: GetHabitsPageOptions = {}
): Promise<HabitsPage> {
  const validatedPageSize =
    habitPageSizeSchema.parse(
      options.pageSize ??
        HABIT_LIMITS.PAGE_SIZE
    );

  const validatedStatus =
    options.status === undefined
      ? undefined
      : habitStatusSchema.parse(
          options.status
        );

  const reference = habitsCollection(uid);

  const constraints: QueryConstraint[] = [];

  if (validatedStatus !== undefined) {
    constraints.push(
      where(
        "status",
        "==",
        validatedStatus
      )
    );
  }

  constraints.push(
    orderBy("createdAt", "desc")
  );

  const cursor = options.cursor ?? null;

  if (cursor !== null) {
    if (
      cursor.ref.parent.path !==
      reference.path
    ) {
      throw new Error(
        "The habit pagination cursor is invalid."
      );
    }

    const cursorHabit = deserializeHabit(
      cursor,
      uid
    );

    if (
      validatedStatus !== undefined &&
      cursorHabit.status !== validatedStatus
    ) {
      throw new Error(
        "The pagination cursor does not match " +
          "the requested habit status."
      );
    }

    constraints.push(
      startAfter(cursor)
    );
  }

  constraints.push(
    limit(validatedPageSize + 1)
  );

  const habitsQuery = query(
    reference,
    ...constraints
  );

  const snapshot = await getDocsFromServer(
    habitsQuery
  );

  const hasMore =
    snapshot.docs.length > validatedPageSize;

  const documents = snapshot.docs.slice(
    0,
    validatedPageSize
  );

  const habits = documents.map(
    (document) => {
      const habit = deserializeHabit(
        document,
        uid
      );

      if (
        validatedStatus !== undefined &&
        habit.status !== validatedStatus
      ) {
        throw new Error(
          "The retrieved habit does not match " +
            "the requested status."
        );
      }

      return habit;
    }
  );

  return {
    habits,

    cursor:
      documents.length > 0
        ? documents[documents.length - 1]
        : null,

    hasMore,
  };
}

/* =========================================================
   Retrieve all habits through bounded queries
========================================================= */

export async function listHabits(
  uid: UserId,
  options: ListHabitsOptions = {}
): Promise<Habit[]> {
  const habits: Habit[] = [];

  const habitIds = new Set<EntityId>();

  let cursor: HabitPageCursor | null = null;

  let hasMore = true;

  while (hasMore) {
    const page = await getHabitsPage(
      uid,
      {
        pageSize: HABIT_LIMITS.MAX_PAGE_SIZE,

        cursor,

        status: options.status,
      }
    );

    for (const habit of page.habits) {
      if (habitIds.has(habit.id)) {
        throw new HabitConflictError(
          "The habit list changed while it was " +
            "being retrieved. Please try again."
        );
      }

      habitIds.add(habit.id);

      habits.push(habit);
    }

    if (
      page.hasMore &&
      (
        page.cursor === null ||
        page.cursor.id === cursor?.id
      )
    ) {
      throw new Error(
        "Habit pagination failed to advance."
      );
    }

    cursor = page.cursor;

    hasMore = page.hasMore;
  }

  return habits;
}

/* =========================================================
   Retrieve habits by saved lifecycle status

   These helpers use the latest saved habit definition.
   Historical and currently effective status must be
   resolved through the revision engine.
========================================================= */

export async function listActiveHabits(
  uid: UserId
): Promise<Habit[]> {
  return listHabits(uid, {
    status: "active",
  });
}

export async function listPausedHabits(
  uid: UserId
): Promise<Habit[]> {
  return listHabits(uid, {
    status: "paused",
  });
}

export async function listArchivedHabits(
  uid: UserId
): Promise<Habit[]> {
  return listHabits(uid, {
    status: "archived",
  });
}

/* =========================================================
   Verify newly created habit documents

   Both documents are retrieved from the server after
   the transaction commits.
========================================================= */

async function verifyCreatedHabit(
  uid: UserId,
  habitId: EntityId,
  revisionId: EntityId
): Promise<Habit> {
  try {
    const [
      habitSnapshot,
      revisionSnapshot,
    ] = await Promise.all([
      getDocFromServer(
        habitDocument(uid, habitId)
      ),

      getDocFromServer(
        habitRevisionDocument(uid, revisionId)
      ),
    ]);

    if (
      !habitSnapshot.exists() ||
      !revisionSnapshot.exists()
    ) {
      throw new Error(
        "The created habit documents are missing."
      );
    }

    const habit = deserializeHabit(
      habitSnapshot,
      uid
    );

    const revision = deserializeHabitRevision(
      revisionSnapshot,
      uid
    );

    if (
      habit.version !== 1 ||
      habit.currentRevisionId !== revisionId ||
      revision.revisionNumber !== 1 ||
      habit.status !== "active" ||
      revision.status !== "active"
    ) {
      throw new Error(
        "The created habit documents have changed."
      );
    }

    assertCompleteHabitRevisionHistory(
      habit,
      [revision]
    );

    return habit;
  } catch {
    throw new HabitCreationVerificationError(
      habitId
    );
  }
}

/* =========================================================
   Transactionally create a habit

   The habit definition and its initial revision are
   committed together.

   All transaction reads occur before any writes.
========================================================= */

export async function createHabit(
  uid: UserId,
  input: CreateHabitInput,
  options: CreateHabitOptions = {}
): Promise<Habit> {
  const validatedUid =
    habitEntityIdSchema.parse(uid);

  const validatedInput =
    createHabitSchema.parse(input);

  const sourceHabit =
    options.sourceHabit === undefined
      ? null
      : habitSchema.parse(options.sourceHabit);

  if (
    sourceHabit !== null &&
    sourceHabit.userId !== validatedUid
  ) {
    throw new HabitConflictError(
      "The source habit belongs to another user."
    );
  }

  const sourceReference =
    sourceHabit === null
      ? null
      : habitDocument(
          validatedUid,
          sourceHabit.id
        );

  const reference = newHabitDocument(
    validatedUid
  );

  const revisionReference =
    newHabitRevisionDocument(
      validatedUid
    );

  const {
    habit,
    revision,
  } = buildInitialHabitDocuments({
    uid: validatedUid,

    habitId: reference.id,

    revisionId: revisionReference.id,

    input: validatedInput,

    timestamp: new Date().toISOString(),
  });

  await runTransaction(
    db,

    async (transaction) => {
      // Duplication must verify the source habit and its
      // deletion lock within the same transaction that
      // creates the independent habit.
      //
      // These checks run again on every automatic
      // Firestore transaction retry.
      if (
        sourceHabit !== null &&
        sourceReference !== null
      ) {
        const sourceSnapshot =
          await transaction.get(sourceReference);

        if (!sourceSnapshot.exists()) {
          throw new HabitNotFoundError();
        }

        const currentSource = deserializeHabit(
          sourceSnapshot,
          validatedUid
        );

        assertHabitUnchanged(
          sourceHabit,
          currentSource
        );

        await assertHabitMutationAllowedInTransaction(
          transaction,
          currentSource
        );
      }

      const existingHabit =
        await transaction.get(reference);

      const existingRevision =
        await transaction.get(
          revisionReference
        );

      if (existingHabit.exists()) {
        throw new HabitConflictError(
          "A habit with this identifier already exists."
        );
      }

      if (existingRevision.exists()) {
        throw new HabitConflictError(
          "A habit revision with this identifier already exists."
        );
      }

      transaction.set(
        reference,

        serializeNewHabit(habit)
      );

      transaction.set(
        revisionReference,

        serializeNewHabitRevision(revision)
      );
    }
  );

  return verifyCreatedHabit(
    validatedUid,

    reference.id,

    revisionReference.id
  );
}

/* =========================================================
   Verify that a habit has not changed

   The expected habit was retrieved before loading its
   revision history. The actual habit is read inside
   the transaction.

   Comparing the saved configuration as well as its
   metadata provides an additional integrity check.
========================================================= */

export function assertHabitUnchanged(
  expected: Habit,
  actual: Habit
): void {
  if (
    expected.id !== actual.id ||
    expected.userId !== actual.userId ||
    expected.version !== actual.version ||
    expected.currentRevisionId !==
      actual.currentRevisionId ||
    expected.createdAt !== actual.createdAt ||
    expected.updatedAt !== actual.updatedAt ||
    expected.startDate !== actual.startDate
  ) {
    throw new HabitConflictError();
  }

  const changes = getHabitConfigurationChanges(
    expected,
    actual,
    expected.status,
    actual.status
  );

  if (changes.any) {
    throw new HabitConflictError();
  }
}

/* =========================================================
   Verify a committed habit update

   Server-generated timestamps are retrieved rather
   than returning the temporary timestamps used by
   the update planner.

   A verification failure does not mean the transaction
   was rolled back. The caller must refresh before
   attempting another mutation.
========================================================= */

async function verifyUpdatedHabit(
  uid: UserId,
  plan: ChangedHabitUpdate,
  previousRevisions: readonly HabitRevision[]
): Promise<ChangedHabitUpdate> {
  try {
    const [
      habitSnapshot,
      revisionSnapshot,
    ] = await Promise.all([
      getDocFromServer(
        habitDocument(
          uid,
          plan.habit.id
        )
      ),

      getDocFromServer(
        habitRevisionDocument(
          uid,
          plan.revision.id
        )
      ),
    ]);

    if (
      !habitSnapshot.exists() ||
      !revisionSnapshot.exists()
    ) {
      throw new Error(
        "The updated habit documents are missing."
      );
    }

    const habit = deserializeHabit(
      habitSnapshot,
      uid
    );

    const revision = deserializeHabitRevision(
      revisionSnapshot,
      uid
    );

    if (
      habit.id !== plan.habit.id ||
      habit.userId !== plan.habit.userId ||
      habit.version !== plan.habit.version ||
      habit.currentRevisionId !==
        plan.revision.id ||
      habit.createdAt !== plan.habit.createdAt ||
      habit.startDate !== plan.habit.startDate
    ) {
      throw new Error(
        "The updated habit metadata is inconsistent."
      );
    }

    if (
      revision.id !== plan.revision.id ||
      revision.userId !== plan.revision.userId ||
      revision.habitId !== plan.revision.habitId ||
      revision.revisionNumber !==
        plan.revision.revisionNumber ||
      revision.effectiveFrom !==
        plan.revision.effectiveFrom ||
      revision.startDate !==
        plan.revision.startDate
    ) {
      throw new Error(
        "The updated revision metadata is inconsistent."
      );
    }

    const habitChanges =
      getHabitConfigurationChanges(
        plan.habit,
        habit,
        plan.habit.status,
        habit.status
      );

    if (habitChanges.any) {
      throw new Error(
        "The persisted habit configuration " +
          "does not match the committed update."
      );
    }

    const revisionChanges =
      getHabitConfigurationChanges(
        plan.revision,
        revision,
        plan.revision.status,
        revision.status
      );

    if (revisionChanges.any) {
      throw new Error(
        "The persisted revision configuration " +
          "does not match the committed update."
      );
    }

    assertCompleteHabitRevisionHistory(
      habit,
      [
        ...previousRevisions,
        revision,
      ]
    );

    return {
      ...plan,

      habit,

      revision,
    };
  } catch {
    throw new HabitUpdateVerificationError(
      plan.habit.id,
      plan.revision.id
    );
  }
}

/* =========================================================
   Transactionally update habit configuration

   Revision history is retrieved before the transaction
   because the Firestore client SDK does not support
   collection queries inside transactions.

   The persisted habit is then reread inside the
   transaction to protect against concurrent changes.

   Configuration changes and their immutable revisions
   are committed atomically.
========================================================= */

export async function updateHabit(
  uid: UserId,
  habitId: EntityId,
  parameters: UpdateHabitParameters
): Promise<HabitUpdateResult> {
  const validatedUid =
    habitEntityIdSchema.parse(uid);

  const validatedHabitId =
    habitEntityIdSchema.parse(habitId);

  const validatedUpdates =
    updateHabitSchema.parse(
      parameters.updates
    );

  const expectedVersion =
    habitExpectedVersionSchema.parse(
      parameters.expectedVersion
    );

  const initialHabit = await requireHabit(
    validatedUid,
    validatedHabitId
  );

  if (initialHabit.version !== expectedVersion) {
    throw new HabitConflictError();
  }

  // Reject edits before loading potentially large revision
  // histories when permanent deletion is already underway.
  await assertHabitMutationAllowedFromServer(initialHabit);

  const revisions =
    await getValidatedHabitRevisionHistory(
      validatedUid,
      validatedHabitId
    );

  const reference = habitDocument(
    validatedUid,
    validatedHabitId
  );

  // Generate the revision identifier once so automatic
  // transaction retries use the same document reference.
  const revisionReference =
    newHabitRevisionDocument(
      validatedUid
    );

  const result = await runTransaction(
    db,

    async (transaction): Promise<HabitUpdatePlan> => {
      const habitSnapshot =
        await transaction.get(reference);

      if (!habitSnapshot.exists()) {
        throw new HabitNotFoundError();
      }

      const currentHabit = deserializeHabit(
        habitSnapshot,
        validatedUid
      );

      assertHabitUnchanged(
        initialHabit,
        currentHabit
      );

      if (
        currentHabit.version !== expectedVersion
      ) {
        throw new HabitConflictError();
      }

      // Recheck the deletion lock inside every transaction
      // attempt to protect against concurrent deletion.
      await assertHabitMutationAllowedInTransaction(
        transaction,
        currentHabit
      );

      const validatedRevisions =
        assertCompleteHabitRevisionHistory(
          currentHabit,
          revisions
        );

      // Use a single instant for both the date key and
      // the planner timestamp within this attempt.
      const now = new Date();

      const today = getDateKey(
        now,
        currentHabit.timezone
      );

      const plan = planHabitUpdate({
        habit: currentHabit,

        revisions: validatedRevisions,

        updates: validatedUpdates,

        expectedVersion,

        revisionId: revisionReference.id,

        today,

        timestamp: now.toISOString(),
      });

      // No-op updates must not create revisions or
      // increment the habit version.
      if (!plan.changed) {
        return plan;
      }

      const existingRevision =
        await transaction.get(
          revisionReference
        );

      if (existingRevision.exists()) {
        throw new HabitConflictError(
          "A habit revision with this identifier already exists."
        );
      }

      // All reads have completed before either write.
      transaction.set(
        reference,

        serializeUpdatedHabit(
          plan.habit,
          habitSnapshot.data().createdAt
        )
      );

      transaction.set(
        revisionReference,

        serializeNewHabitRevision(
          plan.revision
        )
      );

      return plan;
    }
  );

  if (!result.changed) {
    return result;
  }

  return verifyUpdatedHabit(
    validatedUid,
    result,
    revisions
  );
}