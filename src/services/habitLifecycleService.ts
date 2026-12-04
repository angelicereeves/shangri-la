import {
  getDocFromServer,
  runTransaction,
} from "firebase/firestore";

import { db } from "@/lib/firebase/client";

import {
  assertHabitMutationAllowedFromServer,
  assertHabitMutationAllowedInTransaction,
} from "@/lib/firebase/habitDeletionProtection";

import {
  habitDocument,
  habitRevisionDocument,
  newHabitRevisionDocument,
} from "@/lib/firebase/habitReferences";

import {
  deserializeHabit,
  deserializeHabitRevision,
  serializeUpdatedHabit,
  serializeNewHabitRevision,
} from "@/lib/firebase/habitSerialization";

import {
  habitEntityIdSchema,
  habitExpectedVersionSchema,
} from "@/lib/validation/habits";

import {
  planHabitLifecycleTransition,
  validateHabitLifecycleAction,
  type HabitLifecycleAction,
  type HabitLifecycleTransitionPlan,
} from "@/features/habits/utils/lifecycle";

import {
  getHabitConfigurationChanges,
} from "@/features/habits/utils/revisions";

import {
  getDateKey,
} from "@/lib/utils/datetime";

import {
  requireHabit,
  assertHabitUnchanged,
  HabitConflictError,
  HabitNotFoundError,
} from "./habitService";

import {
  getValidatedHabitRevisionHistory,
  assertCompleteHabitRevisionHistory,
} from "./habitRevisionService";

import type {
  EntityId,
  UserId,
} from "@/types/common";

import type {
  HabitRevision,
} from "@/types/habits";

/* =========================================================
   Lifecycle service errors
========================================================= */

export class HabitLifecycleVerificationError extends Error {
  readonly habitId: EntityId;

  readonly revisionId: EntityId;

  readonly action: HabitLifecycleAction;

  constructor(
    habitId: EntityId,
    revisionId: EntityId,
    action: HabitLifecycleAction
  ) {
    super(
      `The habit ${action} transaction completed, but ` +
        "the updated documents could not be verified. " +
        "Refresh the habit before attempting another lifecycle action."
    );

    this.name = "HabitLifecycleVerificationError";

    this.habitId = habitId;

    this.revisionId = revisionId;

    this.action = action;
  }
}

/* =========================================================
   Lifecycle service contracts
========================================================= */

export interface HabitLifecycleParameters {
  expectedVersion: number;
}

export interface TransitionHabitLifecycleParameters
  extends HabitLifecycleParameters {
  action: HabitLifecycleAction;
}

export type HabitLifecycleResult =
  HabitLifecycleTransitionPlan;

/* =========================================================
   Verify committed lifecycle transition

   Retrieve server-generated timestamps and verify that
   the persisted habit and immutable revision match
   the committed transition plan.
========================================================= */

