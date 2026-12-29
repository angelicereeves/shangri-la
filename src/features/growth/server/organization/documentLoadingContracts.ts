import type {
  Firestore,
  Transaction,
  DocumentReference,
} from "firebase-admin/firestore";

import type {
  GrowthArchiveState,
} from "@/types/growth/lifecycle";

/* =========================================================
   Authoritative document loading context
========================================================= */

export interface GrowthDocumentLoadingContext {
  readonly userId: string;

  readonly database: Firestore;

  readonly transaction: Pick<Transaction, "get">;
}

/* =========================================================
   Archive loading requirements
========================================================= */

export type GrowthDocumentArchivePolicy =
  | "any"
  | GrowthArchiveState;

/* =========================================================
   Mutation target loading
========================================================= */

export interface GrowthMutationTargetLoadingPolicy {
  readonly purpose: "target";

  readonly archive: GrowthDocumentArchivePolicy;

  readonly expectedVersion: number;
}

/* =========================================================
   Reference document loading
========================================================= */

export interface GrowthReferenceLoadingPolicy {
  readonly purpose: "reference";

  readonly archive: GrowthDocumentArchivePolicy;

  readonly expectedVersion?: never;
}

/* =========================================================
   Document loading policy
========================================================= */

export type GrowthDocumentLoadingPolicy =
  | GrowthMutationTargetLoadingPolicy
  | GrowthReferenceLoadingPolicy;

/* =========================================================
   Document loading request
========================================================= */

export interface GrowthDocumentLoadingInput {
  readonly entityId: string;

  readonly policy: GrowthDocumentLoadingPolicy;
}

/* =========================================================
   Authoritative loaded document
========================================================= */

export interface GrowthLoadedDocument<Entity> {
  readonly reference: DocumentReference;

  readonly entity: Readonly<Entity>;
}
