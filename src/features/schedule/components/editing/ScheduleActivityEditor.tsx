"use client";

import {
  useId,
  useState,
} from "react";

import type {
  FormEvent,
  ReactNode,
} from "react";

import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  Check,
  Clock,
  LoaderCircle,
  Palette,
  Settings2,
  Sparkles,
  Type,
  X,
} from "lucide-react";

import type {
  CreateScheduleActivityInput,
  ScheduleActivity,
  ScheduleActivityTiming,
  ScheduleCategoryId,
  ScheduleColorId,
  ScheduleIconId,
  ScheduleTimingMode,
} from "@/types/schedule";

import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_COLORS,
  ACTIVITY_ICONS,
  ACTIVITY_TIMING_MODES,
  getActivityColorAppearance,
  getActivityCategoryLabel,
} from "@/features/schedule/utils/activityAppearance";

/* =========================================================
   Component types
========================================================= */

interface ScheduleActivityEditorProps {
  activity?: ScheduleActivity;

  sortOrder?: number;

  submitting?: boolean;

  context?: "daily" | "template";

  onSubmit: (
    input: CreateScheduleActivityInput
  ) => void | Promise<void>;

  onCancel: () => void;
}

type ActivityPriority =
  ScheduleActivity["priority"];

interface ActivityEditorDraft {
  title: string;

  description: string;

  category: ScheduleCategoryId;

  color: ScheduleColorId;

  icon: ScheduleIconId;

  timingMode: ScheduleTimingMode;

  startTime: string;

  endTime: string;

  durationMinutes: string;

  endsNextDay: boolean;

  priority: ActivityPriority;

  optional: boolean;

  notes: string;
}

type EditorErrors = Partial<
  Record<
    keyof ActivityEditorDraft | "form",
    string
  >
>;

/* =========================================================
   Shared field styles
========================================================= */

const INPUT_CLASS_NAME = `
  w-full rounded-xl border border-border
  bg-background px-4 py-3 text-sm
  text-foreground outline-none
  transition-colors
  placeholder:text-muted
  focus:border-primary
  focus:ring-2 focus:ring-primary/15
  disabled:cursor-not-allowed
  disabled:opacity-60
`;

const LABEL_CLASS_NAME = `
  block text-sm font-medium text-foreground
`;

const HELP_CLASS_NAME = `
  text-xs leading-relaxed text-muted
`;

/* =========================================================
   Initial editor values
========================================================= */

function createInitialDraft(
  activity?: ScheduleActivity
): ActivityEditorDraft {
  return {
    title: activity?.title ?? "",

    description: activity?.description ?? "",

    category: activity?.category ?? "routine",

    color: activity?.color ?? "emerald",

    icon: activity?.icon ?? "calendar",

    timingMode:
      activity?.timing.mode ?? "fixed",

    startTime:
      activity?.timing.startTime ?? "09:00",

    endTime:
      activity?.timing.endTime ?? "10:00",

    durationMinutes:
      activity?.timing.durationMinutes !== undefined
        ? String(
            activity.timing.durationMinutes
          )
        : "",

    endsNextDay:
      activity?.timing.endsNextDay ?? false,

    priority:
      activity?.priority ?? "medium",

    optional:
      activity?.optional ?? false,

    notes:
      activity?.notes ?? "",
  };
}

/* =========================================================
   Time utilities
========================================================= */

function isValidTime(
  value: string
): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(
    value
  );
}

function timeToMinutes(
  value: string
): number {
  const [hours, minutes] =
    value.split(":").map(Number);

  return hours * 60 + minutes;
}

function calculateFixedDuration(
  startTime: string,
  endTime: string,
  endsNextDay: boolean
): number | null {
  if (
    !isValidTime(startTime) ||
    !isValidTime(endTime)
  ) {
    return null;
  }

  const start =
    timeToMinutes(startTime);

  const end =
    timeToMinutes(endTime) +
    (endsNextDay ? 1440 : 0);

  const duration = end - start;

  return duration > 0 &&
    duration <= 1440
    ? duration
    : null;
}

function formatDuration(
  minutes: number
): string {
  const hours =
    Math.floor(minutes / 60);

  const remainingMinutes =
    minutes % 60;

  if (hours === 0) {
    return `${remainingMinutes}m`;
  }

  if (remainingMinutes === 0) {
    return `${hours}h`;
  }

  return `${hours}h ${remainingMinutes}m`;
}

