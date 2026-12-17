"use client";

import { useState } from "react";

import ConfirmationDialogHost from "@/components/shared/ConfirmationDialogHost";
import { useConfirmedAction } from "@/hooks/useConfirmedAction";

import { useOperationCompletion } from "@/hooks/useOperationCompletion";

import {
  ChartNoAxesColumnIncreasing,
  LoaderCircle,
  Save,
  X,
} from "lucide-react";

import type {
  GrowthLearningItem,
} from "@/types/growth/learning";

import {
  type GrowthLearningItemStatus,
} from "@/types/growth/lifecycle";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  useGrowthNavigationProtection,
} from "../../hooks/useGrowthNavigationProtection";

import {
  buildLearningProgressRequest,
  buildLearningProgressModeRequest,
  buildLearningStatusRequest,
  parseLearningPercentage,
} from "../../shared/learningProgressRequests";

import {
  LEARNING_STATUS_LABELS,
} from "../../shared/learningPresentation";

import {
  getAvailableLearningStatuses,
  getLearningStatusRestriction,
  getLearningProgressActionRestriction,
} from "../../shared/learningLifecycleAvailability";

export type LearningProgressAction =
  | "progress"
  | "mode"
  | "status";

interface Props {
  original: GrowthLearningItem;
  action: LearningProgressAction;
  canSubmit: boolean;
  onClose: () => void;
}

