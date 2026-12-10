"use client";

import { useState } from "react";

import {
  History,
  Pencil,
  RotateCcw,
  Ban,
  LoaderCircle,
} from "lucide-react";

import type {
  Goal,
  GoalMeasurementConfig,
} from "@/types/goals";

import type {
  GoalProgressRecord,
} from "@/types/goalProgress";

import { useGoalWorkspace } from "../hooks";

import {
  formatProgressOperation,
  getProgressOperationLabel,
} from "../utils/goalProgressPresentation";

import { formatGoalDate } from "../utils/goalPresentation";

import GoalProgressHistoryDialog, {
  type ProgressHistoryAction,
  type ProgressHistoryChanges,
} from "./GoalProgressHistoryDialog";

type Workspace = ReturnType<typeof useGoalWorkspace>;

interface GoalProgressHistoryProps {
  goal: Goal;
  workspace: Workspace;
  today: string;
}

interface HistorySelection {
  goal: Goal;
  record: GoalProgressRecord;
  measurement: GoalMeasurementConfig;
  action: ProgressHistoryAction;
  notes?: string;
}

const PAGE_SIZE = 15;

const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-primary/15 px-3 py-2 text-sm font-medium hover:bg-primary/10 disabled:opacity-50";

export default function GoalProgressHistory({
  goal,
  workspace,
  today,
}: GoalProgressHistoryProps) {
  const [filter, setFilter] =
    useState<"all" | "effective" | "voided">("all");

  const [page, setPage] = useState(1);

  const [selection, setSelection] =
    useState<HistorySelection | null>(null);

  const history = workspace.history;

  const textById = new Map(
    (history.history?.progressText ?? []).map(
      (entry) => [entry.id, entry.text],
    ),
  );

  const measurements = new Map(
    history.measurementRevisions.map(
      (revision) => [
        revision.revision,
        revision.configuration,
      ],
    ),
  );

  const records = history.recentRecords.filter(
    (record) =>
      filter === "all" ||
      record.status === filter,
  );

  const pageCount = Math.max(
    1,
    Math.ceil(records.length / PAGE_SIZE),
  );

  const currentPage = Math.min(page, pageCount);

  const visibleRecords = records.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  function openDialog(
    record: GoalProgressRecord,
    action: ProgressHistoryAction,
  ) {
    const measurement =
      measurements.get(record.measurementRevision);

    if (!measurement) return;

    workspace.clearMutationError();

    setSelection({
      goal,
      record,
      measurement,
      action,
      notes: record.notesId
        ? textById.get(record.notesId)
        : undefined,
    });
  }

  function closeDialog() {
    workspace.clearMutationError();
    setSelection(null);
  }

  async function handleConfirm(
    changes: ProgressHistoryChanges,
  ) {
    if (!selection) return false;

    const { goal, record, action } = selection;

    let result;

    if (action === "correct") {
      if (!changes.correctedOperation) {
        return false;
      }

      result = await workspace.correctProgress(
        goal,
        record,
        {
          correctedOperation:
            changes.correctedOperation,
          correctedEffectiveDateKey:
            changes.correctedEffectiveDateKey,
          notes: changes.notes,
          reason: changes.reason,
        },
      );
    } else if (action === "void") {
      result = await workspace.voidProgress(
        goal,
        record,
        changes.reason,
      );
    } else {
      result = await workspace.restoreProgress(
        goal,
        record,
        changes.reason,
      );
    }

    if (result.status !== "success") {
      return false;
    }

    setSelection(null);
    return true;
  }

  return (
    <section className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <History className="h-5 w-5 text-primary" />
            Progress history
          </h2>

          <p className="mt-1 text-sm text-muted">
            Review your progress and previous updates.
          </p>
        </div>

        <button
          type="button"
          disabled={history.loading || workspace.isSaving}
          onClick={workspace.refresh}
          className={buttonClass}
        >
          <RotateCcw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {[
          {
            label: "Total records",
            count: history.allRecords.length,
          },
          {
            label: "Effective",
            count: history.effectiveRecords.length,
          },
          {
            label: "Voided",
            count: history.voidedRecords.length,
          },
        ].map(({ label, count }) => (
          <div
            key={label}
            className="rounded-2xl border border-primary/15 p-3 sm:p-5"
          >
            <p className="text-xs text-muted sm:text-sm">
              {label}
            </p>

            <p className="mt-2 text-xl font-semibold text-primary">
              {count}
            </p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {(["all", "effective", "voided"] as const).map(
          (option) => (
            <button
              key={option}
              type="button"
              aria-pressed={filter === option}
              onClick={() => {
                setFilter(option);
                setPage(1);
              }}
              className={`rounded-xl border px-4 py-2 text-sm font-medium capitalize ${
                filter === option
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-primary/15 text-muted"
              }`}
            >
              {option}
            </button>
          ),
        )}
      </div>

      {history.loading ? (
        <div
          role="status"
          className="flex items-center justify-center gap-3 py-12 text-sm text-muted"
        >
          <LoaderCircle className="h-5 w-5 animate-spin text-primary" />
          Loading history...
        </div>
      ) : history.error ? (
        <p role="alert" className="text-sm text-danger">
          {history.error}
        </p>
      ) : visibleRecords.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-primary/20 p-10 text-center">
          <History className="mx-auto h-9 w-9 text-primary" />

          <h3 className="mt-4 font-semibold">
            No progress records to display
          </h3>

          <p className="mt-2 text-sm text-muted">
            Recorded progress will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleRecords.map((record) => {
            const measurement =
              measurements.get(record.measurementRevision);

            const revisions = history.revisions
              .filter(
                (revision) =>
                  revision.recordId === record.id,
              )
              .sort(
                (first, second) =>
                  second.revision - first.revision,
              );

            const notes = record.notesId
              ? textById.get(record.notesId)
              : undefined;

            const voided = record.status === "voided";

            const canManage =
              workspace.canCorrectProgress &&
              Boolean(measurement) &&
              !selection;

            return (
              <article
                key={record.id}
                className={`space-y-4 rounded-2xl border border-primary/15 p-4 sm:p-5 ${
                  voided ? "opacity-70" : ""
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-muted">
                      {formatGoalDate(
                        record.effectiveDateKey,
                      )}
                    </p>

                    <h3 className="mt-1 text-xl font-semibold text-primary">
                      {measurement
                        ? formatProgressOperation(
                            record.operation,
                            measurement,
                          )
                        : "Historical value unavailable"}
                    </h3>

                    <p className="mt-1 text-sm text-muted">
                      {getProgressOperationLabel(
                        record.operation,
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-full bg-primary/10 px-3 py-1 text-xs capitalize text-primary">
                      {record.status}
                    </span>

                    {record.currentRevision > 1 && (
                      <span className="rounded-full border border-primary/15 px-3 py-1 text-xs text-muted">
                        Revision {record.currentRevision}
                      </span>
                    )}
                  </div>
                </div>

                {notes && (
                  <div className="rounded-xl bg-primary/5 p-3">
                    <p className="text-xs font-medium">
                      Notes
                    </p>

                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted">
                      {notes}
                    </p>
                  </div>
                )}

                {revisions.length > 0 && (
                  <details className="rounded-xl border border-primary/10 p-3">
                    <summary className="cursor-pointer text-sm font-medium">
                      Revision history ({revisions.length})
                    </summary>

                    <div className="mt-3 space-y-3">
                      {revisions.map((revision) => {
                        const historicalMeasurement =
                          measurements.get(
                            revision.measurementRevision,
                          );

                        const reason = revision.reasonId
                          ? textById.get(revision.reasonId)
                          : undefined;

                        const revisionNotes = revision.notesId
                          ? textById.get(revision.notesId)
                          : undefined;

                        return (
                          <div
                            key={revision.id}
                            className="border-t border-primary/10 pt-3 text-sm"
                          >
                            <p className="font-medium capitalize">
                              Revision {revision.revision}
                              {" — "}
                              {revision.revisionType}
                            </p>

                            <p className="mt-1 text-muted">
                              {formatGoalDate(
                                revision.effectiveDateKey,
                              )}
                              {" · "}
                              {historicalMeasurement
                                ? formatProgressOperation(
                                    revision.operation,
                                    historicalMeasurement,
                                  )
                                : "Value unavailable"}
                            </p>

                            {revisionNotes && (
                              <p className="mt-2 whitespace-pre-wrap break-words text-muted">
                                Notes: {revisionNotes}
                              </p>
                            )}

                            {reason && (
                              <p className="mt-2 whitespace-pre-wrap break-words text-muted">
                                Reason: {reason}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </details>
                )}

                <div className="flex flex-wrap gap-2 border-t border-primary/10 pt-3">
                  {voided ? (
                    <button
                      type="button"
                      disabled={!canManage}
                      onClick={() =>
                        openDialog(record, "restore")
                      }
                      className={buttonClass}
                    >
                      <RotateCcw className="h-4 w-4" />
                      Restore
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={!canManage}
                        onClick={() =>
                          openDialog(record, "correct")
                        }
                        className={buttonClass}
                      >
                        <Pencil className="h-4 w-4" />
                        Correct
                      </button>

                      <button
                        type="button"
                        disabled={!canManage}
                        onClick={() =>
                          openDialog(record, "void")
                        }
                        className={buttonClass}
                      >
                        <Ban className="h-4 w-4" />
                        Void
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {pageCount > 1 && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}
            className={buttonClass}
          >
            Previous
          </button>

          <p className="text-sm text-muted">
            Page {currentPage} of {pageCount}
          </p>

          <button
            type="button"
            disabled={currentPage === pageCount}
            onClick={() => setPage(currentPage + 1)}
            className={buttonClass}
          >
            Next
          </button>
        </div>
      )}

      {selection && (
        <GoalProgressHistoryDialog
          key={`${selection.record.id}:${selection.action}`}
          record={selection.record}
          measurement={selection.measurement}
          action={selection.action}
          existingNotes={selection.notes}
          today={today}
          saving={workspace.isSaving}
          error={workspace.mutationError}
          onCancel={closeDialog}
          onConfirm={handleConfirm}
        />
      )}
    </section>
  );
}
