import {
  growthArchiveDomainRequestSchema,
  growthArchiveCategoryRequestSchema,
  growthArchiveSubcategoryRequestSchema,
  growthArchiveTagRequestSchema,
  growthRestoreDomainRequestSchema,
  growthRestoreCategoryRequestSchema,
  growthRestoreSubcategoryRequestSchema,
  growthRestoreTagRequestSchema,
  growthReorderDomainRequestSchema,
  growthReorderCategoryRequestSchema,
  growthReorderSubcategoryRequestSchema,
} from "@/lib/validation/growth/organizationRequests";

import { generateId } from "@/lib/utils/id";

import type {
  OrganizationEditorKind,
} from "../components/organization/organizationEditorTypes";

import type {
  OrganizationArchiveStatus,
  OrganizationHierarchy,
} from "./organizationHierarchy";

export type OrganizationOrderedKind =
  Exclude<OrganizationEditorKind, "tag">;

export type OrganizationLifecycleAction =
  | "archive"
  | "restore";

export interface OrganizationActionTarget {
  kind: OrganizationEditorKind;
  entityId: string;
  expectedVersion: number;
  name: string;
  archiveStatus: OrganizationArchiveStatus;
  parentId?: string;
  order?: number;
}

export function resolveOrganizationActionTarget(
  hierarchy: OrganizationHierarchy,
  kind: OrganizationEditorKind,
  entityId: string,
): OrganizationActionTarget | null {
  switch (kind) {
    case "domain": {
      const node = hierarchy.domains.find(
        (item) => item.entity.id === entityId,
      );

      return node
        ? {
            kind,
            entityId,
            expectedVersion: node.entity.version,
            name: node.entity.name,
            archiveStatus: node.archiveStatus,
            order: node.entity.order,
          }
        : null;
    }

    case "category": {
      const node = hierarchy.domains
        .flatMap((domain) => domain.categories)
        .find((item) => item.entity.id === entityId);

      return node
        ? {
            kind,
            entityId,
            expectedVersion: node.entity.version,
            name: node.entity.name,
            archiveStatus: node.archiveStatus,
            parentId: node.entity.domainId,
            order: node.entity.order,
          }
        : null;
    }

    case "subcategory": {
      const node = hierarchy.domains
        .flatMap((domain) => domain.categories)
        .flatMap((category) => category.subcategories)
        .find((item) => item.entity.id === entityId);

      return node
        ? {
            kind,
            entityId,
            expectedVersion: node.entity.version,
            name: node.entity.name,
            archiveStatus: node.archiveStatus,
            parentId: node.entity.categoryId,
            order: node.entity.order,
          }
        : null;
    }

    case "tag": {
      const node = hierarchy.tags.find(
        (item) => item.entity.id === entityId,
      );

      return node
        ? {
            kind,
            entityId,
            expectedVersion: node.entity.version,
            name: node.entity.name,
            archiveStatus: node.archiveStatus,
          }
        : null;
    }
  }
}

export function isOrganizationActionTargetCurrent(
  hierarchy: OrganizationHierarchy,
  target: OrganizationActionTarget,
): boolean {
  const current = resolveOrganizationActionTarget(
    hierarchy,
    target.kind,
    target.entityId,
  );

  return (
    current !== null &&
    current.expectedVersion === target.expectedVersion &&
    current.parentId === target.parentId &&
    current.archiveStatus === target.archiveStatus &&
    current.order === target.order
  );
}

export function canArchiveOrganizationTarget(
  target: OrganizationActionTarget,
): boolean {
  return target.archiveStatus === "active";
}

export function canRestoreOrganizationTarget(
  hierarchy: OrganizationHierarchy,
  target: OrganizationActionTarget,
): boolean {
  if (target.archiveStatus !== "direct") {
    return false;
  }

  switch (target.kind) {
    case "domain":
    case "tag":
      return true;

    case "category":
      return hierarchy.domains.some(
        (domain) =>
          domain.entity.id === target.parentId &&
          domain.archiveStatus === "active",
      );

    case "subcategory":
      return hierarchy.domains
        .flatMap((domain) => domain.categories)
        .some(
          (category) =>
            category.entity.id === target.parentId &&
            category.archiveStatus === "active",
        );
  }
}

export function buildOrganizationLifecycleRequest(
  target: OrganizationActionTarget,
  action: OrganizationLifecycleAction,
  operationId = generateId(),
) {
  const payload = {
    entityId: target.entityId,
    expectedVersion: target.expectedVersion,
  };

  if (action === "archive") {
    switch (target.kind) {
      case "domain":
        return growthArchiveDomainRequestSchema.safeParse({
          operationId,
          operationType: "organization.archiveDomain",
          payload,
        });

      case "category":
        return growthArchiveCategoryRequestSchema.safeParse({
          operationId,
          operationType: "organization.archiveCategory",
          payload,
        });

      case "subcategory":
        return growthArchiveSubcategoryRequestSchema.safeParse({
          operationId,
          operationType: "organization.archiveSubcategory",
          payload,
        });

      case "tag":
        return growthArchiveTagRequestSchema.safeParse({
          operationId,
          operationType: "organization.archiveTag",
          payload,
        });
    }
  }

  switch (target.kind) {
    case "domain":
      return growthRestoreDomainRequestSchema.safeParse({
        operationId,
        operationType: "organization.restoreDomain",
        payload,
      });

    case "category":
      return growthRestoreCategoryRequestSchema.safeParse({
        operationId,
        operationType: "organization.restoreCategory",
        payload,
      });

    case "subcategory":
      return growthRestoreSubcategoryRequestSchema.safeParse({
        operationId,
        operationType: "organization.restoreSubcategory",
        payload,
      });

    case "tag":
      return growthRestoreTagRequestSchema.safeParse({
        operationId,
        operationType: "organization.restoreTag",
        payload,
      });
  }
}

export function buildOrganizationReorderRequest(
  target: OrganizationActionTarget & {
    kind: OrganizationOrderedKind;
  },
  order: number,
  operationId = generateId(),
) {
  const payload = {
    entityId: target.entityId,
    expectedVersion: target.expectedVersion,
    order,
  };

  switch (target.kind) {
    case "domain":
      return growthReorderDomainRequestSchema.safeParse({
        operationId,
        operationType: "organization.reorderDomain",
        payload,
      });

    case "category":
      return growthReorderCategoryRequestSchema.safeParse({
        operationId,
        operationType: "organization.reorderCategory",
        payload,
      });

    case "subcategory":
      return growthReorderSubcategoryRequestSchema.safeParse({
        operationId,
        operationType: "organization.reorderSubcategory",
        payload,
      });
  }
}
