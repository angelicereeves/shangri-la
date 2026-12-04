import {
  habitEntityIdSchema,
  habitNameSchema,
  habitExpectedVersionSchema,
} from "@/lib/validation/habits";

import {
  buildDuplicateHabitConfiguration,
} from "@/features/habits/utils/duplication";

import {
  assertHabitMutationAllowedFromServer,
} from "@/lib/firebase/habitDeletionProtection";

import {
  getDateKey,
} from "@/lib/utils/datetime";

import {
  createHabit,
  requireHabit,
  assertHabitUnchanged,
  HabitConflictError,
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
  Habit,
} from "@/types/habits";

/* =========================================================
   Habit duplication contracts
========================================================= */

export interface DuplicateHabitParameters {
  expectedVersion: number;

  name?: string;
}

/* =========================================================
   Duplicate an existing habit

   Duplication uses the latest saved configuration,
   including any pending configuration changes.

   The source habit is never modified.

   The duplicate receives:
   - A new habit identifier
   - A new initial revision
   - Active lifecycle status
   - Version one
   - A fresh starting date
   - No ending date
   - No historical records

   Creation is delegated to the existing transactional
   habit creation service.
========================================================= */

export async function duplicateHabit(
  uid: UserId,
  habitId: EntityId,
  parameters: DuplicateHabitParameters
): Promise<Habit> {
  const validatedUid =
    habitEntityIdSchema.parse(uid);

  const validatedHabitId =
    habitEntityIdSchema.parse(habitId);

  const expectedVersion =
    habitExpectedVersionSchema.parse(
      parameters.expectedVersion
    );

  const name =
    parameters.name === undefined
      ? undefined
      : habitNameSchema.parse(
          parameters.name
        );

  /* -------------------------------------------------------
     Retrieve the source habit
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
     Validate the source revision history
  ------------------------------------------------------- */

  // Reject duplication before loading revision history
  // when permanent deletion is already underway.
  await assertHabitMutationAllowedFromServer(
    initialHabit
  );

  const revisions =
    await getValidatedHabitRevisionHistory(
      validatedUid,
      validatedHabitId
    );

  /* -------------------------------------------------------
     Check for concurrent source changes
  ------------------------------------------------------- */

  const currentHabit = await requireHabit(
    validatedUid,
    validatedHabitId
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

  assertCompleteHabitRevisionHistory(
    currentHabit,
    revisions
  );

  /* -------------------------------------------------------
     Resolve the duplicate starting date
  ------------------------------------------------------- */

  const now = new Date();

  const today = getDateKey(
    now,
    currentHabit.timezone
  );

  /* -------------------------------------------------------
     Build independent creation input
  ------------------------------------------------------- */

  const configuration =
    buildDuplicateHabitConfiguration({
      habit: currentHabit,

      today,

      name,
    });

  /* -------------------------------------------------------
     Create the duplicate transactionally

     The existing creation service generates independent
     identifiers and atomically creates the habit and
     its initial revision.
  ------------------------------------------------------- */

  return createHabit(
    validatedUid,
    configuration,
    {
      sourceHabit: currentHabit,
    }
  );
}