import {
  habitDateKeySchema,
  habitRevisionSchema,
  createHabitSchema,
  habitStatusSchema,
} from "@/lib/validation/habits";

import type {
  DateKey,
  EntityId,
} from "@/types/common";

import type {
  Habit,
  HabitConfiguration,
  HabitRevision,
  HabitStatus,
} from "@/types/habits";

import {
  enumerateHabitDates,
  getHabitWeekEnd,
  shiftHabitDate,
} from "./calendar";

import {
  getHabitRevisionEligibility,
  isWeeklyHabitRecurrence,
  getHabitRecurrenceWeekStart,
  type HabitEligibility,
} from "./recurrence";

/* =========================================================
   Revision ordering
========================================================= */

export function compareHabitRevisions(
  first: HabitRevision,
  second: HabitRevision
): number {
  if (
    first.effectiveFrom !==
    second.effectiveFrom
  ) {
    return first.effectiveFrom.localeCompare(
      second.effectiveFrom
    );
  }

  return (
    first.revisionNumber -
    second.revisionNumber
  );
}

export function sortHabitRevisions(
  revisions: readonly HabitRevision[]
): HabitRevision[] {
  return [...revisions].sort(
    compareHabitRevisions
  );
}

/* =========================================================
   Validate revision history
========================================================= */

export function validateHabitRevisionHistory(
  habit: Habit,
  revisions: readonly HabitRevision[]
): HabitRevision[] {
  const validatedRevisions = revisions.map(
    (revision) =>
      habitRevisionSchema.parse(revision)
  );

  const revisionIds = new Set<EntityId>();

  const revisionNumbers = new Set<number>();

  for (const revision of validatedRevisions) {
    if (
      revision.habitId !== habit.id ||
      revision.userId !== habit.userId
    ) {
      throw new Error(
        "Habit revision ownership or identity is invalid."
      );
    }

    if (revisionIds.has(revision.id)) {
      throw new Error(
        "Duplicate habit revision identifier."
      );
    }

    if (
      revisionNumbers.has(
        revision.revisionNumber
      )
    ) {
      throw new Error(
        "Duplicate habit revision number."
      );
    }

    if (
      revision.startDate !== habit.startDate
    ) {
      throw new Error(
        "Habit revision start date is inconsistent."
      );
    }

    revisionIds.add(revision.id);

    revisionNumbers.add(
      revision.revisionNumber
    );
  }

  return sortHabitRevisions(
    validatedRevisions
  );
}

/* =========================================================
   Resolve revision by identifier
========================================================= */

export function getHabitRevisionById(
  revisions: readonly HabitRevision[],
  revisionId: EntityId
): HabitRevision | null {
  return (
    revisions.find(
      (revision) =>
        revision.id === revisionId
    ) ?? null
  );
}

/* =========================================================
   Resolve revision for a calendar date

   If multiple revisions share an effective date,
   the highest revision number takes precedence.
========================================================= */

export function getHabitRevisionForDate(
  revisions: readonly HabitRevision[],
  dateKey: DateKey
): HabitRevision | null {
  habitDateKeySchema.parse(dateKey);

  let resolved: HabitRevision | null = null;

  for (const revision of revisions) {
    if (
      revision.effectiveFrom > dateKey
    ) {
      continue;
    }

    if (
      resolved === null ||
      compareHabitRevisions(
        revision,
        resolved
      ) > 0
    ) {
      resolved = revision;
    }
  }

  return resolved;
}

/* =========================================================
   Latest revision by revision number

   This may be a revision scheduled for a future date.
========================================================= */

export function getLatestHabitRevision(
  revisions: readonly HabitRevision[]
): HabitRevision | null {
  let latest: HabitRevision | null = null;

  for (const revision of revisions) {
    if (
      latest === null ||
      revision.revisionNumber >
        latest.revisionNumber
    ) {
      latest = revision;
    }
  }

  return latest;
}

/* =========================================================
   Resolve current configuration
========================================================= */

export function getCurrentHabitRevision(
  revisions: readonly HabitRevision[],
  today: DateKey
): HabitRevision | null {
  return getHabitRevisionForDate(
    revisions,
    today
  );
}

/* =========================================================
   Resolve historical eligibility
========================================================= */

export interface HistoricalHabitEligibility
  extends HabitEligibility {
  revision: HabitRevision | null;
}

