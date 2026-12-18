"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";

import {
  GROWTH_ASSESSED_PROFICIENCY_LEVELS,
  GROWTH_VALIDATION_LIMITS,
} from "@/config/growth";

import type {
  GrowthCareerSkillRequirement,
} from "@/types/growth/career";

import type {
  GrowthSkill,
  GrowthAssessedProficiency,
} from "@/types/growth/skills";

interface Props {
  requirements: readonly GrowthCareerSkillRequirement[];
  skills: readonly GrowthSkill[];
  disabled?: boolean;
  onChange: (
    requirements: GrowthCareerSkillRequirement[],
  ) => void;
}

export default function CareerSkillRequirementsEditor({
  requirements,
  skills,
  disabled = false,
  onChange,
}: Props) {
  const [selectedSkill, setSelectedSkill] = useState("");

  const availableSkills = skills.filter(
    skill =>
      skill.archivedAt === undefined &&
      !requirements.some(
        requirement => requirement.skillId === skill.id,
      ),
  );

  const canAdd =
    !disabled &&
    requirements.length <
      GROWTH_VALIDATION_LIMITS.associationCount &&
    availableSkills.some(
      skill => skill.id === selectedSkill,
    );

  function addRequirement() {
    if (!canAdd) return;

    onChange([
      ...requirements,
      {
        skillId: selectedSkill,
        requiredProficiency:
          GROWTH_ASSESSED_PROFICIENCY_LEVELS[0],
      },
    ]);

    setSelectedSkill("");
  }

  function updateRequirement(
    skillId: string,
    changes: Partial<
      Omit<GrowthCareerSkillRequirement, "skillId">
    >,
  ) {
    if (disabled) return;

    onChange(
      requirements.map(requirement =>
        requirement.skillId === skillId
          ? { ...requirement, ...changes }
          : requirement,
      ),
    );
  }

  return (
    <fieldset disabled={disabled} className="space-y-3">
      <legend className="mb-2 text-sm font-semibold">
        Required skills
      </legend>

      <p className="text-sm text-muted">
        Choose the skills and proficiency levels needed
        for this role.
      </p>

      <div className="flex flex-col gap-2 sm:flex-row">
        <select
          aria-label="Skill to add"
          value={selectedSkill}
          onChange={event =>
            setSelectedSkill(event.target.value)
          }
          className="min-w-0 flex-1 rounded-xl border border-border bg-surface p-3 text-sm"
        >
          <option value="">Select a skill</option>

          {availableSkills.map(skill => (
            <option key={skill.id} value={skill.id}>
              {skill.title}
            </option>
          ))}
        </select>

        <button
          type="button"
          disabled={!canAdd}
          onClick={addRequirement}
          className="button-secondary inline-flex items-center justify-center gap-2"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add skill
        </button>
      </div>

      {requirements.length === 0 && (
        <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted">
          No skill requirements added yet.
        </p>
      )}

      {requirements.map(requirement => {
        const skill = skills.find(
          candidate => candidate.id === requirement.skillId,
        );

        const available =
          skill !== undefined &&
          skill.archivedAt === undefined;

        return (
          <div
            key={requirement.skillId}
            className="space-y-3 rounded-xl border border-border p-3"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="break-words font-medium">
                  {skill?.title ?? "Unavailable skill"}
                </p>

                {!available && (
                  <p className="text-xs text-muted">
                    This skill is archived or unavailable.
                  </p>
                )}
              </div>

              <button
                type="button"
                aria-label={`Remove ${skill?.title ?? "skill"} requirement`}
                onClick={() =>
                  onChange(
                    requirements.filter(
                      candidate =>
                        candidate.skillId !== requirement.skillId,
                    ),
                  )
                }
                className="button-ghost shrink-0"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-sm">
                Required proficiency
              </span>

              <select
                disabled={!available}
                value={requirement.requiredProficiency}
                onChange={event =>
                  updateRequirement(requirement.skillId, {
                    requiredProficiency: Number(
                      event.target.value,
                    ) as GrowthAssessedProficiency,
                  })
                }
                className="w-full rounded-xl border border-border bg-surface p-3 text-sm"
              >
                {GROWTH_ASSESSED_PROFICIENCY_LEVELS.map(
                  level => (
                    <option key={level} value={level}>
                      Level {level}
                    </option>
                  ),
                )}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-sm">
                Requirement notes
              </span>

              <textarea
                rows={2}
                maxLength={10000}
                disabled={!available}
                value={requirement.notes ?? ""}
                onChange={event =>
                  updateRequirement(requirement.skillId, {
                    notes: event.target.value,
                  })
                }
                className="w-full rounded-xl border border-border bg-surface p-3 text-sm"
              />
            </label>
          </div>
        );
      })}
    </fieldset>
  );
}
