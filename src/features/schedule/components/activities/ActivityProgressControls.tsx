"use client";

import { useId, useState } from "react";

import {
  AlertTriangle,
  CheckCircle2,
  CircleMinus,
  ClipboardList,
  LoaderCircle,
  Play,
  RotateCcw,
  Save,
  SkipForward,
  Timer,
  X,
  XCircle,
} from "lucide-react";

import type { LucideIcon } from "lucide-react";

import type {
  ActivityStatus,
} from "@/types/common";

import type {
  DailyActivityRecord,
  UpdateScheduleActivityProgressInput,
} from "@/types/schedule";

import type {
  UseDailyScheduleResult,
} from "@/features/schedule/hooks/useDailySchedule";

import {
  useActivityProgressActions,
} from "@/features/schedule/hooks/useActivityProgressActions";

import {
  getActivityCompletionPercentage,
} from "@/features/schedule/utils/progress";

/* =========================================================
   Component types
========================================================= */

interface ActivityProgressControlsProps {
  daily: UseDailyScheduleResult;

  item: DailyActivityRecord;

  disabled?: boolean;
}

type ProgressAction =
  | "save"
  | "start"
  | "complete"
  | "partial"
  | "skip"
  | "cancel"
  | "reset";

type ConfirmationAction =
  | "cancel"
  | "reset"
  | null;

interface ProgressDraft {
  percentage: number;

  duration: string;

  notes: string;
}

interface ActionButtonProps {
  icon: LucideIcon;

  label: string;

  onClick: () => void;

  disabled?: boolean;

  loading?: boolean;

  variant?:
    | "default"
    | "primary"
    | "success"
    | "warning"
    | "danger";
}

/* =========================================================
   Constants
========================================================= */

const MAX_DURATION_MINUTES = 1440;

const INPUT_CLASS_NAME =
  "w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-50";

const ACTION_VARIANTS = {
  default:
    "border-border bg-surface text-foreground hover:border-primary/30 hover:bg-primary/5",

  primary:
    "border-primary/20 bg-primary/10 text-primary hover:bg-primary/20",

  success:
    "border-success/20 bg-success/10 text-success hover:bg-success/20",

  warning:
    "border-warning/20 bg-warning/10 text-warning hover:bg-warning/20",

  danger:
    "border-danger/20 bg-danger/5 text-danger hover:bg-danger/10",
} as const;

/* =========================================================
   Draft helpers
========================================================= */

function createProgressDraft(
  item: DailyActivityRecord
): ProgressDraft {
  return {
    percentage:
      getActivityCompletionPercentage(
        item.progress
      ),

    duration:
      item.progress.actualDurationMinutes
        ?.toString() ?? "",

    notes: item.progress.notes ?? "",
  };
}

function areDraftsEqual(
  first: ProgressDraft,
  second: ProgressDraft
): boolean {
  return (
    first.percentage === second.percentage &&
    first.duration === second.duration &&
    first.notes === second.notes
  );
}

function validateDuration(
  value: string
): string | null {
  if (value.trim() === "") {
    return null;
  }

  const minutes = Number(value);

  if (
    !Number.isFinite(minutes) ||
    !Number.isInteger(minutes) ||
    minutes < 0 ||
    minutes > MAX_DURATION_MINUTES
  ) {
    return "Enter a whole number between 0 and 1440 minutes.";
  }

  return null;
}

/* =========================================================
   Reusable action button
========================================================= */