export function getHistoricalHabitEligibility(
  revisions: readonly HabitRevision[],
  dateKey: DateKey,
  today?: DateKey
): HistoricalHabitEligibility {
  const revision =
    getHabitRevisionForDate(
      revisions,
      dateKey
    );

  if (!revision) {
    return {
      eligible: false,

      reason: "before-revision",

      revision: null,
    };
  }

  return {
    ...getHabitRevisionEligibility(
      revision,
      dateKey,
      today
    ),

    revision,
  };
}

/* =========================================================
   Historical date resolution
========================================================= */

export interface HistoricalHabitDate
  extends HistoricalHabitEligibility {
  dateKey: DateKey;
}

export function resolveHistoricalHabitDates(
  revisions: readonly HabitRevision[],
  startDate: DateKey,
  endDate: DateKey,
  today?: DateKey
): HistoricalHabitDate[] {
  const dates = enumerateHabitDates(
    startDate,
    endDate
  );

  if (dates.length === 0) {
    return [];
  }

  const sortedRevisions =
    sortHabitRevisions(revisions);

  let revisionIndex = 0;

  let resolvedRevision: HabitRevision | null =
    null;

  return dates.map((dateKey) => {
    habitDateKeySchema.parse(dateKey);

    while (
      revisionIndex < sortedRevisions.length
    ) {
      const candidate =
        sortedRevisions[revisionIndex];

      if (
        candidate.effectiveFrom > dateKey
      ) {
        break;
      }

      if (
        resolvedRevision === null ||
        compareHabitRevisions(
          candidate,
          resolvedRevision
        ) > 0
      ) {
        resolvedRevision = candidate;
      }

      revisionIndex += 1;
    }

    if (resolvedRevision === null) {
      return {
        dateKey,
        eligible: false,
        reason: "before-revision",
        revision: null,
      };
    }

    return {
      dateKey,

      ...getHabitRevisionEligibility(
        resolvedRevision,
        dateKey,
        today
      ),

      revision: resolvedRevision,
    };
  });
}

/* =========================================================
   Resolve eligible historical dates
========================================================= */

export function getHistoricalEligibleHabitDates(
  revisions: readonly HabitRevision[],
  startDate: DateKey,
  endDate: DateKey,
  today?: DateKey
): HistoricalHabitDate[] {
  return resolveHistoricalHabitDates(
    revisions,
    startDate,
    endDate,
    today
  ).filter(
    (date) => date.eligible
  );
}

/* =========================================================
   Extract configuration

   Explicitly select configuration fields to prevent
   document metadata from leaking into revision inputs.
========================================================= */

export function extractHabitConfiguration(
  habit: HabitConfiguration
): HabitConfiguration {
  return createHabitSchema.parse({
    name: habit.name,

    description: habit.description,

    category: habit.category,

    customCategory: habit.customCategory,

    color: habit.color,

    icon: habit.icon,

    tracking: habit.tracking,

    recurrence: habit.recurrence,

    startDate: habit.startDate,

    endDate: habit.endDate,

    timezone: habit.timezone,
  });
}

/* =========================================================
   Compare tracking configurations
========================================================= */

export function hasHabitTrackingChanged(
  previous: HabitConfiguration,
  next: HabitConfiguration
): boolean {
  const first = previous.tracking;

  const second = next.tracking;

  if (first.type !== second.type) {
    return true;
  }

  switch (first.type) {
    case "boolean":
      return false;

    case "quantity":
      return (
        second.type !== "quantity" ||
        first.target !== second.target ||
        first.unit !== second.unit
      );

    case "duration":
      return (
        second.type !== "duration" ||
        first.target !== second.target
      );

    case "limit":
      return (
        second.type !== "limit" ||
        first.target !== second.target ||
        first.unit !== second.unit
      );
  }
}

/* =========================================================
   Compare recurrence configurations
========================================================= */

export function hasHabitRecurrenceChanged(
  previous: HabitConfiguration,
  next: HabitConfiguration
): boolean {
  const first = previous.recurrence;

  const second = next.recurrence;

  if (first.type !== second.type) {
    return true;
  }

  switch (first.type) {
    case "daily":
      return false;

    case "selected-days": {
      if (
        second.type !== "selected-days"
      ) {
        return true;
      }

      if (
        first.days.length !==
        second.days.length
      ) {
        return true;
      }

      return first.days.some(
        (day) =>
          !second.days.includes(day)
      );
    }

    case "weekly-frequency":
      return (
        second.type !== "weekly-frequency" ||
        first.targetDays !==
          second.targetDays ||
        first.weekStartsOn !==
          second.weekStartsOn
      );

    case "weekly-total":
      return (
        second.type !== "weekly-total" ||
        first.weekStartsOn !==
          second.weekStartsOn
      );
  }
}

