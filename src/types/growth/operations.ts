import type {
  UserId,
  ISODateTime,
} from "@/types/common";

import type {
  GrowthEntityId,
  GrowthEntityVersion,
  GrowthOperationId,
  GrowthSchemaVersion,
} from "./common";

/* =========================================================
   Operation namespaces
========================================================= */

export const GROWTH_OPERATION_NAMESPACES = [
  "organization",
  "skill",
  "learning",
  "practice",
  "path",
  "personal",
  "career",
  "job",
  "achievement",
  "resource",
] as const;

export type GrowthOperationNamespace =
  (typeof GROWTH_OPERATION_NAMESPACES)[number];

/**
 * Naming convention only.
 *
 * The server must use an explicit operation allowlist
 * and strict domain-specific payload schemas.
 */
export type GrowthOperationType =
  `${GrowthOperationNamespace}.${string}`;

/* =========================================================
   Mutation request envelope
========================================================= */

export interface GrowthMutationRequest<
  Operation extends GrowthOperationType,
  Payload,
> {
  readonly operationId: GrowthOperationId;

  readonly operationType: Operation;

  readonly payload: Payload;
}

/* =========================================================
   Versioned entity mutation payload
========================================================= */

export interface GrowthVersionedMutationPayload {
  readonly entityId: GrowthEntityId;

  readonly expectedVersion: GrowthEntityVersion;
}

/* =========================================================
   Mutation result contracts
========================================================= */

export interface GrowthEntityMutationResult {
  readonly entityId: GrowthEntityId;

  readonly version: GrowthEntityVersion;

  readonly changed: boolean;
}

export interface GrowthMutationSuccess<Result> {
  readonly success: true;

  readonly data: Result;
}

/* =========================================================
   Operation receipts
========================================================= */

/**
 * Internal server-owned persistence record.
 *
 * Receipt creation must be atomic with the mutation.
 * Result must have an explicit operation-specific schema.
 */
export interface GrowthOperationReceipt<
  Operation extends GrowthOperationType,
  Result,
> {
  readonly id: GrowthOperationId;

  readonly userId: UserId;

  readonly schemaVersion: GrowthSchemaVersion;

  readonly operationType: Operation;

  readonly requestFingerprint: string;

  readonly result: Readonly<Result>;

  readonly completedAt: ISODateTime;
}

/* =========================================================
   Operation receipt resolution
========================================================= */

export type GrowthReceiptResolution<Result> =
  | {
      readonly state: "not-found";
    }
  | {
      readonly state: "replay";

      readonly result: Readonly<Result>;
    }
  | {
      readonly state: "conflict";
    };
