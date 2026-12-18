import type {
  UserId,
  ISODateTime,
} from "@/types/common";

import type {
  GrowthEntityId,
  GrowthOperationId,
  GrowthSchemaVersion,
  GrowthEventSequence,
  GrowthRevisionNumber,
} from "./common";

import type {
  GrowthReferenceEntityType,
} from "./associations";

/* =========================================================
   Immutable historical identity
========================================================= */

export interface GrowthHistoricalIdentity {
  readonly id: GrowthEntityId;

  readonly userId: UserId;

  readonly schemaVersion: GrowthSchemaVersion;
}

/* =========================================================
   Historical event foundation
========================================================= */

/**
 * Sequence represents recording order.
 *
 * occurredAt represents when the event actually happened.
 * recordedAt represents when the event was persisted.
 *
 * Historical events may be recorded retrospectively.
 */
export interface GrowthHistoricalEvent
  extends GrowthHistoricalIdentity {
  readonly entityId: GrowthEntityId;

  readonly sequence: GrowthEventSequence;

  readonly occurredAt: ISODateTime;

  readonly recordedAt: ISODateTime;

  readonly operationId: GrowthOperationId;
}

/* =========================================================
   Revision actions
========================================================= */

export const GROWTH_REVISION_ACTIONS = [
  "created",
  "corrected",
  "voided",
  "restored",
] as const;

export type GrowthRevisionAction =
  (typeof GROWTH_REVISION_ACTIONS)[number];

/* =========================================================
   Revision-supported entity types
========================================================= */

export const GROWTH_REVISION_ENTITY_TYPES = [
  "skill-assessment",
  "practice-session",
  "career-history",
] as const satisfies readonly GrowthReferenceEntityType[];

export type GrowthRevisionEntityType =
  (typeof GROWTH_REVISION_ENTITY_TYPES)[number];

/* =========================================================
   Revision chain metadata
========================================================= */

export type GrowthRevisionChain =
  | {
      readonly action: "created";

      readonly revisionNumber: 1;

      readonly previousRevisionId?: never;
    }
  | {
      readonly action: Exclude<
        GrowthRevisionAction,
        "created"
      >;

      readonly revisionNumber: GrowthRevisionNumber;

      readonly previousRevisionId: GrowthEntityId;
    };

/* =========================================================
   Historical revision metadata
========================================================= */

export interface GrowthRevisionMetadata<
  Kind extends GrowthRevisionEntityType =
    GrowthRevisionEntityType,
> extends GrowthHistoricalIdentity {
  readonly entityType: Kind;

  readonly entityId: GrowthEntityId;

  readonly operationId: GrowthOperationId;

  readonly recordedAt: ISODateTime;

  readonly reason?: string;
}

/* =========================================================
   Revision envelope
========================================================= */

/**
 * Domain-specific revision types must supply an explicit,
 * validated snapshot contract.
 *
 * This generic envelope is not a persistence schema.
 */
export type GrowthRevisionEnvelope<
  Kind extends GrowthRevisionEntityType,
  Snapshot,
> =
  GrowthRevisionMetadata<Kind> &
  GrowthRevisionChain & {
    readonly snapshot: Readonly<Snapshot>;
  };

/* =========================================================
   Current revision pointer
========================================================= */

export interface GrowthRevisionPointer {
  currentRevisionId: GrowthEntityId;

  revisionNumber: GrowthRevisionNumber;
}
