"use client";

import { useState } from "react";

import ColorPicker from "@/components/shared/ColorPicker";

import {
  HABIT_CATEGORY_OPTIONS,
  HABIT_LIMITS,
} from "@/config/habits";

import type {
  SharedHabitContent,
} from "@/lib/validation/relationship/projections/habits";

import {
  collaborativeHabitConfigurationSchema,
} from "../../shared/collaboration/habitConfiguration";

import {
  createHabitConfigurationDraft,
} from "../../client/collaboration/habitForms";

import type {
  CollaborativeMutationTarget,
} from "../../client/collaboration/collaborativeRequest";

import type {
  CollaborativeMutationController,
} from "../../hooks/useCollaborativeMutation";

import SharedHabitEditorShell from "./SharedHabitEditorShell";



const colors = [
  { id: "emerald", hex: "#10b981" },
  { id: "teal", hex: "#14b8a6" },
  { id: "cyan", hex: "#06b6d4" },
  { id: "sky", hex: "#0ea5e9" },
  { id: "blue", hex: "#3b82f6" },
  { id: "indigo", hex: "#6366f1" },
  { id: "violet", hex: "#8b5cf6" },
  { id: "purple", hex: "#a855f7" },
  { id: "fuchsia", hex: "#d946ef" },
  { id: "pink", hex: "#ec4899" },
  { id: "rose", hex: "#f43f5e" },
  { id: "red", hex: "#ef4444" },
  { id: "amber", hex: "#f59e0b" },
  { id: "yellow", hex: "#eab308" },
  { id: "lime", hex: "#84cc16" },
  { id: "green", hex: "#22c55e" },
  { id: "slate", hex: "#64748b" },
] as const;

const icons = [
  { value: "target", label: "Target" },
  { value: "activity", label: "Activity" },
  { value: "dumbbell", label: "Exercise" },
  { value: "brain", label: "Mindfulness" },
  { value: "book", label: "Reading" },
  { value: "droplets", label: "Water" },
  { value: "footprints", label: "Walking" },
  { value: "heart", label: "Heart" },
  { value: "leaf", label: "Nature" },
  { value: "moon", label: "Sleep" },
  { value: "sun", label: "Morning" },
  { value: "guitar", label: "Guitar" },
  { value: "music", label: "Music" },
  { value: "pen", label: "Writing" },
  { value: "briefcase", label: "Work" },
  { value: "graduation-cap", label: "Learning" },
  { value: "apple", label: "Nutrition" },
  { value: "home", label: "Home" },
  { value: "users", label: "Relationships" },
  { value: "wallet", label: "Finances" },
  { value: "sparkles", label: "Personal care" },
  { value: "timer", label: "Time" },
  { value: "alarm-clock", label: "Alarm clock" },
  { value: "bed", label: "Bed" },
  { value: "calendar", label: "Calendar" },
  { value: "check-circle", label: "Check circle" },
  { value: "coffee", label: "Coffee" },
  { value: "computer", label: "Computer" },
  { value: "notebook", label: "Notebook" },
  { value: "palette", label: "Art" },
  { value: "shopping-bag", label: "Shopping" },
  { value: "utensils", label: "Cooking" },
] as const;

interface Props {
  content: SharedHabitContent;
  target: CollaborativeMutationTarget;
  mutation: CollaborativeMutationController;
  eligible: boolean;
  disabled: boolean;
  onClose: () => void;
}

function getPresentation(content: SharedHabitContent) {
  const habit = content.habit;

  return {
    name: habit.name,
    description: habit.description,
    category: String(habit.category),
    customCategory: habit.customCategory ?? "",
    color: habit.color,
    icon: habit.icon,
  };
}

