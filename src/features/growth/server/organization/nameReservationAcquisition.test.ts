import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  loadTestNameReservation,
} from "./nameReservationTestFixtures";

import type {
  Firestore,
  Transaction,
  DocumentReference,
} from "firebase-admin/firestore";

import {
  createGrowthOrganizationNameReservationIdentity,
  deriveGrowthOrganizationNameReservationId,
} from "./nameReservationIdentity";

import {
  acquireGrowthOrganizationNameReservation,
} from "./nameReservationAcquisition";

import type {
  GrowthMissingNameReservation,
  GrowthExistingNameReservation,
} from "./nameReservationAssertions";

import type {
  GrowthOrganizationNameScope,
} from "@/types/growth/organization";

const USER_ID = "user-1";
const ENTITY_ID = "entity-1";
const TIMESTAMP = "2026-12-13T12:00:00.000Z";

const scopes = [
  { kind: "domain" },
  { kind: "category", domainId: "domain-1" },
  { kind: "subcategory", categoryId: "category-1" },
  { kind: "tag" },
] as const;

/* =========================================================
   Transactional acquisition fixtures
========================================================= */

async function createFixture(
  scope: GrowthOrganizationNameScope = {
    kind: "domain",
  },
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

  const doc = vi.fn(() => reference);

  const collection = vi.fn(() => ({
    doc,
  }));

  const userDocument = vi.fn(() => ({
    collection,
  }));

  const rootCollection = vi.fn(() => ({
    doc: userDocument,
  }));

  const database = {
    collection: rootCollection,
    doc,
  } as unknown as Firestore;

  const get = vi.fn();
  const create = vi.fn();
  const set = vi.fn();
  const update = vi.fn();
  const remove = vi.fn();

  const transaction = {
    get,
    create,
    set,
    update,
    delete: remove,
  } as unknown as Transaction;

  const context = {
    userId: USER_ID,
    database,
    transaction,
  };

  const missing: GrowthMissingNameReservation = {
    status: "missing",
    reference,
    documentId,
    identity,
  };

  const document = {
    id: documentId,
    userId: USER_ID,
    entityId: ENTITY_ID,
    scope: identity.scope,
    normalizedName: identity.normalizedName,
    createdAt: TIMESTAMP,
  };

  const existing: GrowthExistingNameReservation = {
    status: "existing",
    reference,
    documentId,
    identity,
    reservation: document,
  };

  const authoritativeMissing =
    await loadTestNameReservation(context, missing);

  const authoritativeExisting =
    await loadTestNameReservation(
      context,
      {
      ...existing,
      reservation: {
        ...document,
        entityId:
          (scope.kind === "category" &&
            scope.domainId === ENTITY_ID) ||
          (scope.kind === "subcategory" &&
            scope.categoryId === ENTITY_ID)
            ? "another-entity"
            : ENTITY_ID,
      },
    },
    );

  get.mockClear();

  const input = {
    loaded: authoritativeMissing,
    entityId: ENTITY_ID,
    timestamp: TIMESTAMP,
  };

  function expectNoWrites() {
    expect(create).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  }

  return {
    context,
    identity,
    documentId,
    reference,
    missing: authoritativeMissing,
    existing: authoritativeExisting,
    document,
    input,
    get,
    create,
    set,
    update,
    remove,
    expectNoWrites,
  };
}

/* =========================================================
   Successful reservation acquisition
========================================================= */

describe("transactional reservation acquisition", () => {
  it.each(scopes)(
    "acquires an available $kind reservation",
    async (scope) => {
      const fixture = await createFixture(scope);

      const result =
        acquireGrowthOrganizationNameReservation(
          fixture.context,
          fixture.input,
        );

      expect(result).toEqual(fixture.document);

      expect(fixture.create).toHaveBeenCalledTimes(1);

      expect(fixture.create).toHaveBeenCalledWith(
        fixture.reference,
        fixture.document,
      );
    },
  );

  it.each(scopes)(
    "uses create-only persistence for $kind",
    async (scope) => {
      const fixture = await createFixture(scope);

      acquireGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      );

      expect(fixture.create).toHaveBeenCalledTimes(1);
      expect(fixture.set).not.toHaveBeenCalled();
      expect(fixture.update).not.toHaveBeenCalled();
      expect(fixture.remove).not.toHaveBeenCalled();
    },
  );

  it.each(scopes)(
    "performs no additional reads for $kind",
    async (scope) => {
      const fixture = await createFixture(scope);

      acquireGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      );

      expect(fixture.get).not.toHaveBeenCalled();
    },
  );
});

/* =========================================================
   Reservation conflicts
========================================================= */

