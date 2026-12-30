"use client";

import {
  useId,
  useState,
} from "react";

import {
  LoaderCircle,
  Save,
  X,
} from "lucide-react";

import {
  useConfirmation,
} from "@/components/shared/ConfirmationProvider";

import {
  useUnsavedDraftProtection,
} from "@/hooks/useUnsavedDraftProtection";

import {
  useScrollToSection,
} from "@/hooks/useScrollToSection";

import {
  generateId,
} from "@/lib/utils/id";

import {
  SCHEDULE_LIMITS,
} from "@/config/schedule";

import TemplateAppearancePicker from "@/features/schedule/components/templates/TemplateAppearancePicker";

import type {
  SharedScheduleTemplateContent,
} from "@/lib/validation/relationship/projections/schedule";

import {
  createCollaborativeRequest,
  type CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import {
  createScheduleTemplateDraft,
} from "../../client/collaboration/scheduleTemplatePayload";

import {
  createTemplateFormDraft,
  validateTemplateFormDraft,
  type ScheduleTemplateFormDraft,
} from "../../client/collaboration/scheduleTemplateForm";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import {
  useCollaborativeSubmissionGuard,
} from "../../hooks/useCollaborativeSubmissionGuard";

interface Props {
  mutation: CollaborativeMutationController;
  target: CollaborativeMutationTarget;
  template: SharedScheduleTemplateContent;
  disabled: boolean;
  onClose: () => void;
}

const INPUT_CLASS_NAME =
  "w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-60";

export default function SharedScheduleTemplateEditor({
  mutation,
  target,
  template,
  disabled,
  onClose,
}: Props) {
  const confirm = useConfirmation();
  const id = useId();

  const [original] = useState(() => ({
    template: {
      ...createTemplateFormDraft(template),
      version: template.version,
    },
    targetFingerprint: JSON.stringify(target),
    metadataFingerprint: JSON.stringify(
      createTemplateFormDraft(template),
    ),
  }));

  const [draft, setDraft] =
    useState<ScheduleTemplateFormDraft>(() =>
      createTemplateFormDraft(template),
    );

  const [invalidColor, setInvalidColor] =
    useState(false);

  const { ref } = useScrollToSection<HTMLDivElement>(
    target.resource.resourceId,
    { scrollOnMount: true },
  );

  const validation = validateTemplateFormDraft(
    original.template,
    draft,
    invalidColor,
  );

  const dirty = validation.dirty;

  const stale =
    template.version !== original.template.version ||
    JSON.stringify(target) !== original.targetFingerprint ||
    JSON.stringify(createTemplateFormDraft(template)) !==
      original.metadataFingerprint;

  const versionExhausted =
    template.version >= Number.MAX_SAFE_INTEGER;

  const blocked =
    disabled ||
    mutation.busy ||
    mutation.uncertain ||
    stale ||
    versionExhausted;

  const payload =
    validation.success && validation.dirty
      ? validation.payload
      : null;

  const submissionFingerprint = JSON.stringify({
    target,
    version: template.version,
    metadata: createTemplateFormDraft(template),
    payload,
    invalidColor,
  });

  const validateSubmission =
    useCollaborativeSubmissionGuard(
      !disabled &&
        !mutation.uncertain &&
        !stale &&
        !versionExhausted &&
        payload !== null,
      submissionFingerprint,
    );

  const { canLeave } = useUnsavedDraftProtection({
    dirty,
    saving: mutation.busy,
    isSubmissionLocked: mutation.isLocked,
    description:
      "Your collaborative template changes have not been saved.",
  });

  function updateDraft(
    changes: Partial<ScheduleTemplateFormDraft>,
  ) {
    if (blocked || mutation.isLocked()) return;

    setDraft((current) => ({
      ...current,
      ...changes,
    }));

    mutation.clearError();
  }

  async function close() {
    if (await canLeave()) {
      onClose();
    }
  }

  async function save() {
    if (
      blocked ||
      mutation.isLocked() ||
      payload === null
    ) {
      return;
    }

    const request = createCollaborativeRequest(
      target,
      createScheduleTemplateDraft(payload),
      generateId(),
    );

    const result = await mutation.execute(
      request,
      "Template details saved.",
      () =>
        confirm({
          title: "Update shared template details?",
          description:
            "These changes will update the resource owner's reusable schedule template. Existing activities and the template type will remain unchanged.",
          confirmLabel: "Save template",
          cancelLabel: "Keep editing",
        }),
      () =>
        validateSubmission(submissionFingerprint),
    );

    if (result !== null) {
      onClose();
    }
  }

  return (
    <div
      ref={ref}
      tabIndex={-1}
      className="min-w-0 space-y-4 rounded-xl border border-primary/20 bg-surface-secondary p-4 outline-none"
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-foreground">
            Edit template details
          </h4>

          {dirty && (
            <span
              role="status"
              className="badge text-warning"
            >
              Unsaved changes
            </span>
          )}
        </div>

        <p className="text-sm leading-relaxed text-muted">
          Update the name, description, color and icon of
          this shared template. The owner will be notified
          when changes are saved.
        </p>

        <p className="text-xs text-muted">
          Template type and activities are not editable
          from this form.
        </p>
      </div>

      {stale && (
        <p
          role="alert"
          className="rounded-lg border border-warning/20 bg-warning/5 p-3 text-sm text-warning"
        >
          This template or its permissions have changed.
          Close and reopen the editor before making
          changes.
        </p>
      )}

      {versionExhausted && (
        <p
          role="alert"
          className="rounded-lg border border-warning/20 bg-warning/5 p-3 text-sm text-warning"
        >
          The template version limit has been reached.
          This template cannot be modified.
        </p>
      )}

      {mutation.uncertain && (
        <p
          role="alert"
          className="rounded-lg border border-warning/20 bg-warning/5 p-3 text-sm text-warning"
        >
          The outcome of your previous submission could
          not be confirmed. Review the refreshed template
          before attempting another change.
        </p>
      )}

      <fieldset
        disabled={blocked}
        className="min-w-0 space-y-4"
      >
        <div className="space-y-2">
          <label
            htmlFor={`${id}-name`}
            className="block text-sm font-medium text-foreground"
          >
            Template name
          </label>

          <input
            id={`${id}-name`}
            type="text"
            required
            value={draft.name}
            maxLength={SCHEDULE_LIMITS.templateName}
            aria-invalid={!draft.name.trim()}
            onChange={(event) =>
              updateDraft({
                name: event.target.value,
              })
            }
            className={INPUT_CLASS_NAME}
          />

          <p className="text-xs text-muted">
            {draft.name.length} / {SCHEDULE_LIMITS.templateName}
          </p>
        </div>

        <div className="space-y-2">
          <label
            htmlFor={`${id}-description`}
            className="block text-sm font-medium text-foreground"
          >
            Description
            <span className="ml-2 text-xs font-normal text-muted">
              Optional
            </span>
          </label>

          <textarea
            id={`${id}-description`}
            value={draft.description}
            maxLength={SCHEDULE_LIMITS.templateDescription}
            rows={4}
            onChange={(event) =>
              updateDraft({
                description: event.target.value,
              })
            }
            className={`${INPUT_CLASS_NAME} resize-y`}
          />

          <p className="text-xs text-muted">
            {draft.description.length} / {SCHEDULE_LIMITS.templateDescription}
          </p>
        </div>

        <TemplateAppearancePicker
          color={draft.color}
          icon={draft.icon}
          disabled={blocked}
          onInvalidColorChange={setInvalidColor}
          onColorChange={(color) =>
            updateDraft({ color })
          }
          onIconChange={(icon) =>
            updateDraft({ icon })
          }
        />
      </fieldset>

      {!validation.success && (
        <div
          role="alert"
          className="space-y-1 rounded-lg border border-danger/20 bg-danger/5 p-3 text-sm text-danger"
        >
          {validation.errors.map((error, index) => (
            <p key={`${index}-${error}`}>
              {error}
            </p>
          ))}
        </div>
      )}

      {mutation.error && (
        <p
          role="alert"
          className="rounded-lg border border-danger/20 bg-danger/5 p-3 text-sm text-danger"
        >
          {mutation.error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          className="button-secondary"
          disabled={mutation.busy}
          onClick={() => {
            void close();
          }}
        >
          <X size={16} aria-hidden="true" />
          Close
        </button>

        <button
          type="button"
          className="button-primary"
          disabled={blocked || payload === null}
          onClick={() => {
            void save();
          }}
        >
          {mutation.busy ? (
            <LoaderCircle
              size={16}
              className="motion-safe:animate-spin"
              aria-hidden="true"
            />
          ) : (
            <Save size={16} aria-hidden="true" />
          )}

          {mutation.busy
            ? "Saving..."
            : "Save template"}
        </button>
      </div>
    </div>
  );
}
