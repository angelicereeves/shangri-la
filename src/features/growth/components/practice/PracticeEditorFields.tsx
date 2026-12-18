"use client";

import { useId } from "react";

import type {
  GrowthSkill,
} from "@/types/growth/skills";

import type {
  GrowthLearningItem,
} from "@/types/growth/learning";

import type {
  OrganizationHierarchy,
} from "../../shared/organizationHierarchy";

import type {
  PracticeEditorDraft,
} from "../../shared/practiceEditorRequests";

import PracticeAssociationsEditor from "./PracticeAssociationsEditor";

export type PracticeEditorMode =
  | "record"
  | "timer"
  | "correct";

interface PracticeEditorFieldsProps {
  draft: PracticeEditorDraft;
  mode: PracticeEditorMode;
  hierarchy: OrganizationHierarchy;
  skills: readonly GrowthSkill[];
  learningItems: readonly GrowthLearningItem[];
  disabled?: boolean;
  onChange: (draft: PracticeEditorDraft) => void;
}

export default function PracticeEditorFields({
  draft,
  mode,
  hierarchy,
  skills,
  learningItems,
  disabled = false,
  onChange,
}: PracticeEditorFieldsProps) {
  const id = useId();

  function update<K extends keyof PracticeEditorDraft>(
    key: K,
    value: PracticeEditorDraft[K],
  ) {
    onChange({
      ...draft,
      [key]: value,
    });
  }

  return (
    <fieldset
      disabled={disabled}
      className="min-w-0 space-y-6"
    >
      <div className="space-y-2">
        <label
          htmlFor={`${id}-title`}
          className="text-sm font-medium"
        >
          Practice title
        </label>

        <input
          id={`${id}-title`}
          required
          maxLength={200}
          value={draft.title}
          onChange={(event) =>
            update("title", event.target.value)
          }
          placeholder="e.g. Guitar practice"
          className="input-field w-full"
        />
      </div>

      {mode !== "timer" && (
        <div className="space-y-4 rounded-2xl border border-border p-4">
          <h4 className="font-medium">
            Practice duration
          </h4>

          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <label
                htmlFor={`${id}-start`}
                className="text-sm font-medium"
              >
                Started at
              </label>

              <input
                id={`${id}-start`}
                type="datetime-local"
                step="1"
                required
                value={draft.startedAt}
                onChange={(event) =>
                  update("startedAt", event.target.value)
                }
                className="input-field w-full min-w-0"
              />
            </div>

            <div className="min-w-0 space-y-2">
              <label
                htmlFor={`${id}-end`}
                className="text-sm font-medium"
              >
                Ended at
              </label>

              <input
                id={`${id}-end`}
                type="datetime-local"
                step="1"
                required
                value={draft.endedAt}
                onChange={(event) =>
                  update("endedAt", event.target.value)
                }
                className="input-field w-full min-w-0"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor={`${id}-duration`}
              className="text-sm font-medium"
            >
              Active practice time (minutes)
            </label>

            <input
              id={`${id}-duration`}
              type="number"
              min="0"
              step="any"
              required
              value={draft.durationMinutes}
              onChange={(event) =>
                update(
                  "durationMinutes",
                  event.target.value,
                )
              }
              className="input-field w-full"
            />

            <p className="text-xs text-muted">
              Exclude breaks and interruptions from
              your active practice time.
            </p>
          </div>

          <button
            type="button"
            className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-surface-secondary"
            onClick={() => {
              const elapsed =
                Date.parse(draft.endedAt) -
                Date.parse(draft.startedAt);

              if (
                Number.isFinite(elapsed) &&
                elapsed > 0
              ) {
                update(
                  "durationMinutes",
                  String(elapsed / 60000),
                );
              }
            }}
          >
            Use elapsed time
          </button>
        </div>
      )}

      <PracticeAssociationsEditor
        value={draft}
        hierarchy={hierarchy}
        skills={skills}
        learningItems={learningItems}
        disabled={disabled}
        onChange={(associations) =>
          onChange({
            ...draft,
            ...associations,
          })
        }
      />

      <div className="space-y-2">
        <label
          htmlFor={`${id}-notes`}
          className="text-sm font-medium"
        >
          Notes
        </label>

        <textarea
          id={`${id}-notes`}
          rows={4}
          maxLength={10000}
          value={draft.notes}
          onChange={(event) =>
            update("notes", event.target.value)
          }
          placeholder="What are you practicing?"
          className="input-field w-full resize-y"
        />
      </div>

      {mode !== "timer" && (
        <div className="space-y-2">
          <label
            htmlFor={`${id}-reflection`}
            className="text-sm font-medium"
          >
            Reflection
          </label>

          <textarea
            id={`${id}-reflection`}
            rows={4}
            maxLength={10000}
            value={draft.reflection}
            onChange={(event) =>
              update("reflection", event.target.value)
            }
            placeholder="What improved? What should you focus on next?"
            className="input-field w-full resize-y"
          />
        </div>
      )}
    </fieldset>
  );
}
