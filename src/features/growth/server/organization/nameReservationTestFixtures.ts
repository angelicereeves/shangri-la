import { vi } from "vitest";

import type {
  DocumentReference,
  DocumentSnapshot,
} from "firebase-admin/firestore";

import {
  loadGrowthOrganizationNameReservation,
} from "./nameReservationLoader";

import type {
  GrowthNameReservationLoadingContext,
  GrowthNameReservationLoadingResult,
} from "./nameReservationLoader";

import type {
  GrowthExistingNameReservation,
  GrowthMissingNameReservation,
} from "./nameReservationAssertions";

/* =========================================================
   Document-specific transaction read signature

   Firestore Transaction.get has multiple overloads.
   Reservation fixtures use only document reads.
========================================================= */

type ReservationDocumentRead = (
  reference: DocumentReference,
) => Promise<DocumentSnapshot>;

/* =========================================================
   Authoritative reservation test loading

   Only the Firestore snapshot is mocked. Provenance
   registration, identity validation, document parsing
   and immutability remain production behavior.

   This helper must never be imported by production
   mutation handlers.
========================================================= */

export async function loadTestNameReservation(
  context: GrowthNameReservationLoadingContext,
  fixture: GrowthMissingNameReservation,
): Promise<GrowthMissingNameReservation>;

export async function loadTestNameReservation(
  context: GrowthNameReservationLoadingContext,
  fixture: GrowthExistingNameReservation,
): Promise<GrowthExistingNameReservation>;

export async function loadTestNameReservation(
  context: GrowthNameReservationLoadingContext,
  fixture: GrowthNameReservationLoadingResult,
): Promise<GrowthNameReservationLoadingResult>;

export async function loadTestNameReservation(
  context: GrowthNameReservationLoadingContext,
  fixture: GrowthNameReservationLoadingResult,
): Promise<GrowthNameReservationLoadingResult> {
  const get = vi.mocked(
    context.transaction.get as ReservationDocumentRead,
  );

  if (!vi.isMockFunction(get)) {
    throw new Error(
      "Reservation test loading requires a mocked transaction.",
    );
  }

  get.mockImplementationOnce(
    async (reference: DocumentReference) => {
      if (
        reference.id !== fixture.documentId ||
        reference.path !== fixture.reference.path
      ) {
        throw new Error(
          "Unexpected reservation reference in test loading.",
        );
      }

      const snapshot = {
        id: fixture.documentId,
        exists: fixture.status === "existing",
        ref: reference,
        data: () =>
          fixture.status === "existing"
            ? structuredClone(fixture.reservation)
            : undefined,
      };

      return snapshot as unknown as DocumentSnapshot;
    },
  );

  const loaded =
    await loadGrowthOrganizationNameReservation(
      context,
      fixture.identity,
    );

  if (loaded.status !== fixture.status) {
    throw new Error(
      "Authoritative reservation fixture status mismatch.",
    );
  }

  return loaded;
}
