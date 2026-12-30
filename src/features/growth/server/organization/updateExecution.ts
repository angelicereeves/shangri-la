import "server-only";

import type { Transaction } from "firebase-admin/firestore";

import { isDeepStrictEqual } from "node:util";

import { COLLECTIONS } from "@/config/database";

import {
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  growthDomainSchema,
  growthCategorySchema,
  growthSubcategorySchema,
  growthTagSchema,
} from "@/lib/validation/growth/organizationDocuments";

import type {
  GrowthDomain,
  GrowthCategory,
  GrowthSubcategory,
  GrowthTag,
} from "@/types/growth/organization";

import type {
  GrowthDocumentLoadingContext,
} from "./documentLoadingContracts";

import {
  prepareGrowthDomainUpdate,
  prepareGrowthCategoryUpdate,
  prepareGrowthSubcategoryUpdate,
  prepareGrowthTagUpdate,
  type GrowthPreparedOrganizationUpdate,
  type GrowthOrganizationUpdateContext,
  type GrowthUpdatableOrganizationEntity,
} from "./updatePreparation";

import {
  deriveGrowthEntityReservationIdentity,
  type GrowthReservationIdentityEntity,
} from "./entityReservationIdentity";

import type {
  GrowthPreparedReservationTransition,
} from "./nameReservationPreparation";

import {
  transferGrowthOrganizationNameReservation,
} from "./nameReservationTransfer";

/* =========================================================
   Execution contracts
========================================================= */

export interface GrowthUpdateExecutionContext
  extends GrowthDocumentLoadingContext,
    GrowthOrganizationUpdateContext {
  readonly transaction: Transaction;
}

interface GrowthPreparedUpdateEntry<Entity> {
  readonly stored: Readonly<Entity>;

  readonly prepared:
    GrowthPreparedOrganizationUpdate<Entity>;
}

export type GrowthPreparedUpdate =
  | (
      GrowthPreparedUpdateEntry<GrowthDomain> & {
        readonly kind: "domain";
      }
    )
  | (
      GrowthPreparedUpdateEntry<GrowthCategory> & {
        readonly kind: "category";
      }
    )
  | (
      GrowthPreparedUpdateEntry<GrowthSubcategory> & {
        readonly kind: "subcategory";
      }
    )
  | (
      GrowthPreparedUpdateEntry<GrowthTag> & {
        readonly kind: "tag";
      }
    );

export interface GrowthUpdateExecutionInput {
  readonly update: GrowthPreparedUpdate;

  readonly reservation:
    GrowthPreparedReservationTransition;
}

/* =========================================================
   Integrity failures
========================================================= */

function updateIntegrityError(
  message: string,
): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

/* =========================================================
   Reconstruct intermediate update candidate

   Preparation owns metadata advancement. Reconstruct
   the intermediate candidate using the stored metadata,
   then independently repeat preparation to verify that
   the supplied result is consistent with trusted inputs.
========================================================= */

function reconstructCandidate<
  Entity extends GrowthUpdatableOrganizationEntity,
>(
  stored: Readonly<Entity>,
  prepared: GrowthPreparedOrganizationUpdate<Entity>,
): Entity {
  return {
    ...prepared.entity,
    id: stored.id,
    userId: stored.userId,
    schemaVersion: stored.schemaVersion,
    version: stored.version,
    createdAt: stored.createdAt,
    updatedAt: stored.updatedAt,
  };
}

/* =========================================================
   Prepared update verification
========================================================= */

function assertPreparedUpdateAgreement<Entity>(
  supplied: GrowthPreparedOrganizationUpdate<Entity>,
  expected: GrowthPreparedOrganizationUpdate<Entity>,
): void {
  if (
    !isDeepStrictEqual(supplied, expected)
  ) {
    updateIntegrityError(
      "Prepared organization update does not match trusted update preparation.",
    );
  }
}

/* =========================================================
   Resolve entity kind and canonical update

   Category and subcategory documents share the same
   collection but retain distinct validation schemas.
========================================================= */

