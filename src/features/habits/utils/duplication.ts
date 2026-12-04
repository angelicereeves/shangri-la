import { HABIT_LIMITS } from "@/config/habits";

import {
  createHabitSchema,
  habitSchema,
  habitNameSchema,
  habitDateKeySchema,
} from "@/lib/validation/habits";

import {
  extractHabitConfiguration,
} from "./revisions";

import type {
  DateKey,
} from "@/types/common";

import type {
  Habit,
  CreateHabitInput,
} from "@/types/habits";

/* =========================================================
   Duplication constants
========================================================= */

export const HABIT_COPY_SUFFIX = " (Copy)";

/* =========================================================
   Duplication contracts
========================================================= */

export interface BuildDuplicateHabitConfigurationInput {
  habit: Habit;

  today: DateKey;

  name?: string;
}

/* =========================================================
   Generate a duplicate habit name

   Reserve enough space for the copy suffix while
   respecting the existing habit name length limit.

   Avoid splitting a Unicode surrogate pair when
   truncating a long habit name.
========================================================= */

export function getDuplicateHabitName(
  originalName: string
): string {
  const validatedName =
    habitNameSchema.parse(originalName);

  const availableLength =
    HABIT_LIMITS.NAME_LENGTH -
    HABIT_COPY_SUFFIX.length;

  let truncatedName = "";

  for (const character of validatedName) {
    if (
      truncatedName.length +
        character.length >
      availableLength
    ) {
      break;
    }

    truncatedName += character;
  }

  const duplicateName =
    truncatedName.trimEnd() +
    HABIT_COPY_SUFFIX;

  return habitNameSchema.parse(
    duplicateName
  );
}

/* =========================================================
   Build duplicate habit configuration

   Duplication uses the latest saved configuration,
   rather than resolving the currently effective
   historical revision.

   The new habit starts today and has no ending date.

   Lifecycle status, identifiers, timestamps, version
   numbers, revisions, and records are intentionally
   excluded from the resulting creation input.
========================================================= */

export function buildDuplicateHabitConfiguration(
  input: BuildDuplicateHabitConfigurationInput
): CreateHabitInput {
  const habit = habitSchema.parse(
    input.habit
  );

  const today = habitDateKeySchema.parse(
    input.today
  );

  const configuration =
    extractHabitConfiguration(habit);

  const name =
    input.name === undefined
      ? getDuplicateHabitName(
          configuration.name
        )
      : habitNameSchema.parse(
          input.name
        );

  return createHabitSchema.parse({
    ...configuration,

    name,

    startDate: today,

    endDate: null,
  });
}