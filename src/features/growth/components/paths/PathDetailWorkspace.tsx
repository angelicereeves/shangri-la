"use client";

import { useRef, useState } from "react";
import { Plus, X } from "lucide-react";

import type {
  GrowthPath,
  GrowthPathStep,
  GrowthPathEvent,
} from "@/types/growth/paths";

import type { GrowthSkill } from "@/types/growth/skills";
import type { GrowthLearningItem } from "@/types/growth/learning";
import type { GrowthPracticeSession } from "@/types/growth/practice";

import ScrollSection from "@/components/shared/ScrollSection";
import { useConfirmation } from "@/components/shared/ConfirmationProvider";
import { useToast } from "@/components/shared/ToastProvider";

import {
  useGrowthMutationContext,
} from "../../providers/GrowthMutationProvider";

import {
  buildPathStatusRequest,
  buildPathStepStatusRequest,
  buildPathStepArchiveRequest,
  buildPathStepRestoreRequest,
  buildPathStepReorderRequest,
} from "../../shared/pathStepRequests";

import PathProgress from "./PathProgress";
import PathHistory from "./PathHistory";
import GrowthAssociationSummary from "../shared/GrowthAssociationSummary";
import type { GrowthAssociationIndex } from "../../shared/associationPresentation";
import PathStepCard from "./PathStepCard";
import PathStepEditor from "./PathStepEditor";
import PathDependenciesEditor from "./PathDependenciesEditor";

interface Props {
  path: GrowthPath;
  steps: readonly GrowthPathStep[];
  events: readonly GrowthPathEvent[];
  associationIndex: GrowthAssociationIndex;
  skills: readonly GrowthSkill[];
  learningItems: readonly GrowthLearningItem[];
  practiceSessions: readonly GrowthPracticeSession[];
  ready: boolean;
  associationsReady: boolean;
  onClose: () => void;
}

type Editor =
  | { mode: "create"; pathVersion: number }
  | {
      mode: "edit" | "dependencies";
      original: GrowthPathStep;
      pathVersion: number;
    };

