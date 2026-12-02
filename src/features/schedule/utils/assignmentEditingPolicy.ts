import {
  scheduleDateKeySchema,
} from "@/lib/validation/schedule";

import {
  addCalendarDays,
} from "@/features/schedule/utils/recurrence";

import type {
  DateKey,
} from "@/types/common";

import type {
  ScheduleAssignment,
} from "@/types/schedule";

import type {
  ScheduleAssignmentEditingPolicy,
} from "@/types/scheduleAssignmentEditing";

/* =========================================================
   Determine assignment editing policy

   Upcoming assignments can be edited directly.

   Assignments that have already begun must preserve
   their original recurrence through an effective-date
   split.

   Existing daily records are never modified.
========================================================= */

export function getAssignmentEditingPolicy(
  assignment: ScheduleAssignment,
  referenceDate: DateKey
): ScheduleAssignmentEditingPolicy {
  const today =
    scheduleDateKeySchema.parse(
      referenceDate
    );

  const {
    startDate,
    endDate,
  } = assignment.recurrence;

  /* -------------------------------------------------------
     Expired assignments
  ------------------------------------------------------- */

  if (
    endDate &&
    endDate < today
  ) {
    return {
      availability: "expired",

      canEdit: false,

      mode: null,

      minimumEffectiveDate: today,

      reason:
        "This assignment has ended. " +
        "Create a new assignment instead of modifying " +
        "its historical configuration.",
    };
  }

  /* -------------------------------------------------------
     Disabled assignments

     Disabled rules are preserved until a dedicated
     future-facing reactivation workflow is available.
  ------------------------------------------------------- */

  if (!assignment.enabled) {
    return {
      availability: "disabled",

      canEdit: false,

      mode: null,

      minimumEffectiveDate: today,

      reason:
        "This assignment is disabled. " +
        "Create a new assignment to configure " +
        "a different future routine.",
    };
  }

  /* -------------------------------------------------------
     Upcoming assignments

     No historical recurrence needs to be preserved.
  ------------------------------------------------------- */

  if (startDate > today) {
    return {
      availability: "available",

      canEdit: true,

      mode: "direct",

      minimumEffectiveDate: today,
    };
  }

  /* -------------------------------------------------------
     Current assignments

     A replacement must begin after the original
     assignment's start date.

     We use tomorrow as the earliest effective date
     to avoid unexpectedly changing today's routine.
  ------------------------------------------------------- */

  const tomorrow =
    addCalendarDays(today, 1);

  const firstPossibleSplitDate =
    addCalendarDays(startDate, 1);

  const minimumEffectiveDate =
    tomorrow > firstPossibleSplitDate
      ? tomorrow
      : firstPossibleSplitDate;

  /* -------------------------------------------------------
     Ensure a future portion still exists
  ------------------------------------------------------- */

  if (
    endDate &&
    minimumEffectiveDate > endDate
  ) {
    return {
      availability: "available",

      canEdit: false,

      mode: null,

      minimumEffectiveDate,

      maximumEffectiveDate: endDate,

      reason:
        "This assignment has no remaining future dates " +
        "that can be edited. Create a new assignment " +
        "for your next routine.",
    };
  }

  return {
    availability: "available",

    canEdit: true,

    mode: "split",

    minimumEffectiveDate,

    ...(endDate
      ? {
          maximumEffectiveDate: endDate,
        }
      : {}),
  };
}

/* =========================================================
   Validate an effective editing date
========================================================= */

export function assertAssignmentEffectiveDate(
  policy: ScheduleAssignmentEditingPolicy,
  effectiveDate: DateKey
): void {
  const validatedDate =
    scheduleDateKeySchema.parse(
      effectiveDate
    );

  if (
    !policy.canEdit ||
    !policy.mode
  ) {
    throw new Error(
      policy.reason ??
        "This assignment cannot be edited."
    );
  }

  if (
    validatedDate <
    policy.minimumEffectiveDate
  ) {
    throw new Error(
      `Choose an effective date on or after ` +
        `${policy.minimumEffectiveDate}.`
    );
  }

  if (
    policy.maximumEffectiveDate &&
    validatedDate >
      policy.maximumEffectiveDate
  ) {
    throw new Error(
      `Choose an effective date on or before ` +
        `${policy.maximumEffectiveDate}.`
    );
  }
}