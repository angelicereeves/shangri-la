"use client";

import { useState } from "react";
import {
  Check,
  LoaderCircle,
  Pause,
  Play,
  Trash2,
} from "lucide-react";

import ConfirmationDialogHost from "@/components/shared/ConfirmationDialogHost";
import ScrollSection from "@/components/shared/ScrollSection";

import { useConfirmedAction } from "@/hooks/useConfirmedAction";
import { useOperationCompletion } from "@/hooks/useOperationCompletion";

import type { GrowthPracticeTimer } from "@/types/growth/practice";

import { useGrowthMutationContext } from "../../providers/GrowthMutationProvider";
import { useGrowthNavigationProtection } from "../../hooks/useGrowthNavigationProtection";

import { buildPracticeTimerRequest } from "../../shared/practiceEditorRequests";

import PracticeTimerDisplay from "./PracticeTimerDisplay";

interface Props {
  timer: GrowthPracticeTimer;
  canSubmit: boolean;
  finishing: boolean;
  onFinishingChange: (value: boolean) => void;
}

export default function PracticeTimerControls({
  timer,
  canSubmit,
  finishing,
  onFinishingChange,
}: Props) {
  const mutation = useGrowthMutationContext();


  const [notes, setNotes] = useState(timer.notes ?? "");
  const [reflection, setReflection] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [operationId, setOperationId] =
    useState<string | null>(null);

  const locked =
    mutation.isSaving || mutation.hasPendingRetry;

  const running = timer.status === "running";

  const completed = useOperationCompletion({
    operationId,
    completedOperationId: mutation.completedOperationId,
    onComplete: () => onFinishingChange(false),
  });

  const dirty =
    finishing &&
    !completed &&
    (
      notes !== (timer.notes ?? "") ||
      reflection.trim().length > 0
    );

  const {
    canLeave,
    confirmation: draftConfirmation,
  } = useGrowthNavigationProtection({
    dirty,
    saving: mutation.isSaving,
    hasPendingRetry: mutation.hasPendingRetry,
    hasUnresolvedOperation:
      mutation.hasUnresolvedOperation,
  });

  const { confirmation, confirmAction } =
    useConfirmedAction(
      canSubmit && !locked && !finishing,
      mutation.hasUnresolvedOperation,
      JSON.stringify([
        timer.timerId,
        timer.version,
        timer.status,
      ]),
    );

  async function execute(
    action: "pause" | "resume" | "discard" | "finish",
  ) {
    if (
      locked ||
      !canSubmit ||
      mutation.hasUnresolvedOperation()
    ) {
      return;
    }

    setError(null);
    mutation.clearError();

    const parsed = buildPracticeTimerRequest(
      timer,
      action,
      action === "finish"
        ? { notes, reflection }
        : undefined,
    );

    if (!parsed.success) {
      setError(
        parsed.error.issues
          .map((issue) => issue.message)
          .join(" "),
      );
      return;
    }

    if (action === "finish") {
      setOperationId(parsed.data.operationId);
    }

    await mutation.execute(parsed.data);
  }

  async function discard() {
    const approved = await confirmAction({
      title: "Discard practice timer?",
      description:
        "The current timer and its accumulated practice time will be discarded without recording a session.",
      confirmLabel: "Discard timer",
      cancelLabel: "Keep timer",
      tone: "danger",
    });

    if (approved) {
      await execute("discard");
    }
  }

  return (
    <section className="space-y-4 rounded-3xl border border-border bg-surface p-5 sm:p-6">
      <ConfirmationDialogHost controller={confirmation} />
      <ConfirmationDialogHost controller={draftConfirmation} />

      <h3 className="text-lg font-semibold">
        Active practice timer
      </h3>

      <PracticeTimerDisplay timer={timer} />

      {!finishing && (
        <div className="flex flex-wrap justify-center gap-3">
          <button
            type="button"
            className="button-secondary inline-flex items-center gap-2"
            disabled={locked || !canSubmit}
            onClick={() =>
              execute(running ? "pause" : "resume")
            }
          >
            {running ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4" />
            )}

            {running ? "Pause" : "Resume"}
          </button>

          <button
            type="button"
            className="button-primary inline-flex items-center gap-2"
            disabled={locked || !canSubmit}
            onClick={() => {
              setOperationId(null);
              setNotes(timer.notes ?? "");
              setReflection("");
              onFinishingChange(true);
            }}
          >
            <Check className="h-4 w-4" />
            Finish practice
          </button>

          <button
            type="button"
            className="button-secondary inline-flex items-center gap-2 text-danger"
            disabled={
              locked ||
              !canSubmit ||
              confirmation.isOpen
            }
            onClick={discard}
          >
            <Trash2 className="h-4 w-4" />
            Discard
          </button>
        </div>
      )}

      {finishing && !completed && (
        <ScrollSection trigger={true} force>
          <form
            className="space-y-4 rounded-2xl border border-primary/30 p-4 sm:p-5"
            onSubmit={async (event) => {
              event.preventDefault();
              await execute("finish");
            }}
          >
            <h4 className="font-semibold">
              Complete your practice session
            </h4>

            {running && (
              <p className="text-xs text-muted">
                The timer continues running until you
                save this session.
              </p>
            )}

            <label className="block space-y-2">
              <span className="field-label">Notes</span>

              <textarea
                rows={4}
                value={notes}
                disabled={locked}
                className="input-field w-full resize-y"
                onChange={(event) => {
                  setNotes(event.target.value);
                  setError(null);
                }}
              />
            </label>

            <label className="block space-y-2">
              <span className="field-label">
                Reflection
              </span>

              <textarea
                rows={4}
                value={reflection}
                disabled={locked}
                className="input-field w-full resize-y"
                placeholder="What did you accomplish?"
                onChange={(event) => {
                  setReflection(event.target.value);
                  setError(null);
                }}
              />
            </label>

            <div className="flex flex-wrap justify-end gap-3">
              <button
                type="button"
                className="button-secondary"
                disabled={locked}
                onClick={async () => {
                  if (await canLeave()) {
                    onFinishingChange(false);
                    setError(null);
                  }
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="button-primary"
                disabled={locked || !canSubmit}
              >
                {mutation.isSaving
                  ? "Saving session..."
                  : "Save practice session"}
              </button>
            </div>
          </form>
        </ScrollSection>
      )}

      {mutation.isSaving && (
        <p
          role="status"
          className="flex items-center justify-center gap-2 text-sm text-muted"
        >
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Updating practice...
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