async function verifyHabitLifecycleTransition(
  uid: UserId,
  plan: HabitLifecycleTransitionPlan,
  previousRevisions: readonly HabitRevision[]
): Promise<HabitLifecycleResult> {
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
        "The lifecycle transition documents are missing."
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

    /* -----------------------------------------------------
       Verify persisted habit metadata
    ----------------------------------------------------- */

    if (
      habit.id !== plan.habit.id ||
      habit.userId !== plan.habit.userId ||
      habit.version !== plan.habit.version ||
      habit.currentRevisionId !== plan.revision.id ||
      habit.createdAt !== plan.habit.createdAt ||
      habit.startDate !== plan.habit.startDate ||
      habit.status !== plan.nextStatus
    ) {
      throw new Error(
        "The persisted lifecycle habit metadata is inconsistent."
      );
    }

    /* -----------------------------------------------------
       Verify persisted revision metadata
    ----------------------------------------------------- */

    if (
      revision.id !== plan.revision.id ||
      revision.userId !== plan.revision.userId ||
      revision.habitId !== plan.habit.id ||
      revision.revisionNumber !==
        plan.revision.revisionNumber ||
      revision.effectiveFrom !== plan.effectiveFrom ||
      revision.startDate !== plan.revision.startDate ||
      revision.status !== plan.nextStatus
    ) {
      throw new Error(
        "The persisted lifecycle revision metadata is inconsistent."
      );
    }

    /* -----------------------------------------------------
       Verify that the habit configuration was preserved
    ----------------------------------------------------- */

    const habitChanges =
      getHabitConfigurationChanges(
        plan.habit,
        habit,
        plan.habit.status,
        habit.status
      );

    if (habitChanges.any) {
      throw new Error(
        "The persisted habit configuration does not match " +
          "the committed lifecycle transition."
      );
    }

    /* -----------------------------------------------------
       Verify the immutable revision configuration
    ----------------------------------------------------- */

    const revisionChanges =
      getHabitConfigurationChanges(
        plan.revision,
        revision,
        plan.revision.status,
        revision.status
      );

    if (revisionChanges.any) {
      throw new Error(
        "The persisted revision configuration does not match " +
          "the committed lifecycle transition."
      );
    }

    /* -----------------------------------------------------
       Verify complete revision history
    ----------------------------------------------------- */

    assertCompleteHabitRevisionHistory(
      habit,
      [
        ...previousRevisions,
        revision,
      ]
    );

    /* -----------------------------------------------------
       Return verified server documents
    ----------------------------------------------------- */

    return {
      ...plan,

      habit,

      revision,
    };
  } catch {
    throw new HabitLifecycleVerificationError(
      plan.habit.id,
      plan.revision.id,
      plan.action
    );
  }
}

/* =========================================================
   Transactionally transition habit lifecycle

   The habit definition and its new immutable revision
   are committed together.

   Existing revisions and historical records are never
   modified by this operation.
========================================================= */

