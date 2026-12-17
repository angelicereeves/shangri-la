import "server-only";

import type {
  Firestore,
  Transaction,
  DocumentReference,
} from "firebase-admin/firestore";

import {
  growthAdminUniqueKeyDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  growthUserIdSchema,
} from "@/lib/validation/growth/primitives";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  deriveGrowthOrganizationNameReservationId,
} from "./nameReservationIdentity";

import {
  parseGrowthOrganizationNameReservation,
} from "./nameReservationDocuments";

import type {
  GrowthOrganizationNameReservation,
  GrowthOrganizationNameReservationIdentity,
} from "@/types/growth/organizationNameReservation";

/* =========================================================
   Transactional reservation loading context
========================================================= */

export interface GrowthNameReservationLoadingContext {
  readonly userId: string;

  readonly database: Firestore;

  readonly transaction: Transaction;
}

/* =========================================================
   Reservation loading results
========================================================= */

interface GrowthNameReservationLoadingResultBase {
  readonly reference: DocumentReference;

  readonly documentId: string;

  readonly identity:
    GrowthOrganizationNameReservationIdentity;
}

export type GrowthNameReservationLoadingResult =
  | (
      GrowthNameReservationLoadingResultBase & {
        readonly status: "missing";

        readonly reservation?: never;
      }
    )
  | (
      GrowthNameReservationLoadingResultBase & {
        readonly status: "existing";

        readonly reservation:
          Readonly<GrowthOrganizationNameReservation>;
      }
    );

/* =========================================================
   Private reservation loading provenance

   Registration is deliberately not exported.

   Only successful authoritative loading can establish
   provenance for a reservation result.
========================================================= */

interface GrowthNameReservationProvenance {
  readonly context: GrowthNameReservationLoadingContext;

  readonly userId: string;

  readonly database: Firestore;

  readonly transaction: Transaction;

  readonly reference: DocumentReference;

  readonly referenceId: string;

  readonly referencePath: string;
}

const reservationProvenance = new WeakMap<
  GrowthNameReservationLoadingResult,
  GrowthNameReservationProvenance
>();

function registerLoadedReservation<
  Result extends GrowthNameReservationLoadingResult,
>(
  context: GrowthNameReservationLoadingContext,
  result: Result,
): Result {
  Object.freeze(result.identity.scope);
  Object.freeze(result.identity);

  if (result.status === "existing") {
    Object.freeze(result.reservation.scope);
    Object.freeze(result.reservation);
  }

  Object.freeze(result);

  reservationProvenance.set(
    result,
    Object.freeze({
      context,
      userId: context.userId,
      database: context.database,
      transaction: context.transaction,
      reference: result.reference,
      referenceId: result.reference.id,
      referencePath: result.reference.path,
    }),
  );

  return result;
}

/* =========================================================
   Authoritative provenance assertion

   This assertion performs no Firestore reads or writes.

   A structurally identical copy is not an authoritative
   loading result.

   Results are bound to the exact execution context that
   loaded them. Each transaction attempt must construct
   a fresh context and use that same context throughout
   its reservation reads and mutations.
========================================================= */

export function assertGrowthNameReservationProvenance(
  context: GrowthNameReservationLoadingContext,
  loaded: GrowthNameReservationLoadingResult,
): void {
  const provenance =
    reservationProvenance.get(loaded);

  if (!provenance) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Reservation result has no authoritative loading provenance.",
    );
  }

  if (
    provenance.context !== context ||
    provenance.userId !== context.userId ||
    provenance.database !== context.database ||
    provenance.transaction !== context.transaction
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Reservation result belongs to a different loading context.",
    );
  }

  if (
    provenance.reference !== loaded.reference ||
    provenance.referenceId !== loaded.reference.id ||
    provenance.referencePath !== loaded.reference.path ||
    provenance.referenceId !== loaded.documentId
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Reservation reference has changed since loading.",
    );
  }
}

/* =========================================================
   Authoritative transactional reservation loading

   This function performs reads only.

   It does not acquire, release, transfer, or repair
   reservation documents.
========================================================= */

export async function loadGrowthOrganizationNameReservation(
  context: GrowthNameReservationLoadingContext,
  identity: GrowthOrganizationNameReservationIdentity,
): Promise<GrowthNameReservationLoadingResult> {
  const {
    userId: requestedUserId,
    database,
    transaction,
  } = context;

  const userResult =
    growthUserIdSchema.safeParse(requestedUserId);

  if (
    !userResult.success ||
    userResult.data !== requestedUserId
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid reservation loading owner.",
    );
  }

  const userId = userResult.data;

  const canonicalIdentity = structuredClone(identity);

  const documentId =
    deriveGrowthOrganizationNameReservationId(
      canonicalIdentity,
    );

  const reference = growthAdminUniqueKeyDocument(
    database,
    userId,
    documentId,
  );

  const referenceId = reference.id;
  const referencePath = reference.path;

  if (referenceId !== documentId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Reservation reference identifier does not match its identity.",
    );
  }

  const snapshot =
    await transaction.get(reference);

  if (
    context.userId !== userId ||
    context.database !== database ||
    context.transaction !== transaction
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Reservation loading context changed during the read.",
    );
  }

  if (
    reference.id !== referenceId ||
    reference.path !== referencePath
  ) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Reservation reference changed during the read.",
    );
  }

  if (snapshot.id !== documentId) {
    throw new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Reservation snapshot identifier does not match its reference.",
    );
  }

  if (!snapshot.exists) {
    return registerLoadedReservation(
      context,
      {
        status: "missing",
        reference,
        documentId,
        identity: canonicalIdentity,
      },
    );
  }

  const reservation =
    parseGrowthOrganizationNameReservation(
      snapshot.data(),
      {
        documentId,
        userId,
        identity: canonicalIdentity,
      },
    );

  return registerLoadedReservation(
    context,
    {
      status: "existing",
      reference,
      documentId,
      identity: canonicalIdentity,
      reservation,
    },
  );
}

// The runner creates a new context for each retry. A transaction can read
// the same document twice before staging writes, so track canonical IDs.
const stagedReservations = new WeakMap<GrowthNameReservationLoadingContext, Set<string>>();

export function consumeGrowthNameReservations(
  context: GrowthNameReservationLoadingContext,
  ...loads: GrowthNameReservationLoadingResult[]
): void {
  const staged = stagedReservations.get(context) ?? new Set<string>();
  for (const loaded of loads) {
    assertGrowthNameReservationProvenance(context, loaded);
    if (staged.has(loaded.documentId)) {
      throw new GrowthDomainError(
        "INTEGRITY_ERROR",
        "Reservation already staged in this transaction attempt.",
      );
    }
  }
  for (const loaded of loads) staged.add(loaded.documentId);
  stagedReservations.set(context, staged);
}
