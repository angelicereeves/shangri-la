import {
  growthCreateDomainRequestSchema,
  growthCreateCategoryRequestSchema,
  growthCreateSubcategoryRequestSchema,
  growthCreateTagRequestSchema,
} from "@/lib/validation/growth/organizationRequests";

import { generateId } from "@/lib/utils/id";

import type {
  OrganizationEditorDraft,
  OrganizationEditorKind,
} from "../components/organization/organizationEditorTypes";

import type {
  OrganizationHierarchy,
} from "./organizationHierarchy";

export function getNextOrganizationOrder(
  entities: readonly { order: number }[],
): number {
  if (entities.length === 0) {
    return 0;
  }

  return entities.reduce(
    (maximum, entity) =>
      Math.max(maximum, entity.order),
    -1,
  ) + 1;
}

export function getOrganizationCreationOrder(
  hierarchy: OrganizationHierarchy,
  kind: OrganizationEditorKind,
  parentId: string,
): number {
  switch (kind) {
    case "domain":
      return getNextOrganizationOrder(
        hierarchy.domains.map(
          (node) => node.entity,
        ),
      );

    case "category": {
      const domain = hierarchy.domains.find(
        (node) => node.entity.id === parentId,
      );

      return getNextOrganizationOrder(
        domain?.categories.map(
          (node) => node.entity,
        ) ?? [],
      );
    }

    case "subcategory": {
      const category = hierarchy.domains
        .flatMap((node) => node.categories)
        .find(
          (node) => node.entity.id === parentId,
        );

      return getNextOrganizationOrder(
        category?.subcategories.map(
          (node) => node.entity,
        ) ?? [],
      );
    }

    case "tag":
      return 0;
  }
}

export function buildOrganizationCreationRequest(
  kind: OrganizationEditorKind,
  draft: OrganizationEditorDraft,
  order: number,
  operationId = generateId(),
) {
  const common = {
    name: draft.name.trim(),

    ...(draft.description.trim()
      ? { description: draft.description.trim() }
      : {}),

    ...(draft.color
      ? { color: draft.color }
      : {}),
  };

  const definition = {
    ...common,
    order,

    ...(draft.icon.trim()
      ? { icon: draft.icon.trim() }
      : {}),
  };

  switch (kind) {
    case "domain":
      return growthCreateDomainRequestSchema.safeParse({
        operationId,
        operationType: "organization.createDomain",
        payload: definition,
      });

    case "category":
      return growthCreateCategoryRequestSchema.safeParse({
        operationId,
        operationType: "organization.createCategory",
        payload: {
          ...definition,
          domainId: draft.parentId,
        },
      });

    case "subcategory":
      return growthCreateSubcategoryRequestSchema.safeParse({
        operationId,
        operationType: "organization.createSubcategory",
        payload: {
          ...definition,
          categoryId: draft.parentId,
        },
      });

    case "tag":
      return growthCreateTagRequestSchema.safeParse({
        operationId,
        operationType: "organization.createTag",
        payload: common,
      });
  }
}
