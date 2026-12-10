"use client";

import type { GoalAssociations } from "@/types/goals";
import GoalAssociationFields from "./GoalAssociationFields";

import {
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import {
  ArrowLeft,
  Target,
  ChartNoAxesCombined,
  CalendarDays,
  Settings2,
  LoaderCircle,
  Plus,
} from "lucide-react";

import {
  normalizedCreateGoalInputSchema,
} from "@/lib/validation/goals";

import GoalMeasurementFields, {
  initialMeasurementDraft,
  goalInputClass,
  goalLabelClass,
} from "./GoalMeasurementFields";

import GoalPlanningFields, {
  initialPlanningDraft,
  buildGoalPlanning,
} from "./GoalPlanningFields";

import {
  buildGoalMeasurement,
} from "../utils/goalFormMeasurement";

interface GoalCreateFormProps {
  onSubmit: (input: unknown) => Promise<boolean>;
  onCancel: () => void;
  saving: boolean;
  error: string | null;
}

function FormSection({
  title,
  description,
  icon,
  children,
}: {
  title: string;
  description: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-5 rounded-2xl border border-primary/15 bg-primary/5 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          {icon}
        </div>

        <div>
          <h2 className="text-lg font-semibold">
            {title}
          </h2>

          <p className="mt-1 text-sm leading-relaxed text-muted">
            {description}
          </p>
        </div>
      </div>

      {children}
    </section>
  );
}

export default function GoalCreateForm({
  onSubmit,
  onCancel,
  saving,
  error,
}: GoalCreateFormProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [motivation, setMotivation] = useState("");
  const [successCriteria, setSuccessCriteria] = useState("");
  const [priority, setPriority] = useState("");
  const [tags, setTags] = useState("");

  const [measurement, setMeasurement] =
    useState(initialMeasurementDraft);

  const [planning, setPlanning] =
    useState(initialPlanningDraft);

  const [isFavorite, setIsFavorite] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [startImmediately, setStartImmediately] =
    useState(true);

  const [associations, setAssociations] =
    useState<GoalAssociations>(() => ({
      visionIds: [],
      valueIds: [],
      aspirationIds: [],
      tags: [],
    }));

  const [validationError, setValidationError] =
    useState<string | null>(null);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (saving) {
      return;
    }

    setValidationError(null);

    try {
      const input = {
        title: title.trim(),

        ...(description.trim()
          ? { description: description.trim() }
          : {}),

        ...(motivation.trim()
          ? { motivation: motivation.trim() }
          : {}),

        ...(successCriteria.trim()
          ? { successCriteria: successCriteria.trim() }
          : {}),

        ...(priority
          ? { priority }
          : {}),

        measurement:
          buildGoalMeasurement(measurement),

        planning:
          buildGoalPlanning(planning),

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

        isFavorite,
        isPinned,
        startImmediately,
      };

      const parsed =
        normalizedCreateGoalInputSchema.safeParse(input);

      if (!parsed.success) {
        setValidationError(
          parsed.error.issues
            .map((issue) => {
              const field = issue.path.join(" → ");

              return field
                ? `${field}: ${issue.message}`
                : issue.message;
            })
            .join("\n"),
        );

        return;
      }

      await onSubmit(parsed.data);
    } catch (error) {
      setValidationError(
        error instanceof Error
          ? error.message
          : "Unable to create your goal.",
      );
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <button
        type="button"
        disabled={saving}
        onClick={onCancel}
        className="inline-flex items-center gap-2 text-sm font-medium text-primary disabled:opacity-50"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to goals
      </button>

      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Create a goal
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-muted">
          Define what you want to achieve and how you
          will measure your progress.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-6"
      >

        <GoalAssociationFields
          value={associations}
          onChange={setAssociations}
          disabled={saving}
        />

        <fieldset
          disabled={saving}
          className="min-w-0 space-y-6 disabled:opacity-70"
        >
          <FormSection
            title="Goal details"
            description="Give your goal meaning and direction."
            icon={<Target className="h-5 w-5" />}
          >
            <label className={goalLabelClass}>
              Goal title *

              <input
                required
                value={title}
                onChange={(event) =>
                  setTitle(event.target.value)
                }
                placeholder="What do you want to achieve?"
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
                placeholder="Describe your goal in more detail."
                className={goalInputClass}
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className={goalLabelClass}>
                Why does this matter to you?

                <textarea
                  rows={4}
                  value={motivation}
                  onChange={(event) =>
                    setMotivation(event.target.value)
                  }
                  placeholder="Your motivation..."
                  className={goalInputClass}
                />
              </label>

              <label className={goalLabelClass}>
                What does success look like?

                <textarea
                  rows={4}
                  value={successCriteria}
                  onChange={(event) =>
                    setSuccessCriteria(event.target.value)
                  }
                  placeholder="How will you know you've achieved it?"
                  className={goalInputClass}
                />
              </label>
            </div>
          </FormSection>

          <FormSection
            title="Measurement"
            description="Choose how you want to track your progress."
            icon={
              <ChartNoAxesCombined className="h-5 w-5" />
            }
          >
            <GoalMeasurementFields
              value={measurement}
              onChange={setMeasurement}
            />
          </FormSection>

          <FormSection
            title="Planning"
            description="Give yourself a timeline that works for you."
            icon={<CalendarDays className="h-5 w-5" />}
          >
            <GoalPlanningFields
              value={planning}
              onChange={setPlanning}
            />
          </FormSection>

          <FormSection
            title="Organization and preferences"
            description="Make your goal easier to organize and find."
            icon={<Settings2 className="h-5 w-5" />}
          >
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
                Tags

                <input
                  value={tags}
                  onChange={(event) =>
                    setTags(event.target.value)
                  }
                  placeholder="health, learning, finances"
                  className={goalInputClass}
                />

                <span className="mt-1 block text-xs text-muted">
                  Separate tags with commas.
                </span>
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                {
                  label: "Start immediately",
                  description: "Make this goal active today.",
                  checked: startImmediately,
                  change: setStartImmediately,
                },
                {
                  label: "Favorite",
                  description: "Mark this goal as a favorite.",
                  checked: isFavorite,
                  change: setIsFavorite,
                },
                {
                  label: "Pin to overview",
                  description: "Keep this goal prominently displayed.",
                  checked: isPinned,
                  change: setIsPinned,
                },
              ].map((option) => (
                <label
                  key={option.label}
                  className="flex items-start gap-3 rounded-xl border border-primary/15 p-4"
                >
                  <input
                    type="checkbox"
                    checked={option.checked}
                    onChange={(event) =>
                      option.change(event.target.checked)
                    }
                    className="mt-1 h-4 w-4 shrink-0 accent-primary"
                  />

                  <span>
                    <span className="block text-sm font-medium">
                      {option.label}
                    </span>

                    <span className="mt-1 block text-xs leading-relaxed text-muted">
                      {option.description}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </FormSection>
        </fieldset>

        {(validationError || error) && (
          <div
            role="alert"
            className="whitespace-pre-line rounded-xl border border-danger/20 bg-danger/5 p-4 text-sm text-danger"
          >
            {validationError || error}
          </div>
        )}

        <div className="flex flex-col-reverse gap-3 border-t border-primary/15 pt-5 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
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
              <Plus className="h-4 w-4" />
            )}

            {saving ? "Creating goal..." : "Create goal"}
          </button>
        </div>
      </form>
    </div>
  );
}
