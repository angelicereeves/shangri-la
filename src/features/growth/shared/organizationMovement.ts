import {
  growthMoveCategoryRequestSchema,
  growthMoveSubcategoryRequestSchema,
} from "@/lib/validation/growth/organizationRequests";

import { generateId } from "@/lib/utils/id";

import type {
  OrganizationHierarchy,
} from "./organizationHierarchy";

import type {
  OrganizationEditorParent,
} from "../components/organization/organizationEditorTypes";

import {
  getOrganizationEditorParents,
} from "./organizationEditorParents";

import {
  resolveOrganizationEditTarget,
  getOrganizationEditAvailability,
} from "./organizationEditTarget";

export type OrganizationMovableKind =
  | "category"
  | "subcategory";

export interface OrganizationMovementTarget {
  kind: OrganizationMovableKind;
  entityId: string;
  expectedVersion: number;
  name: string;
  parentId: string;
}

export function isOrganizationMovableKind(
  kind: string,
): kind is OrganizationMovableKind {
  return (
    kind === "category" ||
    kind === "subcategory"
  );
}

export function resolveOrganizationMovementTarget(
  hierarchy: OrganizationHierarchy,
  kind: OrganizationMovableKind,
  entityId: string,
): OrganizationMovementTarget | null {
  const target = resolveOrganizationEditTarget(
    hierarchy,
    kind,
    entityId,
  );

  if (!target?.entity || !target.parentId) {
    return null;
  }

  return {
    kind,
    entityId: target.entity.id,
    expectedVersion: target.entity.version,
    name: target.entity.name,
    parentId: target.parentId,
  };
}

export function getOrganizationMovementDestinations(
  hierarchy: OrganizationHierarchy,
  target: OrganizationMovementTarget,
): OrganizationEditorParent[] {
  return getOrganizationEditorParents(
    hierarchy,
    target.kind,
  ).filter(
    (parent) => parent.id !== target.parentId,
  );
}

export function getOrganizationMovementAvailability(
  hierarchy: OrganizationHierarchy,
  target: OrganizationMovementTarget,
) {
  return getOrganizationEditAvailability(
    hierarchy,
    {
      kind: target.kind,
      parentId: target.parentId,
      entity: {
        id: target.entityId,
        version: target.expectedVersion,
        name: target.name,
      },
    },
  );
}

export function canMoveOrganizationEntity(
  hierarchy: OrganizationHierarchy,
  target: OrganizationMovementTarget,
  destinationId: string,
): boolean {
  return (
    getOrganizationMovementAvailability(
      hierarchy,
      target,
    ) === "current" &&
    getOrganizationMovementDestinations(
      hierarchy,
      target,
    ).some(
      (destination) =>
        destination.id === destinationId,
    )
  );
}

export function buildOrganizationMovementRequest(
  target: OrganizationMovementTarget,
  destinationId: string,
  operationId = generateId(),
) {
  const common = {
    entityId: target.entityId,
    expectedVersion: target.expectedVersion,
  };

  switch (target.kind) {
    case "category":
      return growthMoveCategoryRequestSchema.safeParse({
        operationId,
        operationType: "organization.moveCategory",
        payload: {
          ...common,
          domainId: destinationId,
        },
      });

    case "subcategory":
      return growthMoveSubcategoryRequestSchema.safeParse({
        operationId,
        operationType: "organization.moveSubcategory",
        payload: {
          ...common,
          categoryId: destinationId,
        },
      });
  }
}

export function getOrganizationMovementParentName(
  hierarchy: OrganizationHierarchy,
  target: OrganizationMovementTarget,
): string | null {
  switch (target.kind) {
    case "category": {
      const domain = hierarchy.domains.find(
        (node) =>
          node.entity.id === target.parentId,
      );

      return domain?.entity.name ?? null;
    }

    case "subcategory": {
      for (const domain of hierarchy.domains) {
        const category = domain.categories.find(
          (node) =>
            node.entity.id === target.parentId,
        );

        if (category) {
          return `${domain.entity.name} / ${category.entity.name}`;
        }
      }

      return null;
    }
  }
}
