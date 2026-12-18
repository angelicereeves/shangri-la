import type {
  OrganizationHierarchy,
} from "./organizationHierarchy";

import type {
  OrganizationEditorKind,
  OrganizationEditorParent,
} from "../components/organization/organizationEditorTypes";

export function getOrganizationEditorParents(
  hierarchy: OrganizationHierarchy,
  kind: OrganizationEditorKind,
): OrganizationEditorParent[] {
  const activeDomains = hierarchy.domains.filter(
    (domain) => domain.archiveStatus === "active",
  );

  switch (kind) {
    case "category":
      return activeDomains.map((domain) => ({
        id: domain.entity.id,
        name: domain.entity.name,
      }));

    case "subcategory":
      return activeDomains.flatMap((domain) =>
        domain.categories
          .filter(
            (category) =>
              category.archiveStatus === "active",
          )
          .map((category) => ({
            id: category.entity.id,
            name:
              `${domain.entity.name} / ${category.entity.name}`,
          })),
      );

    default:
      return [];
  }
}
