import type {
  GrowthOrganizationReference,
} from "@/types/growth/common";

import type {
  OrganizationHierarchy,
} from "./organizationHierarchy";

export interface GrowthOrganizationOption {
  reference: GrowthOrganizationReference;
  label: string;
  available: boolean;
}

export interface GrowthTagOption {
  id: string;
  name: string;
  color?: string;
  available: boolean;
}

export function getOrganizationReferenceKey(
  reference: GrowthOrganizationReference,
): string {
  return `${reference.kind}:${reference.id}`;
}

export function getGrowthOrganizationOptions(
  hierarchy: OrganizationHierarchy,
): GrowthOrganizationOption[] {
  const options: GrowthOrganizationOption[] = [];

  for (const domain of hierarchy.domains) {
    options.push({
      reference: {
        kind: "domain",
        id: domain.entity.id,
      },
      label: domain.entity.name,
      available: domain.archiveStatus === "active",
    });

    for (const category of domain.categories) {
      const categoryLabel =
        `${domain.entity.name} / ${category.entity.name}`;

      options.push({
        reference: {
          kind: "category",
          id: category.entity.id,
        },
        label: categoryLabel,
        available:
          category.archiveStatus === "active",
      });

      for (const subcategory of category.subcategories) {
        options.push({
          reference: {
            kind: "subcategory",
            id: subcategory.entity.id,
          },
          label:
            `${categoryLabel} / ${subcategory.entity.name}`,
          available:
            subcategory.archiveStatus === "active",
        });
      }
    }
  }

  return options;
}

export function getGrowthTagOptions(
  hierarchy: OrganizationHierarchy,
): GrowthTagOption[] {
  return hierarchy.tags.map((tag) => ({
    id: tag.entity.id,
    name: tag.entity.name,
    color: tag.entity.color,
    available: tag.archiveStatus === "active",
  }));
}

export function getOrganizationReferenceLabel(
  options: readonly GrowthOrganizationOption[],
  reference: GrowthOrganizationReference,
): string {
  const key = getOrganizationReferenceKey(reference);

  return (
    options.find(
      (option) =>
        getOrganizationReferenceKey(
          option.reference,
        ) === key,
    )?.label ?? "Unavailable organization"
  );
}

export function toggleGrowthSelection(
  selected: readonly string[],
  id: string,
): string[] {
  return selected.includes(id)
    ? selected.filter((value) => value !== id)
    : [...selected, id];
}
