import type {
  GrowthOrganizationReference,
} from "@/types/growth/common";

import {
  getOrganizationReferenceKey,
  type GrowthOrganizationOption,
  type GrowthTagOption,
} from "./organizationSelection";

export type GrowthAssociationStatus =
  | "active"
  | "archived"
  | "unavailable"
  | "unverified";

export interface GrowthAssociationLabel {
  key: string;
  label: string;
  status: GrowthAssociationStatus;
  color?: string;
}

export interface GrowthAssociationReferences {
  organization?: GrowthOrganizationReference;
  tagIds: readonly string[];
  skillIds: readonly string[];
}

export interface GrowthAssociationSkill {
  id: string;
  title: string;
  archivedAt?: string;
}

export interface GrowthAssociationSources {
  organizationOptions:
    readonly GrowthOrganizationOption[];
  tagOptions: readonly GrowthTagOption[];
  skills: readonly GrowthAssociationSkill[];
  organizationReady: boolean;
  skillsReady: boolean;
}

export interface GrowthAssociationSummaryData {
  organization: GrowthAssociationLabel | null;
  tags: GrowthAssociationLabel[];
  skills: GrowthAssociationLabel[];
  organizationCurrent: boolean;
  skillsCurrent: boolean;
}

export function createGrowthAssociationIndex(
  sources: GrowthAssociationSources,
) {
  return {
    organization: new Map(
      sources.organizationOptions.map((option) => [
        getOrganizationReferenceKey(option.reference),
        option,
      ]),
    ),

    tags: new Map(
      sources.tagOptions.map((tag) => [
        tag.id,
        tag,
      ]),
    ),

    skills: new Map(
      sources.skills.map((skill) => [
        skill.id,
        skill,
      ]),
    ),

    organizationReady: sources.organizationReady,
    skillsReady: sources.skillsReady,
  };
}

export type GrowthAssociationIndex =
  ReturnType<typeof createGrowthAssociationIndex>;

function missingAssociation(
  key: string,
  kind: "organization" | "tag" | "skill",
  ready: boolean,
): GrowthAssociationLabel {
  return {
    key,
    label: ready
      ? `Unavailable ${kind}`
      : `Unverified ${kind}`,
    status: ready ? "unavailable" : "unverified",
  };
}

export function resolveGrowthAssociations(
  references: GrowthAssociationReferences,
  index: GrowthAssociationIndex,
): GrowthAssociationSummaryData {
  let organization: GrowthAssociationLabel | null =
    null;

  if (references.organization) {
    const key = getOrganizationReferenceKey(
      references.organization,
    );

    const option = index.organization.get(key);

    organization = option
      ? {
          key,
          label: option.label,
          status: option.available
            ? "active"
            : "archived",
        }
      : missingAssociation(
          key,
          "organization",
          index.organizationReady,
        );
  }

  const tags = [...new Set(references.tagIds)].map(
    (id): GrowthAssociationLabel => {
      const tag = index.tags.get(id);

      return tag
        ? {
            key: `tag:${id}`,
            label: tag.name,
            color: tag.color,
            status: tag.available
              ? "active"
              : "archived",
          }
        : missingAssociation(
            `tag:${id}`,
            "tag",
            index.organizationReady,
          );
    },
  );

  const skills = [...new Set(references.skillIds)].map(
    (id): GrowthAssociationLabel => {
      const skill = index.skills.get(id);

      return skill
        ? {
            key: `skill:${id}`,
            label: skill.title,
            status: skill.archivedAt === undefined
              ? "active"
              : "archived",
          }
        : missingAssociation(
            `skill:${id}`,
            "skill",
            index.skillsReady,
          );
    },
  );

  return {
    organization,
    tags,
    skills,
    organizationCurrent: index.organizationReady,
    skillsCurrent: index.skillsReady,
  };
}

export function getGrowthAssociationDisplayLabel(
  association: GrowthAssociationLabel,
): string {
  return association.status === "archived"
    ? `${association.label} (archived)`
    : association.label;
}

export function limitGrowthAssociationLabels(
  associations: readonly GrowthAssociationLabel[],
  compact: boolean,
) {
  const visible = compact
    ? associations.slice(0, 3)
    : associations;

  return {
    visible,
    remaining: associations.length - visible.length,
  };
}
