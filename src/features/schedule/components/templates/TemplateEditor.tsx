"use client";

import ScrollSection from "@/components/shared/ScrollSection";

import { useConfirmation } from "@/components/shared/ConfirmationProvider";
import { useRegisterNavigationGuard } from "@/hooks/useNavigationGuard";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  AlertCircle,
  ArrowLeft,
  Check,
  LoaderCircle,
  Save,
  ShieldCheck,
} from "lucide-react";

import type {
  EntityId,
} from "@/types/common";

import type {
  CreateScheduleActivityInput,
  CreateScheduleTemplateInput,
  ScheduleTemplate,
} from "@/types/schedule";

import {
  useTemplateDraft,
} from "@/features/schedule/hooks/useTemplateDraft";

import TemplateDetailsForm from "./TemplateDetailsForm";
import TemplateAppearancePicker from "./TemplateAppearancePicker";
import TemplateActivityList from "./TemplateActivityList";
import TemplatePreview from "./TemplatePreview";

import ScheduleActivityEditor from "../editing/ScheduleActivityEditor";

/* =========================================================
   Component types
========================================================= */

interface TemplateEditorProps {
  template?: ScheduleTemplate;

  saving?: boolean;

  onSave: (
    input: CreateScheduleTemplateInput
  ) => Promise<void>;

  onCancel: () => void;
}

type ActivityEditorState =
  | {
      mode: "add";
    }
  | {
      mode: "edit";
      activityId: EntityId;
    }
  | null;

/* =========================================================
   Error handling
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
   Template editor
========================================================= */