/* =========================================================
   Form validation

   Local validation provides immediate feedback.

   Backend schemas and editing services remain
   authoritative.
========================================================= */

function validateDraft(
  draft: ActivityEditorDraft
): EditorErrors {
  const errors: EditorErrors = {};

  if (!draft.title.trim()) {
    errors.title =
      "Enter a title for this activity.";
  }

  if (draft.timingMode === "fixed") {
    if (!isValidTime(draft.startTime)) {
      errors.startTime =
        "Enter a valid start time.";
    }

    if (!isValidTime(draft.endTime)) {
      errors.endTime =
        "Enter a valid end time.";
    }

    if (
      !errors.startTime &&
      !errors.endTime &&
      calculateFixedDuration(
        draft.startTime,
        draft.endTime,
        draft.endsNextDay
      ) === null
    ) {
      errors.endTime =
        "The end time must follow the start time. Enable overnight timing if the activity ends tomorrow.";
    }
  }

  if (
    draft.timingMode === "flexible" &&
    draft.durationMinutes.trim()
  ) {
    const duration = Number(
      draft.durationMinutes
    );

    if (
      !Number.isInteger(duration) ||
      duration < 1 ||
      duration > 1440
    ) {
      errors.durationMinutes =
        "Enter a duration between 1 and 1440 minutes.";
    }
  }

  return errors;
}

/* =========================================================
   Build activity timing
========================================================= */

function buildActivityTiming(
  draft: ActivityEditorDraft
): ScheduleActivityTiming {
  switch (draft.timingMode) {
    case "fixed": {
      const duration =
        calculateFixedDuration(
          draft.startTime,
          draft.endTime,
          draft.endsNextDay
        );

      if (duration === null) {
        throw new Error(
          "The activity timing is invalid."
        );
      }

      return {
        mode: "fixed",

        startTime:
          draft.startTime as NonNullable<
            ScheduleActivityTiming["startTime"]
          >,

        endTime:
          draft.endTime as NonNullable<
            ScheduleActivityTiming["endTime"]
          >,

        durationMinutes: duration,

        endsNextDay: draft.endsNextDay,
      };
    }

    case "flexible":
      return {
        mode: "flexible",

        ...(draft.durationMinutes.trim()
          ? {
              durationMinutes: Number(
                draft.durationMinutes
              ),
            }
          : {}),
      };

    case "all-day":
      return {
        mode: "all-day",
      };
  }
}

/* =========================================================
   Form section
========================================================= */

interface EditorSectionProps {
  title: string;

  description?: string;

  icon: typeof Type;

  children: ReactNode;
}

function EditorSection({
  title,
  description,
  icon: Icon,
  children,
}: EditorSectionProps) {
  return (
    <section className="space-y-5 rounded-2xl border border-border bg-surface p-4 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icon
            size={19}
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0">
          <h3 className="font-semibold text-foreground">
            {title}
          </h3>

          {description && (
            <p className="mt-1 text-sm leading-relaxed text-muted">
              {description}
            </p>
          )}
        </div>
      </div>

      {children}
    </section>
  );
}

/* =========================================================
   Field error
========================================================= */

function FieldError({
  message,
}: {
  message?: string;
}) {
  if (!message) {
    return null;
  }

  return (
    <p
      role="alert"
      className="mt-2 flex items-start gap-1.5 text-xs text-danger"
    >
      <AlertCircle
        size={14}
        className="mt-0.5 shrink-0"
        aria-hidden="true"
      />

      {message}
    </p>
  );
}

/* =========================================================
   Activity appearance preview
========================================================= */