export async function transitionHabitLifecycle(
  uid: UserId,
  habitId: EntityId,
  parameters: TransitionHabitLifecycleParameters
): Promise<HabitLifecycleResult> {
  /* -------------------------------------------------------
     Validate operation inputs
  ------------------------------------------------------- */

  const validatedUid =
    habitEntityIdSchema.parse(uid);

  const validatedHabitId =
    habitEntityIdSchema.parse(habitId);

  const expectedVersion =
    habitExpectedVersionSchema.parse(
      parameters.expectedVersion
    );

  const action =
    validateHabitLifecycleAction(
      parameters.action
    );

  /* -------------------------------------------------------
     Retrieve the current habit
  ------------------------------------------------------- */

  const initialHabit = await requireHabit(
    validatedUid,
    validatedHabitId
  );

  if (
    initialHabit.version !== expectedVersion
  ) {
    throw new HabitConflictError();
  }

  /* -------------------------------------------------------
     Retrieve and validate revision history

     Collection queries must occur outside the
     Firestore client transaction.
  ------------------------------------------------------- */

  // Reject lifecycle changes before retrieving revision
  // history when permanent deletion is underway.
  await assertHabitMutationAllowedFromServer(initialHabit);

  const revisions =
    await getValidatedHabitRevisionHistory(
      validatedUid,
      validatedHabitId
    );

  /* -------------------------------------------------------
     Resolve document references

     Generate the new revision identifier once so that
     automatic transaction retries reuse the same ID.
  ------------------------------------------------------- */

  const reference = habitDocument(
    validatedUid,
    validatedHabitId
  );

  const revisionReference =
    newHabitRevisionDocument(
      validatedUid
    );

  /* -------------------------------------------------------
     Execute atomic lifecycle transition
  ------------------------------------------------------- */

  const plan = await runTransaction(
    db,

    async (
      transaction
    ): Promise<HabitLifecycleTransitionPlan> => {
      /* ---------------------------------------------------
         Retrieve habit inside transaction
      --------------------------------------------------- */

      const habitSnapshot =
        await transaction.get(reference);

      if (!habitSnapshot.exists()) {
        throw new HabitNotFoundError();
      }

      const currentHabit =
        deserializeHabit(
          habitSnapshot,
          validatedUid
        );

      /* ---------------------------------------------------
         Protect against concurrent modifications
      --------------------------------------------------- */

      assertHabitUnchanged(
        initialHabit,
        currentHabit
      );

      if (
        currentHabit.version !== expectedVersion
      ) {
        throw new HabitConflictError();
      }

      /* ---------------------------------------------------
         Validate history against transactional habit
      --------------------------------------------------- */

      // Recheck the deletion lock during every transaction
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

      /* ---------------------------------------------------
         Resolve current date in habit timezone

         Use the same instant for both the local date
         and the temporary planner timestamp.
      --------------------------------------------------- */

      const now = new Date();

      const today = getDateKey(
        now,
        currentHabit.timezone
      );

      /* ---------------------------------------------------
         Build lifecycle transition plan

         The planner handles:
         - Valid lifecycle transitions
         - Pending revision protection
         - Effective dates
         - Version increments
         - Immutable revision construction
         - Configuration preservation
      --------------------------------------------------- */

      const transition =
        planHabitLifecycleTransition({
          habit: currentHabit,

          revisions: validatedRevisions,

          action,

          expectedVersion,

          revisionId: revisionReference.id,

          today,

          timestamp: now.toISOString(),
        });

      /* ---------------------------------------------------
         Protect against revision ID collisions
      --------------------------------------------------- */

      const existingRevision =
        await transaction.get(
          revisionReference
        );

      if (existingRevision.exists()) {
        throw new HabitConflictError(
          "A habit revision with this identifier already exists."
        );
      }

      /* ---------------------------------------------------
         Persist updated habit

         Preserve the original creation timestamp,
         including its Firestore timestamp precision.
      --------------------------------------------------- */

      transaction.set(
        reference,

        serializeUpdatedHabit(
          transition.habit,
          habitSnapshot.data().createdAt
        )
      );

      /* ---------------------------------------------------
         Persist immutable lifecycle revision

         All transaction reads have completed before
         either document is written.
      --------------------------------------------------- */

      transaction.set(
        revisionReference,

        serializeNewHabitRevision(
          transition.revision
        )
      );

      return transition;
    }
  );

  /* -------------------------------------------------------
     Verify committed documents

     A verification failure does not mean that the
     transaction was rolled back.
  ------------------------------------------------------- */

  return verifyHabitLifecycleTransition(
    validatedUid,
    plan,
    revisions
  );
}

/* =========================================================
   Pause an active habit
========================================================= */

export async function pauseHabit(
  uid: UserId,
  habitId: EntityId,
  parameters: HabitLifecycleParameters
): Promise<HabitLifecycleResult> {
  return transitionHabitLifecycle(
    uid,
    habitId,
    {
      expectedVersion:
        parameters.expectedVersion,

      action: "pause",
    }
  );
}

/* =========================================================
   Resume a paused habit
========================================================= */

export async function resumeHabit(
  uid: UserId,
  habitId: EntityId,
  parameters: HabitLifecycleParameters
): Promise<HabitLifecycleResult> {
  return transitionHabitLifecycle(
    uid,
    habitId,
    {
      expectedVersion:
        parameters.expectedVersion,

      action: "resume",
    }
  );
}

/* =========================================================
   Archive an active or paused habit
========================================================= */

export async function archiveHabit(
  uid: UserId,
  habitId: EntityId,
  parameters: HabitLifecycleParameters
): Promise<HabitLifecycleResult> {
  return transitionHabitLifecycle(
    uid,
    habitId,
    {
      expectedVersion:
        parameters.expectedVersion,

      action: "archive",
    }
  );
}

/* =========================================================
   Restore an archived habit
========================================================= */

export async function restoreHabit(
  uid: UserId,
  habitId: EntityId,
  parameters: HabitLifecycleParameters
): Promise<HabitLifecycleResult> {
  return transitionHabitLifecycle(
    uid,
    habitId,
    {
      expectedVersion:
        parameters.expectedVersion,

      action: "restore",
    }
  );
}