export type OrganizationEditorKind =
  | "domain"
  | "category"
  | "subcategory"
  | "tag";

export interface OrganizationEditorParent {
  id: string;
  name: string;
}

export interface OrganizationEditorDraft {
  name: string;
  description: string;
  color: string;
  icon: string;
  parentId: string;
}

export interface OrganizationEditorEntity {
  id: string;
  version: number;
  name: string;
  description?: string;
  color?: string;
  icon?: string;
}

export interface OrganizationEditorTarget {
  kind: OrganizationEditorKind;
  parentId?: string;
  entity?: OrganizationEditorEntity;
}

export function createOrganizationEditDraft(
  target: OrganizationEditorTarget,
): OrganizationEditorDraft {
  if (!target.entity) {
    return createOrganizationDraft(target.parentId);
  }

  return {
    name: target.entity.name,
    description: target.entity.description ?? "",
    color: target.entity.color ?? "",
    icon: target.entity.icon ?? "",
    parentId: target.parentId ?? "",
  };
}

export const ORGANIZATION_EDITOR_LABELS = {
  domain: "Domain",
  category: "Category",
  subcategory: "Subcategory",
  tag: "Tag",
} as const;

export const ORGANIZATION_COLORS = [
  "#22c55e",
  "#14b8a6",
  "#06b6d4",
  "#3b82f6",
  "#6366f1",
  "#8b5cf6",
  "#a855f7",
  "#ec4899",
  "#ef4444",
  "#f97316",
  "#eab308",
  "#64748b",
] as const;

export function createOrganizationDraft(
  parentId = "",
): OrganizationEditorDraft {
  return {
    name: "",
    description: "",
    color: "",
    icon: "",
    parentId,
  };
}

export function isOrganizationDraftDirty(
  draft: OrganizationEditorDraft,
  initial: OrganizationEditorDraft,
): boolean {
  return (
    draft.name !== initial.name ||
    draft.description !== initial.description ||
    draft.color !== initial.color ||
    draft.icon !== initial.icon ||
    draft.parentId !== initial.parentId
  );
}
