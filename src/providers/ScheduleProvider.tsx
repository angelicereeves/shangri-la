"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  createPendingScheduleMutation,
  completeScheduleMutation,
  failScheduleMutation,
  registerActiveMutation,
  releaseActiveMutation,
  removeExpiredMutations,
  ScheduleMutationSessionError,
} from "@/features/schedule/utils/mutations";

import { applyScheduleCacheUpdates } from "@/features/schedule/utils/cacheUpdates";
import { retryScheduleRead } from "@/features/schedule/utils/retry";
import { getScheduleMutationRecovery } from "@/features/schedule/utils/mutationRecovery";
import { getMutationRecoveryTargets } from "@/features/schedule/utils/recoveryTargets";

import type {
  ActiveScheduleMutationRegistry,
  ExecuteScheduleMutationOptions,
  ScheduleCacheUpdate,
} from "@/types/scheduleMutation";

import { useAuth } from "@/hooks/useAuth";

import { addCalendarDays } from "@/features/schedule/utils/recurrence";

import { getDateKey } from "@/lib/utils/datetime";

import {
  SCHEDULE_CACHE_TTL,
  SCHEDULE_CACHE_LIMITS,
  SCHEDULE_MUTATION_CONFIG,
  SCHEDULE_CACHE_MAINTENANCE,
} from "@/config/scheduleState";

import {
  createInitialScheduleState,
  createScheduleResource,
  setScheduleResourceLoading,
  setScheduleResourceSuccess,
  setScheduleResourceError,
  isScheduleResourceFresh,

  normalizeScheduleError,
  trimScheduleDateCache,
  hasPendingScheduleMutations,
  trimScheduleMutations,
} from "@/features/schedule/utils/scheduleState";

import { getDailyRecordCacheTTL } from "@/features/schedule/utils/cachePolicy";
import { getScheduleRangeDates, groupConsecutiveScheduleDates, getScheduleWeekRange } from "@/features/schedule/utils/cacheRanges";
import { getProtectedScheduleDates } from "@/features/schedule/utils/cacheProtection";

import {
  scheduleDateKeySchema,
} from "@/lib/validation/schedule";

import {
  getScheduleTemplates,
} from "@/services/scheduleTemplateService";

import {
  getScheduleAssignments,
} from "@/services/scheduleAssignmentService";

import {
  getScheduleOverride,
  getScheduleOverrides,
} from "@/services/scheduleOverrideService";

import {
  getDailyRecord,
  getDailyRecords,
} from "@/services/dailyRecordService";

import type {
  DateKey,
  DayOfWeek,
  EntityId,
  UserId,
} from "@/types/common";

import type {
  ScheduleTemplate,
  ScheduleAssignment,
  ScheduleOverride,
  DailyScheduleRecord,
  ScheduleViewId,
} from "@/types/schedule";

import type {
  ScheduleState,
  ScheduleAvailability,
  ScheduleContextValue,
  ScheduleLoadOptions,
  ScheduleDateRange,
  ScheduleCacheTarget,
  ScheduleResourceState,
} from "@/types/scheduleState";

import {
  useScheduleSynchronization,
  type SynchronizationReason,
} from "@/features/schedule/hooks/useScheduleSynchronization";


/* =========================================================
   Context
========================================================= */

export const ScheduleContext =
  createContext<ScheduleContextValue | null>(null);

/* =========================================================
   Provider properties
========================================================= */

interface ScheduleProviderProps {
  children: ReactNode;
}

interface ScheduleSessionProviderProps {
  children: ReactNode;

  userId: UserId | null;

  availability: ScheduleAvailability;

  timezone: string;
  weekStartsOn: DayOfWeek;
}

/* =========================================================
   Request registry
========================================================= */

type RequestRegistry = Map<string, Promise<unknown>>;

// An invalidated request no longer owns the loading indicator.
function invalidateScheduleResource<T>(
  resource: ScheduleResourceState<T>
): ScheduleResourceState<T> {
  return {
    ...resource,
    invalidated: true,
    status: resource.status === "loading"
      ? (resource.fetchedAt === null ? "idle" : "success")
      : resource.status,
  };
}

function invalidateScheduleDateCache<T>(
  cache: Partial<Record<DateKey, ScheduleResourceState<T>>>,
  dateKey?: DateKey
): Partial<Record<DateKey, ScheduleResourceState<T>>> {
  const next = { ...cache };
  for (const key of dateKey ? [dateKey] : Object.keys(cache)) {
    const resource = next[key];
    if (resource) next[key] = invalidateScheduleResource(resource);
  }
  return next;
}


/* =========================================================
   Date range helpers
========================================================= */

/* =========================================================
   Session-specific provider
========================================================= */

