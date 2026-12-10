"use client";

import { useState, type FormEvent } from "react";
import { Save, X, LoaderCircle } from "lucide-react";

import type {
  GoalMilestone,
  GoalAction,
} from "@/types/goals";

import {
  goalInputClass,
  goalLabelClass,
} from "./GoalMeasurementFields";

export type GoalChildEditorState =
  | { kind: "milestone"; entity?: GoalMilestone }
  | { kind: "action"; entity?: GoalAction };

interface GoalChildEditorProps {
  editor: GoalChildEditorState;
  milestones: GoalMilestone[];
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (
    input: Record<string, unknown>,
  ) => Promise<boolean>;
}

export default function GoalChildEditor({
  editor,
  milestones,
  saving,
  error,
  onCancel,
  onSubmit,
}: GoalChildEditorProps) {
  const entity = editor.entity;
  const editing = Boolean(entity);

  const existingMilestone =
    editor.kind === "milestone"
      ? editor.entity
      : undefined;

  const existingAction =
    editor.kind === "action"
      ? editor.entity
      : undefined;

  const [title, setTitle] = useState(entity?.title ?? "");
  const [description, setDescription] = useState(
    entity?.description ?? "",
  );
  const [priority, setPriority] = useState(
    entity?.priority ?? "",
  );
  const [targetDate, setTargetDate] = useState(
    entity?.targetDate ?? "",
  );
  const [successCriteria, setSuccessCriteria] = useState(
    existingMilestone?.successCriteria ?? "",
  );
  const [plannedStartDate, setPlannedStartDate] = useState(
    existingMilestone?.plannedStartDate ?? "",
  );
  const [dependencyIds, setDependencyIds] = useState<string[]>(
    existingMilestone?.dependencyIds ?? [],
  );
  const [milestoneId, setMilestoneId] = useState(
    existingAction?.milestoneId ?? "",
  );
  const [required, setRequired] = useState(
    existingAction?.isRequired ?? false,
  );
  const [duration, setDuration] = useState(
    existingAction?.estimatedDurationMinutes?.toString() ?? "",
  );
  const [validationError, setValidationError] =
    useState<string | null>(null);

  function optionalText(value: string) {
    return value.trim() || (editing ? null : undefined);
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (saving) return;

    if (!title.trim()) {
      setValidationError("Please enter a title.");
      return;
    }

    if (
      plannedStartDate &&
      targetDate &&
      plannedStartDate > targetDate
    ) {
      setValidationError(
        "The target date cannot precede the planned start.",
      );
      return;
    }

    setValidationError(null);

    const input: Record<string, unknown> = {
      title: title.trim(),
      description: optionalText(description),
      priority: optionalText(priority),
      targetDate: optionalText(targetDate),
    };

    if (editor.kind === "milestone") {
      Object.assign(input, {
        successCriteria: optionalText(successCriteria),
        plannedStartDate: optionalText(plannedStartDate),
        dependencyIds,
      });
    } else {
      Object.assign(input, {
        milestoneId: optionalText(milestoneId),
        isRequired: required,
        estimatedDurationMinutes: duration
          ? Number(duration)
          : editing
            ? null
            : undefined,
      });
    }

    const cleaned = Object.fromEntries(
      Object.entries(input).filter(
        ([, value]) => value !== undefined,
      ),
    );

    try {
      await onSubmit(cleaned);
    } catch (error) {
      setValidationError(
        error instanceof Error
          ? error.message
          : "Unable to save your changes.",
      );
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-5 rounded-2xl border border-primary/20 bg-primary/5 p-5 sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">
          {editing ? "Edit" : "New"} {editor.kind}
        </h3>

        <button
          type="button"
          aria-label="Close editor"
          disabled={saving}
          onClick={onCancel}
          className="rounded-lg p-2 text-muted hover:bg-primary/10"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <fieldset
        disabled={saving}
        className="min-w-0 space-y-4"
      >
        <label className={goalLabelClass}>
          Title *

          <input
            required
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className={goalInputClass}
          />
        </label>

        <label className={goalLabelClass}>
          Description

          <textarea
            rows={3}
            value={description}
            onChange={(event) =>
              setDescription(event.target.value)
            }
            className={goalInputClass}
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className={goalLabelClass}>
            Priority

            <select
              value={priority}
              onChange={(event) =>
                setPriority(event.target.value)
              }
              className={goalInputClass}
            >
              <option value="">No priority</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>

          <label className={goalLabelClass}>
            Target date

            <input
              type="date"
              value={targetDate}
              onChange={(event) =>
                setTargetDate(event.target.value)
              }
              className={goalInputClass}
            />
          </label>
        </div>

        {editor.kind === "milestone" ? (
          <>
            <label className={goalLabelClass}>
              Planned start date

              <input
                type="date"
                value={plannedStartDate}
                onChange={(event) =>
                  setPlannedStartDate(event.target.value)
                }
                className={goalInputClass}
              />
            </label>

            <label className={goalLabelClass}>
              Success criteria

              <textarea
                rows={3}
                value={successCriteria}
                onChange={(event) =>
                  setSuccessCriteria(event.target.value)
                }
                placeholder="What needs to happen for this milestone to be complete?"
                className={goalInputClass}
              />
            </label>

            <div className="space-y-3">
              <h4 className="text-sm font-medium">
                Prerequisite milestones
              </h4>

              <p className="text-xs text-muted">
                Select milestones that should be completed first.
              </p>

              {milestones.filter(
                (milestone) =>
                  milestone.id !== entity?.id,
              ).length === 0 ? (
                <p className="text-sm text-muted">
                  No other milestones are available.
                </p>
              ) : (
                <div className="max-h-48 space-y-2 overflow-y-auto">
                  {milestones
                    .filter(
                      (milestone) =>
                        milestone.id !== entity?.id,
                    )
                    .map((milestone) => (
                      <label
                        key={milestone.id}
                        className="flex items-center gap-3 rounded-xl border border-primary/15 p-3 text-sm"
                      >
                        <input
                          type="checkbox"
                          checked={dependencyIds.includes(
                            milestone.id,
                          )}
                          onChange={(event) =>
                            setDependencyIds((previous) =>
                              event.target.checked
                                ? [...previous, milestone.id]
                                : previous.filter(
                                    (id) => id !== milestone.id,
                                  ),
                            )
                          }
                          className="h-4 w-4 accent-primary"
                        />

                        {milestone.title}
                      </label>
                    ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            <label className={goalLabelClass}>
              Associated milestone

              <select
                value={milestoneId}
                onChange={(event) =>
                  setMilestoneId(event.target.value)
                }
                className={goalInputClass}
              >
                <option value="">
                  Independent action
                </option>

                {milestones.map((milestone) => (
                  <option
                    key={milestone.id}
                    value={milestone.id}
                  >
                    {milestone.title}
                  </option>
                ))}
              </select>
            </label>

            <label className={goalLabelClass}>
              Estimated duration (minutes)

              <input
                type="number"
                min={1}
                step={1}
                value={duration}
                onChange={(event) =>
                  setDuration(event.target.value)
                }
                className={goalInputClass}
              />
            </label>

            <label className="flex items-start gap-3 rounded-xl border border-primary/15 p-4">
              <input
                type="checkbox"
                checked={required}
                onChange={(event) =>
                  setRequired(event.target.checked)
                }
                className="mt-1 h-4 w-4 accent-primary"
              />

              <span className="text-sm">
                Required action

                <span className="mt-1 block text-xs text-muted">
                  This action should be completed before its
                  associated milestone is completed.
                </span>
              </span>
            </label>
          </>
        )}
      </fieldset>

      {(validationError || error) && (
        <p
          role="alert"
          className="rounded-xl bg-danger/10 p-3 text-sm text-danger"
        >
          {validationError || error}
        </p>
      )}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button
          type="button"
          disabled={saving}
          onClick={onCancel}
          className="rounded-xl border border-primary/20 px-4 py-2.5 text-sm font-medium"
        >
          Cancel
        </button>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-on-primary disabled:opacity-50"
        >
          {saving ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}

          {saving
            ? "Saving..."
            : editing
              ? "Save changes"
              : `Create ${editor.kind}`}
        </button>
      </div>
    </form>
  );
}