describe("transactional reservation acquisition conflicts", () => {
  it.each(scopes)(
    "rejects a $kind reservation held by another entity",
    async (scope) => {
      const fixture = await createFixture(scope);

      const occupied = await loadTestNameReservation(
        fixture.context,
        {
          ...fixture.existing,
          reservation: {
            ...fixture.document,
            entityId: "another-entity",
          },
        },
      );

      fixture.get.mockClear();

      expect(() =>
        acquireGrowthOrganizationNameReservation(
          fixture.context,
          {
            ...fixture.input,
            loaded: occupied,
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "VALIDATION_FAILED",
        }),
      );

      fixture.expectNoWrites();
    },
  );

  it.each(scopes)(
    "rejects duplicate acquisition of an owned $kind reservation",
    async (scope) => {
      const fixture = await createFixture(scope);

      expect(() =>
        acquireGrowthOrganizationNameReservation(
          fixture.context,
          {
            ...fixture.input,
            loaded: fixture.existing,
          },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
    },
  );
});

/* =========================================================
   Reference integrity
========================================================= */

describe("reservation acquisition reference integrity", () => {
  it("rejects a reference belonging to another user", async () => {
    const fixture = await createFixture();

    const loaded: GrowthMissingNameReservation = {
      ...fixture.missing,
      reference: {
        id: fixture.documentId,
        path: `users/another-user/growthUniqueKeys/${fixture.documentId}`,
      } as unknown as DocumentReference,
    };

    expect(() =>
      acquireGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          loaded,
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoWrites();
  });

  it("rejects an incorrect reference identifier", async () => {
    const fixture = await createFixture();

    expect(() =>
      acquireGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          loaded: {
            ...fixture.missing,
            reference: {
              id: "incorrect-id",
              path: fixture.reference.path,
            } as unknown as DocumentReference,
          },
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoWrites();
  });

  it("rejects an incorrect reference collection", async () => {
    const fixture = await createFixture();

    expect(() =>
      acquireGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          loaded: {
            ...fixture.missing,
            reference: {
              id: fixture.documentId,
              path: `users/${USER_ID}/incorrectCollection/${fixture.documentId}`,
            } as unknown as DocumentReference,
          },
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoWrites();
  });

  it("rejects a mismatched reservation identity", async () => {
    const fixture = await createFixture();

    expect(() =>
      acquireGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          loaded: {
            ...fixture.missing,
            identity: {
              scope: { kind: "domain" },
              normalizedName: "programming",
            },
          },
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoWrites();
  });

  it("rejects a mismatched reservation document ID", async () => {
    const fixture = await createFixture();

    expect(() =>
      acquireGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          loaded: {
            ...fixture.missing,
            documentId: "b".repeat(64),
          },
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoWrites();
  });
});

/* =========================================================
   Acquisition input validation
========================================================= */

describe("reservation acquisition input validation", () => {
  it.each([
    "",
    " ",
    "invalid/entity",
    " entity-1",
    "entity-1 ",
  ])("rejects invalid entity identifier %#", async (entityId) => {
    const fixture = await createFixture();

    expect(() =>
      acquireGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          entityId,
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoWrites();
  });

  it.each([
    "",
    "invalid-timestamp",
    "2026-12-13",
  ])("rejects invalid timestamp %#", async (timestamp) => {
    const fixture = await createFixture();

    expect(() =>
      acquireGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          timestamp,
        },
      ),
    ).toThrow();

    fixture.expectNoWrites();
  });

  it("rejects a noncanonical reservation name", async () => {
    const fixture = await createFixture();

    expect(() =>
      acquireGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          loaded: {
            ...fixture.missing,
            identity: {
              scope: { kind: "domain" },
              normalizedName: "Development",
            },
          },
        },
      ),
    ).toThrow();

    fixture.expectNoWrites();
  });

  it("rejects self-parent category acquisition", async () => {
    const fixture = await createFixture({
      kind: "category",
      domainId: ENTITY_ID,
    });

    expect(() =>
      acquireGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      ),
    ).toThrow();

    fixture.expectNoWrites();
  });

  it("rejects self-parent subcategory acquisition", async () => {
    const fixture = await createFixture({
      kind: "subcategory",
      categoryId: ENTITY_ID,
    });

    expect(() =>
      acquireGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      ),
    ).toThrow();

    fixture.expectNoWrites();
  });
});

/* =========================================================
   Acquisition isolation and failure propagation
========================================================= */

describe("reservation acquisition isolation", () => {
  it("does not mutate acquisition inputs", async () => {
    const fixture = await createFixture();

    const original = structuredClone(fixture.input);

    acquireGrowthOrganizationNameReservation(
      fixture.context,
      fixture.input,
    );

    expect(fixture.input).toEqual(original);
  });

  it("propagates transaction staging failures", async () => {
    const fixture = await createFixture();

    const failure = new Error(
      "Transaction staging failed",
    );

    fixture.create.mockImplementation(() => {
      throw failure;
    });

    expect(() =>
      acquireGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      ),
    ).toThrow(failure);

    expect(fixture.create).toHaveBeenCalledTimes(1);
    expect(fixture.set).not.toHaveBeenCalled();
    expect(fixture.update).not.toHaveBeenCalled();
    expect(fixture.remove).not.toHaveBeenCalled();
  });

  it("does not share mutable identity objects with the input", async () => {
    const fixture = await createFixture({
      kind: "category",
      domainId: "domain-1",
    });

    const result =
      acquireGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      );

    expect(result.scope).toEqual(
      fixture.identity.scope,
    );

    expect(result.scope).not.toBe(
      fixture.identity.scope,
    );
  });
});
