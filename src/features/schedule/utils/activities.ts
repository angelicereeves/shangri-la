import type {
  ScheduleActivity,
  ScheduleActivityTiming,
  CreateScheduleActivityInput,
  UpdateScheduleActivityInput,
} from "@/types/schedule";

import {
  createScheduleActivitySchema,
  updateScheduleActivitySchema,
  scheduleActivitySchema,
} from "@/lib/validation/schedule";

import {
  prepareFirestoreData,
} from "@/lib/firebase/serialization";

import { generateId } from "@/lib/utils/id";

/* =========================================================
   Identifier generation
========================================================= */

export function createScheduleEntityId(): string {
  return generateId();
}

/* =========================================================
   Time conversion
========================================================= */

export function scheduleTimeToMinutes(
  time: string
): number {
  const [hours, minutes] = time
    .split(":")
    .map(Number);

  return hours * 60 + minutes;
}

/* =========================================================
   Activity duration
========================================================= */

export function getActivityDuration(
  timing: ScheduleActivityTiming
): number {
  if (timing.mode === "all-day") {
    return 0;
  }

  if (
    timing.mode === "fixed" &&
    timing.startTime &&
    timing.endTime
  ) {
    const start = scheduleTimeToMinutes(
      timing.startTime
    );

    const end = scheduleTimeToMinutes(
      timing.endTime
    );

    return (
      end -
      start +
      (timing.endsNextDay ? 1440 : 0)
    );
  }

  return timing.durationMinutes ?? 0;
}

/* =========================================================
   Normalize activity timing
========================================================= */

export function normalizeActivityTiming(
  timing: ScheduleActivityTiming
): ScheduleActivityTiming {
  if (timing.mode === "fixed") {
    return prepareFirestoreData({
      mode: "fixed",
      startTime: timing.startTime,
      endTime: timing.endTime,
      durationMinutes: getActivityDuration(timing),
      endsNextDay: timing.endsNextDay ?? false,
    });
  }

  if (timing.mode === "flexible") {
    return prepareFirestoreData({
      mode: "flexible",
      durationMinutes: timing.durationMinutes,
    });
  }

  return {
    mode: "all-day",
  };
}

/* =========================================================
   Create an activity
========================================================= */

export function createScheduleActivity(
  input: CreateScheduleActivityInput
): ScheduleActivity {
  const validatedInput =
    createScheduleActivitySchema.parse(input);

  const now = new Date().toISOString();

  const activity: ScheduleActivity = {
    ...validatedInput,

    id: createScheduleEntityId(),

    timing: normalizeActivityTiming(
      validatedInput.timing
    ),

    createdAt: now,
    updatedAt: now,
  };

  return prepareFirestoreData(
    scheduleActivitySchema.parse(activity)
  );
}

/* =========================================================
   Update an activity
========================================================= */

export function updateScheduleActivity(
  activity: ScheduleActivity,
  changes: UpdateScheduleActivityInput
): ScheduleActivity {
  const validatedChanges =
    updateScheduleActivitySchema.parse(changes);

  if (validatedChanges.link?.feature === "library") {
    const { feature, entityType, entityId, autoComplete } = validatedChanges.link;
    if (
      activity.link?.feature !== feature ||
      activity.link.entityType !== entityType ||
      activity.link.entityId !== entityId ||
      activity.link.autoComplete !== autoComplete
    ) {
      throw new Error("Library is no longer available for new links.");
    }
  }

  const updatedActivity: ScheduleActivity = {
    ...activity,
    ...validatedChanges,

    id: activity.id,

    createdAt: activity.createdAt,

    updatedAt: new Date().toISOString(),
  };

  updatedActivity.timing =
    normalizeActivityTiming(
      updatedActivity.timing
    );

  return prepareFirestoreData(
    scheduleActivitySchema.parse(updatedActivity)
  );
}

/* =========================================================
   Duplicate an activity
========================================================= */

export function duplicateScheduleActivity(
  activity: ScheduleActivity,
  sortOrder = activity.sortOrder + 1
): ScheduleActivity {
  const now = new Date().toISOString();

  const duplicate: ScheduleActivity = {
    ...structuredClone(activity),

    id: createScheduleEntityId(),

    sortOrder,

    createdAt: now,
    updatedAt: now,
  };

  if (duplicate.link?.feature === "library") {
    delete duplicate.link;
  }

  return prepareFirestoreData(
    scheduleActivitySchema.parse(duplicate)
  );
}

/* =========================================================
   Sort activities
========================================================= */

export function sortScheduleActivities<
  T extends ScheduleActivity
>(
  activities: readonly T[]
): T[] {
  return [...activities].sort((first, second) => {
    const firstFixed =
      first.timing.mode === "fixed";

    const secondFixed =
      second.timing.mode === "fixed";

    if (firstFixed && secondFixed) {
      const firstTime = scheduleTimeToMinutes(
        first.timing.startTime ?? "00:00"
      );

      const secondTime = scheduleTimeToMinutes(
        second.timing.startTime ?? "00:00"
      );

      if (firstTime !== secondTime) {
        return firstTime - secondTime;
      }
    }

    if (firstFixed !== secondFixed) {
      return firstFixed ? -1 : 1;
    }

    if (first.sortOrder !== second.sortOrder) {
      return first.sortOrder - second.sortOrder;
    }

    return first.id.localeCompare(second.id);
  });
}

/* =========================================================
   Normalize activity ordering
========================================================= */

export function normalizeActivityOrder<
  T extends ScheduleActivity
>(
  activities: readonly T[]
): T[] {
  return activities.map((activity, index) => ({
    ...activity,
    sortOrder: index,
  }));
}

/* =========================================================
   Calculate total planned duration
========================================================= */

export function getTotalPlannedMinutes(
  activities: readonly ScheduleActivity[]
): number {
  return activities.reduce(
    (total, activity) =>
      total + getActivityDuration(activity.timing),
    0
  );
}