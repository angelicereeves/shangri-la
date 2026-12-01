"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { useAuth } from "@/hooks/useAuth";

import {
  useScheduleEditing,
} from "@/hooks/useScheduleEditing";

import type {
  ScheduleEditingPreview,
  ScheduleEditingResult,
} from "@/hooks/useScheduleEditing";

import type {
  DateKey,
  EntityId,
} from "@/types/common";

import type {
  DateSpecificScheduleEditRequest,
  DateSpecificScheduleEditPreview,
} from "@/types/scheduleEditing";

import type {
  ScheduleError,
} from "@/types/scheduleState";

import type {
  ScheduleReconciliationWarningCode,
} from "@/types/scheduleReconciliation";

/* =========================================================
   Workflow stages
========================================================= */

export type ScheduleEditWorkflowStage =
  | "idle"
  | "previewing"
  | "review"
  | "applying"
  | "success"
  | "error";

/* =========================================================
   Workflow state
========================================================= */

interface ScheduleEditWorkflowState {
  stage: ScheduleEditWorkflowStage;

  request: DateSpecificScheduleEditRequest | null;

  result: ScheduleEditingResult | null;

  confirmedRemovalIds: EntityId[];

  error: string | null;

  requiresNewPreview: boolean;
}

/* =========================================================
   Hook configuration
========================================================= */

interface UseScheduleEditWorkflowOptions {
  dateKey: DateKey;
}

/* =========================================================
   Public hook result
========================================================= */

export interface UseScheduleEditWorkflowResult {
  enabled: boolean;

  applyEnabled: boolean;

  stage: ScheduleEditWorkflowStage;

  request: DateSpecificScheduleEditRequest | null;

  preview: DateSpecificScheduleEditPreview | null;

  result: ScheduleEditingResult | null;

  error: string | null;

  synchronizationWarning: ScheduleError | null;

  busy: boolean;

  previewing: boolean;

  applying: boolean;

  isOpen: boolean;

  isExpired: boolean;

  remainingSeconds: number;

  hasChanges: boolean;

  hasBlockingWarnings: boolean;

  requiresNewPreview: boolean;

  confirmedRemovalIds: EntityId[];

  requiredConfirmationIds: EntityId[];

  outstandingConfirmationIds: EntityId[];

  allRemovalsConfirmed: boolean;

  canApply: boolean;

  generatePreview: (
    request: DateSpecificScheduleEditRequest
  ) => Promise<DateSpecificScheduleEditPreview | null>;

  regeneratePreview: () => Promise<
    DateSpecificScheduleEditPreview | null
  >;

  applyPreview: () => Promise<
    ScheduleEditingResult | null
  >;

  confirmRemoval: (
    occurrenceId: EntityId
  ) => void;

  unconfirmRemoval: (
    occurrenceId: EntityId
  ) => void;

  confirmAllRemovals: () => void;

  clearConfirmations: () => void;

  clearError: () => void;

  close: () => void;
}

/* =========================================================
   Constants
========================================================= */

const EXPIRATION_INTERVAL_MS = 1000;

const BLOCKING_WARNING_CODES =
  new Set<ScheduleReconciliationWarningCode>([
    "activity-limit",
    "history-limit",
    "document-size-limit",
  ]);

/* =========================================================
   Initial state
========================================================= */

function createInitialWorkflowState():
  ScheduleEditWorkflowState {
  return {
    stage: "idle",

    request: null,

    result: null,

    confirmedRemovalIds: [],

    error: null,

    requiresNewPreview: false,
  };
}

/* =========================================================
   Error normalization
========================================================= */

function getErrorMessage(
  error: unknown,
  fallback: string
): string {
  return error instanceof Error
    ? error.message
    : fallback;
}

/* =========================================================
   Preview expiration
========================================================= */

function getRemainingSeconds(
  preview: DateSpecificScheduleEditPreview,
  now: number
): number {
  const expiration = Date.parse(
    preview.expiresAt
  );

  if (!Number.isFinite(expiration)) {
    return 0;
  }

  return Math.max(
    0,
    Math.ceil((expiration - now) / 1000)
  );
}

/* =========================================================
   Date-specific editing workflow
========================================================= */

