import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type {
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

import {
  createGrowthOrganizationNameReservationIdentity,
  deriveGrowthOrganizationNameReservationId,
} from "./nameReservationIdentity";

import {
  prepareGrowthOrganizationNameReservation,
} from "./nameReservationDocuments";

import {
  loadGrowthOrganizationNameReservation,
} from "./nameReservationLoader";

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
   Transactional loading fixture
========================================================= */

function createFixture(
  scope: GrowthOrganizationNameScope = {
    kind: "domain",
  },
  userId = USER_ID,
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

  const document =
    prepareGrowthOrganizationNameReservation({
      userId,
      entityId: ENTITY_ID,
      timestamp: TIMESTAMP,
      identity,
    });

  const reference = {
    id: documentId,
    path: `users/${userId}/growthUniqueKeys/${documentId}`,
  };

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

  const get = vi.fn().mockResolvedValue({
    id: documentId,
    exists: true,
    data: () => document,
  });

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
    userId,
    database,
    transaction,
  };

  return {
    identity,
    documentId,
    document,
    reference,
    context,
    get,
    create,
    set,
    update,
    remove,
    doc,
    collection,
    userDocument,
    rootCollection,
  };
}

/* =========================================================
   Existing reservations
========================================================= */

describe("transactional existing reservation loading", () => {
  it.each(scopes)(
    "loads an existing $kind reservation",
    async (scope) => {
      const fixture = createFixture(scope);

      const result =
        await loadGrowthOrganizationNameReservation(
          fixture.context,
          fixture.identity,
        );

      expect(result).toEqual({
        status: "existing",
        reference: fixture.reference,
        documentId: fixture.documentId,
        identity: fixture.identity,
        reservation: fixture.document,
      });

      expect(fixture.get).toHaveBeenCalledTimes(1);

      expect(fixture.get).toHaveBeenCalledWith(
        fixture.reference,
      );
    },
  );

  it("accepts a reservation held by another entity", async () => {
    const fixture = createFixture();

    fixture.get.mockResolvedValue({
      id: fixture.documentId,
      exists: true,
      data: () => ({
        ...fixture.document,
        entityId: "another-entity",
      }),
    });

    const result =
      await loadGrowthOrganizationNameReservation(
        fixture.context,
        fixture.identity,
      );

    expect(result.status).toBe("existing");

    if (result.status === "existing") {
      expect(result.reservation.entityId).toBe(
        "another-entity",
      );
    }
  });
});

/* =========================================================
   Missing reservations
========================================================= */

describe("transactional missing reservation loading", () => {
  it.each(scopes)(
    "reports a missing $kind reservation",
    async (scope) => {
      const fixture = createFixture(scope);

      const data = vi.fn();

      fixture.get.mockResolvedValue({
        id: fixture.documentId,
        exists: false,
        data,
      });

      const result =
        await loadGrowthOrganizationNameReservation(
          fixture.context,
          fixture.identity,
        );

      expect(result).toEqual({
        status: "missing",
        reference: fixture.reference,
        documentId: fixture.documentId,
        identity: fixture.identity,
      });

      expect(data).not.toHaveBeenCalled();

      expect(result).not.toHaveProperty(
        "reservation",
      );
    },
  );
});

/* =========================================================
   Owner isolation
========================================================= */