export default function SharedHabitConfigurationEditor({
  content,
  target,
  mutation,
  eligible,
  disabled,
  onClose,
}: Props) {
  const [original] = useState(() => getPresentation(content));

  const [expectedVersion] = useState(
    content.concurrency.version,
  );

  const [draft, setDraft] = useState(original);
  const [invalidColor, setInvalidColor] = useState(false);

  const dirty =
    invalidColor ||
    JSON.stringify(draft) !== JSON.stringify(original);

  const payload = {
    expectedVersion,
    updates: {
      name: draft.name.trim(),
      description: draft.description.trim(),
      category: draft.category,
      customCategory:
        draft.category === "custom"
          ? draft.customCategory.trim()
          : null,
      color: draft.color,
      icon: draft.icon,
    },
  };

  const validation =
    collaborativeHabitConfigurationSchema.safeParse(payload);

  const valid =
    validation.success &&
    !invalidColor &&
    (
      draft.category !== "custom" ||
      draft.customCategory.trim().length > 0
    );

  return (
    <SharedHabitEditorShell
      title="Edit habit configuration"
      description="Save changes to this shared habit?"
      target={target}
      mutation={mutation}
      eligible={eligible}
      disabled={disabled}
      dirty={dirty}
      valid={valid}
      resourceFingerprint={JSON.stringify({
        version: content.concurrency.version,
        habit: content.habit,
      })}
      draftFingerprint={JSON.stringify(draft)}
      createDraft={() =>
        createHabitConfigurationDraft(payload)
      }
      successTitle="Habit configuration updated"
      onClose={onClose}
    >
      <label className="block space-y-2">
        <span className="field-label">Habit name</span>
        <input
          className="input-field w-full"
          value={draft.name}
          maxLength={HABIT_LIMITS.NAME_LENGTH}
          required
          onChange={(event) =>
            setDraft({
              ...draft,
              name: event.target.value,
            })
          }
        />
      </label>

      <label className="block space-y-2">
        <span className="field-label">Description</span>
        <textarea
          className="input-field w-full"
          rows={3}
          value={draft.description}
          maxLength={HABIT_LIMITS.DESCRIPTION_LENGTH}
          onChange={(event) =>
            setDraft({
              ...draft,
              description: event.target.value,
            })
          }
        />
      </label>

      <label className="block space-y-2">
        <span className="field-label">Category</span>
        <select
          className="input-field w-full"
          value={draft.category}
          onChange={(event) =>
            setDraft({
              ...draft,
              category: event.target.value,
            })
          }
        >
          {HABIT_CATEGORY_OPTIONS.map((option) => (
            <option
              key={option.value}
              value={option.value}
            >
              {option.label}
            </option>
          ))}
        </select>
      </label>

      {draft.category === "custom" && (
        <label className="block space-y-2">
          <span className="field-label">
            Custom category
          </span>
          <input
            className="input-field w-full"
            value={draft.customCategory}
            maxLength={HABIT_LIMITS.CUSTOM_CATEGORY_LENGTH}
            required
            onChange={(event) =>
              setDraft({
                ...draft,
                customCategory: event.target.value,
              })
            }
          />
        </label>
      )}

      <ColorPicker
        label="Habit color"
        value={draft.color}
        presets={colors.map((option) => ({
          value: option.id,
          color: option.hex,
          label:
            option.id.charAt(0).toUpperCase() +
            option.id.slice(1),
        }))}
        disabled={disabled || mutation.busy || !eligible}
        onChange={(value) =>
          setDraft({
            ...draft,
            color: value as typeof draft.color,
          })
        }
        onInvalidInputChange={setInvalidColor}
      />

      <label className="block space-y-2">
        <span className="field-label">Habit icon</span>
        <select
          className="input-field w-full"
          value={draft.icon}
          onChange={(event) =>
            setDraft({
              ...draft,
              icon: event.target.value as typeof draft.icon,
            })
          }
        >
          {icons.map((option) => (
            <option
              key={option.value}
              value={option.value}
            >
              {option.label}
            </option>
          ))}
        </select>
      </label>

      {!validation.success && dirty && (
        <p role="alert" className="text-sm text-danger">
          Please check the habit configuration fields.
        </p>
      )}

      <p className="text-xs text-muted">
        Tracking settings, recurrence, targets, dates,
        timezone, and habit status can only be changed
        by the owner.
      </p>
    </SharedHabitEditorShell>
  );
}
