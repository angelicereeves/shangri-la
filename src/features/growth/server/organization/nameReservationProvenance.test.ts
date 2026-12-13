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
  assertGrowthNameReservationProvenance,
} from "./nameReservationLoader";

const USER_ID = "user-1";
const ENTITY_ID = "entity-1";
const TIMESTAMP = "2026-12-13T12:00:00.000Z";

function createFixture(exists = true) {
  const identity =
    createGrowthOrganizationNameReservationIdentity(
      {
        kind: "category",
        domainId: "domain-1",
      },
      "Development",
    );

  const documentId =
    deriveGrowthOrganizationNameReservationId(
      identity,
    );

  const document =
    prepareGrowthOrganizationNameReservation({
      userId: USER_ID,
      entityId: ENTITY_ID,
      timestamp: TIMESTAMP,
      identity,
    });

  const reference = {
    id: documentId,
    path: `users/${USER_ID}/growthUniqueKeys/${documentId}`,
  };

  const doc = vi.fn(() => reference);

  const collection = vi.fn(() => ({
    doc,
  }));

  const database = {
    doc,
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection,
      })),
    })),
  } as unknown as Firestore;

  const get = vi.fn().mockResolvedValue({
    id: documentId,
    exists,
    data: () => exists ? document : undefined,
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
    userId: USER_ID,
    database,
    transaction,
  };

  function load() {
    return loadGrowthOrganizationNameReservation(
      context,
      identity,
    );
  }

  function expectNoWrites() {
    expect(create).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  }

  return {
    identity,
    documentId,
    document,
    reference,
    context,
    get,
    load,
    expectNoWrites,
  };
}

/* =========================================================
   Authoritative loading provenance
========================================================= */

