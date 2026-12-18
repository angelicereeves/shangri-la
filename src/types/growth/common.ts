import type {
  BaseEntity,
  EntityId,
  UserId,
  ISODateTime,
  DateKey,
} from "@/types/common";

import type {
  GrowthOrganizationKind,
} from "@/config/growth";

/* =========================================================
   Growth identifiers and versions
========================================================= */

export type GrowthEntityId = EntityId;

export type GrowthOperationId = EntityId;

export type GrowthSchemaVersion = number;

export type GrowthEntityVersion = number;

export type GrowthRevisionNumber = number;

export type GrowthProjectionVersion = number;

export type GrowthEventSequence = number;

/* =========================================================
   Common mutable entity contract
========================================================= */

export interface GrowthEntity extends BaseEntity {
  readonly id: GrowthEntityId;

  readonly userId: UserId;

  readonly createdAt: ISODateTime;

  schemaVersion: GrowthSchemaVersion;

  version: GrowthEntityVersion;
}

/* =========================================================
   Optional entity capabilities
========================================================= */

export interface GrowthArchivableFields {
  archivedAt?: ISODateTime;
}

export interface GrowthFavoriteFields {
  favorite: boolean;
}

export interface GrowthOrderedFields {
  order: number;
}

export interface GrowthSearchFields {
  normalizedTitle: string;
}

/* =========================================================
   Organization references
========================================================= */

export type GrowthOrganizationReference = {
  [Kind in GrowthOrganizationKind]: {
    kind: Kind;
    id: GrowthEntityId;
  };
}[GrowthOrganizationKind];

export interface GrowthOrganizationFields {
  organization?: GrowthOrganizationReference;

  tagIds: GrowthEntityId[];
}

/* =========================================================
   Regional time contracts
========================================================= */

export interface GrowthRegionalDate {
  dateKey: DateKey;

  timezone: string;
}

export interface GrowthRegionalOccurrence
  extends GrowthRegionalDate {
  occurredAt: ISODateTime;
}

/* =========================================================
   Entity identity
========================================================= */

export interface GrowthEntityIdentity {
  readonly id: GrowthEntityId;

  readonly userId: UserId;
}

/* =========================================================
   Concurrency contracts
========================================================= */

export interface GrowthVersionExpectation {
  expectedVersion: GrowthEntityVersion;
}

/* =========================================================
   Historical reference snapshots
========================================================= */

export interface GrowthReferenceSnapshot {
  readonly entityId: GrowthEntityId;

  readonly titleAtRecording: string;
}

/* =========================================================
   Common projection metadata
========================================================= */

export interface GrowthProjectionMetadata {
  projectionVersion: GrowthProjectionVersion;
}