function resolveUpdate(
  context: GrowthUpdateExecutionContext,
  update: GrowthPreparedUpdate,
) {
  switch (update.kind) {
    case "domain": {
      const stored = parseCanonicalGrowthDocument(
        update.stored,
        growthDomainSchema,
      );

      const prepared = prepareGrowthDomainUpdate(
        context,
        {
          stored,
          candidate: reconstructCandidate(
            stored,
            update.prepared,
          ),
          changed: update.prepared.changed,
        },
      );

      assertPreparedUpdateAgreement(
        update.prepared,
        prepared,
      );

      return {
        collection: COLLECTIONS.GROWTH_DOMAINS,
        prepared,
        source: {
          kind: "domain",
          entity: stored,
        } satisfies GrowthReservationIdentityEntity,
        destination: {
          kind: "domain",
          entity: prepared.entity,
        } satisfies GrowthReservationIdentityEntity,
      };
    }

    case "category": {
      const stored = parseCanonicalGrowthDocument(
        update.stored,
        growthCategorySchema,
      );

      const prepared = prepareGrowthCategoryUpdate(
        context,
        {
          stored,
          candidate: reconstructCandidate(
            stored,
            update.prepared,
          ),
          changed: update.prepared.changed,
        },
      );

      assertPreparedUpdateAgreement(
        update.prepared,
        prepared,
      );

      return {
        collection: COLLECTIONS.GROWTH_CATEGORIES,
        prepared,
        source: {
          kind: "category",
          entity: stored,
        } satisfies GrowthReservationIdentityEntity,
        destination: {
          kind: "category",
          entity: prepared.entity,
        } satisfies GrowthReservationIdentityEntity,
      };
    }

    case "subcategory": {
      const stored = parseCanonicalGrowthDocument(
        update.stored,
        growthSubcategorySchema,
      );

      const prepared = prepareGrowthSubcategoryUpdate(
        context,
        {
          stored,
          candidate: reconstructCandidate(
            stored,
            update.prepared,
          ),
          changed: update.prepared.changed,
        },
      );

      assertPreparedUpdateAgreement(
        update.prepared,
        prepared,
      );

      return {
        collection: COLLECTIONS.GROWTH_CATEGORIES,
        prepared,
        source: {
          kind: "subcategory",
          entity: stored,
        } satisfies GrowthReservationIdentityEntity,
        destination: {
          kind: "subcategory",
          entity: prepared.entity,
        } satisfies GrowthReservationIdentityEntity,
      };
    }

    case "tag": {
      const stored = parseCanonicalGrowthDocument(
        update.stored,
        growthTagSchema,
      );

      const prepared = prepareGrowthTagUpdate(
        context,
        {
          stored,
          candidate: reconstructCandidate(
            stored,
            update.prepared,
          ),
          changed: update.prepared.changed,
        },
      );

      assertPreparedUpdateAgreement(
        update.prepared,
        prepared,
      );

      return {
        collection: COLLECTIONS.GROWTH_TAGS,
        prepared,
        source: {
          kind: "tag",
          entity: stored,
        } satisfies GrowthReservationIdentityEntity,
        destination: {
          kind: "tag",
          entity: prepared.entity,
        } satisfies GrowthReservationIdentityEntity,
      };
    }

    default:
      return updateIntegrityError(
        "Unsupported organization update kind.",
      );
  }
}

/* =========================================================
   Reservation transition agreement
========================================================= */

function assertReservationTransitionAgreement(
  source: GrowthReservationIdentityEntity,
  destination: GrowthReservationIdentityEntity,
  reservation: GrowthPreparedReservationTransition,
): void {
  if (
    reservation.entityId !== source.entity.id ||
    reservation.entityId !== destination.entity.id
  ) {
    updateIntegrityError(
      "Prepared reservation transition does not match the updated entity.",
    );
  }

  const sourceIdentity =
    deriveGrowthEntityReservationIdentity(source);

  const destinationIdentity =
    deriveGrowthEntityReservationIdentity(destination);

  if (
    !isDeepStrictEqual(
      reservation.source.identity,
      sourceIdentity,
    )
  ) {
    updateIntegrityError(
      "Prepared source reservation does not match the stored entity.",
    );
  }

  if (
    !isDeepStrictEqual(
      reservation.destination.identity,
      destinationIdentity,
    )
  ) {
    updateIntegrityError(
      "Prepared destination reservation does not match the updated entity.",
    );
  }

  const identityChanged =
    !isDeepStrictEqual(
      sourceIdentity,
      destinationIdentity,
    );

  if (
    reservation.changed !== identityChanged
  ) {
    updateIntegrityError(
      "Prepared reservation transition change indicator is inconsistent.",
    );
  }

  if (reservation.source.status !== "existing") {
    updateIntegrityError(
      "Organization updates require an existing source reservation.",
    );
  }

  if (
    reservation.changed &&
    reservation.destination.status !== "missing"
  ) {
    updateIntegrityError(
      "Changed reservation identities require an available destination.",
    );
  }

  if (
    !reservation.changed &&
    reservation.destination.status !== "existing"
  ) {
    updateIntegrityError(
      "Unchanged reservation identities require an existing destination.",
    );
  }
}

/* =========================================================
   Shared organization update execution

   All preparation and integrity checks occur before
   writes are staged.

   Reservation transfer owns reservation provenance,
   ownership, availability, and reference validation.

   Full document replacement removes optional fields
   that are absent from the canonical updated document.
========================================================= */

export function executeGrowthOrganizationUpdate(
  context: GrowthUpdateExecutionContext,
  input: GrowthUpdateExecutionInput,
): void {
  const {
    update,
    reservation,
  } = input;

  const resolved = resolveUpdate(
    context,
    update,
  );

  assertReservationTransitionAgreement(
    resolved.source,
    resolved.destination,
    reservation,
  );

  if (
    !resolved.prepared.changed &&
    reservation.changed
  ) {
    updateIntegrityError(
      "An unchanged organization update cannot transfer its reservation.",
    );
  }

  const reference = growthAdminDocument(
    context.database,
    context.userId,
    resolved.collection,
    context.documentId,
  );

  transferGrowthOrganizationNameReservation(
    context,
    {
      source: reservation.source,
      destination: reservation.destination,
      entityId: reservation.entityId,
      timestamp: context.timestamp,
    },
  );

  if (!resolved.prepared.changed) {
    return;
  }

  context.transaction.set(
    reference,
    resolved.prepared.document,
  );
}
