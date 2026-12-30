import type {
  RelationshipResourceReference,
  ResourceSharingMode,
} from "./resources";

export const SHARING_GRANT_STATUSES = [
  "active",
  "revoked",
] as const;

export type SharingGrantStatus =
  (typeof SHARING_GRANT_STATUSES)[number];

export interface RelationshipSharingGrant {
  readonly id: string;

  readonly ownerUserId: string;
  readonly relationshipId: string;

  readonly connectionId: string | null;
  readonly recipientUserId: string | null;

  readonly resource: RelationshipResourceReference;

  readonly mode: ResourceSharingMode;

  readonly capabilities: readonly string[];

  readonly status: SharingGrantStatus;

  readonly revision: number;

  readonly createdAt: string;
  readonly updatedAt: string;

  readonly revokedAt: string | null;
  readonly revokedByUserId: string | null;
}

export interface ResolvedResourcePermissions {
  readonly canView: boolean;
  readonly canCollaborate: boolean;
  readonly canManageSharing: boolean;

  readonly capabilities: readonly string[];
}

export interface SharingGrantSelection {
  readonly relationshipId: string;
  readonly resource: RelationshipResourceReference;

  readonly mode: ResourceSharingMode;
  readonly capabilities: readonly string[];
}

export interface BulkSharingSelection {
  readonly selections:
    readonly SharingGrantSelection[];
}

export interface BulkSharingResult {
  readonly grants:
    readonly RelationshipSharingGrant[];

  readonly createdCount: number;
  readonly unchangedCount: number;
}

export interface SharingGrantPage {
  readonly items:
    readonly RelationshipSharingGrant[];

  readonly nextCursor: string | null;
}
