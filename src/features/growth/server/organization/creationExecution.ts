import "server-only";

import type { Transaction } from "firebase-admin/firestore";

import { isDeepStrictEqual } from "node:util";

import { COLLECTIONS } from "@/config/database";

import {
  growthAdminDocument,
} from "@/lib/firebase/growthAdminReferences";

import {
  growthDomainSchema,
  growthCategorySchema,
  growthSubcategorySchema,
  growthTagSchema,
} from "@/lib/validation/growth/organizationDocuments";

import {
  createGrowthEntityMetadata,
} from "@/features/growth/persistence/entityMetadata";

import {
  assertGrowthControlledMetadata,
} from "@/features/growth/persistence/immutableMetadata";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import type {
  GrowthDomain,
  GrowthCategory,
  GrowthSubcategory,
  GrowthTag,
} from "@/types/growth/organization";

import type {
  GrowthDocumentLoadingContext,
} from "./documentLoadingContracts";

import type {
  GrowthConstructedEntity,
} from "./entityConstruction";

import type {
  GrowthPreparedReservationAcquisition,
} from "./nameReservationPreparation";

import {
  deriveGrowthEntityReservationIdentity,
  type GrowthReservationIdentityEntity,
} from "./entityReservationIdentity";

import {
  acquireGrowthOrganizationNameReservation,
} from "./nameReservationAcquisition";

/* =========================================================
   Creation execution contracts
========================================================= */

export interface GrowthCreationExecutionContext
  extends GrowthDocumentLoadingContext {
  readonly transaction: Transaction;

  readonly generatedEntityId: string;

  readonly timestamp: string;
}

export type GrowthPreparedCreation =
  | {
      readonly kind: "domain";
      readonly constructed:
        GrowthConstructedEntity<GrowthDomain>;
    }
  | {
      readonly kind: "category";
      readonly constructed:
        GrowthConstructedEntity<GrowthCategory>;
    }
  | {
      readonly kind: "subcategory";
      readonly constructed:
        GrowthConstructedEntity<GrowthSubcategory>;
    }
  | {
      readonly kind: "tag";
      readonly constructed:
        GrowthConstructedEntity<GrowthTag>;
    };

export interface GrowthCreationExecutionInput {
  readonly creation: GrowthPreparedCreation;

  readonly reservation:
    GrowthPreparedReservationAcquisition;
}

/* =========================================================
   Integrity enforcement
========================================================= */

function creationIntegrityError(
  message: string,
): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

/* =========================================================
   Canonical creation resolution
========================================================= */

function resolveCreation(
  creation: GrowthPreparedCreation,
) {
  switch (creation.kind) {
    case "domain":
      return {
        collection: COLLECTIONS.GROWTH_DOMAINS,
        identity: {
          kind: "domain",
          entity: parseCanonicalGrowthDocument(
            creation.constructed.document,
            growthDomainSchema,
          ),
        } satisfies GrowthReservationIdentityEntity,
      };

    case "category":
      return {
        collection: COLLECTIONS.GROWTH_CATEGORIES,
        identity: {
          kind: "category",
          entity: parseCanonicalGrowthDocument(
            creation.constructed.document,
            growthCategorySchema,
          ),
        } satisfies GrowthReservationIdentityEntity,
      };

    case "subcategory":
      return {
        collection: COLLECTIONS.GROWTH_CATEGORIES,
        identity: {
          kind: "subcategory",
          entity: parseCanonicalGrowthDocument(
            creation.constructed.document,
            growthSubcategorySchema,
          ),
        } satisfies GrowthReservationIdentityEntity,
      };

    case "tag":
      return {
        collection: COLLECTIONS.GROWTH_TAGS,
        identity: {
          kind: "tag",
          entity: parseCanonicalGrowthDocument(
            creation.constructed.document,
            growthTagSchema,
          ),
        } satisfies GrowthReservationIdentityEntity,
      };

    default:
      return creationIntegrityError(
        "Unsupported organization creation kind.",
      );
  }
}

/* =========================================================
   Transactional creation execution

   All authoritative reads must already be complete.

   This utility stages writes in the supplied transaction.
   It does not commit the transaction or create a receipt.

   Failures must propagate to the transaction runner.
========================================================= */

export function executeGrowthOrganizationCreation(
  context: GrowthCreationExecutionContext,
  input: GrowthCreationExecutionInput,
): void {
  const {
    creation,
    reservation,
  } = input;

  const resolved = resolveCreation(creation);

  const entity = resolved.identity.entity;

  /* -------------------------------------------------------
     Verify entity and document agreement
  ------------------------------------------------------- */

  if (
    !isDeepStrictEqual(
      entity,
      creation.constructed.entity,
    )
  ) {
    creationIntegrityError(
      "Constructed organization entity does not match its document.",
    );
  }

  /* -------------------------------------------------------
     Verify trusted creation metadata
  ------------------------------------------------------- */

  const metadata = createGrowthEntityMetadata({
    documentId: context.generatedEntityId,
    userId: context.userId,
    timestamp: context.timestamp,
  });

  assertGrowthControlledMetadata(
    entity,
    metadata,
  );

  if (entity.archivedAt !== undefined) {
    creationIntegrityError(
      "New organization entities cannot be archived.",
    );
  }

  /* -------------------------------------------------------
     Verify prepared reservation identity
  ------------------------------------------------------- */

  if (reservation.entityId !== entity.id) {
    creationIntegrityError(
      "Prepared reservation does not match the created entity.",
    );
  }

  const expectedIdentity =
    deriveGrowthEntityReservationIdentity(
      resolved.identity,
    );

  if (
    !isDeepStrictEqual(
      reservation.destination.identity,
      expectedIdentity,
    )
  ) {
    creationIntegrityError(
      "Prepared reservation identity does not match the created entity.",
    );
  }

  /* -------------------------------------------------------
     Resolve authoritative entity reference
  ------------------------------------------------------- */

  const reference = growthAdminDocument(
    context.database,
    context.userId,
    resolved.collection,
    context.generatedEntityId,
  );

  /* -------------------------------------------------------
     Stage reservation and entity creation

     The reservation utility independently verifies
     transaction provenance and destination availability.

     Both writes must commit atomically with the receipt.
  ------------------------------------------------------- */

  acquireGrowthOrganizationNameReservation(
    context,
    {
      loaded: reservation.destination,
      entityId: entity.id,
      timestamp: context.timestamp,
    },
  );

  context.transaction.create(
    reference,
    creation.constructed.document,
  );
}
