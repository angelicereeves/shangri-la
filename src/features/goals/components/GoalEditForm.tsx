"use client";

import type { GoalAssociations } from "@/types/goals";
import GoalAssociationFields from "./GoalAssociationFields";

import { useState, type FormEvent } from "react";
import { ArrowLeft, Save, LoaderCircle } from "lucide-react";

import type { Goal } from "@/types/goals";

import GoalMeasurementEditor from "./GoalMeasurementEditor";

import {
  goalInputClass,
  goalLabelClass,
} from "./GoalMeasurementFields";

import {
  goalMeasurementLabels,
} from "../utils/goalPresentation";

import GoalPlanningFields, {
  buildGoalPlanning,
  initialPlanningDraft,
  type GoalPlanningDraft,
} from "./GoalPlanningFields";

interface GoalEditFormProps {
  goal: Goal;
  onSubmit: (input: unknown) => Promise<boolean>;
  onSaveMeasurement: (configuration: unknown) => Promise<boolean>;
  onCancel: () => void;
  saving: boolean;
  error: string | null;
}

export default function GoalEditForm({
  goal,
  onSubmit,
  onSaveMeasurement,
  onCancel,
  saving,
  error,
}: GoalEditFormProps) {
  const [title, setTitle] = useState(goal.title);
  const [description, setDescription] = useState(
    goal.description ?? "",
  );
  const [motivation, setMotivation] = useState(
    goal.motivation ?? "",
  );
  const [successCriteria, setSuccessCriteria] = useState(
    goal.successCriteria ?? "",
  );
  const [priority, setPriority] = useState(
    goal.priority ?? "",
  );
  const [tags, setTags] = useState(
    (goal.associations.tags ?? []).join(", "),
  );
  const [favorite, setFavorite] = useState(goal.isFavorite);
  const [pinned, setPinned] = useState(goal.isPinned);

  const canEditPlanning = !(
    goal.measurement.type === "numerical" &&
    goal.measurement.mode === "maintain_range"
  );

  const [planning, setPlanning] =
    useState<GoalPlanningDraft>(() => ({
      ...initialPlanningDraft,
      type: goal.planning.type,
      plannedStartDate: goal.planning.plannedStartDate ?? "",
      targetDate: goal.planning.targetDate ?? "",
      linearPacingEnabled: goal.planning.linearPacingEnabled,
      ...(goal.planning.type !== "open_ended"
        ? {
            periodStartDate: goal.planning.periodStartDate,
            periodEndDate: goal.planning.periodEndDate,
          }
        : {}),
      ...(goal.planning.type === "weekly"
        ? {
            weekStartsOn: String(goal.planning.weekStartsOn),
          }
        : {}),
    }));

  const [associations, setAssociations] =
    useState<GoalAssociations>(() => ({
      ...goal.associations,
      visionIds: [...goal.associations.visionIds],
      valueIds: [...goal.associations.valueIds],
      aspirationIds: [...goal.associations.aspirationIds],
      tags: [...goal.associations.tags],
    }));

  const [validationError, setValidationError] =
    useState<string | null>(null);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (saving) return;

    if (!title.trim()) {
      setValidationError("Please enter a goal title.");
      return;
    }

    setValidationError(null);

    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim() || null,
        motivation: motivation.trim() || null,
        successCriteria: successCriteria.trim() || null,
        priority: priority || null,
        associations: {
          ...associations,
          categoryId: associations.categoryId,
          tags: [
            ...new Set(
              tags
                .split(",")
                .map((tag) => tag.trim())
                .filter(Boolean),
            ),
          ],
        },
        isFavorite: favorite,
        isPinned: pinned,
        ...(canEditPlanning
          ? { planning: buildGoalPlanning(planning) }
          : {}),
      });
    } catch (error) {
      setValidationError(
        error instanceof Error
          ? error.message
          : "Unable to save your changes.",
      );
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <button
        type="button"
        onClick={onCancel}
        disabled={saving}
        className="inline-flex items-center gap-2 text-sm font-medium text-primary disabled:opacity-50"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to goals
      </button>

      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">
          Edit goal
        </h1>

        <p className="mt-2 text-sm text-muted">
          Update your goal without losing your existing progress.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">

        <GoalAssociationFields
          value={associations}
          onChange={setAssociations}
          disabled={saving}
        />

        <fieldset
          disabled={saving}
          className="min-w-0 space-y-5 rounded-2xl border border-primary/15 bg-primary/5 p-5 sm:p-6"
        >
          <label className={goalLabelClass}>
            Goal title *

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
              rows={4}
              value={description}
              onChange={(event) =>
                setDescription(event.target.value)
              }
              className={goalInputClass}
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className={goalLabelClass}>
              Motivation

              <textarea
                rows={4}
                value={motivation}
                onChange={(event) =>
                  setMotivation(event.target.value)
                }
                className={goalInputClass}
              />
            </label>

            <label className={goalLabelClass}>
              Success criteria

              <textarea
                rows={4}
                value={successCriteria}
                onChange={(event) =>
                  setSuccessCriteria(event.target.value)
                }
                className={goalInputClass}
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className={goalLabelClass}>
              Priority

              <select
                value={priority}
                onChange={(event) =>
                  setPriority(
                    event.target.value as typeof priority,
                  )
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
              Tags

              <input
                value={tags}
                onChange={(event) =>
                  setTags(event.target.value)
                }
                className={goalInputClass}
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex items-center gap-3 rounded-xl border border-primary/15 p-4 text-sm">
              <input
                type="checkbox"
                checked={favorite}
                onChange={(event) =>
                  setFavorite(event.target.checked)
                }
                className="h-4 w-4 accent-primary"
              />

              Mark as favorite
            </label>

            <label className="flex items-center gap-3 rounded-xl border border-primary/15 p-4 text-sm">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(event) =>
                  setPinned(event.target.checked)
                }
                className="h-4 w-4 accent-primary"
              />

              Pin to overview
            </label>
          </div>

          <div className="rounded-xl border border-primary/15 p-4">
            <p className="text-sm font-medium">
              Measurement and planning
            </p>

            <p className="mt-2 text-sm text-muted">
              {goalMeasurementLabels[goal.measurement.type]}
              {" · "}
              {goal.planning.type.replaceAll("_", " ")}
            </p>

            <p className="mt-2 text-xs leading-relaxed text-muted">
              Measurement settings and planning can be updated below.
              Your historical progress records will be preserved.
            </p>
          </div>
          <section className="space-y-4 rounded-2xl border border-primary/15 p-5">
            <h2 className="text-lg font-semibold">
              Planning and deadlines
            </h2>

            {canEditPlanning ? (
              <GoalPlanningFields
                value={planning}
                onChange={setPlanning}
              />
            ) : (
              <p className="text-sm text-muted">
                Planning changes are currently restricted for
                recurring range assessments to preserve historical
                assessment calculations.
              </p>
            )}
          </section>
          <GoalMeasurementEditor
            goal={goal}
            saving={saving}
            onSave={onSaveMeasurement}
          />
        </fieldset>

        {(validationError || error) && (
          <div
            role="alert"
            className="rounded-xl border border-danger/20 bg-danger/5 p-4 text-sm text-danger"
          >
            {validationError || error}
          </div>
        )}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="rounded-xl border border-primary/20 px-5 py-3 text-sm font-medium disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-on-primary disabled:opacity-50"
          >
            {saving ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}

            {saving ? "Saving changes..." : "Save changes"}
          </button>
        </div>
      </form>
    </div>
  );
}
