import type {
  OrganizationEditorKind,
  OrganizationEditorTarget,
} from "../components/organization/organizationEditorTypes";

import type {
  OrganizationHierarchy,
} from "./organizationHierarchy";

export function resolveOrganizationEditTarget(
  hierarchy: OrganizationHierarchy,
  kind: OrganizationEditorKind,
  entityId: string,
): OrganizationEditorTarget | null {
  switch (kind) {
    case "domain": {
      const node = hierarchy.domains.find(
        (domain) =>
          domain.entity.id === entityId,
      );

      if (!node || node.archiveStatus !== "active") {
        return null;
      }

      return {
        kind,
        entity: { ...node.entity },
      };
    }

    case "category": {
      const node = hierarchy.domains
        .flatMap((domain) => domain.categories)
        .find(
          (category) =>
            category.entity.id === entityId,
        );

      if (!node || node.archiveStatus !== "active") {
        return null;
      }

      return {
        kind,
        parentId: node.entity.domainId,
        entity: { ...node.entity },
      };
    }

    case "subcategory": {
      const node = hierarchy.domains
        .flatMap((domain) => domain.categories)
        .flatMap(
          (category) => category.subcategories,
        )
        .find(
          (subcategory) =>
            subcategory.entity.id === entityId,
        );

      if (!node || node.archiveStatus !== "active") {
        return null;
      }

      return {
        kind,
        parentId: node.entity.categoryId,
        entity: { ...node.entity },
      };
    }

    case "tag": {
      const node = hierarchy.tags.find(
        (tag) => tag.entity.id === entityId,
      );

      if (!node || node.archiveStatus !== "active") {
        return null;
      }

      return {
        kind,
        entity: { ...node.entity },
      };
    }
  }
}

export type OrganizationEditAvailability =
  | "current"
  | "changed"
  | "unavailable";

export function getOrganizationEditAvailability(
  hierarchy: OrganizationHierarchy,
  target: OrganizationEditorTarget,
): OrganizationEditAvailability {
  if (!target.entity) {
    return "current";
  }

  const current = resolveOrganizationEditTarget(
    hierarchy,
    target.kind,
    target.entity.id,
  );

  if (!current?.entity) {
    return "unavailable";
  }

  if (
    current.entity.version !== target.entity.version ||
    current.parentId !== target.parentId
  ) {
    return "changed";
  }

  return "current";
}