export function useScheduleEditWorkflow({
  dateKey,
}: UseScheduleEditWorkflowOptions):
  UseScheduleEditWorkflowResult {
  const editing = useScheduleEditing();

  const {
    enabled,
    applyEnabled,
    preview: editingPreview,
    previewing,
    applying,
    synchronizationWarning,
    createPreview,
    applyPreview: executePreview,
    clearPreview,
    clearError: clearEditingError,
    isDateSaving,
  } = editing;

  const { user, preferences } = useAuth();

  const timezone =
    preferences?.regional.timezone ?? "UTC";

  /* -------------------------------------------------------
     Session identity

     Workflow state belongs to one account, timezone,
     and selected date.
  ------------------------------------------------------- */

  const sessionKey = JSON.stringify([
    user?.uid ?? null,
    enabled,
    timezone,
    dateKey,
  ]);

  const [
    stateSessionKey,
    setStateSessionKey,
  ] = useState(sessionKey);

  const [state, setState] =
    useState<ScheduleEditWorkflowState>(
      createInitialWorkflowState
    );

  const [currentTime, setCurrentTime] =
    useState(() => Date.now());

  const requestVersionRef = useRef(0);

  const pendingRef = useRef(false);

  const mountedRef = useRef(false);

  /* -------------------------------------------------------
     Reset local state when the editing session changes
  ------------------------------------------------------- */

  if (stateSessionKey !== sessionKey) {
    setStateSessionKey(sessionKey);

    setState(
      createInitialWorkflowState()
    );
  }

  /* -------------------------------------------------------
     Session lifecycle
  ------------------------------------------------------- */

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;

      requestVersionRef.current += 1;

      pendingRef.current = false;
    };
  }, [sessionKey]);

  /* -------------------------------------------------------
     Resolve the active date-specific preview

     Recurring previews remain supported by the underlying
     infrastructure hook but are not consumed here.
  ------------------------------------------------------- */

  const activeEditingPreview =
    enabled &&
    user &&
    state.request &&
    editingPreview?.scope === "this-day" &&
    editingPreview.preview.userId === user.uid &&
    editingPreview.preview.request.dateKey === dateKey &&
    editingPreview.preview.request.timezone === timezone
      ? editingPreview
      : null;

  const preview =
    activeEditingPreview?.preview ?? null;

  /* -------------------------------------------------------
     Live preview expiration
  ------------------------------------------------------- */

  useEffect(() => {
    if (!preview) {
      return;
    }

    const intervalId = window.setInterval(
      () => {
        setCurrentTime(Date.now());
      },
      EXPIRATION_INTERVAL_MS
    );

    return () => {
      window.clearInterval(intervalId);
    };
  }, [preview]);

  /* -------------------------------------------------------
     Derived workflow state
  ------------------------------------------------------- */

  const busy =
    previewing ||
    applying ||
    state.stage === "previewing" ||
    state.stage === "applying";

  const remainingSeconds = preview
    ? getRemainingSeconds(
        preview,
        currentTime
      )
    : 0;

  const isExpired =
    Boolean(preview) &&
    remainingSeconds === 0;

  const hasChanges =
    preview?.hasChanges ?? false;

  const requiredConfirmationIds =
    preview?.requiredConfirmationIds ?? [];

  const confirmedRemovalIds =
    state.confirmedRemovalIds.filter(
      (occurrenceId) =>
        requiredConfirmationIds.includes(
          occurrenceId
        )
    );

  const outstandingConfirmationIds =
    requiredConfirmationIds.filter(
      (occurrenceId) =>
        !confirmedRemovalIds.includes(
          occurrenceId
        )
    );

  const allRemovalsConfirmed =
    outstandingConfirmationIds.length === 0;

  const hasBlockingWarnings =
    preview?.warnings.some(
      (warning) =>
        BLOCKING_WARNING_CODES.has(
          warning.code
        )
    ) ?? false;

  const requiresNewPreview =
    state.requiresNewPreview ||
    isExpired;

  /* -------------------------------------------------------
     Application eligibility

     Required confirmations may resolve an otherwise
     non-applicable preview. They cannot override
     blocking reconciliation warnings.
  ------------------------------------------------------- */

  const previewAllowsApplication =
    Boolean(
      preview &&
      (
        preview.canApply ||
        (
          requiredConfirmationIds.length > 0 &&
          allRemovalsConfirmed &&
          !hasBlockingWarnings
        )
      )
    );

  const canApply =
    enabled &&
    applyEnabled &&
    Boolean(preview) &&
    state.stage === "review" &&
    !busy &&
    !isDateSaving(dateKey) &&
    !requiresNewPreview &&
    hasChanges &&
    allRemovalsConfirmed &&
    !hasBlockingWarnings &&
    previewAllowsApplication;

  /* -------------------------------------------------------
     Generate an editing preview
  ------------------------------------------------------- */

  const generatePreview = useCallback(
    async (
      request: DateSpecificScheduleEditRequest
    ): Promise<
      DateSpecificScheduleEditPreview | null
    > => {
      if (
        !enabled ||
        !user ||
        pendingRef.current ||
        applying ||
        previewing
      ) {
        return null;
      }

      if (
        request.dateKey !== dateKey ||
        request.timezone !== timezone
      ) {
        setState((previous) => ({
          ...previous,

          stage: "error",

          error:
            "The editing request does not match the selected date or timezone.",

          requiresNewPreview: true,
        }));

        return null;
      }

      const requestVersion =
        ++requestVersionRef.current;

      const canCommit = () =>
        mountedRef.current &&
        requestVersionRef.current ===
          requestVersion;

      pendingRef.current = true;

      clearPreview();

      clearEditingError();

      setState({
        stage: "previewing",

        request,

        result: null,

        confirmedRemovalIds: [],

        error: null,

        requiresNewPreview: false,
      });

      try {
        const generated =
          await createPreview(request);

        if (!canCommit()) {
          return null;
        }

        if (generated.scope !== "this-day") {
          throw new Error(
            "An unexpected editing preview was returned."
          );
        }

        if (
          generated.preview.userId !== user.uid ||
          generated.preview.request.dateKey !== dateKey ||
          generated.preview.request.timezone !== timezone
        ) {
          throw new Error(
            "The generated preview does not match the current editing session."
          );
        }

        setCurrentTime(Date.now());

        setState((previous) => ({
          ...previous,

          stage: "review",

          error: null,
        }));

        return generated.preview;
      } catch (error) {
        if (canCommit()) {
          setState((previous) => ({
            ...previous,

            stage: "error",

            error: getErrorMessage(
              error,
              "Unable to generate the schedule preview."
            ),

            requiresNewPreview: true,
          }));
        }

        return null;
      } finally {
        if (canCommit()) {
          pendingRef.current = false;
        }
      }
    },
    [
      enabled,
      user,
      applying,
      previewing,
      dateKey,
      timezone,
      clearPreview,
      clearEditingError,
      createPreview,
    ]
  );

  /* -------------------------------------------------------
     Regenerate the current editing preview
  ------------------------------------------------------- */

  const regeneratePreview = useCallback(
    async (): Promise<
      DateSpecificScheduleEditPreview | null
    > => {
      if (!state.request) {
        return null;
      }

      return generatePreview(
        state.request
      );
    },
    [
      state.request,
      generatePreview,
    ]
  );

  /* -------------------------------------------------------
     Confirm an individual removal
  ------------------------------------------------------- */

  const confirmRemoval = useCallback(
    (occurrenceId: EntityId): void => {
      if (
        !preview ||
        busy ||
        pendingRef.current ||
        state.stage !== "review" ||
        getRemainingSeconds(
          preview,
          Date.now()
        ) === 0 ||
        !preview.requiredConfirmationIds.includes(
          occurrenceId
        )
      ) {
        return;
      }

      setState((previous) => ({
        ...previous,

        confirmedRemovalIds:
          previous.confirmedRemovalIds.includes(
            occurrenceId
          )
            ? previous.confirmedRemovalIds
            : [
                ...previous.confirmedRemovalIds,
                occurrenceId,
              ],
      }));
    },
    [
      preview,
      busy,
      state.stage,
    ]
  );

  /* -------------------------------------------------------
     Withdraw an individual confirmation
  ------------------------------------------------------- */

  const unconfirmRemoval = useCallback(
    (occurrenceId: EntityId): void => {
      if (
        busy ||
        pendingRef.current
      ) {
        return;
      }

      setState((previous) => ({
        ...previous,

        confirmedRemovalIds:
          previous.confirmedRemovalIds.filter(
            (confirmedId) =>
              confirmedId !== occurrenceId
          ),
      }));
    },
    [busy]
  );

  /* -------------------------------------------------------
     Confirm all required removals
  ------------------------------------------------------- */

  const confirmAllRemovals = useCallback(
    (): void => {
      if (
        !preview ||
        busy ||
        pendingRef.current ||
        state.stage !== "review" ||
        getRemainingSeconds(
          preview,
          Date.now()
        ) === 0
      ) {
        return;
      }

      setState((previous) => ({
        ...previous,

        confirmedRemovalIds: [
          ...preview.requiredConfirmationIds,
        ],
      }));
    },
    [
      preview,
      busy,
      state.stage,
    ]
  );

  /* -------------------------------------------------------
     Clear all removal confirmations
  ------------------------------------------------------- */

  const clearConfirmations = useCallback(
    (): void => {
      if (
        busy ||
        pendingRef.current
      ) {
        return;
      }

      setState((previous) => ({
        ...previous,

        confirmedRemovalIds: [],
      }));
    },
    [busy]
  );

  /* -------------------------------------------------------
     Apply the reviewed editing preview
  ------------------------------------------------------- */

  const applyPreview = useCallback(
    async (): Promise<
      ScheduleEditingResult | null
    > => {
      if (
        !canApply ||
        !preview ||
        !activeEditingPreview ||
        pendingRef.current
      ) {
        return null;
      }

      /*
       * Recheck expiration immediately before handing
       * the preview to the infrastructure hook.
       */

      if (
        getRemainingSeconds(
          preview,
          Date.now()
        ) === 0
      ) {
        setCurrentTime(Date.now());

        setState((previous) => ({
          ...previous,

          stage: "error",

          error:
            "This editing preview has expired. Generate a new preview before continuing.",

          requiresNewPreview: true,
        }));

        return null;
      }

      const requestVersion =
        ++requestVersionRef.current;

      const canCommit = () =>
        mountedRef.current &&
        requestVersionRef.current ===
          requestVersion;

      pendingRef.current = true;

      setState((previous) => ({
        ...previous,

        stage: "applying",

        error: null,
      }));

      try {
        const result =
          await executePreview(
            activeEditingPreview as ScheduleEditingPreview,
            confirmedRemovalIds
          );

        if (!canCommit()) {
          return null;
        }

        setState((previous) => ({
          ...previous,

          stage: "success",

          result,

          confirmedRemovalIds: [],

          error: null,

          requiresNewPreview: false,
        }));

        return result;
      } catch (error) {
        if (canCommit()) {
          setState((previous) => ({
            ...previous,

            stage: "error",

            confirmedRemovalIds: [],

            error: getErrorMessage(
              error,
              "Unable to apply the schedule change."
            ),

            requiresNewPreview: true,
          }));
        }

        return null;
      } finally {
        if (canCommit()) {
          pendingRef.current = false;
        }
      }
    },
    [
      canApply,
      preview,
      activeEditingPreview,
      executePreview,
      confirmedRemovalIds,
    ]
  );

  /* -------------------------------------------------------
     Clear visible errors

     Dismissing an error does not make a stale preview
     valid again.
  ------------------------------------------------------- */

  const clearError = useCallback(
    (): void => {
      clearEditingError();

      setState((previous) => ({
        ...previous,

        error: null,
      }));
    },
    [clearEditingError]
  );

  /* -------------------------------------------------------
     Close the editing workflow
  ------------------------------------------------------- */

  const close = useCallback(
    (): void => {
      if (
        applying ||
        state.stage === "applying"
      ) {
        return;
      }

      requestVersionRef.current += 1;

      pendingRef.current = false;

      clearPreview();

      clearEditingError();

      setState(
        createInitialWorkflowState()
      );
    },
    [
      applying,
      state.stage,
      clearPreview,
      clearEditingError,
    ]
  );

  /* -------------------------------------------------------
     Public workflow interface
  ------------------------------------------------------- */

  return {
    enabled,

    applyEnabled,

    stage: state.stage,

    request: state.request,

    preview,

    result: state.result,

    error: state.error,

    synchronizationWarning,

    busy,

    previewing,

    applying,

    isOpen: state.stage !== "idle",

    isExpired,

    remainingSeconds,

    hasChanges,

    hasBlockingWarnings,

    requiresNewPreview,

    confirmedRemovalIds,

    requiredConfirmationIds,

    outstandingConfirmationIds,

    allRemovalsConfirmed,

    canApply,

    generatePreview,

    regeneratePreview,

    applyPreview,

    confirmRemoval,

    unconfirmRemoval,

    confirmAllRemovals,

    clearConfirmations,

    clearError,

    close,
  };
}