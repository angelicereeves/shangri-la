"use client";

import { useMemo } from "react";

import type {
  GrowthSkill,
} from "@/types/growth/skills";

import type {
  OrganizationHierarchy,
} from "../../shared/organizationHierarchy";

import {
  getGrowthOrganizationOptions,
  getGrowthTagOptions,
} from "../../shared/organizationSelection";

import {
  getSkillDependencyCandidates,
} from "../../shared/skillDependencies";

import GrowthOrganizationSelector
  from "../shared/GrowthOrganizationSelector";

import GrowthMultiSelector
  from "../shared/GrowthMultiSelector";

import type {
  SkillEditorDraft,
} from "./skillEditorTypes";

interface Props {
  draft: SkillEditorDraft;
  hierarchy: OrganizationHierarchy;
  skills: readonly GrowthSkill[];
  editingSkillId?: string;
  disabled?: boolean;
  onChange: (draft: SkillEditorDraft) => void;
}

export default function SkillAssociationsEditor({
  draft,
  hierarchy,
  skills,
  editingSkillId,
  disabled = false,
  onChange,
}: Props) {
  const organizationOptions = useMemo(
    () => getGrowthOrganizationOptions(hierarchy),
    [hierarchy],
  );

  const tagOptions = useMemo(
    () =>
      getGrowthTagOptions(hierarchy).map(
        (tag) => ({
          id: tag.id,
          label: tag.name,
          color: tag.color,
          available: tag.available,
        }),
      ),
    [hierarchy],
  );

  const dependencyOptions = useMemo(() => {
    const eligibleIds = new Set(
      getSkillDependencyCandidates(
        skills,
        editingSkillId,
      ).map((skill) => skill.id),
    );

    return skills
      .filter(
        (skill) => skill.id !== editingSkillId,
      )
      .map((skill) => ({
        id: skill.id,
        label: skill.title,
        description: skill.description,
        available: eligibleIds.has(skill.id),
      }));
  }, [skills, editingSkillId]);

  return (
    <section className="min-w-0 space-y-5 rounded-2xl border border-border bg-surface-secondary/30 p-4 sm:p-5">
      <div>
        <h4 className="font-semibold">
          Organization and relationships
        </h4>

        <p className="mt-1 text-xs leading-relaxed text-muted">
          Connect this skill to your wider development
          structure.
        </p>
      </div>

      <GrowthOrganizationSelector
        value={draft.organization}
        options={organizationOptions}
        disabled={disabled}
        onChange={(organization) =>
          onChange({
            ...draft,
            organization,
          })
        }
      />

      <GrowthMultiSelector
        label="Tags"
        description="Add labels to classify and discover this skill."
        options={tagOptions}
        selected={draft.tagIds}
        disabled={disabled}
        emptyMessage="No active tags. Create tags in Organization."
        onChange={(tagIds) =>
          onChange({
            ...draft,
            tagIds,
          })
        }
      />

      <GrowthMultiSelector
        label="Dependencies"
        description="Select foundational skills that support the development of this skill."
        options={dependencyOptions}
        selected={draft.dependencyIds}
        disabled={disabled}
        emptyMessage="No eligible skill dependencies."
        onChange={(dependencyIds) =>
          onChange({
            ...draft,
            dependencyIds,
          })
        }
      />
    </section>
  );
}
