"use client";

import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { useSchedule } from "@/hooks/useSchedule";
import { useAuth } from "@/hooks/useAuth";

import {
  getDateSpecificScheduleEditPreview,
} from "@/services/scheduleEditPreviewService";

import {
  applyDateSpecificScheduleEdit,
} from "@/services/scheduleEditingService";

import {
  getRecurringScheduleEditPreview,
  applyRecurringScheduleEdit,
} from "@/services/recurringScheduleEditingService";

import {
  getScheduleTemplateDependencies,
} from "@/services/scheduleSafeguardService";

import {
  getDayConflictKey,
  getTemplateConflictKey,
  ScheduleMutationSessionError,
} from "@/features/schedule/utils/mutations";

import {
  normalizeScheduleError,
  isScheduleDateSaving,
} from "@/features/schedule/utils/scheduleState";

import type {
  DateKey,
  EntityId,
  UserId,
} from "@/types/common";

import type {
  ScheduleError,
} from "@/types/scheduleState";

import type {
  ScheduleCacheUpdate,
} from "@/types/scheduleMutation";

import type {
  DateSpecificScheduleEditRequest,
  DateSpecificScheduleEditPreview,
  DateSpecificScheduleEditResult,
} from "@/types/scheduleEditing";

import type {
  RecurringScheduleEditRequest,
  RecurringScheduleEditPreview,
  RecurringScheduleEditResult,
} from "@/types/recurringScheduleEditing";

import type {
  ScheduleTemplateDependencies,
} from "@/services/scheduleSafeguardService";

/* =========================================================
   Unified editing types
========================================================= */

export type ScheduleEditingRequest =
  | DateSpecificScheduleEditRequest
  | RecurringScheduleEditRequest;

export type ScheduleEditingPreview =
  | {
      scope: "this-day";
      preview: DateSpecificScheduleEditPreview;
    }
  | {
      scope: "this-and-future";
      preview: RecurringScheduleEditPreview;
    };

export type ScheduleEditingResult =
  | {
      scope: "this-day";
      result: DateSpecificScheduleEditResult;
    }
  | {
      scope: "this-and-future";
      result: RecurringScheduleEditResult;
    };

/* =========================================================
   Hook state
========================================================= */

export interface ScheduleEditingState {
  preview: ScheduleEditingPreview | null;
  previewing: boolean;
  applying: boolean;
  checkingDependencies: boolean;
  error: ScheduleError | null;
  synchronizationWarning: ScheduleError | null;
}

function createInitialEditingState():
  ScheduleEditingState {
  return {
    preview: null,
    previewing: false,
    applying: false,
    checkingDependencies: false,
    error: null,
    synchronizationWarning: null,
  };
}

/* =========================================================
   Hook result
========================================================= */

export interface UseScheduleEditingResult
  extends ScheduleEditingState {
  enabled: boolean;
  applyEnabled: boolean;

  createPreview: (
    request: ScheduleEditingRequest
  ) => Promise<ScheduleEditingPreview>;

  applyPreview: (
    preview: ScheduleEditingPreview,
    confirmedRemovalIds?: readonly EntityId[]
  ) => Promise<ScheduleEditingResult>;

  checkTemplateDependencies: (
    templateId: EntityId
  ) => Promise<ScheduleTemplateDependencies>;

  refreshEditedDate: (
    dateKey: DateKey
  ) => Promise<void>;

  isDateSaving: (
    dateKey: DateKey
  ) => boolean;

  clearPreview: () => void;

  clearError: () => void;
}

/* =========================================================
   Editing hook
========================================================= */

// Explicit local-development opt-in. Never enable recurring writes here.
const DATE_SPECIFIC_WRITES_ENABLED: boolean =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_ENABLE_SCHEDULE_WRITES === "true";

function isDevelopmentWriteScope(scope: ScheduleEditingPreview["scope"]): boolean {
  return scope === "this-day";
}