function ScheduleSessionProvider({
  children,
  userId,
  availability,
  timezone,
  weekStartsOn,
}: ScheduleSessionProviderProps) {
  const enabled = availability === "enabled" && Boolean(userId);

  const [state, setState] =
    useState<ScheduleState>(() =>
      createInitialScheduleState(
        userId,
        getDateKey(new Date(), timezone)
      )
    );

  const stateRef = useRef(state);

  const mountedRef = useRef(false);

  const requestsRef =
    useRef<RequestRegistry>(new Map());

  const sessionVersionRef = useRef(0);

  const resourceVersionsRef =
    useRef<Map<string, number>>(new Map());

  /* =======================================================
     Lifecycle
  ======================================================= */

  const activeMutationsRef =
    useRef<ActiveScheduleMutationRegistry>(new Map());

  useLayoutEffect(() => {
    mountedRef.current = true;

    const requests = requestsRef.current;
    const resourceVersions = resourceVersionsRef.current;
    const activeMutations = activeMutationsRef.current;

    return () => {
      mountedRef.current = false;
      sessionVersionRef.current += 1;
      requests.clear();
      resourceVersions.clear();
      activeMutations.clear();
    };
  }, []);

  /* =======================================================
     Synchronous state reference
  ======================================================= */

  const updateState = useCallback(
    (
      updater: (
        previous: ScheduleState
      ) => ScheduleState
    ) => {
      if (!enabled || !mountedRef.current) {
        return;
      }

      const nextState = updater(
        stateRef.current
      );

      stateRef.current = nextState;

      setState(nextState);
    },
    [enabled]
  );

  const protectDates = useCallback(
    (previous: ScheduleState, additionalDates: readonly DateKey[] = []) =>
      getProtectedScheduleDates(previous, {
        today: getDateKey(new Date(), timezone),
        weekStartsOn,
        additionalDates,
      }),
    [timezone, weekStartsOn]
  );

  const lastMaintenanceRef = useRef(0);

  const maintainCache = useCallback((force = false) => {
    if (!enabled || !SCHEDULE_CACHE_MAINTENANCE.enabled || !mountedRef.current) return;
    const now = Date.now();
    if (!force && now - lastMaintenanceRef.current < SCHEDULE_CACHE_MAINTENANCE.minimumIntervalMs) return;
    lastMaintenanceRef.current = now;
    updateState((previous) => {
      const protectedDates = protectDates(previous);
      return {
        ...previous,
        cache: {
          ...previous.cache,
          overrides: trimScheduleDateCache(previous.cache.overrides, SCHEDULE_CACHE_LIMITS.overrideDates, protectedDates),
          dailyRecords: trimScheduleDateCache(previous.cache.dailyRecords, SCHEDULE_CACHE_LIMITS.dailyRecordDates, protectedDates),
        },
        mutations: trimScheduleMutations(removeExpiredMutations(previous.mutations,
          SCHEDULE_MUTATION_CONFIG.retainSuccessfulMutationsMs,
          SCHEDULE_MUTATION_CONFIG.retainFailedMutationsMs, now), SCHEDULE_CACHE_LIMITS.recentMutations),
      };
    });
  }, [enabled, protectDates, updateState]);

  useEffect(() => {
    if (!enabled || !SCHEDULE_CACHE_MAINTENANCE.enabled) return;
    const onVisibility = () => {
      if (document.visibilityState === "visible" && SCHEDULE_CACHE_MAINTENANCE.cleanupOnVisibilityChange) maintainCache();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [enabled, maintainCache]);

  /* =======================================================
     Require authentication
  ======================================================= */

  const requireUser = useCallback((): UserId => {
    if (!mountedRef.current) {
      throw new ScheduleMutationSessionError();
    }

    if (!enabled) {
      throw new Error("Scheduling is not currently enabled.");
    }

    if (!userId) {
      throw new Error(
        "You must be signed in to access your schedule."
      );
    }

    return userId;
  }, [enabled, userId]);

  /* =======================================================
     Resource version helpers
  ======================================================= */

  const getResourceVersion = useCallback(
    (key: string): number => {
      return (
        resourceVersionsRef.current.get(key) ?? 0
      );
    },
    []
  );

  const incrementResourceVersion = useCallback(
    (key: string): number => {
      const version =
        (resourceVersionsRef.current.get(key) ?? 0) + 1;

      resourceVersionsRef.current.set(
        key,
        version
      );

      return version;
    },
    []
  );

  /* =======================================================
     Deduplicate concurrent requests
  ======================================================= */

  const runRequest = useCallback(
    <T,>(
      key: string,
      action: () => Promise<T>
    ): Promise<T> => {
      const existing =
        requestsRef.current.get(key);

      if (existing) {
        return existing as Promise<T>;
      }

      const request = action()
        .finally(() => {
          if (
            requestsRef.current.get(key) === request
          ) {
            requestsRef.current.delete(key);
          }
        });

      requestsRef.current.set(
        key,
        request
      );

      return request;
    },
    []
  );

  /* =======================================================
     Generic resource loader
  ======================================================= */

  const loadResource = useCallback(
    async <T,>({
      key,
      resource,
      ttl,
      fetch,
      commit,
      options,
    }: {
      key: string;

      resource: ScheduleResourceState<T>;

      ttl: number;

      fetch: () => Promise<T>;

      commit: (
        resource: ScheduleResourceState<T>
      ) => void;

      options?: ScheduleLoadOptions;
    }): Promise<T> => {
      if (
        !options?.force &&
        isScheduleResourceFresh(
          resource,
          ttl
        )
      ) {
        return resource.data;
      }

      return runRequest(key, async () => {
        const sessionVersion =
          sessionVersionRef.current;

        const resourceVersion =
          incrementResourceVersion(key);

        const canCommit = () =>
          mountedRef.current &&
          sessionVersionRef.current === sessionVersion &&
          getResourceVersion(key) === resourceVersion;

        if (canCommit()) {
          commit(
            setScheduleResourceLoading(resource)
          );
        }

        try {
          const data = await retryScheduleRead(fetch, {
            shouldContinue: canCommit,
          });

          if (canCommit()) {
            commit(
              setScheduleResourceSuccess(data)
            );
          }

          return data;
        } catch (error) {
          const normalized =
            normalizeScheduleError(error);

          if (canCommit()) {
            commit(
              setScheduleResourceError(
                resource,
                normalized
              )
            );
          }

          throw error;
        }
      });
    },
    [
      runRequest,
      getResourceVersion,
      incrementResourceVersion,
    ]
  );

  /* =======================================================
     Load schedule templates
  ======================================================= */

  const loadTemplates = useCallback(
    async (
      options?: ScheduleLoadOptions
    ): Promise<ScheduleTemplate[]> => {
      const uid = requireUser();

      return loadResource({
        key: "templates",

        resource:
          stateRef.current.cache.templates,

        ttl: SCHEDULE_CACHE_TTL.templates,

        fetch: () =>
          getScheduleTemplates(uid, true),

        commit: (resource) => {
          updateState((previous) => ({
            ...previous,

            cache: {
              ...previous.cache,

              templates: resource,
            },
          }));
        },

        options,
      });
    },
    [
      requireUser,
      loadResource,
      updateState,
    ]
  );

  /* =======================================================
     Load recurring assignments
  ======================================================= */

  const loadAssignments = useCallback(
    async (
      options?: ScheduleLoadOptions
    ): Promise<ScheduleAssignment[]> => {
      const uid = requireUser();

      return loadResource({
        key: "assignments",

        resource:
          stateRef.current.cache.assignments,

        ttl: SCHEDULE_CACHE_TTL.assignments,

        fetch: () =>
          getScheduleAssignments(uid, true),

        commit: (resource) => {
          updateState((previous) => ({
            ...previous,

            cache: {
              ...previous.cache,

              assignments: resource,
            },
          }));
        },

        options,
      });
    },
    [
      requireUser,
      loadResource,
      updateState,
    ]
  );

  /* =======================================================
     Load individual date override
  ======================================================= */

  const loadOverride = useCallback(
    async (
      dateKey: DateKey,
      options?: ScheduleLoadOptions
    ): Promise<ScheduleOverride | null> => {
      const uid = requireUser();

      const validatedDate =
        scheduleDateKeySchema.parse(dateKey);

      const resource =
        stateRef.current.cache.overrides[
          validatedDate
        ] ??
        createScheduleResource<ScheduleOverride | null>(
          null
        );

      return loadResource({
        key: `override:${validatedDate}`,

        resource,

        ttl: SCHEDULE_CACHE_TTL.overrides,

        fetch: () =>
          getScheduleOverride(
            uid,
            validatedDate
          ),

        commit: (updatedResource) => {
          updateState((previous) => ({
            ...previous,

            cache: {
              ...previous.cache,

              overrides: trimScheduleDateCache(
                {
                  ...previous.cache.overrides,

                  [validatedDate]: updatedResource,
                },

                SCHEDULE_CACHE_LIMITS.overrideDates,

                protectDates(previous, [validatedDate])
              ),
            },
          }));
        },

        options,
      });
    },
    [
      requireUser,
      loadResource,
      updateState,
      protectDates,
    ]
  );

  /* =======================================================
     Load individual daily record
  ======================================================= */

  const loadDailyRecord = useCallback(
    async (
      dateKey: DateKey,
      options?: ScheduleLoadOptions
    ): Promise<DailyScheduleRecord | null> => {
      const uid = requireUser();

      const validatedDate =
        scheduleDateKeySchema.parse(dateKey);

      const resource =
        stateRef.current.cache.dailyRecords[
          validatedDate
        ] ??
        createScheduleResource<DailyScheduleRecord | null>(
          null
        );

      return loadResource({
        key: `record:${validatedDate}`,

        resource,

        ttl: getDailyRecordCacheTTL(
          validatedDate,
          resource.data,
          timezone
        ),

        fetch: () =>
          getDailyRecord(
            uid,
            validatedDate
          ),

        commit: (updatedResource) => {
          updateState((previous) => ({
            ...previous,

            cache: {
              ...previous.cache,

              dailyRecords: trimScheduleDateCache(
                {
                  ...previous.cache.dailyRecords,

                  [validatedDate]: updatedResource,
                },

                SCHEDULE_CACHE_LIMITS.dailyRecordDates,

                protectDates(previous, [validatedDate])
              ),
            },
          }));
        },

        options,
      });
    },
    [
      requireUser,
      loadResource,
      updateState,
      protectDates,
      timezone,
    ]
  );

  /* =======================================================
     Load a date range
  ======================================================= */

  const loadDateRange = useCallback(
    async (
      range: ScheduleDateRange,
      options?: ScheduleLoadOptions,
      recordsOnly = false
    ): Promise<void> => {
      const uid = requireUser();

      const dates = getScheduleRangeDates(range);

      const sessionVersion =
        sessionVersionRef.current;

      const canCommit = () =>
        mountedRef.current &&
        sessionVersionRef.current === sessionVersion;

      const missingOverrides = recordsOnly ? [] : dates.filter(
        (dateKey) =>
          options?.force ||
          !isScheduleResourceFresh(
            stateRef.current.cache.overrides[
              dateKey
            ],
            SCHEDULE_CACHE_TTL.overrides
          )
      );

      const missingRecords = dates.filter(
        (dateKey) => {
          const resource =
            stateRef.current.cache.dailyRecords[
              dateKey
            ];

          return (
            options?.force ||
            !isScheduleResourceFresh(
              resource,
              getDailyRecordCacheTTL(
                dateKey,
                resource?.data ?? null,
                timezone
              )
            )
          );
        }
      );

      /* ---------------------------------------------------
         Batch override retrieval
      --------------------------------------------------- */

      async function loadOverrideRange(missingOverrides: DateKey[]) {
        if (missingOverrides.length === 0) {
          return;
        }

        const startDate = missingOverrides[0];

        const endDate =
          missingOverrides[
            missingOverrides.length - 1
          ];

        const requestKey =
          `override-range:${missingOverrides.join(":")}`;

        await runRequest(requestKey, async () => {
          const versions = new Map(
            missingOverrides.map((dateKey) => {
              const key = `override:${dateKey}`;
              requestsRef.current.delete(key);
              return [dateKey, incrementResourceVersion(key)] as const;
            })
          );

          const canCommitDate = (dateKey: DateKey) =>
            canCommit() &&
            getResourceVersion(
              `override:${dateKey}`
            ) === versions.get(dateKey);

          if (canCommit()) {
            updateState((previous) => {
              const overrides = {
                ...previous.cache.overrides,
              };

              for (const dateKey of missingOverrides) {
                overrides[dateKey] =
                  setScheduleResourceLoading(
                    overrides[dateKey] ??
                      createScheduleResource<
                        ScheduleOverride | null
                      >(null)
                  );
              }

              return {
                ...previous,

                cache: {
                  ...previous.cache,

                  overrides,
                },
              };
            });
          }

          try {
            const overrides =
              await retryScheduleRead(
                () => getScheduleOverrides(uid, startDate, endDate),
                {
                  shouldContinue: () =>
                    canCommit() && missingOverrides.some(canCommitDate),
                }
              );

            const overrideMap = new Map(
              overrides.map((override) => [
                override.dateKey,
                override,
              ])
            );

            if (canCommit()) {
              updateState((previous) => {
                const updatedOverrides = {
                  ...previous.cache.overrides,
                };

                for (const dateKey of missingOverrides) {
                  if (!canCommitDate(dateKey)) {
                    continue;
                  }

                  updatedOverrides[dateKey] =
                    setScheduleResourceSuccess(
                      overrideMap.get(dateKey) ??
                        null
                    );
                }

                return {
                  ...previous,

                  cache: {
                    ...previous.cache,

                    overrides: trimScheduleDateCache(
                      updatedOverrides,
                      SCHEDULE_CACHE_LIMITS.overrideDates,
                      protectDates(previous, dates)
                    ),
                  },
                };
              });
            }
          } catch (error) {
            const normalized =
              normalizeScheduleError(error);

            if (canCommit()) {
              updateState((previous) => {
                const overrides = {
                  ...previous.cache.overrides,
                };

                for (const dateKey of missingOverrides) {
                  if (!canCommitDate(dateKey)) {
                    continue;
                  }

                  overrides[dateKey] =
                    setScheduleResourceError(
                      overrides[dateKey] ??
                        createScheduleResource<
                          ScheduleOverride | null
                        >(null),
                      normalized
                    );
                }

                return {
                  ...previous,

                  cache: {
                    ...previous.cache,

                    overrides,
                  },
                };
              });
            }

            throw error;
          }
        });
      }

      /* ---------------------------------------------------
         Batch daily record retrieval
      --------------------------------------------------- */

      async function loadRecordRange(missingRecords: DateKey[]) {
        if (missingRecords.length === 0) {
          return;
        }

        const startDate = missingRecords[0];

        const endDate =
          missingRecords[
            missingRecords.length - 1
          ];

        const requestKey =
          `record-range:${missingRecords.join(":")}`;

        await runRequest(requestKey, async () => {
          const versions = new Map(
            missingRecords.map((dateKey) => {
              const key = `record:${dateKey}`;
              requestsRef.current.delete(key);
              return [dateKey, incrementResourceVersion(key)] as const;
            })
          );

          const canCommitDate = (dateKey: DateKey) =>
            canCommit() &&
            getResourceVersion(
              `record:${dateKey}`
            ) === versions.get(dateKey);

          if (canCommit()) {
            updateState((previous) => {
              const dailyRecords = {
                ...previous.cache.dailyRecords,
              };

              for (const dateKey of missingRecords) {
                dailyRecords[dateKey] =
                  setScheduleResourceLoading(
                    dailyRecords[dateKey] ??
                      createScheduleResource<
                        DailyScheduleRecord | null
                      >(null)
                  );
              }

              return {
                ...previous,

                cache: {
                  ...previous.cache,

                  dailyRecords,
                },
              };
            });
          }

          try {
            const records = await retryScheduleRead(
              () => getDailyRecords(uid, startDate, endDate),
              {
                shouldContinue: () =>
                  canCommit() && missingRecords.some(canCommitDate),
              }
            );

            const recordMap = new Map(
              records.map((record) => [
                record.dateKey,
                record,
              ])
            );

            if (canCommit()) {
              updateState((previous) => {
                const dailyRecords = {
                  ...previous.cache.dailyRecords,
                };

                for (const dateKey of missingRecords) {
                  if (!canCommitDate(dateKey)) {
                    continue;
                  }

                  dailyRecords[dateKey] =
                    setScheduleResourceSuccess(
                      recordMap.get(dateKey) ??
                        null
                    );
                }

                return {
                  ...previous,

                  cache: {
                    ...previous.cache,

                    dailyRecords:
                      trimScheduleDateCache(
                        dailyRecords,
                        SCHEDULE_CACHE_LIMITS.dailyRecordDates,
                        protectDates(previous, dates)
                      ),
                  },
                };
              });
            }
          } catch (error) {
            const normalized =
              normalizeScheduleError(error);

            if (canCommit()) {
              updateState((previous) => {
                const dailyRecords = {
                  ...previous.cache.dailyRecords,
                };

                for (const dateKey of missingRecords) {
                  if (!canCommitDate(dateKey)) {
                    continue;
                  }

                  dailyRecords[dateKey] =
                    setScheduleResourceError(
                      dailyRecords[dateKey] ??
                        createScheduleResource<
                          DailyScheduleRecord | null
                        >(null),
                      normalized
                    );
                }

                return {
                  ...previous,

                  cache: {
                    ...previous.cache,

                    dailyRecords,
                  },
                };
              });
            }

            throw error;
          }
        });
      }

      // Keep dense ranges together; split sparse ranges only when the
      // avoided span is substantial and the number of queries stays small.
      function batches(missing: DateKey[]): DateKey[][] {
        if (!missing.length) return [];
        const groups = groupConsecutiveScheduleDates(missing);
        const span = getScheduleRangeDates({ startDate: missing[0], endDate: missing[missing.length - 1] }).length;
        if (groups.length <= 3 && span - missing.length >= SCHEDULE_CACHE_LIMITS.preferredBatchDays) {
          return groups.map((group) => getScheduleRangeDates(group));
        }
        return [missing];
      }

      const results = await Promise.allSettled([
        ...(recordsOnly ? [] : [loadTemplates(options), loadAssignments(options), ...batches(missingOverrides).map(loadOverrideRange)]),
        ...batches(missingRecords).map(loadRecordRange),
      ]);

      const failure = results.find(
        (result) => result.status === "rejected"
      );

      if (failure?.status === "rejected") {
        throw failure.reason;
      }
    },
    [
      requireUser,
      timezone,
      runRequest,
      updateState,
      protectDates,
      loadTemplates,
      loadAssignments,
      incrementResourceVersion,
      getResourceVersion,
    ]
  );

  const loadDailyRecordRange = useCallback(
    (range: ScheduleDateRange, options?: ScheduleLoadOptions): Promise<void> =>
      loadDateRange(range, options, true),
    [loadDateRange]
  );

  /* =======================================================
     Cache invalidation
  ======================================================= */

  const invalidateCache = useCallback(
    (target: ScheduleCacheTarget) => {
      function invalidateRequest(key: string) {
        incrementResourceVersion(key);

        requestsRef.current.delete(key);
      }

      function invalidateDateRequests(
        prefix: string,
        dateKeys: string[]
      ) {
        for (const dateKey of dateKeys) {
          invalidateRequest(
            `${prefix}:${dateKey}`
          );
        }

        for (const key of requestsRef.current.keys()) {
          if (
            key.startsWith(
              `${prefix}-range:`
            )
          ) {
            requestsRef.current.delete(key);
          }
        }
      }

      updateState((previous) => {
        const cache = previous.cache;

        switch (target.type) {
          case "templates": {
            invalidateRequest("templates");

            return {
              ...previous,

              cache: {
                ...cache,

                templates:
                  invalidateScheduleResource(
                    cache.templates
                  ),
              },
            };
          }

          case "assignments": {
            invalidateRequest("assignments");

            return {
              ...previous,

              cache: {
                ...cache,

                assignments:
                  invalidateScheduleResource(
                    cache.assignments
                  ),
              },
            };
          }

          case "overrides": {
            invalidateDateRequests(
              "override",
              target.dateKey
                ? [target.dateKey]
                : Object.keys(cache.overrides)
            );

            return {
              ...previous,

              cache: {
                ...cache,

                overrides:
                  invalidateScheduleDateCache(
                    cache.overrides,
                    target.dateKey
                  ),
              },
            };
          }

          case "daily-records": {
            invalidateDateRequests(
              "record",
              target.dateKey
                ? [target.dateKey]
                : Object.keys(cache.dailyRecords)
            );

            return {
              ...previous,

              cache: {
                ...cache,

                dailyRecords:
                  invalidateScheduleDateCache(
                    cache.dailyRecords,
                    target.dateKey
                  ),
              },
            };
          }

          case "all": {
            invalidateRequest("templates");

            invalidateRequest("assignments");

            invalidateDateRequests(
              "override",
              Object.keys(cache.overrides)
            );

            invalidateDateRequests(
              "record",
              Object.keys(cache.dailyRecords)
            );

            return {
              ...previous,

              cache: {
                templates:
                  invalidateScheduleResource(
                    cache.templates
                  ),

                assignments:
                  invalidateScheduleResource(
                    cache.assignments
                  ),

                overrides:
                  invalidateScheduleDateCache(
                    cache.overrides
                  ),

                dailyRecords:
                  invalidateScheduleDateCache(
                    cache.dailyRecords
                  ),
              },
            };
          }
        }
      });
    },
    [
      updateState,
      incrementResourceVersion,
    ]
  );

  /* =======================================================
     Coordinate cache updates with pending reads
  ======================================================= */

  const prepareMutationCacheUpdates = useCallback(
    (updates: readonly ScheduleCacheUpdate[]) => {
      function supersedeRequest(key: string) {
        incrementResourceVersion(key);
        requestsRef.current.delete(key);
      }

      function supersedeDateRequest(
        prefix: "override" | "record",
        dateKey: DateKey
      ) {
        supersedeRequest(`${prefix}:${dateKey}`);

        for (const key of requestsRef.current.keys()) {
          if (key.startsWith(`${prefix}-range:`)) {
            requestsRef.current.delete(key);
          }
        }
      }

      for (const update of updates) {
        switch (update.type) {
          case "upsert-template":
            invalidateCache({ type: "templates" });
            break;
          case "upsert-assignment":
            invalidateCache({ type: "assignments" });
            break;
          case "set-override":
            supersedeDateRequest("override", update.dateKey);
            break;
          case "set-daily-record":
            supersedeDateRequest("record", update.dateKey);
            break;
          case "invalidate":
            invalidateCache(update.target);
            break;
        }
      }
    },
    [incrementResourceVersion, invalidateCache]
  );

  /* =======================================================
     Execute schedule mutation
  ======================================================= */

  const executeMutation = useCallback(
    async <T,>(options: ExecuteScheduleMutationOptions<T>): Promise<T> => {
      const uid = requireUser();

      if (!mountedRef.current) {
        throw new ScheduleMutationSessionError();
      }

      const sessionVersion = sessionVersionRef.current;
      const registry = activeMutationsRef.current;
      const mutation = createPendingScheduleMutation(options);

      const canCommit = () =>
        mountedRef.current &&
        sessionVersionRef.current === sessionVersion;

      registerActiveMutation(
        registry,
        mutation.id,
        options.conflictKeys ?? []
      );

      try {
        updateState((previous) => ({
          ...previous,
          mutations: trimScheduleMutations(
            {
              ...removeExpiredMutations(
                previous.mutations,
                SCHEDULE_MUTATION_CONFIG.retainSuccessfulMutationsMs,
                SCHEDULE_MUTATION_CONFIG.retainFailedMutationsMs
              ),
              [mutation.id]: mutation,
            },
            SCHEDULE_CACHE_LIMITS.recentMutations
          ),
        }));

        const result = await options.execute(uid);

        if (!canCommit()) {
          throw new ScheduleMutationSessionError();
        }

        const cacheUpdates = result.cacheUpdates ?? [];
        prepareMutationCacheUpdates(cacheUpdates);

        updateState((previous) => ({
          ...previous,
          cache: applyScheduleCacheUpdates(
            previous.cache,
            cacheUpdates.filter((update) => update.type !== "invalidate"),
            uid
          ),
          mutations: trimScheduleMutations(
            {
              ...previous.mutations,
              [mutation.id]: completeScheduleMutation(mutation),
            },
            SCHEDULE_CACHE_LIMITS.recentMutations
          ),
        }));

        return result.data;
      } catch (error) {
        if (canCommit()) {
          const recovery = getScheduleMutationRecovery(error);

          if (recovery.requiresRefresh) {
            for (const target of getMutationRecoveryTargets(options)) {
              invalidateCache(target);
            }
          }

          updateState((previous) => ({
            ...previous,
            mutations: trimScheduleMutations(
              {
                ...previous.mutations,
                [mutation.id]: failScheduleMutation(mutation, error),
              },
              SCHEDULE_CACHE_LIMITS.recentMutations
            ),
          }));
        }

        throw error;
      } finally {
        releaseActiveMutation(registry, mutation.id);
        if (canCommit() && SCHEDULE_CACHE_MAINTENANCE.cleanupAfterMutation) maintainCache(true);
      }
    },
    [requireUser, updateState, prepareMutationCacheUpdates, invalidateCache, maintainCache]
  );

  /* =======================================================
     Refresh shared schedule data
  ======================================================= */

  const refresh = useCallback(
    async (): Promise<void> => {
      requireUser();
      const sessionVersion = sessionVersionRef.current;

      const selectedDate =
        stateRef.current.selection.selectedDate ??
        getDateKey(new Date(), timezone);

      const results = await Promise.allSettled([
        loadTemplates({ force: true }),

        loadAssignments({ force: true }),

        loadOverride(
          selectedDate,
          { force: true }
        ),

        loadDailyRecord(
          selectedDate,
          { force: true }
        ),
      ]);

      if (!mountedRef.current || sessionVersionRef.current !== sessionVersion) {
        return;
      }

      const failure = results.find(
        (result) => result.status === "rejected"
      );

      if (failure?.status === "rejected") {
        const error = normalizeScheduleError(
          failure.reason
        );

        updateState((previous) => ({
          ...previous,

          error,
        }));

        throw failure.reason;
      }

      updateState((previous) => ({
        ...previous,

        initialized: true,

        initializing: false,

        error: null,
      }));
    },
    [
      requireUser,
      timezone,
      loadTemplates,
      loadAssignments,
      loadOverride,
      loadDailyRecord,
      updateState,
    ]
  );

    /* =======================================================
     Automatic schedule synchronization
  ======================================================= */

  const synchronize = useCallback(
    async (reason: SynchronizationReason): Promise<void> => {
      requireUser();
      const sessionVersion = sessionVersionRef.current;
      const snapshot = stateRef.current;
      const today = getDateKey(new Date(), timezone);
      const selectedDate = snapshot.selection.selectedDate ?? today;
      const options = { force: reason === "reconnect" };
      const tasks: Promise<unknown>[] = [];

      // Recover shared initialization even if History is active.
      if (!snapshot.initialized) {
        tasks.push(loadTemplates(options), loadAssignments(options));
      }

      switch (snapshot.selection.activeView) {
        case "weekly":
          tasks.push(loadDateRange(getScheduleWeekRange(selectedDate, weekStartsOn), options));
          break;
        case "history": {
          // Match the history hook's default rolling 30-day range.
          tasks.push(loadDailyRecordRange({
            startDate: addCalendarDays(today, -29),
            endDate: today,
          }, options));
          break;
        }
        case "templates":
          tasks.push(loadTemplates(options), loadAssignments(options));
          break;
        default:
          tasks.push(loadTemplates(options), loadAssignments(options),
            loadOverride(selectedDate, options), loadDailyRecord(selectedDate, options));
      }

      const results = await Promise.allSettled(tasks);
      if (!mountedRef.current || sessionVersionRef.current !== sessionVersion) return;
      const failure = results.find((result) => result.status === "rejected");
      if (failure?.status === "rejected") {
        updateState((previous) => ({ ...previous, initializing: false,
          error: normalizeScheduleError(failure.reason) }));
        throw failure.reason;
      }
      updateState((previous) => ({ ...previous, initialized: true,
        initializing: false, error: null }));
    },
    [requireUser, timezone, weekStartsOn, loadTemplates, loadAssignments,
      loadOverride, loadDailyRecord, loadDateRange, loadDailyRecordRange, updateState]
  );

  /* =======================================================
     Calendar selection
  ======================================================= */

  const setActiveView = useCallback(
    (activeView: ScheduleViewId) => {
      updateState((previous) => ({
        ...previous,

        selection: {
          ...previous.selection,

          activeView,
        },
      }));
    },
    [updateState]
  );

  const setSelectedDate = useCallback(
    (dateKey: DateKey) => {
      const selectedDate =
        scheduleDateKeySchema.parse(dateKey);

      updateState((previous) => ({
        ...previous,

        selection: {
          ...previous.selection,

          selectedDate,
        },
      }));
    },
    [updateState]
  );

  const setSelectedTemplate = useCallback(
    (selectedTemplateId: EntityId | null) => {
      updateState((previous) => ({
        ...previous,

        selection: {
          ...previous.selection,

          selectedTemplateId,
        },
      }));
    },
    [updateState]
  );

  /* =======================================================
     Clear general error
  ======================================================= */

  const clearError = useCallback(() => {
    updateState((previous) => ({
      ...previous,

      error: null,
    }));
  }, [updateState]);

  /* =======================================================
     Initialize authenticated schedule state
  ======================================================= */

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let cancelled = false;

    const sessionVersion =
      sessionVersionRef.current;

    async function initialize() {
      updateState((previous) => ({
        ...previous,

        initializing: true,

        error: null,
      }));

      try {
        await Promise.all([
          loadTemplates(),
          loadAssignments(),
        ]);

        if (
          cancelled ||
          !mountedRef.current ||
          sessionVersionRef.current !== sessionVersion
        ) {
          return;
        }

        updateState((previous) => ({
          ...previous,

          initialized: true,

          initializing: false,

          error: null,
        }));
      } catch (error) {
        if (
          cancelled ||
          !mountedRef.current ||
          sessionVersionRef.current !== sessionVersion
        ) {
          return;
        }

        updateState((previous) => ({
          ...previous,

          initialized: false,

          initializing: false,

          error: normalizeScheduleError(error),
        }));
      }
    }

    // Defer initialization until the current
    // effect setup has completed.

    void Promise.resolve().then(() => {
      if (!cancelled) {
        return initialize();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    enabled,
    loadTemplates,
    loadAssignments,
    updateState,
  ]);

  /* =======================================================
     Derived context state
  ======================================================= */

  const loading =
    availability === "initializing" ||
    (enabled && (state.initializing || (!state.initialized && !state.error)));

  const saving = enabled && hasPendingScheduleMutations(
    state.mutations
  );

  const ready = enabled && state.initialized;

      /* =======================================================
     Browser synchronization
  ======================================================= */

  useScheduleSynchronization({
    enabled,

    saving: saving || state.initializing,

    refresh: synchronize,
  });

  /* =======================================================
     Context value
  ======================================================= */

  const value = useMemo<ScheduleContextValue>(
    () => ({
      state,
      enabled,
      availability,

      templates:
        state.cache.templates.data,

      assignments:
        state.cache.assignments.data,

      loading,

      saving,

      ready,

      error: enabled ? state.error : null,

      loadTemplates,

      loadAssignments,

      loadOverride,

      loadDailyRecord,

      loadDateRange,
      loadDailyRecordRange,

      refresh,

      invalidateCache,

      setActiveView,

      setSelectedDate,

      setSelectedTemplate,

      clearError,
      executeMutation,
    }),
    [
      state,
      enabled,
      availability,
      loading,
      saving,
      ready,
      loadTemplates,
      loadAssignments,
      loadOverride,
      loadDailyRecord,
      loadDateRange,
      loadDailyRecordRange,
      refresh,
      invalidateCache,
      setActiveView,
      setSelectedDate,
      setSelectedTemplate,
      clearError,
      executeMutation,
    ]
  );

  return (
    <ScheduleContext.Provider value={value}>
      {children}
    </ScheduleContext.Provider>
  );
}

/* =========================================================
   Account-isolated provider
========================================================= */

export function ScheduleProvider({
  children,
}: ScheduleProviderProps) {
  const { user, preferences, initializing, loading } = useAuth();

  const availability: ScheduleAvailability =
    user && preferences
      ? (preferences.features.schedule ? "enabled" : "disabled")
      : initializing || loading
        ? "initializing"
        : "disabled";

  const timezone =
    preferences?.regional.timezone ?? "UTC";

  return (
    <ScheduleSessionProvider
      key={JSON.stringify([user?.uid ?? null, availability === "enabled"])}
      userId={availability === "enabled" ? user?.uid ?? null : null}
      availability={availability}
      timezone={timezone}
      weekStartsOn={preferences?.regional.weekStartsOn ?? "monday"}
    >
      {children}
    </ScheduleSessionProvider>
  );
}