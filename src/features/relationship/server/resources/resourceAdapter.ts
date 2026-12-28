import "server-only";

import type {
  Transaction,
} from "firebase-admin/firestore";

import type {
  RelationshipResourceReference,
  RelationshipResourceSummary,
  ResourceDefinition,
} from "@/types/relationship/resources";

export interface ResourceDiscoveryRequest {
  readonly ownerUserId: string;
  readonly categoryId?: string;
  readonly afterId?: string;
  readonly limit: number;
}

export interface ResourceDiscoveryPage {
  readonly items:
    readonly RelationshipResourceSummary[];

  readonly nextCursor: string | null;
}

/**
 * Explicitly projected resource content.
 *
 * Adapters must never return raw Firestore
 * documents or unrestricted module snapshots.
 */
export type SharedResourceValue =
  | string
  | number
  | boolean
  | null
  | readonly SharedResourceValue[]
  | {
      readonly [key: string]:
        SharedResourceValue;
    };

export interface SharedResourceContent {
  readonly summary:
    RelationshipResourceSummary;

  readonly content: {
    readonly [key: string]:
      SharedResourceValue;
  };
}

/**
 * Trusted internal adapter.
 *
 * Authorization must be established by the
 * Relationship service before invoking it.
 */
export interface RelationshipResourceAdapter {
  readonly definition: ResourceDefinition;

  discoverOwnedResources(
    request: ResourceDiscoveryRequest,
  ): Promise<ResourceDiscoveryPage>;

  readOwnedSummary(
    transaction: Transaction,
    reference: RelationshipResourceReference,
  ): Promise<RelationshipResourceSummary | null>;

  readSharedContent(
    transaction: Transaction,
    reference: RelationshipResourceReference,
  ): Promise<SharedResourceContent | null>;
}
