"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import {
  AlertTriangle,
  ArrowRight,
  CalendarPlus,
  LayoutTemplate,
  LoaderCircle,
  X,
} from "lucide-react";

import type {
  ReactNode,
} from "react";

import type {
  EntityId,
} from "@/types/common";

import type {
  CreateScheduleActivityInput,
  ResolvedScheduleActivity,
} from "@/types/schedule";

import type {
  DateSpecificScheduleEditRequest,
} from "@/types/scheduleEditing";

import {
  useSchedule,
} from "@/hooks/useSchedule";

import {
  useDailySchedule,
} from "@/features/schedule/hooks/useDailySchedule";

import type {
  UseDailyScheduleResult,
} from "@/features/schedule/hooks/useDailySchedule";

import {
  useScheduleSelection,
} from "@/features/schedule/hooks/useScheduleSelection";

import {
  useScheduleEditWorkflow,
} from "@/features/schedule/hooks/useScheduleEditWorkflow";

import ScheduleEmptyState from "../shared/ScheduleEmptyState";
import ScheduleErrorState from "../shared/ScheduleErrorState";
import ScheduleDateNavigator from "../shared/ScheduleDateNavigator";

import ScheduleActivityEditor from "../editing/ScheduleActivityEditor";
import ScheduleTemplatePicker from "../editing/ScheduleTemplatePicker";
import ScheduleEditPreviewDialog from "../editing/ScheduleEditPreviewDialog";

import DailyScheduleSkeleton from "./DailyScheduleSkeleton";
import DailyScheduleActions from "./DailyScheduleActions";
import DailyScheduleStatus from "./DailyScheduleStatus";
import DailyProgress from "./DailyProgress";
import DailyTimeline from "./DailyTimeline";
import DailyScheduleNotes from "./DailyScheduleNotes";

/* =========================================================
   Component types
========================================================= */

interface DailyScheduleContentProps {
  daily: UseDailyScheduleResult;

  onOpenTemplates: () => void;
}

type DailyManagementAction =
  | "add-activity"
  | "replace-template"
  | "custom-schedule"
  | "restore-schedule"
  | "clear-schedule";

type ActivityManagementAction =
  | "edit"
  | "remove"
  | "restore";

type EditingOperation =
  DateSpecificScheduleEditRequest["operation"];

type DailyEditorState =
  | {
      type: "add-activity";
    }
  | {
      type: "edit-activity";

      activity: ResolvedScheduleActivity;
    }
  | {
      type: "replace-template";
    }
  | {
      type: "confirm-operation";

      operation: EditingOperation;

      title: string;

      description: string;
    };

/* =========================================================
   Editor modal

   The editor remains mounted while the preview is open.

   This preserves unsaved form state when the user returns
   from reviewing proposed changes.
========================================================= */

interface EditorModalProps {
  open: boolean;

  busy?: boolean;

  onClose: () => void;

  children: ReactNode;
}

function EditorModal({
  open,
  busy = false,
  onClose,
  children,
}: EditorModalProps) {
  const dialogRef =
    useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog =
      dialogRef.current;

    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) {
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
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-label="Edit daily schedule"
      onCancel={(event) => {
        event.preventDefault();

        if (!busy) {
          onClose();
        }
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
      <div className="h-dvh overflow-y-auto overscroll-contain bg-background p-4 sm:h-auto sm:max-h-[92dvh] sm:rounded-3xl sm:border sm:border-border sm:p-6 sm:shadow-2xl">
        {children}
      </div>
    </dialog>
  );
}

/* =========================================================
   Operation confirmation

   This is an introductory confirmation before generating
   a structural preview.

   It does not replace reconciliation confirmations.
========================================================= */

interface OperationConfirmationProps {
  title: string;

  description: string;

  submitting: boolean;

  onContinue: () => void | Promise<void>;

  onCancel: () => void;
}

function OperationConfirmation({
  title,
  description,
  submitting,
  onContinue,
  onCancel,
}: OperationConfirmationProps) {
  const titleId = useId();

  return (
    <section
      aria-labelledby={titleId}
      className="mx-auto max-w-xl space-y-6 py-4"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-warning/10 text-warning">
          <AlertTriangle
            size={27}
            aria-hidden="true"
          />
        </div>

        <button
          type="button"
          onClick={onCancel}
          disabled={submitting}
          aria-label="Close confirmation"
          className="flex size-10 items-center justify-center rounded-xl border border-border text-muted hover:bg-surface-secondary disabled:opacity-50"
        >
          <X
            size={19}
            aria-hidden="true"
          />
        </button>
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-primary">
          Schedule management
        </p>

        <h2
          id={titleId}
          className="mt-2 text-2xl font-semibold tracking-tight text-foreground"
        >
          {title}
        </h2>

        <p className="mt-3 text-sm leading-relaxed text-muted">
          {description}
        </p>
      </div>

      <div className="rounded-2xl border border-border bg-surface p-4">
        <h3 className="text-sm font-semibold text-foreground">
          Review before applying
        </h3>

        <p className="mt-2 text-sm leading-relaxed text-muted">
          A preview will explain how this
          operation affects your schedule
          and existing activity progress.
          Nothing will be changed simply
          by generating a preview.
        </p>
      </div>

      <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onCancel}
          disabled={submitting}
          className="rounded-xl border border-border px-5 py-3 text-sm font-medium text-foreground hover:bg-surface-secondary disabled:opacity-50"
        >
          Cancel
        </button>

        <button
          type="button"
          disabled={submitting}
          onClick={() => {
            void onContinue();
          }}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-on-primary hover:opacity-90 disabled:opacity-50"
        >
          {submitting ? (
            <>
              <LoaderCircle
                size={17}
                className="motion-safe:animate-spin"
                aria-hidden="true"
              />

              Preparing preview
            </>
          ) : (
            <>
              Review changes

              <ArrowRight
                size={17}
                aria-hidden="true"
              />
            </>
          )}
        </button>
      </div>
    </section>
  );
}