describe("authoritative reservation provenance", () => {
  it.each([true, false])(
    "accepts authoritative loading with exists=%s",
    async (exists) => {
      const fixture = createFixture(exists);
      const loaded = await fixture.load();

      expect(() =>
        assertGrowthNameReservationProvenance(
          fixture.context,
          loaded,
        ),
      ).not.toThrow();

      expect(fixture.get).toHaveBeenCalledTimes(1);
      fixture.expectNoWrites();
    },
  );

  it.each([true, false])(
    "rejects equivalent context wrappers with exists=%s",
    async (exists) => {
      const fixture = createFixture(exists);
      const loaded = await fixture.load();

      expect(() =>
        assertGrowthNameReservationProvenance(
          { ...fixture.context },
          loaded,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
    },
  );

  it.each([true, false])(
    "isolates retry attempts with exists=%s",
    async (exists) => {
      const fixture = createFixture(exists);

      const firstAttempt = fixture.context;
      const firstResult = await fixture.load();

      const secondAttempt = {
        ...firstAttempt,
      };

      expect(secondAttempt).not.toBe(firstAttempt);

      expect(secondAttempt.transaction).toBe(
        firstAttempt.transaction,
      );

      const secondResult =
        await loadGrowthOrganizationNameReservation(
          secondAttempt,
          fixture.identity,
        );

      expect(secondResult).not.toBe(firstResult);

      expect(secondResult.status).toBe(
        firstResult.status,
      );

      expect(() =>
        assertGrowthNameReservationProvenance(
          secondAttempt,
          firstResult,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      expect(() =>
        assertGrowthNameReservationProvenance(
          firstAttempt,
          secondResult,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      expect(() =>
        assertGrowthNameReservationProvenance(
          secondAttempt,
          secondResult,
        ),
      ).not.toThrow();

      expect(fixture.get).toHaveBeenCalledTimes(2);
      fixture.expectNoWrites();
    },
  );

  it("accepts independently loaded results", async () => {
    const fixture = createFixture();

    const first = await fixture.load();
    const second = await fixture.load();

    expect(first).not.toBe(second);

    for (const loaded of [first, second]) {
      expect(() =>
        assertGrowthNameReservationProvenance(
          fixture.context,
          loaded,
        ),
      ).not.toThrow();
    }
  });

  it("performs no additional reads or writes", async () => {
    const fixture = createFixture();
    const loaded = await fixture.load();

    fixture.get.mockClear();

    assertGrowthNameReservationProvenance(
      fixture.context,
      loaded,
    );

    expect(fixture.get).not.toHaveBeenCalled();
    fixture.expectNoWrites();
  });
});

/* =========================================================
   Fabricated and copied loading results
========================================================= */

describe("reservation provenance authenticity", () => {
  it.each([true, false])(
    "rejects shallow copies with exists=%s",
    async (exists) => {
      const fixture = createFixture(exists);
      const loaded = await fixture.load();

      expect(() =>
        assertGrowthNameReservationProvenance(
          fixture.context,
          { ...loaded },
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
    },
  );

  it.each([true, false])(
    "rejects deep copies with exists=%s",
    async (exists) => {
      const fixture = createFixture(exists);
      const loaded = await fixture.load();

      expect(() =>
        assertGrowthNameReservationProvenance(
          fixture.context,
          structuredClone(loaded),
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
    },
  );

  it("rejects a fabricated missing reservation", () => {
    const fixture = createFixture(false);

    expect(() =>
      assertGrowthNameReservationProvenance(
        fixture.context,
        {
          status: "missing",
          documentId: fixture.documentId,
          identity: fixture.identity,
          reference: fixture.reference as unknown as
            import("firebase-admin/firestore").DocumentReference,
        },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoWrites();
  });

  it("rejects a fabricated existing reservation", async () => {
    const fixture = createFixture();
    const loaded = await fixture.load();

    expect(() =>
      assertGrowthNameReservationProvenance(
        fixture.context,
        Object.assign({}, loaded),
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
   Transaction, database and owner isolation
========================================================= */

describe("reservation provenance context isolation", () => {
  it.each([true, false])(
    "rejects another transaction with exists=%s",
    async (exists) => {
      const fixture = createFixture(exists);
      const another = createFixture(exists);

      const loaded = await fixture.load();

      expect(() =>
        assertGrowthNameReservationProvenance(
          {
            ...fixture.context,
            transaction: another.context.transaction,
          },
          loaded,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
      another.expectNoWrites();
    },
  );

  it.each([true, false])(
    "rejects another database with exists=%s",
    async (exists) => {
      const fixture = createFixture(exists);
      const another = createFixture(exists);

      const loaded = await fixture.load();

      expect(() =>
        assertGrowthNameReservationProvenance(
          {
            ...fixture.context,
            database: another.context.database,
          },
          loaded,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
    },
  );

  it.each([true, false])(
    "rejects another user with exists=%s",
    async (exists) => {
      const fixture = createFixture(exists);
      const loaded = await fixture.load();

      expect(() =>
        assertGrowthNameReservationProvenance(
          {
            ...fixture.context,
            userId: "another-user",
          },
          loaded,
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
   Loading result immutability
========================================================= */

describe("reservation provenance immutability", () => {
  it.each([true, false])(
    "freezes loading results with exists=%s",
    async (exists) => {
      const fixture = createFixture(exists);
      const loaded = await fixture.load();

      expect(Object.isFrozen(loaded)).toBe(true);
      expect(Object.isFrozen(loaded.identity)).toBe(true);
      expect(Object.isFrozen(loaded.identity.scope)).toBe(true);
    },
  );

  it("freezes existing reservation documents and scopes", async () => {
    const fixture = createFixture();
    const loaded = await fixture.load();

    expect(loaded.status).toBe("existing");

    if (loaded.status === "existing") {
      expect(Object.isFrozen(loaded.reservation)).toBe(true);
      expect(Object.isFrozen(loaded.reservation.scope)).toBe(true);
    }
  });

  it("prevents replacement of the document identifier", async () => {
    const fixture = createFixture();
    const loaded = await fixture.load();

    expect(
      Reflect.set(
        loaded,
        "documentId",
        "incorrect-id",
      ),
    ).toBe(false);

    expect(loaded.documentId).toBe(fixture.documentId);
  });

  it("prevents replacement of the canonical name", async () => {
    const fixture = createFixture();
    const loaded = await fixture.load();

    expect(
      Reflect.set(
        loaded.identity,
        "normalizedName",
        "programming",
      ),
    ).toBe(false);

    expect(loaded.identity.normalizedName).toBe(
      "development",
    );
  });

  it("prevents replacement of the parent scope", async () => {
    const fixture = createFixture();
    const loaded = await fixture.load();

    expect(
      Reflect.set(
        loaded.identity.scope,
        "domainId",
        "domain-2",
      ),
    ).toBe(false);

    expect(loaded.identity.scope).toEqual({
      kind: "category",
      domainId: "domain-1",
    });
  });

  it("prevents replacement of reservation ownership", async () => {
    const fixture = createFixture();
    const loaded = await fixture.load();

    expect(loaded.status).toBe("existing");

    if (loaded.status === "existing") {
      expect(
        Reflect.set(
          loaded.reservation,
          "entityId",
          "another-entity",
        ),
      ).toBe(false);

      expect(loaded.reservation.entityId).toBe(ENTITY_ID);
    }
  });

  it("does not freeze the caller's identity", async () => {
    const fixture = createFixture();

    await fixture.load();

    expect(Object.isFrozen(fixture.identity)).toBe(false);
    expect(Object.isFrozen(fixture.identity.scope)).toBe(false);
  });

  it("does not freeze Firestore references", async () => {
    const fixture = createFixture();
    const loaded = await fixture.load();

    expect(Object.isFrozen(loaded.reference)).toBe(false);
  });
});

/* =========================================================
   Reference integrity after loading
========================================================= */

describe("reservation provenance reference integrity", () => {
  it("rejects a changed reference identifier", async () => {
    const fixture = createFixture();
    const loaded = await fixture.load();

    fixture.reference.id = "incorrect-id";

    expect(() =>
      assertGrowthNameReservationProvenance(
        fixture.context,
        loaded,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoWrites();
  });

  it("rejects a changed reference path", async () => {
    const fixture = createFixture();
    const loaded = await fixture.load();

    fixture.reference.path =
      `users/another-user/growthUniqueKeys/${fixture.documentId}`;

    expect(() =>
      assertGrowthNameReservationProvenance(
        fixture.context,
        loaded,
      ),
    ).toThrow(
      expect.objectContaining({
        code: "INTEGRITY_ERROR",
      }),
    );

    fixture.expectNoWrites();
  });

  it("rejects an incorrect reference ID before reading", async () => {
    const fixture = createFixture();

    fixture.reference.id = "incorrect-id";

    await expect(fixture.load()).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(fixture.get).not.toHaveBeenCalled();
    fixture.expectNoWrites();
  });
});

/* =========================================================
   Asynchronous context substitution
========================================================= */

describe("reservation provenance asynchronous isolation", () => {
  it.each([
    "userId",
    "database",
    "transaction",
  ] as const)(
    "rejects changes to %s during loading",
    async (field) => {
      const fixture = createFixture();
      const another = createFixture();

      fixture.get.mockImplementation(async () => {
        switch (field) {
          case "userId":
            fixture.context.userId = "another-user";
            break;

          case "database":
            fixture.context.database =
              another.context.database;
            break;

          case "transaction":
            fixture.context.transaction =
              another.context.transaction;
            break;
        }

        return {
          id: fixture.documentId,
          exists: true,
          data: () => fixture.document,
        };
      });

      await expect(fixture.load()).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      fixture.expectNoWrites();
    },
  );

  it.each(["id", "path"] as const)(
    "rejects reference %s changes during loading",
    async (field) => {
      const fixture = createFixture();

      fixture.get.mockImplementation(async () => {
        fixture.reference[field] = "incorrect";

        return {
          id: fixture.documentId,
          exists: true,
          data: () => fixture.document,
        };
      });

      await expect(fixture.load()).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      fixture.expectNoWrites();
    },
  );
});


/* =========================================================
   Context property integrity after authoritative loading
========================================================= */

describe("reservation provenance context property integrity", () => {
  it.each([
    "userId",
    "database",
    "transaction",
  ] as const)(
    "rejects modification of %s on the original context",
    async (field) => {
      const fixture = createFixture();
      const another = createFixture();

      const loaded = await fixture.load();

      switch (field) {
        case "userId":
          fixture.context.userId = "another-user";
          break;

        case "database":
          fixture.context.database =
            another.context.database;
          break;

        case "transaction":
          fixture.context.transaction =
            another.context.transaction;
          break;
      }

      expect(() =>
        assertGrowthNameReservationProvenance(
          fixture.context,
          loaded,
        ),
      ).toThrow(
        expect.objectContaining({
          code: "INTEGRITY_ERROR",
        }),
      );

      fixture.expectNoWrites();
      another.expectNoWrites();
    },
  );
});
