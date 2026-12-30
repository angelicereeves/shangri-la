export const RELATIONSHIP_RESOURCE_MODULES = [
  "schedule",
  "habits",
  // Journal is intentionally private and cannot participate
  // in Relationship resource sharing or collaboration.
  "goals",
  "growth",
  "wellness",
] as const;

export type RelationshipResourceModule =
  (typeof RELATIONSHIP_RESOURCE_MODULES)[number];

export const RESOURCE_SHARING_MODES = [
  "associated",
  "shared",
  "collaborative",
] as const;

export type ResourceSharingMode =
  (typeof RESOURCE_SHARING_MODES)[number];

export interface RelationshipResourceReference {
  readonly module: RelationshipResourceModule;
  readonly resourceType: string;
  readonly resourceId: string;
  readonly ownerUserId: string;
}

export interface ResourceCapability {
  readonly id: string;
  readonly label: string;
  readonly description: string;
}

export interface ResourceDefinition {
  readonly module: RelationshipResourceModule;
  readonly resourceType: string;

  readonly singularLabel: string;
  readonly pluralLabel: string;

  readonly supportedModes:
    readonly ResourceSharingMode[];

  readonly collaborativeCapabilities:
    readonly ResourceCapability[];
}

export interface RelationshipResourceSummary {
  readonly reference: RelationshipResourceReference;

  readonly title: string;
  readonly description: string | null;

  readonly categoryId: string | null;
  readonly categoryLabel: string | null;

  readonly archived: boolean;
  readonly updatedAt: string | null;
}
