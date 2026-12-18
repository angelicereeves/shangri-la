"use client";

import { useToast } from "@/components/shared/ToastProvider";

import {
  useEffect,
  useId,
  useRef,
} from "react";

import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";

import type {
  UseScheduleEditWorkflowResult,
} from "@/features/schedule/hooks/useScheduleEditWorkflow";

import ScheduleEditChangeList from "./ScheduleEditChangeList";
import ScheduleEditWarnings from "./ScheduleEditWarnings";
import ScheduleEditConfirmation from "./ScheduleEditConfirmation";

/* =========================================================
   Component types
========================================================= */

interface ScheduleEditPreviewDialogProps {
  workflow: UseScheduleEditWorkflowResult;

  onBack?: () => void;

  onClose?: () => void;
}

/* =========================================================
   Shared button styles
========================================================= */

const SECONDARY_BUTTON_CLASS = `
  inline-flex items-center justify-center gap-2
  rounded-xl border border-border px-4 py-3
  text-sm font-medium text-foreground
  transition-colors hover:bg-surface-secondary
  disabled:cursor-not-allowed disabled:opacity-50
`;

const PRIMARY_BUTTON_CLASS = `
  inline-flex items-center justify-center gap-2
  rounded-xl bg-primary px-5 py-3
  text-sm font-semibold text-white
  transition-opacity hover:opacity-90
  disabled:cursor-not-allowed disabled:opacity-50
`;

/* =========================================================
   Operation labels
========================================================= */

function getOperationLabel(
  workflow: UseScheduleEditWorkflowResult
): string {
  const operation =
    workflow.request?.operation;

  if (!operation) {
    return "Schedule changes";
  }

  switch (operation.type) {
    case "add-activity":
      return "Add activity";

    case "update-activity":
      return "Update activity";

    case "remove-activity":
      return "Remove activity";

    case "restore-activity":
      return "Restore activity";

    case "replace-template":
      return "Replace schedule template";

    case "custom-schedule":
      return "Create custom schedule";

    case "clear-schedule":
      return "Clear schedule";

    case "restore-schedule":
      return "Restore recurring schedule";
  }
}

/* =========================================================
   Formatting utilities
========================================================= */

function formatCountdown(
  seconds: number
): string {
  const safeSeconds =
    Math.max(0, Math.floor(seconds));

  const minutes =
    Math.floor(safeSeconds / 60);

  const remainder =
    safeSeconds % 60;

  return `${String(minutes).padStart(
    2,
    "0"
  )}:${String(remainder).padStart(
    2,
    "0"
  )}`;
}

function formatDate(
  dateKey: string
): string {
  const date = new Date(
    `${dateKey}T12:00:00Z`
  );

  if (Number.isNaN(date.getTime())) {
    return dateKey;
  }

  return new Intl.DateTimeFormat(
    undefined,
    {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }
  ).format(date);
}

/* =========================================================
   Preview expiration indicator
========================================================= */

