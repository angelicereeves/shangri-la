"use client";

import { useRef, useState } from "react";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import GrowthMultiSelector from "../shared/GrowthMultiSelector";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import { useUnsavedDraftProtection } from "@/hooks/useUnsavedDraftProtection";
import { useOperationCompletion } from "@/hooks/useOperationCompletion";

import {
  samePathStepIds,
  buildPathStepDependenciesRequest,
} from "../../shared/pathStepRequests";

import {
  wouldCreatePathDependencyCycle,
} from "../../shared/pathPresentation";

interface Props {
  path: GrowthPath;
  step: GrowthPathStep;
  steps: readonly GrowthPathStep[];
  canSubmit: boolean;
  onClose: () => void;
}

export default function PathDependenciesEditor({
  path,
  step,
  steps,
  canSubmit,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();

  const [initial] = useState(() => [...step.dependencyIds]);
  const [selected, setSelected] = useState(() => [...step.dependencyIds]);
  const [error, setError] = useState<string | null>(null);
  const [operationId, setOperationId] = useState<string | null>(null);

  const lock = useRef(false);

  const saving = mutation.isSaving || mutation.hasPendingRetry;
  const dirty = !samePathStepIds(initial, selected);

  const completed = useOperationCompletion({
    operationId,
    completedOperationId: mutation.completedOperationId,
    onComplete: onClose,
  });

  const { canLeave } = useUnsavedDraftProtection({
    dirty: dirty && !completed,
    saving,
    isSubmissionLocked: () => lock.current,
    description: "Your prerequisite changes have not been saved.",
  });

  const options = steps
    .filter((candidate) => candidate.id !== step.id)
    .map((candidate) => {
      const circular = wouldCreatePathDependencyCycle(
        step.id,
        candidate.id,
        steps,
      );

      return {
        id: candidate.id,
        label: candidate.title,
        description: circular
          ? "Would create a circular dependency"
          : candidate.status.replaceAll("-", " "),
        available:
          candidate.archivedAt === undefined && !circular,
      };
    });

  async function submit() {
    if (
      saving ||
      !canSubmit ||
      !dirty ||
      lock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    if (
      selected.some((id) =>
        wouldCreatePathDependencyCycle(step.id, id, steps),
      )
    ) {
      setError("These prerequisites would create a circular dependency.");
      return;
    }

    const parsed = buildPathStepDependenciesRequest(
      path,
      step,
      selected,
    );

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid prerequisites.");
      return;
    }

    lock.current = true;
    setError(null);

    try {
      setOperationId(parsed.data.operationId);
      await mutation.execute(parsed.data);
    } finally {
      lock.current = false;
    }
  }

  return (
    <section className="space-y-5 rounded-2xl border border-border bg-surface-secondary p-4 sm:p-6">
      <div>
        <h4 className="font-semibold">Edit prerequisites</h4>

        <p className="mt-1 break-words text-sm text-muted">
          Choose which steps must be completed before {step.title}.
        </p>
      </div>

      <GrowthMultiSelector
        label="Prerequisite steps"
        options={options}
        selected={selected}
        disabled={saving || !canSubmit}
        onChange={(value) => {
          setSelected([...value]);
          setError(null);
        }}
      />

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-3">
        <button
          type="button"
          className="button-secondary"
          disabled={saving}
          onClick={async () => {
            if (await canLeave()) onClose();
          }}
        >
          Cancel
        </button>

        <button
          type="button"
          className="button-primary"
          disabled={saving || !canSubmit || !dirty}
          onClick={() => void submit()}
        >
          Save prerequisites
        </button>
      </div>
    </section>
  );
}