function ActionButton({
  icon: Icon,
  label,
  onClick,
  disabled = false,
  loading = false,
  variant = "default",
}: ActionButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      onClick={onClick}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 ${ACTION_VARIANTS[variant]}`}
    >
      {loading ? (
        <LoaderCircle
          size={16}
          className="shrink-0 motion-safe:animate-spin"
          aria-hidden="true"
        />
      ) : (
        <Icon
          size={16}
          className="shrink-0"
          aria-hidden="true"
        />
      )}

      {label}
    </button>
  );
}

/* =========================================================
   Progress controls wrapper

   The key resets local form state when the selected
   occurrence or committed progress changes.
========================================================= */

export default function ActivityProgressControls(
  props: ActivityProgressControlsProps
) {
  const { daily, item } = props;

  const progressVersion = JSON.stringify([
    daily.dateKey,

    item.activity.occurrenceId,

    item.progress,
  ]);

  return (
    <ActivityProgressForm
      key={progressVersion}
      {...props}
    />
  );
}

/* =========================================================
   Activity progress form
========================================================= */

function ActivityProgressForm({
  daily,
  item,
  disabled = false,
}: ActivityProgressControlsProps) {
  const { activity, progress } = item;

  const {
    updateProgress,
    reset,
    isActivitySaving,
  } = useActivityProgressActions();

  const [draft, setDraft] =
    useState<ProgressDraft>(() =>
      createProgressDraft(item)
    );

  const [
    pendingAction,
    setPendingAction,
  ] = useState<ProgressAction | null>(null);

  const [
    confirmation,
    setConfirmation,
  ] = useState<ConfirmationAction>(null);

  const [error, setError] =
    useState<string | null>(null);

  const [successMessage, setSuccessMessage] =
    useState<string | null>(null);

  const percentageId = useId();

  const durationId = useId();

  const durationErrorId = useId();

  const notesId = useId();

  const confirmationId = useId();

  /* -------------------------------------------------------
     Current activity state
  ------------------------------------------------------- */

  const originalDraft =
    createProgressDraft(item);

  const hasUnsavedChanges =
    !areDraftsEqual(
      draft,
      originalDraft
    );

  const durationError =
    validateDuration(draft.duration);

  const activitySaving =
    isActivitySaving(
      activity.occurrenceId
    );

  const readOnly =
    disabled ||
    daily.isFinalized ||
    daily.isFuture ||
    !daily.enabled ||
    !daily.schedule;

  const busy =
    readOnly ||
    daily.saving ||
    daily.refreshing ||
    activitySaving ||
    pendingAction !== null;

  const canStart =
    progress.status === "pending" ||
    progress.status === "partially-completed";

  const canComplete =
    progress.status !== "completed" &&
    progress.status !== "cancelled" &&
    progress.status !== "skipped";

  const canPartiallyComplete =
    canComplete &&
    draft.percentage > 0 &&
    draft.percentage < 100;

  const canSkip =
    progress.status !== "completed" &&
    progress.status !== "skipped" &&
    progress.status !== "cancelled";

  const canCancel =
    progress.status !== "completed" &&
    progress.status !== "cancelled";

  const canReset =
    Boolean(daily.record) &&
    (
      progress.status !== "pending" ||
      Boolean(progress.startedAt) ||
      Boolean(progress.completedAt) ||
      Boolean(progress.statusUpdatedAt) ||
      Boolean(progress.notes) ||
      Boolean(progress.linkedRecordId) ||
      progress.actualDurationMinutes !== undefined ||
      (progress.completionPercentage ?? 0) > 0
    );

  const canAdjustPercentage =
    progress.status !== "completed" &&
    progress.status !== "skipped" &&
    progress.status !== "cancelled";

  /* -------------------------------------------------------
     Draft updates
  ------------------------------------------------------- */

  function updateDraft<K extends keyof ProgressDraft>(
    field: K,
    value: ProgressDraft[K]
  ): void {
    setDraft((previous) => ({
      ...previous,

      [field]: value,
    }));

    setError(null);

    setSuccessMessage(null);
  }

  function discardChanges(): void {
    if (busy) {
      return;
    }

    setDraft(createProgressDraft(item));

    setError(null);

    setSuccessMessage(null);
  }

  /* -------------------------------------------------------
     Construct editable progress fields
  ------------------------------------------------------- */

  function buildDraftChanges():
    UpdateScheduleActivityProgressInput {
    const changes:
      UpdateScheduleActivityProgressInput = {};

    if (
      draft.notes !== originalDraft.notes
    ) {
      changes.notes = draft.notes.trim();
    }

    if (
      draft.duration !== originalDraft.duration &&
      draft.duration.trim() !== ""
    ) {
      changes.actualDurationMinutes =
        Number(draft.duration);
    }

    return changes;
  }

  /* -------------------------------------------------------
     Determine status for a saved percentage

     Changing the slider to an intermediate value
     records ongoing progress rather than automatically
     marking the activity partially finished.
  ------------------------------------------------------- */

  function getPercentageStatus(
    percentage: number
  ): ActivityStatus {
    if (percentage === 100) {
      return "completed";
    }

    if (
      progress.status === "pending" &&
      percentage === 0
    ) {
      return "pending";
    }

    if (
      progress.status === "partially-completed" &&
      percentage > 0
    ) {
      return "partially-completed";
    }

    return "in-progress";
  }

  /* -------------------------------------------------------
     Execute a progress mutation
  ------------------------------------------------------- */

  async function executeAction(
    action: ProgressAction
  ): Promise<void> {
    if (busy || !daily.schedule) {
      return;
    }

    if (
      action !== "reset" &&
      durationError
    ) {
      setError(durationError);

      return;
    }

    if (
      action === "save" &&
      !hasUnsavedChanges
    ) {
      return;
    }

    if (
      action === "start" &&
      !canStart
    ) {
      return;
    }

    if (
      action === "complete" &&
      !canComplete
    ) {
      return;
    }

    if (
      action === "partial" &&
      !canPartiallyComplete
    ) {
      return;
    }

    if (
      action === "skip" &&
      !canSkip
    ) {
      return;
    }

    if (
      action === "cancel" &&
      (
        !canCancel ||
        confirmation !== "cancel"
      )
    ) {
      return;
    }

    if (
      action === "reset" &&
      (
        !canReset ||
        confirmation !== "reset"
      )
    ) {
      return;
    }

    setError(null);

    setSuccessMessage(null);

    setPendingAction(action);

    try {
      if (action === "reset") {
        await reset(
          daily.dateKey,
          activity.occurrenceId
        );

        setDraft({
          percentage: 0,

          duration: "",

          notes: "",
        });

        setConfirmation(null);

        setSuccessMessage(
          "Activity progress has been reset."
        );

        return;
      }

      const changes =
        buildDraftChanges();

      switch (action) {
        case "save": {
          if (
            draft.percentage !==
            originalDraft.percentage
          ) {
            changes.status =
              getPercentageStatus(
                draft.percentage
              );

            changes.completionPercentage =
              draft.percentage;
          }

          break;
        }

        case "start": {
          changes.status = "in-progress";

          changes.completionPercentage =
            draft.percentage < 100
              ? draft.percentage
              : 0;

          break;
        }

        case "complete": {
          changes.status = "completed";

          changes.completionPercentage = 100;

          break;
        }

        case "partial": {
          changes.status =
            "partially-completed";

          changes.completionPercentage =
            draft.percentage;

          break;
        }

        case "skip": {
          changes.status = "skipped";

          changes.completionPercentage = 0;

          break;
        }

        case "cancel": {
          changes.status = "cancelled";

          changes.completionPercentage = 0;

          break;
        }
      }

      const initialSchedule =
        daily.record
          ? undefined
          : daily.schedule;

      await updateProgress(
        daily.dateKey,

        activity.occurrenceId,

        changes,

        initialSchedule
      );

      setConfirmation(null);

      setSuccessMessage(
        "Activity progress saved."
      );
    } catch {
      setError(
        action === "reset"
          ? "Unable to reset activity progress. Please try again."
          : "Unable to save activity progress. Your changes are still available to retry."
      );
    } finally {
      setPendingAction(null);
    }
  }

  /* -------------------------------------------------------
     Main interface
  ------------------------------------------------------- */

  return (
    <div className="min-w-0 space-y-5">
      {/* Progress heading */}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h5 className="text-sm font-semibold text-foreground">
            Track your progress
          </h5>

          <p className="mt-1 text-xs leading-relaxed text-muted">
            Record what you accomplished and
            reflect on your activity.
          </p>
        </div>

        {hasUnsavedChanges && (
          <span className="rounded-full bg-warning/10 px-2.5 py-1 text-[10px] font-semibold text-warning">
            Unsaved changes
          </span>
        )}
      </div>

      {/* Completion percentage */}

      <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between gap-3">
          <label
            htmlFor={percentageId}
            className="text-sm font-medium text-foreground"
          >
            Completion
          </label>

          <output
            htmlFor={percentageId}
            className="rounded-lg bg-primary/10 px-2.5 py-1 text-sm font-bold tabular-nums text-primary"
          >
            {draft.percentage}%
          </output>
        </div>

        <input
          id={percentageId}
          type="range"
          min={0}
          max={100}
          step={1}
          value={draft.percentage}
          disabled={
            busy ||
            !canAdjustPercentage
          }
          onChange={(event) =>
            updateDraft(
              "percentage",
              Number(event.target.value)
            )
          }
          aria-valuetext={`${draft.percentage}% complete`}
          className="h-2.5 w-full cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
        />

        <div
          aria-hidden="true"
          className="flex justify-between text-[10px] tabular-nums text-muted"
        >
          <span>0%</span>

          <span>25%</span>

          <span>50%</span>

          <span>75%</span>

          <span>100%</span>
        </div>

        {canAdjustPercentage && (
          <div className="grid grid-cols-4 gap-2">
            {[25, 50, 75, 100].map(
              (percentage) => (
                <button
                  key={percentage}
                  type="button"
                  disabled={busy}
                  aria-pressed={
                    draft.percentage ===
                    percentage
                  }
                  onClick={() =>
                    updateDraft(
                      "percentage",
                      percentage
                    )
                  }
                  className={`min-h-9 rounded-lg border px-2 py-1.5 text-xs font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 ${
                    draft.percentage ===
                    percentage
                      ? "border-primary/30 bg-primary/10 text-primary"
                      : "border-border text-muted hover:bg-primary/5 hover:text-primary"
                  }`}
                >
                  {percentage}%
                </button>
              )
            )}
          </div>
        )}

        <p className="text-xs leading-relaxed text-muted">
          Saving an intermediate percentage
          records your progress. Use Finish
          Partially when you are done with an
          activity without completing all of it.
        </p>
      </div>

      {/* Actual duration */}

      <div className="space-y-2">
        <label
          htmlFor={durationId}
          className="flex items-center gap-2 text-sm font-medium text-foreground"
        >
          <Timer
            size={16}
            className="text-primary"
            aria-hidden="true"
          />

          Actual duration
        </label>

        <div className="flex items-center gap-3">
          <input
            id={durationId}
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_DURATION_MINUTES}
            step={1}
            placeholder="0"
            value={draft.duration}
            disabled={busy}
            aria-invalid={Boolean(durationError)}
            aria-describedby={
              durationError
                ? durationErrorId
                : undefined
            }
            onChange={(event) =>
              updateDraft(
                "duration",
                event.target.value
              )
            }
            className={INPUT_CLASS_NAME}
          />

          <span className="shrink-0 text-sm text-muted">
            minutes
          </span>
        </div>

        {durationError ? (
          <p
            id={durationErrorId}
            className="text-xs text-danger"
          >
            {durationError}
          </p>
        ) : (
          <p className="text-xs leading-relaxed text-muted">
            Enter the time you actually spent
            on this activity. Enter 0 if you
            need to clear a previously recorded
            duration.
          </p>
        )}
      </div>

      {/* Activity progress notes */}

      <div className="space-y-2">
        <label
          htmlFor={notesId}
          className="flex items-center gap-2 text-sm font-medium text-foreground"
        >
          <ClipboardList
            size={16}
            className="text-primary"
            aria-hidden="true"
          />

          Activity notes
        </label>

        <textarea
          id={notesId}
          rows={4}
          value={draft.notes}
          disabled={busy}
          placeholder="What went well? What did you accomplish? What would you do differently?"
          onChange={(event) =>
            updateDraft(
              "notes",
              event.target.value
            )
          }
          className={`${INPUT_CLASS_NAME} min-h-28 resize-y leading-relaxed`}
        />

        <p className="text-xs leading-relaxed text-muted">
          These notes belong to this specific
          activity occurrence, not the recurring
          activity template.
        </p>
      </div>

      {/* Save and discard changes */}

      <div className="flex flex-wrap justify-end gap-2">
        {hasUnsavedChanges && (
          <ActionButton
            icon={RotateCcw}
            label="Discard changes"
            disabled={busy}
            onClick={discardChanges}
          />
        )}

        <ActionButton
          icon={Save}
          label={
            pendingAction === "save"
              ? "Saving..."
              : "Save progress"
          }
          variant="primary"
          disabled={
            busy ||
            !hasUnsavedChanges ||
            Boolean(durationError)
          }
          loading={
            pendingAction === "save"
          }
          onClick={() => {
            void executeAction("save");
          }}
        />
      </div>

      {/* Activity status actions */}

      <div className="space-y-3 border-t border-border pt-4">
        <div>
          <h5 className="text-sm font-semibold text-foreground">
            Activity status
          </h5>

          <p className="mt-1 text-xs leading-relaxed text-muted">
            Choose how you want to record
            this activity.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {canStart && (
            <ActionButton
              icon={Play}
              label={
                progress.status ===
                "partially-completed"
                  ? "Resume activity"
                  : "Start activity"
              }
              variant="primary"
              disabled={
                busy ||
                Boolean(durationError)
              }
              loading={
                pendingAction === "start"
              }
              onClick={() => {
                void executeAction("start");
              }}
            />
          )}

          {canComplete && (
            <ActionButton
              icon={CheckCircle2}
              label="Mark complete"
              variant="success"
              disabled={
                busy ||
                Boolean(durationError)
              }
              loading={
                pendingAction === "complete"
              }
              onClick={() => {
                void executeAction(
                  "complete"
                );
              }}
            />
          )}

          {canComplete && (
            <ActionButton
              icon={CircleMinus}
              label="Finish partially"
              variant="warning"
              disabled={
                busy ||
                !canPartiallyComplete ||
                Boolean(durationError)
              }
              loading={
                pendingAction === "partial"
              }
              onClick={() => {
                void executeAction(
                  "partial"
                );
              }}
            />
          )}

          {canSkip && (
            <ActionButton
              icon={SkipForward}
              label="Skip activity"
              variant="warning"
              disabled={
                busy ||
                Boolean(durationError)
              }
              loading={
                pendingAction === "skip"
              }
              onClick={() => {
                void executeAction("skip");
              }}
            />
          )}
        </div>

        {canComplete &&
          !canPartiallyComplete && (
            <p className="text-xs leading-relaxed text-muted">
              Select a completion percentage
              between 1% and 99% to finish
              this activity partially.
            </p>
          )}
      </div>

      {/* Destructive actions */}

      {(canCancel || canReset) && (
        <div className="space-y-3 border-t border-border pt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            Additional actions
          </p>

          <div className="flex flex-wrap gap-2">
            {canCancel && (
              <ActionButton
                icon={XCircle}
                label="Cancel activity"
                variant="danger"
                disabled={busy}
                onClick={() => {
                  setError(null);

                  setConfirmation("cancel");
                }}
              />
            )}

            {canReset && (
              <ActionButton
                icon={RotateCcw}
                label="Reset progress"
                variant="danger"
                disabled={busy}
                onClick={() => {
                  setError(null);

                  setConfirmation("reset");
                }}
              />
            )}
          </div>
        </div>
      )}

      {/* Destructive action confirmation */}

      {confirmation && (
        <div
          role="group"
          aria-labelledby={confirmationId}
          className="space-y-4 rounded-xl border border-danger/20 bg-danger/5 p-4"
        >
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-danger/10 text-danger">
              <AlertTriangle
                size={20}
                aria-hidden="true"
              />
            </div>

            <div>
              <h5
                id={confirmationId}
                className="text-sm font-semibold text-foreground"
              >
                {confirmation === "reset"
                  ? "Reset activity progress?"
                  : "Cancel this activity?"}
              </h5>

              <p className="mt-1 text-xs leading-relaxed text-muted">
                {confirmation === "reset"
                  ? "This will remove the recorded completion percentage, timestamps, actual duration, progress notes, and linked progress information. The scheduled activity itself will remain."
                  : "This activity will remain in your schedule but will be excluded from your main daily completion calculation. Its completion percentage will be reset to zero."}
              </p>

              {confirmation === "reset" &&
                hasUnsavedChanges && (
                  <p className="mt-2 text-xs font-medium text-danger">
                    Your unsaved changes will
                    also be discarded.
                  </p>
                )}
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <ActionButton
              icon={X}
              label="Keep progress"
              disabled={busy}
              onClick={() =>
                setConfirmation(null)
              }
            />

            <ActionButton
              icon={
                confirmation === "reset"
                  ? RotateCcw
                  : XCircle
              }
              label={
                confirmation === "reset"
                  ? "Confirm reset"
                  : "Confirm cancellation"
              }
              variant="danger"
              disabled={busy}
              loading={
                pendingAction === confirmation
              }
              onClick={() => {
                void executeAction(
                  confirmation
                );
              }}
            />
          </div>
        </div>
      )}

      {/* Error feedback */}

      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-danger/20 bg-danger/5 p-3 text-xs text-danger"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle
              size={16}
              className="shrink-0"
              aria-hidden="true"
            />

            <p>{error}</p>
          </div>

          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setError(null)}
            className="shrink-0 rounded-md p-1 focus-visible:outline-2 focus-visible:outline-danger"
          >
            <X
              size={14}
              aria-hidden="true"
            />
          </button>
        </div>
      )}

      {/* Success feedback */}

      {successMessage && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-success/20 bg-success/5 p-3 text-xs text-success"
        >
          <CheckCircle2
            size={16}
            className="shrink-0"
            aria-hidden="true"
          />

          {successMessage}
        </div>
      )}

      {/* Accessible mutation feedback */}

      <div
        role="status"
        aria-live="polite"
        className="sr-only"
      >
        {pendingAction
          ? `Updating progress for ${activity.title}.`
          : ""}
      </div>
    </div>
  );
}