export default function LearningProgressEditor({
  original,
  action,
  canSubmit,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();

  const initialPercentage = String(
    original.progressBasisPoints / 100,
  );

  const [percentage, setPercentage] =
    useState(initialPercentage);

  const [status, setStatus] =
    useState<GrowthLearningItemStatus>(
      original.status,
    );

  const [error, setError] =
    useState<string | null>(null);

  const [operationId, setOperationId] =
    useState<string | null>(null);

  const nextMode =
    original.progressMode === "manual"
      ? "units"
      : "manual";

  const completed = useOperationCompletion({
    operationId,
    completedOperationId: mutation.completedOperationId,
    onComplete: onClose,
  });

  const locked =
    mutation.isSaving ||
    mutation.hasPendingRetry;

  const parsedPercentage =
    parseLearningPercentage(percentage);

  const dirty =
    !completed &&
    (
      percentage !== initialPercentage ||
      status !== original.status
    );

  const availableStatuses =
    getAvailableLearningStatuses(original);

  const actionRestriction =
    getLearningProgressActionRestriction(
      original,
      action,
    );

  const statusRestriction =
    action === "status"
      ? getLearningStatusRestriction(original, status)
      : null;

  const restriction =
    actionRestriction ?? statusRestriction;

  const hasChanges =
    action === "progress"
      ? parsedPercentage !== null &&
        parsedPercentage !== original.progressBasisPoints
      : action === "status"
        ? status !== original.status &&
          statusRestriction === null
        : true;

  const {
    confirmation,
    confirmAction,
  } = useConfirmedAction(
    canSubmit &&
      restriction === null &&
      !locked &&
      !completed,
    mutation.hasUnresolvedOperation,
    JSON.stringify([
      original.id,
      original.version,
      action,
      nextMode,
    ]),
  );

  const {
    canLeave,
    confirmation: discardConfirmation,
  } = useGrowthNavigationProtection({
    dirty,
    saving: mutation.isSaving,
    hasPendingRetry: mutation.hasPendingRetry,
    hasUnresolvedOperation:
      mutation.hasUnresolvedOperation,
  });

  function clearError() {
    setError(null);
    mutation.clearError();
  }

  const title =
    action === "progress"
      ? "Update progress"
      : action === "status"
        ? "Change learning status"
        : "Change tracking method";

  if (completed) {
    return null;
  }

  return (
    <>
      <ConfirmationDialogHost
        controller={discardConfirmation}
      />

    <>
      <ConfirmationDialogHost controller={confirmation} />

    <form
      className="space-y-5 rounded-2xl border border-primary/30 bg-surface p-5"
      onSubmit={async (event) => {
        event.preventDefault();

        if (
          locked ||
          confirmation.hasPendingConfirmation() ||
          mutation.hasUnresolvedOperation()
        ) {
          return;
        }

        if (restriction !== null) {
          setError(restriction);
          return;
        }

        if (
          !canSubmit ||
          !hasChanges
        ) {
          return;
        }

        clearError();

        if (action === "progress") {
          {
            const requestRestriction =
              getLearningProgressActionRestriction(original, "progress");

            if (requestRestriction !== null) {
              setError(requestRestriction);
              return;
            }
          }

          const parsed = buildLearningProgressRequest(
            original,
            percentage,
          );

          if (!parsed.success) {
            setError(
              parsed.error.issues
                .map((issue) => issue.message)
                .join(" "),
            );
            return;
          }

          setOperationId(parsed.data.operationId);
          await mutation.execute(parsed.data);
          return;
        }

        if (action === "status") {
          {
            const requestRestriction =
              getLearningStatusRestriction(original, status);

            if (requestRestriction !== null) {
              setError(requestRestriction);
              return;
            }
          }

          const parsed = buildLearningStatusRequest(
            original,
            status,
          );

          if (!parsed.success) {
            setError(
              parsed.error.issues
                .map((issue) => issue.message)
                .join(" "),
            );
            return;
          }

          setOperationId(parsed.data.operationId);
          await mutation.execute(parsed.data);
          return;
        }

        const approved = await confirmAction({
          title: "Change tracking method?",
          description:
            nextMode === "units"
              ? "Switch to unit-based progress? Your completion percentage will be recalculated from your active learning units. Your history will be preserved."
              : "Switch to manual progress? You will manage your completion percentage directly. Your learning units and history will be preserved.",
          confirmLabel: "Change tracking method",
          tone: "warning",
        });

        if (!approved) {
          return;
        }

        {
          const requestRestriction =
            getLearningProgressActionRestriction(original, "mode");

          if (requestRestriction !== null) {
            setError(requestRestriction);
            return;
          }
        }

        const parsed = buildLearningProgressModeRequest(
          original,
          nextMode,
        );

        if (!parsed.success) {
          setError(
            parsed.error.issues
              .map((issue) => issue.message)
              .join(" "),
          );
          return;
        }

        setOperationId(parsed.data.operationId);
        await mutation.execute(parsed.data);
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ChartNoAxesColumnIncreasing className="h-5 w-5" />
          </div>

          <h4 className="font-semibold">{title}</h4>
        </div>

        <button
          type="button"
          aria-label="Close progress editor"
          disabled={locked}
          className="button-ghost p-2"
          onClick={async () => {
            if (await canLeave()) {
              onClose();
            }
          }}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {restriction && (
        <p role="status" className="text-sm text-warning">
          {restriction}
        </p>
      )}

      <fieldset disabled={locked} className="space-y-4">
        {action === "progress" && (
          <>
            <label className="block space-y-2">
              <span className="field-label">
                Completion percentage
              </span>

              <div className="flex items-center gap-3">
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  maxLength={6}
                  value={percentage}
                  className="input-field w-full"
                  onChange={(event) => {
                    setPercentage(event.target.value);
                    clearError();
                  }}
                />

                <span className="font-semibold text-muted">
                  %
                </span>
              </div>
            </label>

            <div className="flex flex-wrap gap-2">
              {[0, 25, 50, 75, 100].map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={
                    parsedPercentage === value * 100
                  }
                  className={`rounded-xl border px-3 py-2 text-sm ${
                    parsedPercentage === value * 100
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted"
                  }`}
                  onClick={() => {
                    setPercentage(String(value));
                    clearError();
                  }}
                >
                  {value}%
                </button>
              ))}
            </div>

            {parsedPercentage === null && (
              <p className="text-sm text-warning">
                Enter a percentage between 0 and 100,
                with up to two decimal places.
              </p>
            )}

            <p className="text-xs leading-relaxed text-muted">
              Progress changes may also affect your
              learning status. The backend will apply
              the appropriate lifecycle rules.
            </p>
          </>
        )}

        {action === "status" && (
          <label className="block space-y-2">
            <span className="field-label">
              Learning status
            </span>

            <select
              className="input-field w-full"
              value={status}
              onChange={(event) => {
                setStatus(
                  event.target.value as GrowthLearningItemStatus,
                );
                clearError();
              }}
            >
              {availableStatuses.map(
                (value) => (
                  <option key={value} value={value}>
                    {LEARNING_STATUS_LABELS[value]}
                  </option>
                ),
              )}
            </select>

            <p className="text-xs leading-relaxed text-muted">
              Available transitions depend on your
              current status and recorded progress.
            </p>
          </label>
        )}

        {action === "mode" && (
          <div className="space-y-4">
            <div className="rounded-xl bg-surface-secondary p-4">
              <p className="text-xs text-muted">
                New tracking method
              </p>

              <p className="mt-1 font-semibold">
                {nextMode === "units"
                  ? "Unit-based progress"
                  : "Manual progress"}
              </p>
            </div>

            <p className="text-sm leading-relaxed text-muted">
              Changing tracking methods may recalculate
              your current progress. Your existing
              learning history will remain available.
            </p>

          </div>
        )}
      </fieldset>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {!canSubmit && !locked && (
        <p role="alert" className="text-sm text-warning">
          Current learning information is unavailable
          or has changed. Close this editor and reopen
          it using the latest version.
        </p>
      )}

      {mutation.hasPendingRetry && (
        <p className="text-sm text-warning">
          Resolve the pending operation before continuing.
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-4">
        <button
          type="button"
          disabled={locked}
          className="button-secondary"
          onClick={async () => {
            if (await canLeave()) {
              onClose();
            }
          }}
        >
          Cancel
        </button>

        <button
          type="submit"
          disabled={
            locked ||
            confirmation.isOpen ||
            !canSubmit ||
            restriction !== null ||
            !hasChanges
          }
          className="button-primary inline-flex items-center gap-2"
        >
          {mutation.isSaving
            ? <LoaderCircle className="h-4 w-4 animate-spin" />
            : <Save className="h-4 w-4" />}

          Save changes
        </button>
      </div>
    </form>
    </>
    </>
  );
}
