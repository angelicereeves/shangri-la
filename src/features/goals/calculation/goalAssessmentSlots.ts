import type { DateKey } from "@/types/common";

import {
  goalDateKeySchema,
} from "@/lib/validation/goalPrimitives";

import {
  goalAssessmentFrequencySchema,
} from "@/lib/validation/goalMeasurement";

/* =========================================================
   Assessment slot contracts
   ========================================================= */

export type GoalAssessmentFrequency =
  | "daily"
  | "weekly"
  | "monthly";

export interface GoalAssessmentPeriod {
  readonly startDateKey: DateKey;
  readonly endDateKey: DateKey;
  readonly asOfDateKey: DateKey;
}

export const MAX_GOAL_ASSESSMENT_SLOTS = 3660;

const MILLISECONDS_PER_DAY = 86_400_000;

/* =========================================================
   Calendar conversion
   ========================================================= */

function toCalendarDate(
  dateKey: DateKey,
): Date {
  const validatedDate =
    goalDateKeySchema.parse(dateKey);

  return new Date(
    `${validatedDate}T00:00:00.000Z`,
  );
}

function toDateKey(
  date: Date,
): DateKey {
  if (!Number.isFinite(date.getTime())) {
    throw new RangeError(
      "Invalid assessment calendar date.",
    );
  }

  return goalDateKeySchema.parse(
    date.toISOString().slice(0, 10),
  );
}

/* =========================================================
   Assessment slot normalization
   ========================================================= */

/**
 * Daily slots use the calendar date.
 * Weekly slots use Monday.
 * Monthly slots use the first day of the month.
 */
export function getGoalAssessmentSlotKey(
  dateKey: DateKey,
  frequency: GoalAssessmentFrequency,
): DateKey {
  const validatedFrequency =
    goalAssessmentFrequencySchema.parse(frequency);

  const date = toCalendarDate(dateKey);

  switch (validatedFrequency) {
    case "daily":
      return toDateKey(date);

    case "weekly": {
      const offset =
        (date.getUTCDay() + 6) % 7;

      date.setUTCDate(
        date.getUTCDate() - offset,
      );

      return toDateKey(date);
    }

    case "monthly":
      date.setUTCDate(1);

      return toDateKey(date);
  }
}

/* =========================================================
   Canonical slot validation
   ========================================================= */

export function isGoalAssessmentSlotKey(
  dateKey: unknown,
  frequency: unknown,
): boolean {
  const dateResult =
    goalDateKeySchema.safeParse(dateKey);

  const frequencyResult =
    goalAssessmentFrequencySchema.safeParse(
      frequency,
    );

  if (
    !dateResult.success ||
    !frequencyResult.success
  ) {
    return false;
  }

  try {
    return (
      getGoalAssessmentSlotKey(
        dateResult.data,
        frequencyResult.data,
      ) === dateResult.data
    );
  } catch {
    return false;
  }
}

/* =========================================================
   Assessment slot arithmetic
   ========================================================= */

export function shiftGoalAssessmentSlot(
  slotKey: DateKey,
  frequency: GoalAssessmentFrequency,
  amount: number,
): DateKey {
  if (!Number.isSafeInteger(amount)) {
    throw new RangeError(
      "Assessment slot offsets must be safe integers.",
    );
  }

  if (
    !isGoalAssessmentSlotKey(
      slotKey,
      frequency,
    )
  ) {
    throw new RangeError(
      "Invalid assessment slot key.",
    );
  }

  const date = toCalendarDate(slotKey);

  switch (frequency) {
    case "daily":
      date.setUTCDate(
        date.getUTCDate() + amount,
      );
      break;

    case "weekly": {
      const dayOffset = amount * 7;

      if (!Number.isSafeInteger(dayOffset)) {
        throw new RangeError(
          "Assessment slot offset exceeds safe limits.",
        );
      }

      date.setUTCDate(
        date.getUTCDate() + dayOffset,
      );
      break;
    }

    case "monthly":
      date.setUTCMonth(
        date.getUTCMonth() + amount,
      );
      break;
  }

  return toDateKey(date);
}

/* =========================================================
   Effective assessment period
   ========================================================= */

interface EffectiveAssessmentPeriod {
  readonly firstSlotKey: DateKey;
  readonly lastSlotKey: DateKey;
}

function resolveEffectiveAssessmentPeriod(
  period: Readonly<GoalAssessmentPeriod>,
  frequency: GoalAssessmentFrequency,
): EffectiveAssessmentPeriod | null {
  goalAssessmentFrequencySchema.parse(frequency);

  const startDateKey =
    goalDateKeySchema.parse(
      period.startDateKey,
    );

  const endDateKey =
    goalDateKeySchema.parse(
      period.endDateKey,
    );

  const asOfDateKey =
    goalDateKeySchema.parse(
      period.asOfDateKey,
    );

  if (endDateKey < startDateKey) {
    throw new RangeError(
      "Assessment period ends before it starts.",
    );
  }

  const effectiveEndDateKey =
    endDateKey < asOfDateKey
      ? endDateKey
      : asOfDateKey;

  if (effectiveEndDateKey < startDateKey) {
    return null;
  }

  return {
    firstSlotKey: getGoalAssessmentSlotKey(
      startDateKey,
      frequency,
    ),

    lastSlotKey: getGoalAssessmentSlotKey(
      effectiveEndDateKey,
      frequency,
    ),
  };
}

/* =========================================================
   Exact assessment slot counting
   ========================================================= */

function countEffectiveAssessmentSlots(
  period: Readonly<EffectiveAssessmentPeriod>,
  frequency: GoalAssessmentFrequency,
): number {
  const first =
    toCalendarDate(period.firstSlotKey);

  const last =
    toCalendarDate(period.lastSlotKey);

  if (frequency === "monthly") {
    return (
      (last.getUTCFullYear() -
        first.getUTCFullYear()) * 12 +
      last.getUTCMonth() -
      first.getUTCMonth() +
      1
    );
  }

  const dayDifference =
    (last.getTime() - first.getTime()) /
    MILLISECONDS_PER_DAY;

  if (frequency === "weekly") {
    return dayDifference / 7 + 1;
  }

  return dayDifference + 1;
}

/**
 * Counts assessment slots without allocating an array
 * or iterating over individual calendar dates.
 */
export function countGoalAssessmentSlots(
  period: Readonly<GoalAssessmentPeriod>,
  frequency: GoalAssessmentFrequency,
): number {
  const effectivePeriod =
    resolveEffectiveAssessmentPeriod(
      period,
      frequency,
    );

  if (effectivePeriod === null) {
    return 0;
  }

  return countEffectiveAssessmentSlots(
    effectivePeriod,
    frequency,
  );
}

/* =========================================================
   Bounded assessment slot enumeration
   ========================================================= */

export function enumerateGoalAssessmentSlots(
  period: Readonly<GoalAssessmentPeriod>,
  frequency: GoalAssessmentFrequency,
): DateKey[] {
  const effectivePeriod =
    resolveEffectiveAssessmentPeriod(
      period,
      frequency,
    );

  if (effectivePeriod === null) {
    return [];
  }

  const count = countEffectiveAssessmentSlots(
    effectivePeriod,
    frequency,
  );

  if (count > MAX_GOAL_ASSESSMENT_SLOTS) {
    throw new RangeError(
      "Assessment period exceeds the slot enumeration limit.",
    );
  }

  return Array.from(
    { length: count },
    (_, index) =>
      shiftGoalAssessmentSlot(
        effectivePeriod.firstSlotKey,
        frequency,
        index,
      ),
  );
}