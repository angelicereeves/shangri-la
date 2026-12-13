import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type {
  DocumentReference,
} from "firebase-admin/firestore";

import {
  createGrowthOrganizationNameReservationIdentity,
  deriveGrowthOrganizationNameReservationId,
} from "./nameReservationIdentity";

import {
  assertGrowthNameReservationAvailable,
  assertGrowthNameReservationOwned,
} from "./nameReservationAssertions";

import type {
  GrowthMissingNameReservation,
  GrowthExistingNameReservation,
} from "./nameReservationAssertions";

import type {
  GrowthOrganizationNameScope,
} from "@/types/growth/organization";

const USER_ID = "user-1";
const ENTITY_ID = "entity-1";
const OTHER_ENTITY_ID = "entity-2";
const TIMESTAMP = "2026-12-13T12:00:00.000Z";

const scopes = [
  { kind: "domain" },
  { kind: "category", domainId: "domain-1" },
  { kind: "subcategory", categoryId: "category-1" },
  { kind: "tag" },
] as const;

/* =========================================================
   Reservation assertion fixtures
========================================================= */

function createFixture(
  scope: GrowthOrganizationNameScope = {
    kind: "domain",
  },
  holderId = ENTITY_ID,
) {
  const identity =
    createGrowthOrganizationNameReservationIdentity(
      scope,
      "Development",
    );

  const documentId =
    deriveGrowthOrganizationNameReservationId(
      identity,
    );

  const reference = {
    id: documentId,
    path: `users/${USER_ID}/growthUniqueKeys/${documentId}`,
  } as unknown as DocumentReference;

  const missing: GrowthMissingNameReservation = {
    status: "missing",
    reference,
    documentId,
    identity,
  };

  const existing: GrowthExistingNameReservation = {
    status: "existing",
    reference,
    documentId,
    identity,
    reservation: {
      id: documentId,
      userId: USER_ID,
      entityId: holderId,
      scope: identity.scope,
      normalizedName: identity.normalizedName,
      createdAt: TIMESTAMP,
    },
  };

  return {
    missing,
    existing,
  };
}

/* =========================================================
   Reservation availability
========================================================= */

describe("organization reservation availability", () => {
  it.each(scopes)(
    "accepts an available $kind reservation",
    (scope) => {
      const { missing } = createFixture(scope);

      expect(() =>
        assertGrowthNameReservationAvailable(
          missing,
          ENTITY_ID,
        ),
      ).not.toThrow();
    },
  );

  it.each(scopes)(
    "rejects a $kind reservation held by another entity",
    (scope) => {
      const { existing } = createFixture(
        scope,
        OTHER_ENTITY_ID,
      );

      expect(() =>
        assertGrowthNameReservationAvailable(
          existing,
          ENTITY_ID,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "VALIDATION_FAILED",
        }),
      );
    },
  );

  it.each(scopes)(
    "rejects duplicate acquisition of an owned $kind reservation",
    (scope) => {
      const { existing } = createFixture(scope);

      expect(() =>
        assertGrowthNameReservationAvailable(
          existing,
          ENTITY_ID,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );
    },
  );
});

/* =========================================================
   Reservation ownership
========================================================= */

describe("organization reservation ownership", () => {
  it.each(scopes)(
    "accepts a correctly owned $kind reservation",
    (scope) => {
      const { existing } = createFixture(scope);

      expect(() =>
        assertGrowthNameReservationOwned(
          existing,
          ENTITY_ID,
        ),
      ).not.toThrow();
    },
  );

  it.each(scopes)(
    "rejects a missing $kind reservation",
    (scope) => {
      const { missing } = createFixture(scope);

      expect(() =>
        assertGrowthNameReservationOwned(
          missing,
          ENTITY_ID,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );
    },
  );

  it.each(scopes)(
    "rejects incorrect ownership of a $kind reservation",
    (scope) => {
      const { existing } = createFixture(
        scope,
        OTHER_ENTITY_ID,
      );

      expect(() =>
        assertGrowthNameReservationOwned(
          existing,
          ENTITY_ID,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );
    },
  );
});

/* =========================================================
   Reservation holder validation
========================================================= */

describe("reservation holder identifier validation", () => {
  const invalidIds = [
    "",
    " ",
    "invalid/entity",
    " entity-1",
    "entity-1 ",
  ];

  it.each(invalidIds)(
    "rejects invalid acquisition holder %#",
    (entityId) => {
      const { missing } = createFixture();

      expect(() =>
        assertGrowthNameReservationAvailable(
          missing,
          entityId,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );
    },
  );

  it.each(invalidIds)(
    "rejects invalid ownership holder %#",
    (entityId) => {
      const { existing } = createFixture();

      expect(() =>
        assertGrowthNameReservationOwned(
          existing,
          entityId,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );
    },
  );

  it("prioritizes invalid holder validation over name conflicts", () => {
    const { existing } = createFixture();

    expect(() =>
      assertGrowthNameReservationAvailable(
        existing,
        "",
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );
  });
});

/* =========================================================
   Assertion isolation
========================================================= */

describe("organization reservation assertion isolation", () => {
  it("does not mutate an available reservation", () => {
    const { missing } = createFixture();

    const original = structuredClone(missing);

    assertGrowthNameReservationAvailable(
      missing,
      ENTITY_ID,
    );

    expect(missing).toEqual(original);
  });

  it("does not mutate an owned reservation", () => {
    const { existing } = createFixture();

    const original = structuredClone(existing);

    assertGrowthNameReservationOwned(
      existing,
      ENTITY_ID,
    );

    expect(existing).toEqual(original);
  });

  it("does not mutate a conflicting reservation", () => {
    const { existing } = createFixture(
      { kind: "domain" },
      OTHER_ENTITY_ID,
    );

    const original = structuredClone(existing);

    expect(() =>
      assertGrowthNameReservationAvailable(
        existing,
        ENTITY_ID,
      ),
    ).toThrow();

    expect(existing).toEqual(original);
  });

  it("does not mutate an incorrectly owned reservation", () => {
    const { existing } = createFixture(
      { kind: "domain" },
      OTHER_ENTITY_ID,
    );

    const original = structuredClone(existing);

    expect(() =>
      assertGrowthNameReservationOwned(
        existing,
        ENTITY_ID,
      ),
    ).toThrow();

    expect(existing).toEqual(original);
  });
});
