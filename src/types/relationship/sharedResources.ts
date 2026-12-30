import type {
  RelationshipResourceReference,
  RelationshipResourceSummary,
} from "./resources";

import type {
  ResolvedResourcePermissions,
} from "./sharing";

export type SharedResourceValue =
  | string
  | number
  | boolean
  | null
  | readonly SharedResourceValue[]
  | {
      readonly [key: string]: SharedResourceValue;
    };

export interface SharedResourceAccess {
  readonly grantId: string;
  readonly connectionId: string;

  readonly resource:
    RelationshipResourceReference;

  readonly grantRevision: number;

  readonly permissions:
    ResolvedResourcePermissions;
}

export interface SharedResourceView
  extends SharedResourceAccess {
  readonly summary:
    RelationshipResourceSummary;

  readonly content: {
    readonly [key: string]: SharedResourceValue;
  };
}

export interface SharedResourceListItem
  extends SharedResourceAccess {
  readonly summary:
    RelationshipResourceSummary;
}

export interface SharedResourcePage {
  readonly items:
    readonly SharedResourceListItem[];

  readonly nextCursor: string | null;
}
