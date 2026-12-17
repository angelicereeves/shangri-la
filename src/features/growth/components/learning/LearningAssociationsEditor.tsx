"use client";

import { useMemo } from "react";

import type { GrowthSkill } from "@/types/growth/skills";

import type {
  OrganizationHierarchy,
} from "../../shared/organizationHierarchy";

import type {
  LearningEditorDraft,
} from "../../shared/learningEditorRequests";

import {
  getGrowthOrganizationOptions,
  getGrowthTagOptions,
} from "../../shared/organizationSelection";

import GrowthOrganizationSelector from "../shared/GrowthOrganizationSelector";
import GrowthMultiSelector from "../shared/GrowthMultiSelector";

interface LearningAssociationsEditorProps {
  draft: LearningEditorDraft;
  hierarchy: OrganizationHierarchy;
  skills: readonly GrowthSkill[];
  disabled?: boolean;
  onChange: (draft: LearningEditorDraft) => void;
}

export default function LearningAssociationsEditor({
  draft,
  hierarchy,
  skills,
  disabled = false,
  onChange,
}: LearningAssociationsEditorProps) {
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

  return (
    <div className="space-y-5">
      <GrowthOrganizationSelector
        value={draft.organization}
        options={organizationOptions}
        disabled={disabled}
        onChange={(organization) =>
          onChange({ ...draft, organization })
        }
      />

      <GrowthMultiSelector
        label="Related skills"
        description="Which skills will this learning item help you develop?"
        options={skillOptions}
        selected={draft.skillIds}
        disabled={disabled}
        emptyMessage="Create skills in your Skills workspace first."
        onChange={(skillIds) =>
          onChange({ ...draft, skillIds })
        }
      />

      <GrowthMultiSelector
        label="Tags"
        description="Add labels to organize and discover your learning."
        options={tagOptions}
        selected={draft.tagIds}
        disabled={disabled}
        emptyMessage="No active tags available."
        onChange={(tagIds) =>
          onChange({ ...draft, tagIds })
        }
      />
    </div>
  );
}
