import {
  growthUpdateDomainRequestSchema,
  growthUpdateCategoryRequestSchema,
  growthUpdateSubcategoryRequestSchema,
  growthUpdateTagRequestSchema,
} from "@/lib/validation/growth/organizationRequests";

import { generateId } from "@/lib/utils/id";

import type {
  OrganizationEditorDraft,
  OrganizationEditorEntity,
  OrganizationEditorKind,
} from "../components/organization/organizationEditorTypes";

interface OrganizationEditableChanges {
  name?: string;
  description?: string | null;
  color?: string | null;
  icon?: string | null;
}

export function getOrganizationEditableChanges(
  kind: OrganizationEditorKind,
  original: OrganizationEditorEntity,
  draft: OrganizationEditorDraft,
): OrganizationEditableChanges {
  const changes: OrganizationEditableChanges = {};

  const name = draft.name.trim();

  const description =
    draft.description.trim() || null;

  const color =
    draft.color || null;

  const icon =
    draft.icon.trim() || null;

  if (name !== original.name) {
    changes.name = name;
  }

  if (
    description !==
    (original.description ?? null)
  ) {
    changes.description = description;
  }

  if (
    color !==
    (original.color ?? null)
  ) {
    changes.color = color;
  }

  if (
    kind !== "tag" &&
    icon !== (original.icon ?? null)
  ) {
    changes.icon = icon;
  }

  return changes;
}

export function hasOrganizationEditableChanges(
  kind: OrganizationEditorKind,
  original: OrganizationEditorEntity,
  draft: OrganizationEditorDraft,
): boolean {
  return Object.keys(
    getOrganizationEditableChanges(
      kind,
      original,
      draft,
    ),
  ).length > 0;
}

export function buildOrganizationUpdateRequest(
  kind: OrganizationEditorKind,
  original: OrganizationEditorEntity,
  draft: OrganizationEditorDraft,
  operationId = generateId(),
) {
  const changes = getOrganizationEditableChanges(
    kind,
    original,
    draft,
  );

  const payload = {
    entityId: original.id,
    expectedVersion: original.version,
    changes,
  };

  switch (kind) {
    case "domain":
      return growthUpdateDomainRequestSchema.safeParse({
        operationId,
        operationType: "organization.updateDomain",
        payload,
      });

    case "category":
      return growthUpdateCategoryRequestSchema.safeParse({
        operationId,
        operationType: "organization.updateCategory",
        payload,
      });

    case "subcategory":
      return growthUpdateSubcategoryRequestSchema.safeParse({
        operationId,
        operationType: "organization.updateSubcategory",
        payload,
      });

    case "tag":
      return growthUpdateTagRequestSchema.safeParse({
        operationId,
        operationType: "organization.updateTag",
        payload,
      });
  }
}