function PreviewExpiration({
  remainingSeconds,
  isExpired,
}: {
  remainingSeconds: number;

  isExpired: boolean;
}) {
  const expiringSoon =
    remainingSeconds <= 60;

  return (
    <div
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${
        isExpired
          ? "border-danger/20 bg-danger/5 text-danger"
          : expiringSoon
            ? "border-warning/20 bg-warning/5 text-warning"
            : "border-border bg-surface-secondary text-muted"
      }`}
    >
      <Clock
        size={14}
        aria-hidden="true"
      />

      {isExpired ? (
        "Preview expired"
      ) : (
        <>
          Expires in

          <span className="font-semibold tabular-nums">
            {formatCountdown(
              remainingSeconds
            )}
          </span>
        </>
      )}
    </div>
  );
}

/* =========================================================
   Loading presentation
========================================================= */

function PreviewLoadingState({
  applying = false,
}: {
  applying?: boolean;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex min-h-80 flex-col items-center justify-center px-6 py-12 text-center"
    >
      <div className="flex size-20 items-center justify-center rounded-3xl bg-primary/10 text-primary">
        <LoaderCircle
          size={36}
          className="motion-safe:animate-spin"
          aria-hidden="true"
        />
      </div>

      <h3 className="mt-6 text-xl font-semibold text-foreground">
        {applying
          ? "Applying your changes"
          : "Preparing your preview"}
      </h3>

      <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted">
        {applying
          ? "Your schedule and existing activity records are being updated."
          : "Comparing your current schedule with the proposed changes and checking how your existing progress will be affected."}
      </p>

      {applying && (
        <p className="mt-4 text-xs font-medium text-muted">
          Please wait until the operation finishes.
        </p>
      )}
    </div>
  );
}

/* =========================================================
   Error presentation
========================================================= */

function PreviewErrorState({
  message,
  requiresNewPreview,
}: {
  message: string;

  requiresNewPreview: boolean;
}) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-danger/20 bg-danger/5 p-5"
    >
      <div className="flex items-start gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-danger/10 text-danger">
          <AlertCircle
            size={22}
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0">
          <h3 className="font-semibold text-foreground">
            Unable to continue
          </h3>

          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">
            {message}
          </p>

          {requiresNewPreview && (
            <p className="mt-3 text-xs font-medium leading-relaxed text-danger">
              Generate a new preview before
              attempting to apply these changes.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   Expired preview notice
========================================================= */

function ExpiredPreviewNotice() {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-2xl border border-warning/20 bg-warning/5 p-4"
    >
      <Clock
        size={21}
        className="mt-0.5 shrink-0 text-warning"
        aria-hidden="true"
      />

      <div>
        <h3 className="font-semibold text-foreground">
          Your preview has expired
        </h3>

        <p className="mt-2 text-sm leading-relaxed text-muted">
          Generate a new preview to verify
          the current schedule and activity
          records before applying changes.
        </p>

        <p className="mt-2 text-xs text-muted">
          Previous removal confirmations
          will need to be completed again.
        </p>
      </div>
    </div>
  );
}

/* =========================================================
   Structural write restriction
========================================================= */

function StructuralWriteNotice() {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-info/20 bg-info/5 p-4">
      <LockKeyhole
        size={20}
        className="mt-0.5 shrink-0 text-info"
        aria-hidden="true"
      />

      <div>
        <h3 className="text-sm font-semibold text-foreground">
          Preview-only mode
        </h3>

        <p className="mt-1 text-sm leading-relaxed text-muted">
          You can review proposed schedule
          changes, but applying structural
          edits is currently unavailable.
        </p>

        <p className="mt-2 text-xs text-muted">
          No schedule changes have been
          saved through this preview.
        </p>
      </div>
    </div>
  );
}

/* =========================================================
   Success presentation
========================================================= */

function PreviewSuccessState({
  workflow,
}: {
  workflow: UseScheduleEditWorkflowResult;
}) {
  const result =
    workflow.result;

  const dateSpecificResult =
    result?.scope === "this-day"
      ? result.result
      : null;

  return (
    <div className="space-y-5">
      <div
        role="status"
        className="flex flex-col items-center rounded-2xl border border-success/20 bg-success/5 px-6 py-10 text-center"
      >
        <div className="flex size-20 items-center justify-center rounded-3xl bg-success/10 text-success">
          <CheckCircle2
            size={42}
            aria-hidden="true"
          />
        </div>

        <h3 className="mt-6 text-xl font-semibold text-foreground">
          Schedule updated
        </h3>

        <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
          Your schedule changes have been
          saved successfully.
        </p>

        {dateSpecificResult && (
          <div className="mt-5 rounded-xl border border-border bg-surface px-5 py-4">
            <p className="text-xs text-muted">
              Updated schedule
            </p>

            <p className="mt-1 font-semibold text-foreground">
              {formatDate(
                dateSpecificResult.dateKey
              )}
            </p>

            <p className="mt-2 text-sm text-muted">
              {
                dateSpecificResult.schedule
                  .activities.length
              }{" "}
              scheduled activities
            </p>
          </div>
        )}
      </div>

      {workflow.synchronizationWarning && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-warning/20 bg-warning/5 p-4"
        >
          <AlertTriangle
            size={20}
            className="mt-0.5 shrink-0 text-warning"
            aria-hidden="true"
          />

          <div>
            <h4 className="text-sm font-semibold text-foreground">
              Refresh required
            </h4>

            <p className="mt-1 text-sm leading-relaxed text-muted">
              {
                workflow.synchronizationWarning
                  .message
              }
            </p>

            <p className="mt-2 text-xs text-muted">
              Your changes were saved.
              Refresh the schedule to retrieve
              the latest information.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

/* =========================================================
   Application eligibility message
========================================================= */

function getApplicationMessage(
  workflow: UseScheduleEditWorkflowResult
): string {
  if (workflow.stage === "success") {
    return "Your schedule changes have been saved.";
  }

  if (workflow.applying) {
    return "Saving your schedule changes...";
  }

  if (workflow.previewing) {
    return "Preparing your schedule preview...";
  }

  if (workflow.requiresNewPreview) {
    return "Generate a new preview to continue.";
  }

  if (!workflow.preview) {
    return "A valid preview is required.";
  }

  if (!workflow.hasChanges) {
    return "There are no changes to apply.";
  }

  if (workflow.hasBlockingWarnings) {
    return "Resolve the blocking restrictions before continuing.";
  }

  if (!workflow.allRemovalsConfirmed) {
    const count =
      workflow.outstandingConfirmationIds.length;

    return `${count} removal ${
      count === 1
        ? "confirmation"
        : "confirmations"
    } remaining.`;
  }

  if (!workflow.applyEnabled) {
    return "Structural editing is currently in preview-only mode.";
  }

  if (workflow.canApply) {
    return "Your changes are ready to apply.";
  }

  return "These changes cannot currently be applied.";
}

/* =========================================================
   Dialog footer
========================================================= */

interface PreviewFooterProps {
  workflow: UseScheduleEditWorkflowResult;

  onClose: () => void;

  onBack?: () => void;
}

function PreviewFooter({
  workflow,
  onClose,
  onBack,
}: PreviewFooterProps) {
  const isSuccess =
    workflow.stage === "success";

  const isApplying =
    workflow.applying ||
    workflow.stage === "applying";

  const canRegenerate =
    Boolean(workflow.request) &&
    !workflow.busy &&
    workflow.enabled;

  const showRegenerate =
    workflow.requiresNewPreview ||
    workflow.stage === "error";

  return (
    <footer className="shrink-0 space-y-4 border-t border-border bg-surface px-4 py-4 sm:px-6">
      <p
        aria-live="polite"
        className="text-xs leading-relaxed text-muted"
      >
        {getApplicationMessage(workflow)}
      </p>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* Navigation actions */}

        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          {!isSuccess && (
            <button
              type="button"
              onClick={onClose}
              disabled={isApplying}
              className={
                SECONDARY_BUTTON_CLASS
              }
            >
              Cancel
            </button>
          )}

          {!isSuccess && onBack && (
            <button
              type="button"
              onClick={onBack}
              disabled={workflow.busy}
              className={
                SECONDARY_BUTTON_CLASS
              }
            >
              <ArrowLeft
                size={16}
                aria-hidden="true"
              />

              Back to editing
            </button>
          )}
        </div>

        {/* Primary actions */}

        <div className="flex flex-col gap-2 sm:flex-row">
          {isSuccess ? (
            <button
              type="button"
              onClick={onClose}
              className={
                PRIMARY_BUTTON_CLASS
              }
            >
              <CheckCircle2
                size={17}
                aria-hidden="true"
              />

              Close
            </button>
          ) : showRegenerate ? (
            <button
              type="button"
              disabled={!canRegenerate}
              onClick={() => {
                void workflow.regeneratePreview();
              }}
              className={
                PRIMARY_BUTTON_CLASS
              }
            >
              <RefreshCw
                size={17}
                aria-hidden="true"
              />

              Generate new preview
            </button>
          ) : (
            <button
              type="button"
              disabled={!workflow.canApply}
              onClick={() => {
                void workflow.applyPreview();
              }}
              className={
                PRIMARY_BUTTON_CLASS
              }
            >
              {isApplying ? (
                <>
                  <LoaderCircle
                    size={17}
                    className="motion-safe:animate-spin"
                    aria-hidden="true"
                  />

                  Applying changes
                </>
              ) : (
                <>
                  <ShieldCheck
                    size={17}
                    aria-hidden="true"
                  />

                  Apply changes
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </footer>
  );
}

/* =========================================================
   Public preview dialog
========================================================= */

export default function ScheduleEditPreviewDialog({
  workflow,

  onBack,

  onClose,
}: ScheduleEditPreviewDialogProps) {
  const { notify } = useToast();

  const completionHandled = useRef(false);

  const titleId = useId();

  const descriptionId = useId();

  const dialogRef =
    useRef<HTMLDialogElement>(null);

  const contentRef =
    useRef<HTMLDivElement>(null);

  const isOpen =
    workflow.isOpen;

  const isApplying =
    workflow.applying ||
    workflow.stage === "applying";

  const isSuccess =
    workflow.stage === "success";

  const isPreviewing =
    workflow.previewing ||
    workflow.stage === "previewing";

  const preview =
    workflow.preview;

  const synchronizationWarning =
    workflow.synchronizationWarning;

  const closeWorkflow = workflow.close;

  useEffect(() => {
    if (!isOpen || !isSuccess) {
      completionHandled.current = false;
      return;
    }

    if (completionHandled.current) {
      return;
    }

    completionHandled.current = true;

    if (synchronizationWarning) {
      return;
    }

    notify({
      title: "Schedule updated",
      description: "Your schedule changes have been saved.",
      tone: "success",
    });

    closeWorkflow();
    onClose?.();
  }, [
    isOpen,
    isSuccess,
    synchronizationWarning,
    closeWorkflow,
    onClose,
    notify,
  ]);


  /* -------------------------------------------------------
     Native modal lifecycle
  ------------------------------------------------------- */

  useEffect(() => {
    const dialog =
      dialogRef.current;

    if (!dialog) {
      return;
    }

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  /* -------------------------------------------------------
     Prevent background scrolling
  ------------------------------------------------------- */

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const previousOverflow =
      document.body.style.overflow;

    document.body.style.overflow =
      "hidden";

    return () => {
      document.body.style.overflow =
        previousOverflow;
    };
  }, [isOpen]);

  /* -------------------------------------------------------
     Reset content scroll when the preview changes
  ------------------------------------------------------- */

  const previewId =
    preview?.previewId;

  const stage =
    workflow.stage;

  useEffect(() => {
    contentRef.current?.scrollTo({
      top: 0,
      behavior: "instant",
    });
  }, [previewId, stage]);

  /* -------------------------------------------------------
     Close dialog
  ------------------------------------------------------- */

  function handleClose(): void {
    if (isApplying) {
      return;
    }

    workflow.close();

    onClose?.();
  }

  /* -------------------------------------------------------
     Return to editing
  ------------------------------------------------------- */

  function handleBack(): void {
    if (
      workflow.busy ||
      !onBack
    ) {
      return;
    }

    workflow.close();

    onBack();
  }

  /* -------------------------------------------------------
     Render
  ------------------------------------------------------- */

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();

        handleClose();
      }}
      className="
        fixed inset-0 m-auto
        max-h-none max-w-none
        w-full overflow-hidden
        border-0 bg-transparent p-0
        text-foreground
        backdrop:bg-black/60
        backdrop:backdrop-blur-sm
        sm:w-[calc(100%-2rem)]
        sm:max-w-5xl
      "
    >
      <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-surface sm:h-auto sm:max-h-[92dvh] sm:rounded-3xl sm:border sm:border-border sm:shadow-2xl">
        {/* Dialog header */}

        <header className="shrink-0 border-b border-border bg-surface px-4 py-5 sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                {getOperationLabel(
                  workflow
                )}
              </p>

              <h2
                id={titleId}
                className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
              >
                {isSuccess
                  ? "Changes saved"
                  : "Review schedule changes"}
              </h2>

              <p
                id={descriptionId}
                className="mt-2 text-sm leading-relaxed text-muted"
              >
                {workflow.request
                  ? formatDate(
                      workflow.request.dateKey
                    )
                  : "Review the proposed changes before continuing."}
              </p>
            </div>

            <button
              type="button"
              onClick={handleClose}
              disabled={isApplying}
              aria-label="Close schedule preview"
              className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border text-muted transition-colors hover:bg-surface-secondary hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              <X
                size={20}
                aria-hidden="true"
              />
            </button>
          </div>

          {/* Preview metadata */}

          {preview &&
            !isSuccess &&
            !isApplying && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="inline-flex rounded-full bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary">
                  This day only
                </span>

                <PreviewExpiration
                  remainingSeconds={
                    workflow.remainingSeconds
                  }
                  isExpired={
                    workflow.isExpired
                  }
                />
              </div>
            )}
        </header>

        {/* Scrollable content */}

        <div
          ref={contentRef}
          aria-busy={workflow.busy}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-background px-4 py-5 sm:px-6 sm:py-6"
        >
          {isApplying ? (
            <PreviewLoadingState applying />
          ) : isPreviewing ? (
            <PreviewLoadingState />
          ) : isSuccess ? (
            <PreviewSuccessState
              workflow={workflow}
            />
          ) : (
            <div className="space-y-6">
              {/* Error state */}

              {workflow.error && (
                <PreviewErrorState
                  message={
                    [workflow.error, workflow.synchronizationWarning?.message]
                      .filter(Boolean)
                      .join("\n")
                  }
                  requiresNewPreview={
                    workflow.requiresNewPreview
                  }
                />
              )}

              {/* Preview expiration */}

              {workflow.isExpired && (
                <ExpiredPreviewNotice />
              )}

              {/* Preview content */}

              {preview && (
                <>
                  {!workflow.applyEnabled && (
                    <StructuralWriteNotice />
                  )}

                  <ScheduleEditChangeList
                    preview={preview}
                  />

                  {preview.hasChanges && (
                    <>
                      <ScheduleEditWarnings
                        preview={preview}
                      />

                      <ScheduleEditConfirmation
                        preview={preview}
                        confirmedRemovalIds={
                          workflow.confirmedRemovalIds
                        }
                        disabled={
                          workflow.busy ||
                          workflow.hasBlockingWarnings ||
                          workflow.requiresNewPreview
                        }
                        isExpired={
                          workflow.isExpired
                        }
                        onConfirmRemoval={
                          workflow.confirmRemoval
                        }
                        onUnconfirmRemoval={
                          workflow.unconfirmRemoval
                        }
                        onClearConfirmations={
                          workflow.clearConfirmations
                        }
                      />
                    </>
                  )}
                </>
              )}

              {/* Missing preview fallback */}

              {!preview &&
                !workflow.error && (
                  <div className="flex min-h-48 flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface p-6 text-center">
                    <AlertCircle
                      size={28}
                      className="text-muted"
                      aria-hidden="true"
                    />

                    <h3 className="mt-4 font-semibold text-foreground">
                      No preview available
                    </h3>

                    <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
                      Return to editing or
                      generate another preview
                      to continue.
                    </p>
                  </div>
                )}
            </div>
          )}
        </div>

        {/* Persistent footer */}

        <PreviewFooter
          workflow={workflow}
          onClose={handleClose}
          onBack={
            onBack
              ? handleBack
              : undefined
          }
        />
      </div>
    </dialog>
  );
}