export function useScheduleEditing():
  UseScheduleEditingResult {
  const {
    state: scheduleState,
    enabled,
    executeMutation,
    invalidateCache,
    loadTemplates,
    loadAssignments,
    loadOverride,
    loadDailyRecord,
  } = useSchedule();

  const { user, preferences } = useAuth();

  const userId =
    enabled && user
      ? user.uid
      : null;

  const timezone =
    preferences?.regional.timezone ?? "UTC";

  const [state, setState] =
    useState<ScheduleEditingState>(
      createInitialEditingState
    );

  const sessionKey = JSON.stringify([userId, enabled, timezone]);
  const [stateSessionKey, setStateSessionKey] = useState(sessionKey);

  // Reset local state before rendering a different account or timezone.
  if (stateSessionKey !== sessionKey) {
    setStateSessionKey(sessionKey);
    setState(createInitialEditingState());
  }

  const applyEnabled = enabled && Boolean(userId) && DATE_SPECIFIC_WRITES_ENABLED;

  const mountedRef = useRef(false);

  const sessionRef = useRef(0);

  const previewRequestRef = useRef(0);

  const dependencyRequestRef = useRef(0);

  const applyingRef = useRef(false);

  /* =======================================================
     Session lifecycle
  ======================================================= */

  useLayoutEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;

      sessionRef.current += 1;

      previewRequestRef.current += 1;

      dependencyRequestRef.current += 1;

      applyingRef.current = false;
    };
  }, [userId, enabled, timezone]);

  /* =======================================================
     Require an active schedule session
  ======================================================= */

  const requireUser = useCallback((): UserId => {
    if (!mountedRef.current) {
      throw new ScheduleMutationSessionError();
    }

    if (!enabled || !userId) {
      throw new Error(
        "Scheduling is not currently available."
      );
    }

    return userId;
  }, [enabled, userId]);

  /* =======================================================
     Refresh committed schedule resources

     Never retry a committed write because a subsequent
     cache refresh failed.
  ======================================================= */

  const refreshEditedDate = useCallback(
    async (dateKey: DateKey): Promise<void> => {
      requireUser();

      invalidateCache({
        type: "templates",
      });

      invalidateCache({
        type: "assignments",
      });

      invalidateCache({
        type: "overrides",
        dateKey,
      });

      invalidateCache({
        type: "daily-records",
        dateKey,
      });

      const results = await Promise.allSettled([
        loadTemplates({ force: true }),

        loadAssignments({ force: true }),

        loadOverride(
          dateKey,
          { force: true }
        ),

        loadDailyRecord(
          dateKey,
          { force: true }
        ),
      ]);

      const failure = results.find(
        (result) =>
          result.status === "rejected"
      );

      if (failure?.status === "rejected") {
        throw failure.reason;
      }
    },
    [
      requireUser,
      invalidateCache,
      loadTemplates,
      loadAssignments,
      loadOverride,
      loadDailyRecord,
    ]
  );

  /* =======================================================
     Create an editing preview
  ======================================================= */

  const createPreview = useCallback(
    async (
      request: ScheduleEditingRequest
    ): Promise<ScheduleEditingPreview> => {
      const uid = requireUser();

      if (applyingRef.current) {
        throw new Error(
          "Please wait for the current schedule edit to finish."
        );
      }

      if (request.timezone !== timezone) {
        throw new Error(
          "The schedule timezone has changed. Refresh the selected date."
        );
      }

      const session =
        sessionRef.current;

      const requestVersion =
        ++previewRequestRef.current;

      const canCommit = () =>
        mountedRef.current &&
        sessionRef.current === session &&
        previewRequestRef.current === requestVersion;

      setState((previous) => ({
        ...previous,
        preview: null,
        previewing: true,
        error: null,
        synchronizationWarning: null,
      }));

      try {
        let result: ScheduleEditingPreview;

        if (request.scope === "this-day") {
          result = {
            scope: "this-day",

            preview:
              await getDateSpecificScheduleEditPreview(
                uid,
                request
              ),
          };
        } else {
          result = {
            scope: "this-and-future",

            preview:
              await getRecurringScheduleEditPreview(
                uid,
                request
              ),
          };
        }

        if (!canCommit()) {
          throw new ScheduleMutationSessionError();
        }

        setState((previous) => ({
          ...previous,
          preview: result,
          previewing: false,
          error: null,
        }));

        return result;
      } catch (error) {
        if (canCommit()) {
          setState((previous) => ({
            ...previous,
            preview: null,
            previewing: false,
            error: normalizeScheduleError(error),
          }));
        }

        throw error;
      }
    },
    [requireUser, timezone]
  );

  /* =======================================================
     Apply an explicitly confirmed preview
  ======================================================= */

  const applyPreview = useCallback(
    async (
      editingPreview: ScheduleEditingPreview,
      confirmedRemovalIds: readonly EntityId[] = []
    ): Promise<ScheduleEditingResult> => {
      const uid = requireUser();

      if (!applyEnabled) {
        throw new Error("Structural schedule writes are currently disabled.");
      }

      if (!isDevelopmentWriteScope(editingPreview.scope)) {
        throw new Error("Recurring schedule writes are currently disabled.");
      }

      if (applyingRef.current) {
        throw new Error(
          "A schedule edit is already being saved."
        );
      }

      const preview =
        editingPreview.preview;

      if (preview.userId !== uid) {
        throw new ScheduleMutationSessionError();
      }

      if (preview.request.timezone !== timezone) {
        throw new Error(
          "The schedule timezone has changed. Create a new preview."
        );
      }

      if (editingPreview.scope === "this-day") {
        const expiration = Date.parse(editingPreview.preview.expiresAt);
        if (!Number.isFinite(expiration) || Date.now() >= expiration) {
          throw new Error("This preview has expired. Create a new preview.");
        }
      }

      const dateKey =
        preview.request.dateKey;

      const session =
        sessionRef.current;

      const canCommit = () =>
        mountedRef.current &&
        sessionRef.current === session;

      previewRequestRef.current += 1;

      applyingRef.current = true;

      setState((previous) => ({
        ...previous,
        applying: true,
        previewing: false,
        error: null,
        synchronizationWarning: null,
      }));

      try {
        let result: ScheduleEditingResult;

        /* -------------------------------------------------
           Date-specific editing
        ------------------------------------------------- */

        if (editingPreview.scope === "this-day") {
          const datePreview =
            editingPreview.preview;

          const saved =
            await executeMutation({
              type: "apply-date-specific-edit",

              entityId: dateKey,

              dateKey,

              conflictKeys: [
                getDayConflictKey(dateKey),
                ...Array.from(new Set([
                  datePreview.currentSchedule.templateId,
                  datePreview.proposal.schedule.templateId,
                ].filter((id): id is EntityId => Boolean(id))))
                  .map(getTemplateConflictKey),
              ],

              execute: async (activeUid) => {
                if (activeUid !== uid) {
                  throw new ScheduleMutationSessionError();
                }

                const data =
                  await applyDateSpecificScheduleEdit(
                    activeUid,
                    {
                      preview: datePreview,

                      confirmedRemovalIds: [
                        ...confirmedRemovalIds,
                      ],
                    }
                  );

                const cacheUpdates:
                  ScheduleCacheUpdate[] = [
                    {
                      type: "invalidate",

                      target: {
                        type: "overrides",
                        dateKey,
                      },
                    },
                    {
                      type: "invalidate",

                      target: {
                        type: "daily-records",
                        dateKey,
                      },
                    },
                  ];

                return {
                  data,
                  cacheUpdates,
                };
              },
            });

          result = {
            scope: "this-day",
            result: saved,
          };
        } else {
          /* -----------------------------------------------
             Recurring editing
          ----------------------------------------------- */

          const recurringPreview =
            editingPreview.preview;

          const originalTemplateId =
            recurringPreview.proposal
              .originalTemplate.id;

          const saved =
            await executeMutation({
              type: "apply-recurring-edit",

              entityId: originalTemplateId,

              dateKey,

              conflictKeys: [
                getDayConflictKey(dateKey),

                getTemplateConflictKey(
                  originalTemplateId
                ),
              ],

              execute: async (activeUid) => {
                if (activeUid !== uid) {
                  throw new ScheduleMutationSessionError();
                }

                const data =
                  await applyRecurringScheduleEdit(
                    activeUid,
                    {
                      preview: recurringPreview,

                      confirmedRemovalIds: [
                        ...confirmedRemovalIds,
                      ],
                    }
                  );

                const cacheUpdates:
                  ScheduleCacheUpdate[] = [
                    {
                      type: "invalidate",

                      target: {
                        type: "templates",
                      },
                    },
                    {
                      type: "invalidate",

                      target: {
                        type: "assignments",
                      },
                    },
                    {
                      type: "invalidate",

                      target: {
                        type: "overrides",
                        dateKey,
                      },
                    },
                    {
                      type: "invalidate",

                      target: {
                        type: "daily-records",
                        dateKey,
                      },
                    },
                  ];

                return {
                  data,
                  cacheUpdates,
                };
              },
            });

          result = {
            scope: "this-and-future",
            result: saved,
          };
        }

        if (!canCommit()) {
          throw new ScheduleMutationSessionError();
        }

        /* -------------------------------------------------
           The write has succeeded.

           A refresh failure must not be treated as a
           failed write or trigger another application.
        ------------------------------------------------- */

        setState((previous) => ({
          ...previous,
          preview: null,
          error: null,
        }));

        try {
          await refreshEditedDate(dateKey);
        } catch (refreshError) {
          if (canCommit()) {
            setState((previous) => ({
              ...previous,

              synchronizationWarning: {
                ...normalizeScheduleError(
                  refreshError
                ),

                message:
                  "Your schedule was saved, but the updated data could not be refreshed.",
              },
            }));
          }
        }

        return result;
      } catch (error) {
        if (canCommit()) {
          invalidateCache({
            type: "all",
          });

          setState((previous) => ({
            ...previous,
            preview: null,
            error: normalizeScheduleError(error),
          }));

          try {
            await refreshEditedDate(dateKey);
          } catch (refreshError) {
            if (canCommit()) {
              setState((previous) => ({
                ...previous,
                synchronizationWarning: {
                  ...normalizeScheduleError(refreshError),
                  message:
                    "The change was rejected and the schedule could not be refreshed. Use Refresh schedule to try again.",
                },
              }));
            }
          }
        }

        throw error;
      } finally {
        if (canCommit()) {
          applyingRef.current = false;

          setState((previous) => ({
            ...previous,
            applying: false,
          }));
        }
      }
    },
    [
      requireUser,
      timezone,
      applyEnabled,
      executeMutation,
      invalidateCache,
      refreshEditedDate,
    ]
  );

  /* =======================================================
     Template dependency assessment
  ======================================================= */

  const checkTemplateDependencies = useCallback(
    async (
      templateId: EntityId
    ): Promise<ScheduleTemplateDependencies> => {
      const uid = requireUser();

      const session =
        sessionRef.current;

      const requestVersion =
        ++dependencyRequestRef.current;

      const canCommit = () =>
        mountedRef.current &&
        sessionRef.current === session &&
        dependencyRequestRef.current === requestVersion;

      setState((previous) => ({
        ...previous,
        checkingDependencies: true,
        error: null,
      }));

      try {
        const dependencies =
          await getScheduleTemplateDependencies(
            uid,
            templateId
          );

        if (!canCommit()) {
          throw new ScheduleMutationSessionError();
        }

        return dependencies;
      } catch (error) {
        if (canCommit()) {
          setState((previous) => ({
            ...previous,
            error: normalizeScheduleError(error),
          }));
        }

        throw error;
      } finally {
        if (canCommit()) {
          setState((previous) => ({
            ...previous,
            checkingDependencies: false,
          }));
        }
      }
    },
    [requireUser]
  );

  /* =======================================================
     Clear preview
  ======================================================= */

  const clearPreview = useCallback(() => {
    if (applyingRef.current) {
      return;
    }

    previewRequestRef.current += 1;

    setState((previous) => ({
      ...previous,
      preview: null,
      previewing: false,
    }));
  }, []);

  /* =======================================================
     Clear error
  ======================================================= */

  const clearError = useCallback(() => {
    setState((previous) => ({
      ...previous,
      error: null,
      synchronizationWarning: null,
    }));
  }, []);

  /* =======================================================
     Saving state
  ======================================================= */

  const isDateSaving = useCallback(
    (dateKey: DateKey): boolean =>
      isScheduleDateSaving(
        scheduleState.mutations,
        dateKey
      ),
    [scheduleState.mutations]
  );

  return {
    ...state,

    enabled,
    applyEnabled,

    createPreview,
    applyPreview,
    checkTemplateDependencies,
    refreshEditedDate,
    isDateSaving,
    clearPreview,
    clearError,
  };
}