export default function PathDetailWorkspace({
  path,
  steps,
  events,
  associationIndex,
  skills,
  learningItems,
  practiceSessions,
  ready,
  associationsReady,
  onClose,
}: Props) {
  const mutation = useGrowthMutationContext();
  const confirm = useConfirmation();
  const { notify } = useToast();

  const [editor, setEditor] = useState<Editor | null>(null);
  const [pending, setPending] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [returnRevision, setReturnRevision] = useState(0);

  const lock = useRef(false);

  const archived = path.archivedAt !== undefined;

  const saving =
    pending ||
    mutation.isSaving ||
    mutation.hasPendingRetry;

  const disabled =
    saving ||
    !ready ||
    archived ||
    editor !== null;

  const activeSteps = steps
    .filter((step) => step.archivedAt === undefined)
    .sort((left, right) => left.order - right.order);

  const archivedSteps = steps.filter(
    (step) => step.archivedAt !== undefined,
  );

  const visibleSteps = showArchived
    ? [...activeSteps, ...archivedSteps]
    : activeSteps;

  const original =
    editor && "original" in editor
      ? editor.original
      : undefined;

  const editorCurrent =
    editor !== null &&
    editor.pathVersion === path.version &&
    (
      !original ||
      steps.find((step) => step.id === original.id)?.version ===
        original.version
    );

  function closeEditor() {
    setEditor(null);
    setReturnRevision((value) => value + 1);
  }

  function openEditor(next: Editor) {
    if (
      disabled ||
      lock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    mutation.clearError();
    setEditor(next);
  }

  async function runAction(action: () => Promise<void>) {
    if (
      disabled ||
      lock.current ||
      mutation.hasUnresolvedOperation()
    ) return;

    lock.current = true;
    setPending(true);
    mutation.clearError();

    try {
      await action();
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  function invalidRequest() {
    notify({
      title: "Unable to submit this change",
      description: "Refresh the path and try again.",
      tone: "error",
    });
  }

  async function changePathStatus(status: GrowthPath["status"]) {
    if (status === path.status) return;

    await runAction(async () => {
      if (status === "abandoned") {
        const accepted = await confirm({
          title: "Abandon this development path?",
          description:
            "Your recorded steps and progress will be preserved.",
          confirmLabel: "Abandon path",
          cancelLabel: "Cancel",
          tone: "danger",
        });

        if (!accepted) return;
      }

      const parsed = buildPathStatusRequest(path, status);

      if (!parsed.success) {
        invalidRequest();
        return;
      }

      await mutation.execute(parsed.data);
    });
  }

  async function changeStepStatus(
    step: GrowthPathStep,
    status: GrowthPathStep["status"],
  ) {
    if (status === step.status) return;

    await runAction(async () => {
      const parsed = buildPathStepStatusRequest(
        path,
        step,
        status,
      );

      if (!parsed.success) {
        invalidRequest();
        return;
      }

      await mutation.execute(parsed.data);
    });
  }

  async function changeStepArchive(step: GrowthPathStep) {
    await runAction(async () => {
      if (step.archivedAt !== undefined) {
        const parsed = buildPathStepRestoreRequest(path, step);

        if (!parsed.success) {
          invalidRequest();
          return;
        }

        await mutation.execute(parsed.data);
        return;
      }

      const accepted = await confirm({
        title: "Archive development step?",
        description:
          `"${step.title}" will be removed from active steps. Its history will be preserved.`,
        confirmLabel: "Archive step",
        cancelLabel: "Cancel",
        tone: "danger",
      });

      if (!accepted) return;

      const parsed = buildPathStepArchiveRequest(path, step);

      if (!parsed.success) {
        invalidRequest();
        return;
      }

      await mutation.execute(parsed.data);
    });
  }

  async function moveStep(
    step: GrowthPathStep,
    direction: -1 | 1,
  ) {
    const index = activeSteps.findIndex(
      (candidate) => candidate.id === step.id,
    );

    const destination = activeSteps[index + direction];

    if (index < 0 || !destination) return;

    await runAction(async () => {
      const parsed = buildPathStepReorderRequest(
        path,
        step,
        destination.order,
      );

      if (!parsed.success) {
        invalidRequest();
        return;
      }

      await mutation.execute(parsed.data);
    });
  }

  return (
    <section className="min-w-0 space-y-6 rounded-3xl border border-border bg-surface p-5 sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words text-xl font-semibold">
            {path.title}
          </h3>

          <p className="mt-2 text-sm capitalize text-muted">
            {archived ? "Archived" : path.status}
          </p>
        </div>

        <button
          type="button"
          className="button-ghost p-2"
          aria-label="Close development path"
          disabled={saving || editor !== null}
          onClick={onClose}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {path.description && (
        <p className="whitespace-pre-wrap break-words text-sm text-muted">
          {path.description}
        </p>
      )}

      <PathProgress progress={path} />

      <GrowthAssociationSummary
        references={path}
        index={associationIndex}
        heading="Path associations"
      />

      {path.targetCompletionDate && (
        <p className="text-sm text-muted">
          Target completion: {path.targetCompletionDate}
        </p>
      )}

      {path.notes && (
        <details className="rounded-xl bg-surface-secondary p-4">
          <summary className="cursor-pointer text-sm font-medium">
            Path notes
          </summary>

          <p className="mt-3 whitespace-pre-wrap break-words text-sm">
            {path.notes}
          </p>
        </details>
      )}

      {!archived && (
        <label className="block space-y-2">
          <span className="text-sm font-medium">
            Path status
          </span>

          <select
            className="input-field w-full sm:max-w-xs"
            disabled={disabled}
            value={path.status}
            onChange={(event) =>
              void changePathStatus(
                event.target.value as GrowthPath["status"],
              )
            }
          >
            <option value="planned" disabled>Planned</option>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option
              value="completed"
              disabled={
                path.totalSteps === 0 ||
                path.completedSteps !== path.totalSteps
              }
            >
              Completed
            </option>
            <option value="abandoned">Abandoned</option>
          </select>
        </label>
      )}

      {editor && (
        <ScrollSection
          trigger={
            editor.mode === "create"
              ? "create-step"
              : `${editor.mode}-${editor.original.id}`
          }
          force
        >
          {editor.mode === "dependencies" ? (
            <PathDependenciesEditor
              key={editor.original.id}
              path={path}
              step={editor.original}
              steps={steps}
              canSubmit={ready && editorCurrent && !archived}
              onClose={closeEditor}
            />
          ) : (
            <PathStepEditor
              key={
                editor.mode === "create"
                  ? "create"
                  : editor.original.id
              }
              path={path}
              original={original}
              steps={steps}
              skills={skills}
              learningItems={learningItems}
              practiceSessions={practiceSessions}
              canSubmit={
                ready &&
                editorCurrent &&
                associationsReady &&
                !archived
              }
              onClose={closeEditor}
            />
          )}
        </ScrollSection>
      )}

      <ScrollSection
        trigger={returnRevision}
        scrollOnMount={false}
        force
      >
        <div className="space-y-4 border-t border-border pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-lg font-semibold">
                Development steps
              </h4>

              <p className="mt-1 text-xs text-muted">
                {activeSteps.length} active steps
              </p>
            </div>

            <button
              type="button"
              className="button-primary inline-flex items-center gap-2"
              disabled={disabled || !associationsReady}
              onClick={() => openEditor({
                mode: "create",
                pathVersion: path.version,
              })}
            >
              <Plus className="h-4 w-4" />
              Add step
            </button>
          </div>

          {archivedSteps.length > 0 && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={showArchived}
                onChange={(event) =>
                  setShowArchived(event.target.checked)
                }
              />
              Show archived steps ({archivedSteps.length})
            </label>
          )}

          {visibleSteps.length === 0 && (
            <div className="rounded-xl border border-dashed border-border p-6 text-center">
              <p className="font-medium">No development steps yet</p>

              <p className="mt-2 text-sm text-muted">
                Break your path into smaller, achievable milestones.
              </p>
            </div>
          )}

          {visibleSteps.map((step) => {
            const index = activeSteps.findIndex(
              (candidate) => candidate.id === step.id,
            );

            return (
              <PathStepCard
                key={step.id}
                step={step}
                steps={steps}
                skills={skills}
                learningItems={learningItems}
                practiceSessions={practiceSessions}
                disabled={disabled}
                canEdit={associationsReady}
                canMoveUp={index > 0}
                canMoveDown={
                  index >= 0 &&
                  index < activeSteps.length - 1
                }
                onEdit={() => openEditor({
                  mode: "edit",
                  original: step,
                  pathVersion: path.version,
                })}
                onDependencies={() => openEditor({
                  mode: "dependencies",
                  original: step,
                  pathVersion: path.version,
                })}
                onStatus={(status) =>
                  void changeStepStatus(step, status)
                }
                onArchive={() =>
                  void changeStepArchive(step)
                }
                onMove={(direction) =>
                  void moveStep(step, direction)
                }
              />
            );
          })}
        </div>
      </ScrollSection>

      <PathHistory events={events} steps={steps} />
    </section>
  );
}