function ActivityAppearancePreview({
  draft,
}: {
  draft: ActivityEditorDraft;
}) {
  const Icon = (ACTIVITY_ICONS[draft.icon] ?? ACTIVITY_ICONS.activity).icon;

  const appearance =
    getActivityColorAppearance(
      draft.color
    );

  const duration =
    draft.timingMode === "fixed"
      ? calculateFixedDuration(
          draft.startTime,
          draft.endTime,
          draft.endsNextDay
        )
      : draft.timingMode === "flexible" &&
          draft.durationMinutes.trim()
        ? Number(draft.durationMinutes)
        : null;

  const timingLabel =
    draft.timingMode === "fixed"
      ? `${draft.startTime} – ${draft.endTime}${
          draft.endsNextDay
            ? " (+1 day)"
            : ""
        }`
      : draft.timingMode === "flexible"
        ? "Flexible timing"
        : "All-day activity";

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted">
        <Sparkles
          size={14}
          aria-hidden="true"
        />

        Live preview
      </div>

      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-start gap-4">
          <div
            className={`flex size-12 shrink-0 items-center justify-center rounded-xl ${appearance.background} ${appearance.foreground}`}
          >
            <Icon
              size={23}
              aria-hidden="true"
            />
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-muted">
              {getActivityCategoryLabel(
                draft.category
              )}
            </p>

            <h4 className="mt-1 break-words font-semibold text-foreground">
              {draft.title.trim() ||
                "Your activity title"}
            </h4>

            {draft.description.trim() && (
              <p className="mt-2 break-words text-sm leading-relaxed text-muted">
                {draft.description}
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Clock
                  size={13}
                  aria-hidden="true"
                />

                {timingLabel}
              </span>

              {duration !== null &&
                Number.isFinite(duration) &&
                duration > 0 && (
                  <span>
                    {formatDuration(duration)}
                  </span>
                )}

              <span className="capitalize">
                {draft.priority} priority
              </span>

              {draft.optional && (
                <span className="rounded-full bg-surface-secondary px-2 py-1">
                  Optional
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   Public activity editor
========================================================= */

export default function ScheduleActivityEditor(
  props: ScheduleActivityEditorProps
) {
  return (
    <ActivityEditorForm
      key={props.activity?.id ?? "new-activity"}
      {...props}
    />
  );
}

/* =========================================================
   Activity editor form
========================================================= */

function ActivityEditorForm({
  activity,
  sortOrder = 0,
  submitting = false,
  context = "daily",
  onSubmit,
  onCancel,
}: ScheduleActivityEditorProps) {
  const id = useId();

  const [draft, setDraft] =
    useState<ActivityEditorDraft>(
      () => createInitialDraft(activity)
    );

  const [errors, setErrors] =
    useState<EditorErrors>({});

  const [saving, setSaving] =
    useState(false);

  const busy =
    saving || submitting;

  const isEditing = Boolean(activity);
  const isTemplateContext = context === "template";
  const submitLabel = isTemplateContext
    ? isEditing ? "Save activity" : "Add activity"
    : "Review changes";
  const submittingLabel = isTemplateContext
    ? "Saving activity"
    : "Preparing preview";

  const fixedDuration =
    calculateFixedDuration(
      draft.startTime,
      draft.endTime,
      draft.endsNextDay
    );

  /* -------------------------------------------------------
     Update an individual form field
  ------------------------------------------------------- */

  function updateField<
    K extends keyof ActivityEditorDraft
  >(
    field: K,
    value: ActivityEditorDraft[K]
  ): void {
    setDraft((previous) => ({
      ...previous,
      [field]: value,
    }));

    setErrors((previous) => ({
      ...previous,
      [field]: undefined,
      form: undefined,
    }));
  }

  /* -------------------------------------------------------
     Submit activity information

     This prepares a structural editing request.
     It does not persist an activity.
  ------------------------------------------------------- */

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();

    if (busy) {
      return;
    }

    const validationErrors =
      validateDraft(draft);

    setErrors(validationErrors);

    if (
      Object.keys(validationErrors).length > 0
    ) {
      return;
    }

    setSaving(true);

    try {
      const input: CreateScheduleActivityInput = {
        title: draft.title.trim(),

        ...(draft.description.trim()
          ? {
              description:
                draft.description.trim(),
            }
          : {}),

        category: draft.category,

        color: draft.color,

        icon: draft.icon,

        timing:
          buildActivityTiming(draft),

        priority: draft.priority,

        optional: draft.optional,

        ...(draft.notes.trim()
          ? {
              notes: draft.notes.trim(),
            }
          : {}),

        sortOrder:
          activity?.sortOrder ?? sortOrder,

        ...(activity?.link && activity.link.feature !== "library"
          ? { link: activity.link }
          : {}),

        ...(activity?.reminder
          ? { reminder: activity.reminder }
          : {}),
      };

      await onSubmit(input);
    } catch (error) {
      setErrors({
        form:
          error instanceof Error
            ? error.message
            : "Unable to prepare the activity changes.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="min-w-0 space-y-6"
    >
      {/* Editor heading */}

      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            {isTemplateContext ? "Template activity" : "Schedule activity"}
          </p>

          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            {isEditing
              ? "Edit activity"
              : "Create an activity"}
          </h2>

          <p className="mt-2 text-sm leading-relaxed text-muted">
            {isTemplateContext
              ? isEditing
                ? "Refine this activity within your reusable routine."
                : "Add an activity to your reusable routine."
              : isEditing
                ? "Adjust this activity to better fit your day."
                : "Make time for something that matters to you."}
          </p>
        </div>

        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          aria-label="Close activity editor"
          className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border text-muted transition-colors hover:bg-surface-secondary hover:text-foreground disabled:opacity-50"
        >
          <X
            size={19}
            aria-hidden="true"
          />
        </button>
      </div>

      {/* Main editor layout */}

      <div className="grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          {/* Basic information */}

          <EditorSection
            title="Activity details"
            description="Give your activity a clear purpose."
            icon={Type}
          >
            <div className="space-y-2">
              <label
                htmlFor={`${id}-title`}
                className={LABEL_CLASS_NAME}
              >
                Activity title
                <span className="ml-1 text-danger">
                  *
                </span>
              </label>

              <input
                id={`${id}-title`}
                type="text"
                value={draft.title}
                onChange={(event) =>
                  updateField(
                    "title",
                    event.target.value
                  )
                }
                placeholder="e.g. Morning movement"
                disabled={busy}
                required
                aria-invalid={Boolean(
                  errors.title
                )}
                className={INPUT_CLASS_NAME}
              />

              <FieldError
                message={errors.title}
              />
            </div>

            <div className="space-y-2">
              <label
                htmlFor={`${id}-description`}
                className={LABEL_CLASS_NAME}
              >
                Description
              </label>

              <textarea
                id={`${id}-description`}
                value={draft.description}
                onChange={(event) =>
                  updateField(
                    "description",
                    event.target.value
                  )
                }
                placeholder="What is this activity about?"
                rows={3}
                disabled={busy}
                className={`${INPUT_CLASS_NAME} resize-y`}
              />
            </div>

            <div className="space-y-2">
              <label
                htmlFor={`${id}-category`}
                className={LABEL_CLASS_NAME}
              >
                Category
              </label>

              <select
                id={`${id}-category`}
                value={draft.category}
                onChange={(event) =>
                  updateField(
                    "category",
                    event.target.value as ScheduleCategoryId
                  )
                }
                disabled={busy}
                className={INPUT_CLASS_NAME}
              >
                {Object.entries(
                  ACTIVITY_CATEGORIES
                ).map(([categoryId, appearance]) => (
                  <option
                    key={categoryId}
                    value={categoryId}
                  >
                    {appearance.label}
                  </option>
                ))}
              </select>
            </div>
          </EditorSection>

          {/* Activity timing */}

          <EditorSection
            title="Timing"
            description="Decide when this activity fits into your day."
            icon={CalendarClock}
          >
            <fieldset
              disabled={busy}
              className="space-y-3"
            >
              <legend className={LABEL_CLASS_NAME}>
                Timing type
              </legend>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {Object.entries(
                  ACTIVITY_TIMING_MODES
                ).map(([mode, definition]) => {
                  const Icon =
                    definition.icon;

                  const selected =
                    draft.timingMode === mode;

                  return (
                    <label
                      key={mode}
                      className={`relative flex cursor-pointer flex-col gap-2 rounded-xl border p-4 transition-colors ${
                        selected
                          ? "border-primary bg-primary/5"
                          : "border-border bg-background hover:border-primary/40"
                      }`}
                    >
                      <input
                        type="radio"
                        name={`${id}-timing-mode`}
                        value={mode}
                        checked={selected}
                        onChange={() =>
                          updateField(
                            "timingMode",
                            mode as ScheduleTimingMode
                          )
                        }
                        className="sr-only"
                      />

                      <Icon
                        size={20}
                        className={
                          selected
                            ? "text-primary"
                            : "text-muted"
                        }
                        aria-hidden="true"
                      />

                      <span className="text-sm font-semibold text-foreground">
                        {definition.label}
                      </span>

                      <span className={HELP_CLASS_NAME}>
                        {definition.description}
                      </span>

                      {selected && (
                        <Check
                          size={15}
                          className="absolute right-3 top-3 text-primary"
                          aria-hidden="true"
                        />
                      )}
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {draft.timingMode === "fixed" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <label
                      htmlFor={`${id}-start`}
                      className={LABEL_CLASS_NAME}
                    >
                      Start time
                    </label>

                    <input
                      id={`${id}-start`}
                      type="time"
                      value={draft.startTime}
                      onChange={(event) =>
                        updateField(
                          "startTime",
                          event.target.value
                        )
                      }
                      disabled={busy}
                      className={INPUT_CLASS_NAME}
                    />

                    <FieldError
                      message={errors.startTime}
                    />
                  </div>

                  <div className="space-y-2">
                    <label
                      htmlFor={`${id}-end`}
                      className={LABEL_CLASS_NAME}
                    >
                      End time
                    </label>

                    <input
                      id={`${id}-end`}
                      type="time"
                      value={draft.endTime}
                      onChange={(event) =>
                        updateField(
                          "endTime",
                          event.target.value
                        )
                      }
                      disabled={busy}
                      className={INPUT_CLASS_NAME}
                    />

                    <FieldError
                      message={errors.endTime}
                    />
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background p-4">
                  <input
                    type="checkbox"
                    checked={draft.endsNextDay}
                    onChange={(event) =>
                      updateField(
                        "endsNextDay",
                        event.target.checked
                      )
                    }
                    disabled={busy}
                    className="mt-1 size-4 accent-primary"
                  />

                  <div>
                    <p className="text-sm font-medium text-foreground">
                      Ends the following day
                    </p>

                    <p className={`mt-1 ${HELP_CLASS_NAME}`}>
                      Useful for overnight activities
                      or routines that cross midnight.
                    </p>
                  </div>
                </label>

                {fixedDuration !== null && (
                  <div className="flex items-center justify-between rounded-xl bg-primary/5 px-4 py-3">
                    <span className="text-sm text-muted">
                      Planned duration
                    </span>

                    <span className="text-sm font-semibold text-primary">
                      {formatDuration(
                        fixedDuration
                      )}
                    </span>
                  </div>
                )}
              </div>
            )}

            {draft.timingMode === "flexible" && (
              <div className="space-y-2">
                <label
                  htmlFor={`${id}-duration`}
                  className={LABEL_CLASS_NAME}
                >
                  Planned duration (minutes)
                </label>

                <input
                  id={`${id}-duration`}
                  type="number"
                  min={1}
                  max={1440}
                  step={1}
                  value={draft.durationMinutes}
                  onChange={(event) =>
                    updateField(
                      "durationMinutes",
                      event.target.value
                    )
                  }
                  placeholder="e.g. 30"
                  disabled={busy}
                  className={INPUT_CLASS_NAME}
                />

                <p className={HELP_CLASS_NAME}>
                  Leave blank if you do not want
                  to assign a planned duration.
                </p>

                <FieldError
                  message={
                    errors.durationMinutes
                  }
                />
              </div>
            )}

            {draft.timingMode === "all-day" && (
              <p className="rounded-xl bg-surface-secondary p-4 text-sm leading-relaxed text-muted">
                This activity belongs to the entire
                day without a specific start or end
                time.
              </p>
            )}
          </EditorSection>

          {/* Activity appearance */}

          <EditorSection
            title="Appearance"
            description="Make your activity easy to recognize."
            icon={Palette}
          >
            <fieldset
              disabled={busy}
              className="space-y-3"
            >
              <legend className={LABEL_CLASS_NAME}>
                Activity color
              </legend>

              <div className="flex flex-wrap gap-2.5">
                {Object.entries(
                  ACTIVITY_COLORS
                ).map(([colorId, appearance]) => {
                  const selected =
                    draft.color === colorId;

                  return (
                    <label
                      key={colorId}
                      title={appearance.label}
                      className={`relative flex size-10 cursor-pointer items-center justify-center rounded-full border-2 transition-all ${
                        selected
                          ? "border-foreground"
                          : "border-transparent hover:border-border"
                      }`}
                    >
                      <input
                        type="radio"
                        name={`${id}-color`}
                        value={colorId}
                        checked={selected}
                        onChange={() =>
                          updateField(
                            "color",
                            colorId as ScheduleColorId
                          )
                        }
                        aria-label={
                          appearance.label
                        }
                        className="sr-only"
                      />

                      <span
                        style={{
                          backgroundColor:
                            appearance.hex,
                        }}
                        className="flex size-7 items-center justify-center rounded-full"
                      >
                        {selected && (
                          <Check
                            size={16}
                            className="text-white drop-shadow-sm"
                            aria-hidden="true"
                          />
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <fieldset
              disabled={busy}
              className="space-y-3"
            >
              <legend className={LABEL_CLASS_NAME}>
                Activity icon
              </legend>

              <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
                {Object.entries(
                  ACTIVITY_ICONS
                ).map(([iconId, definition]) => {
                  const Icon =
                    definition.icon;

                  const selected =
                    draft.icon === iconId;

                  return (
                    <label
                      key={iconId}
                      title={definition.label}
                      className={`relative flex aspect-square cursor-pointer items-center justify-center rounded-xl border transition-colors focus-within:ring-2 focus-within:ring-primary ${
                        selected
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-background text-muted hover:text-foreground"
                      }`}
                    >
                      <input
                        type="radio"
                        name={`${id}-icon`}
                        value={iconId}
                        checked={selected}
                        onChange={() =>
                          updateField(
                            "icon",
                            iconId as ScheduleIconId
                          )
                        }
                        aria-label={
                          definition.label
                        }
                        className="absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0"
                      />

                      <Icon
                        size={20}
                        aria-hidden="true"
                      />
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </EditorSection>

          {/* Additional preferences */}

          <EditorSection
            title="Activity preferences"
            description="Decide how this activity contributes to your routine."
            icon={Settings2}
          >
            <div className="space-y-2">
              <label
                htmlFor={`${id}-priority`}
                className={LABEL_CLASS_NAME}
              >
                Priority
              </label>

              <select
                id={`${id}-priority`}
                value={draft.priority}
                onChange={(event) =>
                  updateField(
                    "priority",
                    event.target.value as ActivityPriority
                  )
                }
                disabled={busy}
                className={INPUT_CLASS_NAME}
              >
                <option value="low">
                  Low
                </option>

                <option value="medium">
                  Medium
                </option>

                <option value="high">
                  High
                </option>
              </select>
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background p-4">
              <input
                type="checkbox"
                checked={draft.optional}
                onChange={(event) =>
                  updateField(
                    "optional",
                    event.target.checked
                  )
                }
                disabled={busy}
                className="mt-1 size-4 accent-primary"
              />

              <div>
                <p className="text-sm font-medium text-foreground">
                  Optional activity
                </p>

                <p className={`mt-1 ${HELP_CLASS_NAME}`}>
                  Optional activities are tracked
                  separately and do not reduce your
                  required activity completion score.
                </p>
              </div>
            </label>

            <div className="space-y-2">
              <label
                htmlFor={`${id}-notes`}
                className={LABEL_CLASS_NAME}
              >
                Instructions and reminders
              </label>

              <textarea
                id={`${id}-notes`}
                value={draft.notes}
                onChange={(event) =>
                  updateField(
                    "notes",
                    event.target.value
                  )
                }
                rows={4}
                disabled={busy}
                placeholder="Add instructions, preparation steps, or helpful information..."
                className={`${INPUT_CLASS_NAME} resize-y`}
              />

              <p className={HELP_CLASS_NAME}>
                These are activity instructions,
                not daily progress notes.
              </p>
            </div>
          </EditorSection>
        </div>

        {/* Live preview sidebar */}

        <aside className="min-w-0 space-y-4 lg:sticky lg:top-6">
          <ActivityAppearancePreview
            draft={draft}
          />

          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="flex items-start gap-3">
              <Sparkles
                size={18}
                className="mt-0.5 shrink-0 text-primary"
                aria-hidden="true"
              />

              <div>
                <p className="text-sm font-semibold text-foreground">
                  {isTemplateContext ? "Part of your routine" : "Your progress matters"}
                </p>

                <p className="mt-1 text-xs leading-relaxed text-muted">
                  {isTemplateContext
                    ? "This activity will become part of your template draft. Your changes will be stored when you save the complete template."
                    : "Before applying schedule changes, you will review how they affect your activities and any existing progress."}
                </p>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Submission errors */}

      {errors.form && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-danger/20 bg-danger/5 p-4 text-sm text-danger"
        >
          <AlertCircle
            size={18}
            className="shrink-0"
            aria-hidden="true"
          />

          {errors.form}
        </div>
      )}

      {/* Form actions */}

      <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="rounded-xl border border-border px-5 py-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary disabled:opacity-50"
        >
          Cancel
        </button>

        <button
          type="submit"
          disabled={busy}
          className="button-primary"
        >
          {busy ? (
            <>
              <LoaderCircle
                size={17}
                className="motion-safe:animate-spin"
                aria-hidden="true"
              />

              {submittingLabel}
            </>
          ) : (
            <>
              {submitLabel}

              {isTemplateContext ? (
                <Check size={17} aria-hidden="true" />
              ) : (
                <ArrowRight size={17} aria-hidden="true" />
              )}
            </>
          )}
        </button>
      </div>
    </form>
  );
}