describe("transactional reservation owner isolation", () => {
  it("uses the authenticated owner's reservation reference", async () => {
    const fixture = createFixture();

    const result =
      await loadGrowthOrganizationNameReservation(
        fixture.context,
        fixture.identity,
      );

    expect(result.reference.path).toBe(
      `users/${USER_ID}/growthUniqueKeys/${fixture.documentId}`,
    );
  });

  it("isolates identical identities belonging to different users", async () => {
    const first = createFixture(
      { kind: "domain" },
      "user-1",
    );

    const second = createFixture(
      { kind: "domain" },
      "user-2",
    );

    const firstResult =
      await loadGrowthOrganizationNameReservation(
        first.context,
        first.identity,
      );

    const secondResult =
      await loadGrowthOrganizationNameReservation(
        second.context,
        second.identity,
      );

    expect(firstResult.documentId).toBe(
      secondResult.documentId,
    );

    expect(firstResult.reference.path).not.toBe(
      secondResult.reference.path,
    );
  });

  it.each([
    "",
    "invalid/user",
  ])("rejects invalid owner %# before reading", async (userId) => {
    const fixture = createFixture();

    await expect(
      loadGrowthOrganizationNameReservation(
        {
          ...fixture.context,
          userId,
        },
        fixture.identity,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(fixture.get).not.toHaveBeenCalled();
  });

  it("rejects stored ownership mismatches", async () => {
    const fixture = createFixture();

    fixture.get.mockResolvedValue({
      id: fixture.documentId,
      exists: true,
      data: () => ({
        ...fixture.document,
        userId: "another-user",
      }),
    });

    await expect(
      loadGrowthOrganizationNameReservation(
        fixture.context,
        fixture.identity,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });
});

/* =========================================================
   Reservation loading integrity
========================================================= */

describe("transactional reservation loading integrity", () => {
  it.each([true, false])(
    "rejects a mismatched snapshot ID with exists=%s",
    async (exists) => {
      const fixture = createFixture();

      fixture.get.mockResolvedValue({
        id: "incorrect-id",
        exists,
        data: () => fixture.document,
      });

      await expect(
        loadGrowthOrganizationNameReservation(
          fixture.context,
          fixture.identity,
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });
    },
  );

  it.each([
    { id: "b".repeat(64) },
    { normalizedName: "programming" },
    { normalizedName: "Development" },
    { entityId: "" },
    { createdAt: "invalid" },
    { scope: { kind: "tag" } },
    { unexpected: true },
  ])("rejects corrupted reservation %#", async (changes) => {
    const fixture = createFixture();

    fixture.get.mockResolvedValue({
      id: fixture.documentId,
      exists: true,
      data: () => ({
        ...fixture.document,
        ...changes,
      }),
    });

    await expect(
      loadGrowthOrganizationNameReservation(
        fixture.context,
        fixture.identity,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects an existing snapshot without document data", async () => {
    const fixture = createFixture();

    fixture.get.mockResolvedValue({
      id: fixture.documentId,
      exists: true,
      data: () => undefined,
    });

    await expect(
      loadGrowthOrganizationNameReservation(
        fixture.context,
        fixture.identity,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });
  });

  it("rejects noncanonical identities before reading", async () => {
    const fixture = createFixture();

    await expect(
      loadGrowthOrganizationNameReservation(
        fixture.context,
        {
          ...fixture.identity,
          normalizedName: "Development",
        },
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(fixture.get).not.toHaveBeenCalled();
  });

  it("propagates Firestore read failures", async () => {
    const fixture = createFixture();

    const failure = new Error(
      "Firestore unavailable",
    );

    fixture.get.mockRejectedValue(failure);

    await expect(
      loadGrowthOrganizationNameReservation(
        fixture.context,
        fixture.identity,
      ),
    ).rejects.toBe(failure);
  });
});

/* =========================================================
   Read-only behavior and input isolation
========================================================= */

describe("transactional reservation loading isolation", () => {
  it.each([true, false])(
    "performs no writes with exists=%s",
    async (exists) => {
      const fixture = createFixture();

      fixture.get.mockResolvedValue({
        id: fixture.documentId,
        exists,
        data: () => fixture.document,
      });

      await loadGrowthOrganizationNameReservation(
        fixture.context,
        fixture.identity,
      );

      expect(fixture.create).not.toHaveBeenCalled();
      expect(fixture.set).not.toHaveBeenCalled();
      expect(fixture.update).not.toHaveBeenCalled();
      expect(fixture.remove).not.toHaveBeenCalled();
    },
  );

  it("does not mutate the supplied identity", async () => {
    const fixture = createFixture();

    const original = structuredClone(
      fixture.identity,
    );

    const result =
      await loadGrowthOrganizationNameReservation(
        fixture.context,
        fixture.identity,
      );

    expect(fixture.identity).toEqual(original);

    expect(result.identity).not.toBe(
      fixture.identity,
    );

    expect(result.identity.scope).not.toBe(
      fixture.identity.scope,
    );
  });

  it("isolates identity from mutation during an asynchronous read", async () => {
    const fixture = createFixture({
      kind: "category",
      domainId: "domain-1",
    });

    const mutableIdentity = {
      scope: {
        kind: "category" as const,
        domainId: "domain-1",
      },
      normalizedName: "development",
    };

    fixture.get.mockImplementation(async () => {
      mutableIdentity.normalizedName =
        "programming";

      mutableIdentity.scope.domainId =
        "domain-2";

      return {
        id: fixture.documentId,
        exists: true,
        data: () => fixture.document,
      };
    });

    const result =
      await loadGrowthOrganizationNameReservation(
        fixture.context,
        mutableIdentity,
      );

    expect(result.identity).toEqual({
      scope: {
        kind: "category",
        domainId: "domain-1",
      },
      normalizedName: "development",
    });

    expect(result.status).toBe("existing");
  });
});
