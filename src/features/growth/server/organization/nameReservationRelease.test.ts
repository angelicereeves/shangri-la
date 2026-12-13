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
  releaseGrowthOrganizationNameReservation,
} from "./nameReservationRelease";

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
   Transactional release fixtures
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

  const missing: GrowthMissingNameReservation = {
    status: "missing",
    reference,
    documentId,
    identity,
  };

  const authoritativeMissing =
    await loadTestNameReservation(context, missing);

  const authoritativeExisting =
    await loadTestNameReservation(
      context,
      existing,
    );

  get.mockClear();

  const input = {
    loaded: authoritativeExisting,
    entityId: ENTITY_ID,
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
    document,
    existing: authoritativeExisting,
    missing: authoritativeMissing,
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
   Successful reservation release
========================================================= */

describe("transactional reservation release", () => {
  it.each(scopes)(
    "releases an owned $kind reservation",
    async (scope) => {
      const fixture = await createFixture(scope);

      const result =
        releaseGrowthOrganizationNameReservation(
          fixture.context,
          fixture.input,
        );

      expect(result).toEqual(fixture.document);

      expect(fixture.remove).toHaveBeenCalledTimes(1);

      expect(fixture.remove).toHaveBeenCalledWith(
        fixture.reference,
      );
    },
  );

  it.each(scopes)(
    "stages only a deletion for $kind",
    async (scope) => {
      const fixture = await createFixture(scope);

      releaseGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      );

      expect(fixture.remove).toHaveBeenCalledTimes(1);
      expect(fixture.create).not.toHaveBeenCalled();
      expect(fixture.set).not.toHaveBeenCalled();
      expect(fixture.update).not.toHaveBeenCalled();
    },
  );

  it.each(scopes)(
    "performs no additional reads for $kind",
    async (scope) => {
      const fixture = await createFixture(scope);

      releaseGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      );

      expect(fixture.get).not.toHaveBeenCalled();
    },
  );
});

/* =========================================================
   Reservation ownership
========================================================= */

describe("transactional release ownership", () => {
  it.each(scopes)(
    "rejects a missing $kind reservation",
    async (scope) => {
      const fixture = await createFixture(scope);

      expect(() =>
        releaseGrowthOrganizationNameReservation(
          fixture.context,
          {
            ...fixture.input,
            loaded: fixture.missing,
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
        releaseGrowthOrganizationNameReservation(
          fixture.context,
          {
            ...fixture.input,
            loaded: occupied,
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

  it.each([
    "",
    " ",
    "invalid/entity",
    " entity-1",
    "entity-1 ",
  ])("rejects invalid entity identifier %#", async (entityId) => {
    const fixture = await createFixture();

    expect(() =>
      releaseGrowthOrganizationNameReservation(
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
});

/* =========================================================
   Reference integrity
========================================================= */

describe("reservation release reference integrity", () => {
  it("rejects a reference belonging to another user", async () => {
    const fixture = await createFixture();

    expect(() =>
      releaseGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          loaded: {
            ...fixture.existing,
            reference: {
              id: fixture.documentId,
              path: `users/another-user/growthUniqueKeys/${fixture.documentId}`,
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

  it("rejects an incorrect reference identifier", async () => {
    const fixture = await createFixture();

    expect(() =>
      releaseGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          loaded: {
            ...fixture.existing,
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
      releaseGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          loaded: {
            ...fixture.existing,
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

  it("rejects a mismatched reservation document ID", async () => {
    const fixture = await createFixture();

    expect(() =>
      releaseGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          loaded: {
            ...fixture.existing,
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

  it("rejects a mismatched reservation identity", async () => {
    const fixture = await createFixture();

    expect(() =>
      releaseGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          loaded: {
            ...fixture.existing,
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
});

/* =========================================================
   Stored reservation integrity
========================================================= */

describe("reservation release document integrity", () => {
  it.each([
    { id: "b".repeat(64) },
    { userId: "another-user" },
    { normalizedName: "programming" },
    { normalizedName: "Development" },
    { createdAt: "invalid-timestamp" },
    { scope: { kind: "tag" as const } },
    { unexpected: true },
    { unexpected: undefined },
    { version: 1 },
  ])("rejects corrupted reservation %#", async (changes) => {
    const fixture = await createFixture();

    expect(() =>
      releaseGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          loaded: {
            ...fixture.existing,
            reservation: {
              ...fixture.document,
              ...changes,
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

  it("rejects a corrupted category parent", async () => {
    const fixture = await createFixture({
      kind: "category",
      domainId: "domain-1",
    });

    expect(() =>
      releaseGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          loaded: {
            ...fixture.existing,
            reservation: {
              ...fixture.document,
              scope: {
                kind: "category",
                domainId: "domain-2",
              },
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

  it("rejects a corrupted subcategory parent", async () => {
    const fixture = await createFixture({
      kind: "subcategory",
      categoryId: "category-1",
    });

    expect(() =>
      releaseGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.input,
          loaded: {
            ...fixture.existing,
            reservation: {
              ...fixture.document,
              scope: {
                kind: "subcategory",
                categoryId: "category-2",
              },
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
});

/* =========================================================
   Release isolation and failure propagation
========================================================= */

describe("reservation release isolation", () => {
  it("does not mutate release inputs", async () => {
    const fixture = await createFixture();

    const original = structuredClone(fixture.input);

    releaseGrowthOrganizationNameReservation(
      fixture.context,
      fixture.input,
    );

    expect(fixture.input).toEqual(original);
  });

  it("returns an independently parsed reservation", async () => {
    const fixture = await createFixture({
      kind: "category",
      domainId: "domain-1",
    });

    const result =
      releaseGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      );

    expect(result).toEqual(fixture.document);

    expect(result).not.toBe(fixture.document);

    expect(result.scope).not.toBe(
      fixture.document.scope,
    );
  });

  it("propagates transaction staging failures", async () => {
    const fixture = await createFixture();

    const failure = new Error(
      "Transaction deletion failed",
    );

    fixture.remove.mockImplementation(() => {
      throw failure;
    });

    expect(() =>
      releaseGrowthOrganizationNameReservation(
        fixture.context,
        fixture.input,
      ),
    ).toThrow(failure);

    expect(fixture.remove).toHaveBeenCalledTimes(1);
    expect(fixture.create).not.toHaveBeenCalled();
    expect(fixture.set).not.toHaveBeenCalled();
    expect(fixture.update).not.toHaveBeenCalled();
  });
});
