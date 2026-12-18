"use client";

import { useMemo, useId } from "react";

import type {
  GrowthOrganizationReference,
} from "@/types/growth/common";

import type {
  GrowthSkill,
} from "@/types/growth/skills";

import type {
  GrowthLearningItem,
} from "@/types/growth/learning";

import type {
  OrganizationHierarchy,
} from "../../shared/organizationHierarchy";

import {
  getGrowthOrganizationOptions,
  getGrowthTagOptions,
} from "../../shared/organizationSelection";

import GrowthOrganizationSelector from "../shared/GrowthOrganizationSelector";
import GrowthMultiSelector from "../shared/GrowthMultiSelector";

export interface PracticeAssociationDraft {
  organization: GrowthOrganizationReference | null;
  tagIds: string[];
  skillIds: string[];
  learningItemId: string;
}

interface PracticeAssociationsEditorProps {
  value: PracticeAssociationDraft;
  hierarchy: OrganizationHierarchy;
  skills: readonly GrowthSkill[];
  learningItems: readonly GrowthLearningItem[];
  disabled?: boolean;
  onChange: (
    value: PracticeAssociationDraft,
  ) => void;
}

export default function PracticeAssociationsEditor({
  value,
  hierarchy,
  skills,
  learningItems,
  disabled = false,
  onChange,
}: PracticeAssociationsEditorProps) {
  const learningId = useId();

  const organizationOptions = useMemo(
    () => getGrowthOrganizationOptions(hierarchy),
    [hierarchy],
  );

  const tagOptions = useMemo(
    () =>
      getGrowthTagOptions(hierarchy).map((tag) => ({
        id: tag.id,
        label: tag.name,
        color: tag.color,
        available: tag.available,
      })),
    [hierarchy],
  );

  const skillOptions = useMemo(
    () =>
      skills.map((skill) => ({
        id: skill.id,
        label: skill.title,
        description: skill.description,
        available: skill.archivedAt === undefined,
      })),
    [skills],
  );

  const availableLearning = learningItems.filter(
    (item) => item.archivedAt === undefined,
  );

  const selectedLearningAvailable =
    availableLearning.some(
      (item) => item.id === value.learningItemId,
    );

  const selectedLearning = learningItems.find(
    (item) => item.id === value.learningItemId,
  );

  return (
    <div className="space-y-5">
      <GrowthOrganizationSelector
        value={value.organization}
        options={organizationOptions}
        disabled={disabled}
        onChange={(organization) =>
          onChange({ ...value, organization })
        }
      />

      <GrowthMultiSelector
        label="Practiced skills"
        description="Which skills did this practice help develop?"
        options={skillOptions}
        selected={value.skillIds}
        disabled={disabled}
        emptyMessage="Create skills in your Skills workspace first."
        onChange={(skillIds) =>
          onChange({ ...value, skillIds })
        }
      />

      <div className="space-y-2">
        <label
          htmlFor={learningId}
          className="text-sm font-medium"
        >
          Related learning
        </label>

        <select
          id={learningId}
          value={value.learningItemId}
          disabled={disabled}
          className="input-field w-full"
          onChange={(event) =>
            onChange({
              ...value,
              learningItemId: event.target.value,
            })
          }
        >
          <option value="">
            No learning item assigned
          </option>

          {value.learningItemId &&
            !selectedLearningAvailable && (
              <option
                value={value.learningItemId}
                disabled
              >
                {selectedLearning?.title ??
                  "Unavailable learning item"}{" "}
                (unavailable)
              </option>
            )}

          {availableLearning.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </select>

        <p className="text-xs text-muted">
          Connect this practice to a course, book,
          resource or other learning activity.
        </p>
      </div>

      <GrowthMultiSelector
        label="Tags"
        description="Organize and discover your practice sessions."
        options={tagOptions}
        selected={value.tagIds}
        disabled={disabled}
        emptyMessage="No active tags available."
        onChange={(tagIds) =>
          onChange({ ...value, tagIds })
        }
      />
    </div>
  );
}
