import {
  DEFAULT_SCHEDULE_VIEW,
} from "@/config/scheduleState";

import type {
  UserId,
  DateKey,
} from "@/types/common";

import type {
  ScheduleError,
  ScheduleResourceState,
  ScheduleCache,
  ScheduleDateCache,
  ScheduleSelection,
  ScheduleState,
  ScheduleMutation,
  ScheduleMutationMap,
  ScheduleMutationType,
} from "@/types/scheduleState";



/* =========================================================
   Create an initial resource
========================================================= */

export function createScheduleResource<T>(
  data: T
): ScheduleResourceState<T> {
  return {
    data,

    status: "idle",

    error: null,

    fetchedAt: null,

    invalidated: false,
  };
}

/* =========================================================
   Create loading resource
========================================================= */

export function setScheduleResourceLoading<T>(
  resource: ScheduleResourceState<T>
): ScheduleResourceState<T> {
  return {
    ...resource,

    status: "loading",

    error: null,
  };
}

/* =========================================================
   Create successful resource
========================================================= */

export function setScheduleResourceSuccess<T>(
  data: T,
  fetchedAt = Date.now()
): ScheduleResourceState<T> {
  return {
    data,

    status: "success",

    error: null,

    fetchedAt,

    invalidated: false,
  };
}

/* =========================================================
   Create failed resource
========================================================= */

export function setScheduleResourceError<T>(
  resource: ScheduleResourceState<T>,
  error: ScheduleError
): ScheduleResourceState<T> {
  return {
    ...resource,

    status: "error",

    error,
  };
}

/* =========================================================
   Invalidate cached resource
========================================================= */

export function invalidateScheduleResource<T>(
  resource: ScheduleResourceState<T>
): ScheduleResourceState<T> {
  return {
    ...resource,

    invalidated: true,
  };
}

/* =========================================================
   Check cache freshness
========================================================= */

export function isScheduleResourceFresh<T>(
  resource: ScheduleResourceState<T> | undefined,
  ttl: number,
  now = Date.now()
): boolean {
  if (
    !resource ||
    resource.invalidated ||
    resource.status !== "success" ||
    resource.fetchedAt === null
  ) {
    return false;
  }

  const age = now - resource.fetchedAt;

  return age >= 0 && age < ttl;
}

/* =========================================================
   Check whether a resource has loaded previously
========================================================= */

export function hasLoadedScheduleResource<T>(
  resource: ScheduleResourceState<T> | undefined
): boolean {
  return (
    resource !== undefined &&
    resource.fetchedAt !== null
  );
}

/* =========================================================
   Check initial loading
========================================================= */

export function isScheduleResourceLoading<T>(
  resource: ScheduleResourceState<T> | undefined
): boolean {
  return (
    resource?.status === "loading" &&
    resource.fetchedAt === null
  );
}

/* =========================================================
   Check background refreshing
========================================================= */

export function isScheduleResourceRefreshing<T>(
  resource: ScheduleResourceState<T> | undefined
): boolean {
  return (
    resource?.status === "loading" &&
    resource.fetchedAt !== null
  );
}

/* =========================================================
   Create initial schedule cache
========================================================= */

export function createInitialScheduleCache():
  ScheduleCache {
  return {
    templates: createScheduleResource([]),

    assignments: createScheduleResource([]),

    overrides: {},

    dailyRecords: {},
  };
}

/* =========================================================
   Create initial calendar selection
========================================================= */

export function createInitialScheduleSelection(
  dateKey: DateKey | null = null
): ScheduleSelection {
  return {
    activeView: DEFAULT_SCHEDULE_VIEW,

    selectedDate: dateKey,

    selectedTemplateId: null,
  };
}

/* =========================================================
   Create initial schedule state
========================================================= */

export function createInitialScheduleState(
  userId: UserId | null = null,
  dateKey: DateKey | null = null
): ScheduleState {
  return {
    userId,

    cache: createInitialScheduleCache(),

    selection:
      createInitialScheduleSelection(dateKey),

    mutations: {},

    initialized: false,

    initializing: false,

    error: null,
  };
}

/* =========================================================
   Normalize application errors
========================================================= */

