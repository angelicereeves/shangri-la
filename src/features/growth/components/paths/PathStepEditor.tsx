"use client";

import { useRef, useState } from "react";
import { LoaderCircle, X } from "lucide-react";

import type {
  GrowthPath,
  GrowthPathStep,
} from "@/types/growth/paths";

import type { GrowthSkill } from "@/types/growth/skills";
import type { GrowthLearningItem } from "@/types/growth/learning";
import type { GrowthPracticeSession } from "@/types/growth/practice";

import GrowthMultiSelector from "../shared/GrowthMultiSelector";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import { useUnsavedDraftProtection } from "@/hooks/useUnsavedDraftProtection";
import { useOperationCompletion } from "@/hooks/useOperationCompletion";

import {
  createPathStepDraft,
  isPathStepDraftDirty,
  getPathStepChanges,
  buildCreatePathStepRequest,
  buildUpdatePathStepRequest,
  type PathStepDraft,
} from "../../shared/pathStepRequests";

interface Props {
  path: GrowthPath;
  original?: GrowthPathStep;
  steps: readonly GrowthPathStep[];
  skills: readonly GrowthSkill[];
  learningItems: readonly GrowthLearningItem[];
  practiceSessions: readonly GrowthPracticeSession[];
  canSubmit: boolean;
  onClose: () => void;
}

export default function PathStepEditor({
  path,
  original,
  steps,
  skills,
  learningItems,
  practiceSessions,
  canSubmit,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();

  const [initial] = useState(() => createPathStepDraft(original));
  const [draft, setDraft] = useState(() => createPathStepDraft(original));
  const [error, setError] = useState<string | null>(null);
  const [operationId, setOperationId] = useState<string | null>(null);

  const submissionLock = useRef(false);

  const saving = mutation.isSaving || mutation.hasPendingRetry;
  const disabled = saving || !canSubmit;

  const completed = useOperationCompletion({
    operationId,
    completedOperationId: mutation.completedOperationId,
    onComplete: onClose,
  });

  const { canLeave } = useUnsavedDraftProtection({
    dirty: !completed && isPathStepDraftDirty(initial, draft),
    saving,
    isSubmissionLocked: () => submissionLock.current,
    description: "Your development step changes have not been saved.",
  });

  const hasChanges = original
    ? Object.keys(getPathStepChanges(original, draft)).length > 0
    : draft.title.trim().length > 0;

  function update<K extends keyof PathStepDraft>(
    key: K,
    value: PathStepDraft[K],
  ) {
    setDraft((current) => ({ ...current, [key]: value }));
    setError(null);
  }

  async function close() {
    if (await canLeave()) onClose();
  }

  async function submit() {
    if (
      disabled ||
      !hasChanges ||
      submissionLock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    const parsed = original
      ? buildUpdatePathStepRequest(path, original, draft)
      : buildCreatePathStepRequest(path, draft);

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid step.");
      return;
    }

    submissionLock.current = true;
    setError(null);

    try {
      const request = parsed.data;

      setOperationId(request.operationId);

      switch (request.operationType) {
        case "path.createStep":
          await mutation.execute(request);
          break;
        case "path.updateStep":
          await mutation.execute(request);
          break;
      }
    } finally {
      submissionLock.current = false;
    }
  }

  return (
    <section className="min-w-0 space-y-5 rounded-2xl border border-border bg-surface-secondary p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <h4 className="text-lg font-semibold">
          {original ? "Edit development step" : "Add development step"}
        </h4>

        <button
          type="button"
          className="button-ghost p-2"
          disabled={saving}
          aria-label="Close step editor"
          onClick={() => void close()}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {!canSubmit && (
        <p role="status" className="text-sm text-warning">
          Current path or association information is unavailable.
          Your draft will be preserved.
        </p>
      )}

      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <fieldset disabled={disabled} className="min-w-0 space-y-5">
          <label className="block space-y-2">
            <span className="text-sm font-medium">Step title</span>

            <input
              required
              maxLength={200}
              className="input-field w-full"
              value={draft.title}
              placeholder="What is your next milestone?"
              onChange={(event) => update("title", event.target.value)}
            />
          </label>

          <label className="block space-y-2">
            <span className="text-sm font-medium">Description</span>

            <textarea
              rows={3}
              className="input-field w-full"
              value={draft.description}
              onChange={(event) => update("description", event.target.value)}
            />
          </label>

          <label className="block space-y-2">
            <span className="text-sm font-medium">Target date</span>

            <input
              type="date"
              className="input-field w-full"
              value={draft.targetCompletionDate}
              onChange={(event) =>
                update("targetCompletionDate", event.target.value)
              }
            />
          </label>

          {!original && (
            <GrowthMultiSelector
              label="Prerequisite steps"
              description="Steps that should be completed first."
              options={steps.map((step) => ({
                id: step.id,
                label: step.title,
                available: step.archivedAt === undefined,
              }))}
              selected={draft.dependencyIds}
              onChange={(value) => update("dependencyIds", [...value])}
            />
          )}

          <GrowthMultiSelector
            label="Related skills"
            options={skills.map((skill) => ({
              id: skill.id,
              label: skill.title,
              available: skill.archivedAt === undefined,
            }))}
            selected={draft.skillIds}
            onChange={(value) => update("skillIds", [...value])}
          />

          <GrowthMultiSelector
            label="Learning items"
            options={learningItems.map((item) => ({
              id: item.id,
              label: item.title,
              available: item.archivedAt === undefined,
            }))}
            selected={draft.learningItemIds}
            onChange={(value) => update("learningItemIds", [...value])}
          />

          <GrowthMultiSelector
            label="Practice sessions"
            options={practiceSessions.map((session) => ({
              id: session.id,
              label: session.title,
              description: new Date(session.startedAt).toLocaleDateString(),
              available: session.status === "recorded",
            }))}
            selected={draft.practiceSessionIds}
            onChange={(value) => update("practiceSessionIds", [...value])}
          />

          <label className="block space-y-2">
            <span className="text-sm font-medium">Notes</span>

            <textarea
              rows={4}
              className="input-field w-full"
              value={draft.notes}
              onChange={(event) => update("notes", event.target.value)}
            />
          </label>
        </fieldset>

        {error && (
          <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">
            {error}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            className="button-secondary"
            disabled={saving}
            onClick={() => void close()}
          >
            Cancel
          </button>

          <button
            type="submit"
            className="button-primary inline-flex items-center gap-2"
            disabled={disabled || !hasChanges}
          >
            {mutation.isSaving && (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            )}

            {original ? "Save changes" : "Add step"}
          </button>
        </div>
      </form>
    </section>
  );
}
