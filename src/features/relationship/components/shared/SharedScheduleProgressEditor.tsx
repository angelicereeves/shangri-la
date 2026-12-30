"use client";

import {
  useId,
  useState,
} from "react";

import {
  Save,
  X,
  LoaderCircle,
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

import type {
  SharedScheduleActivityProgress,
} from "@/lib/validation/relationship/projections/schedule";

import {
  createCollaborativeRequest,
  type CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import {
  createScheduleProgressDraft,
  scheduleProgressPayloadSchema,
} from "../../client/collaboration/scheduleProgressPayload";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import {
  useCollaborativeSubmissionGuard,
} from "../../hooks/useCollaborativeSubmissionGuard";

const statuses = [
  { value: "pending", label: "Pending" },
  { value: "in-progress", label: "In progress" },
  { value: "partially-completed", label: "Partially completed" },
  { value: "completed", label: "Completed" },
  { value: "skipped", label: "Skipped" },
  { value: "cancelled", label: "Cancelled" },
] as const;

type ProgressStatus =
  (typeof statuses)[number]["value"];

interface Props {
  mutation: CollaborativeMutationController;
  target: CollaborativeMutationTarget;
  occurrenceId: string;
  progress: SharedScheduleActivityProgress;
  disabled: boolean;
  onClose: () => void;
}

export default function SharedScheduleProgressEditor({
  mutation,
  target,
  occurrenceId,
  progress,
  disabled,
  onClose,
}: Props) {
  const confirm = useConfirmation();

  const [original] = useState(() => ({
    status: progress.status,
    percentage: progress.completionPercentage,
    grantRevision: target.expectedGrantRevision,
    fingerprint: JSON.stringify(progress),
  }));

  const [status, setStatus] =
    useState<ProgressStatus>(progress.status);

  const [percentage, setPercentage] =
    useState(
      String(progress.completionPercentage ?? 50),
    );

  const statusId = useId();
  const percentageId = useId();

  const { ref } = useScrollToSection<HTMLDivElement>(
    occurrenceId,
    {
      scrollOnMount: true,
    },
  );

  const dirty =
    status !== original.status ||
    (
      status === "partially-completed" &&
      Number(percentage) !== original.percentage
    );

  const stale =
    original.fingerprint !== JSON.stringify(progress) ||
    original.grantRevision !== target.expectedGrantRevision;

  const blocked =
    disabled ||
    mutation.busy ||
    mutation.uncertain ||
    stale;

  const payload = scheduleProgressPayloadSchema.safeParse(
    status === "partially-completed"
      ? {
          occurrenceId,
          status,
          completionPercentage: Number(percentage),
        }
      : {
          occurrenceId,
          status,
        },
  );

  const submissionFingerprint = JSON.stringify({
    grantId: target.grantId,
    grantRevision: target.expectedGrantRevision,
    resource: target.resource,
    occurrenceId,
    progress,
    draft: payload.success ? payload.data : null,
  });

  const validateSubmission =
    useCollaborativeSubmissionGuard(
      !disabled &&
        !mutation.uncertain &&
        !stale &&
        dirty &&
        payload.success,
      submissionFingerprint,
    );

  const { canLeave } = useUnsavedDraftProtection({
    dirty,
    saving: mutation.busy,
    isSubmissionLocked: mutation.isLocked,
    description:
      "Your collaborative activity progress changes have not been saved.",
  });

  async function close() {
    if (await canLeave()) {
      onClose();
    }
  }

  async function save() {
    if (
      blocked ||
      mutation.isLocked() ||
      !dirty ||
      !payload.success
    ) {
      return;
    }

    const request = createCollaborativeRequest(
      target,
      createScheduleProgressDraft(payload.data),
      generateId(),
    );

    const requiresConfirmation =
      status === "cancelled" ||
      status === "pending";

    const result = await mutation.execute(
      request,
      "Activity progress saved.",
      requiresConfirmation
        ? () => confirm({
            title:
              status === "cancelled"
                ? "Cancel this shared activity?"
                : "Reset shared activity progress?",
            description:
              "This changes progress in the resource owner's schedule.",
            confirmLabel: "Confirm change",
            cancelLabel: "Keep editing",
            tone: "danger",
          })
        : undefined,
      () => validateSubmission(submissionFingerprint),
    );

    if (result !== null) {
      onClose();
    }
  }

  return (
    <div
      ref={ref}
      tabIndex={-1}
      className="space-y-4 rounded-xl border border-primary/20 bg-surface-secondary p-4 outline-none"
    >
      <div>
        <h5 className="font-semibold">
          Edit activity progress
        </h5>

        <p className="mt-1 text-sm text-muted">
          Changes are saved to the shared schedule.
          The resource owner will be notified of changes.
        </p>
      </div>

      {dirty && (
        <span className="badge text-warning">
          Unsaved changes
        </span>
      )}

      {stale && (
        <p
          role="alert"
          className="rounded-xl bg-warning/10 p-3 text-sm text-warning"
        >
          This activity or its permissions have changed.
          Close and reopen the editor before making changes.
        </p>
      )}

      {mutation.uncertain && (
        <p
          role="alert"
          className="rounded-xl bg-warning/10 p-3 text-sm text-warning"
        >
          The outcome of your previous submission could not
          be confirmed. Check the refreshed activity before
          attempting another change.
        </p>
      )}

      <fieldset
        disabled={blocked}
        className="space-y-4"
      >
        <div className="space-y-2">
          <label
            htmlFor={statusId}
            className="field-label"
          >
            Activity status
          </label>

          <select
            id={statusId}
            className="input-field w-full"
            value={status}
            onChange={(event) => {
              setStatus(
                event.target.value as ProgressStatus,
              );
              mutation.clearError();
            }}
          >
            {statuses.map((option) => (
              <option
                key={option.value}
                value={option.value}
              >
                {option.label}
              </option>
            ))}
          </select>
        </div>

        {status === "partially-completed" && (
          <div className="space-y-2">
            <label
              htmlFor={percentageId}
              className="field-label"
            >
              Completion percentage
            </label>

            <input
              id={percentageId}
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step="any"
              value={percentage}
              aria-invalid={!payload.success}
              className="input-field w-full"
              onChange={(event) => {
                setPercentage(event.target.value);
                mutation.clearError();
              }}
            />

            <p className="text-xs text-muted">
              Enter a percentage greater than 0 and less than 100.
            </p>
          </div>
        )}
      </fieldset>

      {mutation.error && (
        <p
          role="alert"
          className="rounded-xl bg-danger/5 p-3 text-sm text-danger"
        >
          {mutation.error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          className="button-secondary"
          disabled={mutation.busy}
          onClick={() => void close()}
        >
          <X size={16} aria-hidden="true" />
          Close
        </button>

        <button
          type="button"
          className="button-primary"
          disabled={
            blocked ||
            !dirty ||
            !payload.success
          }
          onClick={() => void save()}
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

          {mutation.busy ? "Saving..." : "Save progress"}
        </button>
      </div>
    </div>
  );
}
