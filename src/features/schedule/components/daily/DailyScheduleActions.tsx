"use client";

import { useId, useState } from "react";

import {
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  LayoutTemplate,
  LoaderCircle,
  LockKeyhole,
  Play,
  RotateCcw,
  Settings2,
  Trash2,
  X,
} from "lucide-react";

import type {
  UseDailyScheduleResult,
} from "@/features/schedule/hooks/useDailySchedule";

import {
  useDailyRecordActions,
} from "@/features/schedule/hooks/useDailyRecordActions";

import {
  getScheduleEditingPolicy,
} from "@/features/schedule/utils/scheduleEditingPolicy";

/* =========================================================
   Component types
========================================================= */

export type DailyScheduleAction =
  | "add-activity"
  | "replace-template"
  | "custom-schedule"
  | "restore-schedule"
  | "clear-schedule";

interface DailyScheduleActionsProps {
  daily: UseDailyScheduleResult;

  onEditAction?: (
    action: DailyScheduleAction
  ) => void;
}

type PendingAction =
  | "initialize"
  | "finalize"
  | null;

/* =========================================================
   Shared styles
========================================================= */

const secondaryButtonClassName =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-primary/5 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50";

const primaryButtonClassName =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-dark hover:text-[var(--button-primary-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50";

/* =========================================================
   Daily schedule actions
========================================================= */

export default function DailyScheduleActions({
  daily,
  onEditAction,
}: DailyScheduleActionsProps) {
  const {
    initializeRecord,
    finalizeRecord,
  } = useDailyRecordActions();

  const [pendingAction, setPendingAction] =
    useState<PendingAction>(null);

  const [showManagement, setShowManagement] =
    useState(false);

  const [
    showFinalizeConfirmation,
    setShowFinalizeConfirmation,
  ] = useState(false);

  const [actionError, setActionError] =
    useState<string | null>(null);

  const managementId = useId();

  const confirmationId = useId();

  const {
    dateKey,
    schedule,
    record,
    override,
    saving,
    refreshing,
    isFinalized,
  } = daily;

  if (!schedule || !daily.enabled) {
    return null;
  }

  /* -------------------------------------------------------
     Editing eligibility
  ------------------------------------------------------- */

  const policy = getScheduleEditingPolicy({
    dateKey,
    timezone: schedule.timezone,
    record,
  });

  const busy =
    saving ||
    refreshing ||
    pendingAction !== null;

  const canEditStructure =
    policy.canEditStructure;

  const canEditProgress =
    policy.canEditProgress;

  const editingAvailable =
    typeof onEditAction === "function";

  const isReplacementTemplate =
    override?.mode === "replace-template";

  const hasActivities =
    schedule.activities.length > 0;

  const canInitialize =
    canEditProgress &&
    !record &&
    hasActivities &&
    policy.position !== "future";

  const canFinalize =
    canEditProgress &&
    Boolean(record) &&
    !isFinalized &&
    policy.position !== "future";

  const canAddActivity =
    canEditStructure &&
    !isReplacementTemplate &&
    editingAvailable;

  /* -------------------------------------------------------
     Initialize daily record
  ------------------------------------------------------- */

  async function handleInitialize(): Promise<void> {
    if (
      !schedule ||
      !canInitialize ||
      busy
    ) {
      return;
    }

    setActionError(null);

    setPendingAction("initialize");

    try {
      await initializeRecord(schedule);
    } catch {
      setActionError(
        "Unable to start this day. Please try again."
      );
    } finally {
      setPendingAction(null);
    }
  }

  /* -------------------------------------------------------
     Finalize daily record
  ------------------------------------------------------- */

  async function handleFinalize(): Promise<void> {
    if (!canFinalize || busy) {
      return;
    }

    setActionError(null);

    setPendingAction("finalize");

    try {
      await finalizeRecord(dateKey);

      setShowFinalizeConfirmation(false);

      setShowManagement(false);
    } catch {
      setActionError(
        "Unable to finalize this day. Please try again."
      );
    } finally {
      setPendingAction(null);
    }
  }

  /* -------------------------------------------------------
     Open structural editing workflow
  ------------------------------------------------------- */

  function handleEditAction(
    action: DailyScheduleAction
  ): void {
    if (
      busy ||
      !canEditStructure ||
      !onEditAction
    ) {
      return;
    }

    if (
      action === "add-activity" &&
      isReplacementTemplate
    ) {
      return;
    }

    setActionError(null);

    setShowManagement(false);

    onEditAction(action);
  }

  /* -------------------------------------------------------
     Finalized state
  ------------------------------------------------------- */

  if (isFinalized) {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-border bg-surface p-4 sm:items-center">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <LockKeyhole
            size={19}
            aria-hidden="true"
          />
        </div>

        <div>
          <p className="text-sm font-semibold text-foreground">
            Schedule locked
          </p>

          <p className="mt-1 text-sm leading-relaxed text-muted">
            This day has been finalized. Your
            schedule and recorded progress are
            preserved as part of your history.
          </p>
        </div>
      </div>
    );
  }

  /* -------------------------------------------------------
     No available management actions
  ------------------------------------------------------- */

  if (
    !canInitialize &&
    !canFinalize &&
    !canEditStructure
  ) {
    return null;
  }

  /* -------------------------------------------------------
     Main interface
  ------------------------------------------------------- */

  return (
    <section
      aria-label="Daily schedule management"
      className="space-y-4 rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5"
    >
      {/* Management header */}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Settings2
              size={21}
              aria-hidden="true"
            />
          </div>

          <div>
            <h2 className="text-base font-semibold text-foreground">
              Manage your day
            </h2>

            <p className="mt-1 text-sm leading-relaxed text-muted">
              {policy.position === "future"
                ? "Plan ahead and create a routine that works for you."
                : policy.position === "past"
                  ? "Review your recorded progress and finalize this day."
                  : "Make intentional changes and take ownership of your time."}
            </p>
          </div>
        </div>

        {/* Primary controls */}

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {canInitialize && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                void handleInitialize();
              }}
              className={primaryButtonClassName}
            >
              {pendingAction === "initialize" ? (
                <LoaderCircle
                  size={17}
                  className="motion-safe:animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Play
                  size={17}
                  aria-hidden="true"
                />
              )}

              {pendingAction === "initialize"
                ? "Starting..."
                : "Start Day"}
            </button>
          )}

          {canEditStructure && (
            <button
              type="button"
              disabled={busy || !canAddActivity}
              onClick={() =>
                handleEditAction("add-activity")
              }
              title={
                isReplacementTemplate
                  ? "Individual activity edits are unavailable on replacement-template days."
                  : !editingAvailable
                    ? "Schedule editing is not yet connected."
                    : undefined
              }
              className={
                canInitialize
                  ? secondaryButtonClassName
                  : primaryButtonClassName
              }
            >
              <CalendarPlus
                size={17}
                aria-hidden="true"
              />

              Add Activity
            </button>
          )}

          {(canEditStructure || canFinalize) && (
            <button
              type="button"
              disabled={busy}
              aria-expanded={showManagement}
              aria-controls={managementId}
              onClick={() =>
                setShowManagement(
                  (previous) => !previous
                )
              }
              className={secondaryButtonClassName}
            >
              <Settings2
                size={17}
                aria-hidden="true"
              />

              Manage

              <ChevronDown
                size={15}
                aria-hidden="true"
                className={`transition-transform motion-reduce:transition-none ${
                  showManagement
                    ? "rotate-180"
                    : ""
                }`}
              />
            </button>
          )}
        </div>
      </div>

      {/* Expanded management controls */}

      {showManagement && (
        <div
          id={managementId}
          className="space-y-4 border-t border-border pt-4"
        >
          {canEditStructure && (
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                Schedule structure
              </p>

              <div className="grid gap-2 sm:grid-cols-2">
                <ManagementAction
                  icon={LayoutTemplate}
                  title="Choose a template"
                  description="Apply another routine to this day."
                  disabled={
                    busy || !editingAvailable
                  }
                  onClick={() =>
                    handleEditAction(
                      "replace-template"
                    )
                  }
                />

                <ManagementAction
                  icon={CalendarPlus}
                  title="Create custom schedule"
                  description="Build an independent schedule for this day."
                  disabled={
                    busy || !editingAvailable
                  }
                  onClick={() =>
                    handleEditAction(
                      "custom-schedule"
                    )
                  }
                />

                {override && (
                  <ManagementAction
                    icon={RotateCcw}
                    title="Restore recurring schedule"
                    description="Remove this day's schedule customizations."
                    disabled={
                      busy || !editingAvailable
                    }
                    onClick={() =>
                      handleEditAction(
                        "restore-schedule"
                      )
                    }
                  />
                )}

                <ManagementAction
                  icon={Trash2}
                  title="Clear schedule"
                  description="Remove all currently scheduled activities."
                  destructive
                  disabled={
                    busy ||
                    !editingAvailable ||
                    !hasActivities
                  }
                  onClick={() =>
                    handleEditAction(
                      "clear-schedule"
                    )
                  }
                />
              </div>

              {!editingAvailable && (
                <p className="text-xs leading-relaxed text-muted">
                  Structural editing controls will
                  become available when the editing
                  workflow is connected.
                </p>
              )}

              {isReplacementTemplate && (
                <p className="rounded-xl bg-primary/5 p-3 text-xs leading-relaxed text-muted">
                  This day uses a replacement
                  template. Individual activity
                  modifications are currently
                  unavailable.
                </p>
              )}
            </div>
          )}

          {/* Record management */}

          {canFinalize && (
            <div
              className={`space-y-3 ${
                canEditStructure
                  ? "border-t border-border pt-4"
                  : ""
              }`}
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                Daily record
              </p>

              <ManagementAction
                icon={LockKeyhole}
                title="Finalize day"
                description="Permanently lock this day's schedule and progress."
                disabled={busy}
                onClick={() => {
                  setActionError(null);

                  setShowFinalizeConfirmation(
                    true
                  );
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* Finalization confirmation */}

      {showFinalizeConfirmation &&
        canFinalize && (
          <div
            role="group"
            aria-labelledby={confirmationId}
            className="space-y-4 rounded-xl border border-border bg-background p-4"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <LockKeyhole
                    size={19}
                    aria-hidden="true"
                  />
                </div>

                <div>
                  <h3
                    id={confirmationId}
                    className="font-semibold text-foreground"
                  >
                    Finalize this day?
                  </h3>

                  <p className="mt-1 text-sm leading-relaxed text-muted">
                    Your schedule, activity progress,
                    and daily notes will be preserved.
                    Once finalized, this day cannot
                    be edited or reopened.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={busy}
                aria-label="Cancel finalization"
                onClick={() =>
                  setShowFinalizeConfirmation(
                    false
                  )
                }
                className="rounded-lg p-2 text-muted transition-colors hover:bg-surface hover:text-foreground disabled:opacity-50"
              >
                <X
                  size={18}
                  aria-hidden="true"
                />
              </button>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  setShowFinalizeConfirmation(
                    false
                  )
                }
                className={secondaryButtonClassName}
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  void handleFinalize();
                }}
                className={primaryButtonClassName}
              >
                {pendingAction === "finalize" ? (
                  <LoaderCircle
                    size={17}
                    className="motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2
                    size={17}
                    aria-hidden="true"
                  />
                )}

                {pendingAction === "finalize"
                  ? "Finalizing..."
                  : "Confirm Finalization"}
              </button>
            </div>
          </div>
        )}

      {/* Action-specific errors */}

      {actionError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-danger/20 bg-danger/5 p-3 text-sm text-danger"
        >
          <p>{actionError}</p>

          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setActionError(null)}
            className="shrink-0 rounded-md p-1"
          >
            <X
              size={16}
              aria-hidden="true"
            />
          </button>
        </div>
      )}

      {/* Accessible mutation announcement */}

      <div
        role="status"
        aria-live="polite"
        className="sr-only"
      >
        {pendingAction === "initialize"
          ? "Initializing your daily schedule."
          : pendingAction === "finalize"
            ? "Finalizing your daily schedule."
            : ""}
      </div>
    </section>
  );
}

/* =========================================================
   Management action
========================================================= */

interface ManagementActionProps {
  icon: typeof CalendarPlus;

  title: string;

  description: string;

  disabled?: boolean;

  destructive?: boolean;

  onClick: () => void;
}

function ManagementAction({
  icon: Icon,
  title,
  description,
  disabled = false,
  destructive = false,
  onClick,
}: ManagementActionProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`group flex w-full items-start gap-3 rounded-xl border border-border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 ${
        destructive
          ? "hover:border-danger/30 hover:bg-danger/5"
          : "hover:border-primary/30 hover:bg-primary/5"
      }`}
    >
      <div
        className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${
          destructive
            ? "bg-danger/10 text-danger"
            : "bg-primary/10 text-primary"
        }`}
      >
        <Icon
          size={18}
          aria-hidden="true"
        />
      </div>

      <div className="min-w-0">
        <p
          className={`text-sm font-semibold ${
            destructive
              ? "text-danger"
              : "text-foreground"
          }`}
        >
          {title}
        </p>

        <p className="mt-1 text-xs leading-relaxed text-muted">
          {description}
        </p>
      </div>
    </button>
  );
}