export default function TemplateEditor({
  template,
  saving = false,
  onSave,
  onCancel,
}: TemplateEditorProps) {
  const {
    draft,
    errors,
    isDirty,
    statistics,
    canAddActivity,
    maximumActivities,
    setName,
    setDescription,
    setType,
    setColor,
    setIcon,
    addActivity,
    updateActivity,
    removeActivity,
    duplicateActivity,
    moveActivity,
    validate,
  } = useTemplateDraft(template);

  const [activityEditor, setActivityEditor] =
    useState<ActivityEditorState>(null);

  const [saveError, setSaveError] =
    useState<string | null>(null);

  const [activityError, setActivityError] =
    useState<string | null>(null);

  const [submitting, setSubmitting] =
    useState(false);

  const [invalidColor, setInvalidColor] = useState(false);

  const submissionLock = useRef(false);


  const busy = saving || submitting;
  const confirm = useConfirmation();

  const protectedDraft =
    isDirty || invalidColor || Boolean(activityEditor);

  async function canLeave(): Promise<boolean> {
    if (busy || submissionLock.current) return false;
    if (!protectedDraft) return true;

    return confirm({
      title: "Discard template changes?",
      description:
        "Your unsaved template and activity changes will be lost.",
      confirmLabel: "Discard changes",
      cancelLabel: "Keep editing",
      tone: "danger",
    });
  }

  useRegisterNavigationGuard(
    protectedDraft || busy,
    canLeave,
    () => !busy && !submissionLock.current
  );

  const editing = Boolean(template);

  const selectedActivity =
    activityEditor?.mode === "edit"
      ? draft.activities.find(
          (activity) =>
            activity.id === activityEditor.activityId
        )
      : undefined;

  /* -------------------------------------------------------
     Protect against accidental browser navigation
  ------------------------------------------------------- */

  useEffect(() => {
    if (!isDirty && !invalidColor && !activityEditor && !busy) {
      return;
    }

    function handleBeforeUnload(
      event: BeforeUnloadEvent
    ) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener(
      "beforeunload",
      handleBeforeUnload
    );

    return () => {
      window.removeEventListener(
        "beforeunload",
        handleBeforeUnload
      );
    };
  }, [isDirty, invalidColor, activityEditor, busy]);

  /* -------------------------------------------------------
     Scroll to activity editor
  ------------------------------------------------------- */


  /* -------------------------------------------------------
     Cancel template editing
  ------------------------------------------------------- */

  async function handleCancel(): Promise<void> {
    if (await canLeave()) onCancel();
  }

  /* -------------------------------------------------------
     Open activity creation
  ------------------------------------------------------- */

  function handleAddActivity(): void {
    if (busy || !canAddActivity || activityEditor) {
      return;
    }

    setActivityError(null);

    setActivityEditor({
      mode: "add",
    });
  }

  /* -------------------------------------------------------
     Open activity editing
  ------------------------------------------------------- */

  function handleEditActivity(
    activityId: EntityId
  ): void {
    if (busy || activityEditor) {
      return;
    }

    setActivityError(null);

    setActivityEditor({
      mode: "edit",
      activityId,
    });
  }

  /* -------------------------------------------------------
     Save activity into local draft
  ------------------------------------------------------- */

  function handleActivitySubmit(
    input: CreateScheduleActivityInput
  ): void {
    if (busy || !activityEditor) {
      return;
    }

    setActivityError(null);

    try {
      if (activityEditor.mode === "add") {
        addActivity(input);
      } else {
        updateActivity(
          activityEditor.activityId,
          input
        );
      }

      setActivityEditor(null);
    } catch (error) {
      setActivityError(
        getErrorMessage(
          error,
          "Unable to save this activity."
        )
      );
    }
  }

  /* -------------------------------------------------------
     Cancel activity editing
  ------------------------------------------------------- */

  async function handleActivityCancel(): Promise<void> {
    if (busy) {
      return;
    }

    if (
      !(await confirm({
        title: "Discard activity changes?",
        description: "Your current activity changes will not be saved.",
        confirmLabel: "Discard changes",
        cancelLabel: "Keep editing",
        tone: "danger",
      }))
    ) {
      return;
    }

    setActivityEditor(null);
    setActivityError(null);
  }

  /* -------------------------------------------------------
     Duplicate activity
  ------------------------------------------------------- */

  function handleDuplicateActivity(
    activityId: EntityId
  ): void {
    if (busy || activityEditor) {
      return;
    }

    setActivityError(null);

    try {
      duplicateActivity(activityId);
    } catch (error) {
      setActivityError(
        getErrorMessage(
          error,
          "Unable to duplicate this activity."
        )
      );
    }
  }

  /* -------------------------------------------------------
     Remove activity
  ------------------------------------------------------- */

  async function handleRemoveActivity(
    activityId: EntityId
  ): Promise<void> {
    if (busy || activityEditor) {
      return;
    }

    const activity = draft.activities.find(
      (item) => item.id === activityId
    );

    if (!activity) {
      return;
    }

    const confirmed = await confirm({
      title: "Remove activity?",
      description: `Remove "${activity.title}" from this template?`,
      confirmLabel: "Remove activity",
      cancelLabel: "Keep activity",
      tone: "danger",
    });

    if (!confirmed) {
      return;
    }

    removeActivity(activityId);
    setActivityError(null);
  }

  /* -------------------------------------------------------
     Save complete template
  ------------------------------------------------------- */

  async function handleSave(): Promise<void> {
    if (invalidColor) {
      return;
    }

    if (
      busy ||
      submissionLock.current ||
      activityEditor
    ) {
      return;
    }

    setSaveError(null);

    const result = validate();

    if (!result.valid) {
      setSaveError(
        "Please review the highlighted fields before saving your template."
      );

      window.scrollTo({
        top: 0,
        behavior: "instant",
      });

      return;
    }

    submissionLock.current = true;
    setSubmitting(true);

    try {
      await onSave(result.input);
    } catch (error) {
      setSaveError(
        getErrorMessage(
          error,
          "Unable to save your template. Please try again."
        )
      );
    } finally {
      submissionLock.current = false;
      setSubmitting(false);
    }
  }

  /* -------------------------------------------------------
     Render editor
  ------------------------------------------------------- */

  return (
    <div className="min-w-0 space-y-6">

      {/* Editor header */}

      <header className="space-y-5">

        <button
          type="button"
          disabled={busy}
          onClick={handleCancel}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg text-sm font-medium text-muted transition-colors hover:text-primary disabled:opacity-50"
        >
          <ArrowLeft
            size={17}
            aria-hidden="true"
          />

          Back to template library
        </button>

        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {editing
                ? "Edit template"
                : "Create a template"}
            </h2>

            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
              {editing
                ? "Refine your routine. Templates used by assignments or overrides allow appearance and text changes, but activity and type changes require a separate routine or recurring schedule edit."
                : "Design a reusable routine that supports your goals and everyday life."}
            </p>
          </div>

          <button
            type="button"
            disabled={busy || invalidColor || Boolean(activityEditor)}
            onClick={() => {
              void handleSave();
            }}
            className="button-primary w-full shrink-0 sm:w-auto"
          >
            {busy ? (
              <LoaderCircle
                size={18}
                className="motion-safe:animate-spin"
                aria-hidden="true"
              />
            ) : (
              <Save
                size={18}
                aria-hidden="true"
              />
            )}

            {busy
              ? "Saving template..."
              : "Save template"}
          </button>
        </div>

        {/* Draft status */}

        <div
          role="status"
          className="flex flex-wrap items-center gap-2 text-xs text-muted"
        >
          {busy ? (
            <>
              <LoaderCircle
                size={14}
                className="motion-safe:animate-spin"
                aria-hidden="true"
              />

              Saving your routine
            </>
          ) : isDirty || activityEditor ? (
            <>
              <span className="size-2 rounded-full bg-warning" />

              Unsaved changes
            </>
          ) : (
            <>
              <Check
                size={15}
                className="text-success"
                aria-hidden="true"
              />

              {editing
                ? "No unsaved changes"
                : "New template draft"}
            </>
          )}
        </div>
      </header>

      {/* Save and validation errors */}

      {(saveError ||
        errors.general ||
        errors.color ||
        errors.icon) && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-danger/20 bg-danger/5 p-4 text-sm text-danger"
        >
          <AlertCircle
            size={19}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />

          <p>
            {saveError ||
              errors.general ||
              errors.color ||
              errors.icon}
          </p>
        </div>
      )}

      {/* Editor workspace */}

      <div className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">

        {/* Main editing column */}

        <div className="min-w-0 space-y-6">

          <TemplateDetailsForm
            name={draft.name}
            description={draft.description}
            type={draft.type}
            disabled={busy}
            errors={errors}
            onNameChange={setName}
            onDescriptionChange={setDescription}
            onTypeChange={setType}
          />

          <TemplateAppearancePicker
            color={draft.color}
            icon={draft.icon}
            disabled={busy}
            onColorChange={setColor}
            onInvalidColorChange={setInvalidColor}
            onIconChange={setIcon}
          />

          <TemplateActivityList
            activities={draft.activities}
            maximumActivities={maximumActivities}
            plannedMinutes={statistics.plannedMinutes}
            disabled={
              busy || Boolean(activityEditor)
            }
            error={
              errors.activities ??
              (!activityEditor
                ? activityError ?? undefined
                : undefined)
            }
            onAdd={handleAddActivity}
            onEdit={handleEditActivity}
            onDuplicate={handleDuplicateActivity}
            onRemove={handleRemoveActivity}
            onMove={moveActivity}
          />

          {/* Inline activity editor */}

          {activityEditor && (
            <ScrollSection
              trigger={true}
              className="min-w-0 space-y-4"
            >
              {activityError && (
                <div
                  role="alert"
                  className="flex items-start gap-3 rounded-xl border border-danger/20 bg-danger/5 p-4 text-sm text-danger"
                >
                  <AlertCircle
                    size={18}
                    className="shrink-0"
                    aria-hidden="true"
                  />

                  <p>{activityError}</p>
                </div>
              )}

              <ScheduleActivityEditor
                key={
                  activityEditor.mode === "edit"
                    ? activityEditor.activityId
                    : "new-activity"
                }
                context="template"
                activity={selectedActivity}
                sortOrder={draft.activities.length}
                submitting={busy}
                onSubmit={handleActivitySubmit}
                onCancel={handleActivityCancel}
              />
            </ScrollSection>
          )}
        </div>

        {/* Preview sidebar */}

        <aside className="min-w-0 space-y-5 xl:sticky xl:top-24">
          <TemplatePreview
            name={draft.name}
            description={draft.description}
            type={draft.type}
            color={draft.color}
            icon={draft.icon}
            activityCount={statistics.activityCount}
            requiredActivityCount={
              statistics.requiredActivityCount
            }
            optionalActivityCount={
              statistics.optionalActivityCount
            }
            plannedMinutes={statistics.plannedMinutes}
          />

          <section className="rounded-2xl border border-border bg-surface p-5">
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <ShieldCheck
                  size={20}
                  aria-hidden="true"
                />
              </div>

              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-foreground">
                  Your draft
                </h3>

                <p className="mt-2 text-xs leading-relaxed text-muted">
                  Changes remain local until you save
                  your template. You can experiment
                  with activities, colors and routines
                  before committing your changes.
                </p>
              </div>
            </div>
          </section>
        </aside>
      </div>

      {/* Editor footer */}

      <footer className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            {activityEditor
              ? "Finish editing your activity"
              : "Ready to save your routine?"}
          </p>

          <p className="mt-1 text-xs leading-relaxed text-muted">
            {activityEditor
              ? "Save or cancel the activity before saving your template."
              : "Your template will be available in your library."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={handleCancel}
            className="button-secondary flex-1 sm:flex-none"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={busy || invalidColor || Boolean(activityEditor)}
            onClick={() => {
              void handleSave();
            }}
            className="button-primary flex-1 sm:flex-none"
          >
            {busy ? (
              <LoaderCircle
                size={17}
                className="motion-safe:animate-spin"
                aria-hidden="true"
              />
            ) : (
              <Save
                size={17}
                aria-hidden="true"
              />
            )}

            {busy ? "Saving..." : "Save template"}
          </button>
        </div>
      </footer>
    </div>
  );
}