export function normalizeScheduleError(
  error: unknown
): ScheduleError {
  const occurredAt = new Date().toISOString();

  let code = "unknown";

  let message =
    "Something went wrong while loading your schedule.";

  if (error instanceof Error) {
    message = error.message;
  } else if (typeof error === "string") {
    message = error;
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    code = error.code.replace(/^firestore\//, "");
  }

  switch (code) {
    case "permission-denied":
      return {
        code,

        message:
          "You do not have permission to access this schedule data.",

        recoverable: false,

        occurredAt,
      };

    case "unauthenticated":
      return {
        code,

        message:
          "Please sign in again to access your schedule.",

        recoverable: false,

        occurredAt,
      };

    case "unavailable":
      return {
        code,

        message:
          "Your schedule is temporarily unavailable. Please try again.",

        recoverable: true,

        occurredAt,
      };

    case "deadline-exceeded":
      return {
        code,

        message:
          "The schedule request took too long. Please try again.",

        recoverable: true,

        occurredAt,
      };

    case "resource-exhausted":
      return {
        code,

        message:
          "The database usage limit may have been reached. Please try again later.",

        recoverable: true,

        occurredAt,
      };

    case "failed-precondition":
      return {
        code,

        message:
          "The schedule operation could not be completed because a required condition was not met.",

        recoverable: false,

        occurredAt,
      };

    case "aborted":
      return {
        code,

        message:
          "The schedule changed during this operation. Please refresh and try again.",

        recoverable: true,

        occurredAt,
      };

    case "not-found":
      return {
        code,

        message:
          "The requested schedule item could not be found.",

        recoverable: false,

        occurredAt,
      };

    default:
      return {
        code,

        message,

        recoverable: false,

        occurredAt,
      };
  }
}

/* =========================================================
   Determine whether a read can be retried automatically
========================================================= */

export function isRetryableScheduleError(
  error: ScheduleError
): boolean {
  return [
    "unavailable",
    "deadline-exceeded",
    "aborted",
  ].includes(error.code);
}

/* =========================================================
   Find pending mutations
========================================================= */

export function getPendingScheduleMutations(
  mutations: ScheduleMutationMap
): ScheduleMutation[] {
  return Object.values(mutations).filter(
    (mutation) => mutation.status === "pending"
  );
}

/* =========================================================
   Check whether anything is saving
========================================================= */

export function hasPendingScheduleMutations(
  mutations: ScheduleMutationMap
): boolean {
  return Object.values(mutations).some(
    (mutation) => mutation.status === "pending"
  );
}

/* =========================================================
   Check whether a specific date is saving
========================================================= */

export function isScheduleDateSaving(
  mutations: ScheduleMutationMap,
  dateKey: DateKey
): boolean {
  return Object.values(mutations).some(
    (mutation) =>
      mutation.status === "pending" &&
      mutation.dateKey === dateKey
  );
}

/* =========================================================
   Check whether an activity is saving
========================================================= */

export function isScheduleActivitySaving(
  mutations: ScheduleMutationMap,
  occurrenceId: string
): boolean {
  return Object.values(mutations).some(
    (mutation) =>
      mutation.status === "pending" &&
      mutation.occurrenceId === occurrenceId
  );
}

/* =========================================================
   Check whether an entity is saving
========================================================= */

export function isScheduleEntitySaving(
  mutations: ScheduleMutationMap,
  entityId: string
): boolean {
  return Object.values(mutations).some(
    (mutation) =>
      mutation.status === "pending" &&
      mutation.entityId === entityId
  );
}

/* =========================================================
   Check whether a mutation type is pending
========================================================= */

export function isScheduleMutationPending(
  mutations: ScheduleMutationMap,
  type: ScheduleMutationType
): boolean {
  return Object.values(mutations).some(
    (mutation) =>
      mutation.status === "pending" &&
      mutation.type === type
  );
}

/* =========================================================
   Invalidate date cache
========================================================= */

export function invalidateScheduleDateCache<T>(
  cache: ScheduleDateCache<T>,
  dateKey?: DateKey
): ScheduleDateCache<T> {
  if (dateKey !== undefined) {
    const resource = cache[dateKey];

    if (!resource) {
      return cache;
    }

    return {
      ...cache,

      [dateKey]:
        invalidateScheduleResource(resource),
    };
  }

  const updatedCache: ScheduleDateCache<T> = {};

  for (const key of Object.keys(cache)) {
    const resource = cache[key];

    if (resource) {
      updatedCache[key] =
        invalidateScheduleResource(resource);
    }
  }

  return updatedCache;
}

/* =========================================================
   Trim date cache
========================================================= */

export function trimScheduleDateCache<T>(
  cache: ScheduleDateCache<T>,
  maximumEntries: number,
  protectedDates: readonly DateKey[] = []
): ScheduleDateCache<T> {
  if (
    !Number.isInteger(maximumEntries) ||
    maximumEntries < 0
  ) {
    throw new Error(
      "The cache limit must be a non-negative integer."
    );
  }

  const protectedDateSet = new Set(
    protectedDates
  );

  const entries = Object.entries(cache).filter(
    (
      entry
    ): entry is [
      string,
      ScheduleResourceState<T>
    ] => entry[1] !== undefined
  );

  if (entries.length <= maximumEntries) {
    return cache;
  }

  const removableEntries = entries
    .filter(
      ([dateKey, resource]) =>
        !protectedDateSet.has(dateKey) &&
        resource.status !== "loading"
    )
    .sort(
      ([firstKey, first], [secondKey, second]) =>
        (first.fetchedAt ?? 0) -
          (second.fetchedAt ?? 0) ||
        firstKey.localeCompare(secondKey)
    );

  const updatedCache = {
    ...cache,
  };

  let remainingEntries = entries.length;

  for (const [dateKey] of removableEntries) {
    if (remainingEntries <= maximumEntries) {
      break;
    }

    delete updatedCache[dateKey];

    remainingEntries -= 1;
  }

  return updatedCache;
}

/* =========================================================
   Trim completed mutation history
========================================================= */

export function trimScheduleMutations(
  mutations: ScheduleMutationMap,
  maximumCompletedEntries: number
): ScheduleMutationMap {
  if (
    !Number.isInteger(maximumCompletedEntries) ||
    maximumCompletedEntries < 0
  ) {
    throw new Error(
      "The mutation limit must be a non-negative integer."
    );
  }

  const entries = Object.values(mutations);

  const pending = entries.filter(
    (mutation) => mutation.status === "pending"
  );

  const completed = entries
    .filter(
      (mutation) => mutation.status !== "pending"
    )
    .sort((first, second) =>
      (
        second.finishedAt ?? second.startedAt
      ).localeCompare(
        first.finishedAt ?? first.startedAt
      )
    )
    .slice(0, maximumCompletedEntries);

  return Object.fromEntries(
    [...pending, ...completed].map(
      (mutation) => [
        mutation.id,
        mutation,
      ]
    )
  );
}