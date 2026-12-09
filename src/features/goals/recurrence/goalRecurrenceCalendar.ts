import {
  goalRecurrenceConfigurationSchema,
  goalOccurrencePeriodSchema,
  type GoalRecurrenceConfiguration,
  type GoalOccurrencePeriod,
  type GoalRecurrenceFrequency,
} from "@/lib/validation/goalRecurrence";

import {
  goalDateKeySchema,
} from "@/lib/validation/goalPrimitives";

/* =========================================================
   Calendar date utilities
   ========================================================= */

function parseDateKey(value: string): Date {
  const dateKey = goalDateKeySchema.parse(value);

  const [year, month, day] = dateKey
    .split("-")
    .map(Number);

  const date = new Date(0);

  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);

  return date;
}

function formatDateKey(date: Date): string {
  const year = String(
    date.getUTCFullYear(),
  ).padStart(4, "0");

  const month = String(
    date.getUTCMonth() + 1,
  ).padStart(2, "0");

  const day = String(
    date.getUTCDate(),
  ).padStart(2, "0");

  return goalDateKeySchema.parse(
    `${year}-${month}-${day}`,
  );
}

function addDays(
  date: Date,
  amount: number,
): Date {
  const result = new Date(date.getTime());

  result.setUTCDate(
    result.getUTCDate() + amount,
  );

  return result;
}

function calendarDate(
  year: number,
  month: number,
  day: number,
): Date {
  const result = new Date(0);

  result.setUTCFullYear(year, month, day);
  result.setUTCHours(0, 0, 0, 0);

  return result;
}

/* =========================================================
   Calendar period boundaries
   ========================================================= */

function getCalendarBoundaries(
  date: Date,
  frequency: GoalRecurrenceFrequency,
): {
  start: Date;
  end: Date;
} {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();

  switch (frequency) {
    case "daily":
      return {
        start: new Date(date.getTime()),
        end: new Date(date.getTime()),
      };

    case "weekly": {
      const weekday = date.getUTCDay();

      const daysSinceMonday =
        (weekday + 6) % 7;

      const start = addDays(
        date,
        -daysSinceMonday,
      );

      return {
        start,
        end: addDays(start, 6),
      };
    }

    case "monthly":
      return {
        start: calendarDate(year, month, 1),
        end: calendarDate(year, month + 1, 0),
      };

    case "quarterly": {
      const firstMonth =
        Math.floor(month / 3) * 3;

      return {
        start: calendarDate(
          year,
          firstMonth,
          1,
        ),
        end: calendarDate(
          year,
          firstMonth + 3,
          0,
        ),
      };
    }

    case "yearly":
      return {
        start: calendarDate(year, 0, 1),
        end: calendarDate(year, 11, 31),
      };
  }
}

/* =========================================================
   Resolve a single occurrence period
   ========================================================= */

export function resolveGoalOccurrencePeriod(
  input: GoalRecurrenceConfiguration,
  dateKey: string,
): GoalOccurrencePeriod | null {
  const configuration =
    goalRecurrenceConfigurationSchema.parse(input);

  const date = parseDateKey(dateKey);

  if (!configuration.enabled) {
    return null;
  }

  if (dateKey < configuration.startDateKey) {
    return null;
  }

  if (
    configuration.endDateKey !== undefined &&
    dateKey > configuration.endDateKey
  ) {
    return null;
  }

  const boundaries = getCalendarBoundaries(
    date,
    configuration.frequency,
  );

  const recurrenceStart = parseDateKey(
    configuration.startDateKey,
  );

  const start =
    boundaries.start < recurrenceStart
      ? recurrenceStart
      : boundaries.start;

  let end = boundaries.end;

  if (configuration.endDateKey !== undefined) {
    const recurrenceEnd = parseDateKey(
      configuration.endDateKey,
    );

    if (end > recurrenceEnd) {
      end = recurrenceEnd;
    }
  }

  return goalOccurrencePeriodSchema.parse({
    periodStartDateKey: formatDateKey(start),
    periodEndDateKey: formatDateKey(end),
  });
}

/* =========================================================
   Resolve the next occurrence period
   ========================================================= */

export function resolveNextGoalOccurrencePeriod(
  input: GoalRecurrenceConfiguration,
  previousPeriod: GoalOccurrencePeriod,
): GoalOccurrencePeriod | null {
  const configuration =
    goalRecurrenceConfigurationSchema.parse(input);

  const previous =
    goalOccurrencePeriodSchema.parse(previousPeriod);

  if (!configuration.enabled) {
    return null;
  }

  if (
    configuration.endDateKey !== undefined &&
    previous.periodEndDateKey >=
      configuration.endDateKey
  ) {
    return null;
  }

  if (previous.periodEndDateKey === "9999-12-31") {
    return null;
  }

  const nextDate = formatDateKey(
    addDays(
      parseDateKey(previous.periodEndDateKey),
      1,
    ),
  );

  return resolveGoalOccurrencePeriod(
    configuration,
    nextDate < configuration.startDateKey
      ? configuration.startDateKey
      : nextDate,
  );
}

/* =========================================================
   Bounded occurrence enumeration
   ========================================================= */

export const MAX_GOAL_OCCURRENCE_PERIODS = 366;

export function enumerateGoalOccurrencePeriods(
  input: GoalRecurrenceConfiguration,
  fromDateKey: string,
  throughDateKey: string,
  limit = MAX_GOAL_OCCURRENCE_PERIODS,
): GoalOccurrencePeriod[] {
  const configuration =
    goalRecurrenceConfigurationSchema.parse(input);

  const from = goalDateKeySchema.parse(fromDateKey);
  const through = goalDateKeySchema.parse(
    throughDateKey,
  );

  if (through < from) {
    throw new Error(
      "Occurrence range ends before it begins.",
    );
  }

  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > MAX_GOAL_OCCURRENCE_PERIODS
  ) {
    throw new Error("Invalid occurrence limit.");
  }

  if (!configuration.enabled) {
    return [];
  }

  const effectiveStart =
    from < configuration.startDateKey
      ? configuration.startDateKey
      : from;

  if (effectiveStart > through) {
    return [];
  }

  const periods: GoalOccurrencePeriod[] = [];

  let current = resolveGoalOccurrencePeriod(
    configuration,
    effectiveStart,
  );

  while (
    current !== null &&
    current.periodStartDateKey <= through
  ) {
    if (periods.length >= limit) {
      throw new Error(
        "Occurrence range exceeds the generation limit.",
      );
    }

    periods.push(current);

    if (current.periodEndDateKey >= through) {
      break;
    }

    current = resolveNextGoalOccurrencePeriod(
      configuration,
      current,
    );
  }

  return periods;
}