/* =========================================================
   Classify configuration changes
========================================================= */

export interface HabitConfigurationChanges {
  presentation: boolean;

  tracking: boolean;

  recurrence: boolean;

  lifespan: boolean;

  timezone: boolean;

  status: boolean;

  structural: boolean;

  any: boolean;
}

export function getHabitConfigurationChanges(
  previous: HabitConfiguration,
  next: HabitConfiguration,
  previousStatus: HabitStatus,
  nextStatus: HabitStatus
): HabitConfigurationChanges {
  const presentation =
    previous.name !== next.name ||
    previous.description !== next.description ||
    previous.category !== next.category ||
    previous.customCategory !==
      next.customCategory ||
    previous.color !== next.color ||
    previous.icon !== next.icon;

  const tracking =
    hasHabitTrackingChanged(
      previous,
      next
    );

  const recurrence =
    hasHabitRecurrenceChanged(
      previous,
      next
    );

  const lifespan =
    previous.startDate !== next.startDate ||
    previous.endDate !== next.endDate;

  const timezone =
    previous.timezone !== next.timezone;

  const status =
    previousStatus !== nextStatus;

  const structural =
    tracking ||
    recurrence ||
    lifespan ||
    timezone;

  return {
    presentation,

    tracking,

    recurrence,

    lifespan,

    timezone,

    status,

    structural,

    any:
      presentation ||
      structural ||
      status,
  };
}

/* =========================================================
   Resolve initial revision effective date
========================================================= */

export function getInitialHabitRevisionDate(
  configuration: HabitConfiguration
): DateKey {
  return habitDateKeySchema.parse(
    configuration.startDate
  );
}

/* =========================================================
   Resolve structural revision effective date

   Daily habits:
   Structural changes begin tomorrow.

   Existing weekly habits:
   Structural changes begin after the current weekly
   tracking period ends.

   This prevents an existing tracking period from
   containing incompatible target definitions.
========================================================= */

export function getHabitStructuralRevisionDate(
  previous: HabitConfiguration,
  today: DateKey
): DateKey {
  habitDateKeySchema.parse(today);

  if (today < previous.startDate) {
    return previous.startDate;
  }

  if (
    isWeeklyHabitRecurrence(
      previous.recurrence
    )
  ) {
    const weekStartsOn =
      getHabitRecurrenceWeekStart(
        previous.recurrence
      );

    const weekEnd = getHabitWeekEnd(
      today,
      weekStartsOn
    );

    return shiftHabitDate(
      weekEnd,
      1
    );
  }

  return shiftHabitDate(
    today,
    1
  );
}

/* =========================================================
   Resolve next revision number
========================================================= */

export function getNextHabitRevisionNumber(
  revisions: readonly HabitRevision[]
): number {
  const latest =
    getLatestHabitRevision(revisions);

  const nextNumber =
    latest === null
      ? 1
      : latest.revisionNumber + 1;

  if (!Number.isSafeInteger(nextNumber)) {
    throw new Error(
      "Habit revision number exceeds the supported range."
    );
  }

  return nextNumber;
}

/* =========================================================
   Construct immutable revision
========================================================= */

export interface CreateHabitRevisionParameters {
  id: EntityId;

  habit: Habit;

  configuration: HabitConfiguration;

  status: HabitStatus;

  effectiveFrom: DateKey;

  revisionNumber: number;

  createdAt: string;
}

export function createHabitRevisionSnapshot(
  parameters: CreateHabitRevisionParameters
): HabitRevision {
  const configuration =
    extractHabitConfiguration(
      parameters.configuration
    );

  if (
    configuration.startDate !==
    parameters.habit.startDate
  ) {
    throw new Error(
      "The original habit start date cannot be changed."
    );
  }

  const status = habitStatusSchema.parse(
    parameters.status
  );

  return habitRevisionSchema.parse({
    ...configuration,

    id: parameters.id,

    userId: parameters.habit.userId,

    habitId: parameters.habit.id,

    status,

    effectiveFrom:
      parameters.effectiveFrom,

    revisionNumber:
      parameters.revisionNumber,

    createdAt:
      parameters.createdAt,
  });
}