/* =========================================================
   Daily schedule view
========================================================= */

export default function DailyScheduleView() {
  const {
    selectedDate,
    openTemplates,
  } = useScheduleSelection();

  const daily =
    useDailySchedule(selectedDate);

  return (
    <div className="min-w-0 space-y-6 sm:space-y-8">
      <ScheduleDateNavigator />

      <DailyScheduleContent
        key={selectedDate}
        daily={daily}
        onOpenTemplates={openTemplates}
      />
    </div>
  );
}

/* =========================================================
   Daily schedule content
========================================================= */

function DailyScheduleContent({
  daily,
  onOpenTemplates,
}: DailyScheduleContentProps) {
  const {
    schedule,
    statistics,
    loading,
    refreshing,
    saving,
    ready,
    isEmpty,
    error,
    refresh,
  } = daily;

  const {
    templates,
  } = useSchedule();

  const workflow =
    useScheduleEditWorkflow({
      dateKey: daily.dateKey,
    });

  const [
    retrying,
    setRetrying,
  ] = useState(false);

  const [
    editor,
    setEditor,
  ] = useState<DailyEditorState | null>(
    null
  );

  /* -------------------------------------------------------
     Synchronization and editing state
  ------------------------------------------------------- */

  const busy =
    saving ||
    refreshing ||
    retrying ||
    workflow.busy;

  const canOpenEditor =
    workflow.enabled &&
    ready &&
    !busy &&
    !daily.isFinalized &&
    !daily.isPast;

  const nextSortOrder =
    schedule?.activities.reduce(
      (highest, activity) =>
        Math.max(
          highest,
          activity.sortOrder + 1
        ),
      0
    ) ?? 0;

  /* -------------------------------------------------------
     Refresh the selected day
  ------------------------------------------------------- */

  const handleRefresh = useCallback(
    async (): Promise<void> => {
      if (
        saving ||
        refreshing ||
        retrying
      ) {
        return;
      }

      setRetrying(true);

      try {
        await refresh();
      } catch {
        /*
         * Resource errors are exposed through
         * the daily schedule hook.
         */
      } finally {
        setRetrying(false);
      }
    },
    [
      refresh,
      refreshing,
      saving,
      retrying,
    ]
  );

  /* -------------------------------------------------------
     Close the complete editing session
  ------------------------------------------------------- */

  function handleCloseEditor(): void {
    if (workflow.applying) {
      return;
    }

    workflow.close();

    setEditor(null);
  }

  /* -------------------------------------------------------
     Generate a date-specific preview
  ------------------------------------------------------- */

  async function handleGeneratePreview(
    operation: EditingOperation
  ): Promise<void> {
    if (
      !schedule ||
      !canOpenEditor
    ) {
      return;
    }

    const request: DateSpecificScheduleEditRequest = {
      dateKey: daily.dateKey,

      timezone: schedule.timezone,

      scope: "this-day",

      operation,
    };

    await workflow.generatePreview(
      request
    );
  }

  /* -------------------------------------------------------
     Schedule management actions
  ------------------------------------------------------- */

  function handleManagementAction(
    action: DailyManagementAction
  ): void {
    if (
      !schedule ||
      !canOpenEditor
    ) {
      return;
    }

    workflow.close();

    switch (action) {
      case "add-activity":
        setEditor({
          type: "add-activity",
        });

        return;

      case "replace-template":
        setEditor({
          type: "replace-template",
        });

        return;

      case "custom-schedule":
        /*
         * The full custom schedule builder is not
         * implemented yet.
         *
         * Start with an empty custom schedule,
         * then add individual activities after
         * structural persistence is enabled.
         */
        setEditor({
          type: "confirm-operation",

          operation: {
            type: "custom-schedule",

            activities: [],
          },

          title: "Start a custom schedule",

          description:
            "Start with an empty custom routine for this date. Existing scheduled activities will be replaced. You can review how their recorded progress will be handled before continuing.",
        });

        return;

      case "clear-schedule":
        setEditor({
          type: "confirm-operation",

          operation: {
            type: "clear-schedule",
          },

          title: "Clear this day's schedule?",

          description:
            "Remove all active activities from this date. Any existing recorded progress will be evaluated by the reconciliation engine.",
        });

        return;

      case "restore-schedule":
        setEditor({
          type: "confirm-operation",

          operation: {
            type: "restore-schedule",
          },

          title: "Restore your recurring schedule?",

          description:
            "Remove date-specific schedule customizations and return to the routine currently assigned to this date.",
        });

        return;
    }
  }

  /* -------------------------------------------------------
     Individual activity management
  ------------------------------------------------------- */

  function handleActivityAction(
    action: ActivityManagementAction,

    activity: ResolvedScheduleActivity
  ): void {
    if (
      !schedule ||
      !canOpenEditor
    ) {
      return;
    }

    workflow.close();

    switch (action) {
      case "edit":
        setEditor({
          type: "edit-activity",

          activity,
        });

        return;

      case "remove":
        setEditor({
          type: "confirm-operation",

          operation: {
            type: "remove-activity",

            occurrenceId:
              activity.occurrenceId,
          },

          title: `Remove ${activity.title}?`,

          description:
            "Remove this activity from the selected day. Any existing progress will be evaluated and handled through the reconciliation preview.",
        });

        return;

      case "restore": {
        const activityId =
          activity.sourceActivityId;

        if (!activityId) {
          return;
        }

        setEditor({
          type: "confirm-operation",

          operation: {
            type: "restore-activity",

            activityId,
          },

          title: `Restore ${activity.title}?`,

          description:
            "Restore this activity from its underlying recurring schedule. Review the resulting changes before applying them.",
        });

        return;
      }
    }
  }

  /* -------------------------------------------------------
     Activity editor submission
  ------------------------------------------------------- */

  async function handleActivitySubmit(
    input: CreateScheduleActivityInput
  ): Promise<void> {
    if (!editor) {
      return;
    }

    if (
      editor.type === "add-activity"
    ) {
      await handleGeneratePreview({
        type: "add-activity",

        activity: input,
      });

      return;
    }

    if (
      editor.type === "edit-activity"
    ) {
      await handleGeneratePreview({
        type: "update-activity",

        occurrenceId:
          editor.activity.occurrenceId,

        changes: input,
      });
    }
  }

  /* -------------------------------------------------------
     Template picker submission
  ------------------------------------------------------- */

  async function handleTemplateSelect(
    templateId: EntityId
  ): Promise<void> {
    await handleGeneratePreview({
      type: "replace-template",

      templateId,
    });
  }

  /* -------------------------------------------------------
     Initial loading state
  ------------------------------------------------------- */

  if (loading && !ready) {
    return <DailyScheduleSkeleton />;
  }

  /* -------------------------------------------------------
     Blocking error state
  ------------------------------------------------------- */

  if (error && !ready) {
    return (
      <ScheduleErrorState
        compact
        title="Unable to load this day"
        message="We couldn't retrieve the schedule for this date. Please try again."
        retrying={retrying || refreshing}
        onRetry={handleRefresh}
      />
    );
  }

  /* -------------------------------------------------------
     Unresolved schedule
  ------------------------------------------------------- */

  if (!schedule) {
    if (!ready) {
      return <DailyScheduleSkeleton />;
    }

    return (
      <ScheduleEmptyState
        variant="no-schedule"
        primaryAction={{
          label: "Browse templates",

          icon: LayoutTemplate,

          onClick: onOpenTemplates,

          disabled: busy,
        }}
      />
    );
  }

  /* -------------------------------------------------------
     Empty-day presentation
  ------------------------------------------------------- */

  const hasUnassignedSchedule =
    isEmpty &&
    schedule.source === "empty" &&
    !daily.override &&
    !daily.hasRecord;

  /* -------------------------------------------------------
     Main daily schedule interface
  ------------------------------------------------------- */

  return (
    <div className="min-w-0 space-y-6">
      {/* Synchronization announcements */}

      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {saving
          ? "Saving changes to your daily schedule."
          : refreshing || retrying
            ? "Refreshing your daily schedule."
            : ""}
      </div>

      {/* Non-blocking synchronization errors */}

      {error && (
        <ScheduleErrorState
          compact
          title="Some schedule information couldn't be refreshed"
          message="Your available schedule is still displayed. Try again to retrieve the latest information."
          retrying={retrying || refreshing}
          onRetry={handleRefresh}
        />
      )}

      {/* Daily record lifecycle */}

      <DailyScheduleStatus
        daily={daily}
      />

      {/* Daily schedule management */}

      <DailyScheduleActions
        daily={daily}
        onEditAction={
          canOpenEditor
            ? handleManagementAction
            : undefined
        }
      />

      {/* Main responsive workspace */}

      <div
        aria-busy={loading}
        className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-3"
      >
        {/* Progress overview */}

        {statistics && (
          <aside
            aria-label="Daily progress overview"
            className="min-w-0 xl:col-start-3 xl:row-start-1"
          >
            <DailyProgress
              daily={daily}
            />
          </aside>
        )}

        {/* Primary daily content */}

        <div
          className={`min-w-0 space-y-6 ${
            statistics
              ? "xl:col-span-2 xl:col-start-1 xl:row-start-1"
              : "xl:col-span-3"
          }`}
        >
          {/* Unassigned day */}

          {hasUnassignedSchedule ? (
            <ScheduleEmptyState
              variant="no-schedule"
              title="Make this day your own"
              description="There is no recurring schedule assigned to this date. Choose an existing template or begin adding activities to build a routine that works for you."
              primaryAction={{
                label: "Choose a template",

                icon: LayoutTemplate,

                onClick: () =>
                  handleManagementAction(
                    "replace-template"
                  ),

                disabled:
                  !canOpenEditor,
              }}
              secondaryAction={{
                label: "Add an activity",

                icon: CalendarPlus,

                onClick: () =>
                  handleManagementAction(
                    "add-activity"
                  ),

                disabled:
                  !canOpenEditor,
              }}
            />
          ) : isEmpty ? (
            <ScheduleEmptyState
              variant="no-activities"
              icon={CalendarPlus}
              compact
              title="A little room in your day"
              description={
                daily.isFinalized
                  ? "No activities were recorded for this finalized day."
                  : "There are no activities scheduled for this date."
              }
              primaryAction={
                canOpenEditor
                  ? {
                      label: "Add an activity",

                      icon: CalendarPlus,

                      onClick: () =>
                        handleManagementAction(
                          "add-activity"
                        ),
                    }
                  : undefined
              }
            />
          ) : (
            <DailyTimeline
              daily={daily}
              onActivityAction={
                canOpenEditor
                  ? handleActivityAction
                  : undefined
              }
            />
          )}

          {/* Persistent daily notes */}

          <DailyScheduleNotes
            daily={daily}
          />
        </div>
      </div>

      {/* --------------------------------------------------
          Structural editing forms

          Keep the editor mounted while reviewing a
          preview so its local form state is preserved.
      -------------------------------------------------- */}

      {editor && (
        <EditorModal
          open={!workflow.isOpen}
          busy={workflow.busy}
          onClose={handleCloseEditor}
        >
          {editor.type === "add-activity" && (
            <ScheduleActivityEditor
              sortOrder={nextSortOrder}
              submitting={
                workflow.previewing
              }
              onSubmit={
                handleActivitySubmit
              }
              onCancel={
                handleCloseEditor
              }
            />
          )}

          {editor.type === "edit-activity" && (
            <ScheduleActivityEditor
              activity={
                editor.activity
              }
              submitting={
                workflow.previewing
              }
              onSubmit={
                handleActivitySubmit
              }
              onCancel={
                handleCloseEditor
              }
            />
          )}

          {editor.type === "replace-template" && (
            <ScheduleTemplatePicker
              templates={templates}
              currentTemplateId={
                schedule.templateId ?? null
              }
              submitting={
                workflow.previewing
              }
              onSelect={
                handleTemplateSelect
              }
              onCancel={
                handleCloseEditor
              }
            />
          )}

          {editor.type === "confirm-operation" && (
            <OperationConfirmation
              title={editor.title}
              description={
                editor.description
              }
              submitting={
                workflow.previewing
              }
              onContinue={() =>
                handleGeneratePreview(
                  editor.operation
                )
              }
              onCancel={
                handleCloseEditor
              }
            />
          )}
        </EditorModal>
      )}

      {/* --------------------------------------------------
          Structural preview

          Returning to editing closes only the preview.

          Closing the complete session also discards the
          editor state.
      -------------------------------------------------- */}

      <ScheduleEditPreviewDialog
        workflow={workflow}
        onBack={
          editor
            ? () => {
                /*
                 * The preview dialog closes the
                 * workflow before calling this
                 * callback.
                 *
                 * Retaining editor state causes
                 * the editor modal to reopen.
                 */
              }
            : undefined
        }
        onClose={() => {
          setEditor(null);
        }}
      />
    </div>
  );
}